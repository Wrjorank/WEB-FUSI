import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, WritableSignal, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Option, SearchSelect } from '../components/search-select';
import { PlanResult } from '../components/plan-result';
import { SkillTipDirective } from '../components/skill-tip';
import { PersonaStats } from '../components/persona-stats';
import { Persona, Plan } from '../models/fusion';
import { ApiError, FusionApi } from '../services/fusion-api';
import { initialQuery } from '../services/initial-query';
import { MetaStore } from '../services/meta-store';

const ELEMENT: Record<string, string> = {
  sla: 'Slash', str: 'Strike', pie: 'Pierce', fir: 'Fire', ice: 'Ice', ele: 'Elec',
  win: 'Wind', alm: 'Almighty', lig: 'Light', dar: 'Dark', ail: 'Ailment',
  rec: 'Healing', sup: 'Support', pas: 'Passive', spe: 'Special',
};

@Component({
  selector: 'app-planner-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SearchSelect, PlanResult, RouterLink, SkillTipDirective, PersonaStats],
  templateUrl: './planner-page.html',
})
export class PlannerPage implements OnInit, OnDestroy {
  private readonly api = inject(FusionApi);
  private readonly store = inject(MetaStore);

  protected readonly meta = this.store.meta;
  protected readonly metaError = this.store.error;

  protected readonly persona = signal<string[]>([]);
  protected readonly skills = signal<string[]>([]);
  protected readonly mc = signal(50);
  protected readonly leafdepth = signal(20);
  protected readonly fast = signal(true);
  protected readonly expandAll = signal(false);
  /** Social Link sudah maks: persona hadiah boleh jadi target. */
  protected readonly unlocked = signal(false);

  protected readonly plan = signal<Plan | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly busy = signal(false);
  protected readonly progress = signal('');

  private timers: ReturnType<typeof setTimeout>[] = [];
  private restored = false;

  constructor() {
    // isi form begitu katalog tersedia: dari draft AI dulu, kalau tidak dari URL
    effect(() => {
      if (!this.meta() || this.restored) return;
      this.restored = true;
      untracked(() => this.restore());
    });
  }

  ngOnInit() { this.store.load(); }
  ngOnDestroy() { this.clearTimers(); }

  private restore() {
    const d = this.store.draft();
    if (d) {
      this.store.draft.set(null);
      this.unlocked.set(d.unlocked);
      this.pickPersona([d.persona]);
      this.mc.set(d.mc);
      this.skills.set(d.skills);
      this.run();
      return;
    }
    this.restoreFromUrl();
  }

  /** Isi form dari query string supaya sebuah rencana bisa ditautkan. */
  private restoreFromUrl() {
    const q = initialQuery;
    const m = this.meta();
    if (!m) return;

    const persona = q.get('persona');
    if (persona && m.personas.some(p => p.name === persona && p.selectable)) {
      this.pickPersona([persona]);
    }

    const mc = Number(q.get('mc'));
    if (Number.isFinite(mc) && mc >= 1 && mc <= 99) this.mc.set(mc);

    const known = new Set(m.skills.map(s => s.name));
    const skills = (q.get('skills') ?? '').split(',')
      .map(s => s.trim()).filter(s => known.has(s))
      .slice(0, m.maxSkills);
    if (skills.length) this.skills.set(skills);

    if (q.get('leafdepth')) this.setNumberRaw(this.leafdepth, q.get('leafdepth')!, 1, 30);
    if (q.get('go') !== null && this.canSubmit()) this.run();
  }

  private syncUrl() {
    const q = new URLSearchParams({
      persona: this.persona()[0] ?? '',
      mc: String(this.mc()),
      skills: this.skills().join(','),
    });
    history.replaceState(history.state, '', `${location.pathname}?${q}${location.hash}`);
  }

  // ------------------------------------------------------------- turunan --

