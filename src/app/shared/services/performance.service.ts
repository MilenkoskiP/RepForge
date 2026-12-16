
import { Injectable, computed, inject } from '@angular/core';
import { SessionService } from './session.service';

import type {
  ExerciseResult,
  WorkoutSession
} from '../models/session';

import type {
  WorkoutBlock,
  PlannedExercise
} from '../models/workout';

type ExerciseRole = 'work' | 'recovery';

interface BlockExercise {
  readonly exercise: PlannedExercise;
  readonly role: ExerciseRole;
}

export interface PerformanceEntry {
  readonly sessionId: string;
  readonly workoutName: string;
  readonly recordedAt: string;
  readonly sessionStatus: WorkoutSession['status'];
  readonly exerciseId: string;
  readonly block: WorkoutBlock;
  readonly role: ExerciseRole;
  readonly result: ExerciseResult;
}

export interface TimedAmrapRecord {
  readonly durationSeconds: number;
  readonly bestRepetitions: number;
}

export interface ExerciseStatistics {
  readonly sessionCount: number;
  readonly attemptCount: number;
  readonly totalRepetitions: number;
  readonly totalRecordedSeconds: number;
  readonly bestSingleSet: number | null;
  readonly averageRepetitionsPerSet: number | null;
  readonly longestHoldSeconds: number | null;
  readonly regularSetCount: number;
  readonly holdCount: number;
  readonly timedAmrapRecords: readonly TimedAmrapRecord[];
}

@Injectable({
  providedIn: 'root'
})
export class PerformanceService {
  private readonly sessionService = inject(SessionService);

  readonly storageError = this.sessionService.storageError;

  readonly entries = computed<readonly PerformanceEntry[]>(() => {
    const entries: PerformanceEntry[] = [];

    for (const session of this.sessionService.sessions()) {
      for (const blockResult of session.results) {
        const block = session.plannedWorkout.blocks.find(
          item => item.id === blockResult.blockId
        );

        if (!block) {
          continue;
        }

        const plannedExercises = this.getBlockExercises(block);

        for (const result of blockResult.exercises) {
          const planned = plannedExercises.find(
            item => item.exercise.id === result.plannedExerciseId
          );

          if (!planned) {
            continue;
          }

          entries.push({
            sessionId: session.id,
            workoutName: session.plannedWorkout.name,
            recordedAt: session.finishedAt,
            sessionStatus: session.status,
            exerciseId: planned.exercise.exerciseId,
            block,
            role: planned.role,
            result
          });
        }
      }
    }

    return entries.sort(
      (first, second) =>
        Date.parse(first.recordedAt) -
        Date.parse(second.recordedAt)
    );
  });

  readonly recordedExerciseIds = computed(() => {
    return [
      ...new Set(
        this.entries().map(entry => entry.exerciseId)
      )
    ];
  });

  getExerciseEntries(
    exerciseId: string
  ): readonly PerformanceEntry[] {
    return this.entries().filter(
      entry => entry.exerciseId === exerciseId
    );
  }

  getExerciseStatistics(
    exerciseId: string
  ): ExerciseStatistics {
    const entries = this.getExerciseEntries(exerciseId);

    const repetitions = entries
      .map(entry => entry.result.reps)
      .filter(value => this.isValidAmount(value));

    const recordedSeconds = entries
      .map(entry => entry.result.seconds)
      .filter(value => this.isValidAmount(value));

    const regularSets = entries
      .filter(entry => this.isRegularSet(entry))
      .map(entry => entry.result.reps)
      .filter(value => this.isValidAmount(value));

    const holds = entries
      .filter(entry =>
        entry.block.kind === 'hold' &&
        entry.role === 'work'
      )
      .map(entry => entry.result.seconds)
      .filter(value => this.isValidAmount(value));

    const regularSetTotal = regularSets.reduce(
      (total, value) => total + value,
      0
    );

    return {
      sessionCount: new Set(
        entries.map(entry => entry.sessionId)
      ).size,

      attemptCount: entries.length,

      totalRepetitions: repetitions.reduce(
        (total, value) => total + value,
        0
      ),

      totalRecordedSeconds: recordedSeconds.reduce(
        (total, value) => total + value,
        0
      ),

      bestSingleSet: regularSets.length > 0
        ? regularSets.reduce(
            (best, value) => Math.max(best, value),
            0
          )
        : null,

      averageRepetitionsPerSet: regularSets.length > 0
        ? regularSetTotal / regularSets.length
        : null,

      longestHoldSeconds: holds.length > 0
        ? holds.reduce(
            (best, value) => Math.max(best, value),
            0
          )
        : null,

      regularSetCount: regularSets.length,

      holdCount: holds.length,

      timedAmrapRecords: this.getTimedAmrapRecords(entries)
    };
  }

  private isRegularSet(entry: PerformanceEntry): boolean {
    if (entry.role !== 'work') {
      return false;
    }

    const block = entry.block;

    return (
      block.kind === 'reps' ||
      (
        block.kind === 'amrap' &&
        block.mode === 'max-reps-sets'
      )
    );
  }

  private isValidAmount(
    value: number | undefined
  ): value is number {
    return (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0
    );
  }

  private getTimedAmrapRecords(
    entries: readonly PerformanceEntry[]
  ): readonly TimedAmrapRecord[] {
    const records = new Map<number, number>();

    for (const entry of entries) {
      const block = entry.block;
      const repetitions = entry.result.reps;

      if (
        block.kind !== 'amrap' ||
        block.mode !== 'max-output' ||
        block.metric !== 'reps' ||
        entry.role !== 'work' ||
        !this.isValidAmount(repetitions) ||
        !Number.isFinite(block.seconds) ||
        block.seconds <= 0
      ) {
        continue;
      }

      const previousBest = records.get(block.seconds) ?? 0;

      records.set(
        block.seconds,
        Math.max(previousBest, repetitions)
      );
    }

    return [...records.entries()]
      .map(([durationSeconds, bestRepetitions]) => ({
        durationSeconds,
        bestRepetitions
      }))
      .sort(
        (first, second) =>
          first.durationSeconds - second.durationSeconds
      );
  }

  private getBlockExercises(
    block: WorkoutBlock
  ): readonly BlockExercise[] {
    const work = (
      exercise: PlannedExercise
    ): BlockExercise => ({
      exercise,
      role: 'work'
    });

    switch (block.kind) {
      case 'reps':
      case 'hold':
      case 'duration':
        return [work(block.exercise)];

      case 'emom':
        return block.minutePattern.flatMap(
          minute => minute.tasks.map(
            task => work(task.exercise)
          )
        );

      case 'amrap':
        if (block.mode === 'rounds') {
          return block.tasks.map(
            task => work(task.exercise)
          );
        }

        return [work(block.exercise)];

      case 'interval':
        return block.stations.flatMap(station => {
          const exercises: BlockExercise[] = [
            work(station.work.exercise)
          ];

          if ('task' in station.recovery) {
            exercises.push({
              exercise: station.recovery.task.exercise,
              role: 'recovery'
            });
          }

          return exercises;
        });

      case 'circuit':
        return block.tasks.map(
          task => work(task.exercise)
        );

      default:
        return [];
    }
  }
}
