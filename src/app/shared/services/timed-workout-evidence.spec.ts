import type { BlockTimingEvidence, ExerciseResult } from '../models/session';
import type { WorkoutBlock } from '../models/workout';
import { isRecordedBlockResult, isStoredSession } from './backup-validator';
import { sessionFixture, workoutFixture } from './service-test-helpers';
import { compareAmrapRoundProgress, getAmrapRoundProgress, hasValidEmomStructure, isBlockTimingEvidence, timingIssues } from './timed-workout-evidence';

const rounds: Extract<WorkoutBlock, { mode: 'rounds' }> = {
  id: 'rounds', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [
    { exercise: { id: 'p', exerciseId: 'push-up' }, amount: { kind: 'reps', reps: 5 } },
    { exercise: { id: 'h', exerciseId: 'plank' }, amount: { kind: 'time', seconds: 20 } }
  ]
};
const emom: Extract<WorkoutBlock, { kind: 'emom' }> = { id: 'e', kind: 'emom', minutes: 2, minutePattern: [{ tasks: rounds.tasks }] };
const report: BlockTimingEvidence = { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true };
const output = (reps = 5, seconds = 8): ExerciseResult[] => [
  { plannedExerciseId: 'p', attempt: 1, reps }, { plannedExerciseId: 'h', attempt: 2, seconds }
];

describe('Optional user-reported timing boundaries', () => {
  it('accepts historical sessions with no evidence without adding it', () => {
    const session = sessionFixture({ plannedWorkout: workoutFixture([rounds]), results: [{ blockId: rounds.id, exercises: output() }] });
    const original = JSON.stringify(session);
    expect(isStoredSession(session)).toBe(true);
    expect(timingIssues(rounds, undefined)[0].code).toBe('unverified-timing');
    expect(JSON.stringify(session)).toBe(original);
  });

  it.each([0, 60, Number.MAX_SAFE_INTEGER])('accepts a reported safe duration %s without implying eligibility', elapsedSeconds => {
    expect(isBlockTimingEvidence({ ...report, elapsedSeconds }, rounds)).toBe(true);
    expect(timingIssues(rounds, { ...report, elapsedSeconds })).toHaveLength(elapsedSeconds === 60 ? 0 : 1);
  });

  it.each([null, {}, { ...report, source: 'measured' }, { ...report, elapsedSeconds: '60' },
    { ...report, elapsedSeconds: -1 }, { ...report, elapsedSeconds: 1.5 }, { ...report, elapsedSeconds: Infinity },
    { ...report, elapsedSeconds: NaN }, { ...report, elapsedSeconds: Number.MAX_SAFE_INTEGER + 1 },
    { ...report, outputComplete: 'yes' }, { ...report, outputComplete: undefined }])('rejects malformed or unsupported timing %#', timing => {
    expect(isBlockTimingEvidence(timing, rounds)).toBe(false);
    expect(isRecordedBlockResult({ blockId: rounds.id, exercises: [], timing }, rounds)).toBe(false);
    expect(isStoredSession({ ...sessionFixture(), plannedWorkout: workoutFixture([rounds]),
      results: [{ blockId: rounds.id, exercises: [], timing }] })).toBe(false);
  });

  it('rejects wrong methods at the recording and history boundaries', () => {
    expect(isBlockTimingEvidence(report, emom)).toBe(false);
    expect(isBlockTimingEvidence({ kind: 'emom', source: 'user-reported', allScheduledMinutesFollowed: true }, rounds)).toBe(false);
    const sets: WorkoutBlock = { id: 's', kind: 'amrap', mode: 'max-reps-sets', exercise: rounds.tasks[0].exercise, sets: 2 };
    expect(isBlockTimingEvidence(report, sets)).toBe(false);
  });

  it('distinguishes missing, negative, invalid, short and incomplete reports', () => {
    expect(timingIssues(emom, undefined)[0].code).toBe('unverified-timing');
    expect(timingIssues(emom, { kind: 'emom', source: 'user-reported', allScheduledMinutesFollowed: false })[0].code).toBe('schedule-not-followed');
    expect(timingIssues(emom, report)[0].code).toBe('invalid-timing');
    expect(timingIssues(rounds, { ...report, elapsedSeconds: 50, outputComplete: false }).map(issue => issue.code)).toEqual(['time-box-mismatch', 'incomplete-output']);
  });
});

