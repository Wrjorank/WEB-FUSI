import { Injectable, inject, signal } from '@angular/core';

import { Meta } from '../models/fusion';
import { ApiError, FusionApi } from './fusion-api';

/** Katalog dimuat sekali dan dipakai bersama oleh kedua halaman. */
@Injectable({ providedIn: 'root' })
export class MetaStore {
  private readonly api = inject(FusionApi);
  private started = false;

  readonly meta = signal<Meta | null>(null);
  readonly error = signal<string | null>(null);

  /** Build dari AI Builder yang mau disunting di Perencana. Diambil sekali. */
  readonly draft = signal<{ persona: string; mc: number; skills: string[]; unlocked: boolean } | null>(null);

  load() {
    if (this.started) return;
    this.started = true;
    this.api.meta().subscribe({
      next: m => this.meta.set(m),
      error: (e: ApiError) => { this.error.set(e.message); this.started = false; },
    });
  }
}
