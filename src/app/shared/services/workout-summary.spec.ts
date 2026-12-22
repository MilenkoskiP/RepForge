import { isDifficultyRating, summarizeBlock } from './workout-summary';
import { repsBlock } from './service-test-helpers';
import type { WorkoutBlock } from '../models/workout';

describe('Workout summary', () => {
  it.each([1, 2, 5, 9, 10])('accepts integer rating %s', value => {
    expect(isDifficultyRating(value)).toBe(true);
  });
  it.each([0, 11, -1, 2.5, NaN, Infinity, '5', '', null, undefined, true, {}, []])('rejects invalid rating %s', value => {
    expect(isDifficultyRating(value)).toBe(false);
  });

  it('uses existing targets and attempts without mutating or fabricating results', () => {
    const result = { blockId: repsBlock.id, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: 10 }] };
    const before = structuredClone(result);
    expect(summarizeBlock(repsBlock)[0]).toMatchObject({ results: [], achievement: 'Not recorded', canRate: false });
    const summary = summarizeBlock(repsBlock, result)[0];
    expect(summary.target).toBe('2 sets × 10 reps');
    expect(summary.results).toEqual(result.exercises);
    expect(summary.results[0]).toBe(result.exercises[0]);
    expect(summary.achievement).toBe('Target not achieved');
    expect(result).toEqual(before);
    expect(summarizeBlock(repsBlock, { ...result, exercises: [result.exercises[0], { ...result.exercises[0], attempt: 2 }] })[0].achievement).toBe('Target achieved');
  });

  it('distinguishes missing measurements, zero performance and ambiguous legacy planned IDs', () => {
    const empty = { plannedExerciseId: 'planned-push', attempt: 1 };
    expect(summarizeBlock(repsBlock, { blockId: repsBlock.id, exercises: [empty] })[0])
      .toMatchObject({ achievement: 'Not enough information', canRate: false });
    expect(summarizeBlock(repsBlock, { blockId: repsBlock.id, exercises: [{ ...empty, reps: 0 }] })[0])
      .toMatchObject({ achievement: 'Target not achieved', canRate: true });
    const task = { exercise: repsBlock.exercise, amount: { kind: 'reps' as const, reps: 10 } };
    const ambiguous: WorkoutBlock = { id: 'i', kind: 'interval', rounds: 1, stations: [
      { work: task, recovery: { kind: 'active', task } }
    ] };
    expect(summarizeBlock(ambiguous, { blockId: 'i', exercises: [{ ...empty, reps: 10 }] })
      .every(entry => !entry.canRate && entry.achievement === 'Not enough information')).toBe(true);
  });

  it('summarizes all methods and AMRAP modes with applicable units and original order', () => {
    const exercise = { id: 'p', exerciseId: 'test' };
    const task = { exercise, amount: { kind: 'reps' as const, reps: 5 } };
    const blocks: readonly WorkoutBlock[] = [
      { id: 'h', kind: 'hold', exercise, sets: 2, seconds: 30 },
      { id: 'e', kind: 'emom', minutes: 3, minutePattern: [{ tasks: [task] }] },
      { id: 'a', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task] },
      { id: 'o', kind: 'amrap', mode: 'max-output', seconds: 60, metric: 'calories', exercise },
      { id: 's', kind: 'amrap', mode: 'max-reps-sets', sets: 3, exercise },
      { id: 'c', kind: 'circuit', rounds: 2, tasks: [task] },
      { id: 'd', kind: 'duration', exercise, target: { kind: 'distance', meters: 100 } },
      { id: 't', kind: 'duration', exercise, execution: 'hold', target: { kind: 'time', seconds: 20 } },
      { id: 'i', kind: 'interval', rounds: 2, stations: [{ work: task, recovery: { kind: 'active', task: {
        exercise: { id: 'recovery', exerciseId: 'test' }, amount: { kind: 'time', seconds: 10 }
      } } }] }
    ];
    const texts = blocks.map(block => summarizeBlock(block)[0].target);
    expect(texts).toEqual(['2 sets × 30 sec', '3 min EMOM · 3 scheduled minutes × 5 reps',
      'As many rounds as possible in 60 sec · 5 reps per round', 'Maximum calories in 60 sec',
      '3 sets · maximum repetitions per set', '2 rounds × 5 reps', '100 m', '20 sec', '2 rounds × 5 reps']);
    expect(summarizeBlock(blocks[8]).map(entry => entry.role)).toEqual(['work', 'recovery']);
    for (const block of blocks.filter(item => item.kind === 'amrap')) {
      expect(summarizeBlock(block, { blockId: block.id, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 5 }] })[0].achievement).toBe('Open target');
    }
  });

  it('checks hold, duration, interval and circuit amounts without mixing output scores and time', () => {
    const exercise = { id: 'p', exerciseId: 'test' };
    const timeTask = { exercise, amount: { kind: 'time' as const, seconds: 20 } };
    const blocks: readonly WorkoutBlock[] = [
      { id: 'h', kind: 'hold', sets: 1, seconds: 20, exercise },
      { id: 'd', kind: 'duration', target: { kind: 'time', seconds: 20 }, exercise, execution: 'reps' },
      { id: 'i', kind: 'interval', rounds: 1, stations: [{ work: timeTask, recovery: { kind: 'rest', seconds: 10 }, scoreMetric: 'reps' }] },
      { id: 'c', kind: 'circuit', rounds: 1, tasks: [timeTask] }
    ];
    for (const block of blocks) {
      const entry = { plannedExerciseId: 'p', attempt: 1, seconds: 20, reps: 0 };
      expect(summarizeBlock(block, { blockId: block.id, exercises: [entry] })[0].achievement).toBe('Target achieved');
      expect(summarizeBlock(block, { blockId: block.id, exercises: [{ ...entry, seconds: 10, reps: 100 }] })[0].achievement).toBe('Target not achieved');
      expect(summarizeBlock(block, { blockId: block.id, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 100 }] })[0].achievement).toBe('Not enough information');
    }
    const distance: WorkoutBlock = { id: 'distance', kind: 'duration', exercise, target: { kind: 'distance', meters: 100 } };
    expect(summarizeBlock(distance, { blockId: 'distance', exercises: [{ plannedExerciseId: 'p', attempt: 1, distanceMeters: 100 }] })[0].achievement).toBe('Target achieved');
  });

  it('counts only scheduled appearances in an EMOM ending part way through its pattern', () => {
    const first = { exercise: { id: 'first', exerciseId: 'test' }, amount: { kind: 'reps' as const, reps: 5 } };
    const second = { ...first, exercise: { ...first.exercise, id: 'second' } };
    const block: WorkoutBlock = { id: 'emom', kind: 'emom', minutes: 3, minutePattern: [{ tasks: [first] }, { tasks: [second] }] };
    const summary = summarizeBlock(block, { blockId: 'emom', exercises: [
      { plannedExerciseId: 'first', attempt: 1, reps: 5 },
      { plannedExerciseId: 'second', attempt: 2, reps: 5 },
      { plannedExerciseId: 'first', attempt: 3, reps: 5 }
    ] });
    expect(summary.map(entry => entry.attempts)).toEqual([2, 1]);
    expect(summary.map(entry => entry.achievement)).toEqual(['Target achieved', 'Target achieved']);
  });
});
