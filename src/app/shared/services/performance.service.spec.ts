import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PerformanceService } from './performance.service';
import { SessionService } from './session.service';
import { isolateStorage, sessionFixture, workoutFixture } from './service-test-helpers';
import type { WorkoutBlock } from '../models/workout';
import type { WorkoutSession } from '../models/session';

describe('PerformanceService', () => {
  isolateStorage();

  const planned = (id: string) => ({ id, exerciseId: 'test-move' });
  const task = (id: string, reps: number) => ({
    exercise: planned(id), amount: { kind: 'reps' as const, reps }
  });
  const blocks: readonly WorkoutBlock[] = [
    { id: 'reps', kind: 'reps', exercise: planned('r'), sets: 2, reps: 10 },
    { id: 'hold', kind: 'hold', exercise: planned('h'), sets: 1, seconds: 30 },
    { id: 'emom', kind: 'emom', minutes: 1, minutePattern: [{ tasks: [task('e', 4)] }] },
    { id: 'rounds', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task('a', 5)] },
    { id: 'timed60', kind: 'amrap', mode: 'max-output', seconds: 60, exercise: planned('t'), metric: 'reps' },
    { id: 'sets', kind: 'amrap', mode: 'max-reps-sets', exercise: planned('s'), sets: 1 },
    { id: 'interval', kind: 'interval', rounds: 1, stations: [{
      work: { exercise: planned('w'), amount: { kind: 'time', seconds: 20 } },
      recovery: { kind: 'active', task: task('recovery', 2) }, scoreMetric: 'reps'
    }] },
    { id: 'duration', kind: 'duration', exercise: planned('d'), execution: 'reps', target: { kind: 'time', seconds: 50 } },
    { id: 'circuit', kind: 'circuit', rounds: 1, tasks: [task('c', 6)] },
    { id: 'distance', kind: 'amrap', mode: 'max-output', exercise: planned('distance'), seconds: 60, metric: 'distance' },
    { id: 'calories', kind: 'amrap', mode: 'max-output', exercise: planned('calories'), seconds: 60, metric: 'calories' }
  ];
  const first = sessionFixture({
    id: 'first', plannedWorkout: workoutFixture(blocks),
    results: [
      { blockId: 'reps', exercises: [{ plannedExerciseId: 'r', attempt: 1, reps: 10 }, { plannedExerciseId: 'r', attempt: 2, reps: 0 }] },
      { blockId: 'hold', exercises: [{ plannedExerciseId: 'h', attempt: 1, seconds: 25 }] },
      { blockId: 'emom', exercises: [{ plannedExerciseId: 'e', attempt: 1, reps: 4 }] },
      { blockId: 'rounds', completedRounds: 1, exercises: [{ plannedExerciseId: 'a', attempt: 1, reps: 5 }] },
      { blockId: 'timed60', exercises: [{ plannedExerciseId: 't', attempt: 1, reps: 35 }] },
      { blockId: 'sets', exercises: [{ plannedExerciseId: 's', attempt: 1, reps: 18 }] },
      { blockId: 'interval', exercises: [{ plannedExerciseId: 'w', attempt: 1, seconds: 20, reps: 8 }, { plannedExerciseId: 'recovery', attempt: 2, reps: 2 }] },
      { blockId: 'duration', exercises: [{ plannedExerciseId: 'd', attempt: 1, seconds: 50, reps: 12 }] },
      { blockId: 'circuit', exercises: [{ plannedExerciseId: 'c', attempt: 1, reps: 6 }] },
      { blockId: 'distance', exercises: [{ plannedExerciseId: 'distance', attempt: 1, distanceMeters: 1000.5 }] },
      { blockId: 'calories', exercises: [{ plannedExerciseId: 'calories', attempt: 1, calories: 15.5 }] }
    ]
  });
  const second = sessionFixture({
    id: 'second', status: 'partial',
    startedAt: '2026-12-02T10:00:00.000Z', finishedAt: '2026-12-02T10:10:00.000Z',
    plannedWorkout: workoutFixture([
      ...blocks,
      { id: 'timed120', kind: 'amrap', mode: 'max-output', seconds: 120, exercise: planned('t120'), metric: 'reps' }
    ]),
    results: [
      { blockId: 'reps', exercises: [{ plannedExerciseId: 'r', attempt: 1, reps: 20 }] },
      { blockId: 'hold', exercises: [{ plannedExerciseId: 'h', attempt: 1, seconds: 40 }] },
      { blockId: 'timed60', exercises: [{ plannedExerciseId: 't', attempt: 1, reps: 30 }] },
      { blockId: 'timed120', exercises: [{ plannedExerciseId: 't120', attempt: 1, reps: 60 }] }
    ]
  });

  function createService(initial: readonly WorkoutSession[] = [second, first]) {
    const sessions = signal(initial);
    TestBed.configureTestingModule({ providers: [{
      provide: SessionService,
      useValue: { sessions: sessions.asReadonly(), storageError: signal(null) }
    }] });
    return { service: TestBed.inject(PerformanceService), sessions };
  }

  it('aggregates repetitions, time, attempts and distinct sessions across completed and partial workouts', () => {
    const { service } = createService();
    expect(service.getExerciseStatistics('test-move')).toMatchObject({
      sessionCount: 2, attemptCount: 17, totalRepetitions: 210,
      totalRecordedSeconds: 135
    });
  });

  it('uses only repetition sets and AMRAP max-reps sets for set records and averages', () => {
    const { service } = createService();
    expect(service.getExerciseStatistics('test-move')).toMatchObject({
      bestSingleSet: 20, averageRepetitionsPerSet: 12, regularSetCount: 4
    });
  });

  it('uses dedicated holds for the longest hold and records configured AMRAP durations separately', () => {
    const { service } = createService();
    expect(service.getExerciseStatistics('test-move')).toMatchObject({
      longestHoldSeconds: 40, holdCount: 2,
      timedAmrapRecords: [
        { durationSeconds: 60, bestRepetitions: 35 },
        { durationSeconds: 120, bestRepetitions: 60 }
      ]
    });
  });

  it('maps all methods, preserves distance and calories and identifies active recovery', () => {
    const { service } = createService([first]);
    expect(service.entries()).toHaveLength(13);
    expect(service.entries().find(entry => entry.role === 'recovery')?.result.reps).toBe(2);
    expect(service.entries().find(entry => entry.block.id === 'distance')?.result.distanceMeters).toBe(1000.5);
    expect(service.entries().find(entry => entry.block.id === 'calories')?.result.calories).toBe(15.5);
    expect(service.getExerciseStatistics('test-move').totalRepetitions).toBe(100);
  });

  it('sorts chronologically and recalculates after session removal', () => {
    const { service, sessions } = createService();
    expect(service.entries()[0].sessionId).toBe('first');
    expect(service.entries().at(-1)?.sessionId).toBe('second');
    sessions.set([first]);
    expect(service.getExerciseStatistics('test-move').totalRepetitions).toBe(100);
    expect(service.getExerciseStatistics('test-move').bestSingleSet).toBe(18);
  });

  it('returns empty statistics without inventing personal records', () => {
    const { service } = createService([]);
    expect(service.recordedExerciseIds()).toEqual([]);
    expect(service.getExerciseStatistics('missing')).toEqual({
      sessionCount: 0, attemptCount: 0, totalRepetitions: 0, totalRecordedSeconds: 0,
      bestSingleSet: null, averageRepetitionsPerSet: null, longestHoldSeconds: null,
      regularSetCount: 0, holdCount: 0, timedAmrapRecords: []
    });
  });

  it('keeps valid zero records distinct from missing values', () => {
    const zero = sessionFixture({ plannedWorkout: workoutFixture(blocks), results: [
      { blockId: 'reps', exercises: [{ plannedExerciseId: 'r', attempt: 1, reps: 0 }] },
      { blockId: 'hold', exercises: [{ plannedExerciseId: 'h', attempt: 1, seconds: 0 }] },
      { blockId: 'timed60', exercises: [{ plannedExerciseId: 't', attempt: 1, reps: 0 }] }
    ] });
    const { service } = createService([zero]);
    expect(service.getExerciseStatistics('test-move')).toMatchObject({
      bestSingleSet: 0, averageRepetitionsPerSet: 0, longestHoldSeconds: 0,
      timedAmrapRecords: [{ durationSeconds: 60, bestRepetitions: 0 }]
    });
  });

  it('skips missing block and planned exercise references defensively', () => {
    const { service } = createService([sessionFixture({ results: [
      { blockId: 'missing', exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: 99 }] },
      { blockId: 'reps-block', exercises: [{ plannedExerciseId: 'missing', attempt: 1, reps: 99 }] }
    ] })]);
    expect(service.entries()).toEqual([]);
  });

  it('excludes invalid amounts from calculations without dropping zero', () => {
    const { service } = createService([sessionFixture({ results: [{
      blockId: 'reps-block', exercises: [-1, NaN, Infinity, 0].map((reps, index) => ({
        plannedExerciseId: 'planned-push', attempt: index + 1, reps
      }))
    }] })]);
    expect(service.getExerciseStatistics('test-push')).toMatchObject({
      totalRepetitions: 0, bestSingleSet: 0, regularSetCount: 1
    });
  });
});
