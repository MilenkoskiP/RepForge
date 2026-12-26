import { Injectable, inject } from '@angular/core';
import { recordedRoundProgressText, timingEvidenceText } from './timed-workout-evidence';

import { DataService } from './data.service';
import { PerformanceService } from './performance.service';
import { SessionService } from './session.service';
import { ProgressionService } from './progression.service';

import type { WorkoutBlock } from '../models/workout';

type ReportValue = string | number | Date | null;

@Injectable({
  providedIn: 'root'
})
export class ExcelReportService {
  private readonly dataService = inject(DataService);

  private readonly performanceService =
    inject(PerformanceService);

  private readonly sessionService =
    inject(SessionService);

  private readonly progressionService =
    inject(ProgressionService);

  async downloadExcel(): Promise<void> {
    if (this.sessionService.storageError()) {
      throw new Error(
        'Saved training data could not be accessed.'
      );
    }

    if (
      this.dataService.loading() ||
      this.dataService.error()
    ) {
      throw new Error(
        'Exercise information is not available yet.'
      );
    }

    const sessions = [
      ...this.sessionService.sessions()
    ].sort(
      (first, second) =>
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
      (total, entry) =>
        total + (entry.result.reps ?? 0),
      0
    );

    const totalSeconds = entries.reduce(
      (total, entry) =>
        total + (entry.result.seconds ?? 0),
      0
    );

    const progressionAvailable =
      !this.progressionService.storageError();

    const completedLevelIds =
      this.progressionService.completedLevelIds();

    const overviewRows: ReportValue[][] = [
      ['Generated', new Date()],
      ['Total sessions', sessions.length],
      ['Completed sessions', completed],
      ['Partial sessions', partial],
      ['Recorded exercise attempts', entries.length],
      ['Total repetitions', totalRepetitions],
      ['Recorded exercise time (seconds)', totalSeconds],
      [
        'Recorded exercise time',
        this.formatDuration(totalSeconds)
      ],
      [
        'Completed skill levels',
        progressionAvailable
          ? completedLevelIds.size
          : 'Unavailable'
      ]
    ];

    const exerciseIds = [
      ...this.performanceService.recordedExerciseIds()
    ].sort((first, second) =>
      this.getExerciseName(first).localeCompare(
        this.getExerciseName(second)
      )
    );

    const performanceRows: ReportValue[][] =
      exerciseIds.map(exerciseId => {
        const statistics =
          this.performanceService.getExerciseStatistics(
            exerciseId
          );

        const amrapRecords =
          statistics.timedAmrapRecords.map(
            record =>
              `${record.durationSeconds}s: ` +
              `${record.bestRepetitions} reps`
          ).join(' | ');

        return [
          this.getExerciseName(exerciseId),
          statistics.sessionCount,
          statistics.attemptCount,
          statistics.totalRepetitions,
          statistics.totalRecordedSeconds,
          statistics.bestSingleSet,
          statistics.averageRepetitionsPerSet === null
            ? null
            : Math.round(
                statistics.averageRepetitionsPerSet * 10
              ) / 10,
          statistics.longestHoldSeconds,
          amrapRecords || null
        ];
      });

    const historyRows: ReportValue[][] = [];

    for (const session of sessions) {
      const sessionEntries = entries.filter(
        entry => entry.sessionId === session.id
      );

      const seenBlocks = new Set<string>();

      for (const entry of sessionEntries) {
        const result = entry.result;

        const blockResult = session.results.find(
          item => item.blockId === entry.block.id
        );

        const firstBlockEntry =
          !seenBlocks.has(entry.block.id);

        seenBlocks.add(entry.block.id);

        const notes = [
          result.notes,
          firstBlockEntry ? blockResult?.notes : null
        ].filter(Boolean).join(' | ');

        historyRows.push([
          new Date(entry.recordedAt),
          entry.workoutName,
          this.capitalize(entry.sessionStatus),
          this.getExerciseName(entry.exerciseId),
          this.getTrainingMethod(entry.block),
          this.capitalize(entry.role),
          result.attempt,
          result.reps ?? null,
          result.seconds ?? null,
          firstBlockEntry
            ? blockResult?.completedRounds ?? null
            : null,
          firstBlockEntry
            ? blockResult?.durationSeconds ?? null
            : null,
          result.distanceMeters ?? null,
          result.calories ?? null,
          result.difficulty ?? null,
          notes || null,
          session.notes ?? null,
          entry.sessionId,
          result.plannedExerciseId,
          entry.block.id,
          result.difficultyRating ?? null,
          session.difficultyRating ?? null,
          session.difficulty ?? null,
          firstBlockEntry && blockResult?.timing ? timingEvidenceText(blockResult.timing) : null,
          firstBlockEntry && blockResult ? recordedRoundProgressText(entry.block, blockResult) ?? null : null
        ]);
      }

      // Preserve reports for an honestly empty rounds block without inventing an attempt.
      for (const blockResult of session.results.filter(result => result.timing && !seenBlocks.has(result.blockId))) {
        const block = session.plannedWorkout.blocks.find(item => item.id === blockResult.blockId);
        if (!block || !blockResult.timing) { continue; }
        historyRows.push([
          new Date(session.finishedAt), session.plannedWorkout.name, this.capitalize(session.status),
          'No recorded exercise attempts', this.getTrainingMethod(block), null, null, null, null,
          blockResult.completedRounds ?? null, blockResult.durationSeconds ?? null, null, null, null,
          blockResult.notes ?? null, session.notes ?? null, session.id, null, block.id, null,
          session.difficultyRating ?? null, session.difficulty ?? null,
          timingEvidenceText(blockResult.timing), recordedRoundProgressText(block, blockResult) ?? null
        ]);
      }

      if (sessionEntries.length === 0 && !session.results.some(result => result.timing)) {
        historyRows.push([
          new Date(session.finishedAt),
          session.plannedWorkout.name,
          this.capitalize(session.status),
          'No recorded exercise attempts',
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          session.notes ?? null,
          session.id,
          null,
          null,
          null,
          session.difficultyRating ?? null,
          session.difficulty ?? null,
          null,
          null
        ]);
      }
    }

    const skillRows: ReportValue[][] = [];

    if (progressionAvailable) {
      for (
        const track of this.dataService.progressions()
      ) {
        track.levels.forEach((level, index) => {
          skillRows.push([
            this.getExerciseName(level.exerciseId),
            index + 1,
            completedLevelIds.has(level.id)
              ? 'Completed'
              : 'Not completed'
          ]);
        });
      }
    } else {
      skillRows.push([
        'Saved skill progression data is unavailable',
        null,
        null
      ]);
    }

    const sheets = [
      this.createSheet(
        'Training Overview',
        ['Training statistic', 'Result'],
        overviewRows,
        false
      ),

      this.createSheet(
        'Exercise Performance',
        [
          'Exercise',
          'Sessions',
          'Attempts',
          'Total repetitions',
          'Recorded time (sec)',
          'Best single set',
          'Average reps per set',
          'Longest hold (sec)',
          'Timed AMRAP records'
        ],
        performanceRows
      ),

      this.createSheet(
        'Workout History',
        [
          'Date and time',
          'Workout',
          'Status',
          'Exercise',
          'Training method',
          'Exercise role',
          'Attempt',
          'Repetitions',
          'Duration (sec)',
          'Block rounds',
          'Block duration (sec)',
          'Distance (m)',
          'Calories',
          'Exercise difficulty (legacy)',
          'Exercise / block notes',
          'Session notes',
          'Session ID',
          'Planned exercise ID',
          'Block ID',
          'Exercise difficulty (1-10; repeated group rating)',
          'Overall workout difficulty (1-10)',
          'Overall difficulty (legacy)',
          'User-reported timing (not app-measured)',
          'Recorded ordered round progress'
        ],
        historyRows
      ),

      this.createSheet(
        'Skill Progressions',
        [
          'Exercise',
          'Level within track',
          'Status'
        ],
        skillRows
      )
    ];

    const { default: writeExcelFile } =
      await import('write-excel-file/browser');

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-');

    await writeExcelFile(sheets).toFile(
      `repforge-training-report-${timestamp}.xlsx`
    );
  }

