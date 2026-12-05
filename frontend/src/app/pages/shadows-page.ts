import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

import { AffCell, ELEMENTS, SortDir, arcanaRank, compare } from '../components/compendium';
import { SkillTipDirective } from '../components/skill-tip';
import { Stats } from '../models/fusion';

export interface Shadow {
  name: string;
  ep: 'base' | 'aigis';
  arcana: string;
  level: number;
  exp: number;
  hp: number;
  mp: number;
  stats: Stats;
  res: Record<string, string>;
  ail: Record<string, string>;
  drops: Record<string, number>;
  area: string;
  skills: string[];
}

type Col = 'arcana' | 'level' | 'name' | 'hp' | 'mp' | 'exp' | 'area';

const AILMENTS = ['charm', 'poison', 'distress', 'confuse', 'fear', 'rage'];

@Component({
  selector: 'app-shadows-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AffCell, SkillTipDirective],
  templateUrl: './shadows-page.html',
  styleUrl: './compendium.scss',
})
export class ShadowsPage {
  protected readonly elements = ELEMENTS;
  protected readonly statKeys: (keyof Stats)[] = ['st', 'ma', 'en', 'ag', 'lu'];
  protected readonly ailments = AILMENTS;

  // relatif terhadap base href, jadi jalan di /app/ maupun dev server
  private readonly data = toSignal(
    inject(HttpClient).get<Shadow[]>('data/shadows.json').pipe(
      map(list => ({ list, error: null as string | null })),
      catchError(e => of({ list: [] as Shadow[], error: String(e?.message ?? e) })),
    ),
  );
  protected readonly all = computed(() => this.data()?.list ?? []);
  protected readonly error = computed(() => this.data()?.error ?? null);
  protected readonly loading = computed(() => !this.data());

  protected readonly q = signal('');
  protected readonly arcana = signal('');
  protected readonly weak = signal('');
  protected readonly ep = signal<'base' | 'aigis'>('base');
  protected readonly bossOnly = signal(false);
  protected readonly sort = signal<{ col: Col; dir: SortDir } | null>(null);
  protected readonly open = signal<string | null>(null);

  protected readonly scoped = computed(() => this.all().filter(s => s.ep === this.ep()));
  protected readonly arcanas = computed(() =>
    [...new Set(this.scoped().map(s => s.arcana))].sort((a, b) => arcanaRank(a) - arcanaRank(b)));

  protected readonly rows = computed(() => {
    const q = this.q().trim().toLowerCase();
    const arc = this.arcana(), weak = this.weak(), boss = this.bossOnly();
    const list = this.scoped().filter(s =>
      (!q || s.name.toLowerCase().includes(q) || s.area.toLowerCase().includes(q)
        || s.skills.some(k => k.toLowerCase().includes(q)) || Object.keys(s.drops).some(d => d.toLowerCase().includes(q)))
      && (!arc || s.arcana === arc)
      && (!weak || s.res[weak] === 'weak')
      && (!boss || this.isBoss(s)));
    const so = this.sort();
    if (!so) return list.sort((a, b) => arcanaRank(a.arcana) - arcanaRank(b.arcana) || b.level - a.level);
    return list.sort((a, b) =>
      compare(so.col === 'arcana' ? arcanaRank(a.arcana) : a[so.col], so.col === 'arcana' ? arcanaRank(b.arcana) : b[so.col]) * so.dir
      || a.level - b.level);
  });

  protected isBoss(s: Shadow) { return / P$/.test(s.arcana) || /P\d|Boss|Full Moon/i.test(s.area); }

  protected key(s: Shadow) { return s.ep + ':' + s.name; }

  protected dropList(s: Shadow) { return Object.entries(s.drops); }

  protected hasAil(s: Shadow) { return Object.keys(s.ail).length > 0; }

  protected sortBy(col: Col) {
    const s = this.sort();
    const numeric = !['name', 'area', 'arcana'].includes(col);
    const first: SortDir = numeric ? -1 : 1;
    if (s?.col !== col) this.sort.set({ col, dir: first });
    else if (s.dir === first) this.sort.set({ col, dir: (first * -1) as SortDir });
    else this.sort.set(null);
  }

  protected arrow(col: Col) {
    const s = this.sort();
    return s?.col === col ? (s.dir === 1 ? '▲' : '▼') : '';
  }

  protected toggle(k: string) { this.open.update(o => (o === k ? null : k)); }

  protected isArcStart(i: number): boolean {
    const r = this.rows();
    return !this.sort() && i > 0 && r[i].arcana !== r[i - 1].arcana;
  }

  protected setEp(ep: 'base' | 'aigis') { this.ep.set(ep); this.arcana.set(''); this.open.set(null); }

  protected reset() { this.q.set(''); this.arcana.set(''); this.weak.set(''); this.bossOnly.set(false); this.sort.set(null); }
}
