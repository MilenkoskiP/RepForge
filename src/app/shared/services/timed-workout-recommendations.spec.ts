import type { BlockResult, BlockTimingEvidence, ExerciseResult, WorkoutSession } from '../models/session';
import type { WorkAmount, WorkoutBlock } from '../models/workout';
import type { RecommendationReasonCode } from '../models/recommendation';
import { sessionFixture, workoutFixture } from './service-test-helpers';
import { recommendWorkout } from './workout-recommendations';

const task = (id: string, amount: WorkAmount = { kind: 'reps', reps: 10 }) => ({ exercise: { id, exerciseId: `synthetic-${id}` }, amount });
const record = (id: string, attempt: number, performance: Partial<ExerciseResult>, difficultyRating = 3): ExerciseResult => ({ plannedExerciseId: id, attempt, ...performance, difficultyRating });
const emom: Extract<WorkoutBlock, { kind: 'emom' }> = {
  id: 'e', kind: 'emom', minutes: 3, minutePattern: [{ tasks: [task('p')] }, { tasks: [task('h', { kind: 'time', seconds: 20 })] }]
};
const rounds: Extract<WorkoutBlock, { mode: 'rounds' }> = { id: 'a', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task('p', { kind: 'reps', reps: 5 }), task('h', { kind: 'time', seconds: 20 })] };
const maximum: Extract<WorkoutBlock, { mode: 'max-output' }> = { id: 'm', kind: 'amrap', mode: 'max-output', seconds: 60, exercise: task('p').exercise, metric: 'reps' };
const schedule: BlockTimingEvidence = { kind: 'emom', source: 'user-reported', allScheduledMinutesFollowed: true };
const windowReport: BlockTimingEvidence = { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true };

function history(block: WorkoutBlock, before: readonly ExerciseResult[], after = before): WorkoutSession[] {
  return [before, after].map((exercises, index) => sessionFixture({
    id: `session-${index}`, plannedWorkout: workoutFixture([block]),
    startedAt: `2026-12-0${index + 1}T10:00:00Z`, finishedAt: `2026-12-0${index + 1}T10:10:00Z`,
    results: [{ blockId: block.id, exercises, timing: block.kind === 'emom' ? schedule : windowReport }]
  }));
}
const emomOutput = (reps = 10, rating = 3) => [record('p', 1, { reps }, rating), record('h', 2, { seconds: 20 }, rating), record('p', 3, { reps }, rating)];
const roundOutput = (partialSeconds = 8, rating = 3) => [record('p', 1, { reps: 5 }, rating), record('h', 2, { seconds: 20 }, rating), record('p', 3, { reps: 5 }, rating), record('h', 4, { seconds: partialSeconds }, rating)];
const maxOutput = (reps = 20, rating = 3) => [record('p', 1, { reps }, rating)];
const first = (block: WorkoutBlock, sessions: readonly WorkoutSession[]) => recommendWorkout(workoutFixture([block]), sessions)[0];
function expectInsufficient(block: WorkoutBlock, sessions: readonly WorkoutSession[], code: RecommendationReasonCode): void {
  const result = first(block, sessions);
  expect(result.outcome).toBe('insufficient-information');
  expect(result.reasons.map(reason => reason.code)).toContain(code);
  expect(result.suggestedTarget).toBeUndefined();
}
function changeLatest(sessions: readonly WorkoutSession[], change: Partial<BlockResult>): WorkoutSession[] {
  return sessions.map((session, index) => index === 1 ? { ...session, results: [{ ...session.results[0], ...change }] } : session);
}

