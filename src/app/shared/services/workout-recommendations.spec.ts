import type { ExerciseRecommendation, RecommendationReasonCode } from '../models/recommendation';
import type { BlockResult, ExerciseResult, WorkoutSession } from '../models/session';
import type { ExerciseTask, WorkAmount, WorkoutBlock } from '../models/workout';
import { repsBlock, sessionFixture, workoutFixture } from './service-test-helpers';
import { recommendWorkout } from './workout-recommendations';

const planned = (id = 'p') => ({ id, exerciseId: 'synthetic-move' });
const task = (id: string, amount: WorkAmount = { kind: 'reps', reps: 10 }): ExerciseTask => ({ exercise: planned(id), amount });
const record = (id: string, attempt: number, rating: number | undefined = 3, performance: Partial<ExerciseResult> = { reps: 10 }): ExerciseResult =>
  ({ plannedExerciseId: id, attempt, ...performance, difficultyRating: rating });

function history(blocks: readonly WorkoutBlock[] = [repsBlock], results: readonly BlockResult[] = [{
  blockId: repsBlock.id, exercises: [record('planned-push', 1), record('planned-push', 2)]
}]): readonly WorkoutSession[] {
  return [1, 2].map(day => sessionFixture({
    id: `session-${day}`, plannedWorkout: workoutFixture(blocks), results: structuredClone(results),
    startedAt: `2026-12-0${day}T10:00:00.000Z`, finishedAt: `2026-12-0${day}T10:10:00.000Z`
  }));
}

function withRatings(sessions: readonly WorkoutSession[], previous: number | undefined, latest = previous): readonly WorkoutSession[] {
  return sessions.map((session, index) => ({ ...session, results: session.results.map(block => ({
    ...block, exercises: block.exercises.map(result => ({ ...result, difficultyRating: index === 0 ? previous : latest }))
  })) }));
}

function withReps(sessions: readonly WorkoutSession[], outputs: readonly (readonly number[])[]): readonly WorkoutSession[] {
  return sessions.map((session, index) => ({ ...session, results: session.results.map(block => ({
    ...block, exercises: block.exercises.map((result, attempt) => ({ ...result, reps: outputs[index][attempt] }))
  })) }));
}

function first(sessions = history(), blocks: readonly WorkoutBlock[] = [repsBlock]): ExerciseRecommendation {
  const result = recommendWorkout(workoutFixture(blocks), sessions)[0];
  expect(result).toBeDefined();
  return result;
}

function insufficient(result: ExerciseRecommendation, code: RecommendationReasonCode): void {
  expect(result.outcome).toBe('insufficient-information');
  expect(result.reasons.some(reason => reason.code === code)).toBe(true);
  expect(result.suggestedTarget).toBeUndefined();
  expect(result.explanation).toContain(result.reasons.find(reason => reason.code === code)?.message);
}

