"""Layer scoring Random Forest di atas rule engine.

Kontraknya satu kalimat: model ini HANYA mengurutkan kandidat yang sudah lolos
rule_engine. Ia tidak pernah menentukan valid/mustahil, dan mematikannya
(`--no-rf`) tidak boleh mengubah kebenaran hasil.
"""
import os
from typing import Dict, List

import joblib
import numpy as np

from features import CATEGORICAL, node_features
from rule_engine import can_carry

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(BASE, 'models')


class RFRanker:
    def __init__(self):
        self.reg = joblib.load(os.path.join(MODELS, 'rf_cost.joblib'))
        self.clf = joblib.load(os.path.join(MODELS, 'rf_feasible.joblib'))
        self.feats: List[str] = joblib.load(os.path.join(MODELS, 'rf_features.joblib'))
        self.calls = 0
        self.rows_scored = 0
        # index kolom sekali di depan: membangun DataFrame + get_dummies per batch
        # membuat scoring 80× lebih lambat daripada pencariannya sendiri.
        self.idx = {c: i for i, c in enumerate(self.feats)}
        self.plain = [c for c in self.feats
                      if not any(c.startswith(p + '_') for p in CATEGORICAL)]
        self.cache: Dict[tuple, float] = {}

    def _matrix(self, rows: List[Dict]) -> np.ndarray:
        m = np.zeros((len(rows), len(self.feats)), dtype=np.float32)
        for r, row in enumerate(rows):
            for c in self.plain:
                m[r, self.idx[c]] = row[c]
            for cat in CATEGORICAL:
                j = self.idx.get(f"{cat}_{row[cat]}")
                if j is not None:
                    m[r, j] = 1.0
        return m

    def cost(self, rows: List[Dict]) -> List[float]:
        """Prediksi biaya subtree untuk sekumpulan node (satu batch predict)."""
        if not rows:
            return []
        self.calls += 1
        self.rows_scored += len(rows)
        return list(self.reg.predict(self._matrix(rows)))

    def feasible_proba(self, rows: List[Dict]) -> List[float]:
        if not rows:
            return []
        return list(self.clf.predict_proba(self._matrix(rows))[:, 1])

    # ------------------------------------------------------------- ranking --
    def rank_recipes(self, cands: List[Dict]) -> List[float]:
        """Skor tiap kandidat resep = jumlah prediksi biaya kedua bahannya.

        Satu batch predict per node, bukan satu per kandidat — kalau tidak,
        overhead sklearn jauh melebihi hemat waktu pencarian.
        """
        rows, todo, out = [], [], [0.0] * len(cands)
        for n, c in enumerate(cands):
            total, missing = 0.0, []
            for ing in c['ings']:
                sub = tuple(s for s in c['rest'] if can_carry(ing, s))
                key = (ing['name'], sub, max(0, c['depth']), c['mc'])
                hit = self.cache.get(key)
                if hit is None:
                    missing.append((key, ing, list(sub), c))
                else:
                    total += hit
            if missing:
                for key, ing, sub, cc in missing:
                    rows.append(node_features(ing, sub, cc['mc'], max(0, cc['depth'])))
                    todo.append((n, key))
            out[n] = total
        if rows:
            for (n, key), v in zip(todo, self.cost(rows)):
                self.cache[key] = v
                out[n] += v
        return out

    def score_donor(self, target: Dict, donor: Dict, skill: str, mc: int,
                    depth: int = 2) -> float:
        """Skor satu donor untuk satu skill — dipakai tie-break antar donor valid."""
        row = node_features(donor['persona'], [skill], mc, depth)
        return float(self.cost([row])[0])
