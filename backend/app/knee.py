"""Knee OA service: the ConvNeXt + Swin + DINO hybrid (3 classes, 384x384) with TTA and Grad-CAM.

Model definition, preprocessing and TTA views are the same as KOA-Rerun/rerun_eval.py,
so predictions here match the numbers in your re-run (Hybrid TTA4 = 95.17% on dataset/test).
"""
import base64
import io
import os
import threading
import time

import numpy as np
from PIL import Image

DEFAULT_WEIGHTS = r'C:\Users\setty\OneDrive\Desktop\projects\KOA-Structured\3_Model_Weights\hybrid_model_no_leakage.pth'
WEIGHTS = os.environ.get('KNEE_WEIGHTS', DEFAULT_WEIGHTS)

IMG_SIZE = 384
CLASSES = ['Healthy', 'Moderate', 'Severe']
KL_RANGE = {'Healthy': 'KL 0-1', 'Moderate': 'KL 2-3', 'Severe': 'KL 4'}
MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


def _turbo(x):
    """Google's Turbo colormap (polynomial approximation). x in [0,1] -> RGB uint8."""
    x = np.clip(x, 0, 1)[..., None]
    c = np.array([
        [0.13572138, 4.61539260, -42.66032258, 132.13108234, -152.94239396, 59.28637943],
        [0.09140261, 2.19418839, 4.84296658, -14.18503333, 4.27729857, 2.82956604],
        [0.10667330, 12.64194608, -60.58204836, 110.36276771, -89.90310912, 27.34824973],
    ])
    powers = np.concatenate([x ** i for i in range(6)], axis=-1)
    rgb = np.einsum('...k,ck->...c', powers, c)
    return (np.clip(rgb, 0, 1) * 255).astype(np.uint8)


def _b64(img: Image.Image, fmt='JPEG'):
    buf = io.BytesIO()
    img.save(buf, format=fmt, quality=90)
    return f'data:image/{fmt.lower()};base64,' + base64.b64encode(buf.getvalue()).decode()


