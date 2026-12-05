"""Ambil stat & afinitas persona dari docs/p3r/combat.md repo sumber.

  python export_persona_stats.py C:/laragon/www/Persona-3-Reload-Fusion-Custom-main

Hasil: pyton-ai/data/persona_stats.json
  {nama: {st, ma, en, ag, lu, res: {elemen: 'weak'|'resist'|'null'|'repel'|'drain'}}}
Elemen netral tidak ditulis.
"""
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'data', 'persona_stats.json')
STATS = ['st', 'ma', 'en', 'ag', 'lu']
ELEMS = ['slash', 'strike', 'pierce', 'fire', 'ice', 'elec', 'wind', 'light', 'dark']
CODE = {'w': 'weak', 's': 'resist', 'n': 'null', 'r': 'repel', 'd': 'drain'}


def cells(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def main(repo):
    lines = open(os.path.join(repo, 'docs', 'p3r', 'combat.md'), encoding='utf-8').read().splitlines()
    out, in_res = {}, False
    for line in lines:
        if line.startswith('#'):
            in_res = line.strip() == '##### Resists'
            continue
        if not in_res or not line.startswith('|'):
            continue
        row = cells(line)
        if len(row) != 16 or not row[0].isdigit():
            continue  # header / pemisah
        name = row[1]
        rec = {k: int(v) for k, v in zip(STATS, row[2:7]) if v.isdigit()}
        res = {e: CODE[c] for e, c in zip(ELEMS, row[7:16]) if c in CODE}
        if res:
            rec['res'] = res
        out[name] = rec

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1, sort_keys=True)
    print(f"{len(out)} persona -> {OUT}")


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else
         os.path.join(BASE, 'Persona-3-Reload-Fusion-Custom'))
