"""Exact fusion-tree solver — port dari p3r-solve.js, plus hook Random Forest.

Pembagian tugas yang tidak bisa ditawar:
  * Rekursi di bawah ini = penentu feasible/mustahil dan pemilik cost sebenarnya.
  * Random Forest = HANYA mengurutkan kandidat resep sebelum dipotong `width`.
    Kalau model dimatikan, hasilnya tetap benar — cuma lebih lambat.
"""
from typing import Any, Callable, Dict, List, Optional

from rule_engine import (INF, MAX_SLOTS, PERSONAS, allows, build_recipes, can_carry, db,
                         get_persona, has_recipe, ingredient_sets, is_reward, learn_level,
                         max_skills_ever, min_total_for, skills_at)

COST_FUSION = 100
COST_GRIND = 3
COST_LEVEL = 0.5
COST_OWNED_INGREDIENT = 15


class Solver:
    """Satu instance = satu pencarian. `rank` opsional: (nodes) -> skor list."""

    def __init__(self, mc: int, width: int = 60, owned: Optional[set] = None,
                 rank: Optional[Callable[[List[Dict]], List[float]]] = None,
                 strict_innate: bool = False, on_node: Optional[Callable] = None):
        self.mc = mc
        self.width = width
        self.owned = owned or set()
        self.rank = rank
        self.strict_innate = strict_innate
        self.on_node = on_node          # hook perekam dataset
        self.memo: Dict[str, Any] = {}
        self.nodes = 0

    def is_owned(self, p: Dict) -> bool:
        return p['name'].lower() in self.owned

    # ------------------------------------------------------------- rekursi --
    def solve(self, p: Dict, need: List[str], depth: int) -> Optional[Dict]:
        key = f"{p['name']}|{','.join(sorted(need))}|{depth}"
        if key in self.memo:
            return self.memo[key]
        self.memo[key] = None                       # cycle guard
        self.nodes += 1

        level = p['level']
        own, rest = [], []
        for s in need:
            l = learn_level(p, s)
            if l is None:
                rest.append(s)
            else:
                own.append({'s': s, 'l': l})
                level = max(level, l)

        if level > self.mc:                         # MC = hard cap
            return None

        base = {'p': p, 'level': level, 'own': own, 'grind': level - p['level']}
        leaf_cost = base['grind'] * COST_GRIND + p['level'] * COST_LEVEL

        if not rest:
            r = dict(base, inherit=[], via=None, cost=leaf_cost, fusions=0, pad=0)
            self.memo[key] = r
            return r
        if depth <= 0:
            return None
        if not all(allows(p, s) for s in rest):
            return None
        if (len(p['innate']) if self.strict_innate else 0) + len(rest) > MAX_SLOTS:
            return None

        sets = self._candidate_sets(p, rest, depth)
        best = None
        for ings in sets:
            options = [[k for k, i in enumerate(ings) if can_carry(i, s)] for s in rest]
            if any(not o for o in options):
                continue
            best = self._walk(p, rest, ings, options, depth, base, leaf_cost, best)

        self.memo[key] = best
        if self.on_node is not None:
            self.on_node(p, need, rest, depth, best)
        return best

    def _candidate_sets(self, p: Dict, rest: List[str], depth: int) -> List[List[Dict]]:
        if p['name'] in db['special']:
            ings = [get_persona(n) for n in db['special'][p['name']]]
            return [ings] if all(ings) else []

        pairs = [[r['a'], r['b']] for r in build_recipes().get(p['name'], [])
                 if r['a']['level'] <= self.mc and r['b']['level'] <= self.mc]
        if not pairs:
            return []

        def cov(t):
            return sum(1 for s in rest if any(learn_level(i, s) is not None for i in t))

        if self.rank is not None and len(pairs) > self.width:
            # Kalau pool sudah muat seluruhnya dalam `width`, urutan tidak mengubah
            # hasil sama sekali — jangan buang waktu menskor.
            # Random Forest mengurutkan; jaring pengaman `cov` tetap dominan agar
            # model tidak pernah bisa membuang pasangan yang jelas-jelas dibutuhkan.
            scores = self.rank([{'ings': t, 'rest': rest, 'result': p,
                                 'depth': depth - 1, 'mc': self.mc} for t in pairs])
            order = sorted(range(len(pairs)),
                           key=lambda k: (-cov(pairs[k]), scores[k],
                                          pairs[k][0]['level'] + pairs[k][1]['level']))
        else:
            order = sorted(range(len(pairs)),
                           key=lambda k: (-cov(pairs[k]),
                                          pairs[k][0]['level'] + pairs[k][1]['level']))
        return [pairs[k] for k in order[:self.width]]

    def _walk(self, p, rest, ings, options, depth, base, leaf_cost, best):
        assign = [0] * len(rest)

        def walk(idx):
            nonlocal best
            if idx == len(rest):
                best = self._evaluate(p, rest, ings, assign, depth, base,
                                      leaf_cost, best)
                return
            for k in options[idx]:
                assign[idx] = k
                walk(idx + 1)

        walk(0)
        return best

    def _evaluate(self, p, rest, ings, assign, depth, base, leaf_cost, best):
        buckets: List[List[str]] = [[] for _ in ings]
        for i, s in enumerate(rest):
            buckets[assign[i]].append(s)

        kids = []
        for k, ing in enumerate(ings):
            r = self.solve(ing, buckets[k], depth - 1)
            if r is None:
                return best
            kids.append(dict(r))               # salinan: level/pad bisa dinaikkan

        need_total = min_total_for(len(rest))

        def count(k):
            return min(MAX_SLOTS,
                       skills_at(k['p'], k['level']) + len(k['inherit']) + k.get('pad', 0))

        have = sum(count(k) for k in kids)
        bumped = []
        if have < need_total:                  # 1) naikkan level (murah)
            for k in kids:
                while have < need_total and skills_at(k['p'], k['level']) < max_skills_ever(k['p']):
                    nxt = next((x for x in k['p']['learned'] if x['level'] > k['level']), None)
                    if not nxt or nxt['level'] > self.mc:
                        break
                    before = count(k)
                    k['level'] = nxt['level']
                    k['grind'] = k['level'] - k['p']['level']
                    have += count(k) - before
                    bumped.append(k)

        padded = []
        if have < need_total:                  # 2) warisan filler
            for k in kids:
                if not has_recipe(k['p']):
                    continue
                while have < need_total and count(k) < MAX_SLOTS:
                    k['pad'] = k.get('pad', 0) + 1
                    have += 1
                if k.get('pad'):
                    padded.append(k)

        filler_need = 0
        if have < need_total:
            return best                        # benar-benar mustahil

        penalty = sum(0 if self.is_owned(i) else COST_OWNED_INGREDIENT for i in ings)
        cost = (COST_FUSION + leaf_cost + sum(k['cost'] for k in kids)
                + len(bumped) * COST_GRIND
                + sum(k['pad'] * COST_GRIND for k in padded) + penalty)

        if best is None or cost < best['cost']:
            best = dict(base, inherit=list(rest), pad=0,
                        via={'ings': kids, 'buckets': buckets, 'totalSkills': have,
                             'needTotal': need_total, 'fillerNeed': filler_need},
                        cost=cost, fusions=1 + sum(k['fusions'] for k in kids))
        return best


