
import { Injectable, inject } from '@angular/core';

import { DataService } from './data.service';
import { PerformanceService } from './performance.service';
import { SessionService } from './session.service';
import { ProgressionService } from './progression.service';

import type { WorkoutBlock } from '../models/workout';
import { recordedRoundProgressText, timingEvidenceText } from './timed-workout-evidence';

@Injectable({
  providedIn: 'root'
})
export class TrainingReportService {
  private readonly dataService = inject(DataService);

  private readonly performanceService =
    inject(PerformanceService);

  private readonly sessionService =
    inject(SessionService);

    private readonly progressionService =
  inject(ProgressionService);


  downloadTextReport(): void {
    if (this.sessionService.storageError()) {
      throw new Error(
        'Saved training data could not be accessed safely.'
      );
    }

    if (this.dataService.loading() || this.dataService.error()) {
      throw new Error(
        'Exercise information is not available yet.'
      );
    }

    const sessions = [...this.sessionService.sessions()]
      .sort((first, second) =>
        Date.parse(second.finishedAt) -
        Date.parse(first.finishedAt)
      );

    const entries = this.performanceService.entries();

    const completed = sessions.filter(
      session => session.status === 'completed'
    ).length;

    const partial = sessions.filter(
      session => session.status === 'partial'
    ).length;

    const totalRepetitions = entries.reduce(
      (total, entry) => total + (entry.result.reps ?? 0),
      0
    );

    const totalSeconds = entries.reduce(
      (total, entry) => total + (entry.result.seconds ?? 0),
      0
    );

    const lines: string[] = [
      '================================================',
      '                    REPFORGE',
      '            PERSONAL TRAINING REPORT',
      '================================================',
      '',
      `Generated: ${new Date().toLocaleString()}`,
      '',
      'TRAINING OVERVIEW',
      '------------------------------------------------',
      `Total sessions: ${sessions.length}`,
      `Completed sessions: ${completed}`,
      `Partial sessions: ${partial}`,
      `Recorded exercise attempts: ${entries.length}`,
      `Total repetitions: ${totalRepetitions}`,
      `Total recorded exercise time: ${this.formatDuration(totalSeconds)}`,
      '',
      'EXERCISE PERFORMANCE',
      '------------------------------------------------'
    ];

    const exerciseIds = [
      ...this.performanceService.recordedExerciseIds()
    ].sort((first, second) =>
      this.getExerciseName(first).localeCompare(
        this.getExerciseName(second)
      )
    );

    if (exerciseIds.length === 0) {
      lines.push('No exercise results recorded yet.', '');
    }

    for (const exerciseId of exerciseIds) {
      const statistics =
        this.performanceService.getExerciseStatistics(
          exerciseId
        );

      lines.push(
        '',
        this.getExerciseName(exerciseId),
        `Training sessions: ${statistics.sessionCount}`,
        `Recorded attempts: ${statistics.attemptCount}`,
        `Total repetitions: ${statistics.totalRepetitions}`,
        `Recorded exercise time: ${this.formatDuration(
          statistics.totalRecordedSeconds
        )}`
      );

      if (statistics.bestSingleSet !== null) {
        lines.push(
          `Best single set: ${statistics.bestSingleSet} reps`
        );
      }

      if (statistics.averageRepetitionsPerSet !== null) {
        lines.push(
          `Average repetitions per set: ${
            statistics.averageRepetitionsPerSet.toFixed(1)
          }`
        );
      }

      if (statistics.longestHoldSeconds !== null) {
        lines.push(
          `Longest recorded hold: ${
            this.formatDuration(
              statistics.longestHoldSeconds
            )
          }`
        );
      }

      for (const record of statistics.timedAmrapRecords) {
        lines.push(
          `Best AMRAP (${record.durationSeconds}s): ${
            record.bestRepetitions
          } reps`
        );
      }
    }

    lines.push(
      '',
      'SKILL PROGRESSIONS',
      '------------------------------------------------'
    );

    if (this.progressionService.storageError()) {
      lines.push('Saved skill progression data is unavailable.');
    
    } else {
      const completedIds =
        this.progressionService.completedLevelIds();

      lines.push(
        `Completed skill levels: ${completedIds.size}`
      );

      for (const track of this.dataService.progressions()) {
        for (const level of track.levels) {
          if (completedIds.has(level.id)) {
            lines.push(
              `- ${this.getExerciseName(level.exerciseId)}: Completed`
            );
          }
        }
      }
    }


    lines.push(
      '',
      'DETAILED WORKOUT HISTORY',
      '------------------------------------------------'
    );

    if (sessions.length === 0) {
      lines.push('No workout sessions recorded yet.');
    }

    for (const session of sessions) {
      lines.push(
        '',
        session.plannedWorkout.name,
        `Date: ${new Date(session.finishedAt).toLocaleString()}`,
        `Status: ${this.capitalize(session.status)}`
      );

      if (session.difficulty) {
        lines.push(
          `Difficulty: ${session.difficulty}`
        );
      }

      if (session.difficultyRating !== undefined) {
        lines.push(`Overall workout difficulty: ${session.difficultyRating}/10`);
      }

      if (session.notes) {
        lines.push(`Notes: ${session.notes}`);
      }

      for (const blockResult of session.results) {
        const block = session.plannedWorkout.blocks.find(
          item => item.id === blockResult.blockId
        );

        if (!block) {
          continue;
        }

        lines.push(
          '',
          `Training method: ${this.getTrainingMethod(block)}`
        );

        if (blockResult.completedRounds !== undefined) {
          lines.push(
            `Completed rounds: ${blockResult.completedRounds}`
          );
        }
        if (blockResult.timing) { lines.push(timingEvidenceText(blockResult.timing)); }
        const progress = recordedRoundProgressText(block, blockResult);
        if (progress) { lines.push(progress); }

        if (blockResult.durationSeconds !== undefined) {
          lines.push(
            `Recorded duration: ${this.formatDuration(
              blockResult.durationSeconds
            )}`
          );
        }

        if (blockResult.notes) {
          lines.push(`Notes: ${blockResult.notes}`);
        }

        const blockEntries = entries.filter(entry =>
          entry.sessionId === session.id &&
          entry.block.id === block.id
        );

        if (blockEntries.length === 0) {
          lines.push('No recorded exercise attempts.');
        }

        for (const entry of blockEntries) {
          const result = entry.result;
          const amounts: string[] = [];

          if (result.reps !== undefined) {
            amounts.push(`${result.reps} reps`);
          }

          if (result.seconds !== undefined) {
            amounts.push(`${result.seconds} seconds`);
          }

          if (result.distanceMeters !== undefined) {
            amounts.push(`${result.distanceMeters} meters`);
          }

          if (result.calories !== undefined) {
            amounts.push(`${result.calories} calories`);
          }

          const role = entry.role === 'recovery'
            ? ' (Active recovery)'
            : '';

          lines.push(
            `  ${this.getExerciseName(entry.exerciseId)}${role}`,
            `  Attempt ${result.attempt}: ${
              amounts.join(', ') || 'No recorded amount'
            }`
          );

          if (result.difficulty) {
            lines.push(
              `  Difficulty: ${result.difficulty}`
            );
          }

          if (result.difficultyRating !== undefined) {
            lines.push(`  Exercise difficulty: ${result.difficultyRating}/10 (exercise/block rating)`);
          }

          if (result.notes) {
            lines.push(`  Notes: ${result.notes}`);
          }
        }
      }

      if (session.results.length === 0) {
        lines.push('No recorded workout results.');
      }

      lines.push(
        '------------------------------------------------'
      );
    }

    lines.push(
      '',
      'Generated by RepForge',
      'Smart Workout Planner & Progress Tracker',
      '================================================'
    );

    this.downloadFile(
      lines.join('\r\n'),
      'text/plain;charset=utf-8',
      'repforge-training-report',
      'txt'
    );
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

  private getExerciseName(exerciseId: string): string {
    return this.dataService.exercises().find(
      exercise => exercise.id === exerciseId
    )?.name ?? exerciseId;
  }

  private getTrainingMethod(
    block: WorkoutBlock
  ): string {
    switch (block.kind) {
      case 'reps':
        return 'Regular Repetitions';

      case 'hold':
        return 'Isometric Hold';

      case 'emom':
        return 'EMOM';

      case 'amrap':
        switch (block.mode) {
          case 'rounds':
            return 'AMRAP Rounds';

          case 'max-output':
            return 'AMRAP Maximum Output';

          case 'max-reps-sets':
            return 'AMRAP Maximum Repetitions per Set';
        }

      case 'interval':
        return 'Interval Training';

      case 'circuit':
        return 'Circuit Training';

      case 'duration':
        return 'Duration Training';
    }
  }

  private capitalize(value: string): string {
    return value.charAt(0).toUpperCase() +
      value.slice(1);
  }

  private downloadFile(
    content: string,
    type: string,
    name: string,
    extension: string
  ): void {
    const blob = new Blob(
      [content],
      { type }
    );

    const url = URL.createObjectURL(blob);

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-');

    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download =
      `${name}-${timestamp}.${extension}`;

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
}
