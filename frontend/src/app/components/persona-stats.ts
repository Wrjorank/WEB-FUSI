import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Affinities, BuildStyle, Stats } from '../models/fusion';

const LABEL: Record<keyof Stats, string> = { st: 'St', ma: 'Ma', en: 'En', ag: 'Ag', lu: 'Lu' };
const KEY: Partial<Record<BuildStyle, (keyof Stats)[]>> = {
  physical: ['st'], magic: ['ma'], healer: ['ma', 'en'], support: ['ma', 'ag'],
};
const ELEM: Record<string, string> = {
  slash: 'Slash', strike: 'Strike', pierce: 'Pierce', fire: 'Fire', ice: 'Ice',
  elec: 'Elec', wind: 'Wind', light: 'Light', dark: 'Dark',
};
const AFF: Record<string, string> = { weak: 'Weak', resist: 'Res', null: 'Null', repel: 'Repel', drain: 'Drain' };

/** Stat dasar persona (bar 0–99) + afinitas elemen. */
@Component({
  selector: 'app-persona-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bars">
      @for (k of keys; track k) {
        <div class="bar" [class.bar--key]="highlight().includes(k)">
          <span class="lb">{{ label[k] }}</span>
          <span class="track"><span class="fill" [style.width.%]="(stats()[k] / 99) * 100"></span></span>
          <span class="val">{{ stats()[k] }}</span>
        </div>
      }
    </div>
    @if (affs().length) {
      <div class="affs">
        @for (a of affs(); track a.el) {
          <span class="aff" [class]="'aff aff--' + a.kind">{{ a.el }} {{ a.label }}</span>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .bars { display: grid; gap: 0.22rem; }
    .bar { display: grid; grid-template-columns: 1.6rem 1fr 1.7rem; align-items: center; gap: 0.45rem;
           font-size: 0.72rem; color: var(--text-faint); font-variant-numeric: tabular-nums; }
    .track { height: 5px; border-radius: 999px; background: var(--surface-sunken); overflow: hidden; }
    .fill { display: block; height: 100%; border-radius: inherit; background: rgba(148, 172, 220, 0.45); }
    .val { text-align: right; }
    .bar--key { color: var(--text); font-weight: 700; }
    .bar--key .fill { background: linear-gradient(90deg, var(--accent), #c084fc); }
    .affs { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-top: 0.5rem; }
    .aff { font-size: 0.66rem; padding: 0.1rem 0.4rem; border-radius: 999px;
           border: 1px solid var(--border); color: var(--text-muted); }
    .aff--weak { color: var(--bad); border-color: rgba(248, 113, 113, 0.35); }
    .aff--resist { color: var(--ok); border-color: rgba(52, 211, 153, 0.3); }
    .aff--null, .aff--repel, .aff--drain { color: #93c5fd; border-color: rgba(147, 197, 253, 0.35); }
  `],
})
export class PersonaStats {
  readonly stats = input.required<Stats>();
  readonly res = input<Affinities>({});
  readonly style = input<BuildStyle | undefined>(undefined);

  protected readonly keys = Object.keys(LABEL) as (keyof Stats)[];
  protected readonly label = LABEL;
  protected readonly highlight = computed(() => KEY[this.style() ?? 'hybrid'] ?? []);
  protected readonly affs = computed(() =>
    Object.entries(this.res() ?? {}).map(([el, kind]) => ({
      el: ELEM[el] ?? el, kind: kind!, label: AFF[kind!] ?? kind,
    })),
  );
}
