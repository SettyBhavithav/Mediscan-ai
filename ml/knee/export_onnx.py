"""Export the knee hybrid (ConvNeXt + Swin + DINO) to ONNX for CPU hosting, then check it.

Run from the mediscan-ai folder (needs the GPU PyTorch setup you already use, plus onnx/onnxruntime):
    %PY% -m pip install onnx onnxruntime
    %PY% ml\\knee\\export_onnx.py

Writes backend/artifacts/knee/: knee_hybrid.onnx (FP32), knee_hybrid_int8.onnx (smaller/faster), knee_extras.npz,
and onnx_check.json. The check compares ONNX on CPU with the original PyTorch model on real test X-rays
(same 4-view TTA), so you can see that predictions and accuracy are unchanged.
"""
import argparse, glob, json, os, sys, time
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'backend'))
OUT = os.path.join(ROOT, 'backend', 'artifacts', 'knee')
TEST = r'C:\Users\setty\OneDrive\Desktop\projects\KOA-Structured\dataset\test'
TIER = {'0': 0, '1': 0, '2': 1, '3': 1, '4': 2}

ap = argparse.ArgumentParser()
ap.add_argument('--per-class', type=int, default=60, help='test images per class for the check (Severe has 51)')
ap.add_argument('--full', action='store_true', help='check all 1,656 test images (slow on CPU)')
ap.add_argument('--skip-export', action='store_true')
args = ap.parse_args()

import torch
import torchvision.transforms.functional as TF
from app import knee as K
from app import knee_onnx as KO

def step(msg): print(f'\n[{time.strftime("%H:%M:%S")}] {msg}', flush=True)

step('1/5 Loading the PyTorch model (same code and weights as the backend)')
svc = K.KneeService(); svc._load()
if not svc.ready: sys.exit('Could not load the model: ' + str(svc.error))
model = svc.model.float().cpu().eval()

class ExportWrap(torch.nn.Module):
    """Outputs what the CPU service needs: logits, fused features z and the last ConvNeXt stage (for Grad-CAM)."""
    def __init__(self, m): super().__init__(); self.m = m
    def forward(self, x):
        act = self.m.cnn.forward_features(x)
        z = torch.cat([self.m.cnn.forward_head(act), self.m.vit(x), self.m.dino(x)], dim=1)
        return self.m.head(z), z, act

os.makedirs(OUT, exist_ok=True)
fp32 = os.path.join(OUT, 'knee_hybrid.onnx'); int8 = os.path.join(OUT, 'knee_hybrid_int8.onnx')
if not args.skip_export:
    step('2/5 Exporting to ONNX (a few minutes)')
    wrap = ExportWrap(model).eval()
    dummy = torch.randn(2, 3, K.IMG_SIZE, K.IMG_SIZE)
    with torch.inference_mode():
        ref = wrap(dummy)
        assert torch.allclose(ref[0], model(dummy), atol=1e-4), 'export wrapper does not match the model'
    kw = dict(input_names=['x'], output_names=['logits', 'z', 'act'], opset_version=17, do_constant_folding=True,
              dynamic_axes={'x': {0: 'n'}, 'logits': {0: 'n'}, 'z': {0: 'n'}, 'act': {0: 'n'}})
    try:
        torch.onnx.export(wrap, dummy, fp32, dynamo=False, **kw)   # newer PyTorch: use the classic exporter
    except TypeError:
        torch.onnx.export(wrap, dummy, fp32, **kw)                 # older PyTorch
    print(f'   FP32 model: {os.path.getsize(fp32)/1e6:.0f} MB')
    step('3/5 Making an INT8 version (about 4x smaller)')
    from onnxruntime.quantization import QuantType, quantize_dynamic
    quantize_dynamic(fp32, int8, weight_type=QuantType.QInt8, op_types_to_quantize=['MatMul', 'Gemm'])
    print(f'   INT8 model: {os.path.getsize(int8)/1e6:.0f} MB')

# head weights for analytic Grad-CAM + exact pixel maps of the TTA rotations (same as torchvision)
h = model.head
bn = lambda b: ((b.weight / torch.sqrt(b.running_var + b.eps)).detach(), (b.bias - b.running_mean * b.weight / torch.sqrt(b.running_var + b.eps)).detach())
a1, c1 = bn(h[1]); a2, c2 = bn(h[5])
# built on the same device as the reference run (GPU), so edge pixels round exactly the same way
dev_rot = 'cuda' if torch.cuda.is_available() else 'cpu'
idx = torch.arange(K.IMG_SIZE * K.IMG_SIZE, dtype=torch.float32, device=dev_rot).view(1, 1, K.IMG_SIZE, K.IMG_SIZE)
rot = lambda d: TF.rotate(idx, d, interpolation=TF.InterpolationMode.NEAREST, fill=-1.0).view(-1).round().long().cpu().numpy().astype(np.int32)
ln = model.cnn.head.norm
np.savez(os.path.join(OUT, 'knee_extras.npz'),
         W1=h[0].weight.detach().numpy(), b1=h[0].bias.detach().numpy(), a1=a1.numpy(), c1=c1.numpy(),
         W2=h[4].weight.detach().numpy(), b2=h[4].bias.detach().numpy(), a2=a2.numpy(), c2=c2.numpy(),
         W3=h[8].weight.detach().numpy(), b3=h[8].bias.detach().numpy(),
         ln_w=ln.weight.detach().numpy(), ln_b=ln.bias.detach().numpy(), ln_eps=np.float32(ln.eps),
         rot_p5=rot(5.0), rot_m5=rot(-5.0))


