import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Chapter, FuseStep, GetStep, ReuseStep, Step } from '../models/fusion';

@Component({
  selector: 'app-route-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section>
      <header class="head">
        <h2>Jalur fusi</h2>
        <p class="sub">
          Satu blok = satu fusi. Persona yang harus disiapkan lebih dulu ada di
          dalamnya. Urut dari atas ke bawah.
        </p>
      </header>

      @for (c of chapters(); track $index) {
        <article class="chapter">
          @if (c.fusion; as f) {
            <h3 class="title">
              @for (ing of f.ingredients; track ing; let last = $last) {
                <span class="ing">{{ ing }}</span>@if (!last) { <span class="x">×</span> }
              }
              <span class="arrow">→</span>
              <span class="result">{{ f.result }}</span>
            </h3>
          } @else {
            <h3 class="title"><span class="result">Ambil langsung</span></h3>
          }

          @if (c.prepare.length) {
            <div class="prep">
              <p class="prep-label">Siapkan dulu</p>
              @for (p of c.prepare; track p.no) {
                <div class="sub-item">
                  @if (p.action === 'reuse') {
                    Pakai lagi <strong>{{ p.persona }}</strong> (Lv{{ p.level }})
                    <span class="note">Panggil ulang dari Compendium, atau fusi ulang seperti di atas.</span>
                  } @else {
                    Dapatkan <strong>{{ p.persona }}</strong>
                    <span class="dim">({{ p.arcana }} Lv{{ p.base_level }})</span>
                    @if (getNote(p); as n) { <span class="note" [class.note--warn]="p.is_root || p.cycle">{{ n }}</span> }
                  }
                </div>
              }
            </div>
          }

          @if (c.fusion; as f) {
            <div class="detail">
              @if (inheritSources(f).length) {
                @for (src of inheritSources(f); track src) {
                  <p>Warisi dari <strong>{{ src }}</strong>: {{ f.inherit_from[src].join(', ') }}</p>
                }
              } @else {
                <p class="dim">Tanpa warisan — hanya untuk mendapatkan personanya.</p>
              }

              @for (p of padEntries(f); track p[0]) {
                <p class="warn">
                  ⚠ {{ p[0] }} harus penuh 8 slot: warisi {{ p[1] }} skill bebas tambahan saat memfusinya.
                </p>
              }

              @if (f.filler_need) {
                <p class="warn">
                  ⚠ Butuh fusi lebih dari 2 bahan: total skill bahan kurang {{ f.filler_need }}
                  ({{ f.total_skills }} → {{ f.need_total }}). Pastikan lewat preview Velvet Room.
                </p>
              } @else if (inheritSources(f).length) {
                <p class="dim">Total skill bahan {{ f.total_skills }} (butuh ≥ {{ f.need_total }})</p>
              }

              @if (f.grind_to) {
                <p class="grind">Naikkan {{ f.result }} ke Lv{{ f.grind_to }}</p>
              }
            </div>
          }
        </article>
      }
    </section>
  `,
  styles: [`
    .head { margin-bottom: 1rem; }
    h2 { font-size: 1.15rem; }
    .sub { margin-top: 0.25rem; font-size: 0.82rem; color: var(--text-faint); max-width: 62ch; }

    .chapter {
      padding: 1rem 1.1rem;
      margin-bottom: 0.85rem;
      background: var(--surface-sunken);
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      border-radius: var(--r-md);
      animation: rise 0.35s cubic-bezier(0.16, 1, 0.3, 1) backwards;
    }

    .title { font-size: 1rem; font-weight: 600; line-height: 1.5; }
    .ing { color: var(--text); }
    .x { color: var(--text-faint); margin: 0 0.3rem; }
    .arrow { color: var(--text-faint); margin: 0 0.4rem; }
    .result { color: var(--ok); }

    .prep {
      margin: 0.8rem 0 0.2rem;
      padding-left: 0.9rem;
      border-left: 1px dashed var(--border-strong);
    }

    .prep-label {
      font-size: 0.66rem; font-weight: 700; letter-spacing: 0.09em;
      text-transform: uppercase; color: var(--text-faint); margin-bottom: 0.45rem;
    }

    .sub-item {
      position: relative; padding-left: 0.95rem; margin-bottom: 0.5rem; font-size: 0.87rem;
    }
    .sub-item::before {
      content: ''; position: absolute; left: 0; top: 0.55em;
      width: 5px; height: 5px; border-radius: 50%;
      background: var(--text-faint); opacity: 0.6;
    }

    .detail { margin-top: 0.75rem; font-size: 0.85rem; color: var(--text-muted); }
    .detail p { margin-top: 0.2rem; }

    strong { color: var(--text); font-weight: 600; }
    .dim { color: var(--text-faint); }
    .warn { color: var(--warn); }
    .grind { color: #7fb0ff; }
    .note { display: block; font-size: 0.78rem; color: var(--text-faint); }
    .note--warn { color: var(--warn); }
  `],
})
export class RouteView {
  readonly steps = input.required<Step[]>();

  /**
   * Rakit daftar langkah yang datar menjadi bab.
   *
   * Hanya langkah `get`/`reuse` yang persona-nya benar-benar jadi bahan fusi ini
   * yang ditarik masuk. Menyapu seluruh antrean membuat bab pertama menelan
   * semua akar, sehingga "Get Omoikane" tampak seperti prasyarat Nekomata.
   */
  protected readonly chapters = computed<Chapter[]>(() => {
    const out: Chapter[] = [];
    let pending: (GetStep | ReuseStep)[] = [];

    for (const step of this.steps()) {
      if (step.action !== 'fuse') { pending.push(step); continue; }

      const need = new Set(step.ingredient_names ?? []);
      const mine: (GetStep | ReuseStep)[] = [];
      const rest: (GetStep | ReuseStep)[] = [];
      const taken = new Set<string>();

      for (const p of pending) {
        // Dedupe per persona: "Get Apsaras" lalu "Re-use Apsaras" di bab yang
        // sama hanya mengulang hal yang sama.
        if (need.has(p.persona) && !taken.has(p.persona)) {
          taken.add(p.persona);
          mine.push(p);
        } else if (!need.has(p.persona)) {
          rest.push(p);
        }
      }

      pending = rest;
      out.push({ fusion: step, prepare: mine });
    }

    // Rencana yang valid selalu berakhir dengan fusi, tapi sisa `get` tidak
    // boleh hilang diam-diam kalau ternyata tidak.
    if (pending.length) out.push({ fusion: null, prepare: pending });

    return out;
  });

  protected inheritSources(f: FuseStep) { return Object.keys(f.inherit_from ?? {}); }
  protected padEntries(f: FuseStep) { return Object.entries(f.pad ?? {}); }

  protected getNote(p: GetStep): string | null {
    const parts: string[] = [];
    if (p.is_root) parts.push('Akar — tidak punya resep fusi; ambil dari Shuffle Time / Tartarus');
    else if (p.cycle) parts.push('Resepnya butuh dirinya sendiri — ambil atau fusi terpisah');
    else if (p.skipped) parts.push('Batu loncatan — tidak dibedah (centang “urai semua bahan”)');
    else if (p.can_expand) parts.push('Masih bisa diurai — naikkan kedalaman penelusuran');
    if (p.grind_to) parts.push(`Naikkan ke Lv${p.grind_to}`);
    return parts.length ? parts.join(' · ') : null;
  }
}
