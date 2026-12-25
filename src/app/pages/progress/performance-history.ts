
import { Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';

import {
  PerformanceService
} from '../../shared/services/performance.service';

import type {
  PerformanceEntry
} from '../../shared/services/performance.service';

interface PerformanceSessionGroup {
  readonly sessionId: string;
  readonly workoutName: string;
  readonly recordedAt: string;
  readonly status: PerformanceEntry['sessionStatus'];
  readonly entries: PerformanceEntry[];
}

@Component({
  selector: 'app-performance-history',
  standalone: true,
  imports: [DatePipe],
  template: `
    <div class="exercise-history">
      @if (headingLevel() === 4) {
        <h4>Performance History</h4>
      } @else {
        <h3>Performance History</h3>
      }

      <p>
        Review recorded exercise performances
        from previous workout sessions.
      </p>

      @if (storageError(); as error) {
        <p class="history-error" role="alert">Exercise history is unavailable: {{ error }}</p>
      } @else if (sessionGroups().length === 0) {
        <div class="history-empty">
          <p>No recorded performances available.</p>
        </div>
      } @else {
        <div class="history-list">
          @for (group of sessionGroups(); track group.sessionId) {
            <details class="history-card">
              <summary class="history-summary">
                <div class="session-information">
                  <strong>{{ group.workoutName }}</strong>

                  <span>
                    {{ group.recordedAt | date:'d MMM yyyy, HH:mm' }}
                  </span>

                  <span>
                    Recorded attempts: {{ group.entries.length }}
                  </span>
                </div>

                <span
                  class="history-status"
                  [class.completed]="group.status === 'completed'"
                  [class.partial]="group.status === 'partial'"
                >
                  {{
                    group.status === 'completed'
                      ? 'Completed'
                      : 'Partial'
                  }}
                </span>
              </summary>

              <div class="performance-entries">
                @for (entry of group.entries; track $index) {
                  <div class="performance-entry">
                    <div class="entry-information">
                      <strong>{{ getMethodLabel(entry) }}</strong>

                      <span>
                        Attempt {{ entry.result.attempt }}
                        @if (entry.role === 'recovery') {
                          · Active recovery
                        }
                      </span>
                    </div>

                    <strong class="entry-value">
                      {{ getResultText(entry) }}
                    </strong>
                  </div>
                }
              </div>
            </details>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }

    .exercise-history {
      display: grid;
      gap: 14px;
    }

    .exercise-history > :is(h3, h4) {
      margin: 0;
      color: var(--text);
      font-size: 1.3rem;
    }

    .exercise-history > p {
      margin: 0;
      color: var(--muted);
      line-height: 1.5;
    }

    .history-list {
      display: grid;
      gap: 10px;
    }

    .history-card {
      min-width: 0;
      padding: 14px;
      background: var(--background);
      border: 1px solid var(--border);
      border-radius: 10px;
    }

    .history-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      cursor: pointer;
      list-style: none;
    }

    .history-summary::-webkit-details-marker {
      display: none;
    }

    .history-summary::before {
      content: '▸';
      color: var(--primary);
    }

    .history-card[open] > .history-summary::before {
      content: '▾';
    }

    .history-summary:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 4px;
    }

    .session-information {
      display: grid;
      flex: 1;
      gap: 5px;
      min-width: 0;
    }

    .session-information strong {
      color: var(--text);
      overflow-wrap: anywhere;
    }

    .session-information span {
      color: var(--muted);
      font-size: 0.8rem;
    }

    .history-status {
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 0.8rem;
      font-weight: 600;
    }

    .history-status.completed {
      color: var(--primary);
      background: var(--success-background);
    }

    .history-status.partial {
      color: var(--warning);
      background: var(--warning-background);
    }

    .performance-entries {
      display: grid;
      gap: 8px;
      margin-top: 14px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }

    .performance-entry {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding: 10px 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 6px;
    }

    .entry-information {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    .entry-information strong {
      color: var(--text);
      font-size: 0.9rem;
    }

    .entry-information span {
      color: var(--muted);
      font-size: 0.8rem;
    }

    .entry-value {
      color: var(--text);
      font-size: 0.9rem;
    }

    .history-empty {
      padding: 24px 16px;
      text-align: center;
      background: var(--background);
      border: 1px dashed var(--border);
      border-radius: 8px;
    }

    .history-empty p {
      margin: 0;
      color: var(--muted);
    }

    .history-error {
      color: var(--danger);
    }

    @media (max-width: 600px) {
      .history-summary {
        display: grid;
        grid-template-columns: 12px minmax(0, 1fr);
        gap: 8px;
      }

      .history-status {
        grid-column: 2;
        justify-self: start;
      }

      .history-card {
        padding: 10px;
      }

      .performance-entry {
        padding: 8px;
      }

      .history-status {
        font-size: 0.75rem;
      }
    }
  `]
})
export class PerformanceHistory {
  private readonly performanceService =
    inject(PerformanceService);

  readonly exerciseId = input.required<string>();
  readonly headingLevel = input<3 | 4>(3);

  protected readonly storageError = this.performanceService.storageError;

  protected readonly sessionGroups = computed(() => {
    const groups = new Map<string, PerformanceSessionGroup>();

    const entries = this.performanceService.getExerciseEntries(
      this.exerciseId()
    );

    for (const entry of entries) {
      const existingGroup = groups.get(entry.sessionId);

      if (existingGroup) {
        existingGroup.entries.push(entry);
      } else {
        groups.set(entry.sessionId, {
          sessionId: entry.sessionId,
          workoutName: entry.workoutName,
          recordedAt: entry.recordedAt,
          status: entry.sessionStatus,
          entries: [entry]
        });
      }
    }

    return [...groups.values()].sort(
      (first, second) =>
        Date.parse(second.recordedAt) -
        Date.parse(first.recordedAt)
    );
  });

  protected getMethodLabel(entry: PerformanceEntry): string {
    const block = entry.block;

    switch (block.kind) {
      case 'reps':
        return 'Repetitions';

      case 'hold':
        return 'Isometric Hold';

      case 'emom':
        return 'EMOM';

      case 'amrap':
        switch (block.mode) {
          case 'rounds':
            return 'AMRAP - Maximum Rounds';

          case 'max-output':
            return 'AMRAP - Maximum Output';

          case 'max-reps-sets':
            return 'AMRAP - Maximum Repetitions per Set';
        }

      case 'interval':
        return 'Interval Training';

      case 'circuit':
        return 'Circuit Training';

      case 'duration':
        return 'Duration Training';

      default:
        return 'Workout Performance';
    }
  }

  protected getResultText(entry: PerformanceEntry): string {
    const result = entry.result;
    const parts: string[] = [];

    if (result.reps !== undefined) {
      parts.push(`${result.reps} reps`);
    }

    if (result.seconds !== undefined) {
      parts.push(this.formatDuration(result.seconds));
    }

    if (result.distanceMeters !== undefined) {
      parts.push(`${result.distanceMeters} m`);
    }

    if (result.calories !== undefined) {
      parts.push(`${result.calories} kcal`);
    }

    return parts.length > 0
      ? parts.join(' · ')
      : 'No performance recorded';
  }

  private formatDuration(value: number): string {
    const totalSeconds = Math.max(0, Math.floor(value));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts: string[] = [];

    if (hours > 0) {
      parts.push(`${hours}h`);
    }

    if (minutes > 0) {
      parts.push(`${minutes}m`);
    }

    if (seconds > 0 || parts.length === 0) {
      parts.push(`${seconds}s`);
    }

    return parts.join(' ');
  }
}
