"""Latih dua Random Forest di atas label yang dihasilkan exact solver.

  rf_cost      — regresi biaya subtree termurah (dipakai sebagai heuristik urutan)
  rf_feasible  — klasifikasi bisa/tidak (sanity-check & explainability SAJA;
                 keputusan feasible final tetap milik rule_engine)
"""
import os
import sys

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import (accuracy_score, confusion_matrix, mean_absolute_error,
                             r2_score, roc_auc_score)
from sklearn.model_selection import train_test_split

sys.stdout.reconfigure(encoding='utf-8')

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV = os.path.join(BASE, 'data', 'train.csv')
MODELS = os.path.join(BASE, 'models')


def main():
    df = pd.read_csv(CSV)
    os.makedirs(MODELS, exist_ok=True)
    feats = [c for c in df.columns if c not in ('cost', 'fusions', 'feasible')]
    joblib.dump(feats, os.path.join(MODELS, 'rf_features.joblib'))
    print(f"{len(df)} baris, {len(feats)} fitur")

    # ---------------------------------------------------------- klasifikasi --
    X, y = df[feats].to_numpy(dtype='float32'), df['feasible'].to_numpy()
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=.2, random_state=42, stratify=y)
    clf = RandomForestClassifier(n_estimators=200, min_samples_leaf=5, n_jobs=-1,
                                 class_weight='balanced_subsample', random_state=42)
    clf.fit(Xtr, ytr)
    pred = clf.predict(Xte)
    print("\n── rf_feasible (sanity-check saja) ─────────────────────────")
    print(f"  accuracy : {accuracy_score(yte, pred):.4f}")
    print(f"  roc_auc  : {roc_auc_score(yte, clf.predict_proba(Xte)[:, 1]):.4f}")
    cm = confusion_matrix(yte, pred)
    print(f"  confusion: [[TN {cm[0,0]:6d}  FP {cm[0,1]:6d}]")
    print(f"              [FN {cm[1,0]:6d}  TP {cm[1,1]:6d}]]")
    joblib.dump(clf, os.path.join(MODELS, 'rf_feasible.joblib'))

    # ------------------------------------------------------------- regresi --
    f = df[df.feasible == 1]
    Xf, yf = f[feats].to_numpy(dtype='float32'), f['cost'].to_numpy()
    Xtr, Xte, ytr, yte = train_test_split(Xf, yf, test_size=.2, random_state=42)
    reg = RandomForestRegressor(n_estimators=150, min_samples_leaf=2, n_jobs=-1,
                                random_state=42)
    reg.fit(Xtr, ytr)
    p = reg.predict(Xte)
    base = np.full_like(p, ytr.mean())
    print("\n── rf_cost (heuristik urutan resep) ────────────────────────")
    print(f"  n feasible : {len(f)}")
    print(f"  MAE        : {mean_absolute_error(yte, p):.3f}"
          f"   (baseline rata-rata: {mean_absolute_error(yte, base):.3f})")
    print(f"  R²         : {r2_score(yte, p):.4f}")
    joblib.dump(reg, os.path.join(MODELS, 'rf_cost.joblib'))

    imp = sorted(zip(feats, reg.feature_importances_), key=lambda x: -x[1])[:10]
    print("\n  10 fitur paling berpengaruh untuk cost:")
    for k, v in imp:
        print(f"    {v:.4f}  {k}")

    print(f"\nmodel tersimpan di {MODELS}")


if __name__ == '__main__':
    main()