describe('Eligible user-reported EMOM recommendations', () => {
  it.each([
    { reps: 10, rating: 3, outcome: 'increase', target: 11 },
    { reps: 10, rating: 5, outcome: 'maintain', target: undefined },
    { reps: 9, rating: 10, outcome: 'reduce', target: 9 },
    { reps: 0, rating: 9, outcome: 'reduce', target: 9 },
    { reps: 9, rating: 3, outcome: 'maintain', target: undefined }
  ])('uses all scheduled appearances and existing bands: $outcome ($reps / $rating)', ({ reps, rating, outcome, target }) => {
    const result = first(emom, history(emom, emomOutput(reps, rating)));
    expect(result.outcome).toBe(outcome);
    expect(result.suggestedTarget).toEqual(target === undefined ? undefined : { kind: 'amount', amount: { kind: 'reps', reps: target } });
    expect(result.currentBlock).toEqual(emom);
    expect(result.previous?.expectedAttemptNumbers).toEqual([1, 3]);
    expect(result.previous?.timing).toEqual(schedule);
  });

  it('keeps task groups independent and does not combine the proposed adjustments', () => {
    const [p, h] = recommendWorkout(workoutFixture([emom]), history(emom, emomOutput(9, 10)));
    expect(p.outcome).toBe('reduce');
    expect(h.outcome).toBe('maintain');
  });

  it.each([
    { kind: 'reps', reps: 10 }, { kind: 'time', seconds: 20 },
    { kind: 'distance', meters: 100 }, { kind: 'calories', calories: 5 }
  ] satisfies WorkAmount[])('uses the existing $kind step without changing minute order', amount => {
    const block: Extract<WorkoutBlock, { kind: 'emom' }> = { ...emom, minutes: 1, minutePattern: [{ tasks: [task('p', amount)] }] };
    const performance = amount.kind === 'reps' ? { reps: amount.reps } : amount.kind === 'time' ? { seconds: amount.seconds }
      : amount.kind === 'distance' ? { distanceMeters: amount.meters } : { calories: amount.calories };
    const result = first(block, history(block, [record('p', 1, performance)]));
    expect(result.suggestedTarget).toEqual({ kind: 'amount', amount: amount.kind === 'reps' ? { kind: 'reps', reps: 11 }
      : amount.kind === 'time' ? { kind: 'time', seconds: 25 } : amount.kind === 'distance' ? { kind: 'distance', meters: 110 } : { kind: 'calories', calories: 6 } });
  });

  it.each([55, 60, 61])('honors the authored minute total %s seconds', total => {
    const block: Extract<WorkoutBlock, { kind: 'emom' }> = { ...emom, minutes: 1, minutePattern: [{ tasks: [task('p', { kind: 'time', seconds: total - 20 }), task('h', { kind: 'time', seconds: 20 })] }] };
    const sessions = history(block, [record('p', 1, { seconds: total - 20 }), record('h', 2, { seconds: 20 })]);
    const result = first(block, sessions);
    expect(result.outcome).toBe(total === 55 ? 'increase' : total === 60 ? 'maintain' : 'insufficient-information');
    if (total === 60) { expect(result.explanation).toContain('60-second structural limit'); }
    if (total === 61) { expect(result.reasons.map(reason => reason.code)).toContain('invalid-configuration'); }
  });

  it('rejects non-adherence without calling it missing and does not skip the latest unknown report', () => {
    const sessions = history(emom, emomOutput());
    expectInsufficient(emom, changeLatest(sessions, { timing: { ...schedule, allScheduledMinutesFollowed: false } }), 'schedule-not-followed');
    const unknown = changeLatest(sessions, { timing: undefined });
    expectInsufficient(emom, [...unknown, { ...sessions[0], id: 'older', startedAt: '2026-11-01T10:00:00Z', finishedAt: '2026-11-01T10:10:00Z' }], 'unverified-timing');
  });

  it('rejects missing appearances, wrong scheduled task order and fractional repetitions', () => {
    expectInsufficient(emom, history(emom, emomOutput().slice(0, 2)), 'missing-measurement');
    expectInsufficient(emom, history(emom, [emomOutput()[0], { ...emomOutput()[1], plannedExerciseId: 'p' }, emomOutput()[2]]), 'ambiguous-association');
    expectInsufficient(emom, history(emom, emomOutput(9.5)), 'invalid-measurement');
  });

  it('retains safe numeric bounds and does not expand huge sparse schedules', () => {
    const huge = { ...emom, minutes: Number.MAX_SAFE_INTEGER };
    expectInsufficient(huge, history(huge, emomOutput()), 'unsupported-attempt-count');
    const max: Extract<WorkoutBlock, { kind: 'emom' }> = { ...emom, minutes: 1, minutePattern: [{ tasks: [task('p', { kind: 'reps', reps: Number.MAX_SAFE_INTEGER })] }] };
    expect(first(max, history(max, [record('p', 1, { reps: Number.MAX_SAFE_INTEGER })])).outcome).toBe('maintain');
  });
});