# ----------------------------------------------------- urai leaf jadi fusi --
_CHAINS: Dict[int, Any] = {}
REWARD_ROOT_COST = 25


def min_fusion_chains(mc: int):
    """Jumlah fusi minimum untuk membuat tiap persona dari akar, plus resepnya.

    Akar = persona tanpa resep (Shuffle Time / Tartarus), biaya 0. Lalu relaksasi
    berulang ala Bellman-Ford: cost[p] = min(1 + cost[a] + cost[b]) atas semua
    resep yang bahannya <= MC. Seri dipecah dengan total level bahan terendah.
    """
    if mc in _CHAINS:
        return _CHAINS[mc]
    recipes = build_recipes()
    cost: Dict[str, float] = {}
    for p in PERSONAS:
        if has_recipe(p):
            cost[p['name']] = INF
        else:
            # akar hadiah Social Link (Thor, Surt, …) tidak "gratis": butuh link maks
            cost[p['name']] = REWARD_ROOT_COST if is_reward(p) else 0

    cands: Dict[str, List[List[Dict]]] = {}
    for name, rs in recipes.items():
        cands[name] = [[r['a'], r['b']] for r in rs
                       if r['a']['level'] <= mc and r['b']['level'] <= mc]
    for name, ings in db['special'].items():
        ps = [get_persona(n) for n in ings]
        if all(ps) and all(x['level'] <= mc for x in ps):
            cands[name] = [ps]

    best: Dict[str, List[Dict]] = {}
    changed = True
    while changed:
        changed = False
        for name, sets in cands.items():
            for ings in sets:
                c = 1 + sum(cost[i['name']] for i in ings)
                cur = cost[name]
                if c < cur or (c == cur and name in best and
                               sum(i['level'] for i in ings) < sum(i['level'] for i in best[name])):
                    if c < cur:
                        changed = True
                    cost[name] = c
                    best[name] = ings
    _CHAINS[mc] = (cost, best)
    return cost, best


