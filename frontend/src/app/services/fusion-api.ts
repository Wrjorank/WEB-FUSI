import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { Meta, Plan, PlanRequest } from '../models/fusion';

/** Kesalahan yang sudah diterjemahkan ke bahasa yang berguna bagi pengguna. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly suggestions: string[] = [],
    readonly status = 0,
  ) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class FusionApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1';

  meta(): Observable<Meta> {
    return this.http.get<Meta>(`${this.base}/meta`).pipe(catchError(translate));
  }

  plan(request: PlanRequest): Observable<Plan> {
    return this.http.post<Plan>(`${this.base}/plan`, request).pipe(catchError(translate));
  }
}

function translate(error: HttpErrorResponse) {
  // 422 dipakai untuk penolakan yang sah dari solver — persona yang bukan hasil
  // fusi, nama salah ketik. Pesannya sudah spesifik, jadi teruskan apa adanya
  // beserta saran ejaannya.
  if (error.status === 422) {
    const body = error.error ?? {};
    const validation = body.errors ? Object.values(body.errors).flat() as string[] : [];
    return throwError(() => new ApiError(
      body.message ?? validation[0] ?? 'Permintaan ditolak.',
      body.suggestions ?? [],
      422,
    ));
  }

  if (error.status === 504) {
    return throwError(() => new ApiError(
      error.error?.message ?? 'Pencarian melewati batas waktu. Turunkan Leaf depth.',
      [], 504,
    ));
  }

  if (error.status === 0) {
    return throwError(() => new ApiError(
      'Tidak bisa menghubungi server. Pastikan Laragon menyala.', [], 0,
    ));
  }

  return throwError(() => new ApiError(
    error.error?.message ?? `Server membalas ${error.status}.`, [], error.status,
  ));
}
