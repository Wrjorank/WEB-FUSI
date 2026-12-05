import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { PlanResult } from '../components/plan-result';
import { SkillTipDirective } from '../components/skill-tip';
import { PersonaStats } from '../components/persona-stats';
import { AiBuild, PersonaOption, Plan } from '../models/fusion';
import { ApiError, FusionApi } from '../services/fusion-api';
import { MetaStore } from '../services/meta-store';

@Component({
  selector: 'app-ai-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlanResult, SkillTipDirective, PersonaStats],
  templateUrl: './ai-page.html',
})
export class AiPage implements OnInit, OnDestroy {
  private readonly api = inject(FusionApi);
  private readonly store = inject(MetaStore);
  private readonly router = inject(Router);

  protected readonly prompt = signal('');
  protected readonly mc = signal(60);
  /** Kalau mati, AI membaca level MC dari teks (atau menganggap late game). */
  protected readonly useMc = signal(true);
  protected readonly unlocked = signal(false);

  protected readonly ai = signal<AiBuild | null>(null);
  protected readonly plan = signal<Plan | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly busy = signal(false);
  protected readonly stage = signal(0);

  protected readonly stages = [
    'AI membaca permintaanmu & memilih build',
    'Rule engine mengecek tiap skill, AI merevisi kalau ada yang mustahil',
    'Solver eksak menyusun rute fusi',
  ];

  protected readonly examples = [
    { icon: '⚡', text: 'Build listrik terkuat dengan Elec Boost & Amp, tahan wind' },
    { icon: '✚', text: 'Healer tanky: Mediarahan, Salvation, tahan serangan dark' },
    { icon: '⚔', text: 'Physical crit untuk lawan boss, ada Charge dan Rebellion' },
    { icon: '☀', text: 'Persona Almighty serba bisa untuk endgame' },
    { icon: '❄', text: 'Build es awal game yang gampang dibuat, MC 25' },
    { icon: '☠', text: 'Spesialis ailment & instakill dark' },
  ];

  protected readonly canAsk = computed(() => !this.busy() && this.prompt().trim().length >= 3);

  private timers: ReturnType<typeof setTimeout>[] = [];

  ngOnInit() { this.store.load(); }
  ngOnDestroy() { this.clearTimers(); }

  protected useExample(text: string) { this.prompt.set(text); }

  protected setMc(e: Event) {
    const n = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(n)) this.mc.set(Math.min(99, Math.max(1, Math.round(n))));
  }

  protected onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) this.ask(e);
  }

  protected ask(e?: Event) {
    e?.preventDefault();
    if (!this.canAsk()) return;

    this.busy.set(true);
    this.error.set(null);
    this.plan.set(null);
    this.ai.set(null);
    this.stage.set(0);
    this.clearTimers();
    this.timers.push(
      setTimeout(() => this.stage.set(1), 9000),
      setTimeout(() => this.stage.set(2), 30000),
    );

    this.api.ask({
      prompt: this.prompt().trim(),
      mc: this.useMc() ? this.mc() : null,
      unlocked: this.unlocked(),
      fast: true,
      leafdepth: 20,
      expandAll: false,
    }).subscribe({
      next: ({ ai, plan }) => { this.ai.set(ai); this.plan.set(plan); this.done(); },
      error: (err: ApiError) => { this.ai.set(err.ai); this.error.set(err); this.done(); },
    });
  }

  /** 3 stat teratas, ditambah persona terpilih / pilihan AI kalau di luar itu. */
  protected readonly shownOptions = computed(() => {
    const b = this.ai();
    const all = b?.options ?? [];
    const top = all.slice(0, 3);
    for (const o of all.slice(3)) {
      if (o.persona === b!.persona || o.ai_pick) top.push(o);
    }
    return top;
  });

  protected readonly styleLabel: Record<string, string> = {
    physical: 'Physical · pakai St', magic: 'Magic · pakai Ma', healer: 'Healer · Ma + En',
    support: 'Support · Ma + Ag', hybrid: 'Hybrid',
  };

  /** Ganti ke persona alternatif: skill sama, solver menyusun ulang rutenya. */
  protected pick(o: PersonaOption) {
    const b = this.ai();
    if (!b || this.busy() || o.persona === b.persona) return;
    this.busy.set(true);
    this.error.set(null);
    this.plan.set(null);
    this.stage.set(2);
    this.ai.set({ ...b, persona: o.persona, reward: o.reward });
    this.api.plan({
      persona: o.persona,
      mc: b.mc ?? (this.useMc() ? this.mc() : 99),
      skills: b.skills,
      fast: true,
      leafdepth: 20,
      expandAll: false,
      unlocked: this.unlocked() || o.reward,
    }).subscribe({
      next: plan => { this.plan.set(plan); this.done(); },
      error: (err: ApiError) => { this.error.set(err); this.done(); },
    });
  }

  /** Lanjutkan build AI di Perencana untuk disunting manual. */
  protected editInPlanner() {
    const b = this.ai();
    if (!b) return;
    this.store.draft.set({ persona: b.persona, mc: b.mc, skills: b.skills, unlocked: this.unlocked() || b.reward });
    this.router.navigate(['/']);
  }

  private done() {
    this.clearTimers();
    this.busy.set(false);
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
