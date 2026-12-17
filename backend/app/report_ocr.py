"""Read a liver function test (LFT) report and pull out the values the model needs.

Text sources, best first:
  1. PDF with a text layer -> read the text directly (pypdf), no OCR needed.
  2. Azure AI Document Intelligence (prebuilt-read), if AZURE_DI_ENDPOINT and AZURE_DI_KEY are set.
  3. Local OCR with RapidOCR (ONNX, runs on CPU, no internet needed after install).
Then a rule-based parser finds each marker, its value and unit, and converts units.
"""
import io
import json
import os
import re
import time
import urllib.request

KEYS = ['age', 'gender', 'tbil', 'dbil', 'alkphos', 'sgpt', 'sgot', 'tp', 'alb', 'ag']

# order matters: more specific patterns first (A/G before albumin, direct before total, ...)
PATTERNS = [
    ('ag', r'\ba\s*[/:]\s*g\b|albumin\s*[/:]\s*globulin|a\s*/\s*g\s*ratio|alb\s*/\s*glob'),
    ('dbil', r'(?<!in)direct\s*bilirubin|bilirubin[\s,\-–(]*(?<!in)direct|conjugated\s*bilirubin|\bd\.?\s*bil'),
    ('tbil', r'total\s*bilirubin|bilirubin[\s,\-–(]*total|serum\s*bilirubin|\bt\.?\s*bil'),
    ('alkphos', r'alkaline\s*phosph|alk\.?\s*phos|\balp\b'),
    ('sgpt', r'\bs\.?\s*g\.?\s*p\.?\s*t\b|\balt\b|alanine\s*amino|alanine\s*transaminase'),
    ('sgot', r'\bs\.?\s*g\.?\s*o\.?\s*t\b|\bast\b|aspartate\s*amino|aspartate\s*transaminase'),
    ('tp', r'total\s*protein|protein[\s,\-–(]*total|\bt\.?\s*protein'),
    ('alb', r'albumin(?!\s*[/:])'),
]
SKIP = {'alb': r'globulin|ratio|micro', 'tbil': r'indirect', 'tp': r'urine'}
NUM = r'(?<![\d.])(\d{1,4}(?:[.,]\d{1,3})?)(?![\d])'


def _number_after(line, start):
    """First number after the marker name, ignoring the two ends of a reference range."""
    rest = line[start:]
    for m in re.finditer(NUM, rest):
        before = rest[max(0, m.start() - 4):m.start()]
        after = rest[m.end():m.end() + 6]
        if re.search(r'[-–~]\s*$', before) or re.match(r'\s*[-–~]\s*\d', after):
            continue  # part of "0.2 - 1.2"
        try:
            return float(m.group(1).replace(',', '.')), rest[m.end():m.end() + 14].lower()
        except ValueError:
            continue
    return None, ''


def parse_lft(lines):
    """lines: list of text lines from the report -> (values, found_keys, notes)."""
    values, notes = {}, []
    text = '\n'.join(lines)

    m = re.search(r'\bage\s*(?:/\s*sex)?\s*[:\-]?\s*(\d{1,3})\s*(?:y|yrs|years)?', text, re.I)
    if m and 0 < int(m.group(1)) < 111:
        values['age'] = float(m.group(1))
    if re.search(r'(sex|gender)\s*[:/\-]?\s*(?:\d{1,3}\s*\w*\s*/\s*)?f(emale)?\b|\bfemale\b|/\s*f\b', text, re.I):
        values['gender'] = 2
    elif re.search(r'(sex|gender)\s*[:/\-]?\s*(?:\d{1,3}\s*\w*\s*/\s*)?m(ale)?\b|\bmale\b|/\s*m\b', text, re.I):
        values['gender'] = 1

    for line in lines:
        low = line.lower()
        for key, pat in PATTERNS:
            if key in values:
                continue
            m = re.search(pat, low)
            if not m or (key in SKIP and re.search(SKIP[key], low)):
                continue
            v, unit = _number_after(low, m.end())
            if v is None:
                continue
            # unit conversions to what the model was trained on
            if key in ('tbil', 'dbil') and re.search(r'[uµμ]\s*mol', unit):
                v = round(v / 17.1, 2); notes.append(f'{key}: converted µmol/L → mg/dL')
            if key in ('tp', 'alb') and re.search(r'g\s*/\s*l\b', unit) and not re.search(r'g\s*/\s*dl', unit):
                v = round(v / 10, 2); notes.append(f'{key}: converted g/L → g/dL')
            values[key] = v
            break  # one marker per line

    # derive what can be derived
    if 'ag' not in values and 'alb' in values and 'tp' in values and values['tp'] > values['alb']:
        values['ag'] = round(values['alb'] / (values['tp'] - values['alb']), 2)
        notes.append('A/G ratio calculated from albumin and total protein')
    found = [k for k in KEYS if k in values]
    return values, found, notes