  private createSheet(
    name: string,
    headers: string[],
    rows: ReportValue[][],
    filter = true
  ) {
    const headerRow = headers.map(header => ({
      value: header,
      type: String,
      fontWeight: 'bold' as const,
      fontSize: 11,
      textColor: '#ffffff',
      backgroundColor: '#166534',
      alignVertical: 'center' as const,
      wrap: true
    }));

    const bodyRows = rows.map(
      (row, rowIndex) =>
        row.map((value, columnIndex) =>
          this.createCell(
            value,
            rowIndex,
            headers[columnIndex] === 'Status'
          )
        )
    );

    const columns = headers.map(
      (header, columnIndex) => {
        let width = header.length + 4;

        for (const row of rows) {
          const value = row[columnIndex];

          const length = value instanceof Date
            ? 21
            : String(value ?? '').length + 4;

          width = Math.max(width, length);
        }

        return {
          width: Math.min(48, Math.max(12, width))
        };
      }
    );

    return {
      sheet: name,
      data: [headerRow, ...bodyRows],
      columns,
      stickyRowsCount: 1,
      autoFilter: filter && rows.length > 0
  ? {
      from: {
        row: 1,
        column: 1
      },
      to: {
        row: rows.length + 1,
        column: headers.length
      }
    }
  : undefined,
      showGridLines: true
    };
  }

