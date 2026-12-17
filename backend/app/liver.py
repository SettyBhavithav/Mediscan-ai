"""Liver service: loads the RFXG model and explains each prediction per lab marker."""
import json
import os
import time

import joblib
import numpy as np
import pandas as pd

ART = os.environ.get('LIVER_ARTIFACTS',
                     os.path.join(os.path.dirname(__file__), '..', 'artifacts', 'liver'))


class LiverService:
    def __init__(self):
        self.ready = False
        self.error = None
        try:
            with open(os.path.join(ART, 'meta.json')) as f:
                self.meta = json.load(f)
            self.rf = joblib.load(os.path.join(ART, 'rf.joblib'))
            self.stacker = joblib.load(os.path.join(ART, 'stacker.joblib'))
            self.features = self.meta['feature_order']
            self.markers = self.meta['markers']
            self._prepare_trees()
            self.ready = True
        except FileNotFoundError:
            self.error = ('Liver model not trained yet. Run:  python ml/liver/train_liver.py '
                          '--data <path to Dataset.csv>')
        except Exception as e:  # pragma: no cover - surfaced through /api/health
            self.error = f'{type(e).__name__}: {e}'

    # -------- explanation (tree contributions, the idea behind "treeinterpreter") --------
    def _prepare_trees(self):
        """For every tree keep the P(disease) at each node, so a prediction can be
        split into: start value (root) + the change made at each split on the path."""
        self._trees = []
        for est in self.rf.estimators_:
            t = est.tree_
            v = t.value[:, 0, :]
            v = v / np.clip(v.sum(axis=1, keepdims=True), 1e-12, None)
            self._trees.append((t, v[:, 1]))  # column 1 = class "disease"

    def _contributions(self, x):
        contrib = np.zeros(len(self.features))
        bias = 0.0
        for t, pv in self._trees:
            node, bias = 0, bias + pv[0]
            while t.children_left[node] != -1:
                f = t.feature[node]
                nxt = t.children_left[node] if x[f] <= t.threshold[node] else t.children_right[node]
                contrib[f] += pv[nxt] - pv[node]
                node = nxt
        n = len(self._trees)
        return bias / n, contrib / n

    # -------- prediction --------
    def predict(self, values: dict):
        t0 = time.perf_counter()
        row = {k: float(values[k]) for k in self.markers}
        X = pd.DataFrame([row])
        for k, m in self.markers.items():
            if m['low'] is not None:
                X[f'{k}_abn'] = float(row[k] < m['low'] or row[k] > m['high'])
        X = X[self.features]

        p_rf = float(self.rf.predict_proba(X)[0, 1])
        p = float(self.stacker.predict_proba(np.array([[p_rf]]))[0, 1])
        base, contrib = self._contributions(X.values[0].astype(np.float32))

        # fold each "_abn" flag back into its marker so the user sees one bar per marker
        per_marker = {k: 0.0 for k in self.markers}
        for f, c in zip(self.features, contrib):
            per_marker[f.replace('_abn', '')] += float(c)

        factors = []
        for k, m in self.markers.items():
            v = row[k]
            status = 'normal'
            if m['low'] is not None:
                status = 'low' if v < m['low'] else 'high' if v > m['high'] else 'normal'
            factors.append({'key': k, 'label': m['label'], 'value': v, 'unit': m['unit'],
                            'low': m['low'], 'high': m['high'], 'status': status,
                            'contribution': round(per_marker[k], 4)})
        factors.sort(key=lambda d: -abs(d['contribution']))

        return {
            'label': 'liver_disease' if p >= 0.5 else 'healthy',
            'probability': round(p, 4),
            'rf_probability': round(p_rf, 4),
            'baseline': round(base, 4),
            'factors': factors,
            'abnormal_count': sum(f['status'] != 'normal' for f in factors),
            'latency_ms': round((time.perf_counter() - t0) * 1000, 1),
            'model': self.meta['model'],
        }

    def info(self):
        if not self.ready:
            return {'ready': False, 'error': self.error}
        m = self.meta
        return {'ready': True, 'model': m['model'], 'metrics': m['metrics'], 'data': m['data'],
                'markers': m['markers'], 'samples': m['samples'],
                'feature_importance': m['feature_importance'], 'trained_at': m['trained_at']}
