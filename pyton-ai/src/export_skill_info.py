"""Ambil deskripsi skill dari docs/p3r/combat.md repo sumber.

  python export_skill_info.py C:/laragon/www/Persona-3-Reload-Fusion-Custom-main

Hasil: pyton-ai/data/skill_info.json  {nama: {desc, cost, target, power, hits, category}}
Dipakai hanya untuk tooltip di front-end; solver tidak membacanya.
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'data', 'skill_info.json')
KEEP = {'Cost': 'cost', 'Target': 'target', 'Power': 'power', 'Hits': 'hits',
        'Description': 'desc', 'Effect': 'desc'}


def cells(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def main(repo):
    path = os.path.join(repo, 'docs', 'p3r', 'combat.md')
    lines = open(path, encoding='utf-8').read().splitlines()
    start = next(i for i, l in enumerate(lines) if l.strip() == '### Skills')

    out, category, header = {}, None, None
    for line in lines[start + 1:]:
        if line.startswith('### '):
            break
        m = re.match(r'^#### (.+?) Skills', line)
        if m:
            category, header = m.group(1), None
            continue
        if not line.startswith('|'):
            continue
        row = cells(line)
        if header is None:
            header = row
            continue
        if set(line.replace('|', '').strip()) <= {'-', ' '}:
            continue
        rec = dict(zip(header, row))
        name = rec.get('Name')
        if not name:
            continue
        info = {'category': category}
        for col, key in KEEP.items():
            v = rec.get(col)
            if v and v != '-':
                info[key] = v
        out[name] = info

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1, sort_keys=True)
    print(f"{len(out)} skill -> {OUT}")


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else
         os.path.join(BASE, 'Persona-3-Reload-Fusion-Custom'))
