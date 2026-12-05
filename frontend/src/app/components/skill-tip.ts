import {
  ChangeDetectionStrategy, Component, Directive, ElementRef, HostListener, Injectable,
  OnDestroy, computed, inject, input, signal,
} from '@angular/core';

import { Skill } from '../models/fusion';
import { MetaStore } from '../services/meta-store';

export const ELEMENT_NAME: Record<string, string> = {
  sla: 'Slash', str: 'Strike', pie: 'Pierce', fir: 'Fire', ice: 'Ice', ele: 'Elec',
  win: 'Wind', alm: 'Almighty', lig: 'Light', dar: 'Dark', ail: 'Ailment',
  rec: 'Healing', sup: 'Support', pas: 'Passive', spe: 'Special',
};

/** Satu tooltip untuk seluruh aplikasi; directive hanya memberi tahu skill & posisinya. */
@Injectable({ providedIn: 'root' })
export class SkillTipState {
  readonly skill = signal<string | null>(null);
  readonly rect = signal<DOMRect | null>(null);
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  show(name: string, rect: DOMRect) {
    this.cancelHide();
    this.skill.set(name);
    this.rect.set(rect);
  }

  /** jeda pendek supaya tidak berkedip saat mouse berpindah antar chip */
  hide() {
    this.cancelHide();
    this.hideTimer = setTimeout(() => this.skill.set(null), 80);
  }

  private cancelHide() {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = null;
  }
}

/** Pakai: <span [appSkillTip]="'Maragi'">Maragi</span> */
@Directive({
  selector: '[appSkillTip]',
  host: { class: 'has-tip', tabindex: '0' },
})
export class SkillTipDirective implements OnDestroy {
  readonly appSkillTip = input.required<string>();
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly state = inject(SkillTipState);

  @HostListener('mouseenter')
  @HostListener('focus')
  protected open() {
    this.state.show(this.appSkillTip(), this.el.nativeElement.getBoundingClientRect());
  }

  @HostListener('mouseleave')
  @HostListener('blur')
  protected close() { this.state.hide(); }

  ngOnDestroy() {
    if (this.state.skill() === this.appSkillTip()) this.state.hide();
  }
}

@Component({
  selector: 'app-skill-tip-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (info(); as s) {
      <div class="tip" role="tooltip" [style.left.px]="pos().x" [style.top.px]="pos().y"
           [class.tip--below]="pos().below">
        <div class="t-head">
          <span class="t-name">{{ s.name }}</span>
          @if (s.element) { <span class="t-el t-el--{{ s.element }}">{{ elementName(s.element) }}</span> }
        </div>
        @if (s.desc) { <p class="t-desc">{{ s.desc }}</p> }
        <div class="t-stats">
          @if (s.cost) { <span>⚡ {{ s.cost }}</span> }
          @if (s.target) { <span>◎ {{ s.target }}</span> }
          @if (s.power) { <span>✦ Power {{ s.power }}</span> }
          @if (s.hits && s.hits !== '1') { <span>× {{ s.hits }} hit</span> }
          @if (s.rank) { <span>Rank {{ s.rank }}</span> }
        </div>
        @if (!s.inheritable) { <p class="t-warn">Tidak bisa diwariskan lewat fusi</p> }
      </div>
    }
  `,
  styles: [`
    .tip {
      position: fixed; z-index: 1000; width: 280px;
      transform: translate(-50%, calc(-100% - 10px));
      padding: 0.7rem 0.8rem;
      background: rgba(13, 19, 33, 0.97);
      border: 1px solid rgba(148, 172, 220, 0.35);
      border-radius: 10px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6);
      pointer-events: none;
      animation: tipIn 0.12s ease-out;
    }
    .tip--below { transform: translate(-50%, 10px); }
    @keyframes tipIn { from { opacity: 0; } }
    .t-head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .t-name { font-weight: 700; font-size: 0.92rem; color: #fff; }
    .t-el {
      font-size: 0.66rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
      padding: 0.1rem 0.45rem; border-radius: 999px; color: var(--text-muted); background: var(--surface-sunken);
    }
    .t-el--fir { color: #fb923c; } .t-el--ice { color: #67e8f9; } .t-el--ele { color: #facc15; }
    .t-el--win { color: #4ade80; } .t-el--lig { color: #fde68a; } .t-el--dar { color: #c084fc; }
    .t-el--alm { color: #f0abfc; } .t-el--rec { color: #34d399; } .t-el--sup { color: #7fb0ff; }
    .t-el--sla, .t-el--str, .t-el--pie { color: #fca5a5; }
    .t-desc { margin-top: 0.35rem; font-size: 0.8rem; line-height: 1.45; color: var(--text); }
    .t-stats { display: flex; flex-wrap: wrap; gap: 0.3rem 0.7rem; margin-top: 0.45rem; font-size: 0.72rem; color: var(--text-faint); }
    .t-warn { margin-top: 0.4rem; font-size: 0.72rem; color: var(--warn); }
  `],
})
export class SkillTipHost {
  private readonly state = inject(SkillTipState);
  private readonly store = inject(MetaStore);

  private readonly byName = computed(() =>
    new Map<string, Skill>((this.store.meta()?.skills ?? []).map(s => [s.name, s])),
  );

  protected readonly info = computed(() => {
    const n = this.state.skill();
    return n ? this.byName().get(n) ?? null : null;
  });

  /** di atas elemen; pindah ke bawah kalau terlalu dekat tepi atas layar */
  protected readonly pos = computed(() => {
    const r = this.state.rect();
    if (!r) return { x: 0, y: 0, below: false };
    const half = 145;
    const x = Math.min(window.innerWidth - half - 8, Math.max(half + 8, r.left + r.width / 2));
    const below = r.top < 170;
    return { x, y: below ? r.bottom : r.top, below };
  });

  protected elementName(e: string) { return ELEMENT_NAME[e] ?? e; }

  // posisi tooltip memakai koordinat layar; saat digulir posisinya basi, jadi tutup
  @HostListener('window:scroll')
  @HostListener('window:resize')
  protected onMove() { this.state.skill.set(null); }
}