describe('Timed AMRAP ordered rounds recommendations', () => {
  it('increases the per-round task amount when like-unit partial progress improves', () => {
    const result = first(rounds, history(rounds, roundOutput(8), roundOutput(12)));
    expect(result.outcome).toBe('increase');
    expect(result.suggestedTarget).toEqual({ kind: 'amount', amount: { kind: 'reps', reps: 6 } });
    expect(result.currentTarget.amount).toEqual({ kind: 'reps', reps: 5 });
    expect(result.currentTarget.timeBoxSeconds).toBe(60);
    expect(result.latest?.roundProgress).toEqual({ fullRounds: 1, completedTasks: 1, partialTask: { plannedExerciseId: 'h', amount: { kind: 'time', seconds: 12 } } });
    expect(result.explanation).toContain('does not establish which exercise caused a change');
  });

  it('reduces for a strict partial-output decline hidden by equal full-round counts', () => {
    const [p, h] = recommendWorkout(workoutFixture([rounds]), history(rounds, roundOutput(18, 9), roundOutput(12, 10)));
    expect(p.suggestedTarget).toEqual({ kind: 'amount', amount: { kind: 'reps', reps: 4 } });
    expect(h.suggestedTarget).toEqual({ kind: 'amount', amount: { kind: 'time', seconds: 15 } });
    expect(p.outcome).toBe('reduce');
  });

  it('compares completed-task position before final partial values of different units', () => {
    const previous = [record('p', 1, { reps: 4 })];
    const latest = [record('p', 1, { reps: 5 }), record('h', 2, { seconds: 1 })];
    const result = first(rounds, history(rounds, previous, latest));
    // Block progress improved, but p was only partially achieved in the first session.
    expect(result.outcome).toBe('maintain');
    expect(result.explanation).toContain('only partially achieved');
  });

  it.each([0, 1])('never increases a selected task that was only partial throughout session %s', index => {
    const short = [record('p', 1, { reps: 3 })];
    const full = [record('p', 1, { reps: 5 })];
    const sessions = index === 0 ? history(rounds, short, full) : history(rounds, short, [record('p', 1, { reps: 4 })]);
    expect(first(rounds, sessions).outcome).toBe('maintain');
    expect(first(rounds, sessions).suggestedTarget).toBeUndefined();
  });

  it('does not invent ratings or performance for a task never reached', () => {
    const results = recommendWorkout(workoutFixture([rounds]), history(rounds, [record('p', 1, { reps: 5 })]));
    expect(results[0].outcome).toBe('increase');
    expect(results[1].outcome).toBe('insufficient-information');
    expect(results[1].latest?.results).toEqual([]);
  });

  it('maintains two measured zeros, and accepts no final partial entry only with complete-output reports', () => {
    expect(first(rounds, history(rounds, [record('p', 1, { reps: 0 })])).outcome).toBe('maintain');
    const sessions = history(rounds, [record('p', 1, { reps: 5 })]);
    expectInsufficient(rounds, changeLatest(sessions, { timing: { ...windowReport, outputComplete: false } }), 'incomplete-output');
  });

  it.each([
    { completedRounds: 2 },
    { exercises: [record('p', 1, { reps: 3 }), record('h', 2, { seconds: 20 })] },
    { exercises: [record('p', 1, { reps: 5 }), record('h', 3, { seconds: 20 })] },
    { exercises: [record('p', 1, { reps: 5 }), record('h', 1, { seconds: 20 })] },
    { exercises: [record('h', 1, { seconds: 20 })] }
  ] satisfies Partial<BlockResult>[])('rejects contradictory round counts or ambiguous ordered prefixes %#', change => {
    expectInsufficient(rounds, changeLatest(history(rounds, roundOutput()), change), 'ambiguous-association');
  });

  it('rejects missing primary output rather than substituting another metric or zero', () => {
    expectInsufficient(rounds, history(rounds, [record('p', 1, { seconds: 5 })]), 'missing-measurement');
  });

  it('accepts out-of-array-order records with exact attempt numbers without changing the source', () => {
    const sessions = history(rounds, roundOutput().reverse());
    const before = JSON.stringify(sessions);
    expect(first(rounds, sessions).outcome).toBe('increase');
    expect(JSON.stringify(sessions)).toBe(before);
  });

  it.each([
    { kind: 'distance', meters: 1.25 }, { kind: 'calories', calories: .25 }
  ] satisfies WorkAmount[])('keeps $kind fractions and positive adjustment bounds', amount => {
    const block = { ...rounds, tasks: [task('p', amount)] };
    const before = amount.kind === 'distance' ? { distanceMeters: .9 } : { calories: .2 };
    const after = amount.kind === 'distance' ? { distanceMeters: .5 } : { calories: .1 };
    const result = first(block, history(block, [record('p', 1, before, 9)], [record('p', 1, after, 10)]));
    expect(result.outcome).toBe(amount.kind === 'distance' ? 'reduce' : 'maintain');
  });
});

