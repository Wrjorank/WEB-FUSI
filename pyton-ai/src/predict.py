"""CLI utama — rencana fusi lengkap dari nol sampai jadi, langkah demi langkah.

  python predict.py --persona "Parvati" --mc 50 \
      --skills "Diarama" "Mediarama" "Me Patra" "Mabaisudi" \
               "Spirit Drain" "Resist Fire" "Divine Grace" "Drain Ability"
"""
import argparse
import json
import os
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')
sys.setrecursionlimit(10000)

from features import node_features
from fusion_solver import (COST_FUSION, Expander, Solver, count_fusions,
                           simulate, steps, tree_json, tree_lines)
from rule_engine import (MAX_SLOTS, PERSONA_KEY, SKILL_KEY, canon_skill,
                         classify_skill, db, db_slot_src, donors, fusable,
                         get_persona, is_reward, learn_level, max_inherit_for,
                         near, set_unlocked)

REASON = {
    'unknown_skill': "skill tidak ada di database",
    'no_donor': "tidak ada persona fusable manapun yang punya skill ini",
}


def parse_args():
    ap = argparse.ArgumentParser(description="P3R fusion planner (rule engine + Random Forest)")
    ap.add_argument('--persona', required=True)
    ap.add_argument('--mc', type=int, required=True, help="batas level MC (hard cap)")
    ap.add_argument('--skills', nargs='+', required=True)
    ap.add_argument('--depth', type=int, default=3)
    ap.add_argument('--maxdepth', type=int, default=5)
    ap.add_argument('--width', type=int, default=60)
    ap.add_argument('--leafdepth', type=int, default=20, help="seberapa dalam leaf diurai jadi fusi")
    ap.add_argument('--expand-all', action='store_true',
                    help="urai SEMUA bahan sampai akar, bukan hanya penyumbang skill")
    ap.add_argument('--owned', default='', help="persona yang sudah dimiliki, pisah koma")
    ap.add_argument('--strictinnate', action='store_true')
    ap.add_argument('--unlocked', action='store_true',
                    help="izinkan hadiah Social Link Rank 10 jadi hasil fusi "
                         "(pakai kalau Social Link-nya sudah maks)")
    ap.add_argument('--no-rf', action='store_true', help="matikan Random Forest (hasil harus tetap sama)")
    ap.add_argument('--json', action='store_true')
    return ap.parse_args()


