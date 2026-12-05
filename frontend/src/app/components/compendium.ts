import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export const ELEMENTS = [
  { key: 'slash', short: 'Sla', name: 'Slash' },
  { key: 'strike', short: 'Str', name: 'Strike' },
  { key: 'pierce', short: 'Pie', name: 'Pierce' },
  { key: 'fire', short: 'Fir', name: 'Fire' },
  { key: 'ice', short: 'Ice', name: 'Ice' },
  { key: 'elec', short: 'Ele', name: 'Elec' },
  { key: 'wind', short: 'Win', name: 'Wind' },
  { key: 'light', short: 'Lig', name: 'Light' },
  { key: 'dark', short: 'Dar', name: 'Dark' },
  { key: 'almighty', short: 'Alm', name: 'Almighty' },
] as const;

export const AFF_SHORT: Record<string, string> = {
  weak: 'Wk', resist: 'Rs', null: 'Nu', repel: 'Rp', drain: 'Dr',
};

export const ARCANA_ORDER = [
  'Fool', 'Magician', 'Priestess', 'Empress', 'Emperor', 'Hierophant', 'Lovers', 'Chariot',
  'Justice', 'Hermit', 'Fortune', 'Strength', 'Hanged', 'Death', 'Temperance', 'Devil',
  'Tower', 'Star', 'Moon', 'Sun', 'Judgement', 'Aeon', 'World',
];

export function arcanaRank(a: string): number {
  const i = ARCANA_ORDER.indexOf(a.replace(/ P$/, ''));
  return (i < 0 ? 99 : i) * 2 + (a.endsWith(' P') ? 1 : 0);
}

export type SortDir = 1 | -1;

/** urutan default: arcana lalu level menurun, seperti tabel compendium di game */
export function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a ?? '').localeCompare(String(b ?? ''));
}

/** satu sel afinitas, kosong untuk netral */
@Component({
  selector: 'app-aff',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (kind()) {<span class="aff" [class]="'aff aff--' + kind()">{{ short[kind()!] }}</span>}`,
  styles: [`
    :host { display: contents; }
    .aff { display: inline-block; min-width: 1.9rem; padding: 0.05rem 0.3rem; border-radius: 6px;
           font-size: 0.68rem; font-weight: 700; letter-spacing: 0.02em; text-align: center; }
    .aff--weak { color: #fecdd3; background: rgba(244, 63, 94, 0.28); }
    .aff--resist { color: #a7f3d0; background: rgba(16, 185, 129, 0.2); }
    .aff--null { color: #cbd5e1; background: rgba(148, 163, 184, 0.22); }
    .aff--repel { color: #bae6fd; background: rgba(14, 165, 233, 0.26); }
    .aff--drain { color: #e9d5ff; background: rgba(168, 85, 247, 0.3); }
  `],
})
export class AffCell {
  readonly kind = input<string | undefined>();
  protected readonly short = AFF_SHORT;
}