describe('Timed AMRAP maximum-output recommendations', () => {
  it.each([
    { before: 20, after: 22, rating: 3, outcome: 'increase', seconds: 65 },
    { before: 20, after: 20, rating: 4, outcome: 'increase', seconds: 65 },
    { before: 22, after: 21, rating: 9, outcome: 'reduce', seconds: 55 },
    { before: 22, after: 18, rating: 10, outcome: 'reduce', seconds: 55 },
    { before: 1, after: 0, rating: 9, outcome: 'reduce', seconds: 55 },
    { before: 0, after: 0, rating: 3, outcome: 'maintain', seconds: undefined },
    { before: 0, after: 1, rating: 3, outcome: 'increase', seconds: 65 },
    { before: 20, after: 21, rating: 6, outcome: 'maintain', seconds: undefined },
    { before: 20, after: 19, rating: 3, outcome: 'maintain', seconds: undefined },
    { before: 20, after: 21, rating: 9, outcome: 'maintain', seconds: undefined }
  ])('uses strict output direction and existing difficulty bands: $before → $after / $rating', ({ before, after, rating, outcome, seconds }) => {
    const result = first(maximum, history(maximum, maxOutput(before, rating), maxOutput(after, rating)));
    expect(result.outcome).toBe(outcome);
    expect(result.suggestedTarget).toEqual(seconds === undefined ? undefined : { kind: 'time-box', seconds });
    expect(result.currentTarget.amount).toBeUndefined();
    expect(result.currentTarget.outputMetric).toBe('reps');
    expect(result.latest?.output?.value).toBe(after);
    if (seconds !== undefined) { expect(result.explanation).toContain('new comparison baseline'); }
  });

  it.each(['distance', 'calories'] as const)('uses the configured %s metric and preserves fractional values', metric => {
    const block = { ...maximum, metric };
    const value = metric === 'distance' ? { distanceMeters: 12.5 } : { calories: 1.5 };
    const result = first(block, history(block, [record('p', 1, value)]));
    expect(result.outcome).toBe('increase');
    expect(result.latest?.output).toEqual({ metric, value: metric === 'distance' ? 12.5 : 1.5 });
    expect(result.explanation).toContain(`maximum ${metric} output`);
    expect(result.explanation).not.toContain('unmeasured');
  });

  it.each([1, 3, Number.MAX_SAFE_INTEGER])('respects positive safe time limits at %s seconds', seconds => {
    const block = { ...maximum, seconds };
    const sessions = history(block, maxOutput(20, seconds === Number.MAX_SAFE_INTEGER ? 3 : 9), maxOutput(19, seconds === Number.MAX_SAFE_INTEGER ? 3 : 10))
      .map(session => ({ ...session, results: [{ ...session.results[0], timing: { ...windowReport, elapsedSeconds: seconds } }] }));
    if (seconds === Number.MAX_SAFE_INTEGER) {
      const stable = sessions.map(session => ({ ...session, results: [{ ...session.results[0], exercises: maxOutput() }] }));
      expect(first(block, stable).outcome).toBe('maintain');
    } else {
      expect(first(block, sessions).suggestedTarget).toEqual(seconds === 1 ? undefined : { kind: 'time-box', seconds: 1 });
    }
  });

  it.each([
    { exercises: [record('p', 1, { seconds: 20 })], code: 'missing-measurement' },
    { exercises: [], code: 'missing-measurement' },
    { exercises: [record('p', 1, { reps: 10.5 })], code: 'invalid-measurement' },
    { exercises: [record('p', 1, { reps: Number.MAX_SAFE_INTEGER + 1 })], code: 'invalid-measurement' },
    { exercises: [record('p', 1, { reps: Infinity })], code: 'invalid-measurement' },
    { exercises: [record('p', 2, { reps: 20 })], code: 'ambiguous-association' },
    { exercises: [record('p', 1, { reps: 20 }), record('p', 2, { reps: 20 })], code: 'ambiguous-association' },
    { exercises: [record('other', 1, { reps: 20 })], code: 'ambiguous-association' }
  ] as const)('requires one valid correctly associated primary output %#', ({ exercises, code }) => {
    expectInsufficient(maximum, changeLatest(history(maximum, maxOutput()), { exercises }), code);
  });
});