  protected readonly personaOptions = computed<Option[]>(() =>
    (this.meta()?.personas ?? []).map(p => ({
      value: p.name,
      label: p.name,
      meta: `${p.arcana} Lv${p.level}${
        p.reward ? ' · hadiah Social Link' : !p.selectable ? ' · tidak bisa difusi' : ''}`,
      disabled: !p.selectable,
    })),
  );

  protected readonly skillOptions = computed<Option[]>(() =>
    (this.meta()?.skills ?? []).map(s => ({
      value: s.name,
      label: s.name,
      meta: (ELEMENT[s.element ?? ''] ?? s.element ?? '')
        + (s.inheritable ? '' : ' · tidak bisa diwariskan'),
    })),
  );

  protected readonly chosen = computed<Persona | null>(() => {
    const name = this.persona()[0];
    return this.meta()?.personas.find(p => p.name === name) ?? null;
  });

  protected readonly maxSkills = computed(() => this.meta()?.maxSkills ?? 8);

  protected readonly canSubmit = computed(() =>
    !this.busy() && this.persona().length === 1 && this.skills().length > 0,
  );

  /** Skill bawaan target yang belum dipilih — saran cepat, bukan otomatis. */
  protected readonly freebies = computed(() => {
    const p = this.chosen();
    if (!p) return [];
    const cap = this.mc();
    const have = new Set(this.skills());
    return [
      ...p.innate,
      ...p.learned.filter(l => l.level <= cap).map(l => l.name),
    ].filter(s => !have.has(s));
  });

  // --------------------------------------------------------------- aksi --

  protected pickPersona(v: string[]) {
    this.persona.set(v);
    const p = this.chosen();
    // MC di bawah level persona membuat setiap rencana gagal sebelum dimulai
    if (p && this.mc() < p.level) this.mc.set(p.level);
    if (p?.reward) this.unlocked.set(true);
  }

  protected addFreebie(name: string) {
    if (this.skills().length >= this.maxSkills()) return;
    this.skills.update(s => [...s, name]);
  }

  protected removeSkill(name: string) {
    this.skills.update(s => s.filter(x => x !== name));
  }

  protected reset() {
    this.persona.set([]);
    this.skills.set([]);
    this.plan.set(null);
    this.error.set(null);
  }

  protected setNumber(sig: WritableSignal<number>, e: Event, lo: number, hi: number) {
    this.setNumberRaw(sig, (e.target as HTMLInputElement).value, lo, hi);
  }

  private setNumberRaw(sig: WritableSignal<number>, raw: string, lo: number, hi: number) {
    const n = Number(raw);
    if (Number.isFinite(n)) sig.set(Math.min(hi, Math.max(lo, Math.round(n))));
  }

  protected submit(e: Event) {
    e.preventDefault();
    this.run();
  }

  private run() {
    if (!this.canSubmit()) return;
    this.syncUrl();

    this.busy.set(true);
    this.error.set(null);
    this.plan.set(null);
    this.progress.set('Menelusuri pohon fusi…');
    this.clearTimers();
    this.timers.push(
      setTimeout(() => this.progress.set('Masih mencari — ruang pencariannya besar…'), 6000),
      setTimeout(() => this.progress.set('Turunkan kedalaman penelusuran kalau terlalu lama.'), 20000),
    );

    this.api.plan({
      persona: this.persona()[0],
      mc: this.mc(),
      skills: this.skills(),
      fast: this.fast(),
      leafdepth: this.leafdepth(),
      expandAll: this.expandAll(),
      unlocked: this.unlocked() || (this.chosen()?.reward ?? false),
    }).subscribe({
      next: plan => { this.plan.set(plan); this.done(); },
      error: (err: ApiError) => { this.error.set(err); this.done(); },
    });
  }

  private done() {
    this.clearTimers();
    this.busy.set(false);
    this.progress.set('');
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  protected applySuggestion(name: string) {
    if (this.meta()?.personas.some(p => p.name === name)) this.pickPersona([name]);
    else this.skills.update(s => [...s, name]);
    this.error.set(null);
  }
}
