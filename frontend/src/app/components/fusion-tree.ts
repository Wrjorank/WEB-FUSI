import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, signal } from '@angular/core';

import { TreeNode } from '../models/fusion';
import { SkillTipDirective } from './skill-tip';

/**
 * Grafik bracket pohon fusi: bahan di kiri, hasil mengalir ke kanan sampai
 * persona target. Rantai "cara mendapatkan bahan" (filler) dilipat dulu supaya
 * yang pertama terlihat adalah inti rencananya.
 */
@Component({
  selector: 'app-fusion-tree',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, SkillTipDirective],
  template: `
    <section>
      <div class="toolbar">
        <div class="legend">
          <span class="lg lg--target">target</span>
          <span class="lg lg--fuse">hasil fusi</span>
          <span class="lg lg--root">akar · Shuffle/Tartarus</span>
          <span class="lg lg--skip">tinggal ambil</span>
          <span class="lg lg--skill">↑ skill diwariskan</span>
        </div>
        <div class="tools">
          <button type="button" class="btn-ghost" (click)="collapseFiller()">Inti saja</button>
          <button type="button" class="btn-ghost" (click)="expandAll()">Buka semua</button>
          <button type="button" class="btn-ghost" (click)="zoomBy(-0.1)" aria-label="Perkecil">−</button>
          <span class="zoom">{{ (zoom() * 100).toFixed(0) }}%</span>
          <button type="button" class="btn-ghost" (click)="zoomBy(0.1)" aria-label="Perbesar">+</button>
        </div>
      </div>
      <p class="hint">Klik kartu bertanda <strong>+</strong> untuk membuka rantai bahannya sampai akar. Geser ke samping kalau pohonnya lebar.</p>

      <div class="viewport">
        <div class="canvas" [style.zoom]="zoom()">
          <ng-container *ngTemplateOutlet="nodeTpl; context: { $implicit: tree(), top: true }" />
        </div>
      </div>
    </section>

    <ng-template #nodeTpl let-n let-top="top">
      <div class="node">
        @if (n.children.length && !collapsed().has(n.id)) {
          <div class="kids" [class.kids--one]="n.children.length === 1">
            @for (c of n.children; track c.id) {
              <div class="kid">
                <ng-container *ngTemplateOutlet="nodeTpl; context: { $implicit: c, top: false }" />
              </div>
            }
          </div>
        }

        <div class="card"
             [class.card--target]="top"
             [class.card--fuse]="n.kind === 'fuse' && !top"
             [class.card--root]="n.kind === 'root'"
             [class.card--skip]="n.kind === 'skipped' || n.kind === 'leaf' || n.kind === 'cycle'"
             [class.card--ref]="n.ref"
             [class.card--open]="n.children.length && !collapsed().has(n.id)"
             [class.card--clickable]="n.children.length"
             [attr.role]="n.children.length ? 'button' : null"
             [attr.tabindex]="n.children.length ? 0 : null"
             (click)="toggle(n)" (keydown.enter)="toggle(n)">
          <div class="c-head">
            <span class="c-name">{{ n.ref ? '↺ ' : '' }}{{ n.name }}</span>
            @if (n.children.length && collapsed().has(n.id)) {
              <span class="c-more" title="Buka rantai bahan">+{{ count(n) }}</span>
            }
          </div>
          <div class="c-meta">
            {{ n.arcana }} · Lv{{ n.base_level }}
            @if (n.level > n.base_level) { <span class="c-grind">→ Lv{{ n.level }}</span> }
          </div>

          @if (n.special) { <span class="badge badge--special">special ×{{ n.children.length }}</span> }
          @if (n.kind === 'root') { <span class="badge badge--root">akar</span> }
          @if (n.kind === 'cycle') { <span class="badge badge--warn">ambil terpisah</span> }
          @if (n.ref) { <span class="badge">sama seperti di atas</span> }

          @if (n.own.length) {
            <div class="c-skills">
              @for (s of n.own; track s) { <span class="sk sk--own" [appSkillTip]="s" (click)="$event.stopPropagation()">★ {{ s }}</span> }
            </div>
          }
          @if (n.passes.length) {
            <div class="c-skills">
              @for (s of n.passes; track s) { <span class="sk" [appSkillTip]="s" (click)="$event.stopPropagation()">↑ {{ s }}</span> }
            </div>
          }
        </div>
      </div>
    </ng-template>
  `,
  styles: [`
    :host { display: block; }
    .toolbar { display: flex; flex-wrap: wrap; gap: 0.6rem; justify-content: space-between; align-items: center; }
    .legend { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .lg {
      font-size: 0.7rem; padding: 0.15rem 0.5rem; border-radius: 999px;
      border: 1px solid var(--border); color: var(--text-muted);
    }
    .lg--target { border-color: var(--accent); color: var(--accent); }
    .lg--fuse { border-color: rgba(167, 139, 250, 0.6); color: #c4b5fd; }
    .lg--root { border-color: rgba(52, 211, 153, 0.5); color: var(--ok); }
    .lg--skip { border-style: dashed; }
    .lg--skill { border-color: rgba(251, 191, 36, 0.45); color: var(--warn); }
    .tools { display: flex; gap: 0.3rem; align-items: center; }
    .zoom { font-size: 0.74rem; color: var(--text-faint); min-width: 2.8rem; text-align: center; }

    .viewport {
      margin-top: 0.75rem;
      overflow: auto;
      max-height: 70vh;
      padding: 1.25rem;
      border: 1px solid var(--border);
      border-radius: var(--r-md);
      background:
        radial-gradient(circle at 1px 1px, rgba(148, 172, 220, 0.09) 1px, transparent 0) 0 0 / 18px 18px,
        rgba(0, 0, 0, 0.28);
    }
    .canvas { width: max-content; }

    /* ---------- bracket: kids di kiri, kartu di kanan, garis penghubung ---------- */
    .node { display: flex; align-items: center; }
    .kids { display: flex; flex-direction: column; justify-content: center; margin-right: 16px; }
    /* rata kanan: kartu pendek tetap menempel ke tiang, garis tidak putus */
    .kid { position: relative; display: flex; justify-content: flex-end; padding: 5px 16px 5px 0; }
    .kid::after {            /* garis mendatar dari anak ke tiang */
      content: ''; position: absolute; right: 0; top: 50%; width: 16px;
      border-top: 1.5px solid rgba(148, 172, 220, 0.45);
    }
    .kid::before {           /* tiang tegak yang menyatukan saudara */
      content: ''; position: absolute; right: 0; top: 0; bottom: 0;
      border-right: 1.5px solid rgba(148, 172, 220, 0.45);
    }
    .kid:first-child::before { top: 50%; }
    .kid:last-child::before { bottom: 50%; }
    .kids--one .kid::before { display: none; }
    .card--open::before {    /* garis dari tiang ke kartu induk */
      content: ''; position: absolute; left: -17px; top: 50%; width: 16px;
      border-top: 1.5px solid rgba(148, 172, 220, 0.45);
    }

    /* ------------------------------------------------------------- kartu -- */
    .card {
      position: relative;
      min-width: 150px; max-width: 220px;
      padding: 0.5rem 0.65rem;
      background: var(--surface-solid);
      border: 1px solid var(--border-strong);
      border-radius: 10px;
      font-size: 0.78rem;
      animation: rise 0.3s cubic-bezier(0.16, 1, 0.3, 1) backwards;
      transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
    }
    .card--clickable { cursor: pointer; }
    .card--clickable:hover, .card--clickable:focus-visible {
      outline: none; transform: translateY(-1px);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    .card--target {
      min-width: 190px; padding: 0.75rem 0.9rem; font-size: 0.86rem;
      border: 1.5px solid var(--accent);
      background: linear-gradient(150deg, rgba(77, 144, 254, 0.22), var(--surface-solid) 70%);
      box-shadow: 0 0 28px rgba(77, 144, 254, 0.25);
    }
    .card--target .c-name { font-size: 1.05rem; }
    .card--fuse { border-color: rgba(167, 139, 250, 0.55); border-left: 3px solid #a78bfa; }
    .card--root { border-color: rgba(52, 211, 153, 0.45); border-left: 3px solid var(--ok); }
    .card--skip { border-style: dashed; background: rgba(18, 26, 43, 0.6); }
    .card--ref { opacity: 0.6; border-style: dashed; }

    .c-head { display: flex; justify-content: space-between; gap: 0.4rem; align-items: baseline; }
    .c-name { font-weight: 650; color: var(--text); }
    .c-more {
      font-size: 0.68rem; font-weight: 700; padding: 0 0.4rem; border-radius: 999px;
      color: var(--accent); background: var(--accent-soft);
    }
    .c-meta { color: var(--text-faint); font-size: 0.72rem; }
    .c-grind { color: #7fb0ff; }

    .badge {
      display: inline-block; margin: 0.3rem 0.25rem 0 0;
      font-size: 0.62rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
      padding: 0.05rem 0.4rem; border-radius: 4px;
      color: var(--text-muted); background: var(--surface-sunken);
    }
    .badge--special { color: #f0abfc; background: rgba(240, 171, 252, 0.12); }
    .badge--root { color: var(--ok); background: var(--ok-soft); }
    .badge--warn { color: var(--warn); background: var(--warn-soft); }

    .c-skills { display: flex; flex-wrap: wrap; gap: 0.2rem; margin-top: 0.35rem; }
    .sk {
      font-size: 0.68rem; padding: 0.05rem 0.4rem; border-radius: 4px;
      color: var(--warn); background: var(--warn-soft);
    }
    .sk--own { color: #7fb0ff; background: var(--accent-soft); }
  `],
})
export class FusionTree {
  readonly tree = input.required<TreeNode>();

