import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import type { Workout, WorkoutBlock } from '../models/workout';
import { CustomWorkoutService } from './custom-workout.service';
import { DataService } from './data.service';
import { RecommendationService } from './recommendation.service';
import { SessionService } from './session.service';
import { isolateStorage, repsBlock, sessionFixture, workoutFixture } from './service-test-helpers';

describe('RecommendationService', () => {
  isolateStorage();

  function create() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return {
      service: TestBed.inject(RecommendationService), data: TestBed.inject(DataService),
      history: TestBed.inject(SessionService), custom: TestBed.inject(CustomWorkoutService),
      http: TestBed.inject(HttpTestingController)
    };
  }

  function load(data: DataService, http: HttpTestingController, workouts: readonly Workout[]): void {
    data.loadData();
    http.expectOne('data/workouts.json').flush(workouts);
    for (const name of ['exercises', 'routines', 'progressions']) { http.expectOne(`data/${name}.json`).flush([]); }
    http.verify();
  }

  function record(history: SessionService, workout: Workout): void {
    expect(history.startSession(workout)).toBe(true);
    const block = workout.blocks[0];
    if (block.kind !== 'reps') { throw new Error('Synthetic fixture must use repetitions.'); }
    expect(history.recordBlockResult({ blockId: block.id, exercises: [
      { plannedExerciseId: block.exercise.id, attempt: 1, reps: block.reps },
      { plannedExerciseId: block.exercise.id, attempt: 2, reps: block.reps }
    ] }, true)).toBe(true);
    expect(history.finishSession({ exercises: [{ blockId: block.id, plannedExerciseId: block.exercise.id, difficultyRating: 3 }] })).not.toBeNull();
  }

  it('recomputes after real session additions and deletion without writing recommendation storage', () => {
    vi.useFakeTimers();
    try {
      const { service, data, http, history } = create();
      load(data, http, [workoutFixture()]);
      const writes = vi.spyOn(localStorage, 'setItem');
      expect(service.forWorkout('test-workout')[0].outcome).toBe('insufficient-information');
      vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
      record(history, workoutFixture());
      expect(service.forWorkout('test-workout')[0].outcome).toBe('insufficient-information');
      vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
      record(history, workoutFixture());
      expect(service.forWorkout('test-workout')[0].outcome).toBe('increase');
      expect(writes.mock.calls.map(call => call[0])).toEqual(['repforge.sessions.v1', 'repforge.sessions.v1']);
      expect(history.deleteSession(history.sessions()[0].id)).toBe(true);
      expect(service.forWorkout('test-workout')[0].outcome).toBe('insufficient-information');
      expect(service.forWorkout('absent')).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  it('reacts to real timed saves, preserves reports and never persists recommendations', () => {
    vi.useFakeTimers();
    try {
      const block: WorkoutBlock = { id: 'timed', kind: 'amrap', mode: 'max-output', seconds: 60, metric: 'reps', exercise: repsBlock.exercise };
      const workout = workoutFixture([block]);
      const { service, data, http, history } = create();
      load(data, http, [workout]);
      const writes = vi.spyOn(localStorage, 'setItem');
      for (const day of [1, 2]) {
        vi.setSystemTime(new Date(`2026-12-0${day}T10:00:00Z`));
        history.startSession(workout);
        history.recordBlockResult({ blockId: block.id, exercises: [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, reps: 20 + day }] }, true);
        history.finishSession({
          exercises: [{ blockId: block.id, plannedExerciseId: repsBlock.exercise.id, difficultyRating: 3 }],
          blockTiming: [{ blockId: block.id, timing: { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true } }]
        });
      }
      expect(service.forWorkout(workout.id)[0].suggestedTarget).toEqual({ kind: 'time-box', seconds: 65 });
      expect(writes.mock.calls.map(call => call[0])).toEqual(['repforge.sessions.v1', 'repforge.sessions.v1']);
      vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
      history.startSession(workout);
      history.recordBlockResult({ blockId: block.id, exercises: [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, reps: 30, difficultyRating: 3 }] }, true);
      history.finishSession();
      expect(service.forWorkout(workout.id)[0].outcome).toBe('insufficient-information');
      expect(service.forWorkout(workout.id)[0].reasons.map(reason => reason.code)).toContain('unverified-timing');
    } finally { vi.useRealTimers(); }
  });

  it('recomputes after custom workout edits/deletion and leaves historical snapshots untouched', () => {
    const workout = workoutFixture();
    const sessions = [1, 2].map(day => sessionFixture({
      id: `session-${day}`, finishedAt: `2026-12-0${day}T10:10:00Z`, results: [{
        blockId: repsBlock.id, exercises: [1, 2].map(attempt => ({
          plannedExerciseId: repsBlock.exercise.id, attempt, reps: 10, difficultyRating: 3
        }))
      }]
    }));
    localStorage.setItem('repforge.workouts.v1', JSON.stringify([workout]));
    localStorage.setItem('repforge.sessions.v1', JSON.stringify(sessions));
    const { service, data, http, custom } = create();
    load(data, http, []);
    expect(service.forWorkout(workout.id)[0].outcome).toBe('increase');
    const snapshot = localStorage.getItem('repforge.sessions.v1');
    const blocks: readonly WorkoutBlock[] = [{ ...repsBlock, reps: 11 }];
    expect(custom.updateWorkout(workout.id, workout.name, workout.description, blocks)).not.toBeNull();
    expect(service.forWorkout(workout.id)[0].reasons.some(reason => reason.code === 'incompatible-configuration')).toBe(true);
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(snapshot);
    expect(custom.deleteWorkout(workout.id)).toBe(true);
    expect(service.recommendations()).toEqual([]);
  });

  it('recomputes after catalog loading and refresh, including current configuration changes', () => {
    const { service, data, http } = create();
    expect(service.recommendations()).toEqual([]);
    data.loadData();
    expect(service.loading()).toBe(true);
    expect(service.recommendations()).toEqual([]);
    http.expectOne('data/workouts.json').flush([workoutFixture()]);
    for (const name of ['exercises', 'routines', 'progressions']) { http.expectOne(`data/${name}.json`).flush([]); }
    expect(service.recommendations()[0].currentTarget.amount).toEqual({ kind: 'reps', reps: 10 });
    load(data, http, [workoutFixture([{ ...repsBlock, reps: 12 }])]);
    expect(service.recommendations()[0].currentTarget.amount).toEqual({ kind: 'reps', reps: 12 });
  });

  it('does not present source failures as an empty reliable training history', () => {
    localStorage.setItem('repforge.sessions.v1', 'invalid JSON');
    const { service, data, http } = create();
    load(data, http, [workoutFixture()]);
    expect(service.sourceError()).toBe('Saved workout sessions could not be loaded.');
    expect(service.recommendations()).toEqual([]);
  });

  it('exposes loading/data errors and rejects colliding workout identities', () => {
    const workouts = signal<readonly Workout[]>([workoutFixture()]);
    const loading = signal(false);
    const error = signal<string | null>(null);
    const custom = signal<readonly Workout[]>([]);
    const storageError = signal<string | null>(null);
    TestBed.configureTestingModule({ providers: [
      { provide: DataService, useValue: { workouts, loading, error } },
      { provide: CustomWorkoutService, useValue: { workouts: custom, storageError } },
      { provide: SessionService, useValue: { sessions: signal([]), storageError: signal(null) } }
    ] });
    const service = TestBed.inject(RecommendationService);
    expect(service.recommendations()).toHaveLength(1);
    loading.set(true);
    expect(service.recommendations()).toEqual([]);
    loading.set(false); error.set('Data unavailable');
    expect(service.sourceError()).toBe('Data unavailable');
    expect(service.recommendations()).toEqual([]);
    error.set(null); storageError.set('Custom workouts unavailable');
    expect(service.sourceError()).toBe('Custom workouts unavailable');
    storageError.set(null); custom.set([workoutFixture()]);
    expect(service.sourceError()).toBe('Workout identities are ambiguous across workout sources.');
    expect(service.recommendations()).toEqual([]);
    custom.set([]);
    expect(service.sourceError()).toBeNull();
    expect(service.recommendations()).toHaveLength(1);
  });
});
