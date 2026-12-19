
import {
  Component,
  effect,
  inject,
  OnInit,
  signal
} from '@angular/core';

import { DOCUMENT } from '@angular/common';

import {
  RouterOutlet,
  RouterLink,
  RouterLinkActive
} from '@angular/router';

import { DataService } from './shared/services/data.service';
import { PreferencesService } from './shared/services/preferences.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  protected readonly title = signal('RepForge');

  protected readonly dataService = inject(DataService);

  private readonly preferencesService =
    inject(PreferencesService);

  private readonly document = inject(DOCUMENT);

  constructor() {
    effect(() => {
      const theme = this.preferencesService.theme();

      this.document.documentElement.setAttribute(
        'data-theme',
        theme
      );
    });
  }

  ngOnInit(): void {
    this.dataService.loadData();
  }

  protected skipToMainContent(event: Event): void {
  event.preventDefault();

  const mainContent =
    this.document.getElementById('main-content');

  if (mainContent) {
    mainContent.focus();
    mainContent.scrollIntoView({ block: 'start' });
  }
}
}