# ----------------------------------------------------------------------------
# text extraction
# ----------------------------------------------------------------------------
def _pdf_text(data):
    try:
        from pypdf import PdfReader
    except ImportError:
        return None
    reader = PdfReader(io.BytesIO(data))
    text = '\n'.join((p.extract_text() or '') for p in reader.pages[:3])
    return [l for l in text.splitlines() if l.strip()] if len(text.strip()) > 40 else None


def _pdf_to_image(data):
    import pypdfium2 as pdfium  # pip install pypdfium2
    pdf = pdfium.PdfDocument(data)
    img = pdf[0].render(scale=2.2).to_pil()
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def _azure_read(data):
    ep = os.environ.get('AZURE_DI_ENDPOINT', '').rstrip('/')
    key = os.environ.get('AZURE_DI_KEY', '')
    if not ep or not key:
        return None
    url = f'{ep}/documentintelligence/documentModels/prebuilt-read:analyze?api-version=2024-11-30'
    req = urllib.request.Request(url, data=data, method='POST', headers={
        'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/octet-stream'})
    with urllib.request.urlopen(req, timeout=30) as r:
        op = r.headers['Operation-Location']
    for _ in range(40):
        time.sleep(0.6)
        with urllib.request.urlopen(urllib.request.Request(op, headers={'Ocp-Apim-Subscription-Key': key}), timeout=30) as r:
            res = json.loads(r.read())
        if res.get('status') == 'succeeded':
            # Azure returns each table cell as its own line, so rebuild rows from the box positions
            out = []
            for page in res['analyzeResult']['pages']:
                k = 100 if page.get('unit') == 'inch' else 1  # PDFs come back in inches
                items = []
                for ln in page.get('lines', []):
                    poly = ln.get('polygon') or []
                    if len(poly) < 8:
                        items.append((0, len(items) * 1000, 1, ln['content'])); continue
                    xs, ys = poly[0::2], poly[1::2]
                    items.append((min(xs) * k, sum(ys) / len(ys) * k, (max(ys) - min(ys)) * k, ln['content']))
                out += _rows(items)
            return out
        if res.get('status') == 'failed':
            raise RuntimeError('Azure Document Intelligence could not read this document.')
    raise RuntimeError('Azure Document Intelligence timed out.')


_ocr = None


def _local_ocr(image_bytes):
    """RapidOCR -> list of (x, y, h, text). Supports the old and new package names."""
    global _ocr
    if _ocr is None:
        try:
            from rapidocr_onnxruntime import RapidOCR  # pip install rapidocr_onnxruntime
        except ImportError:
            try:
                from rapidocr import RapidOCR  # newer package name
            except ImportError:
                raise RuntimeError('No OCR engine installed. Run:  python -m pip install rapidocr_onnxruntime')
        _ocr = RapidOCR()
    out = _ocr(image_bytes)
    items = []
    if isinstance(out, tuple):  # rapidocr_onnxruntime: (result, elapse)
        for box, text, _score in (out[0] or []):
            ys = [p[1] for p in box]; xs = [p[0] for p in box]
            items.append((min(xs), sum(ys) / 4, max(ys) - min(ys), text))
    else:  # rapidocr >= 2: object with boxes / txts
        for box, text in zip(out.boxes if out.boxes is not None else [], out.txts or []):
            ys = [p[1] for p in box]; xs = [p[0] for p in box]
            items.append((min(xs), sum(ys) / 4, max(ys) - min(ys), text))
    return _rows(items)


def _rows(items):
    """Group OCR boxes into text lines (same row = similar y), left to right."""
    items.sort(key=lambda t: t[1])
    rows, cur, cur_y, cur_h = [], [], None, None
    for x, y, h, t in items:
        if cur and abs(y - cur_y) > max(8, 0.6 * cur_h):
            rows.append(cur); cur = []
        if not cur:
            cur_y, cur_h = y, max(h, 1)
        cur.append((x, t))
    if cur:
        rows.append(cur)
    return [' '.join(t for _, t in sorted(r)) for r in rows]


def extract(data: bytes, filename: str = ''):
    t0 = time.perf_counter()
    is_pdf = data[:4] == b'%PDF' or filename.lower().endswith('.pdf')
    lines, engine = None, None
    if is_pdf:
        lines = _pdf_text(data)
        engine = 'PDF text layer' if lines else None
    if lines is None:
        try:
            lines = _azure_read(data)
            engine = 'Azure AI Document Intelligence (prebuilt-read)' if lines is not None else None
        except Exception as e:
            print('[report] Azure failed, using local OCR:', e)
    if lines is None:
        img = _pdf_to_image(data) if is_pdf else data
        lines = _local_ocr(img)
        engine = 'RapidOCR (local, on-device)'
    values, found, notes = parse_lft(lines)
    return {
        'values': values,
        'found': found,
        'missing': [k for k in KEYS if k not in found],
        'notes': notes,
        'engine': engine,
        'lines': lines[:80],
        'latency_ms': round((time.perf_counter() - t0) * 1000),
    }
