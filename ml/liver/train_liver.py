"""
Train the liver model (RFXG: Random Forest -> XGBoost) and save it for the backend.

Run from the mediscan-ai folder:
    python ml/liver/train_liver.py --data "C:/Users/setty/OneDrive/Desktop/projects/Liver-Disease-Diagnosis/dataset/Dataset.csv"

What this version fixes compared with the original Colab notebook
-----------------------------------------------------------------
1. Labels. The preprocessing notebook mapped the original ILPD labels {1: 0, 2: 1},
   so in Dataset.csv  Result 0 = liver patient  and  Result 1 = healthy.
   Here we turn that into an explicit target  disease = 1  so nothing downstream
   can get it backwards.
2. Duplicates. About half of Dataset.csv is exact duplicate rows. If a row sits
   in both the training and the test split, the test score is inflated. We drop
   exact duplicates BEFORE splitting.
3. Stacking. The notebook trained XGBoost on the Random Forest's probabilities
   for its own training rows. A Random Forest is almost always right on rows it
   was trained on, so XGBoost only ever saw "perfect" inputs. Here XGBoost is
   trained on out-of-fold RF probabilities (cross_val_predict), which is the
   standard way to stack models.
4. Abnormal flags. The notebook looked for columns named "SGPT", "ALB", ...
   which do not exist in the CSV, so only the two bilirubin flags were ever
   created. Here all eight flags are created from the real column names.

Outputs (in backend/artifacts/liver/):
    rf.joblib, stacker.joblib, meta.json (features, ranges, metrics, samples)
"""
import argparse
import json
import os
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score,
                             precision_score, recall_score, roc_auc_score)
from sklearn.model_selection import (StratifiedKFold, cross_val_predict,
                                     train_test_split)

try:
    from xgboost import XGBClassifier
    HAVE_XGB = True
except ImportError:  # lets the script run (with a warning) where xgboost is not installed
    from sklearn.ensemble import HistGradientBoostingClassifier
    HAVE_XGB = False

SEED = 42
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, '..', '..', 'backend', 'artifacts', 'liver'))

# key -> (column name in Dataset.csv, label shown in the app, unit, normal low, normal high)
MARKERS = {
    'age':     ('Age of the patient', 'Age', 'years', None, None),
    'gender':  ('Gender', 'Sex', '', None, None),
    'tbil':    ('Total Bilirubin', 'Total Bilirubin', 'mg/dL', 0.1, 1.2),
    'dbil':    ('Direct Bilirubin', 'Direct Bilirubin', 'mg/dL', 0.0, 0.3),
    'alkphos': ('Alkphos Alkaline Phosphotase', 'Alkaline Phosphatase (ALP)', 'IU/L', 44, 147),
    'sgpt':    ('Sgpt Alamine Aminotransferase', 'ALT (SGPT)', 'U/L', 7, 56),
    'sgot':    ('Sgot Aspartate Aminotransferase', 'AST (SGOT)', 'U/L', 10, 40),
    'tp':      ('Total Protiens', 'Total Proteins', 'g/dL', 6.0, 8.3),
    'alb':     ('ALB Albumin', 'Albumin', 'g/dL', 3.5, 5.0),
    'ag':      ('A/G Ratio Albumin and Globulin Ratio', 'A/G Ratio', 'ratio', 1.1, 2.5),
}
FLAG_KEYS = [k for k, v in MARKERS.items() if v[3] is not None]


def build_features(df):
    """df has one column per MARKERS key. Adds an _abn flag for every lab marker."""
    X = df[list(MARKERS)].astype(float).copy()
    for k in FLAG_KEYS:
        lo, hi = MARKERS[k][3], MARKERS[k][4]
        X[f'{k}_abn'] = ((X[k] < lo) | (X[k] > hi)).astype(float)
    return X


def scores(y, p, thr=0.5):
    pred = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return {
        'accuracy': round(float(accuracy_score(y, pred)) * 100, 2),
        'precision': round(float(precision_score(y, pred)) * 100, 2),
        'recall_sensitivity': round(float(recall_score(y, pred)) * 100, 2),
        'specificity': round(float(tn / (tn + fp)) * 100, 2),
        'f1': round(float(f1_score(y, pred)) * 100, 2),
        'roc_auc': round(float(roc_auc_score(y, p)), 4),
        'confusion_matrix': [[int(tn), int(fp)], [int(fn), int(tp)]],
    }


