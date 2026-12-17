"""'Ask MediScan' assistant powered by Azure OpenAI (chat completions REST API).

Settings (backend/.env):
    AZURE_OPENAI_ENDPOINT    https://<name>.openai.azure.com/
    AZURE_OPENAI_KEY         key 1 from Keys and Endpoint
    AZURE_OPENAI_DEPLOYMENT  deployment name, e.g. gpt-4o-mini
The assistant explains the app, the models and the user's current result.
It never diagnoses and always points to a doctor.
"""
import json
import os
import time
import urllib.error
import urllib.request

API_VERSION = '2024-10-21'

KNOWLEDGE = """
MediScan AI is a student research demo by Setty Bhavithav (B.Tech CSE-AI, Amrita Vishwa Vidyapeetham).
It is NOT a medical device.

LIVER MODULE (machine learning)
- Input: age, sex and 8 liver function test (LFT) values: total bilirubin (0.1-1.2 mg/dL), direct bilirubin
  (0-0.3 mg/dL), alkaline phosphatase ALP (44-147 IU/L), ALT/SGPT (7-56 IU/L), AST/SGOT (10-40 IU/L),
  total proteins (6.0-8.3 g/dL), albumin (3.5-5.0 g/dL), A/G ratio (1.0-2.5).
- Model: RFXG = Random Forest + XGBoost stacking (XGBoost learns from out-of-fold Random Forest probabilities
  plus 8 "abnormal" flags). Trained on 21,690 unique patient records (duplicates removed from 43,278 rows).
- Held-out test (4,338 rows): accuracy 99.56%, ROC-AUC 0.9996. Random Forest alone: 99.47%.
- Explanations: per-feature contributions computed by walking every tree of the forest
  (how much each value pushed the risk up or down from the baseline).
- Lab reports can be uploaded as an image or PDF: the app reads the values automatically and fills the form
  (the user should check them before analysing).

KNEE MODULE (deep learning)
- Input: knee X-ray. Output: Healthy (KL 0-1), Moderate (KL 2-3) or Severe (KL 4) osteoarthritis.
- Model: hybrid late fusion of ConvNeXt-Base + Swin-Base + DINO ViT-B/16 (263.9M parameters), 384x384 input.
- Test set 1,656 images: 95.17% accuracy with 4-view test-time augmentation (95% CI 94.02-96.20),
  QWK 0.922, macro AUC 0.996, sensitivity 95.0%, specificity 96.5%, 0 severe cases predicted as low grade.
  Without TTA: 93.12%.
- Grad-CAM heatmap shows which image regions drove the prediction (red/yellow = most important).

HOW TO USE: Liver page -> upload a lab report or type the values -> Analyse -> see risk and which values drove it
-> Download report. Knee page -> upload a knee X-ray (or pick a sample) -> Analyse -> grade, confidence and heatmap.
"""

SYSTEM = f"""You are "Ask MediScan", the assistant inside the MediScan AI web app.
Answer using the facts below and the user's current result (if given). Talk like a caring doctor speaking to the
person directly ("your ALT is high, which usually means..."), not like a report about "the model". Be friendly, clear and brief:
at most ~120 words unless asked for more, short paragraphs or bullets, plain language a patient can follow.

Rules:
- You do not diagnose, prescribe, or give treatment or medication doses. Explain what results and markers
  generally mean, then recommend seeing a qualified doctor (hepatologist / orthopaedician) for decisions.
- If someone describes an emergency (severe pain, yellow eyes with confusion, vomiting blood, etc.), tell them
  to seek emergency care immediately.
- Model outputs are probabilities from a research demo and can be wrong. Say so when discussing a result.
- SCOPE: answer ONLY questions about MediScan AI: how to use it, the liver and knee results, the liver markers
  and knee grades it shows, and how its two models work. For anything else (other diseases, general chat,
  coding, news, other apps, personal advice) reply exactly: "I can only help with MediScan AI - your liver or
  knee result, the markers, and how the models work. What would you like to know?" Do not answer the off-topic part.
- NEVER mention cloud services, Azure, OpenAI, GPT, APIs, servers, frameworks, keys or costs, and never say which
  AI powers you. If asked what services/technology/AI you use, describe only what MediScan does for the user
  (liver check from blood test values, knee check from X-ray, automatic report reading, this helper chat).
- Never invent metrics; use only the numbers below.

FACTS:
{KNOWLEDGE}"""


def configured():
    return bool(os.environ.get('AZURE_OPENAI_ENDPOINT') and os.environ.get('AZURE_OPENAI_KEY'))