  protected readonly zoom = signal(1);

  /** Default: lipat semua rantai filler — tampilkan inti rencana dulu. */
  protected readonly collapsed = linkedSignal(() => this.fillerIds(this.tree()));

  private readonly sizes = computed(() => {
    const m = new Map<number, number>();
    const walk = (n: TreeNode): number => {
      const s = n.children.reduce((a, c) => a + walk(c), 0) + n.children.length;
      m.set(n.id, s);
      return s;
    };
    walk(this.tree());
    return m;
  });

  protected count(n: TreeNode) { return this.sizes().get(n.id) ?? 0; }

  protected toggle(n: TreeNode) {
    if (!n.children.length) return;
    this.collapsed.update(s => {
      const next = new Set(s);
      next.has(n.id) ? next.delete(n.id) : next.add(n.id);
      return next;
    });
  }

  protected expandAll() { this.collapsed.set(new Set()); }
  protected collapseFiller() { this.collapsed.set(this.fillerIds(this.tree())); }

  protected zoomBy(d: number) {
    this.zoom.update(z => Math.min(1.5, Math.max(0.5, Math.round((z + d) * 10) / 10)));
  }

  private fillerIds(root: TreeNode): Set<number> {
    const out = new Set<number>();
    const walk = (n: TreeNode) => {
      if (n.filler && n.children.length) { out.add(n.id); return; }
      n.children.forEach(walk);
    };
    walk(root);
    return out;
  }
}
