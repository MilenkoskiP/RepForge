import { vi } from 'vitest';
import type { ExerciseRecommendation, RecommendationOutcome } from '../models/recommendation';
import type { BlockResult, ExerciseResult, WorkoutSession } from '../models/session';
import type { WorkAmount, Workout, WorkoutBlock } from '../models/workout';
import { isStoredSession } from './backup-validator';
import { isolateStorage, repsBlock, workoutFixture } from './service-test-helpers';
import { recommendWorkout } from './workout-recommendations';

function sessionsFor(workout: Workout, results: readonly BlockResult[], count = 2): readonly WorkoutSession[] {
  const base = Date.UTC(2026, 11, 1);
  return Array.from({ length: count }, (_, index) => ({
    id: `review-${index}`, plannedWorkout: workout, results, status: 'completed',
    startedAt: new Date(base + index * 60_000).toISOString(),
    finishedAt: new Date(base + index * 60_000 + 30_000).toISOString()
  }));
}

function repetitionResults(blockId = repsBlock.id, plannedId = repsBlock.exercise.id, count = 2): readonly BlockResult[] {
  return [{ blockId, exercises: Array.from({ length: count }, (_, index) => ({
    plannedExerciseId: plannedId, attempt: index + 1, reps: 10, difficultyRating: 3
  })) }];
}

function ratedOutputs(sessions: readonly WorkoutSession[], ratings: readonly number[], outputs: readonly (readonly number[])[]): readonly WorkoutSession[] {
  return sessions.map((session, index) => ({ ...session, results: session.results.map(block => ({
    ...block, exercises: block.exercises.map((result, set) => ({
      ...result, difficultyRating: ratings[index], reps: outputs[index][set]
    }))
  })) }));
}

// Freeze shared fixture objects once, including large histories sharing one snapshot.
function freezeFixture(value: unknown, seen = new WeakSet<object>()): void {
  if (value === null || typeof value !== 'object' || seen.has(value)) { return; }
  seen.add(value);
  Object.values(value).forEach(child => freezeFixture(child, seen));
  Object.freeze(value);
}

