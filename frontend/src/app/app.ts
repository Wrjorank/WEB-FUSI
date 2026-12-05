import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { SkillTipHost } from './components/skill-tip';
import { MetaStore } from './services/meta-store';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, SkillTipHost],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  // katalog dibutuhkan tooltip skill di kedua halaman
  constructor() { inject(MetaStore).load(); }
}
