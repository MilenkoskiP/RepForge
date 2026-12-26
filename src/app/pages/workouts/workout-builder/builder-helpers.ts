import type { Exercise } from '../../../shared/models/exercise';
import type { ExerciseTask, OutputMetric } from '../../../shared/models/workout';
import type { AmrapMode, BuilderMethod, TaskDraft } from './builder-draft';

export function isPositiveInteger(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value) && value > 0;
}

export function isNonNegativeInteger(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value) && value >= 0;
}

export function isCompatible(
  exercise: Exercise,
  method: BuilderMethod,
  mode: AmrapMode = 'rounds',
): boolean {
  if (method === 'reps' || method === 'hold') {
    return exercise.supportedTargets.includes(method);
  }
  return method === 'amrap' && mode !== 'rounds'
    ? exercise.supportedTargets.includes('reps')
    : exercise.supportedTargets.length > 0;
}

export function normalizeTaskDraft(
  exercise: Exercise,
  draft: TaskDraft,
  allowTimedReps: boolean,
): TaskDraft {
  const target = draft.taskTargetType === 'time' ? 'hold' : 'reps';
  if (
    (draft.taskTargetType === 'timed-reps' && !allowTimedReps) ||
    !exercise.supportedTargets.includes(target)
  ) {
    const type = exercise.supportedTargets.includes('reps') ? 'reps' : 'time';
    return { ...draft, taskTargetType: type, taskAmount: type === 'reps' ? 10 : 30 };
  }
  return draft;
}

type TaskResult =
  | { readonly task: ExerciseTask; readonly error?: never }
  | { readonly task: null; readonly error: string };

// The event handler supplies the identity; this constructor has no random/DOM/storage side effects.
export function createTask(
  exercise: Exercise | undefined,
  draft: TaskDraft,
  allowTimedReps: boolean,
  id: string,
): TaskResult {
  if (!exercise) {
    return { task: null, error: 'Please select an exercise from the list.' };
  }
  const target = draft.taskTargetType === 'time' ? 'hold' : 'reps';
  if (!exercise.supportedTargets.includes(target)) {
    return { task: null, error: 'This exercise does not support the selected target.' };
  }
  if (draft.taskTargetType === 'timed-reps' && !allowTimedReps) {
    return { task: null, error: 'Timed repetitions are available for interval work.' };
  }
  if (!isPositiveInteger(draft.taskAmount)) {
    return { task: null, error: 'The target must be a positive whole number.' };
  }
  return {
    task: {
      exercise: { id, exerciseId: exercise.id },
      amount:
        draft.taskTargetType === 'reps'
          ? { kind: 'reps', reps: draft.taskAmount }
          : { kind: 'time', seconds: draft.taskAmount },
    },
  };
}

export function getExerciseName(exercises: readonly Exercise[], id: string): string {
  return exercises.find((exercise) => exercise.id === id)?.name ?? 'Unknown exercise';
}

export function getTaskTarget(task: ExerciseTask, scoreMetric?: OutputMetric): string {
  switch (task.amount.kind) {
    case 'reps':
      return `${task.amount.reps} repetitions`;
    case 'time':
      return scoreMetric === 'reps'
        ? `${task.amount.seconds} seconds of repetitions`
        : `${task.amount.seconds} seconds`;
    case 'distance':
      return `${task.amount.meters} meters`;
    case 'calories':
      return `${task.amount.calories} calories`;
  }
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (minutes === 0) {
    return `${remainder} seconds`;
  }
  return remainder === 0 ? `${minutes} min` : `${minutes} min ${remainder} sec`;
}
