import { Component, inject, signal } from '@angular/core';

import { PreferencesService } from '../../shared/services/preferences.service';
import { BackupService } from '../../shared/services/backup.service';
import { TrainingReportService } from '../../shared/services/training-report.service';
import { ExcelReportService } from '../../shared/services/excel-report.service';

import type { Theme } from '../../shared/models/preferences';
import type { RepForgeBackup } from '../../shared/services/backup.service';

@Component({
  selector: 'app-settings',
  imports: [],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class Settings {
  protected readonly preferencesService =
    inject(PreferencesService);

  private readonly backupService =
    inject(BackupService);

  private readonly trainingReportService =
    inject(TrainingReportService);

  private readonly excelReportService =
    inject(ExcelReportService);

  protected readonly theme =
    this.preferencesService.theme;

  protected readonly storageError =
    this.preferencesService.storageError;

  protected readonly exportMessage = signal<{
    text: string;
    success: boolean;
  } | null>(null);

  protected readonly reportMessage = signal<{
    text: string;
    success: boolean;
  } | null>(null);

  protected readonly importMessage = signal<{
    text: string;
    success: boolean;
  } | null>(null);

  protected readonly pendingBackup =
    signal<RepForgeBackup | null>(null);

  protected readonly selectedBackupName =
    signal('');

  protected readonly importing =
    signal(false);

  protected readonly exportingReport =
    signal(false);

  protected setTheme(theme: Theme): void {
    this.preferencesService.setTheme(theme);
  }

  protected exportData(): void {
    this.exportMessage.set(null);

    try {
      this.backupService.downloadBackup();

      this.exportMessage.set({
        text: 'Backup download started. Check your Downloads folder.',
        success: true
      });
    } catch (error) {
      this.exportMessage.set({
        text: error instanceof Error
          ? error.message
          : 'Unable to export training data.',
        success: false
      });
    }
  }

  protected async exportReport(
    format: 'xlsx' | 'txt'
  ): Promise<void> {
    if (this.exportingReport()) {
      return;
    }

    this.reportMessage.set(null);
    this.exportingReport.set(true);

    try {
      if (format === 'xlsx') {
        await this.excelReportService.downloadExcel();
      } else {
        this.trainingReportService.downloadTextReport();
      }

      this.reportMessage.set({
        text: format === 'xlsx'
          ? 'Excel training report download started.'
          : 'Text training report download started.',
        success: true
      });
    } catch (error) {
      this.reportMessage.set({
        text: error instanceof Error
          ? error.message
          : 'Unable to export training report.',
        success: false
      });
    } finally {
      this.exportingReport.set(false);
    }
  }

  protected async selectBackup(
    event: Event
  ): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    input.value = '';

    if (!file || this.importing()) {
      return;
    }

    this.pendingBackup.set(null);
    this.importMessage.set(null);
    this.selectedBackupName.set('');
    this.importing.set(true);

    try {
      const backup =
        await this.backupService.readBackup(file);

      this.pendingBackup.set(backup);
      this.selectedBackupName.set(file.name);

      this.importMessage.set({
        text: 'Backup file passed validation. Review and confirm the import.',
        success: true
      });
    } catch (error) {
      this.importMessage.set({
        text: error instanceof Error
          ? error.message
          : 'Unable to read the backup file.',
        success: false
      });
    } finally {
      this.importing.set(false);
    }
  }

  protected confirmImport(): void {
    const backup = this.pendingBackup();

    if (!backup || this.importing()) {
      return;
    }

    this.importMessage.set(null);

    try {
      this.backupService.restoreBackup(backup);
      this.pendingBackup.set(null);
      this.selectedBackupName.set('');
      window.location.reload();
    } catch (error) {
      this.importMessage.set({
        text: error instanceof Error
          ? error.message
          : 'Unable to restore training data.',
        success: false
      });
    }
  }

  protected cancelImport(): void {
    this.pendingBackup.set(null);
    this.selectedBackupName.set('');
    this.importMessage.set(null);
  }

  protected formatBackupDate(
    value: string
  ): string {
    return new Date(value).toLocaleString();
  }

  protected countItems(
    value: unknown
  ): number {
    return Array.isArray(value)
      ? value.length
      : 0;
  }
}