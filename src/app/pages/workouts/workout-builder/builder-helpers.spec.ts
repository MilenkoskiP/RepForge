import {
  createTask,
  formatDuration,
  getTaskTarget,
  isCompatible,
  isNonNegativeInteger,
  isPositiveInteger,
  normalizeTaskDraft,
} from './builder-helpers';
import { builderExercises } from './builder-test-helpers';
import { initialTaskDraft } from './builder-draft';

describe('builder helpers', () => {
  it.each([null, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid numeric input %s',
    (value) => {
      expect(isPositiveInteger(value)).toBe(false);
      expect(isNonNegativeInteger(value)).toBe(false);
    },
  );
  it('distinguishes zero rest from a positive performance target', () => {
    expect(isNonNegativeInteger(0)).toBe(true);
    expect(isPositiveInteger(0)).toBe(false);
    expect(isPositiveInteger(Number.MAX_SAFE_INTEGER)).toBe(true);
  });
  it('constructs a task deterministically with the supplied identity and never mutates input', () => {
    const draft = Object.freeze({ ...initialTaskDraft(), exerciseId: 'push-up', taskAmount: 12 });
    const expected = {
      task: {
        exercise: { id: 'supplied-id', exerciseId: 'push-up' },
        amount: { kind: 'reps', reps: 12 },
      },
    };
    expect(createTask(builderExercises[0], draft, false, 'supplied-id')).toEqual(expected);
    expect(createTask(builderExercises[0], draft, false, 'supplied-id')).toEqual(expected);
    expect(draft.taskAmount).toBe(12);
  });
  it('rejects missing exercises, incompatible targets and timed reps outside interval work', () => {
    expect(createTask(undefined, initialTaskDraft(), false, 'id').error).toContain(
      'select an exercise',
    );
    expect(createTask(builderExercises[1], initialTaskDraft(), false, 'id').error).toContain(
      'selected target',
    );
    const timed = { ...initialTaskDraft(), taskTargetType: 'timed-reps' as const, taskAmount: 30 };
    expect(createTask(builderExercises[0], timed, false, 'id').error).toContain('interval work');
    expect(createTask(builderExercises[0], timed, true, 'id').task?.amount).toEqual({
      kind: 'time',
      seconds: 30,
    });
  });
  it('normalizes only an incompatible target and preserves valid amounts and selection', () => {
    const timed = { ...initialTaskDraft(), taskTargetType: 'timed-reps' as const, taskAmount: 37 };
    expect(normalizeTaskDraft(builderExercises[0], timed, true)).toBe(timed);
    expect(normalizeTaskDraft(builderExercises[0], timed, false)).toMatchObject({
      taskTargetType: 'reps',
      taskAmount: 10,
    });
    expect(normalizeTaskDraft(builderExercises[1], timed, false)).toMatchObject({
      taskTargetType: 'time',
      taskAmount: 30,
    });
    expect(isCompatible(builderExercises[1], 'hold')).toBe(true);
    expect(isCompatible(builderExercises[1], 'reps')).toBe(false);
    expect(isCompatible(builderExercises[1], 'amrap', 'rounds')).toBe(true);
    expect(isCompatible(builderExercises[1], 'amrap', 'max-output')).toBe(false);
  });
  it.each([
    [30, '30 seconds'],
    [60, '1 min'],
    [75, '1 min 15 sec'],
  ] as const)('formats %s seconds without changing units', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
  it('retains timed-repetition, distance and calorie preview labels', () => {
    const exercise = { id: 'id', exerciseId: 'push-up' };
    expect(getTaskTarget({ exercise, amount: { kind: 'time', seconds: 30 } }, 'reps')).toBe(
      '30 seconds of repetitions',
    );
    expect(getTaskTarget({ exercise, amount: { kind: 'distance', meters: 12.5 } })).toBe(
      '12.5 meters',
    );
    expect(getTaskTarget({ exercise, amount: { kind: 'calories', calories: 8 } })).toBe(
      '8 calories',
    );
  });
});
