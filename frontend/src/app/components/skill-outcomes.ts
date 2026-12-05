import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SkillOutcome } from '../models/fusion';
import { SkillTipDirective } from './skill-tip';

@Component({
  selector: 'app-skill-outcomes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SkillTipDirective],
  template: `
    <section>
      <header class="head">
        <h2>Per skill</h2>
        <p class="sub">
          Setiap keputusan di sini datang dari rule engine, bukan tebakan.
          Yang mustahil disebut alasannya, tidak pernah dikira-kira.
        </p>
      </header>

      <div class="grid">
        @for (o of outcomes(); track o.skill) {
          <article class="card" [class.card--bad]="o.status === 'MUSTAHIL'">
            <div class="main">
              <h3><span [appSkillTip]="o.skill">{{ o.skill }}</span></h3>

              @switch (o.status) {
                @case ('GRATIS') {
                  <p class="why">
                    {{ o.detail === 'innate' ? 'Sudah dimiliki sejak awal' : 'Dipelajari sendiri di ' + o.detail }}
                  </p>
                }
                @case ('WARISI') {
                  <p class="why">
                    Diwariskan dari <strong>{{ o.donor }}</strong> (Lv{{ o.donor_level }})
                  </p>
                  <p class="fine">
                    @if (o.n_candidates && o.n_candidates > 1) {
                      {{ o.n_candidates }} donor valid — level terendah dipilih
                    }
                    @if (o.rf_score != null) {
                      · skor RF {{ o.rf_score.toFixed(2) }}
                    }
                  </p>
                }
                @case ('MUSTAHIL') {
                  <p class="why why--bad">{{ o.reason }}</p>
                  @if (o.was_donor) {
                    <p class="fine">
                      Donornya sebenarnya ada ({{ o.was_donor }}), tapi slot warisannya habis.
                    </p>
                  }
                }
              }
            </div>

            <span class="tag" [class.tag--ok]="o.status === 'GRATIS'"
                              [class.tag--info]="o.status === 'WARISI'"
                              [class.tag--bad]="o.status === 'MUSTAHIL'">
              {{ label(o.status) }}
            </span>
          </article>
        }
      </div>
    </section>
  `,
  styles: [`
    .head { margin-bottom: 1rem; }
    h2 { font-size: 1.15rem; }
    .sub { margin-top: 0.25rem; font-size: 0.82rem; color: var(--text-faint); max-width: 62ch; }

    .grid { display: grid; gap: 0.6rem; }

    .card {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem;
      padding: 0.85rem 1rem;
      background: var(--surface-sunken);
      border: 1px solid var(--border);
      border-left: 3px solid var(--border-strong);
      border-radius: var(--r-md);
      animation: rise 0.35s cubic-bezier(0.16, 1, 0.3, 1) backwards;
    }
    .card--bad { border-left-color: var(--bad); }

    h3 { font-size: 0.98rem; font-weight: 600; }
    .why { font-size: 0.84rem; color: var(--text-muted); margin-top: 0.15rem; }
    .why--bad { color: var(--bad); }
    .fine { font-size: 0.76rem; color: var(--text-faint); margin-top: 0.15rem; }
    strong { color: var(--text); font-weight: 600; }
  `],
})
export class SkillOutcomes {
  readonly outcomes = input.required<SkillOutcome[]>();

  protected label(s: SkillOutcome['status']) {
    return s === 'GRATIS' ? 'gratis' : s === 'WARISI' ? 'warisan' : 'mustahil';
  }
}