class Expander:
    """Uraikan setiap leaf jadi fusi lagi, sampai benar-benar akar (Shuffle Time)."""

    def __init__(self, mc: int):
        self.mc = mc
        self.memo: Dict[str, Any] = {}
        self.busy: set = set()
        self.cost, self.best = min_fusion_chains(mc)

    def expand(self, p: Dict, level: int, depth: int):
        """Urai p jadi fusi. Memo per NAMA, bukan per (nama, depth).

        Kunci performanya: setiap persona diurai paling banyak sekali, lalu
        subtree-nya dipakai bersama di semua kemunculan. Kalau di-memo per
        (nama, depth), persona yang sama diurai ulang di tiap kedalaman dan
        pohonnya tumbuh eksponensial — 144 persona jadi jutaan node.
        `steps()` sudah men-dedup pemakaian ulang jadi langkah `reuse`, jadi
        berbagi subtree tidak mengubah daftar langkah yang dibaca pemain.
        """
        name = p['name']
        if name in self.memo:
            return self.memo[name]
        if name in self.busy or depth <= 0:
            return None                            # siklus, atau sudah cukup dalam
        self.busy.add(name)
        try:
            # Resep dengan rantai fusi terpendek dari akar (lihat min_fusion_chains).
            # Bahannya selalu punya biaya lebih kecil, jadi rantainya tidak bisa
            # berputar dan tidak lagi "membuat Sati Lv29 lewat Skadi Lv68".
            pick = self.best.get(name)
            sets = [pick] if pick else []
            for ings in sets:
                if any(i['name'] == name for i in ings):
                    continue
                kids = []
                for i in ings:
                    sub = self.expand(i, i['level'], depth - 1)
                    kids.append(sub or {'p': i, 'level': i['level'], 'own': [],
                                        'inherit': [], 'via': None, 'pad': 0,
                                        'base': not has_recipe(i)})
                r = {'p': p, 'level': level, 'own': [], 'inherit': [], 'pad': 0,
                     'via': {'ings': kids, 'buckets': [[] for _ in ings],
                             'totalSkills': 0, 'needTotal': 0, 'fillerNeed': 0},
                     'filler': True}
                self.memo[name] = r
                return r
            return None
        finally:
            self.busy.discard(name)

    def expand_leaves(self, node: Dict, depth: int,
                      ancestors: Optional[tuple] = None,
                      only_contributors: bool = False):
        """Urai daun sampai benar-benar akar (tidak punya resep sama sekali).

        Anak yang baru dipasang WAJIB dikunjungi lagi: waktu `expand` membangunnya,
        cycle guard masih memegang nama leluhurnya, jadi sebagian daun pulang
        sebagai placeholder. Di sini guard sudah bersih, jadi percobaan kedua
        sering berhasil — itulah sebab "Get Sati" dulu berhenti tak terurai.

        `ancestors` wajib ada: subtree dipakai bersama antar cabang, jadi memasang
        subtree yang memuat leluhurnya sendiri (Oberon → Zouchouten → Oberon)
        akan mengubah pohon jadi graf siklik dan membuat renderer rekursi selamanya.
        """
        anc = ancestors or ()
        name = node['p']['name']
        if not node.get('via'):
            # Persona yang cuma batu loncatan tidak perlu dibedah: pemain tinggal
            # mengambilnya. Yang wajib dijabarkan adalah yang benar-benar MENYUMBANG
            # skill — apalagi kalau harus di-grind dulu supaya skill itu keluar.
            if only_contributors and not node['own'] and node['level'] <= node['p']['level']:
                node['base'] = not has_recipe(node['p'])
                node['skipped'] = not node['base']
                return
            if name in anc:
                # Persona ini muncul di dalam resepnya sendiri (Oberon → Zouchouten
                # → Oberon). Menguraikannya lagi akan membuat graf siklik dan
                # renderer rekursi selamanya. Berhenti di sini: pemain memang harus
                # mengambil/memfusinya terpisah, persis seperti langkah `reuse`.
                node['base'] = True
                node['cycle'] = True
                return
            sub = self.expand(node['p'], node['level'], depth)
            if sub and sub.get('via'):
                node['via'] = sub['via']
                node['filler'] = True
            else:
                node['base'] = not has_recipe(node['p'])
                return
        for k in node['via']['ings']:
            self.expand_leaves(k, depth, anc + (name,), only_contributors)

    def _touches(self, node: Dict, names: tuple, seen: Optional[set] = None) -> bool:
        """Apakah subtree ini memuat salah satu persona di `names`?"""
        seen = set() if seen is None else seen
        if id(node) in seen:
            return False
        seen.add(id(node))
        if node['p']['name'] in names:
            return True
        if not node.get('via'):
            return False
        return any(self._touches(k, names, seen) for k in node['via']['ings'])


