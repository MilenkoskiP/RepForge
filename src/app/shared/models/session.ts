import type { Workout } from './workout';

export type Difficulty = 'easy' | 'moderate' | 'hard' | 'very-hard';
export type SessionStatus = 'completed' | 'partial';

// Optional reports supplied by the user; the app does not measure block timing.
export type BlockTimingEvidence =
  | { readonly kind: 'emom'; readonly source: 'user-reported'; readonly allScheduledMinutesFollowed: boolean }
  | { readonly kind: 'amrap'; readonly source: 'user-reported'; readonly elapsedSeconds: number; readonly outputComplete: boolean };

export interface ExerciseResult {
  readonly plannedExerciseId: string;
  readonly attempt: number;
  readonly reps?: number;
  readonly seconds?: number;
  readonly distanceMeters?: number;
  readonly calories?: number;
  readonly difficulty?: Difficulty;
  // One exercise/block rating, repeated on its recorded attempts for compatibility.
  // Future recommendations must count the group once, not each attempt.
  readonly difficultyRating?: number;
  readonly notes?: string;
}

export interface BlockResult {
  readonly blockId: string;
  readonly timing?: BlockTimingEvidence;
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
  readonly difficultyRating?: number;
  readonly notes?: string;
}

export interface ExerciseFeedback {
  readonly blockId: string;
  readonly plannedExerciseId: string;
  readonly difficultyRating?: number;
}

export interface SessionFeedback {
  readonly exercises?: readonly ExerciseFeedback[];
  readonly blockTiming?: readonly BlockTimingFeedback[];
  readonly difficultyRating?: number;
  readonly notes?: string;
}

export interface BlockTimingFeedback {
  readonly blockId: string;
  // An explicit feedback entry without timing clears a previous report.
  readonly timing?: BlockTimingEvidence;
}