describe('Fixed-target recommendations', () => {
  it('increases one target with structured identities, deduplicated feedback and evidence-based explanation', () => {
    const result = first(withRatings(history(), 3, 4));
    expect(result).toMatchObject({
      workoutId: 'test-workout', blockId: 'reps-block', method: 'reps', role: 'work',
      exercise: repsBlock.exercise, outcome: 'increase', reasons: [], currentBlock: repsBlock,
      currentTarget: { amount: { kind: 'reps', reps: 10 }, requiredAttempts: 2 },
      suggestedTarget: { kind: 'amount', amount: { kind: 'reps', reps: 11 } },
      previous: { sessionId: 'session-1', difficultyRating: 3, recordedRatings: [3], allTargetsAchieved: true },
      latest: { sessionId: 'session-2', difficultyRating: 4, recordedRatings: [4], allTargetsAchieved: true }
    });
    for (const text of ['2 sets', '10 reps', 'session-1', '2026-12-01', '3/10', '4/10', '11 reps', 'every required target']) {
      expect(result.explanation).toContain(text);
    }
  });

  it.each([
    [1, 1, 'increase'], [4, 4, 'increase'], [4, 5, 'maintain'], [5, 5, 'maintain'],
    [8, 8, 'maintain'], [9, 9, 'maintain'], [10, 10, 'maintain'], [1, 10, 'maintain']
  ])('classifies achieved targets rated %s and %s as %s', (previous, latest, outcome) => {
    expect(first(withRatings(history(), previous, latest)).outcome).toBe(outcome);
  });

  it.each([[9, 9, 'reduce'], [9, 10, 'reduce'], [10, 10, 'reduce'], [8, 9, 'maintain'], [4, 4, 'maintain'], [1, 10, 'maintain']])(
    'classifies measured misses rated %s and %s as %s', (previous, latest, outcome) => {
      const result = first(withRatings(withReps(history(), [[10, 9], [8, 10]]), previous, latest));
      expect(result.outcome).toBe(outcome);
      if (outcome === 'reduce') {
        expect(result.suggestedTarget).toEqual({ kind: 'amount', amount: { kind: 'reps', reps: 9 } });
        expect(result.explanation).toContain('measured performance below');
        expect(result.explanation).toContain('9 reps');
      }
    }
  );

  it('maintains with mixed achievement and does not offset a weak attempt with a strong one', () => {
    const mixed = first(withRatings(withReps(history(), [[100, 9], [10, 10]]), 9));
    expect(mixed.outcome).toBe('maintain');
    expect(mixed.previous?.allTargetsAchieved).toBe(false);
    expect(mixed.explanation).toContain('mixed');
    expect(first(withReps(history(), [[100, 9], [10, 10]])).outcome).toBe('maintain');
  });

  it.each([0, -1, 11, 2.5, NaN, Infinity])('rejects invalid exercise difficulty %s', rating => {
    insufficient(first(withRatings(history(), rating)), 'invalid-rating');
  });

  it('never substitutes overall or legacy categorical difficulty for missing numerical exercise feedback', () => {
    const sessions = withRatings(history(), undefined).map(session => ({
      ...session, difficultyRating: 2, difficulty: 'easy' as const,
      results: session.results.map(block => ({ ...block, exercises: block.exercises.map(result => ({ ...result, difficulty: 'easy' as const })) }))
    }));
    const result = first(sessions);
    insufficient(result, 'missing-rating');
    expect(result.latest?.allTargetsAchieved).toBe(true);
    expect(sessions[0].results[0].exercises[0].difficulty).toBe('easy');
  });

  it('uses one supplied group rating, without requiring duplicated copies on every attempt', () => {
    const sessions = history().map(session => ({ ...session, results: [{ blockId: repsBlock.id, exercises: [
      record('planned-push', 1, 4), { ...record('planned-push', 2), difficultyRating: undefined }
    ] }] }));
    expect(first(sessions).outcome).toBe('increase');
    expect(first(sessions).latest?.recordedRatings).toEqual([4]);
  });

  it('detects conflicting numerical ratings rather than averaging them', () => {
    const sessions = history().map(session => ({ ...session, results: [{ blockId: repsBlock.id, exercises: [
      record('planned-push', 1, 3), record('planned-push', 2, 9)
    ] }] }));
    const result = first(sessions);
    insufficient(result, 'conflicting-ratings');
    expect(result.latest?.difficultyRating).toBeUndefined();
    expect(result.latest?.recordedRatings).toEqual([3, 9]);
  });

  it.each([0, 1])('requires two sessions when %s are available', count => {
    insufficient(first(history().slice(0, count)), 'insufficient-history');
  });

  it('does not skip a latest partial session, even if the target exercise was unrecorded', () => {
    const sessions = [...history(), { ...history()[1], id: 'partial', status: 'partial' as const,
      finishedAt: '2026-12-03T10:10:00.000Z', results: [] }];
    const result = first(sessions);
    insufficient(result, 'partial-session');
    expect(result.latest?.sessionId).toBe('partial');
    expect(result.previous?.sessionId).toBe('session-2');
  });

  it('does not skip an unrated latest or previous session for older rated sessions', () => {
    for (const index of [1, 2]) {
      const sessions = [...history(), { ...history()[1], id: 'third', finishedAt: '2026-12-03T10:10:00.000Z' }]
        .map((session, position) => position === index ? withRatings([session], undefined)[0] : session);
      insufficient(first(sessions), 'missing-rating');
    }
  });

  it('treats missing attempts and wrong primary metrics as insufficient, not measured misses', () => {
    for (const exercises of [
      [record('planned-push', 1, 10)],
      [record('planned-push', 1, 10), record('planned-push', 2, 10, { seconds: 10 })], []
    ]) {
      insufficient(first(history([repsBlock], [{ blockId: repsBlock.id, exercises }])), 'missing-measurement');
    }
  });

  it('accepts zero as measured output in both required attempts', () => {
    const result = first(withRatings(withReps(history(), [[0, 0], [0, 0]]), 10));
    expect(result.outcome).toBe('reduce');
    expect(result.latest?.allTargetsAchieved).toBe(false);
    expect(result.explanation).toContain('attempt 1: 0');
  });

  it.each([-1, NaN, Infinity])('rejects invalid required performance %s', value => {
    insufficient(first(withReps(history(), [[value, 10], [10, 10]])), 'invalid-measurement');
  });

  it.each([[1, 1], [1, 3], [0, 2], [1, 2.5], [1, 2, 3]])('rejects duplicate, unexpected or invalid attempt associations %s', (...attempts) => {
    const exercises = attempts.map(attempt => record('planned-push', attempt));
    insufficient(first(history([repsBlock], [{ blockId: repsBlock.id, exercises }])), 'ambiguous-association');
  });

  it('rejects duplicate block results and duplicate block definitions', () => {
    const sessions = history();
    insufficient(first(sessions.map(session => ({ ...session, results: [...session.results, session.results[0]] }))), 'ambiguous-association');
    insufficient(first(sessions, [repsBlock, repsBlock]), 'invalid-configuration');
  });

  it('handles invalid numerical workout configurations without attempting to expand their schedules', () => {
    const invalid = { ...repsBlock, sets: Infinity };
    insufficient(first(history([invalid]), [invalid]), 'invalid-configuration');
    insufficient(first(history(), [{ ...repsBlock, reps: 0 }]), 'invalid-configuration');
  });

  it('does not recommend an invalid integer target beyond the safe numerical range', () => {
    const block = { ...repsBlock, reps: Number.MAX_SAFE_INTEGER };
    const result = first(withReps(history([block]), [
      [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]
    ]), [block]);
    expect(result.outcome).toBe('maintain');
    expect(result.suggestedTarget).toBeUndefined();
  });

  it('rejects ambiguous planned exercise IDs within the same block', () => {
    const block: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 1, tasks: [task('p'), task('p')] };
    const results = [{ blockId: 'c', exercises: [record('p', 1), record('p', 2)] }];
    for (const result of recommendWorkout(workoutFixture([block]), history([block], results))) {
      insufficient(result, 'ambiguous-association');
    }
  });

  it('establishes a fresh baseline after changing targets and never skips incompatible recent history', () => {
    const changed = { ...repsBlock, reps: 11 };
    const old = history();
    insufficient(first(old, [changed]), 'incompatible-configuration');
    const newSession = { ...history([changed])[1], id: 'new', finishedAt: '2026-12-03T10:10:00.000Z' };
    insufficient(first([...old, newSession], [changed]), 'incompatible-configuration');
    insufficient(first([...old, newSession]), 'incompatible-configuration');
    const secondNew = { ...newSession, id: 'newer', finishedAt: '2026-12-04T10:10:00.000Z' };
    expect(first([...old, newSession, secondNew], [changed]).outcome).toBe('maintain');
  });

  it.each([
    { ...repsBlock, sets: 3 }, { ...repsBlock, restSeconds: 20 },
    { ...repsBlock, exercise: { ...repsBlock.exercise, exerciseId: 'another-move' } },
    { ...repsBlock, exercise: { ...repsBlock.exercise, additionalEquipment: ['band'] } },
    { ...repsBlock, exercise: { ...repsBlock.exercise, tempo: '3-1-1' } },
    { ...repsBlock, exercise: { ...repsBlock.exercise, intensity: 'vigorous' as const } },
    { id: repsBlock.id, kind: 'hold' as const, exercise: repsBlock.exercise, sets: 2, seconds: 10 }
  ])('rejects a changed configuration %#', changed => {
    insufficient(first(history(), [changed]), 'incompatible-configuration');
  });

  it('rejects changes to workout block order and composition', () => {
    const other = { ...repsBlock, id: 'other' };
    insufficient(first(history([repsBlock, other]), [other, repsBlock]), 'incompatible-configuration');
    insufficient(first(history([repsBlock, other])), 'incompatible-configuration');
  });

  it('ignores unrelated workout histories and descriptive edits, and sorts independent of array order', () => {
    const other = { ...history()[1], id: 'other', plannedWorkout: { ...workoutFixture(), id: 'other' }, status: 'partial' as const };
    const workout = { ...workoutFixture(), name: 'Renamed', description: 'Edited description' };
    const result = recommendWorkout(workout, [other, ...[...history()].reverse()])[0];
    expect(result.outcome).toBe('increase');
    expect(result.latest?.sessionId).toBe('session-2');
    expect(result.workoutName).toBe('Renamed');
  });

  it('rejects duplicate identities, invalid dates and tied completion times rather than guessing chronology', () => {
    const [previous, latest] = history();
    for (const sessions of [[previous, { ...latest, id: previous.id }], [previous, { ...latest, finishedAt: 'bad' }],
      [previous, { ...latest, finishedAt: previous.finishedAt }],
      [previous, { ...previous, id: 'tie-at-cutoff' }, latest]]) {
      insufficient(first(sessions), 'ambiguous-history');
    }
  });

  it('does not mutate inputs and produces deterministic output from frozen synthetic data', () => {
    const workout = workoutFixture();
    const sessions = history();
    const before = JSON.stringify({ workout, sessions });
    const freeze = (value: unknown): void => {
      if (value !== null && typeof value === 'object') {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
      }
    };
    freeze(workout); freeze(sessions);
    expect(recommendWorkout(workout, sessions)).toEqual(recommendWorkout(workout, [...sessions].reverse()));
    expect(JSON.stringify({ workout, sessions })).toBe(before);
  });
});

