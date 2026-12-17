"""Knee OA model on CPU with ONNX Runtime (no PyTorch, no GPU): for cheap cloud hosting.

Files (made by ml/knee/export_onnx.py), in KNEE_ONNX_DIR (default backend/artifacts/knee):
  knee_hybrid.onnx      the ConvNeXt + Swin + DINO hybrid; outputs logits, fused features z, last ConvNeXt stage
  knee_extras.npz       head weights (for Grad-CAM) and the exact pixel maps of the +-5 degree TTA rotations
Same preprocessing, TTA views and Grad-CAM as the PyTorch service in knee.py.
"""
import io
import os
import time

import numpy as np
from PIL import Image

from .knee import CLASSES, IMG_SIZE, KL_RANGE, MEAN, STD, KneeService, _b64, _turbo

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ONNX_DIR = os.environ.get('KNEE_ONNX_DIR', os.path.join(HERE, 'artifacts', 'knee'))
MODEL_FILE = os.environ.get('KNEE_ONNX_FILE', 'knee_hybrid_int8.onnx')   # INT8: same predictions, 3.4x smaller
MODEL_S3 = os.environ.get('KNEE_ONNX_S3', '')  # e.g. s3://my-bucket/knee_hybrid_int8.onnx (cloud: model kept out of the image)


def _model_path():
    """Local file, or download once from S3 into /tmp (Lambda's scratch disk) on a cold start."""
    if not MODEL_S3:
        return os.path.join(ONNX_DIR, MODEL_FILE)
    local = os.path.join('/tmp', os.path.basename(MODEL_S3))
    if not os.path.exists(local):
        import boto3
        bucket, key = MODEL_S3[5:].split('/', 1)
        t0 = time.time()
        boto3.client('s3').download_file(bucket, key, local + '.part')
        os.replace(local + '.part', local)
        print(f'[knee] downloaded model from S3 in {time.time() - t0:.1f}s')
    return local


def views(x, ex):
    """x: (3,H,W) float in [0,1] -> (4,3,H,W): original, mirrored, rotated +5 and -5 degrees (fill 0)."""
    flat = x.reshape(3, -1)
    out = [x, x[:, :, ::-1]]
    for key in ('rot_p5', 'rot_m5'):
        idx = ex[key]
        v = flat[:, np.clip(idx, 0, None)]
        v[:, idx < 0] = 0.0
        out.append(v.reshape(x.shape))
    return np.stack(out).astype(np.float32)


def normalize(b):
    m = np.array(MEAN, np.float32).reshape(1, 3, 1, 1)
    s = np.array(STD, np.float32).reshape(1, 3, 1, 1)
    return (b - m) / s


def gradcam(z, act, cls, ex):
    """Exact Grad-CAM on the last ConvNeXt stage, computed analytically.

    logits = head(z), z = [LayerNorm(GAP(act)), swin, dino]. The head is Linear-BN-ReLU-Linear-BN-ReLU-Linear,
    so d logit / d act is a per-channel constant that we can get with a few matrix products.
    """
    u1 = ex['W1'] @ z + ex['b1']
    h1p = ex['a1'] * u1 + ex['c1']
    h1 = np.maximum(h1p, 0)
    u2 = ex['W2'] @ h1 + ex['b2']
    h2p = ex['a2'] * u2 + ex['c2']
    g = ex['W3'][cls] * (h2p > 0) * ex['a2']          # d logit / d u2
    g = (ex['W2'].T @ g) * (h1p > 0) * ex['a1']       # d logit / d u1
    gf = (ex['W1'].T @ g)[: act.shape[0]]               # d logit / d (ConvNeXt features after LayerNorm)
    p = act.mean(axis=(1, 2))                            # global average pool
    mu, var = p.mean(), p.var()
    sig = np.sqrt(var + float(ex['ln_eps']))
    xh = (p - mu) / sig
    v = gf * ex['ln_w']
    gp = (v - v.mean() - xh * (v * xh).mean()) / sig    # back through LayerNorm
    cam = np.maximum(np.tensordot(gp, act, axes=(0, 0)), 0)  # channel weights = mean gradient (constant / HW)
    cam = np.asarray(Image.fromarray(cam.astype(np.float32), mode='F').resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR))
    cam = cam - cam.min()
    return cam / (cam.max() + 1e-8)


