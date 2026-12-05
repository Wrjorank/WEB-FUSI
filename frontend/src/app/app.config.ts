import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter, Routes, withHashLocation } from '@angular/router';

import { AiPage } from './pages/ai-page';
import { PersonasPage } from './pages/personas-page';
import { PlannerPage } from './pages/planner-page';
import { ShadowsPage } from './pages/shadows-page';

const routes: Routes = [
  { path: '', component: PlannerPage, title: 'Perencana Fusi · P3R Fusion' },
  { path: 'ai', component: AiPage, title: 'AI Builder · P3R Fusion' },
  { path: 'persona', component: PersonasPage, title: 'Daftar Persona · P3R Fusion' },
  { path: 'shadow', component: ShadowsPage, title: 'Daftar Shadow · P3R Fusion' },
  { path: '**', redirectTo: '' },
];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideHttpClient(withFetch()),
    // hash routing: /app/#/ai tetap jalan di artisan serve maupun apache tanpa rewrite
    provideRouter(routes, withHashLocation()),
  ],
};