  private createCell(
    value: ReportValue,
    rowIndex: number,
    statusColumn: boolean
  ) {
    let backgroundColor =
      rowIndex % 2 === 0
        ? '#ffffff'
        : '#f0fdf4';

    let textColor = '#17212b';

    if (statusColumn) {
      if (value === 'Completed') {
        backgroundColor = '#dcfce7';
        textColor = '#166534';
      }

      if (value === 'Partial') {
        backgroundColor = '#fff7ed';
        textColor = '#c2410c';
      }

      if (value === 'Not completed') {
        backgroundColor = '#f1f5f9';
        textColor = '#64748b';
      }
    }

   const style = {
  backgroundColor,
  textColor,
  fontSize: 11,

  topBorderColor: '#94a3b8',
  topBorderStyle: 'thin' as const,

  bottomBorderColor: '#94a3b8',
  bottomBorderStyle: 'thin' as const,

  leftBorderColor: '#94a3b8',
  leftBorderStyle: 'thin' as const,

  rightBorderColor: '#94a3b8',
  rightBorderStyle: 'thin' as const,

  alignVertical: 'center' as const,
  wrap: true
};

    if (value instanceof Date) {
      const serial =
        (
          Date.UTC(
            value.getFullYear(),
            value.getMonth(),
            value.getDate(),
            value.getHours(),
            value.getMinutes(),
            value.getSeconds()
          ) -
          Date.UTC(1899, 11, 30)
        ) / 86400000;

      return {
        ...style,
        value: serial,
        type: Number,
        format: 'dd/mm/yyyy hh:mm:ss'
      };
    }

    if (typeof value === 'number') {
      return {
        ...style,
        value,
        type: Number,
        format: Number.isInteger(value)
          ? '#,##0'
          : '#,##0.00'
      };
    }

    return {
      ...style,
      value: value ?? '',
      type: String
    };
  }

  private getExerciseName(
    exerciseId: string
  ): string {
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

          default:
            return 'AMRAP';
        }

      case 'interval':
        return 'Interval Training';

      case 'circuit':
        return 'Circuit Training';

      case 'duration':
        return 'Duration Training';

      default:
        return 'Unknown training method';
    }
  }

  private capitalize(value: string): string {
    return value.charAt(0).toUpperCase() +
      value.slice(1);
  }

  private formatDuration(value: number): string {
    const totalSeconds =
      Math.max(0, Math.floor(value));

    const hours =
      Math.floor(totalSeconds / 3600);

    const minutes =
      Math.floor((totalSeconds % 3600) / 60);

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