# ------------------------------------------------------------------ render --
def tree_lines(node: Dict, indent: str = '', out: Optional[List[str]] = None,
               seen: Optional[set] = None) -> List[str]:
    out = [] if out is None else out
    seen = set() if seen is None else seen
    # subtree dipakai bersama antar cabang: gambar sekali, sisanya cukup dirujuk
    key = f"{node['p']['name']}|{node['level']}|{','.join(node['inherit'])}"
    if node.get('via') and key in seen:
        out.append(f"{indent}{node['p']['name']} (Lv{node['level']})  ↺ sama seperti di atas")
        return out
    seen.add(key)
    inh = f"  ⇐ warisi: {', '.join(node['inherit'])}" if node['inherit'] else ''
    own = f"  [bawaan: {', '.join(o['s'] for o in node['own'])}]" if node['own'] else ''
    if node.get('via'):
        tag = ''
    elif node.get('base'):
        tag = '  ⟵ AKAR: tidak ada resep fusi — ambil dari Shuffle Time / Tartarus'
    else:
        tag = '  ⟵ masih bisa diurai lebih dalam'
    grind = f" → grind Lv{node['level']}" if node['level'] > node['p']['level'] else ''
    out.append(f"{indent}{node['p']['name']} ({node['p']['arcana']} "
               f"Lv{node['p']['level']}{grind}){inh}{own}{tag}")
    if node.get('via'):
        for k in node['via']['ings']:
            tree_lines(k, indent + '    ', out, seen)
    return out