step('4/5 Checking ONNX against PyTorch on real test X-rays')
files = []
for g in sorted(os.listdir(TEST)):
    fs = sorted(glob.glob(os.path.join(TEST, g, '*.png')))
    files += [(f, TIER[g]) for f in fs]
if not args.full:
    rng = np.random.default_rng(0); pick = []
    for c in (0, 1, 2):
        cand = [t for t in files if t[1] == c]
        pick += [cand[i] for i in sorted(rng.choice(len(cand), min(args.per_class, len(cand)), replace=False))]
    files = pick
print(f'   {len(files)} images')

import onnxruntime as ort
ex = dict(np.load(os.path.join(OUT, 'knee_extras.npz')))
sessions = {name: ort.InferenceSession(p, providers=['CPUExecutionProvider']) for name, p in (('fp32', fp32), ('int8', int8))}
dev = 'cuda' if torch.cuda.is_available() else 'cpu'
gpu_model = svc.model.float().to(dev).eval()
res = {k: {'pred': [], 'probs': [], 'ms': []} for k in ('torch', 'fp32', 'int8')}
cam_corr, y_true, view_diff = [], [], []
for i, (f, y) in enumerate(files):
    img = Image.open(f).convert('RGB').resize((K.IMG_SIZE, K.IMG_SIZE), Image.BILINEAR)
    x = (np.asarray(img, dtype=np.float32) / 255.0).transpose(2, 0, 1)
    y_true.append(y)
    # PyTorch reference (same views as the backend / re-run)
    xt = torch.from_numpy(x)[None].to(dev)
    with torch.inference_mode():
        vt = torch.cat([xt, torch.flip(xt, dims=[3]), TF.rotate(xt, 5.0, interpolation=TF.InterpolationMode.NEAREST, fill=0.0),
                        TF.rotate(xt, -5.0, interpolation=TF.InterpolationMode.NEAREST, fill=0.0)])
        t0 = time.perf_counter(); pt = torch.softmax(gpu_model(svc._norm(vt)), 1).mean(0).cpu().numpy(); res['torch']['ms'].append((time.perf_counter() - t0) * 1000)
    res['torch']['pred'].append(int(pt.argmax())); res['torch']['probs'].append(pt)
    if i < 5:
        diff = np.abs(KO.views(x, ex) - vt.cpu().numpy()) > 1e-6
        view_diff.append(float(diff.mean()))
    for name, sess in sessions.items():
        t0 = time.perf_counter()
        lg, z, act = sess.run(['logits', 'z', 'act'], {'x': KO.normalize(KO.views(x, ex))})
        e = np.exp(lg - lg.max(1, keepdims=True)); p = (e / e.sum(1, keepdims=True)).mean(0)
        res[name]['ms'].append((time.perf_counter() - t0) * 1000)
        res[name]['pred'].append(int(p.argmax())); res[name]['probs'].append(p)
        if name == 'fp32' and i < 12:  # Grad-CAM: analytic (ONNX) vs autograd (PyTorch)
            c_onnx = KO.gradcam(z[0], act[0], int(p.argmax()), ex)
            svc.model = gpu_model; svc.device = dev
            c_torch = svc._gradcam(xt, int(p.argmax()))
            cam_corr.append(float(np.corrcoef(c_onnx.ravel(), c_torch.ravel())[0, 1]))
    if (i + 1) % 20 == 0: print(f'   {i + 1}/{len(files)}', flush=True)

step('5/5 Results')
y = np.array(y_true); report = {'images': len(files), 'full_test_set': args.full}
for k, r in res.items():
    pred = np.array(r['pred']); probs = np.array(r['probs'])
    report[k] = {'accuracy_%': round(100 * float((pred == y).mean()), 2), 'mean_ms_per_image': round(float(np.mean(r['ms'][3:] or r['ms'])), 1)}
    if k != 'torch':
        report[k]['same_prediction_as_pytorch_%'] = round(100 * float((pred == np.array(res['torch']['pred'])).mean()), 2)
        report[k]['max_probability_difference'] = round(float(np.abs(probs - np.array(res['torch']['probs'])).max()), 4)
        report[k]['size_MB'] = round(os.path.getsize(fp32 if k == 'fp32' else int8) / 1e6)
report['tta_view_pixels_different_%'] = round(100 * float(np.mean(view_diff)), 4)
report['gradcam_correlation_onnx_vs_pytorch'] = round(float(np.mean(cam_corr)), 4) if cam_corr else None
print(json.dumps(report, indent=2))
json.dump(report, open(os.path.join(OUT, 'onnx_check.json'), 'w'), indent=2)
print('\nSaved to backend/artifacts/knee/onnx_check.json. Paste the Results above to Claude.')
