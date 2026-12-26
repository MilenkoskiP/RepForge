
import {
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { DOCUMENT } from '@angular/common';

import {
  RouterOutlet,
  RouterLink,
  RouterLinkActive,
  Router,
  NavigationStart,
  NavigationEnd,
  NavigationCancel,
  NavigationSkipped,
  NavigationError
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
  private readonly router = inject(Router);

  protected readonly navigationLoading = signal(false);
  protected readonly navigationFailed = signal(false);
  protected readonly hasCurrentPage = computed(
    () => this.router.lastSuccessfulNavigation() !== null
  );

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationStart) {
        this.navigationLoading.set(true);
        this.navigationFailed.set(false);
      } else if (event instanceof NavigationError) {
        this.navigationLoading.set(false);
        this.navigationFailed.set(true);
      } else if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationSkipped
      ) {
        this.navigationLoading.set(false);
        this.navigationFailed.set(false);
      }
    });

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

    const mainContent = this.document.getElementById('main-content');
    if (mainContent) {
      mainContent.focus();
      mainContent.scrollIntoView({ block: 'start' });
    }
  }

  protected recoverNavigation(): void {
    this.navigationFailed.set(false);
    if (this.hasCurrentPage()) {
      this.document.getElementById('main-content')?.focus();
    } else {
      void this.router.navigateByUrl('/');
    }
  }
}
