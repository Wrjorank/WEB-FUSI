// ═══════════════════════════════════════════════════════════════════════
// Fusion Engine — browser-side port of p3r-solve.js / p3r-build.js
// ═══════════════════════════════════════════════════════════════════════

const FusionEngine = (() => {
  const MAX_SLOTS = 8;

  // ── helpers ──
  const fusable = (p) => !/initial persona/.test(p.unlock);
  const creatable = (p) => fusable(p) && !/Rank 10|Max/.test(p.unlock);

  const learnLevel = (p, s) => {
    if (p.innate.includes(s)) return p.level;
    const l = p.learned.find(x => x.name === s);
    return l ? l.level : null;
  };

  const skillsAt = (p, lv) => p.innate.length + p.learned.filter(x => x.level <= lv).length;
  const maxSkillsEver = (p) => p.innate.length + p.learned.length;

  const allows = (p, s) => {
    const k = DB.skills[s];
    if (!k || !k.col) return false;
    const r = DB.inheritance[p.inherits];
    return !!r && k.col.every(c => r[c]);
  };

  const canCarry = (p, s) => learnLevel(p, s) !== null || allows(p, s);

  const maxInheritOf = (total) =>
    (DB.slots.filter(x => total >= x.total).pop() || { max: 1 }).max;

  const minTotalFor = (n) =>
    (DB.slots.find(x => x.max >= n) || { total: Infinity }).total;

  const donorsOf = (s) =>
    DB.personas.filter(p => fusable(p) && learnLevel(p, s) !== null);

  // ── build all 2-way recipes ──
  function buildRecipes() {
    const pool = DB.personas.filter(p => fusable(p));
    const results = DB.personas.filter(p => creatable(p) && !DB.specialRecipes[p.name]);
    const byArc = {};
    for (const r of results) (byArc[r.arcana] ||= []).push(r);
    for (const k in byArc) byArc[k].sort((a, b) => a.level - b.level);

    const out = {};
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const a = pool[i], b = pool[j];
        const shortB = ARC_FULL_TO_SHORT[b.arcana];
        const res = DB.fusionChart[`${a.arcana}|${shortB}`];
        if (!res || res === 'None') continue;
        const fullRes = ARC_SHORT_TO_FULL[res];
        const list = byArc[fullRes];
        if (!list) continue;
        const lvl = Math.floor((a.level + b.level) / 2) + 1;
        const best = list.find(r => r.level >= lvl);
        if (best) (out[best.name] ||= []).push({ a, b, lvl });
      }
    }
    return out;
  }

  // ── Simulation ──
  function simulate(target, wanted, inherited) {
    const have = [...inherited, ...target.innate].slice(0, MAX_SLOTS);
    const log = [];

    const events = target.learned.filter(x => x.level > target.level).sort((a, b) => a.level - b.level);
    const lastNeeded = Math.max(target.level, ...wanted.map(s => learnLevel(target, s) ?? 0));

    for (const e of events) {
      if (e.level > lastNeeded) {
        log.push({ level: e.level, skill: e.name, action: 'TOLAK', detail: 'Sudah tidak perlu naik level lagi' });
        continue;
      }
      const keep = wanted.includes(e.name);
      if (have.length < MAX_SLOTS) {
        have.push(e.name);
        log.push({ level: e.level, skill: e.name, action: keep ? 'DIPELAJARI' : 'SEMENTARA', detail: keep ? 'Slot kosong terisi' : 'Nanti ditimpa' });
      } else if (!keep) {
        log.push({ level: e.level, skill: e.name, action: 'TOLAK', detail: 'Tidak dibutuhkan' });
      } else {
        const victim = have.find(s => !wanted.includes(s));
        if (!victim) {
          log.push({ level: e.level, skill: e.name, action: 'GAGAL', detail: 'Semua slot terisi skill target' });
          return { ok: false, have, log };
        }
        have[have.indexOf(victim)] = e.name;
        log.push({ level: e.level, skill: e.name, action: 'TIMPA', detail: `Menimpa ${victim}` });
      }
    }
    const missing = wanted.filter(s => !have.includes(s));
    return { ok: !missing.length, have, log, missing, lastNeeded };
  }

  // ── Solver ──
  function solve(target, wanted, opts = {}) {
    const MC = opts.mc || target.level;
    const DEPTH = opts.depth || 3;
    const WIDTH = opts.width || 60;
    const MAXDEPTH = Math.max(DEPTH, opts.maxdepth || 5);
    const WAYS = 2;

    const RECIPES = buildRecipes();
    const COST_FUSION = 100;
    const COST_GRIND = 3;
    const COST_LEVEL = 0.5;

    const memo = new Map();
    let nodesVisited = 0;
    const t0 = performance.now();

    // split: free vs inherit
    const free = [], toInherit = [];
    for (const s of wanted) {
      (learnLevel(target, s) !== null ? free : toInherit).push(s);
    }

    // validate
    const rejected = [];
    let list = [];
    for (const s of toInherit) {
      if (!allows(target, s)) {
        const k = DB.skills[s];
        rejected.push({ skill: s, reason: `Ditolak inherit type ${target.inherits} (${k?.col?.join('/') || '?'})` });
        continue;
      }
      const d = donorsOf(s);
      if (!d.length) { rejected.push({ skill: s, reason: 'Tidak ada persona donor yang valid' }); continue; }
      const lo = Math.min(...d.map(p => learnLevel(p, s)));
      if (lo > MC) { rejected.push({ skill: s, reason: `Donor terendah butuh Lv${lo} > MC Lv${MC}` }); continue; }
      list.push(s);
    }

    // cap
    const nIngs = DB.specialRecipes[target.name] ? DB.specialRecipes[target.name].length : WAYS;
    const capSlots = MAX_SLOTS;
    const capIngs = maxInheritOf(nIngs * MAX_SLOTS);
    const cap = Math.min(capSlots, capIngs);

    if (list.length > cap) {
      const donorCount = (s) => donorsOf(s).length;
      const excess = [...list].sort((a, b) => donorCount(a) - donorCount(b)).slice(0, list.length - cap);
      for (const s of excess) rejected.push({ skill: s, reason: 'Melebihi kapasitas warisan' });
      list = list.filter(s => !excess.includes(s));
    }

    function _solve(p, need, depth) {
      const key = `${p.name}|${[...need].sort().join(',')}|${depth}`;
      if (memo.has(key)) return memo.get(key);
      memo.set(key, null);
      nodesVisited++;

      let level = p.level;
      const own = [], rest = [];
      for (const s of need) {
        const l = learnLevel(p, s);
        if (l === null) rest.push(s);
        else { own.push({ s, l }); if (l > level) level = l; }
      }
      if (level > MC) return null;

      const base = { p, level, own, grind: level - p.level };
      const leafCost = base.grind * COST_GRIND + p.level * COST_LEVEL;

      if (!rest.length) {
        const r = { ...base, inherit: [], via: null, cost: leafCost, fusions: 0 };
        memo.set(key, r);
        return r;
      }
      if (depth <= 0) return null;
      if (!rest.every(s => allows(p, s))) return null;
      if (rest.length > MAX_SLOTS) return null;

      let sets;
      if (DB.specialRecipes[p.name]) {
        const ings = DB.specialRecipes[p.name].map(n => DB.byName[n.toLowerCase()]);
        if (ings.some(x => !x)) return null;
        sets = [ings];
      } else {
        const cov = (t) => rest.filter(s => t.some(i => learnLevel(i, s) !== null)).length;
        sets = (RECIPES[p.name] || [])
          .filter(r => r.a.level <= MC && r.b.level <= MC)
          .map(r => [r.a, r.b])
          .sort((x, y) => cov(y) - cov(x) || (x[0].level + x[1].level) - (y[0].level + y[1].level))
          .slice(0, WIDTH);
      }

      let best = null;
      for (const ings of sets) {
        const options = rest.map(s =>
          ings.map((i, k) => [i, k]).filter(([i]) => canCarry(i, s)).map(([, k]) => k)
        );
        if (options.some(o => !o.length)) continue;

        const assign = new Array(rest.length);
        const walk = (idx) => {
          if (idx === rest.length) {
            const buckets = ings.map(() => []);
            rest.forEach((s, i) => buckets[assign[i]].push(s));
            const kids = [];
            for (let k = 0; k < ings.length; k++) {
              const r = _solve(ings[k], buckets[k], depth - 1);
              if (!r) return;
              kids.push(r);
            }
            const needTotal = minTotalFor(rest.length);
            const count = (k) => Math.min(MAX_SLOTS, skillsAt(k.p, k.level) + k.inherit.length);
            let have = kids.reduce((t, k) => t + count(k), 0);

            if (have < needTotal) {
              for (const k of kids) {
                while (have < needTotal && skillsAt(k.p, k.level) < maxSkillsEver(k.p)) {
                  const next = k.p.learned.find(x => x.level > k.level);
                  if (!next || next.level > MC) break;
                  const before = count(k);
                  k.level = next.level;
                  k.grind = k.level - k.p.level;
                  have += count(k) - before;
                }
              }
            }
            if (have < needTotal) return;

            const cost = COST_FUSION + leafCost + kids.reduce((t, k) => t + k.cost, 0);
            if (!best || cost < best.cost) {
              best = {
                ...base, inherit: rest.slice(),
                via: { ings: kids, buckets, totalSkills: have, needTotal },
                cost, fusions: 1 + kids.reduce((t, k) => t + k.fusions, 0)
              };
            }
            return;
          }
          for (const k of options[idx]) { assign[idx] = k; walk(idx + 1); }
        };
        walk(0);
      }
      memo.set(key, best);
      return best;
    }

    // Run solver with escalating depth
    let sol = null, usedDepth = DEPTH;
    while (list.length) {
      for (let d = DEPTH; d <= MAXDEPTH && !sol; d++) {
        sol = _solve(target, list, d);
        if (sol) usedDepth = d;
      }
      if (sol) break;
      const hardness = (s) => {
        const d = donorsOf(s);
        return d.length ? Math.min(...d.map(p => learnLevel(p, s))) : Infinity;
      };
      const victim = [...list].sort((a, b) => hardness(b) - hardness(a))[0];
      rejected.push({ skill: victim, reason: `Tidak ketemu jalur fusi sampai depth ${MAXDEPTH}` });
      list = list.filter(s => s !== victim);
    }

    const ms = Math.round(performance.now() - t0);

    // ── Generate Structured Steps ──
    function buildStructuredSteps(node, out = [], seen = new Map()) {
      const key = `${node.p.name}|${node.level}|${node.inherit.join(',')}`;
      if (seen.has(key)) {
        out.push({ kind: 'reuse', persona: node.p, level: node.level });
        return out;
      }
      if (!node.via) {
        seen.set(key, out.length);
        out.push({
          kind: 'get',
          persona: node.p,
          level: node.level,
          grindNeeded: node.level > node.p.level,
          skillsToLearn: node.own.filter(o => o.l > node.p.level)
        });
        return out;
      }
      for (const k of node.via.ings) buildStructuredSteps(k, out, seen);
      seen.set(key, out.length);

      const ingredients = node.via.ings.map((k, i) => ({
        persona: k.p,
        level: k.level,
        inheritedSkills: node.via.buckets[i]
      }));

      out.push({
        kind: 'fuse',
        result: node.p,
        resultLevel: node.level,
        ingredients,
        totalInherited: node.inherit,
        grindNeeded: node.level > node.p.level
      });
      return out;
    }

    function renderTreeText(node, indent = '') {
      const lines = [];
      const inh = node.inherit.length ? `  ⇐ warisi: ${node.inherit.join(', ')}` : '';
      const own = node.own.length ? `  [bawaan: ${node.own.map(o => o.s).join(', ')}]` : '';
      lines.push(`${indent}${node.p.name} (${node.p.arcana} Lv${node.p.level}${node.level > node.p.level ? ` → grind Lv${node.level}` : ''})${inh}${own}`);
      if (node.via) for (const k of node.via.ings) lines.push(...renderTreeText(k, indent + '    '));
      return lines;
    }

    const countFusions = (n) => n.via ? 1 + n.via.ings.reduce((t, k) => t + countFusions(k), 0) : 0;

    // Simulation
    const simResult = sol ? simulate(target, wanted, list) : null;

    // Plain text output
    const L = [];
    L.push(`═══ ${target.name} — ${target.arcana} Lv${target.level}, inherit type ${target.inherits}`);
    L.push(`    MC cap Lv${MC}, depth ${DEPTH}, width ${WIDTH}`);
    L.push('');
    L.push(`  gratis (bawaan / naik level): ${free.map(s => { const l = learnLevel(target, s); return l === target.level ? `${s} (innate)` : `${s} (Lv${l})`; }).join(', ') || '—'}`);
    L.push(`  harus diwariskan            : ${list.join(', ') || '—'}`);

    if (rejected.length) {
      L.push('');
      L.push('── Tidak bisa didapat ───────────────────────────────────────────');
      for (const item of rejected) L.push(`  ✗ ${item.skill} — ${item.reason}`);
    }

    if (sol) {
      const got = wanted.length - rejected.length;
      L.push('');
      L.push(`${got === wanted.length ? '✔ BISA' : `◐ SEBAGIAN — ${got} dari ${wanted.length} skill`} — ${countFusions(sol)} fusi total, depth ${usedDepth}, ${nodesVisited} node, ${ms}ms`);
      L.push('');
      L.push('── Pohon fusion ─────────────────────────────────────────────────');
      for (const l of renderTreeText(sol)) L.push('  ' + l);
    }

    const structuredSteps = sol ? buildStructuredSteps(sol) : [];

    return {
      success: !!sol,
      output: L.join('\n'),
      target,
      wantedSkills: wanted,
      freeSkills: free,
      toInheritSkills: list,
      rejectedSkills: rejected,
      fusionsCount: sol ? countFusions(sol) : 0,
      nodesVisited,
      ms,
      structuredTree: sol,
      structuredSteps,
      simulation: simResult
    };
  }

  // ── Build planner ──
  function planBuild(targetName, wanted) {
    const t = DB.byName[targetName.toLowerCase()];
    if (!t) return { success: false, output: `✗ Persona "${targetName}" tidak ada di database.` };

    const L = [];
    const rule = DB.inheritance[t.inherits] || null;
    L.push(`═══ ${t.name} — ${t.arcana}, Lv${t.level}, inherit type: ${t.inherits}`);
    if (t.unlock !== '-') L.push(`    unlock: ${t.unlock}`);
    L.push(`    innate : ${t.innate.join(', ')}`);
    L.push(`    belajar: ${t.learned.map(s => `${s.name} (${s.level})`).join(', ') || '-'}`);
    if (DB.specialRecipes[t.name]) L.push(`    ⚑ SPECIAL FUSION: ${DB.specialRecipes[t.name].join(' × ')}`);
    L.push('');

    const blocked = [], needInherit = [];
    L.push('── Status tiap skill ────────────────────────────────────────────');
    for (const w of wanted) {
      const sk = DB.skills[w];
      if (!sk) { blocked.push(`${w}: skill tidak dikenal`); L.push(`  ✗ ${w.padEnd(16)} SKILL TIDAK DIKENAL`); continue; }
      if (t.innate.includes(w)) { L.push(`  ✔ ${w.padEnd(16)} innate`); continue; }
      const l = t.learned.find(s => s.name === w);
      if (l) { L.push(`  ✔ ${w.padEnd(16)} dipelajari di Lv${l.level}`); continue; }
      if (!sk.col) { blocked.push(`${w}: tidak bisa diwariskan`); L.push(`  ✗ ${w.padEnd(16)} tidak bisa diwariskan`); continue; }
      const bad = rule ? sk.col.filter(c => !rule[c]) : sk.col;
      if (bad.length) { blocked.push(`${w}: diblokir inherit type ${t.inherits}`); L.push(`  ✗ ${w.padEnd(16)} DIBLOKIR`); continue; }
      const d = donorsOf(w);
      if (!d.length) { blocked.push(`${w}: tidak ada donor`); L.push(`  ✗ ${w.padEnd(16)} tidak ada donor`); continue; }
      needInherit.push(w);
      L.push(`  → ${w.padEnd(16)} harus diwariskan — donor: ${d.slice(0, 3).map(x => `${x.name}@${learnLevel(x, w)}`).join(', ')}`);
    }

    L.push('');
    L.push(blocked.length ? '  ✗ TIDAK BISA' : '  ✔ BISA');

    return { success: !blocked.length, output: L.join('\n'), target: t };
  }

  return { solve, planBuild, buildRecipes };
})();
