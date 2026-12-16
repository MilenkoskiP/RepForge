
import { Component, inject } from '@angular/core';

import { PreferencesService } from '../../shared/services/preferences.service';

import type { Theme } from '../../shared/models/preferences';

@Component({
  selector: 'app-settings',
  imports: [],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class Settings {
  protected readonly preferencesService =
    inject(PreferencesService);

  protected readonly theme =
    this.preferencesService.theme;

  protected readonly storageError =
    this.preferencesService.storageError;

  protected setTheme(theme: Theme): void {
    this.preferencesService.setTheme(theme);
  }
}