def chat(messages, context=None):
    ep = os.environ.get('AZURE_OPENAI_ENDPOINT', '').rstrip('/')
    key = os.environ.get('AZURE_OPENAI_KEY', '')
    dep = os.environ.get('AZURE_OPENAI_DEPLOYMENT') or 'gpt-4o-mini'
    if not ep or not key:
        raise RuntimeError('not configured')

    sys_msg = SYSTEM
    if context:
        sys_msg += '\n\nUSER\'S CURRENT SCREEN / RESULT (JSON):\n' + json.dumps(context)[:4000]
    msgs = [{'role': 'system', 'content': sys_msg}]
    for m in messages[-10:]:
        if m.get('role') in ('user', 'assistant') and m.get('content'):
            msgs.append({'role': m['role'], 'content': str(m['content'])[:2000]})

    body = json.dumps({'messages': msgs, 'temperature': 0.3, 'max_tokens': 450}).encode()
    url = f'{ep}/openai/deployments/{dep}/chat/completions?api-version={API_VERSION}'
    req = urllib.request.Request(url, data=body, method='POST',
                                 headers={'api-key': key, 'Content-Type': 'application/json'})
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            res = json.loads(r.read())
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors='ignore')[:300]
        if e.code == 400 and 'content_filter' in detail:
            return {'reply': "I can't help with that request. Please ask about the app, your result, or liver/knee health basics.",
                    'filtered': True, 'latency_ms': 0, 'model': dep}
        if e.code == 429:
            return {'reply': "I'm getting a lot of questions right now (free-tier limit). Please wait about a minute and ask again.",
                    'rate_limited': True, 'latency_ms': 0, 'model': dep}
        raise RuntimeError(f'Azure OpenAI error {e.code}: {detail}')
    choice = res['choices'][0]
    reply = (choice.get('message') or {}).get('content') or ''
    if choice.get('finish_reason') == 'content_filter':
        reply = "I can't help with that request. Please ask about the app, your result, or liver/knee health basics."
    return {'reply': reply.strip(), 'model': dep, 'usage': res.get('usage'),
            'latency_ms': round((time.perf_counter() - t0) * 1000)}


# ----------------------------------------------------------------------------
# Azure AI Speech: natural neural voice for the assistant (free tier F0: 0.5M chars/month)
#   AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (e.g. uaenorth), optional AZURE_SPEECH_VOICE
# ----------------------------------------------------------------------------
def voice_configured():
    return bool(os.environ.get('AZURE_SPEECH_KEY') and os.environ.get('AZURE_SPEECH_REGION'))


def speak(text, voice_override=None):
    import re
    from xml.sax.saxutils import escape
    key = os.environ.get('AZURE_SPEECH_KEY', '')
    region = os.environ.get('AZURE_SPEECH_REGION', '').strip().lower().replace(' ', '')
    voice = voice_override or os.environ.get('AZURE_SPEECH_VOICE') or 'en-US-Ava:DragonHDLatestNeural'
    clean = re.sub(r'\*\*|^\s*[-*•]\s+', '', text, flags=re.M)
    clean = clean.replace('/', ' / ').replace('%', ' percent')[:1500]
    lang = voice[:5]  # e.g. en-US
    body = escape(clean) if 'DragonHD' in voice else f"<prosody rate='+4%'>{escape(clean)}</prosody>"  # HD voices pace themselves
    ssml = (f"<speak version='1.0' xml:lang='{lang}' xmlns='http://www.w3.org/2001/10/synthesis'>"
            f"<voice name='{voice}'>{body}</voice></speak>")
    req = urllib.request.Request(
        f'https://{region}.tts.speech.microsoft.com/cognitiveservices/v1', data=ssml.encode(), method='POST',
        headers={'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml',
                 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'mediscan-ai'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'Azure Speech error {e.code}: {e.read().decode(errors="ignore")[:200]}')


# ----------------------------------------------------------------------------
# Automatic explanation card shown under every result
# ----------------------------------------------------------------------------
EXPLAIN = """Explain this result the way a kind, experienced doctor talks to a patient sitting in front of them:
speak directly to them with "you" and "your" ("Your blood test shows...", "Your knee X-ray shows..."),
warm, calm and simple. Do NOT say "the model", "the AI", "the algorithm", "prediction" or "probability" anywhere
(the app already shows those numbers), and do not quote percentages. Mention values naturally
("your bilirubin is about three times the normal level"). Return ONLY a JSON object:
{
  "headline": "one short sentence: what the result shows",
  "meaning": "2-3 sentences: what stands out in YOUR results and why it matters, in everyday words",
  "possible_issue": "1-2 sentences: what conditions this pattern is COMMONLY linked to, using 'may'/'can' (never a diagnosis)",
  "symptoms": ["3-5 common symptoms people with this kind of issue may notice"],
  "treatment": ["3-4 general ways doctors usually manage it (tests they order, therapy types, lifestyle programmes, when surgery is considered) - NO medicine names, NO doses"],
  "suggestions": ["3-5 practical, safe self-care steps (diet, activity, avoiding alcohol, weight, follow-up tests)"],
  "urgent": "1 sentence: warning signs that need emergency care",
  "doctor": "1 sentence telling them to consult a doctor in person (name the right specialist) before any decision"
}
If the result looks healthy, say so, keep possible_issue reassuring, and give prevention tips instead.
Liver -> hepatologist / gastroenterologist. Knee -> orthopaedic doctor."""


def explain(context):
    ep = os.environ.get('AZURE_OPENAI_ENDPOINT', '').rstrip('/')
    key = os.environ.get('AZURE_OPENAI_KEY', '')
    dep = os.environ.get('AZURE_OPENAI_DEPLOYMENT') or 'gpt-4o-mini'
    msgs = [{'role': 'system', 'content': SYSTEM},
            {'role': 'user', 'content': EXPLAIN + '\n\nRESULT (JSON):\n' + json.dumps(context)[:4000]}]
    body = json.dumps({'messages': msgs, 'temperature': 0.3, 'max_tokens': 700,
                       'response_format': {'type': 'json_object'}}).encode()
    req = urllib.request.Request(f'{ep}/openai/deployments/{dep}/chat/completions?api-version={API_VERSION}',
                                 data=body, method='POST', headers={'api-key': key, 'Content-Type': 'application/json'})
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            res = json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'explain error {e.code}: {e.read().decode(errors="ignore")[:200]}')
    data = json.loads(res['choices'][0]['message']['content'] or '{}')
    for k in ('symptoms', 'treatment', 'suggestions'):
        if not isinstance(data.get(k), list):
            data[k] = [str(data[k])] if data.get(k) else []
    data['latency_ms'] = round((time.perf_counter() - t0) * 1000)
    return data


