"""Rule engine — port 1:1 dari p3r-build.js / p3r-solve.js.

Ini adalah satu-satunya penentu FEASIBLE vs MUSTAHIL. Tidak ada statistik di sini.
Random Forest hanya boleh memakai fungsi-fungsi ini, tidak pernah menimpanya.
"""
import json
import os
import re
from typing import Any, Dict, List, Optional, Tuple

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE, 'data', 'combat_db.json')
# Salinan tabel mentah game disimpan di data/ supaya runtime tidak bergantung
# pada repo upstream — yang berukuran ratusan MB dan tidak ikut ke image.
TSV_PATH = os.path.join(BASE, 'data', 'skill_limit.tsv')
TSV_UPSTREAM = os.path.join(
    BASE, 'Persona-3-Reload-Fusion-Custom', 'src', 'p3r', 'Content',
    'Xrd777', 'UI', 'Tables', 'Combine', 'SkillLimitDataAsset.tsv')

MAX_SLOTS = 8
INF = float('inf')

with open(DB_PATH, 'r', encoding='utf-8') as _f:
    db: Dict[str, Any] = json.load(_f)

# p3r-build.js hanya menerima level numerik untuk `learned`; entri T1/T2/P1/P2
# (Theurgy & slot pasif) bukan skill naik-level dan tidak boleh ikut dihitung.
for _p in db['personas']:
    _p['learned'] = [x for x in _p['learned'] if isinstance(x['level'], int)]

# ---- tabel batas warisan: TSV mentah game lebih otoritatif dari markdown -----
db_slot_src = 'combat.md'
try:
    rows = []
    _tsv = TSV_PATH if os.path.exists(TSV_PATH) else TSV_UPSTREAM
    with open(_tsv, 'r', encoding='utf-8') as _f:
        for line in _f.read().splitlines()[1:]:
            c = line.split('\t')
            if len(c) >= 2 and c[0] != '':
                t, m = int(c[0]), int(c[1])
                if m > 0:
                    rows.append({'total': t, 'max': m})
    if rows:
        db['slots'] = sorted(rows, key=lambda r: (r['total'], r['max']))
        db_slot_src = 'SkillLimitDataAsset.tsv'
except (OSError, ValueError):
    pass

ARC_SHORT = ['Fool', 'Magi', 'Prie', 'Empr', 'Empe', 'Hier', 'Love', 'Char', 'Just', 'Herm',
             'Fort', 'Stre', 'Hang', 'Deat', 'Temp', 'Devi', 'Towe', 'Star', 'Moon', 'Sun',
             'Judg', 'Aeon']
ARC_FULL = ['Fool', 'Magician', 'Priestess', 'Empress', 'Emperor', 'Hierophant', 'Lovers',
            'Chariot', 'Justice', 'Hermit', 'Fortune', 'Strength', 'Hanged', 'Death',
            'Temperance', 'Devil', 'Tower', 'Star', 'Moon', 'Sun', 'Judgement', 'Aeon']
SHORT_OF = dict(zip(ARC_FULL, ARC_SHORT))
FULL_OF = dict(zip(ARC_SHORT, ARC_FULL))

PERSONAS: List[Dict] = db['personas']
BY_NAME: Dict[str, Dict] = {p['name'].lower(): p for p in PERSONAS}
SKILLS: Dict[str, Dict] = db['skills']
SKILL_KEY: Dict[str, str] = {s.lower(): s for s in SKILLS}
PERSONA_KEY: Dict[str, str] = {p['name'].lower(): p['name'] for p in PERSONAS}


# ------------------------------------------------------------------- lookup --
def get_persona(name: str) -> Optional[Dict]:
    return BY_NAME.get(name.lower())


def canon_skill(name: str) -> Optional[str]:
    return SKILL_KEY.get(name.lower())


def near(q: str, table: Dict[str, str]) -> List[str]:
    """Saran typo untuk CLI saja — tidak pernah dipakai untuk override data."""
    t = q.lower()
    return [n for n in table.values() if t in n.lower()][:8]


# -------------------------------------------------------------------- model --
def fusable(p: Dict) -> bool:
    """Boleh dipakai sebagai BAHAN. Hadiah Social Link / Tartarus tetap boleh."""
    u = p.get('unlock', '') or ''
    return not re.search(r'initial persona', u) and not re.search(r'DLC', u)


UNLOCKED = False


def set_unlocked(value: bool) -> None:
    """Izinkan hadiah Social Link Rank 10 jadi HASIL fusi.

    Sekali Social Link-nya maks, persona itu masuk Compendium dan boleh difusi
    ulang — jadi ini bukan longgar-longgaran, tapi keadaan save yang berbeda.
    Cache resep harus dibuang karena daftar hasil yang sah ikut berubah.
    """
    global UNLOCKED, _RECIPES
    if bool(value) != UNLOCKED:
        UNLOCKED = bool(value)
        _RECIPES = None


def is_reward(p: Dict) -> bool:
    """Hadiah Social Link Rank 10 / Max — didapat dari relasi, bukan dari fusi."""
    return bool(re.search(r'Rank 10|Max', p.get('unlock', '') or ''))


def creatable(p: Dict) -> bool:
    """Boleh jadi HASIL fusi normal."""
    return fusable(p) and (UNLOCKED or not is_reward(p))