def main():
    a = parse_args()
    out, J = [], {'target': a.persona, 'mc': a.mc, 'skills': []}
    log = out.append

    def die(msg, suggest=None):
        """Dalam mode --json, error pun harus JSON — pemanggil (Laravel) parsing stdout."""
        if a.json:
            print(json.dumps({'error': msg, 'suggestions': suggest or [],
                              'target': a.persona, 'mc': a.mc,
                              'results': [], 'steps': []}, ensure_ascii=False))
        else:
            print(f"✗ {msg}")
            if suggest:
                print("   maksudmu: " + ', '.join(f'"{x}"' for x in suggest) + " ?")
        sys.exit(0 if a.json else 1)

    set_unlocked(a.unlocked)      # harus sebelum resep di-cache

    # ------------------------------------------------- resolusi nama exact --
    target = get_persona(a.persona)
    if not target:
        die(f"persona \"{a.persona}\" tidak dikenal", near(a.persona, PERSONA_KEY))

    wanted = []
    for raw in a.skills:
        c = canon_skill(raw)
        if c is None:
            die(f"skill \"{raw}\" tidak dikenal", near(raw, SKILL_KEY))
        wanted.append(c)

    if len(wanted) > MAX_SLOTS:
        die(f"minta {len(wanted)} skill, slot cuma {MAX_SLOTS}")

    # Kegagalan yang paling membingungkan: target ada di database tapi tidak bisa
    # jadi hasil fusi, sehingga solver diam-diam tidak menemukan apa pun.
    if is_reward(target) and not a.unlocked:
        # Saran perbaikannya berbeda per pemanggil: pengguna CLI menambah flag,
        # pengguna web tidak pernah melihat flag. Sebutkan faktanya saja di JSON.
        fix = ("" if a.json else
               " Kalau Social Link-nya sudah maks, ulangi dengan --unlocked.")
        die(f"{target['name']} adalah hadiah Social Link ({target['unlock']}), "
            f"bukan hasil fusi — persona ini didapat dari memaksimalkan relasinya, "
            f"lalu boleh difusi ulang dari Compendium.{fix}")

    # Layer RF sepenuhnya opsional. Di deployment gratis, model 62 MB dan
    # scikit-learn sengaja tidak diikutkan — jadi ketiadaannya harus menurunkan
    # mode dengan tenang, bukan menjatuhkan seluruh request. Rencana dan biaya
    # yang dihasilkan tetap identik; RF hanya mengurutkan kandidat.
    ranker, rf_note = None, None
    if not a.no_rf:
        try:
            from rf_rank import RFRanker
            ranker = RFRanker()
        except (ImportError, OSError, FileNotFoundError) as e:
            rf_note = (f"layer Random Forest dilewati — {type(e).__name__}: {e}. "
                       f"Hasilnya sama persis, hanya urutan pencarian yang beda.")

    n_ings = len(db['special'][target['name']]) if target['name'] in db['special'] else 2
    cap_slots = MAX_SLOTS - (len(target['innate']) if a.strictinnate else 0)
    cap_ings = max_inherit_for(n_ings * MAX_SLOTS)
    cap = min(cap_slots, cap_ings)

    log(f"═══ {target['name']} — {target['arcana']} Lv{target['level']}, "
        f"inherit type {target['inherits']}")
    log(f"    MC cap Lv{a.mc} (hard cap), depth {a.depth}→{a.maxdepth}, width {a.width}, "
        f"RF {'MATI' if a.no_rf else 'AKTIF'}")
    log(f"    {'special fusion ' + str(n_ings) + ' bahan' if target['name'] in db['special'] else 'fusi normal 2 bahan'}"
        f" → maks {cap} warisan; tabel batas: {db_slot_src}")
    if target['name'] in db['special']:
        log(f"    ⚑ SPECIAL: {' × '.join(db['special'][target['name']])}")
    log('')

    # ---------------------------------------- klasifikasi per skill (rule) --
    log('── Status tiap skill (keputusan 100% rule engine) ───────────────')
    free, to_inherit, rejected = [], [], []
    for s in wanted:
        status, data = classify_skill(target, s, a.mc)
        if status == 'FREE_INNATE':
            log(f"  ✔ {s:<16} gratis — innate")
            J['skills'].append({'skill': s, 'status': 'GRATIS', 'detail': 'innate'})
            free.append(s)
        elif status == 'FREE_LEVELUP':
            log(f"  ✔ {s:<16} gratis — dipelajari sendiri di Lv{data}")
            J['skills'].append({'skill': s, 'status': 'GRATIS', 'detail': f'Lv{data}'})
            free.append(s)
        elif status == 'IMPOSSIBLE':
            code, extra = data if isinstance(data, tuple) else (data, None)
            if code == 'blocked_by_inherit_type':
                why = f"diblokir inherit type {target['inherits']} (kolom {extra})"
            elif code == 'donor_level_exceeds_mc':
                why = f"donor terendah {extra} > MC Lv{a.mc}"
            else:
                why = REASON.get(code, code)
            log(f"  ✗ {s:<16} MUSTAHIL — {why}")
            J['skills'].append({'skill': s, 'status': 'MUSTAHIL', 'reason': why})
            rejected.append((s, why))
        else:
            cands = data
            pick = cands[0]                       # aturan: donor level terendah
            note, rf_score = '', None
            if ranker and len(cands) > 1:
                # RF hanya tie-break di antara donor yang levelnya sama-sama terendah
                lo = cands[0]['at']
                tied = [c for c in cands if c['at'] == lo]
                if len(tied) > 1:
                    scored = [(ranker.score_donor(target, c, s, a.mc), c) for c in tied]
                    scored.sort(key=lambda x: (x[0], x[1]['persona']['level']))
                    pick, rf_score = scored[0][1], scored[0][0]
                    note = (f"  [RF: {len(tied)} donor seri di Lv{lo}, "
                            f"skor {rf_score:.1f}]")
                else:
                    note = f"  [{len(cands)} donor valid, terendah dipilih]"
            if ranker and rf_score is None:
                rf_score = ranker.score_donor(target, pick, s, a.mc)
            log(f"  ⇐ {s:<16} warisi dari {pick['persona']['name']} "
                f"(Lv{pick['at']}){note}")
            J['skills'].append({'skill': s, 'status': 'WARISI',
                                'donor': pick['persona']['name'],
                                'donor_level': pick['at'],
                                'n_candidates': len(cands),
                                'rf_score': round(float(rf_score), 2) if rf_score is not None else None})
            to_inherit.append(s)

    # ------------------------------------------- best-effort: buang tersulit --
    def hardness(s):
        d = donors(s)
        return (float('inf'), 0) if not d else (min(x['at'] for x in d), -len(d))

    def reject(s, why):
        """Satu-satunya jalan membuang skill — teks DAN JSON harus ikut berubah.

        Skill di sini sudah lolos classify_skill (donornya nyata), tapi gugur di
        tahap kapasitas/pencarian. Kalau entri JSON-nya dibiarkan 'WARISI',
        front-end menampilkan 8 skill berhasil padahal rencananya cuma memuat 6.
        """
        rejected.append((s, why))
        log(f"  ✗ {s:<16} MUSTAHIL — {why}")
        for e in J['skills']:
            if e['skill'] == s:
                e.update({'status': 'MUSTAHIL', 'reason': why,
                          'was_donor': e.get('donor')})
                e.pop('donor', None)
                e.pop('donor_level', None)

    if len(to_inherit) > cap:
        why = (f"fusi {n_ings}-bahan cuma memberi {cap_ings} slot warisan"
               if cap_ings < cap_slots else f"cuma ada {cap_slots} slot warisan")
        over = sorted(to_inherit, key=hardness, reverse=True)[:len(to_inherit) - cap]
        for s in over:
            reject(s, why)
        to_inherit = [s for s in to_inherit if s not in over]

    # ------------------------------------------------------ cari pohon fusi --
    t0 = time.time()
    owned = {x.strip().lower() for x in a.owned.split(',') if x.strip()}
    nodes = 0

    def attempt(subset):
        """Coba semua depth untuk satu subset skill. Return (solusi, depth)."""
        nonlocal nodes
        for d in range(a.depth, a.maxdepth + 1):
            s = Solver(mc=a.mc, width=a.width, owned=owned, strict_innate=a.strictinnate,
                       rank=(ranker.rank_recipes if ranker else None))
            r = s.solve(target, list(subset), d)
            nodes += s.nodes
            if r:
                return r, d
        return None, a.depth

    # Greedy "buang yang tersulit" bisa membuang skill yang salah: kalau A dan B
    # sama-sama gagal bersama, sering hanya SATU dari keduanya yang benar-benar
    # menghalangi. Jadi setiap kandidat drop dicoba beneran, dan yang dipilih
    # adalah yang menghasilkan biaya termurah — bukan yang kelihatan tersulit.
    work = list(to_inherit)
    sol, used_depth = attempt(work)
    dropped = []
    while sol is None and work:
        order = sorted(work, key=hardness, reverse=True)
        if ranker and len(work) > 1:
            # RF mengurutkan kandidat drop: yang subsetnya diprediksi paling
            # murah dicoba lebih dulu, sehingga solusi bagus ketemu lebih awal.
            pred = ranker.cost([node_features(target, [x for x in work if x != s],
                                              a.mc, a.depth) for s in order])
            order = [s for _, s in sorted(zip(pred, order), key=lambda z: z[0])]
        best, best_v, best_d = None, None, a.depth
        for victim in order:
            cand, d = attempt([x for x in work if x != victim])
            if cand and (best is None or cand['cost'] < best['cost']):
                best, best_v, best_d = cand, victim, d
            if cand:
                break                       # urutan sudah dipandu RF — ambil yang pertama
        if best is None:
            best_v = order[0]
        dropped.append(best_v)
        work.remove(best_v)
        sol, used_depth = (best, best_d) if best else (None, a.depth)

    for v in dropped:
        reject(v, f"tidak ketemu jalur sampai depth {a.maxdepth} / MC Lv{a.mc}")
    to_inherit = work
    ms = int((time.time() - t0) * 1000)

    if not sol:
        log('\n✗ Persona ini pun tidak bisa difusi dalam batas yang diberikan.')
        print('\n'.join(out))
        sys.exit(0)

    # Default: hanya persona penyumbang skill yang dijabarkan sampai akar. Batu
    # loncatan cukup 'Dapatkan X' — menguraikan semuanya membengkak jadi 100+
    # langkah tanpa menambah informasi yang dipakai pemain.
    # fusi inti: yang wajib kalau semua bahan sudah ada di tangan/Compendium
    core = count_fusions(sol)
    Expander(a.mc).expand_leaves(sol, a.leafdepth,
                                 only_contributors=not a.expand_all)
    got = len(wanted) - len(rejected)
    verdict = '✔ BISA' if got == len(wanted) else f'◐ SEBAGIAN — {got}/{len(wanted)} skill'
    rf_txt = (f", RF menskor {ranker.rows_scored} kandidat dalam {ranker.calls} batch"
              if ranker else '')
    log('')
    log(f"{verdict} — {count_fusions(sol)} fusi dari nol ({core} inti), biaya {sol['cost']:.1f}, "
        f"depth {used_depth}, {nodes} node dicari, {ms}ms{rf_txt}")
    if rf_note:
        log(f"  ⚠ {rf_note}")

    # ------------------------------------------------------------- render --
    log('')
    log('── Pohon fusion (dari akar ke target) ───────────────────────────')
    for l in tree_lines(sol):
        log('  ' + l)

    log('')
    log('── Urutan langkah: mulai dari NOL ───────────────────────────────')
    seq = []
    n = 1
    for st in steps(sol):
        node = st['node']
        if st['kind'] == 'reuse':
            log(f"  {n}. {node['p']['name']} (Lv{node['level']}) — pakai lagi: "
                f"panggil ulang dari Compendium (atau fusi ulang persis seperti di atas)")
            seq.append({'no': n, 'action': 'reuse', 'persona': node['p']['name'],
                        'level': node['level']})
        elif st['kind'] == 'get':
            g = node
            extra = ''
            if g['level'] > g['p']['level']:
                for_what = ', '.join(o['s'] for o in g['own'] if o['l'] > g['p']['level'])
                extra = f" lalu naikkan ke Lv{g['level']}" + (f" untuk {for_what}" if for_what else '')
            if g.get('cycle'):
                root = ' — resepnya butuh dirinya sendiri, ambil langsung'
            elif g.get('skipped'):
                root = ' — batu loncatan, tidak perlu dibedah (pakai --expand-all)'
            elif g.get('base'):
                root = ' — AKAR, ambil dari Shuffle Time / Tartarus'
            else:
                root = ' — masih bisa diurai, naikkan --leafdepth'
            log(f"  {n}. Dapatkan {g['p']['name']} ({g['p']['arcana']} Lv{g['p']['level']})"
                f"{extra}{root}")
            seq.append({'no': n, 'action': 'get', 'persona': g['p']['name'],
                        'arcana': g['p']['arcana'], 'base_level': g['p']['level'],
                        'grind_to': g['level'] if g['level'] > g['p']['level'] else None,
                        'is_root': bool(g.get('base')) and not g.get('cycle'),
                        'cycle': bool(g.get('cycle')),
                        'skipped': bool(g.get('skipped')),
                        # akar sungguhan vs sekadar mentok --leafdepth: tanpa
                        # pembeda ini, "Get Sati" terlihat sama dengan "Get Orpheus"
                        # padahal Sati masih punya resep fusi sendiri
                        'can_expand': not g.get('base')})
        else:
            f = node
            ing = ' × '.join(f"{k['p']['name']}(Lv{k['level']})" for k in f['via']['ings'])
            tail = '' if f['inherit'] else '   (tanpa warisan — cuma untuk mendapat personanya)'
            log(f"  {n}. Fusi {ing} → {f['p']['name']}{tail}")
            inh = {}
            for i, b in enumerate(f['via']['buckets']):
                if b:
                    src = f['via']['ings'][i]['p']['name']
                    log(f"        warisi dari {src}: {', '.join(b)}")
                    inh[src] = b
            for k in f['via']['ings']:
                if k.get('pad'):
                    log(f"        ⚠ {k['p']['name']} harus penuh {MAX_SLOTS} slot: "
                        f"warisi {k['pad']} skill bebas tambahan saat memfusinya")
            if f['via']['fillerNeed']:
                log(f"        ⚠ BUTUH FUSI >2 BAHAN: total skill bahan kurang "
                    f"{f['via']['fillerNeed']} lagi ({f['via']['totalSkills']} → "
                    f"{f['via']['needTotal']}). Pastikan lewat preview Velvet Room.")
            if f['inherit']:
                log(f"        total skill bahan {f['via']['totalSkills']} "
                    f"(butuh ≥ {f['via']['needTotal']})")
            if f['level'] > f['p']['level']:
                log(f"        naikkan {f['p']['name']} ke Lv{f['level']}")
            seq.append({'no': n, 'action': 'fuse',
                        'ingredients': [f"{k['p']['name']} (Lv{k['level']})"
                                        for k in f['via']['ings']],
                        # nama mentah: front-end memakainya untuk mencocokkan
                        # langkah `get`/`reuse` ke fusi yang benar-benar memakainya
                        'ingredient_names': [k['p']['name'] for k in f['via']['ings']],
                        'result': f['p']['name'], 'inherit_from': inh,
                        'inherit': list(f['inherit']),
                        'total_skills': f['via']['totalSkills'],
                        'need_total': f['via']['needTotal'],
                        'filler_need': f['via']['fillerNeed'],
                        'pad': {k['p']['name']: k['pad'] for k in f['via']['ings']
                                if k.get('pad')},
                        'grind_to': f['level'] if f['level'] > f['p']['level'] else None})
        n += 1
    J['steps'] = seq

    # --------------------------------------------------------- verifikasi --
    sim = simulate(target, wanted, to_inherit, a.strictinnate)
    log('')
    log('── Setelah jadi: jadwal level-up ────────────────────────────────')
    log(f"  Lv{target['level']}: {len(target['innate']) + len(to_inherit)}/{MAX_SLOTS} slot"
        f" — {', '.join(list(to_inherit) + list(target['innate']))}")
    for lv, name, act in sim['log']:
        log(f"  Lv{lv}: {name} → {act}")

    log('')
    log('── Verifikasi hasil akhir ───────────────────────────────────────')
    log(f"  skill akhir ({len(sim['have'])}/{MAX_SLOTS}): {', '.join(sim['have'])}")
    extra = [s for s in sim['have'] if s not in wanted]
    if sim['ok']:
        log(f"  ✔ semua {len(wanted)} skill tercapai di Lv{sim['last']}"
            + (f" (sisa slot: {', '.join(extra)})" if extra else " — persis, tanpa sisa"))
    else:
        log(f"  ◐ dapat {len(wanted) - len(sim['missing'])} dari {len(wanted)} di Lv{sim['last']}")
        log(f"  ✗ tidak dapat: {', '.join(sim['missing'])}")
    J['verified'] = sim['ok']
    J['final_skills'] = sim['have']

    risky = [(w, db['skills'][w]) for w in wanted
             if db['skills'][w].get('upgrade')
             and (db['skills'][w].get('uplvl') is None or target['level'] >= db['skills'][w]['uplvl'])]
    if risky:
        log('')
        log('── Risiko mutation saat fusi (base 12.5%) ───────────────────────')
        for w, s in risky:
            log(f"  {w} → {s['upgrade']}" + (f" (aktif dari Lv{s['uplvl']})" if s.get('uplvl') else ''))

    J['summary'] = {
        'verdict': verdict, 'got': got, 'wanted': len(wanted),
        'fusions': count_fusions(sol), 'core_fusions': core, 'cost': round(float(sol['cost']), 1),
        'depth': used_depth, 'nodes': nodes, 'ms': ms,
        'rf': ranker is not None,
        'rf_rows_scored': ranker.rows_scored if ranker else 0,
        'rf_note': rf_note,
    }
    J['levelup_schedule'] = [{'level': lv, 'skill': nm, 'action': act}
                             for lv, nm, act in sim['log']]
    J['tree'] = tree_lines(sol)
    J['tree_json'] = tree_json(sol)
    J['mutation_risk'] = [{'skill': w, 'becomes': s['upgrade'], 'from_level': s.get('uplvl')}
                          for w, s in risky]
    J['results'] = J['skills']          # alias kompatibel dengan front-end lama

    if a.json:
        print(json.dumps(J, ensure_ascii=False, indent=2))
    else:
        print('\n'.join(out))


if __name__ == '__main__':
    main()
