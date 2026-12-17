"""MediScan AI backend.

Start it (from the backend folder):
    uvicorn app.main:app --reload --port 8000
Docs: http://localhost:8000/docs
"""
import os
import time

try:  # read backend/.env (keys stay out of the code and out of Git)
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
except ImportError:
    pass

from fastapi import FastAPI, File, HTTPException, Query, Response, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .knee import KneeService
from .knee_onnx import KneeOnnxService
from .liver import LiverService
from . import assistant, report_ocr

app = FastAPI(title='MediScan AI', version='1.0.0',
              description='Liver disease (RFXG) and knee osteoarthritis (ConvNeXt + Swin + DINO) inference API.')

origins = os.environ.get('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',')

# ---------------- rate limits (per visitor IP, per hour) ----------------
import collections
import threading
LIMITS = {'/api/knee/predict': 10, '/api/liver/extract': 15, '/api/liver/predict': 60,
          '/api/assistant/stream': 25, '/api/assistant/chat': 25, '/api/assistant/explain': 25, '/api/assistant/speak': 40}
_hits = collections.defaultdict(collections.deque)
_lock = threading.Lock()


@app.middleware('http')
async def rate_limit(request, call_next):
    limit = LIMITS.get(request.url.path)
    if limit and os.environ.get('RATE_LIMITS', '1') != '0':
        ip = (request.headers.get('x-forwarded-for') or (request.client.host if request.client else '?')).split(',')[0].strip()
        now = time.time()
        with _lock:
            q = _hits[(ip, request.url.path)]
            while q and now - q[0] > 3600:
                q.popleft()
            if len(q) >= limit:
                from fastapi.responses import JSONResponse
                wait = int(3600 - (now - q[0])) // 60 + 1
                return JSONResponse({'detail': f'This demo has a usage limit to keep it free. Please try again in about {wait} min.'}, status_code=429)
            q.append(now)
    return await call_next(request)


# CORS is added last so it wraps everything (also the 429 answers above)
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=['*'], allow_headers=['*'])

liver = LiverService()
# KNEE_ENGINE=onnx -> CPU model (cloud); default: PyTorch (your GPU laptop)
knee = KneeOnnxService() if os.environ.get('KNEE_ENGINE', 'torch').lower() == 'onnx' else KneeService()
MAX_UPLOAD = 10 * 1024 * 1024


@app.on_event('startup')
def _startup():
    if os.environ.get('SKIP_KNEE') != '1':
        knee.load_async()  # ~1 GB of weights: load in the background so the API starts instantly


@app.get('/api/health')
def health():
    return {'status': 'ok', 'liver': {'ready': liver.ready, 'error': liver.error},
            'knee': {'ready': knee.ready, 'loading': knee.loading, 'error': knee.error, 'device': knee.device},
            'assistant': {'ready': assistant.configured(), 'voice': assistant.voice_configured()},
            'ocr': {'azure': bool(os.environ.get('AZURE_DI_ENDPOINT') and os.environ.get('AZURE_DI_KEY'))}}


# ------------------------------- liver -------------------------------
class LiverInput(BaseModel):
    age: float = Field(..., ge=1, le=110)
    gender: int = Field(..., ge=1, le=2, description='1 = Male, 2 = Female')
    tbil: float = Field(..., ge=0, le=80)
    dbil: float = Field(..., ge=0, le=40)
    alkphos: float = Field(..., ge=0, le=3000)
    sgpt: float = Field(..., ge=0, le=3000)
    sgot: float = Field(..., ge=0, le=5000)
    tp: float = Field(..., ge=0, le=15)
    alb: float = Field(..., ge=0, le=10)
    ag: float = Field(..., ge=0, le=5)


@app.get('/api/liver/info')
def liver_info():
    return liver.info()


@app.post('/api/liver/predict')
def liver_predict(body: LiverInput):
    if not liver.ready:
        raise HTTPException(503, liver.error)
    if body.dbil > body.tbil:
        raise HTTPException(422, 'Direct bilirubin cannot be higher than total bilirubin.')
    return liver.predict(body.model_dump())


