import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit, WritableSignal } from '@angular/core';

import { Option, SearchSelect } from './components/search-select';
import { RouteView } from './components/route-view';
import { SkillOutcomes } from './components/skill-outcomes';
import { Verification } from './components/verification';
import { Meta, Persona, Plan } from './models/fusion';
import { ApiError, FusionApi } from './services/fusion-api';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SearchSelect, SkillOutcomes, RouteView, Verification],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  private readonly api = inject(FusionApi);

  protected readonly meta = signal<Meta | null>(null);
  protected readonly metaError = signal<string | null>(null);

  protected readonly persona = signal<string[]>([]);
  protected readonly skills = signal<string[]>([]);
  protected readonly mc = signal(50);
  protected readonly leafdepth = signal(20);
  protected readonly fast = signal(true);
  protected readonly expandAll = signal(false);

  protected readonly plan = signal<Plan | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly busy = signal(false);
  /** Naik tingkat saat pencarian lama, supaya diam tidak terbaca sebagai rusak. */
  protected readonly progress = signal('');

  private timers: ReturnType<typeof setTimeout>[] = [];

  ngOnInit() {
    this.api.meta().subscribe({
      next: m => { this.meta.set(m); this.restoreFromUrl(); },
      error: (e: ApiError) => this.metaError.set(e.message),
    });
  }

  /**
   * Isi form dari query string supaya sebuah rencana bisa ditautkan.
   * Dijalankan setelah meta tiba: tanpa katalog, nama tidak bisa divalidasi
   * dan kita berisiko mengirim persona yang tidak ada ke server.
   */
  private restoreFromUrl() {
    const q = new URLSearchParams(location.search);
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
    history.replaceState(null, '', `${location.pathname}?${q}`);
  }

  // ------------------------------------------------------------- turunan --

  protected readonly personaOptions = computed<Option[]>(() =>
    (this.meta()?.personas ?? []).map(p => ({
      value: p.name,
      label: p.name,
      meta: `${p.arcana} Lv${p.level}${p.note ? ' · ' + p.note : ''}`,
      disabled: !p.selectable,
    })),
  );

  protected readonly skillOptions = computed<Option[]>(() =>
    (this.meta()?.skills ?? []).map(s => ({
      value: s.name,
      label: s.name,
      meta: s.inheritable ? (s.element ?? '') : 'tidak bisa diwariskan',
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
    // Level MC di bawah level persona membuat setiap rencana gagal sebelum
    // dimulai. Naikkan diam-diam alih-alih membiarkan pengguna menabraknya.
    if (p && this.mc() < p.level) this.mc.set(p.level);
  }

  protected addFreebie(name: string) {
    if (this.skills().length >= this.maxSkills()) return;
    this.skills.update(s => [...s, name]);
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

    const p = this.chosen();

    this.api.plan({
      persona: this.persona()[0],
      mc: this.mc(),
      skills: this.skills(),
      fast: this.fast(),
      leafdepth: this.leafdepth(),
      expandAll: this.expandAll(),
      // Hadiah Social Link baru boleh jadi hasil fusi setelah link-nya maks.
      // Kalau targetnya persona seperti itu, pemain jelas sudah memilikinya.
      unlocked: p?.reward ?? false,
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