def make_stacker():
    if HAVE_XGB:
        return XGBClassifier(n_estimators=200, max_depth=2, learning_rate=0.1,
                             eval_metric='logloss', random_state=SEED)
    return HistGradientBoostingClassifier(max_depth=2, random_state=SEED)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True, help='path to Dataset.csv')
    ap.add_argument('--trees', type=int, default=300)
    args = ap.parse_args()
    t0 = time.time()

    if not HAVE_XGB:
        print('WARNING: xgboost is not installed, using sklearn HistGradientBoosting as the stacker.')
        print('         Install it with:  pip install xgboost   and run again for the real RFXG model.\n')

    raw = pd.read_csv(args.data, encoding='ISO-8859-1')
    raw.columns = [c.replace('\ufffd', '').replace('\xa0', ' ').strip() for c in raw.columns]
    rename = {v[0]: k for k, v in MARKERS.items()}
    missing = [c for c in rename if c not in raw.columns]
    if missing:
        raise SystemExit(f'Columns not found in the CSV: {missing}\nColumns present: {list(raw.columns)}')
    df = raw.rename(columns=rename)[list(MARKERS) + ['Result']]

    n_all = len(df)
    df = df.drop_duplicates().reset_index(drop=True)
    print(f'Rows: {n_all}  ->  {len(df)} after removing {n_all - len(df)} exact duplicates')

    y = (df['Result'] == 0).astype(int).values      # 1 = liver disease (Result 0 in the CSV)
    X = build_features(df)
    print(f'Class balance after de-duplication: disease={y.sum()}  healthy={(y == 0).sum()}')
    print(f'\n[1/4] Data ready ({time.time() - t0:.0f}s)')

    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=SEED, stratify=y)

    rf = RandomForestClassifier(n_estimators=args.trees, min_samples_leaf=1, n_jobs=-1,
                                class_weight='balanced', random_state=SEED)
    cv = StratifiedKFold(5, shuffle=True, random_state=SEED)

    # 5-fold CV of the full RFXG pipeline on the training split
    print('[2/4] 5-fold cross-validation (each fold trains RF + XGBoost)...', flush=True)
    cv_acc = []
    for k, (a, b) in enumerate(cv.split(X_tr, y_tr)):
        rf_k = RandomForestClassifier(**rf.get_params()).fit(X_tr.iloc[a], y_tr[a])
        oof = cross_val_predict(RandomForestClassifier(**rf.get_params()), X_tr.iloc[a], y_tr[a],
                                cv=StratifiedKFold(5, shuffle=True, random_state=SEED), method='predict_proba')[:, 1]
        st_k = make_stacker().fit(oof.reshape(-1, 1), y_tr[a])
        p = st_k.predict_proba(rf_k.predict_proba(X_tr.iloc[b])[:, 1].reshape(-1, 1))[:, 1]
        cv_acc.append(accuracy_score(y_tr[b], (p >= 0.5).astype(int)) * 100)
        print(f'  CV fold {k + 1}/5: accuracy {cv_acc[-1]:.2f}%   ({time.time() - t0:.0f}s elapsed)', flush=True)

    # final model on the whole training split
    print(f'[3/4] Training the final model ({time.time() - t0:.0f}s elapsed)...', flush=True)
    oof = cross_val_predict(rf, X_tr, y_tr, cv=cv, method='predict_proba')[:, 1]
    rf.fit(X_tr, y_tr)
    stacker = make_stacker().fit(oof.reshape(-1, 1), y_tr)

    p_rf = rf.predict_proba(X_te)[:, 1]
    p_final = stacker.predict_proba(p_rf.reshape(-1, 1))[:, 1]
    test_rfxg = scores(y_te, p_final)
    test_rf = scores(y_te, p_rf)
    print(f'\nHeld-out test ({len(y_te)} unique rows)')
    print(f'  Random Forest alone : {test_rf["accuracy"]}%  AUC {test_rf["roc_auc"]}')
    print(f'  RFXG (RF -> {"XGBoost" if HAVE_XGB else "HGB"}) : {test_rfxg["accuracy"]}%  AUC {test_rfxg["roc_auc"]}')

    print('[4/4] Saving model files...', flush=True)
    importances = sorted(zip(X.columns, rf.feature_importances_), key=lambda t: -t[1])

    # a few real (de-duplicated) test rows the app can offer as one-click samples
    te_df = df.loc[X_te.index]
    samples = []
    for want, name in [(1, 'Elevated enzymes'), (1, 'High ALP, normal bilirubin'), (0, 'Normal panel')]:
        rows = te_df[(te_df['Result'] == 0) == bool(want)]
        if want == 1 and name.startswith('Elevated'):
            rows = rows[(rows.tbil > 3) & (rows.sgot > 80)]
        elif want == 1:
            rows = rows[(rows.tbil < 1.2) & (rows.alkphos > 250)]
        else:
            rows = rows[(rows.tbil < 1.0) & (rows.sgpt < 40) & (rows.sgot < 40)]
        if len(rows):
            r = rows.iloc[0]
            samples.append({'name': name, 'true_label': 'liver_disease' if want else 'healthy',
                            'values': {k: float(r[k]) for k in MARKERS}})

    os.makedirs(OUT_DIR, exist_ok=True)
    joblib.dump(rf, os.path.join(OUT_DIR, 'rf.joblib'), compress=3)
    joblib.dump(stacker, os.path.join(OUT_DIR, 'stacker.joblib'), compress=3)
    meta = {
        'model': 'RFXG: Random Forest -> ' + ('XGBoost' if HAVE_XGB else 'HistGradientBoosting (xgboost missing)'),
        'target': 'probability of liver disease (Result == 0 in Dataset.csv)',
        'feature_order': list(X.columns),
        'markers': {k: {'column': v[0], 'label': v[1], 'unit': v[2], 'low': v[3], 'high': v[4]} for k, v in MARKERS.items()},
        'gender_codes': {'1': 'Male', '2': 'Female'},
        'data': {'rows_raw': n_all, 'rows_unique': len(df), 'train': len(y_tr), 'test': len(y_te)},
        'metrics': {'test_rfxg': test_rfxg, 'test_rf_only': test_rf,
                    'cv5_accuracy_mean': round(float(np.mean(cv_acc)), 2),
                    'cv5_accuracy_std': round(float(np.std(cv_acc)), 2)},
        'feature_importance': [{'feature': f, 'importance': round(float(i), 4)} for f, i in importances],
        'samples': samples,
        'trained_at': time.strftime('%Y-%m-%d %H:%M'),
    }
    with open(os.path.join(OUT_DIR, 'meta.json'), 'w') as f:
        json.dump(meta, f, indent=2)
    print(f'\nSaved model to {OUT_DIR}  ({time.time() - t0:.0f}s)')


if __name__ == '__main__':
    main()