class KneeOnnxService(KneeService):
    """Same API as KneeService (info, predict), but runs the exported ONNX model on CPU."""

    def __init__(self):
        super().__init__()
        self.device = 'cpu'

    def _load(self):
        t0 = time.time()
        try:
            import onnxruntime as ort
            path = _model_path()
            if not os.path.exists(path):
                raise FileNotFoundError(f'ONNX model not found: {path} (run ml/knee/export_onnx.py)')
            opts = ort.SessionOptions()
            opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            self.sess = ort.InferenceSession(path, opts, providers=['CPUExecutionProvider'])
            self.ex = dict(np.load(os.path.join(ONNX_DIR, 'knee_extras.npz')))
            self.ready = True
            print(f'[knee] ONNX model ready on CPU in {time.time() - t0:.1f}s ({os.path.basename(path)})')
        except Exception as e:
            self.error = f'{type(e).__name__}: {e}'
            print('[knee] failed to load ONNX model:', self.error)
        finally:
            self.loading = False

    def run(self, batch):
        logits, z, act = self.sess.run(['logits', 'z', 'act'], {'x': normalize(batch)})
        return logits, z, act

    def predict(self, data: bytes, tta: bool = True):
        t0 = time.perf_counter()
        img = Image.open(io.BytesIO(data))
        rgb = np.asarray(img.convert('RGB'), dtype=np.float32)
        warning = None
        if float(np.mean(np.std(rgb, axis=2))) > 18:
            warning = 'This image looks like a colour photo, not a knee X-ray. The result may be meaningless.'
        shown = img.convert('RGB').resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)
        x = (np.asarray(shown, dtype=np.float32) / 255.0).transpose(2, 0, 1)
        batch = views(x, self.ex) if tta else x[None]
        logits, z, act = self.run(batch)
        e = np.exp(logits - logits.max(1, keepdims=True))
        probs = (e / e.sum(1, keepdims=True)).mean(0)
        t_pred = time.perf_counter() - t0

        cls = int(probs.argmax())
        cam = gradcam(z[0], act[0], cls, self.ex)
        gray = np.asarray(shown.convert('L'), dtype=np.float32) / 255.0
        heat = _turbo(cam).astype(np.float32)
        a = (0.15 + 0.55 * cam)[..., None]
        overlay = (np.repeat(gray[..., None], 3, axis=2) * 255 * (1 - a) + heat * a).astype(np.uint8)
        yy, xx = np.unravel_index(np.argmax(cam), cam.shape)
        return {
            'label': CLASSES[cls], 'kl_range': KL_RANGE[CLASSES[cls]], 'class_index': cls,
            'confidence': round(float(probs[cls]), 4),
            'probabilities': [{'label': c, 'kl_range': KL_RANGE[c], 'p': round(float(p), 4)} for c, p in zip(CLASSES, probs)],
            'tta_views': 4 if tta else 1,
            'focus': {'x': round(xx / IMG_SIZE, 3), 'y': round(yy / IMG_SIZE, 3)},
            'image': _b64(shown), 'gradcam': _b64(Image.fromarray(overlay)), 'warning': warning,
            'latency_ms': {'prediction': round(t_pred * 1000), 'total': round((time.perf_counter() - t0) * 1000)},
            'device': 'cpu',
        }

    def info(self):
        i = super().info()
        i.update({'engine': 'onnx-cpu', 'weights': os.path.basename(MODEL_S3 or MODEL_FILE), 'default_tta': False})
        return i