describe('Method-specific recommendations', () => {
  it.each([
    [{ kind: 'time', seconds: 20 }, { kind: 'time', seconds: 25 }, { kind: 'time', seconds: 15 }, { seconds: 20 }, { seconds: 19 }],
    [{ kind: 'distance', meters: 100 }, { kind: 'distance', meters: 110 }, { kind: 'distance', meters: 90 }, { distanceMeters: 100 }, { distanceMeters: 99 }]
  ] as const)('adjusts duration primary targets without using secondary repetitions: %s', (target, increased, reduced, achieved, missed) => {
    const block: WorkoutBlock = { id: 'd', kind: 'duration', exercise: planned(), target, execution: 'reps' };
    const data = (performance: Partial<ExerciseResult>) => history([block], [{ blockId: 'd', exercises: [record('p', 1, 3, { ...performance, reps: 100 })] }]);
    expect(first(data(achieved), [block]).suggestedTarget).toEqual({ kind: 'amount', amount: increased });
    expect(first(withRatings(data(missed), 9), [block]).suggestedTarget).toEqual({ kind: 'amount', amount: reduced });
    insufficient(first(data({ reps: 100 }), [block]), 'missing-measurement');
  });

  it('adjusts holds in five-second steps while retaining required sets and rest', () => {
    const block: WorkoutBlock = { id: 'h', kind: 'hold', exercise: planned(), sets: 2, seconds: 20, restSeconds: 30 };
    const data = history([block], [{ blockId: 'h', exercises: [record('p', 1, 4, { seconds: 20 }), record('p', 2, 4, { seconds: 20 })] }]);
    const result = first(data, [block]);
    expect(result.suggestedTarget).toEqual({ kind: 'amount', amount: { kind: 'time', seconds: 25 } });
    expect(result.currentBlock).toEqual(block);
    const missed = data.map(session => ({ ...session, results: [{ blockId: 'h', exercises: [record('p', 1, 10, { seconds: 19 }), record('p', 2, 10, { seconds: 20 })] }] }));
    expect(first(missed, [block]).suggestedTarget).toEqual({ kind: 'amount', amount: { kind: 'time', seconds: 15 } });
  });

  it('aligns circuit attempts by block-wide numbering and changes only the relevant task amount', () => {
    const block: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 2, tasks: [task('a'), task('b', { kind: 'calories', calories: 5 })], restBetweenRoundsSeconds: 30 };
    const results = [{ blockId: 'c', exercises: [record('a', 1), record('b', 2, 9, { calories: 4 }), record('a', 3), record('b', 4, 9, { calories: 5 })] }];
    const [a, b] = recommendWorkout(workoutFixture([block]), history([block], results));
    expect(a).toMatchObject({ outcome: 'increase', latest: { expectedAttemptNumbers: [1, 3] }, suggestedTarget: { amount: { kind: 'reps', reps: 11 } } });
    expect(b).toMatchObject({ outcome: 'reduce', latest: { expectedAttemptNumbers: [2, 4] }, suggestedTarget: { amount: { kind: 'calories', calories: 4 } } });
    const wrong = history([block], [{ blockId: 'c', exercises: [record('a', 1), record('b', 2, 4, { calories: 5 }), record('a', 2), record('b', 4, 4, { calories: 5 })] }]);
    insufficient(first(wrong, [block]), 'ambiguous-association');
  });

  it('keeps interval work and active recovery ratings, targets and scheduled attempts distinct', () => {
    const block: WorkoutBlock = { id: 'i', kind: 'interval', rounds: 2, stations: [{
      work: task('work', { kind: 'time', seconds: 20 }), scoreMetric: 'reps',
      recovery: { kind: 'active', task: task('recovery', { kind: 'distance', meters: 100 }) }
    }] };
    const sessions = history([block], [{ blockId: 'i', exercises: [
      record('work', 1, 10, { seconds: 19, reps: 100 }), record('recovery', 2, 2, { distanceMeters: 100 }),
      record('work', 3, 10, { seconds: 20, reps: 100 }), record('recovery', 4, 2, { distanceMeters: 100 })
    ] }]);
    const [work, recovery] = recommendWorkout(workoutFixture([block]), sessions);
    expect(work).toMatchObject({ role: 'work', outcome: 'reduce', suggestedTarget: { amount: { kind: 'time', seconds: 15 } }, latest: { recordedRatings: [10], expectedAttemptNumbers: [1, 3] } });
    expect(recovery).toMatchObject({ role: 'recovery', outcome: 'increase', suggestedTarget: { amount: { kind: 'distance', meters: 110 } }, latest: { recordedRatings: [2], expectedAttemptNumbers: [2, 4] } });
  });

  it('rejects an interval sharing the same planned ID between work and recovery', () => {
    const block: WorkoutBlock = { id: 'i', kind: 'interval', rounds: 1, stations: [{ work: task('p'), recovery: { kind: 'active', task: task('p') } }] };
    insufficient(first(history([block], [{ blockId: 'i', exercises: [record('p', 1), record('p', 2)] }]), [block]), 'ambiguous-association');
  });

  it('separates repeated planned and catalog exercises across blocks, including group ratings', () => {
    const other = { ...repsBlock, id: 'other' };
    const sessions = history([repsBlock, other], [
      { blockId: repsBlock.id, exercises: [record('planned-push', 1, 3), record('planned-push', 2, 3)] },
      { blockId: other.id, exercises: [record('planned-push', 1, 10, { reps: 9 }), record('planned-push', 2, 10)] }
    ]);
    const results = recommendWorkout(workoutFixture([repsBlock, other]), sessions);
    expect(results.map(result => result.outcome)).toEqual(['increase', 'reduce']);
    expect(results.map(result => result.latest?.blockId)).toEqual(['reps-block', 'other']);
  });

  it.each([
    { kind: 'reps', reps: 1 }, { kind: 'time', seconds: 1 }, { kind: 'distance', meters: 1 }, { kind: 'calories', calories: 1 },
    { kind: 'distance', meters: 0.5 }, { kind: 'calories', calories: 0.5 }
  ] satisfies readonly WorkAmount[])('maintains when %s cannot be reduced further', amount => {
    const block: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 1, tasks: [task('p', amount)] };
    const result = first(history([block], [{ blockId: 'c', exercises: [record('p', 1, 10, { reps: 0, seconds: 0, distanceMeters: 0, calories: 0 })] }]), [block]);
    expect(result.outcome).toBe('maintain');
    expect(result.suggestedTarget).toBeUndefined();
    expect(result.explanation).toContain('cannot validly decrease');
  });

  it('clamps reductions to a positive minimum without reversing the direction', () => {
    const block: WorkoutBlock = { id: 'h', kind: 'hold', exercise: planned(), sets: 1, seconds: 3 };
    const result = first(history([block], [{ blockId: 'h', exercises: [record('p', 1, 9, { seconds: 0 })] }]), [block]);
    expect(result).toMatchObject({ outcome: 'reduce', suggestedTarget: { amount: { kind: 'time', seconds: 1 } } });
  });
});

