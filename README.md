# MediScan AI

![MediScan AI](frontend/public/og-image.png)

**Explainable AI for two organs in one 3D web app.** Upload a liver blood report or a knee X-ray and get the result, *why* the model decided it, a plain-language explanation and a printable report.

> **Live demo:** https://mediscan-ai-theta-bay.vercel.app · Research and learning project, **not a medical device and not medical advice.**

---

## What it does

| | Liver (machine learning) | Knee (deep learning) |
|---|---|---|
| **Input** | Age, sex and 8 liver-function-test values, typed in or **read automatically from a photo/PDF of the lab report** | Knee X-ray (PNG/JPG) |
| **Model** | **RFXG**: Random Forest → XGBoost stacking on out-of-fold RF probabilities + 8 abnormal-range flags | **Hybrid late fusion**: ConvNeXt-Base + Swin-Base + DINO ViT-B/16 (263.9M parameters, 384×384) |
| **Output** | Disease probability + per-marker contributions (tree-path attribution) | Healthy (KL 0–1) / Moderate (KL 2–3) / Severe (KL 4) + **Grad-CAM** heatmap |
| **Held-out test** | **99.56% accuracy**, ROC-AUC **0.9996** (4,338 patients, duplicates removed) | **95.17% accuracy** (95% CI 94.02–96.20), QWK **0.922**, macro AUC **0.996**, 0 Severe→Low errors (1,656 X-rays, patient-level split, 4-view TTA) |

On top of the models:

- **AI explanation** of every result: what it means, possible issue, common symptoms, how doctors usually manage it, what you can do, when to seek urgent care, written like a doctor talking to a patient (no diagnosis, no medicine names or doses).
- **"Ask MediScan" assistant**: streaming chat that only answers questions about the app, the result and the markers, with an animated avatar and a natural neural voice.
- **Lab-report reading**: OCR + a rule-based parser that finds each marker, skips reference ranges and converts units (µmol/L → mg/dL, g/L → g/dL).
- **3D anatomy** from the NIH Human Reference Atlas (Visible Human), with the liver tinting by risk and the knee joint space narrowing with the predicted grade.
- **Printable PDF report** with the AI explanation, recent-analysis history, keyboard and screen-reader support, mobile layout.

## Architecture

```mermaid
flowchart LR
  U[Browser<br/>React + Three.js] -->|HTTPS| L[AWS Lambda<br/>FastAPI in a container]
  L --> LV[Liver RFXG<br/>scikit-learn + XGBoost]
  L --> KN[Knee hybrid<br/>ONNX Runtime INT8, CPU]
  KN -.model downloaded on cold start.- S3[(Amazon S3)]
  L --> DI[Azure AI<br/>Document Intelligence]
  L --> OAI[Azure OpenAI<br/>gpt-4.1-mini]
  L --> SP[Azure AI Speech<br/>neural HD voice]
  U -. static site .- V[Vercel]
```

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Three Fiber / Three.js (custom GLSL shaders), Framer Motion, Zustand |
| Backend | FastAPI, scikit-learn, XGBoost, PyTorch (local GPU) / ONNX Runtime (cloud CPU) |
| Azure AI | Document Intelligence (prebuilt-read OCR), Azure OpenAI (chat + explanations), AI Speech (TTS) |
| AWS | Lambda (container image, Lambda Web Adapter with response streaming), ECR, S3, CloudWatch, Budgets |
| Hosting | Vercel (frontend), AWS Lambda (backend) |

### Deploying a 264M-parameter model on a free CPU tier

The knee network was exported to **ONNX** and quantised to **INT8** (1,097 MB → 323 MB). Checked against the PyTorch model on real test X-rays: **100% identical predictions**, max probability difference 0.047, identical TTA views, Grad-CAM correlation **1.0**. Grad-CAM is computed **analytically** from the ONNX outputs (the fusion head is Linear-BN-ReLU, so the gradient of the class score with respect to the last ConvNeXt stage is a per-channel constant), so no autograd is needed in the cloud. On CPU: about 0.6 s per X-ray (single view) and 2.5 s with 4-view TTA. The container image is 259 MB; the model lives in S3.

Cost controls: per-visitor rate limits, Lambda concurrency limit, zero-spend budget alerts, free tiers only.

## Data-quality fixes in the liver pipeline

| Problem in the original notebooks | Fix in `ml/liver/train_liver.py` |
|---|---|
| Labels were remapped `{1: 0, 2: 1}` (0 = liver patient), but the prediction code reported disease for 1 | Target built explicitly as `disease = (Result == 0)` |
| About half the rows were exact duplicates, so the same patient could be in train and test | Duplicates removed **before** the split (43,278 → 21,690 rows) |
| XGBoost was trained on the Random Forest's predictions for its own training rows (leaky) | XGBoost trained on **out-of-fold** RF probabilities |
| Abnormal-range flags referenced columns that didn't exist, so only 2 of 8 were created | All 8 flags built from the real columns |

## Project structure

```
mediscan-ai/
├── frontend/              React + Three.js website (Vite)
│   └── public/models/     3D anatomy (Human Reference Atlas, CC BY 4.0)
├── backend/
│   ├── app/               FastAPI: liver, knee (PyTorch + ONNX), OCR, assistant, rate limits
│   ├── Dockerfile         AWS Lambda container image
│   └── requirements*.txt  local (GPU) and cloud (CPU) dependencies
└── ml/
    ├── liver/train_liver.py   retrains the liver model
    └── knee/export_onnx.py    exports + verifies the knee model as ONNX / INT8
```

## Run locally

Requirements: Node.js 20+, Python 3.11, and (for the knee model) PyTorch with CUDA.

```bash
# 1. liver model (about 1 minute)
python ml/liver/train_liver.py --data path/to/Dataset.csv

# 2. backend
cd backend
pip install -r requirements.txt
cp .env.example .env          # optional: Azure keys for OCR, assistant and voice
python -m uvicorn app.main:app --reload --port 8000

# 3. frontend (second terminal)
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

Knee weights: set `KNEE_WEIGHTS` to the `.pth` file (PyTorch, GPU), or run `ml/knee/export_onnx.py` and set `KNEE_ENGINE=onnx` (CPU). Without Azure keys the app still works; OCR falls back to local RapidOCR and the AI features are hidden behind a friendly message.

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Status of each model and AI service |
| GET | `/api/liver/info` · `/api/knee/info` | Metrics, reference ranges, sample patients |
| POST | `/api/liver/predict` | Lab values → probability + per-marker contributions |
| POST | `/api/liver/extract` | Lab-report image/PDF → extracted values |
| POST | `/api/knee/predict?tta=true` | X-ray → class probabilities + Grad-CAM |
| POST | `/api/assistant/stream` · `/explain` · `/speak` | Chat (streamed), result explanation, speech |

## Credits

- 3D anatomy: [Human Reference Atlas](https://humanatlas.io) (HuBMAP / NIH), Visible Human Project, CC BY 4.0.
- Knee X-rays: Knee Osteoarthritis Severity Grading Dataset (Chen, Mendeley Data, derived from the Osteoarthritis Initiative).
- Liver data: liver patient dataset used in the original Liver-Disease-Diagnosis project.

## Author

**Setty Bhavithav**, B.Tech CSE (Artificial Intelligence), Amrita Vishwa Vidyapeetham, Amaravati · [Portfolio](https://my-portfolio-five-murex-93.vercel.app) · [LinkedIn](https://linkedin.com/in/setty-bhavithav-690452262) · [GitHub](https://github.com/SettyBhavithav)

---

*Not a medical device. Predictions come from research models and can be wrong. Always consult a qualified doctor.*
