
import { Injectable, inject } from '@angular/core';

import { validateBackup } from './backup-validator';
import { SessionService } from './session.service';

export interface RepForgeBackup {
  readonly format: 'repforge-backup';
  readonly version: 1;
  readonly exportedAt: string;
  readonly data: {
    readonly workouts: unknown;
    readonly routine: unknown;
    readonly sessions: unknown;
    readonly progression: unknown;
    readonly preferences: unknown;
    readonly exerciseSelection: string | null;
  };
}

type BackupDataKey = keyof RepForgeBackup['data'];

@Injectable({
  providedIn: 'root'
})
export class BackupService {
  private readonly sessionService = inject(SessionService);

  private readonly storageKeys = {
    workouts: 'repforge.workouts.v1',
    routine: 'repforge.routine.v1',
    sessions: 'repforge.sessions.v1',
    progression: 'repforge.progression.v1',
    preferences: 'repforge.preferences.v1',
    exerciseSelection: 'repforge.progress-selection.v1'
  } as const;

  createBackup(): RepForgeBackup {
    const backup: RepForgeBackup = {
      format: 'repforge-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        workouts: this.readJson(this.storageKeys.workouts),
        routine: this.readJson(this.storageKeys.routine),
        sessions: this.readJson(this.storageKeys.sessions),
        progression: this.readJson(this.storageKeys.progression),
        preferences: this.readJson(this.storageKeys.preferences),
        exerciseSelection: localStorage.getItem(
          this.storageKeys.exerciseSelection
        )
      }
    };

    validateBackup(backup);
    return backup;
  }

  downloadBackup(): void {
    const backup = this.createBackup();

    const content = JSON.stringify(
      backup,
      null,
      2
    );

    const blob = new Blob(
      [content],
      { type: 'application/json' }
    );

    const url = URL.createObjectURL(blob);

    const timestamp = backup.exportedAt.replace(
      /[:.]/g,
      '-'
    );

    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = `repforge-backup-${timestamp}.json`;

    try {
      document.body.appendChild(anchor);
      anchor.click();
    } finally {
      anchor.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    }
  }

  async readBackup(file: File): Promise<RepForgeBackup> {
    let content: string;

    try {
      content = await file.text();
    } catch {
      throw new Error('Unable to read the selected file.');
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error(
        'The selected file does not contain valid JSON.'
      );
    }

    validateBackup(parsed);

    return parsed;
  }

  restoreBackup(backup: RepForgeBackup): void {
    validateBackup(backup);

    if (this.sessionService.activeSession() !== null) {
      throw new Error(
        'Finish or cancel your active workout before importing data.'
      );
    }

    const keys = Object.keys(
      this.storageKeys
    ) as BackupDataKey[];

    const changes = keys.map(key => {
      const storageKey = this.storageKeys[key];
      const value = backup.data[key];

      const nextValue = value === null
        ? null
        : key === 'exerciseSelection'
          ? backup.data.exerciseSelection
          : JSON.stringify(value);

      return {
        storageKey,
        previousValue: localStorage.getItem(storageKey),
        nextValue
      };
    });

    try {
      for (const change of changes) {
        localStorage.removeItem(change.storageKey);
      }

      for (const change of changes) {
        if (change.nextValue !== null) {
          localStorage.setItem(
            change.storageKey,
            change.nextValue
          );
        }
      }
    } catch {
      let rollbackFailed = false;

      for (const change of changes) {
        try {
          localStorage.removeItem(change.storageKey);
        } catch {
          rollbackFailed = true;
        }
      }

      for (const change of changes) {
        try {
          if (change.previousValue !== null) {
            localStorage.setItem(
              change.storageKey,
              change.previousValue
            );
          }
        } catch {
          rollbackFailed = true;
        }
      }

      if (rollbackFailed) {
        throw new Error(
          'Import failed and the original data could not be fully restored. Use your previous backup.'
        );
      }

      throw new Error(
        'Import failed. Your original training data has been restored.'
      );
    }
  }

  private readJson(key: string): unknown {
    const stored = localStorage.getItem(key);

    if (stored === null) {
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(stored);

      if (parsed === null) {
        throw new Error('Invalid stored data.');
      }

      return parsed;
    } catch {
      throw new Error(
        `Unable to export saved data from ${key}.`
      );
    }
  }
}