def tree_json(node: Dict, seen: Optional[set] = None, counter: Optional[list] = None,
              passes: Optional[List[str]] = None) -> Dict:
    """Pohon untuk grafik bracket di front-end.

    Subtree yang sudah tampil dikirim sebagai `ref` supaya grafiknya tidak
    meledak; `passes` = skill yang node ini wariskan ke induknya.
    """
    seen = set() if seen is None else seen
    counter = [0] if counter is None else counter
    counter[0] += 1
    p = node['p']
    key = f"{p['name']}|{node['level']}|{','.join(node['inherit'])}"
    via = node.get('via')
    out = {
        'id': counter[0],
        'name': p['name'],
        'arcana': p['arcana'],
        'base_level': p['level'],
        'level': node['level'],
        'inherit': list(node['inherit']),
        'own': [o['s'] for o in node['own']],
        'passes': list(passes or []),
        'filler': bool(node.get('filler')),
        'special': bool(via) and len(via['ings']) > 2,
        'kind': ('fuse' if via else 'cycle' if node.get('cycle') else
                 'root' if node.get('base') else 'skipped' if node.get('skipped') else 'leaf'),
        'ref': False,
        'children': [],
    }
    if via and key in seen:
        out['ref'] = True
        return out
    seen.add(key)
    if via:
        out['children'] = [tree_json(k, seen, counter, via['buckets'][i])
                           for i, k in enumerate(via['ings'])]
    return out


def steps(node: Dict, out: Optional[List] = None,
          seen: Optional[Dict[str, int]] = None) -> List[Dict]:
    """Depth-first. Tiap (persona, level, warisan) dibangun sekali; sisanya re-summon."""
    out = [] if out is None else out
    seen = {} if seen is None else seen
    key = f"{node['p']['name']}|{node['level']}|{','.join(node['inherit'])}"
    if key in seen:
        out.append({'kind': 'reuse', 'node': node, 'at': seen[key]})
        return out
    if not node.get('via'):
        seen[key] = len(out)
        out.append({'kind': 'get', 'node': node})
        return out
    for k in node['via']['ings']:
        steps(k, out, seen)
    seen[key] = len(out)
    out.append({'kind': 'fuse', 'node': node})
    return out


def simulate(target: Dict, wanted: List[str], inherited: List[str],
             strict_innate: bool = False) -> Dict:
    """Buktikan persona jadi benar-benar berakhir dengan skill set yang diminta."""
    if strict_innate:
        have = list(target['innate']) + list(inherited)
    else:
        have = (list(inherited) + list(target['innate']))[:MAX_SLOTS]
    log = []
    events = sorted((x for x in target['learned'] if x['level'] > target['level']),
                    key=lambda x: x['level'])
    last = max([target['level']] + [learn_level(target, s) or 0 for s in wanted])
    for e in events:
        if e['level'] > last:
            log.append((e['level'], e['name'], 'TOLAK (tidak perlu naik level lagi)'))
            continue
        keep = e['name'] in wanted
        if len(have) < MAX_SLOTS:
            have.append(e['name'])
            log.append((e['level'], e['name'],
                        'masuk (slot kosong)' if keep else 'masuk sementara, nanti ditimpa'))
        elif not keep:
            log.append((e['level'], e['name'], 'TOLAK'))
        else:
            victim = next((s for s in have if s not in wanted), None)
            if victim is None:
                log.append((e['level'], e['name'], 'GAGAL — semua slot terpakai'))
                return {'ok': False, 'have': have, 'log': log,
                        'missing': [e['name']], 'last': last}
            have[have.index(victim)] = e['name']
            log.append((e['level'], e['name'], f'timpa {victim}'))
    missing = [s for s in wanted if s not in have]
    return {'ok': not missing, 'have': have, 'log': log,
            'missing': missing, 'last': last}


def count_fusions(n: Dict) -> int:
    """Fusi yang benar-benar dijalankan pemain, sama dengan langkah `fuse` di steps().

    Expander berbagi subtree antar cabang, jadi menjumlah rekursif menghitung
    subtree yang sama berkali-kali (Thor dulu tercatat 2883 fusi). Persona yang
    sudah dibuat cukup dipanggil ulang dari Compendium, bukan difusi lagi.
    """
    return sum(1 for st in steps(n) if st['kind'] == 'fuse')