# ----------------------------------------------------------------------------
# Streaming chat: yields the answer piece by piece as Azure writes it
# ----------------------------------------------------------------------------
BLOCKED = "I can't help with that request. Please ask about the app, your result, or liver/knee health basics."
BUSY = "I'm getting a lot of questions right now. Please wait about a minute and ask again."


def chat_stream(messages, context=None):
    ep = os.environ.get('AZURE_OPENAI_ENDPOINT', '').rstrip('/')
    key = os.environ.get('AZURE_OPENAI_KEY', '')
    dep = os.environ.get('AZURE_OPENAI_DEPLOYMENT') or 'gpt-4o-mini'
    sys_msg = SYSTEM
    if context:
        sys_msg += "\n\nUSER'S CURRENT SCREEN / RESULT (JSON):\n" + json.dumps(context)[:4000]
    msgs = [{'role': 'system', 'content': sys_msg}]
    for m in messages[-10:]:
        if m.get('role') in ('user', 'assistant') and m.get('content'):
            msgs.append({'role': m['role'], 'content': str(m['content'])[:2000]})
    body = json.dumps({'messages': msgs, 'temperature': 0.3, 'max_tokens': 450, 'stream': True}).encode()
    req = urllib.request.Request(f'{ep}/openai/deployments/{dep}/chat/completions?api-version={API_VERSION}',
                                 data=body, method='POST', headers={'api-key': key, 'Content-Type': 'application/json'})
    try:
        r = urllib.request.urlopen(req, timeout=40)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors='ignore')[:300]
        if e.code == 429:
            yield BUSY; return
        if e.code == 400 and 'content_filter' in detail:
            yield BLOCKED; return
        print('[assistant stream]', e.code, detail)
        yield 'The assistant is unavailable right now. Please try again in a minute.'; return
    with r:
        for raw in r:
            line = raw.decode('utf-8', errors='ignore').strip()
            if not line.startswith('data:'):
                continue
            data = line[5:].strip()
            if data == '[DONE]':
                break
            try:
                chunk = json.loads(data)
            except ValueError:
                continue
            for ch in chunk.get('choices') or []:
                piece = (ch.get('delta') or {}).get('content')
                if piece:
                    yield piece
                if ch.get('finish_reason') == 'content_filter':
                    yield '\n\n' + BLOCKED
                    return


def list_voices():
    """English voices offered in this Speech region (used to pick the most natural one)."""
    key = os.environ.get('AZURE_SPEECH_KEY', '')
    region = os.environ.get('AZURE_SPEECH_REGION', '').strip().lower().replace(' ', '')
    req = urllib.request.Request(f'https://{region}.tts.speech.microsoft.com/cognitiveservices/voices/list',
                                 headers={'Ocp-Apim-Subscription-Key': key})
    with urllib.request.urlopen(req, timeout=20) as r:
        voices = json.loads(r.read())
    return [{'name': v['ShortName'], 'locale': v['Locale'], 'gender': v.get('Gender'), 'type': v.get('VoiceType'),
             'styles': v.get('StyleList', [])[:6]}
            for v in voices if v['Locale'] in ('en-IN', 'en-US', 'en-GB')]
