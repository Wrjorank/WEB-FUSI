import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

import { Plan } from '../models/fusion';
import { FusionTree } from './fusion-tree';
import { RouteView } from './route-view';
import { SkillOutcomes } from './skill-outcomes';
import { Verification } from './verification';

type Tab = 'tree' | 'steps' | 'skills' | 'final';

/** Ringkasan + tab hasil. Dipakai halaman Perencana dan AI Builder. */
@Component({
  selector: 'app-plan-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FusionTree, RouteView, SkillOutcomes, Verification],
  template: `
    @let p = plan();
    <header class="verdict" [class.verdict--partial]="partial()">
      <div class="v-main">
        <p class="v-label">Target</p>
        <h2>{{ p.target }}</h2>
        <p class="v-line">{{ p.summary.verdict }}</p>
      </div>
      <div class="stats">
        <div class="stat">
          <span class="s-val">{{ p.summary.core_fusions ?? p.summary.fusions }}</span>
          <span class="s-lbl">fusi inti</span>
        </div>
        <div class="stat">
          <span class="s-val">{{ p.summary.fusions }}</span>
          <span class="s-lbl">dari nol</span>
        </div>
        <div class="stat">
          <span class="s-val">{{ p.summary.got }}/{{ p.summary.wanted }}</span>
          <span class="s-lbl">skill</span>
        </div>
        <div class="stat">
          <span class="s-val">Lv{{ p.mc }}</span>
          <span class="s-lbl">batas MC</span>
        </div>
      </div>
    </header>
    <p class="v-foot">
      depth {{ p.summary.depth }} · {{ p.summary.nodes }} node dicari · {{ p.summary.ms }} ms ·
      {{ p.summary.rf ? 'RF menskor ' + p.summary.rf_rows_scored + ' kandidat' : 'solver eksak' }}
      @if (p.summary.rf_note) { <span class="warn">· {{ p.summary.rf_note }}</span> }
    </p>

    <nav class="tabs" role="tablist">
      @for (t of tabs(); track t.id) {
        <button type="button" role="tab" class="tab" [class.tab--on]="tab() === t.id"
                [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">
          {{ t.label }}
        </button>
      }
    </nav>

    <div class="pane">
      @switch (tab()) {
        @case ('tree') { <app-fusion-tree [tree]="p.tree_json!" /> }
        @case ('steps') { <app-route-view [steps]="p.steps" /> }
        @case ('skills') { <app-skill-outcomes [outcomes]="p.results" /> }
        @case ('final') { <app-verification [plan]="p" [wanted]="wanted()" /> }
      }
    </div>
  `,
  styles: [`
    :host { display: block; animation: rise 0.35s cubic-bezier(0.16, 1, 0.3, 1); }
    .verdict {
      display: flex; flex-wrap: wrap; gap: 1rem 1.5rem; justify-content: space-between; align-items: center;
      padding: 1rem 1.2rem;
      border-radius: var(--r-md);
      background: linear-gradient(120deg, var(--ok-soft), transparent 75%);
      border: 1px solid rgba(52, 211, 153, 0.28);
    }
    .verdict--partial {
      background: linear-gradient(120deg, var(--warn-soft), transparent 75%);
      border-color: rgba(251, 191, 36, 0.28);
    }
    .v-label { font-size: 0.66rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-faint); }
    h2 { font-size: 1.7rem; font-weight: 800; letter-spacing: -0.02em; }
    .v-line { color: var(--ok); font-weight: 600; font-size: 0.92rem; }
    .verdict--partial .v-line { color: var(--warn); }
    .stats { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    @media (max-width: 560px) {
      .verdict { padding: 0.85rem; }
      .stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); width: 100%; gap: 0.35rem; }
      .stats .stat { min-width: 0; padding: 0.4rem 0.2rem; }
      .tab { flex: 0 0 auto; padding: 0.45rem 0.7rem; font-size: 0.8rem; }
    }
    .stat {
      display: flex; flex-direction: column; align-items: center; min-width: 74px;
      padding: 0.45rem 0.6rem; border-radius: var(--r-sm);
      background: var(--surface-sunken); border: 1px solid var(--border);
    }
    .s-val { font-size: 1.15rem; font-weight: 750; font-variant-numeric: tabular-nums; }
    .s-lbl { font-size: 0.66rem; color: var(--text-faint); text-transform: uppercase; letter-spacing: 0.06em; }
    .v-foot { margin: 0.45rem 0 1rem; font-size: 0.74rem; color: var(--text-faint); }
    .warn { color: var(--warn); }

    .tabs {
      display: flex; gap: 0.25rem; padding: 0.25rem; margin-bottom: 1rem;
      background: var(--surface-sunken); border: 1px solid var(--border); border-radius: var(--r-md);
      overflow-x: auto;
    }
    .tab {
      flex: 1; white-space: nowrap; padding: 0.5rem 0.8rem; font-size: 0.84rem;
      color: var(--text-muted); background: transparent;
    }
    .tab:hover { color: var(--text); }
    .tab--on { color: #fff; background: var(--accent-soft); box-shadow: inset 0 0 0 1px rgba(77, 144, 254, 0.45); }
  `],
})
export class PlanResult {
  readonly plan = input.required<Plan>();
  readonly wanted = input.required<string[]>();

  protected readonly partial = computed(() => this.plan().summary.got < this.plan().summary.wanted);

  protected readonly tabs = computed(() => [
    ...(this.plan().tree_json ? [{ id: 'tree' as Tab, label: '🌳 Pohon fusi' }] : []),
    { id: 'steps' as Tab, label: '📜 Langkah' },
    { id: 'skills' as Tab, label: '✦ Status skill' },
    { id: 'final' as Tab, label: '✔ Hasil akhir' },
  ]);

  /** Kembali ke tab pertama setiap kali rencana baru masuk. */
  protected readonly tab = linkedSignal<Tab>(() => this.tabs()[0].id);
}