class KneeService:
    def __init__(self):
        self.ready = False
        self.loading = False
        self.error = None
        self.device = None

    def load_async(self):
        if self.loading or self.ready:
            return
        self.loading = True
        threading.Thread(target=self._load, daemon=True).start()

    def _load(self):
        t0 = time.time()
        try:
            import timm
            import torch
            import torch.nn as nn

            class HybridModel(nn.Module):
                def __init__(self):
                    super().__init__()
                    self.cnn = timm.create_model('convnext_base', pretrained=False, num_classes=0)
                    self.vit = timm.create_model('swin_base_patch4_window12_384', pretrained=False, num_classes=0)
                    self.dino = timm.create_model('vit_base_patch16_224.dino', pretrained=False,
                                                  num_classes=0, img_size=384)
                    dim = self.cnn.num_features + self.vit.num_features + self.dino.num_features
                    self.head = nn.Sequential(
                        nn.Linear(dim, 1024), nn.BatchNorm1d(1024), nn.ReLU(), nn.Dropout(0.5),
                        nn.Linear(1024, 512), nn.BatchNorm1d(512), nn.ReLU(), nn.Dropout(0.4),
                        nn.Linear(512, len(CLASSES)))

                def forward(self, x):
                    f = torch.cat([self.cnn(x), self.vit(x), self.dino(x)], dim=1)
                    return self.head(f)

            if not os.path.exists(WEIGHTS):
                raise FileNotFoundError(f'Weights not found: {WEIGHTS}  (set KNEE_WEIGHTS to the .pth path)')

            model = HybridModel()
            try:
                sd = torch.load(WEIGHTS, map_location='cpu', weights_only=False, mmap=True)
            except TypeError:
                sd = torch.load(WEIGHTS, map_location='cpu')
            sd = {k.replace('module.', ''): v for k, v in sd.items()}
            own = model.state_dict()
            ok = {k: v for k, v in sd.items() if k in own and v.shape == own[k].shape}
            model.load_state_dict(ok, strict=False)
            self.loaded_tensors = f'{len(ok)}/{len(own)}'
            if len(ok) != len(own):
                print(f'[knee] WARNING: only {self.loaded_tensors} weight tensors matched')

            self.torch = torch
            self.device = 'cuda' if torch.cuda.is_available() else 'cpu'
            self.model = model.to(self.device).eval()
            self.gpu = torch.cuda.get_device_name(0) if self.device == 'cuda' else None
            self.ready = True
            print(f'[knee] model ready on {self.device} in {time.time() - t0:.1f}s ({self.loaded_tensors} tensors)')
        except Exception as e:
            self.error = f'{type(e).__name__}: {e}'
            print('[knee] failed to load:', self.error)
        finally:
            self.loading = False

    # ------------------------------------------------------------------
    def _tensor(self, img: Image.Image):
        torch = self.torch
        img = img.convert('RGB').resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)
        x = torch.from_numpy(np.asarray(img, dtype=np.float32) / 255.0).permute(2, 0, 1)[None]
        return img, x.to(self.device)

    def _norm(self, x):
        torch = self.torch
        m = torch.tensor(MEAN, device=x.device).view(1, 3, 1, 1)
        s = torch.tensor(STD, device=x.device).view(1, 3, 1, 1)
        return (x - m) / s

    def _views(self, x):
        import torchvision.transforms.functional as TF
        nearest = TF.InterpolationMode.NEAREST
        return self.torch.cat([x, self.torch.flip(x, dims=[3]),
                               TF.rotate(x, 5.0, interpolation=nearest, fill=0.0),
                               TF.rotate(x, -5.0, interpolation=nearest, fill=0.0)])

    def _gradcam(self, x, cls):
        """Grad-CAM on the last ConvNeXt stage, for the class the hybrid predicted."""
        torch = self.torch
        store = {}
        layer = self.model.cnn.stages[-1]
        h = layer.register_forward_hook(lambda m, i, o: store.__setitem__('act', o))
        try:
            with torch.enable_grad():
                xx = self._norm(x).clone().requires_grad_(False)
                logits = self.model(xx)
                act = store['act']
                grad = torch.autograd.grad(logits[0, cls], act)[0]
        finally:
            h.remove()
        w = grad.mean(dim=(2, 3), keepdim=True)
        cam = torch.relu((w * act).sum(dim=1, keepdim=True))
        cam = torch.nn.functional.interpolate(cam, size=(IMG_SIZE, IMG_SIZE), mode='bilinear', align_corners=False)
        cam = cam[0, 0].detach().float().cpu().numpy()
        cam -= cam.min()
        return cam / (cam.max() + 1e-8)

    def predict(self, data: bytes, tta: bool = True):
        torch = self.torch
        t0 = time.perf_counter()
        img = Image.open(io.BytesIO(data))
        rgb = np.asarray(img.convert('RGB'), dtype=np.float32)
        colourfulness = float(np.mean(np.std(rgb, axis=2)))
        warning = None
        if colourfulness > 18:
            warning = 'This image looks like a colour photo, not a knee X-ray. The result may be meaningless.'

        shown, x = self._tensor(img)
        with torch.inference_mode():
            batch = self._views(x) if tta else x
            if self.device == 'cuda':
                with torch.autocast('cuda', dtype=torch.float16):
                    logits = self.model(self._norm(batch))
            else:
                logits = self.model(self._norm(batch))
            probs = torch.softmax(logits.float(), dim=1).mean(dim=0).cpu().numpy()
        t_pred = time.perf_counter() - t0

        cls = int(probs.argmax())
        cam = self._gradcam(x, cls)
        gray = np.asarray(shown.convert('L'), dtype=np.float32) / 255.0
        heat = _turbo(cam).astype(np.float32)
        a = (0.15 + 0.55 * cam)[..., None]
        overlay = (np.repeat(gray[..., None], 3, axis=2) * 255 * (1 - a) + heat * a).astype(np.uint8)

        # where on the image the model looked most (for the 3D marker), 0-1 coords
        yy, xx = np.unravel_index(np.argmax(cam), cam.shape)

        return {
            'label': CLASSES[cls],
            'kl_range': KL_RANGE[CLASSES[cls]],
            'class_index': cls,
            'confidence': round(float(probs[cls]), 4),
            'probabilities': [{'label': c, 'kl_range': KL_RANGE[c], 'p': round(float(p), 4)}
                              for c, p in zip(CLASSES, probs)],
            'tta_views': 4 if tta else 1,
            'focus': {'x': round(xx / IMG_SIZE, 3), 'y': round(yy / IMG_SIZE, 3)},
            'image': _b64(shown.convert('RGB')),
            'gradcam': _b64(Image.fromarray(overlay)),
            'warning': warning,
            'latency_ms': {'prediction': round(t_pred * 1000), 'total': round((time.perf_counter() - t0) * 1000)},
            'device': self.device,
        }

    def info(self):
        return {
            'ready': self.ready, 'loading': self.loading, 'error': self.error,
            'device': self.device, 'gpu': getattr(self, 'gpu', None),
            'weights': os.path.basename(WEIGHTS), 'classes': CLASSES, 'input': f'{IMG_SIZE}x{IMG_SIZE}',
            'engine': 'pytorch-' + (self.device or 'cpu'), 'default_tta': self.device == 'cuda',
            'model': 'Hybrid late fusion: ConvNeXt-Base + Swin-Base + DINO ViT-B/16 (263.9M params)',
            'metrics': {  # from KOA-Rerun results/run_20261213_204210/SUMMARY.md, dataset/test (1,656 images)
                'test_images': 1656,
                'static': {'accuracy': 93.12, 'qwk': 0.889, 'macro_auc': 0.990},
                'tta4': {'accuracy': 95.17, 'ci95': [94.02, 96.20], 'f1': 95.61, 'sensitivity': 95.00,
                         'specificity': 96.51, 'qwk': 0.922, 'macro_auc': 0.996},
                'severe_to_low_errors': 0,
            },
        }
