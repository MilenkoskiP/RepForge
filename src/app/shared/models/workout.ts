export type Intensity = 'light' | 'moderate' | 'vigorous';
export type OutputMetric = 'reps' | 'distance' | 'calories';

type Time = { readonly kind: 'time'; readonly seconds: number };
type Distance = { readonly kind: 'distance'; readonly meters: number };
type Reps = { readonly kind: 'reps'; readonly reps: number };
type Calories = { readonly kind: 'calories'; readonly calories: number };

export type TimeOrDistance = Time | Distance;
export type WorkAmount = TimeOrDistance | Reps | Calories;

export interface PlannedExercise {
  readonly id: string;
  readonly exerciseId: string;
  readonly weightKg?: number;
  readonly assistanceKg?: number;
  readonly additionalEquipment?: readonly string[];
  readonly intensity?: Intensity;
  readonly tempo?: string;
  readonly notes?: string;
}

export interface ExerciseTask {
  readonly exercise: PlannedExercise;
  readonly amount: WorkAmount;
}

export type Recovery =
  | { readonly kind: 'rest'; readonly seconds: number }
  | { readonly kind: 'active'; readonly task: ExerciseTask };

export interface EmomMinute {
  readonly tasks: readonly ExerciseTask[];
}

export interface IntervalStation {
  readonly work: ExerciseTask;
  readonly recovery: Recovery;
  readonly scoreMetric?: OutputMetric;
}

interface RepsBlock {
  readonly kind: 'reps';
  readonly exercise: PlannedExercise;
  readonly sets: number;
  readonly reps: number;
  readonly restSeconds?: number;
}

interface HoldBlock {
  readonly kind: 'hold';
  readonly exercise: PlannedExercise;
  readonly sets: number;
  readonly seconds: number;
  readonly restSeconds?: number;
}

interface EmomBlock {
  readonly kind: 'emom';
  readonly minutes: number;
  readonly minutePattern: readonly EmomMinute[];
}

interface AmrapRoundsBlock {
  readonly kind: 'amrap';
  readonly mode: 'rounds';
  readonly seconds: number;
  readonly tasks: readonly ExerciseTask[];
}

interface AmrapOutputBlock {
  readonly kind: 'amrap';
  readonly mode: 'max-output';
  readonly seconds: number;
  readonly exercise: PlannedExercise;
  readonly metric: OutputMetric;
}

interface AmrapSetsBlock {
  readonly kind: 'amrap';
  readonly mode: 'max-reps-sets';
  readonly exercise: PlannedExercise;
  readonly sets: number;
  readonly restSeconds?: number;
}

interface IntervalBlock {
  readonly kind: 'interval';
  readonly rounds: number;
  readonly stations: readonly IntervalStation[];
}

interface DurationBlock {
  readonly kind: 'duration';
  readonly exercise: PlannedExercise;
  readonly target: TimeOrDistance;
}

interface CircuitBlock {
  readonly kind: 'circuit';
  readonly rounds: number;
  readonly tasks: readonly ExerciseTask[];
  readonly restBetweenExercisesSeconds?: number;
  readonly restBetweenRoundsSeconds?: number;
}

export type WorkoutBlock = { readonly id: string } & (
  | RepsBlock
  | HoldBlock
  | EmomBlock
  | AmrapRoundsBlock
  | AmrapOutputBlock
  | AmrapSetsBlock
  | IntervalBlock
  | DurationBlock
  | CircuitBlock
);

export interface Workout {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly blocks: readonly WorkoutBlock[];
}