def learn_level(p: Dict, s: str) -> Optional[int]:
    """Level saat persona menguasai skill. None kalau tidak pernah."""
    if s in p['innate']:
        return p['level']
    for x in p['learned']:
        if x['name'] == s:
            return x['level']
    return None


def skills_at(p: Dict, lv: int) -> int:
    """JUMLAH skill yang dipegang persona di level lv (bukan daftarnya)."""
    return len(p['innate']) + sum(1 for x in p['learned'] if x['level'] <= lv)


def max_skills_ever(p: Dict) -> int:
    return len(p['innate']) + len(p['learned'])


def allows(p: Dict, s: str) -> bool:
    """Cek tabel Inheritance Types kolom-per-kolom."""
    k = SKILLS.get(s)
    if not k or k.get('col') is None:
        return False
    r = db['inherit'].get(p['inherits'])
    if not r:
        return False
    return all(r.get(c, False) for c in k['col'])


def can_carry(p: Dict, s: str) -> bool:
    return learn_level(p, s) is not None or allows(p, s)


def donors(s: str) -> List[Dict]:
    """Semua persona fusable yang punya skill ini, urut level menaik."""
    out = [{'persona': p, 'at': learn_level(p, s)}
           for p in PERSONAS if fusable(p) and learn_level(p, s) is not None]
    out.sort(key=lambda d: (d['at'], d['persona']['level']))
    return out


def min_total_for(n: int) -> float:
    """Total skill bahan minimum agar boleh mewariskan n skill."""
    for x in db['slots']:
        if x['max'] >= n:
            return x['total']
    return INF


def max_inherit_for(total: int) -> int:
    """Maksimum skill warisan untuk total skill bahan sekian."""
    ok = [x for x in db['slots'] if total >= x['total']]
    return ok[-1]['max'] if ok else 1


# ------------------------------------------------------------------ recipes --
_RECIPES: Optional[Dict[str, List[Dict]]] = None


def build_recipes() -> Dict[str, List[Dict]]:
    """Semua resep 2-bahan, di-index berdasarkan hasil."""
    global _RECIPES
    if _RECIPES is not None:
        return _RECIPES
    pool = [p for p in PERSONAS if fusable(p)]
    results = [p for p in PERSONAS if creatable(p) and p['name'] not in db['special']]
    by_arc: Dict[str, List[Dict]] = {}
    for r in results:
        by_arc.setdefault(r['arcana'], []).append(r)
    for k in by_arc:
        by_arc[k].sort(key=lambda x: x['level'])

    out: Dict[str, List[Dict]] = {}
    n = len(pool)
    for i in range(n):
        a = pool[i]
        a_arc = a['arcana']
        for j in range(i + 1, n):
            b = pool[j]
            res = db['chart'].get(f"{a_arc}|{SHORT_OF.get(b['arcana'], '')}")
            if not res or res == 'None':
                continue
            lst = by_arc.get(FULL_OF.get(res, ''))
            if not lst:
                continue
            lvl = (a['level'] + b['level']) // 2 + 1
            best = next((r for r in lst if r['level'] >= lvl), None)
            if best:
                out.setdefault(best['name'], []).append({'a': a, 'b': b, 'lvl': lvl})
    _RECIPES = out
    return out


def has_recipe(p: Dict) -> bool:
    return p['name'] in db['special'] or bool(build_recipes().get(p['name']))


def ingredient_sets(p: Dict, mc: int, width: int = 60) -> List[List[Dict]]:
    """Kandidat set bahan untuk menghasilkan p, sudah difilter MC cap."""
    if p['name'] in db['special']:
        ings = [get_persona(n) for n in db['special'][p['name']]]
        return [ings] if all(ings) else []
    rs = [r for r in build_recipes().get(p['name'], [])
          if r['a']['level'] <= mc and r['b']['level'] <= mc]
    rs.sort(key=lambda r: r['a']['level'] + r['b']['level'])
    return [[r['a'], r['b']] for r in rs[:width]]


# --------------------------------------------------------------- klasifikasi --
def classify_skill(target: Dict, skill: str, mc_level: int) -> Tuple[str, Any]:
    """FREE_INNATE | FREE_LEVELUP(lv) | MUST_INHERIT(donors) | IMPOSSIBLE(reason).

    MC level dicek sebagai hard cap sebelum apa pun yang lain.
    """
    canon = canon_skill(skill)
    if canon is None:
        return ('IMPOSSIBLE', 'unknown_skill')
    skill = canon

    if skill in target['innate']:
        return ('FREE_INNATE', target['level'])

    own = learn_level(target, skill)
    if own is not None and own <= mc_level:
        return ('FREE_LEVELUP', own)

    if not allows(target, skill):
        col = SKILLS[skill].get('col')
        detail = '/'.join(col) if col else 'tidak bisa diwariskan sama sekali'
        return ('IMPOSSIBLE', ('blocked_by_inherit_type', detail))

    all_d = donors(skill)
    if not all_d:
        return ('IMPOSSIBLE', ('no_donor', None))

    valid = [d for d in all_d if d['at'] <= mc_level]
    if not valid:
        lo = all_d[0]
        return ('IMPOSSIBLE',
                ('donor_level_exceeds_mc', f"{lo['persona']['name']} butuh Lv{lo['at']}"))

    return ('MUST_INHERIT', valid)
