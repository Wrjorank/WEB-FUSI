import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { AffCell, ELEMENTS, SortDir, arcanaRank, compare } from '../components/compendium';
import { SkillTipDirective } from '../components/skill-tip';
import { Persona, Stats } from '../models/fusion';
import { MetaStore } from '../services/meta-store';

type Col = 'arcana' | 'level' | 'name' | 'inherits' | keyof Stats;

@Component({
  selector: 'app-personas-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AffCell, SkillTipDirective],
  templateUrl: './personas-page.html',
  styleUrl: './compendium.scss',
})
export class PersonasPage {
  private readonly store = inject(MetaStore);
  protected readonly error = this.store.error;
  protected readonly elements = ELEMENTS.filter(e => e.key !== 'almighty');
  protected readonly statKeys: (keyof Stats)[] = ['st', 'ma', 'en', 'ag', 'lu'];

  protected readonly q = signal('');
  protected readonly arcana = signal('');
  protected readonly weak = signal('');
  protected readonly kind = signal<'all' | 'fusable' | 'special'>('all');
  protected readonly sort = signal<{ col: Col; dir: SortDir } | null>(null);
  protected readonly open = signal<string | null>(null);

  protected readonly all = computed(() => this.store.meta()?.personas ?? []);
  protected readonly arcanas = computed(() =>
    [...new Set(this.all().map(p => p.arcana))].sort((a, b) => arcanaRank(a) - arcanaRank(b)));

  protected readonly rows = computed(() => {
    const q = this.q().trim().toLowerCase();
    const arc = this.arcana(), weak = this.weak(), kind = this.kind();
    const list = this.all().filter(p =>
      (!q || p.name.toLowerCase().includes(q) || p.innate.concat(p.learned.map(l => l.name)).some(s => s.toLowerCase().includes(q)))
      && (!arc || p.arcana === arc)
      && (!weak || p.res?.[weak] === 'weak')
      && (kind === 'all' || (kind === 'fusable' ? p.selectable && !p.reward : !p.selectable || p.reward)));
    const s = this.sort();
    if (!s) return list.slice().sort((a, b) => arcanaRank(a.arcana) - arcanaRank(b.arcana) || b.level - a.level);
    return list.slice().sort((a, b) => compare(this.value(a, s.col), this.value(b, s.col)) * s.dir || a.level - b.level);
  });

  private value(p: Persona, col: Col): unknown {
    if (col === 'arcana') return arcanaRank(p.arcana);
    if (this.statKeys.includes(col as keyof Stats)) return p.stats?.[col as keyof Stats] ?? -1;
    return p[col as keyof Persona];
  }

  protected sortBy(col: Col) {
    const s = this.sort();
    const numeric = col === 'level' || this.statKeys.includes(col as keyof Stats);
    if (s?.col !== col) this.sort.set({ col, dir: numeric ? -1 : 1 });
    else if (s.dir === (numeric ? -1 : 1)) this.sort.set({ col, dir: numeric ? 1 : -1 });
    else this.sort.set(null);
  }

  protected arrow(col: Col) {
    const s = this.sort();
    return s?.col === col ? (s.dir === 1 ? '▲' : '▼') : '';
  }

  protected toggle(name: string) { this.open.update(o => (o === name ? null : name)); }

  protected topStat(p: Persona): keyof Stats | null {
    if (!p.stats) return null;
    return this.statKeys.reduce((a, b) => (p.stats![b] > p.stats![a] ? b : a));
  }

  protected isArcStart(i: number): boolean {
    const r = this.rows();
    return !this.sort() && i > 0 && r[i].arcana !== r[i - 1].arcana;
  }

  protected reset() { this.q.set(''); this.arcana.set(''); this.weak.set(''); this.kind.set('all'); this.sort.set(null); }
}