describe('Timed-method limitations and configuration comparison', () => {
  const emom: WorkoutBlock = { id: 'e', kind: 'emom', minutes: 3, minutePattern: [{ tasks: [task('a')] }, { tasks: [task('b')] }] };
  const rounds: WorkoutBlock = { id: 'a', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task('a'), task('b')] };
  const output = (metric: 'reps' | 'distance' | 'calories'): Extract<WorkoutBlock, { mode: 'max-output' }> => ({ id: 'o', kind: 'amrap', mode: 'max-output', seconds: 60, exercise: planned(), metric });

  it('counts scheduled EMOM appearances but never equates recorded amounts with minute adherence', () => {
    const sessions = history([emom], [{ blockId: 'e', durationSeconds: 180, exercises: [record('a', 1), record('b', 2), record('a', 3)] }]);
    const [a, b] = recommendWorkout(workoutFixture([emom]), sessions);
    insufficient(a, 'unverified-timing');
    insufficient(b, 'unverified-timing');
    expect(a.latest?.expectedAttemptNumbers).toEqual([1, 3]);
    expect(b.latest?.expectedAttemptNumbers).toEqual([2]);
  });

  it('preserves recorded full AMRAP rounds and incomplete attempts without inventing elapsed execution', () => {
    const sessions = history([rounds], [{ blockId: 'a', completedRounds: 1, durationSeconds: 60,
      exercises: [record('a', 1), record('b', 2), record('a', 3)] }]);
    const [a, b] = recommendWorkout(workoutFixture([rounds]), sessions);
    insufficient(a, 'unverified-timing');
    expect(a.latest?.completedRounds).toBe(1);
    expect(b.latest?.results).toHaveLength(1);
    expect(a.suggestedTarget).toBeUndefined();
    expect(a.explanation).toContain('incomplete task attempts');
  });

  it.each(['reps', 'distance', 'calories'] as const)('does not invent a fixed %s target for timed maximum output', metric => {
    const block = output(metric);
    const result = first(history([block], [{ blockId: 'o', durationSeconds: 60, exercises: [record('p', 1, 2, { reps: 10, distanceMeters: 100, calories: 15 })] }]), [block]);
    insufficient(result, 'unverified-timing');
    expect(result.currentTarget.amount).toBeUndefined();
    expect(result.currentTarget).toMatchObject({ timeBoxSeconds: 60, outputMetric: metric });
  });

  it('detects changed AMRAP modes, time boxes and output units', () => {
    const original = output('reps');
    const sessions = history([original], [{ blockId: 'o', exercises: [record('p', 1)] }]);
    for (const changed of [output('distance'), { ...original, seconds: 120 },
      { id: 'o', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task('p')] },
      { id: 'o', kind: 'amrap', mode: 'max-reps-sets', exercise: planned(), sets: 1 }] satisfies readonly WorkoutBlock[]) {
      insufficient(first(sessions, [changed]), 'incompatible-configuration');
    }
  });

  it('detects changed task order, task amount units, composition, rest, recovery and execution modes', () => {
    const circuit: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 2, tasks: [task('a'), task('b')] };
    const interval: WorkoutBlock = { id: 'i', kind: 'interval', rounds: 1, stations: [{ work: task('a'), recovery: { kind: 'rest', seconds: 10 } }] };
    const duration: WorkoutBlock = { id: 'd', kind: 'duration', exercise: planned(), target: { kind: 'time', seconds: 20 } };
    const changes: readonly [WorkoutBlock, WorkoutBlock][] = [
      [circuit, { ...circuit, tasks: [...circuit.tasks].reverse() }],
      [circuit, { ...circuit, tasks: [task('a', { kind: 'calories', calories: 10 }), task('b')] }],
      [circuit, { ...circuit, tasks: [task('a')] }], [circuit, { ...circuit, rounds: 3 }],
      [circuit, { ...circuit, restBetweenRoundsSeconds: 10 }], [circuit, { ...circuit, restBetweenExercisesSeconds: 10 }],
      [interval, { ...interval, stations: [{ work: task('a'), recovery: { kind: 'rest', seconds: 20 } }] }],
      [interval, { ...interval, stations: [{ work: task('a'), recovery: { kind: 'active', task: task('b') } }] }],
      [interval, { ...interval, stations: [{ ...interval.stations[0], scoreMetric: 'calories' }] }],
      [duration, { ...duration, execution: 'reps' }], [emom, { ...emom, minutePattern: [...emom.minutePattern].reverse() }],
      [rounds, { ...rounds, seconds: 120 }]
    ];
    for (const [original, changed] of changes) {
      insufficient(first(history([original], [{ blockId: original.id, exercises: [] }]), [changed]), 'incompatible-configuration');
    }
  });

  it('compares equivalent object property orders and equipment ordering without mutating either', () => {
    const block: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 1, tasks: [task('p', { kind: 'distance', meters: 100 })] };
    const reordered: WorkoutBlock = { ...block, tasks: [{ exercise: { ...planned(), additionalEquipment: [] }, amount: { meters: 100, kind: 'distance' } }] };
    expect(first(history([block], [{ blockId: 'c', exercises: [record('p', 1, 4, { distanceMeters: 100 })] }]), [reordered]).outcome).toBe('increase');
    const equipped = { ...repsBlock, exercise: { ...repsBlock.exercise, additionalEquipment: ['band', 'bar'] } };
    const swapped = { ...equipped, exercise: { ...equipped.exercise, additionalEquipment: ['bar', 'band'] } };
    expect(first(history([equipped]), [swapped]).outcome).toBe('increase');
    expect(equipped.exercise.additionalEquipment).toEqual(['band', 'bar']);
  });
});

