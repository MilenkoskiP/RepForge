
import { Injectable, computed, signal } from '@angular/core';

import type {
  Theme,
  UserPreferences
} from '../models/preferences';

@Injectable({
  providedIn: 'root'
})
export class PreferencesService {
  private readonly storageKey = 'repforge.preferences.v1';

  private readonly defaultPreferences: UserPreferences = {
    theme: 'dark',
    activeRoutineId: null
  };

  private readonly storageErrorState = signal<string | null>(null);

  readonly storageError = this.storageErrorState.asReadonly();

  private readonly preferencesState = signal<UserPreferences>(
    this.loadPreferences()
  );

  readonly preferences = this.preferencesState.asReadonly();

  readonly theme = computed(
    () => this.preferences().theme
  );

  setTheme(theme: Theme): boolean {
    const updatedPreferences: UserPreferences = {
      ...this.preferences(),
      theme
    };

    return this.savePreferences(updatedPreferences);
  }

  private loadPreferences(): UserPreferences {
    try {
      const stored = localStorage.getItem(this.storageKey);

      if (stored === null) {
        return { ...this.defaultPreferences };
      }

      const parsed: unknown = JSON.parse(stored);

      if (!this.isValidPreferences(parsed)) {
        this.storageErrorState.set(
          'Saved preferences are invalid. Default preferences are being used.'
        );

        return { ...this.defaultPreferences };
      }

      return parsed;
    } catch {
      this.storageErrorState.set(
        'Unable to load saved preferences.'
      );

      return { ...this.defaultPreferences };
    }
  }

  private savePreferences(
    preferences: UserPreferences
  ): boolean {
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify(preferences)
      );

      this.preferencesState.set(preferences);
      this.storageErrorState.set(null);

      return true;
    } catch {
      this.storageErrorState.set(
        'Unable to save preferences.'
      );

      return false;
    }
  }

  private isValidPreferences(
    value: unknown
  ): value is UserPreferences {
    if (typeof value !== 'object' || value === null) {
      return false;
    }

    const preferences = value as Partial<UserPreferences>;

    return (
      (
        preferences.theme === 'dark' ||
        preferences.theme === 'light'
      ) &&
      (
        preferences.activeRoutineId === null ||
        typeof preferences.activeRoutineId === 'string'
      )
    );
  }
}
