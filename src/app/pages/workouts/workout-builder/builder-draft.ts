import type { ExerciseTarget } from '../../../shared/models/exercise';
import type { EmomMinute, ExerciseTask, IntervalStation } from '../../../shared/models/workout';

export type BuilderMethod =
  'reps' | 'hold' | 'emom' | 'amrap' | 'interval' | 'circuit' | 'duration';
export type SimpleMethod = 'reps' | 'hold' | 'duration';
export type AmrapMode = 'rounds' | 'max-output' | 'max-reps-sets';
export type TaskTarget = 'reps' | 'time' | 'timed-reps';

export interface TaskDraft {
  readonly exerciseId: string;
  readonly taskTargetType: TaskTarget;
  readonly taskAmount: number | null;
}

export interface SimpleDraft {
  readonly sets: number | null;
  readonly amount: number | null;
  readonly restSeconds: number | null;
  readonly durationSeconds: number | null;
  readonly durationExecution: ExerciseTarget;
}

export interface EmomDraft {
  readonly emomMinutes: number | null;
  readonly emomPattern: readonly EmomMinute[];
}

export interface AmrapDraft {
  readonly amrapMode: AmrapMode;
  readonly amrapSeconds: number | null;
  readonly amrapSets: number | null;
  readonly amrapRestSeconds: number | null;
  readonly amrapTasks: readonly ExerciseTask[];
}

export type IntervalWorkDraft = Pick<IntervalStation, 'work' | 'scoreMetric'>;
export interface IntervalDraft {
  readonly intervalRounds: number | null;
  readonly recoveryType: 'rest' | 'active';
  readonly intervalRestSeconds: number | null;
  readonly intervalWork: IntervalWorkDraft | null;
  readonly intervalStations: readonly IntervalStation[];
}

export interface CircuitDraft {
  readonly circuitRounds: number | null;
  readonly circuitExerciseRest: number | null;
  readonly circuitRoundRest: number | null;
  readonly circuitTasks: readonly ExerciseTask[];
}

export function initialTaskDraft(): TaskDraft {
  return { exerciseId: '', taskTargetType: 'reps', taskAmount: 10 };
}
export function initialSimpleDraft(): SimpleDraft {
  return { sets: 3, amount: 10, restSeconds: 60, durationSeconds: 60, durationExecution: 'reps' };
}
export function initialEmomDraft(): EmomDraft {
  return { emomMinutes: 10, emomPattern: [] };
}
export function initialAmrapDraft(): AmrapDraft {
  return {
    amrapMode: 'rounds',
    amrapSeconds: 600,
    amrapSets: 3,
    amrapRestSeconds: 90,
    amrapTasks: [],
  };
}
export function initialIntervalDraft(): IntervalDraft {
  return {
    intervalRounds: 3,
    recoveryType: 'rest',
    intervalRestSeconds: 30,
    intervalWork: null,
    intervalStations: [],
  };
}
export function initialCircuitDraft(): CircuitDraft {
  return { circuitRounds: 3, circuitExerciseRest: 15, circuitRoundRest: 60, circuitTasks: [] };
}