describe('Open-output maximum repetitions per set', () => {
  const block: WorkoutBlock = { id: 's', kind: 'amrap', mode: 'max-reps-sets', exercise: planned(), sets: 2, restSeconds: 30 };
  const sessions = () => history([block], [{ blockId: 's', exercises: [record('p', 1), record('p', 2)] }]);

  it.each([[[10, 10], [10, 10]], [[10, 10], [12, 11]], [[0, 0], [0, 1]]])('increases sets only when every aligned output is maintained: %s', (before, after) => {
    const result = first(withReps(sessions(), [before, after]), [block]);
    expect(result).toMatchObject({ outcome: 'increase', amrapMode: 'max-reps-sets', suggestedTarget: { kind: 'sets', sets: 3 } });
    expect(result.currentTarget.amount).toBeUndefined();
    expect(result.explanation).toContain('new comparison baseline');
  });

  it('does not allow a combined total to conceal a declining individual set', () => {
    const result = first(withReps(sessions(), [[10, 10], [20, 9]]), [block]);
    expect(result.outcome).toBe('maintain');
    const reduction = first(withRatings(withReps(sessions(), [[10, 10], [20, 9]]), 9, 10), [block]);
    expect(reduction).toMatchObject({ outcome: 'reduce', suggestedTarget: { kind: 'sets', sets: 1 } });
    expect(reduction.explanation).toContain('set 2 declined by at least 10% (10 to 9 reps)');
  });

  it.each([[[100, 100], [100, 91], 'maintain'], [[100, 100], [100, 90], 'reduce'], [[10, 10], [10, 0], 'reduce']])(
    'respects the ten-percent decline boundary: %s to %s', (before, after, outcome) => {
      expect(first(withRatings(withReps(sessions(), [before, after]), 10), [block]).outcome).toBe(outcome);
    }
  );

  it('never calculates a percentage decline from zero', () => {
    const result = first(withRatings(withReps(sessions(), [[0, 0], [0, 0]]), 10), [block]);
    expect(result.outcome).toBe('maintain');
    expect(result.explanation).toContain('zero previous output');
    expect(result.explanation).not.toMatch(/NaN|Infinity/);
  });

  it.each([1, 4, 5, 9, 10])('maintains when both sessions contain only measured zeros with difficulty %s', rating => {
    const result = first(withRatings(withReps(sessions(), [[0, 0], [0, 0]]), rating), [block]);
    expect(result.outcome).toBe('maintain');
    expect(result.reasons).toEqual([]);
    expect(result.suggestedTarget).toBeUndefined();
    expect(result.latest?.results.map(entry => entry.reps)).toEqual([0, 0]);
    expect(result.explanation).toContain('both comparable sessions recorded zero total repetitions');
    expect(result.explanation).toContain('no positive output evidence');
  });

  it('requires every aligned per-set measurement and equivalent sets/rest', () => {
    insufficient(first(history([block], [{ blockId: 's', exercises: [record('p', 1)] }]), [block]), 'missing-measurement');
    insufficient(first(sessions(), [{ ...block, sets: 3 }]), 'incompatible-configuration');
    insufficient(first(sessions(), [{ ...block, restSeconds: 60 }]), 'incompatible-configuration');
  });

  it('maintains at the minimum set count instead of reporting a nonexistent reduction', () => {
    const single = { ...block, sets: 1 };
    const data = history([single], [{ blockId: 's', exercises: [record('p', 1)] }]);
    const result = first(withRatings(withReps(data, [[10], [9]]), 10), [single]);
    expect(result.outcome).toBe('maintain');
    expect(result.suggestedTarget).toBeUndefined();
    expect(result.explanation).toContain('set count cannot validly decrease');
  });
});