describe('Independent recommendation correctness review', () => {
  isolateStorage();

  it('checks the complete fixed-target rating/performance decision matrix with an independent oracle', () => {
    const workout = workoutFixture();
    const sessions = sessionsFor(workout, repetitionResults());
    const patterns = [[true, true], [true, false], [false, true], [false, false]] as const;
    // Existing tests sample boundaries; this covers all ordered rating pairs and contradictions.
    for (const [previousAchieved, latestAchieved] of patterns) {
      for (let previousRating = 1; previousRating <= 10; previousRating++) {
        for (let latestRating = 1; latestRating <= 10; latestRating++) {
          const evidence = ratedOutputs(sessions, [previousRating, latestRating], [
            [10, previousAchieved ? 10 : 9], [10, latestAchieved ? 10 : 9]
          ]);
          let expected: RecommendationOutcome = 'maintain';
          if (previousAchieved && latestAchieved && previousRating < 5 && latestRating < 5) { expected = 'increase'; }
          if (!previousAchieved && !latestAchieved && previousRating > 8 && latestRating > 8) { expected = 'reduce'; }
          const actual = recommendWorkout(workout, evidence)[0];
          expect(actual.outcome).toBe(expected);
          expect(actual.previous?.difficultyRating).toBe(previousRating);
          expect(actual.latest?.difficultyRating).toBe(latestRating);
          expect(actual.previous?.allTargetsAchieved).toBe(previousAchieved);
          expect(actual.latest?.allTargetsAchieved).toBe(latestAchieved);
          expect(actual.explanation).toContain(`${previousRating}/10`);
          expect(actual.explanation).toContain(`${latestRating}/10`);
          expect(actual.suggestedTarget === undefined).toBe(expected === 'maintain');
        }
      }
    }
  });

  it('checks every ordered AMRAP rating pair against maintained, nine-percent and ten-percent per-set output', () => {
    const block: WorkoutBlock = { id: 'open', kind: 'amrap', mode: 'max-reps-sets', exercise: repsBlock.exercise, sets: 2 };
    const workout = workoutFixture([block]);
    const sessions = sessionsFor(workout, repetitionResults(block.id));
    for (const after of [[110, 100], [120, 91], [120, 90]]) {
      for (let previousRating = 1; previousRating <= 10; previousRating++) {
        for (let latestRating = 1; latestRating <= 10; latestRating++) {
          let expected: RecommendationOutcome = 'maintain';
          if (after[1] >= 100 && previousRating < 5 && latestRating < 5) { expected = 'increase'; }
          if (after[1] === 90 && previousRating > 8 && latestRating > 8) { expected = 'reduce'; }
          const actual = recommendWorkout(workout, ratedOutputs(sessions, [previousRating, latestRating], [[100, 100], after]))[0];
          expect(actual.outcome).toBe(expected);
          expect(actual.explanation).toContain(`attempt 2: ${after[1]}`);
        }
      }
    }
  });

  it.each(['3', null, true])('rejects an untrusted non-numerical group rating %s at the pure API boundary', rating => {
    const workout = workoutFixture();
    // Deliberately bypass typing to exercise malformed external input, without changing validation.
    const malformed = ratedOutputs(sessionsFor(workout, repetitionResults()), [rating as unknown as number, 3], [[10, 10], [10, 10]]);
    const result = recommendWorkout(workout, malformed)[0];
    expect(result.outcome).toBe('insufficient-information');
    expect(result.reasons.some(reason => reason.code === 'invalid-rating')).toBe(true);
  });

  it('keeps circuit association and explanation decisions invariant under result-array reordering', () => {
    const block: WorkoutBlock = { id: 'c', kind: 'circuit', rounds: 2, tasks: ['a', 'b'].map(id => ({
      exercise: { id, exerciseId: 'same-catalog-exercise' }, amount: { kind: 'reps', reps: 10 }
    })) };
    const workout = workoutFixture([block]);
    const results = [{ blockId: block.id, exercises: ['a', 'b', 'a', 'b'].map((id, index) => ({
      plannedExerciseId: id, attempt: index + 1, reps: id === 'a' ? 10 : 9, difficultyRating: id === 'a' ? 4 : 9
    })) }];
    const sessions = sessionsFor(workout, results);
    const reordered = [...sessions].reverse().map(session => ({ ...session, results: session.results.map(result => ({
      ...result, exercises: [...result.exercises].reverse()
    })) }));
    const select = (items: readonly ExerciseRecommendation[]) => items.map(item => ({
      outcome: item.outcome, explanation: item.explanation, suggestion: item.suggestedTarget,
      previous: item.previous?.sessionId, latest: item.latest?.sessionId,
      attempts: item.latest?.expectedAttemptNumbers
    }));
    expect(select(recommendWorkout(workout, reordered))).toEqual(select(recommendWorkout(workout, sessions)));
  });

  it('maintains when finite extreme targets cannot move by their valid metric step', () => {
    for (const [amount, achieved, missed] of [
      [{ kind: 'time', seconds: Number.MAX_SAFE_INTEGER }, { seconds: Number.MAX_SAFE_INTEGER }, { seconds: 0 }],
      [{ kind: 'distance', meters: Number.MAX_VALUE }, { distanceMeters: Number.MAX_VALUE }, { distanceMeters: 0 }],
      [{ kind: 'calories', calories: Number.MAX_VALUE }, { calories: Number.MAX_VALUE }, { calories: 0 }]
    ] satisfies readonly [WorkAmount, Partial<ExerciseResult>, Partial<ExerciseResult>][]) {
      const block: WorkoutBlock = { id: 'extreme', kind: 'circuit', rounds: 1,
        tasks: [{ exercise: repsBlock.exercise, amount }] };
      const workout = workoutFixture([block]);
      // Integer seconds cannot increase past the safe range. Floating distance/calorie
      // increments become indistinguishable at MAX_VALUE and cannot move either way.
      const cases = amount.kind === 'time' ? [[3, achieved] as const]
        : [[3, achieved] as const, [9, missed] as const];
      for (const [difficultyRating, performance] of cases) {
        const results = [{ blockId: block.id, exercises: [{
          plannedExerciseId: repsBlock.exercise.id, attempt: 1, ...performance, difficultyRating
        }] }];
        const sessions = sessionsFor(workout, results);
        expect(sessions.every(isStoredSession)).toBe(true);
        const actual = recommendWorkout(workout, sessions)[0];
        expect(actual.outcome).toBe('maintain');
        expect(actual.suggestedTarget).toBeUndefined();
        expect(actual.explanation).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  // Ordinary regression tests for the two approved correctness corrections.
  it('D1: pure API must reject a session that finishes before it starts', () => {
    const workout = workoutFixture();
    const sessions = sessionsFor(workout, repetitionResults()).map((session, index) => index === 1 ? {
      ...session, startedAt: '2026-12-02T10:00:00.000Z'
    } : session);
    expect(isStoredSession(sessions[1])).toBe(false);
    const actual = recommendWorkout(workout, sessions)[0];
    expect(actual.outcome).toBe('insufficient-information');
    expect(actual.reasons.some(reason => reason.code === 'ambiguous-history')).toBe(true);
    expect(actual.suggestedTarget).toBeUndefined();
    expect(actual.explanation).toContain('a finish before its start');
  });

  it.each(['not-a-date', ''])('D1: rejects an invalid start date %s in either recent session', startedAt => {
    const workout = workoutFixture();
    for (const invalidIndex of [0, 1]) {
      const sessions = sessionsFor(workout, repetitionResults()).map((session, index) => index === invalidIndex
        ? { ...session, startedAt } : session);
      const actual = recommendWorkout(workout, sessions)[0];
      expect(actual.outcome).toBe('insufficient-information');
      expect(actual.reasons.some(reason => reason.code === 'ambiguous-history')).toBe(true);
      expect(actual.suggestedTarget).toBeUndefined();
      expect(actual.explanation).toContain('invalid start/finish dates');
    }
  });

  it.each([-1, 0, 1])('D1: handles finish minus start of %s milliseconds without changing completion semantics', elapsedMilliseconds => {
    const workout = workoutFixture();
    const sessions = sessionsFor(workout, repetitionResults()).map(session => ({
      ...session, startedAt: new Date(Date.parse(session.finishedAt) - elapsedMilliseconds).toISOString()
    }));
    const actual = recommendWorkout(workout, sessions)[0];
    expect(actual.outcome).toBe(elapsedMilliseconds < 0 ? 'insufficient-information' : 'increase');
    expect(actual.reasons.some(reason => reason.code === 'ambiguous-history')).toBe(elapsedMilliseconds < 0);
  });

  it('D2: a decline strictly below ten percent must maintain at the safe-integer boundary', () => {
    const block: WorkoutBlock = { id: 'open', kind: 'amrap', mode: 'max-reps-sets', exercise: repsBlock.exercise, sets: 2 };
    const workout = workoutFixture([block]);
    const previous = 9_007_199_254_740_991;
    const latest = 8_106_479_329_266_892;
    const sessions = ratedOutputs(sessionsFor(workout, repetitionResults(block.id)), [9, 9], [[previous, previous], [latest, latest]]);
    expect(sessions.every(isStoredSession)).toBe(true);
    // Exact integer evidence for the original rounding defect.
    expect(BigInt(latest) * 10n > BigInt(previous) * 9n).toBe(true);
    const actual = recommendWorkout(workout, sessions)[0];
    expect(actual.outcome).toBe('maintain');
    expect(actual.suggestedTarget).toBeUndefined();
    expect(actual.explanation).not.toContain('declined by at least 10%');
  });

  it.each([
    [8_106_479_329_266_892, 'maintain'],
    [8_106_479_329_266_891, 'reduce'],
    [8_106_479_329_266_890, 'reduce']
  ] as const)('D2: handles the large exact ten-percent threshold and its neighboring output %s', (latest, expected) => {
    const block: WorkoutBlock = { id: 'open', kind: 'amrap', mode: 'max-reps-sets', exercise: repsBlock.exercise, sets: 2 };
    const workout = workoutFixture([block]);
    const previous = 9_007_199_254_740_990; // Divisible by ten: the boundary is exact.
    const sessions = ratedOutputs(sessionsFor(workout, repetitionResults(block.id)), [9, 10], [[previous, previous], [latest, latest]]);
    // Compare the lost repetitions against one tenth, independently of retained-output products.
    const meetsDecline = BigInt(previous - latest) * 10n >= BigInt(previous);
    expect(meetsDecline).toBe(expected === 'reduce');
    const actual = recommendWorkout(workout, sessions)[0];
    expect(actual.outcome).toBe(expected);
    expect(actual.explanation.includes('declined by at least 10%')).toBe(expected === 'reduce');
    expect(() => JSON.stringify(actual)).not.toThrow(); // BigInt is never returned as data.
  });

  it.each([[91, 'maintain'], [90, 'reduce']] as const)('D2: excludes a zero baseline while comparing a different set at %s reps', (latest, expected) => {
    const block: WorkoutBlock = { id: 'open', kind: 'amrap', mode: 'max-reps-sets', exercise: repsBlock.exercise, sets: 2 };
    const workout = workoutFixture([block]);
    const sessions = ratedOutputs(sessionsFor(workout, repetitionResults(block.id)), [9, 9], [[0, 100], [0, latest]]);
    const actual = recommendWorkout(workout, sessions)[0];
    expect(actual.outcome).toBe(expected);
    if (expected === 'reduce') {
      expect(actual.explanation).toContain('set 2 declined by at least 10%');
    } else {
      expect(actual.explanation).toContain('zero previous output cannot establish a percentage decline');
    }
  });
});

interface StressScenario {
  readonly name: string;
  readonly workout: Workout;
  readonly sessions: readonly WorkoutSession[];
  readonly groups: number;
  readonly outcome: RecommendationOutcome;
}

function stressScenarios(): readonly StressScenario[] {
  const ordinary = workoutFixture();
  const blocks: readonly WorkoutBlock[] = Array.from({ length: 120 }, (_, index) => ({ ...repsBlock, id: `block-${index}` }));
  const manyBlocks = workoutFixture(blocks);
  const circuit: WorkoutBlock = { id: 'wide', kind: 'circuit', rounds: 3, tasks: Array.from({ length: 120 }, (_, index) => ({
    exercise: { id: `task-${index}`, exerciseId: 'synthetic-move' }, amount: { kind: 'reps', reps: 10 }
  })) };
  const wide = workoutFixture([circuit]);
  const wideResults = [{ blockId: circuit.id, exercises: Array.from({ length: 360 }, (_, index) => ({
    plannedExerciseId: `task-${index % 120}`, attempt: index + 1, reps: 10, difficultyRating: 3
  })) }];
  const atLimit = workoutFixture([{ ...repsBlock, sets: 10_000 }]);
  const sparse = workoutFixture([{ ...repsBlock, sets: Number.MAX_SAFE_INTEGER }]);
  const longHistory = sessionsFor(ordinary, repetitionResults(), 5_000);
  const shuffledHistory = longHistory.map((_, index) => longHistory[(index * 97) % longHistory.length]);
  return [
    { name: 'ordinary', workout: ordinary, sessions: sessionsFor(ordinary, repetitionResults()), groups: 1, outcome: 'increase' },
    { name: '5000 shuffled sessions', workout: ordinary, sessions: shuffledHistory, groups: 1, outcome: 'increase' },
    { name: '120 blocks', workout: manyBlocks, sessions: sessionsFor(manyBlocks, blocks.flatMap(block => repetitionResults(block.id))), groups: 120, outcome: 'increase' },
    { name: '120 circuit tasks / 360 attempts', workout: wide, sessions: sessionsFor(wide, wideResults), groups: 120, outcome: 'increase' },
    { name: '10000 measured sets', workout: atLimit, sessions: sessionsFor(atLimit, repetitionResults(repsBlock.id, repsBlock.exercise.id, 10_000)), groups: 1, outcome: 'increase' },
    { name: 'MAX_SAFE_INTEGER planned sets / 2 recorded', workout: sparse, sessions: sessionsFor(sparse, repetitionResults()), groups: 1, outcome: 'insufficient-information' }
  ];
}

describe('Bounded recommendation stress measurements', () => {
  isolateStorage();

  it.each(stressScenarios())('$name: correct, deterministic, immutable and independent of Storage', scenario => {
    freezeFixture(scenario.workout);
    freezeFixture(scenario.sessions);
    const before = JSON.stringify({ workout: scenario.workout, sessions: scenario.sessions });
    localStorage.setItem('synthetic-review-sentinel', 'unchanged');
    const storageCalls = [vi.spyOn(localStorage, 'getItem'), vi.spyOn(localStorage, 'setItem'),
      vi.spyOn(localStorage, 'removeItem'), vi.spyOn(localStorage, 'clear')];
    const reference = recommendWorkout(scenario.workout, scenario.sessions); // Warm-up excluded.
    expect(reference).toHaveLength(scenario.groups);
    expect(reference.every(result => result.outcome === scenario.outcome)).toBe(true);
    expect(scenario.sessions.every(isStoredSession)).toBe(true);
    const samples: number[] = [];
    for (let sample = 0; sample < 5; sample++) {
      const started = performance.now();
      const actual = recommendWorkout(scenario.workout, scenario.sessions);
      samples.push(performance.now() - started);
      expect(actual).toEqual(reference);
    }
    expect(recommendWorkout(scenario.workout, [...scenario.sessions].reverse())).toEqual(reference);
    expect(JSON.stringify({ workout: scenario.workout, sessions: scenario.sessions })).toBe(before);
    storageCalls.forEach(spy => expect(spy).not.toHaveBeenCalled());
    expect(localStorage.getItem('synthetic-review-sentinel')).toBe('unchanged');
    const sorted = [...samples].sort((a, b) => a - b);
    console.info(`Recommendation stress ${JSON.stringify({
      scenario: scenario.name, sessions: scenario.sessions.length, groups: scenario.groups,
      samples: 5, minMs: Number(sorted[0].toFixed(3)), medianMs: Number(sorted[2].toFixed(3)),
      maxMs: Number(sorted[4].toFixed(3)), outcome: scenario.outcome
    })}`);
  }, 15_000);
});