@app.post('/api/liver/extract')
def liver_extract(file: UploadFile = File(...)):
    """Upload a photo / scan / PDF of a liver function test -> extracted values (nothing is stored)."""
    data = file.file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, 'File is larger than 10 MB.')
    try:
        return report_ocr.extract(data, file.filename or '')
    except RuntimeError as e:
        raise HTTPException(501, str(e))
    except Exception as e:
        raise HTTPException(400, f'Could not read this report: {e}')


# ------------------------------- knee -------------------------------
@app.get('/api/knee/info')
def knee_info():
    return knee.info()


@app.post('/api/knee/predict')
def knee_predict(file: UploadFile = File(...), tta: bool = Query(True)):  # sync -> runs in a thread pool
    if not knee.ready and (knee.loading or not knee.error):
        knee.load_async()  # cold start on the cloud: wait for the model instead of failing
        for _ in range(120):
            if knee.ready or not knee.loading:
                break
            time.sleep(0.5)
    if not knee.ready:
        msg = 'Knee model is still loading, try again in a few seconds.' if knee.loading else knee.error
        raise HTTPException(503, msg or 'Knee model not loaded.')
    data = file.file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, 'Image is larger than 10 MB.')
    try:
        return knee.predict(data, tta=tta)
    except Exception as e:  # unreadable image etc.
        raise HTTPException(400, f'Could not read this image: {e}')


# ------------------------------ assistant ----------------------------
class ChatMessage(BaseModel):
    role: str = Field(..., pattern='^(user|assistant)$')
    content: str = Field(..., max_length=4000)


class ChatInput(BaseModel):
    messages: list[ChatMessage] = Field(..., min_length=1, max_length=30)
    context: dict | None = None


@app.post('/api/assistant/chat')
def assistant_chat(body: ChatInput):
    if not assistant.configured():
        raise HTTPException(501, 'The assistant is not available right now.')
    try:
        return assistant.chat([m.model_dump() for m in body.messages], body.context)
    except RuntimeError as e:
        print('[assistant]', e)  # details stay in the server log
        raise HTTPException(502, 'The assistant is unavailable right now. Please try again in a minute.')


class SpeakInput(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    voice: str | None = Field(None, pattern=r'^[A-Za-z]{2}-[A-Za-z]{2}-[A-Za-z0-9:]+$', max_length=80)


@app.post('/api/assistant/speak')
def assistant_speak(body: SpeakInput):
    if not assistant.voice_configured():
        raise HTTPException(501, 'Voice is not set up. Add AZURE_SPEECH_KEY and AZURE_SPEECH_REGION to backend/.env.')
    try:
        return Response(content=assistant.speak(body.text, body.voice), media_type='audio/mpeg')
    except RuntimeError as e:
        raise HTTPException(502, str(e))


class ExplainInput(BaseModel):
    context: dict


@app.post('/api/assistant/explain')
def assistant_explain(body: ExplainInput):
    if not assistant.configured():
        raise HTTPException(501, 'The AI explanation is not available right now.')
    try:
        return assistant.explain(body.context)
    except Exception as e:
        print('[explain]', e)
        raise HTTPException(502, 'The AI explanation is unavailable right now. Please try again.')


@app.post('/api/assistant/stream')
def assistant_stream(body: ChatInput):
    """Same as /chat but sends the answer as it is generated (plain text chunks)."""
    if not assistant.configured():
        raise HTTPException(501, 'The assistant is not available right now.')
    gen = assistant.chat_stream([m.model_dump() for m in body.messages], body.context)
    return StreamingResponse(gen, media_type='text/plain; charset=utf-8',
                             headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})


@app.get('/api/assistant/voices')
def assistant_voices():
    if not assistant.voice_configured():
        raise HTTPException(501, 'Voice is not set up.')
    return assistant.list_voices()
