"""Fitur untuk RF. Satu baris = satu NODE pohon fusi (persona + skill yang diminta).

Label yang dipelajari adalah `cost` sebenarnya dari exact solver, bukan rumus
tertutup — kalau labelnya cuma aritmatika dari satu kolom, RF tidak belajar apa pun.
"""
from typing import Dict, List

from rule_engine import (INF, MAX_SLOTS, allows, build_recipes, db, donors,
                         learn_level, max_skills_ever, min_total_for, skills_at)

_DONOR_CACHE: Dict[str, List[Dict]] = {}


def donor_stats(skill: str, mc: int):
    if skill not in _DONOR_CACHE:
        _DONOR_CACHE[skill] = donors(skill)
    d = _DONOR_CACHE[skill]
    ok = [x for x in d if x['at'] <= mc]
    if not ok:
        return 0, -1, -1
    return len(ok), min(x['at'] for x in ok), min(x['persona']['level'] for x in ok)


NUMERIC = [
    'p_level', 'p_innate', 'p_learned', 'p_max_skills', 'p_skills_now',
    'mc_level', 'mc_headroom', 'depth',
    'n_need', 'n_free', 'n_inherit', 'max_free_level',
    'need_total_slots', 'n_recipes', 'is_special', 'has_recipe',
    'donor_count_min', 'donor_count_sum', 'donor_level_max', 'donor_level_sum',
    'donor_base_level_max', 'blocked_any', 'skill_rank_max', 'skill_rank_sum',
]

CATEGORICAL = ['p_arcana', 'p_inherits']


def node_features(p: Dict, need: List[str], mc: int, depth: int) -> Dict:
    free, inherit = [], []
    max_free = p['level']
    for s in need:
        l = learn_level(p, s)
        if l is None:
            inherit.append(s)
        else:
            free.append(s)
            max_free = max(max_free, l)

    recipes = build_recipes().get(p['name'], [])
    is_special = 1 if p['name'] in db['special'] else 0

    counts, lvls, bases, ranks = [], [], [], []
    blocked = 0
    for s in inherit:
        if not allows(p, s):
            blocked = 1
        c, lo, base = donor_stats(s, mc)
        counts.append(c)
        lvls.append(lo)
        bases.append(base)
        ranks.append(db['skills'].get(s, {}).get('rank', 0))

    nt = min_total_for(len(inherit)) if inherit else 0
    row = {
        'p_level': p['level'],
        'p_innate': len(p['innate']),
        'p_learned': len(p['learned']),
        'p_max_skills': max_skills_ever(p),
        'p_skills_now': skills_at(p, mc),
        'mc_level': mc,
        'mc_headroom': mc - p['level'],
        'depth': depth,
        'n_need': len(need),
        'n_free': len(free),
        'n_inherit': len(inherit),
        'max_free_level': max_free,
        'need_total_slots': 0 if nt == INF else nt,
        'n_recipes': len(recipes),
        'is_special': is_special,
        'has_recipe': 1 if (is_special or recipes) else 0,
        'donor_count_min': min(counts) if counts else -1,
        'donor_count_sum': sum(counts) if counts else 0,
        'donor_level_max': max(lvls) if lvls else -1,
        'donor_level_sum': sum(lvls) if lvls else 0,
        'donor_base_level_max': max(bases) if bases else -1,
        'blocked_any': blocked,
        'skill_rank_max': max(ranks) if ranks else 0,
        'skill_rank_sum': sum(ranks) if ranks else 0,
        'p_arcana': p['arcana'],
        'p_inherits': p['inherits'],
    }
    return row