describe('Recommendation analysis reliability refinements', () => {
  const hugeCount = 1_000_000_000;
  const oversized: readonly WorkoutBlock[] = [
    { id: 'large-reps', kind: 'reps', exercise: planned(), sets: Number.MAX_SAFE_INTEGER, reps: 10 },
    { id: 'large-hold', kind: 'hold', exercise: planned(), sets: hugeCount, seconds: 10 },
    { id: 'large-sets', kind: 'amrap', mode: 'max-reps-sets', exercise: planned(), sets: hugeCount },
    { id: 'large-circuit', kind: 'circuit', rounds: hugeCount, tasks: [task('p'), task('q')] },
    { id: 'large-interval', kind: 'interval', rounds: hugeCount, stations: [{
      work: task('p'), recovery: { kind: 'active', task: task('q') }
    }] },
    { id: 'large-emom', kind: 'emom', minutes: Number.MAX_SAFE_INTEGER, minutePattern: [{ tasks: [task('p')] }] }
  ];

  it.each(oversized)('does not expand extremely large planned counts: $id', block => {
    const result = first(history([block], [{ blockId: block.id, exercises: [record('p', 1)] }]), [block]);
    insufficient(result, 'unsupported-attempt-count');
    expect(result.latest?.expectedAttemptNumbers).toEqual([]);
    expect(result.latest?.allTargetsAchieved).toBeUndefined();
    expect(result.explanation).toContain('analysis limit of 10000');
    expect(result.explanation).toContain('expected attempt evidence was not expanded');
  });

  it.each([
    { id: 'overflow-circuit', kind: 'circuit', rounds: Number.MAX_SAFE_INTEGER, tasks: [task('p'), task('q')] },
    { id: 'overflow-interval', kind: 'interval', rounds: Number.MAX_SAFE_INTEGER, stations: [{
      work: task('p'), recovery: { kind: 'active', task: task('q') }
    }] },
    { id: 'overflow-emom', kind: 'emom', minutes: Number.MAX_SAFE_INTEGER, minutePattern: [{ tasks: [task('p'), task('q')] }] }
  ] satisfies readonly WorkoutBlock[])('rejects unsafe block-wide count arithmetic: $id', block => {
    const result = first(history([block], [{ blockId: block.id, exercises: [record('p', 1)] }]), [block]);
    insufficient(result, 'unsupported-attempt-count');
    expect(result.latest?.expectedAttemptNumbers).toEqual([]);
    expect(result.explanation).toContain('exceeds safe integer arithmetic');
  });

  it('checks missing attempts against a safe count without reporting zero required attempts', () => {
    const block = oversized[0];
    const result = first(history([block], [{ blockId: block.id, exercises: [] }]), [block]);
    insufficient(result, 'unsupported-attempt-count');
    insufficient(result, 'missing-measurement');
    expect(result.explanation).toContain(`${Number.MAX_SAFE_INTEGER} required`);
  });

  it('bounds evidence enumeration at 10000 attempts per group', () => {
    for (const sets of [10_000, 10_001]) {
      const block = { ...repsBlock, sets };
      const result = first(history([block], [{ blockId: block.id, exercises: [] }]), [block]);
      expect(result.reasons.some(reason => reason.code === 'unsupported-attempt-count')).toBe(sets > 10_000);
      expect(result.latest?.expectedAttemptNumbers.length).toBe(sets === 10_000 ? 10_000 : 0);
      if (sets === 10_000) {
        expect(result.latest?.expectedAttemptNumbers[0]).toBe(1);
        expect(result.latest?.expectedAttemptNumbers[9_999]).toBe(10_000);
      }
    }
  });

  it('does not iterate a huge repeated pattern when the current exercise has no historical appearance', () => {
    const changed = { ...repsBlock, sets: Number.MAX_SAFE_INTEGER,
      exercise: { ...repsBlock.exercise, id: 'different-planned-id' } };
    const result = first(history([changed], [{ blockId: changed.id, exercises: [] }]));
    insufficient(result, 'incompatible-configuration');
    expect(result.latest?.expectedAttemptNumbers).toEqual([]);
  });

  it('preserves uneven EMOM pattern numbering, including an unscheduled trailing task', () => {
    const block: WorkoutBlock = { id: 'e', kind: 'emom', minutes: 4, minutePattern: [
      { tasks: [task('a'), task('b')] }, { tasks: [task('c')] }, { tasks: [task('d')] }
    ] };
    const sessions = history([block], [{ blockId: 'e', exercises: [
      record('a', 1), record('b', 2), record('c', 3), record('d', 4), record('a', 5), record('b', 6)
    ] }]);
    const results = recommendWorkout(workoutFixture([block]), sessions);
    expect(results.map(result => result.latest?.expectedAttemptNumbers)).toEqual([[1, 5], [2, 6], [3], [4]]);
    expect(results.every(result => result.reasons.every(reason => reason.code === 'unverified-timing'))).toBe(true);

    const short = { ...block, minutes: 1 };
    const shortHistory = history([short], [{ blockId: 'e', exercises: [record('a', 1), record('b', 2)] }]);
    const shortResults = recommendWorkout(workoutFixture([short]), shortHistory);
    expect(shortResults.map(result => result.latest?.expectedAttemptNumbers)).toEqual([[1], [2], [], []]);
  });

  it.each([0.5, 10.5, Number.MAX_SAFE_INTEGER + 1])('rejects non-integer or unsafe repetition output %s in fixed and open methods', reps => {
    insufficient(first(withReps(history(), [[reps, 10], [10, 10]])), 'invalid-measurement');
    const block: WorkoutBlock = { id: 's', kind: 'amrap', mode: 'max-reps-sets', exercise: planned(), sets: 1 };
    const result = first(history([block], [{ blockId: 's', exercises: [record('p', 1, 3, { reps })] }]), [block]);
    insufficient(result, 'invalid-measurement');
    expect(result.explanation).toContain('finite, non-negative safe integers');
  });

  it('rejects fractional secondary repetitions without treating them as a valid duration score', () => {
    const block: WorkoutBlock = { id: 'd', kind: 'duration', exercise: planned(), execution: 'reps', target: { kind: 'time', seconds: 10 } };
    insufficient(first(history([block], [{ blockId: 'd', exercises: [record('p', 1, 3, { seconds: 10, reps: 0.5 })] }]), [block]), 'invalid-measurement');
  });

  it('continues accepting finite fractional seconds, distance and calories with valid zero repetitions', () => {
    for (const [amount, performance] of [
      [{ kind: 'time', seconds: 10 }, { seconds: 10.5, reps: 0 }],
      [{ kind: 'distance', meters: 10 }, { distanceMeters: 10.5, reps: 0 }],
      [{ kind: 'calories', calories: 10 }, { calories: 10.5, reps: 0 }]
    ] satisfies readonly [WorkAmount, Partial<ExerciseResult>][]) {
      const block: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 1, tasks: [task('p', amount)] };
      expect(first(history([block], [{ blockId: 'c', exercises: [record('p', 1, 3, performance)] }]), [block]).outcome).toBe('increase');
    }
  });
});
