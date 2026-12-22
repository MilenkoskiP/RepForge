import { validateBackup } from './backup-validator';
import { backupFixture, repsBlock, sessionFixture, workoutFixture } from './service-test-helpers';
import type { WorkoutBlock } from '../models/workout';

describe('backup validation', () => {
  it.each([1, 10, undefined])('accepts optional exercise and session rating %s alongside legacy categories', difficultyRating => {
    const backup = backupFixture();
    const session = sessionFixture({ difficultyRating, difficulty: 'hard', notes: 'Observations', results: [{
      blockId: repsBlock.id, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: 10, difficultyRating, difficulty: 'easy' }]
    }] });
    expect(() => validateBackup({ ...backup, data: { ...backup.data, sessions: [session] } })).not.toThrow();
  });

  it.each([0, 11, -1, 1.5, NaN, Infinity, '5', null, true, {}, []])('rejects invalid imported rating %s at both levels', difficultyRating => {
    const backup = backupFixture();
    for (const session of [
      { ...sessionFixture(), difficultyRating },
      { ...sessionFixture(), results: [{ blockId: repsBlock.id, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: 10, difficultyRating }] }] }
    ]) {
      expect(() => validateBackup({ ...backup, data: { ...backup.data, sessions: [session] } })).toThrow('Invalid workout history');
    }
  });

  it('rejects numerical feedback on an attempt without recorded performance', () => {
    const backup = backupFixture();
    expect(() => validateBackup({ ...backup, data: { ...backup.data, sessions: [sessionFixture({ results: [{
      blockId: repsBlock.id, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, difficultyRating: 5 }]
    }] })] } })).toThrow('Invalid workout history');
  });
  it('accepts complete version 1 backups and empty storage represented by null', () => {
    expect(() => validateBackup(backupFixture())).not.toThrow();
    expect(() => validateBackup({
      ...backupFixture(), data: {
        workouts: null, routine: null, sessions: null, progression: null,
        preferences: null, exerciseSelection: null
      }
    })).not.toThrow();
  });

  it.each([
    ['not an object', null], ['array', []],
    ['wrong format', { ...backupFixture(), format: 'other' }],
    ['unsupported version', { ...backupFixture(), version: 2 }],
    ['missing export date', { ...backupFixture(), exportedAt: undefined }],
    ['invalid export date', { ...backupFixture(), exportedAt: 'not-a-date' }],
    ['missing data', { ...backupFixture(), data: undefined }],
    ['missing field', { ...backupFixture(), data: { workouts: [] } }]
  ])('rejects %s', (_description, value) => {
    expect(() => validateBackup(value)).toThrow();
  });

  it.each([
    ['workouts', [{ ...workoutFixture(), name: ' ' }]],
    ['workouts', [workoutFixture(), workoutFixture()]],
    ['workouts', [workoutFixture([repsBlock, repsBlock])]],
    ['workouts', [workoutFixture([{ ...repsBlock, sets: 0 }])]],
    ['workouts', [workoutFixture([{ ...repsBlock, reps: -1 }])]],
    ['workouts', [workoutFixture([{ ...repsBlock, restSeconds: -1 }])]],
    ['sessions', [{ ...sessionFixture(), finishedAt: '2020-01-01T00:00:00Z' }]],
    ['sessions', [{ ...sessionFixture(), results: [null] }]],
    ['sessions', [sessionFixture(), sessionFixture()]],
    ['sessions', [{ ...sessionFixture(), status: 'cancelled' }]],
    ['progression', ['duplicate', 'duplicate']],
    ['progression', ['']],
    ['preferences', { theme: 'unknown', activeRoutineId: null }],
    ['preferences', { theme: 'dark' }],
    ['exerciseSelection', '']
  ])('rejects corrupted %s records (%#)', (key, value) => {
    const backup = backupFixture();
    expect(() => validateBackup({ ...backup, data: { ...backup.data, [key]: value } })).toThrow();
  });

  it('rejects unknown internal result references and negative recording values', () => {
    const backup = backupFixture();
    for (const results of [
      [{ blockId: 'missing', exercises: [] }],
      [{ blockId: 'reps-block', exercises: [{ plannedExerciseId: 'missing', attempt: 1, reps: 10 }] }],
      [{ blockId: 'reps-block', exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: -1 }] }],
      [{ blockId: 'reps-block', exercises: [{ plannedExerciseId: 'planned-push', attempt: 0, reps: 10 }] }],
      [{ blockId: 'reps-block', exercises: [] }, { blockId: 'reps-block', exercises: [] }]
    ]) {
      expect(() => validateBackup({ ...backup, data: {
        ...backup.data, sessions: [{ ...sessionFixture(), results }]
      } })).toThrow('Invalid workout history');
    }
  });

  it('preserves catalog-independent snapshots, optional metrics and valid zero or fractional results', () => {
    const backup = backupFixture();
    expect(() => validateBackup({ ...backup, data: {
      ...backup.data, sessions: [sessionFixture({ results: [{
        blockId: 'reps-block', completedRounds: 0, durationSeconds: 0,
        exercises: [
          { plannedExerciseId: 'planned-push', attempt: 1, reps: 0, seconds: 0, distanceMeters: 0.5, calories: 0 },
          { plannedExerciseId: 'planned-push', attempt: 2, notes: 'No measured output' }
        ]
      }] })]
    } })).not.toThrow();
  });

  it('accepts every supported block kind, all AMRAP modes, output metrics and recovery types', () => {
    const exercise = { id: 'planned', exerciseId: 'absent-from-catalog' };
    const task = { exercise, amount: { kind: 'reps' as const, reps: 10 } };
    const blocks: readonly WorkoutBlock[] = [
      repsBlock,
      { id: 'h', kind: 'hold', exercise, sets: 1, seconds: 10 },
      { id: 'e', kind: 'emom', minutes: 2, minutePattern: [{ tasks: [task] }] },
      { id: 'a1', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task] },
      { id: 'a2', kind: 'amrap', mode: 'max-output', seconds: 60, exercise, metric: 'reps' },
      { id: 'a3', kind: 'amrap', mode: 'max-reps-sets', sets: 2, exercise, restSeconds: 0 },
      { id: 'a4', kind: 'amrap', mode: 'max-output', seconds: 60, exercise, metric: 'distance' },
      { id: 'a5', kind: 'amrap', mode: 'max-output', seconds: 60, exercise, metric: 'calories' },
      { id: 'i', kind: 'interval', rounds: 2, stations: [
        { work: task, recovery: { kind: 'rest', seconds: 0 } },
        { work: { exercise, amount: { kind: 'time', seconds: 10 } }, recovery: { kind: 'active', task }, scoreMetric: 'reps' }
      ] },
      { id: 'c', kind: 'circuit', rounds: 1, tasks: [task] },
      { id: 'd1', kind: 'duration', exercise, execution: 'hold', target: { kind: 'time', seconds: 30 } },
      { id: 'd2', kind: 'duration', exercise, target: { kind: 'distance', meters: 100.5 } }
    ];
    const backup = backupFixture();
    expect(() => validateBackup({ ...backup, data: {
      ...backup.data, workouts: [workoutFixture(blocks)]
    } })).not.toThrow();
  });
});
