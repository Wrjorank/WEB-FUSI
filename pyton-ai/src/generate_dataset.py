"""Dataset dibuat dengan MENJALANKAN exact solver dan merekam setiap node yang
dikunjungi. Label `cost` = biaya subtree termurah yang benar-benar ditemukan,
`feasible` = apakah subtree itu punya solusi sama sekali.

Ini penting: versi sebelumnya melabeli baris dengan rumus tertutup, jadi RF cuma
menghafal aritmatika satu kolom. Di sini label datang dari pencarian pohon nyata.
"""
import argparse
import os
import random
import sys

import pandas as pd

sys.stdout.reconfigure(encoding='utf-8')
sys.stderr.reconfigure(encoding='utf-8')

from features import CATEGORICAL, NUMERIC, node_features
from fusion_solver import Solver
from rule_engine import PERSONAS, creatable, fusable, learn_level

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'data', 'train.csv')


def sample_skills(target, pool, k):
    """Campur skill milik target sendiri dengan skill persona lain."""
    own = list(target['innate']) + [x['name'] for x in target['learned']]
    picked = set()
    if own and random.random() < 0.6:
        picked.add(random.choice(own))
    guard = 0
    while len(picked) < k and guard < 40:
        guard += 1
        picked.add(random.choice(pool))
    return sorted(picked)


def main(n_episodes: int, seed: int, depth: int, width: int):
    random.seed(seed)
    targets = [p for p in PERSONAS if creatable(p)]

    # pool skill = nama EXACT dari persona fusable (bukan lowercase — bug lama
    # ini membuat 90% dataset jadi IMPOSSIBLE/no_donor palsu)
    pool = sorted({s for p in PERSONAS if fusable(p)
                   for s in list(p['innate']) + [x['name'] for x in p['learned']]})

    rows = []
    seen = set()

    for ep in range(n_episodes):
        target = random.choice(targets)
        mc = random.randint(target['level'], min(99, target['level'] + random.choice([0, 5, 15, 40])))
        skills = sample_skills(target, pool, random.randint(1, 8))

        def record(p, need, rest, d, best):
            # mc wajib masuk kunci: node sama di mc lain punya cost/feasible beda
            key = (p['name'], ','.join(sorted(need)), d, mc)
            if key in seen:
                return
            seen.add(key)
            row = node_features(p, list(need), mc, d)
            row['group'] = target['name']
            row['cost'] = float(best['cost']) if best else -1.0
            row['fusions'] = int(best['fusions']) if best else -1
            row['feasible'] = 1 if best else 0
            rows.append(row)

        s = Solver(mc=mc, width=width, on_node=record)
        try:
            s.solve(target, skills, depth)
        except RecursionError:
            pass

        if (ep + 1) % 25 == 0:
            print(f"  episode {ep+1}/{n_episodes} — {len(rows)} node terekam",
                  file=sys.stderr)

    df = pd.DataFrame(rows)
    df = pd.get_dummies(df, columns=CATEGORICAL)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    df.to_csv(OUT, index=False)

    feas = df[df.feasible == 1]
    print(f"\n{len(df)} baris → {OUT}")
    print(f"  feasible   : {len(feas)}  ({len(feas)/len(df)*100:.1f}%)")
    print(f"  mustahil   : {len(df)-len(feas)}")
    if len(feas):
        print(f"  cost range : {feas.cost.min():.1f} .. {feas.cost.max():.1f}"
              f"  (median {feas.cost.median():.1f}, {feas.cost.nunique()} nilai unik)")
        print(f"  fusi range : {feas.fusions.min()} .. {feas.fusions.max()}")


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--episodes', type=int, default=140)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--depth', type=int, default=3)
    ap.add_argument('--width', type=int, default=25)
    a = ap.parse_args()
    main(a.episodes, a.seed, a.depth, a.width)
