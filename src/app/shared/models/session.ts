import type { Workout } from './workout';

export type Difficulty = 'easy' | 'moderate' | 'hard' | 'very-hard';
export type SessionStatus = 'completed' | 'partial';

export interface ExerciseResult {
  readonly plannedExerciseId: string;
  readonly attempt: number;
  readonly reps?: number;
  readonly seconds?: number;
  readonly distanceMeters?: number;
  readonly calories?: number;
  readonly weightKg?: number;
  readonly assistanceKg?: number;
  readonly difficulty?: Difficulty;
  readonly notes?: string;
}

export interface BlockResult {
  readonly blockId: string;
  readonly completedRounds?: number;
  readonly durationSeconds?: number;
  readonly exercises: readonly ExerciseResult[];
  readonly notes?: string;
}

export interface WorkoutSession {
  readonly id: string;
  readonly plannedWorkout: Workout;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly status: SessionStatus;
  readonly results: readonly BlockResult[];
  readonly difficulty?: Difficulty;
  readonly notes?: string;
}
