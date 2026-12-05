import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LevelUpEvent, Plan } from '../models/fusion';
import { SkillTipDirective } from './skill-tip';

@Component({
  selector: 'app-verification',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SkillTipDirective],
  template: `
    <section>
      <header class="head">
        <h2>Hasil akhir</h2>
        <p class="sub">
          Simulasi kenaikan level setelah persona jadi — bukti bahwa slot skill
          benar-benar berakhir seperti yang diminta.
        </p>
      </header>

      <div class="final" [class.final--bad]="!plan().verified">
        <span class="tag" [class.tag--ok]="plan().verified" [class.tag--warn]="!plan().verified">
          {{ plan().verified ? 'semua tercapai' : 'sebagian' }}
        </span>
        <div class="skills">
          @for (s of plan().final_skills; track s) {
            <span class="pill" [class.pill--want]="wanted().includes(s)" [appSkillTip]="s">{{ s }}</span>
          }
        </div>
      </div>

      @if (plan().levelup_schedule.length) {
        <div class="block">
          <p class="block-label">Jadwal naik level</p>
          @for (e of plan().levelup_schedule; track $index) {
            <div class="row" [class.row--drop]="isRejected(e)">
              <span class="lv">Lv{{ e.level }}</span>
              <span class="nm" [appSkillTip]="e.skill">{{ e.skill }}</span>
              <span class="act">{{ e.action }}</span>
            </div>
          }
        </div>
      }

      @if (plan().mutation_risk.length) {
        <div class="block block--warn">
          <p class="block-label">Risiko mutation saat fusi — peluang dasar 12,5%</p>
          @for (m of plan().mutation_risk; track m.skill) {
            <div class="row">
              <span class="nm">{{ m.skill }}</span>
              <span class="act">bisa berubah jadi <strong>{{ m.becomes }}</strong>@if (m.from_level) { , aktif dari Lv{{ m.from_level }} }</span>
            </div>
          }
        </div>
      }

      <details class="tree">
        <summary>Lihat pohon fusi mentah</summary>
        <pre class="scroll-x">{{ plan().tree.join('\n') }}</pre>
      </details>
    </section>
  `,
  styles: [`
    .head { margin-bottom: 1rem; }
    h2 { font-size: 1.15rem; }
    .sub { margin-top: 0.25rem; font-size: 0.82rem; color: var(--text-faint); max-width: 62ch; }

    .final {
      display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem;
      padding: 0.9rem 1rem;
      background: var(--ok-soft);
      border: 1px solid rgba(52, 211, 153, 0.28);
      border-radius: var(--r-md);
    }
    .final--bad { background: var(--warn-soft); border-color: rgba(251, 191, 36, 0.28); }

    .skills { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .pill {
      padding: 0.18rem 0.55rem; font-size: 0.78rem; border-radius: 999px;
      color: var(--text-muted);
      background: var(--surface-sunken);
      border: 1px solid var(--border);
    }
    /* Slot sisa yang tidak diminta harus mudah dibedakan dari yang diminta. */
    .pill--want { color: var(--text); border-color: var(--border-strong); font-weight: 600; }

    .block {
      margin-top: 0.85rem; padding: 0.85rem 1rem;
      background: var(--surface-sunken);
      border: 1px solid var(--border);
      border-radius: var(--r-md);
    }
    .block--warn { border-color: rgba(251, 191, 36, 0.28); }

    .block-label {
      font-size: 0.66rem; font-weight: 700; letter-spacing: 0.09em;
      text-transform: uppercase; color: var(--text-faint); margin-bottom: 0.5rem;
    }

    .row {
      display: flex; gap: 0.6rem; align-items: baseline;
      padding: 0.22rem 0; font-size: 0.84rem;
    }
    .row--drop { opacity: 0.5; }
    .lv { flex: 0 0 3.4rem; color: var(--text-faint); font-variant-numeric: tabular-nums; }
    .nm { flex: 0 0 auto; font-weight: 600; }
    .act { color: var(--text-muted); }
    strong { color: var(--text); }

    .tree { margin-top: 0.85rem; }
    summary {
      cursor: pointer; font-size: 0.82rem; color: var(--text-faint);
      padding: 0.4rem 0;
    }
    summary:hover { color: var(--text-muted); }
    pre {
      margin-top: 0.5rem; padding: 0.85rem 1rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.76rem; line-height: 1.65; color: var(--text-muted);
      background: rgba(0, 0, 0, 0.35);
      border: 1px solid var(--border);
      border-radius: var(--r-md);
    }
  `],
})
export class Verification {
  readonly plan = input.required<Plan>();
  readonly wanted = input.required<string[]>();

  /** Skill yang ditolak saat naik level tidak sepenting yang masuk — diredupkan. */
  protected isRejected(e: LevelUpEvent) {
    return e.action.startsWith('TOLAK');
  }
}