describe('Ordered AMRAP round progress', () => {
  it('counts completed tasks and the actual partial amount without inventing a round', () => {
    expect(getAmrapRoundProgress(rounds, output(), 0)).toEqual({ progress: {
      fullRounds: 0, completedTasks: 1, partialTask: { plannedExerciseId: 'h', amount: { kind: 'time', seconds: 8 } }
    } });
    expect(getAmrapRoundProgress(rounds, output(), 1).issue?.code).toBe('ambiguous-association');
  });

  it.each([0, 1])('allows a partial final task at position %s', position => {
    const results = output(3, 8).slice(0, position + 1).map((result, index) => index === position ? result : { ...result, reps: 5 });
    expect(getAmrapRoundProgress(rounds, results).progress).toMatchObject({ fullRounds: 0, completedTasks: position });
  });

  it('retains excess output without redistributing it and sorts a copy', () => {
    const results = Object.freeze(output(500, 200).reverse().map(entry => Object.freeze(entry)));
    expect(getAmrapRoundProgress(rounds, results, 1).progress).toEqual({ fullRounds: 1, completedTasks: 0 });
    expect(results[0].attempt).toBe(2);
  });

  it.each([
    output(3, 20), [output()[0], { ...output()[1], attempt: 1 }],
    [output()[0], { ...output()[1], attempt: 3 }], [{ ...output()[0], plannedExerciseId: 'h' }],
    [{ ...output()[0], reps: undefined, seconds: 5 }], [{ ...output()[0], reps: 1.5 }],
    [{ ...output()[0], reps: Infinity }]
  ].map(results => ({ results })))('rejects incomplete prefixes, duplicate/gapped attempts, wrong identities and invalid metrics %#', ({ results }) => {
    expect(getAmrapRoundProgress(rounds, results).issue).toBeDefined();
  });

  it('does not allocate from huge, fractional or contradictory recorded counts', () => {
    for (const count of [Number.MAX_SAFE_INTEGER, Infinity, 0.5, -1]) {
      expect(getAmrapRoundProgress(rounds, [], count).issue?.code).toBe('ambiguous-association');
    }
    expect(getAmrapRoundProgress(rounds, [], 0).progress).toEqual({ fullRounds: 0, completedTasks: 0 });
  });

  it('compares full rounds, then completed tasks, then like-unit partial amounts', () => {
    const progress = getAmrapRoundProgress(rounds, output()).progress!;
    expect(compareAmrapRoundProgress(progress, { ...progress, fullRounds: 1 })).toBe(1);
    expect(compareAmrapRoundProgress({ fullRounds: 0, completedTasks: 0 }, progress)).toBe(1);
    expect(compareAmrapRoundProgress(progress, { ...progress, partialTask: { plannedExerciseId: 'h', amount: { kind: 'time', seconds: 12 } } })).toBe(1);
    expect(compareAmrapRoundProgress(progress, { ...progress, partialTask: undefined })).toBe(-1);
    expect(compareAmrapRoundProgress(progress, { ...progress, partialTask: { plannedExerciseId: 'h', amount: { kind: 'distance', meters: 12 } } })).toBeUndefined();
  });

  it('keeps fractional distance/calories distinct from missing or zero measurements', () => {
    const distance: Extract<WorkoutBlock, { mode: 'rounds' }> = { ...rounds, tasks: [{ ...rounds.tasks[0], amount: { kind: 'distance', meters: 10 } }] };
    expect(getAmrapRoundProgress(distance, [{ plannedExerciseId: 'p', attempt: 1, distanceMeters: 1.25 }]).progress?.partialTask?.amount).toEqual({ kind: 'distance', meters: 1.25 });
    expect(getAmrapRoundProgress(distance, [{ plannedExerciseId: 'p', attempt: 1, distanceMeters: 0 }]).progress).toBeDefined();
    expect(getAmrapRoundProgress(distance, [{ plannedExerciseId: 'p', attempt: 1 }]).issue?.code).toBe('missing-measurement');
  });

  it('preserves the EMOM authored pattern and 60-second structural bound', () => {
    expect(hasValidEmomStructure(emom)).toBe(true);
    expect(hasValidEmomStructure({ ...emom, minutePattern: [{ tasks: [rounds.tasks[1], { ...rounds.tasks[0], amount: { kind: 'time', seconds: 40 } }] }] })).toBe(true);
    expect(hasValidEmomStructure({ ...emom, minutePattern: [{ tasks: [{ ...rounds.tasks[1], amount: { kind: 'time', seconds: 61 } }] }] })).toBe(false);
    expect(hasValidEmomStructure({ ...emom, minutes: 1, minutePattern: [emom.minutePattern[0], emom.minutePattern[0]] })).toBe(false);
  });
});
