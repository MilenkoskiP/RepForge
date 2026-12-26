import type { BlockTimingEvidence, ExerciseResult, SessionStatus } from './session';
import type { OutputMetric, PlannedExercise, WorkAmount, WorkoutBlock } from './workout';
import type { AmrapRoundProgress } from '../services/timed-workout-evidence';

export type RecommendationOutcome = 'increase' | 'maintain' | 'reduce' | 'insufficient-information';
export type ExerciseRole = 'work' | 'recovery';

export type RecommendationReasonCode =
  | 'insufficient-history' | 'partial-session' | 'incompatible-configuration'
  | 'ambiguous-history' | 'ambiguous-association' | 'missing-rating'
  | 'invalid-rating' | 'conflicting-ratings' | 'missing-measurement'
  | 'invalid-measurement' | 'unverified-timing' | 'invalid-configuration'
  | 'unsupported-attempt-count' | 'invalid-timing' | 'schedule-not-followed'
  | 'time-box-mismatch' | 'incomplete-output';

export interface RecommendationReason {
  readonly code: RecommendationReasonCode;
  readonly message: string;
  readonly sessionId?: string;
}

export interface RecommendationTarget {
  readonly description: string;
  readonly amount?: WorkAmount;
  readonly requiredAttempts?: number;
  readonly sets?: number;
  readonly timeBoxSeconds?: number;
  readonly outputMetric?: OutputMetric;
}

// A proposal changes one field only; it is never an instruction to save a workout.
export type SuggestedTarget =
  | { readonly kind: 'amount'; readonly amount: WorkAmount }
  | { readonly kind: 'sets'; readonly sets: number }
  | { readonly kind: 'time-box'; readonly seconds: number };

export interface RecommendationEvidence {
  readonly sessionId: string;
  readonly blockId: string;
  readonly plannedExerciseId: string;
  readonly finishedAt: string;
  readonly status: SessionStatus;
  readonly results: readonly ExerciseResult[];
  // Not expanded when unsupported-attempt-count makes enumeration unreliable.
  readonly expectedAttemptNumbers: readonly number[];
  // Distinct supplied ratings, not independent votes for each recorded attempt.
  readonly recordedRatings: readonly number[];
  readonly difficultyRating?: number;
  readonly allTargetsAchieved?: boolean;
  readonly completedRounds?: number;
  // Context only: the existing field does not verify timed execution/adherence.
  readonly recordedDurationSeconds?: number;
  readonly timing?: BlockTimingEvidence;
  readonly roundProgress?: AmrapRoundProgress;
  readonly taskTargetAchieved?: boolean;
  readonly output?: { readonly metric: OutputMetric; readonly value: number };
}

export interface ExerciseRecommendation {
  readonly workoutId: string;
  readonly workoutName: string;
  readonly blockId: string;
  readonly exercise: PlannedExercise;
  readonly method: WorkoutBlock['kind'];
  readonly amrapMode?: Extract<WorkoutBlock, { kind: 'amrap' }>['mode'];
  readonly role: ExerciseRole;
  readonly currentBlock: WorkoutBlock;
  readonly currentTarget: RecommendationTarget;
  readonly previous?: RecommendationEvidence;
  readonly latest?: RecommendationEvidence;
  readonly outcome: RecommendationOutcome;
  readonly suggestedTarget?: SuggestedTarget;
  readonly explanation: string;
  readonly reasons: readonly RecommendationReason[];
}