describe('Shared timed-method reliability protections', () => {
  const cases = [
    { block: emom, output: emomOutput() }, { block: rounds, output: roundOutput() }, { block: maximum, output: maxOutput() }
  ];
  it.each(cases)('protects the latest partial, ratings, changed configuration and legacy timing: $block.kind', ({ block, output }) => {
    const sessions = history(block, output);
    expectInsufficient(block, [sessions[0], { ...sessions[1], status: 'partial' }], 'partial-session');
    expectInsufficient(block, changeLatest(sessions, { exercises: output.map(entry => ({ ...entry, difficultyRating: undefined })) }), 'missing-rating');
    expectInsufficient(block, changeLatest(sessions, { exercises: output.map(entry => ({ ...entry, difficultyRating: 1.5 })) }), 'invalid-rating');
    expectInsufficient(block, changeLatest(sessions, { timing: undefined, durationSeconds: 60 }), 'unverified-timing');
    const changed: WorkoutBlock = block.kind === 'emom' ? { ...block, minutes: 4 } : { ...block, seconds: 65 };
    expectInsufficient(changed, sessions, 'incompatible-configuration');
    const tempoChanged: WorkoutBlock = block.kind === 'emom' ? { ...block, minutePattern: block.minutePattern.map(minute => ({ ...minute, tasks: minute.tasks.map(task => ({ ...task, exercise: { ...task.exercise, tempo: 'slow' } })) })) }
      : block.mode === 'rounds' ? { ...block, tasks: block.tasks.map(task => ({ ...task, exercise: { ...task.exercise, tempo: 'slow' } })) }
      : { ...block, exercise: { ...block.exercise, tempo: 'slow' } };
    expectInsufficient(tempoChanged, sessions, 'incompatible-configuration');
  });

  it.each([0, 50, 70])('does not normalize reported %s seconds to the planned time box', elapsedSeconds => {
    for (const { block, output } of cases.slice(1)) {
      expectInsufficient(block, changeLatest(history(block, output), { timing: { ...windowReport, elapsedSeconds } }), 'time-box-mismatch');
    }
  });

  it('rejects conflicting exercise ratings and does not let overall feedback replace them', () => {
    const sessions = history(rounds, roundOutput());
    expectInsufficient(rounds, changeLatest(sessions, { exercises: roundOutput().map((entry, index) => ({ ...entry, difficultyRating: index === 0 ? 4 : 3 })) }), 'conflicting-ratings');
    expectInsufficient(maximum, history(maximum, maxOutput().map(entry => ({ ...entry, difficultyRating: undefined }))).map(session => ({ ...session, difficultyRating: 3 })), 'missing-rating');
  });

  it('keeps immutable inputs deterministic and performs no storage writes', () => {
    const freeze = (value: unknown): void => {
      if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    };
    const write = vi.fn();
    vi.stubGlobal('localStorage', { setItem: write });
    try {
      for (const { block, output } of cases) {
        const sessions = history(block, output);
        const workout = workoutFixture([block]);
        freeze(sessions); freeze(workout);
        expect(recommendWorkout(workout, sessions)).toEqual(recommendWorkout(workout, sessions));
      }
      expect(write).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
});
