import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';
import type { Routine, DayOfWeek } from '../models/routine';
import type { Workout, WorkoutBlock } from '../models/workout';
import type { WorkoutSession } from '../models/session';
import type { RepForgeBackup } from './backup.service';

// Every test gets an in-memory Storage object, never the browser's real data.
export function isolateStorage(): void {
  beforeEach(() => {
    const values = new Map<string, string>();
    const storage: Storage = {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: key => values.get(key) ?? null,
      key: index => [...values.keys()][index] ?? null,
      removeItem: key => { values.delete(key); },
      setItem: (key, value) => { values.set(key, String(value)); }
    };
    vi.stubGlobal('localStorage', storage);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}

export const repsBlock: Extract<WorkoutBlock, { kind: 'reps' }> = {
  id: 'reps-block', kind: 'reps',
  exercise: { id: 'planned-push', exerciseId: 'test-push' },
  sets: 2, reps: 10, restSeconds: 0
};

export function workoutFixture(
  blocks: readonly WorkoutBlock[] = [repsBlock]
): Workout {
  return {
    id: 'test-workout', name: 'Synthetic Workout',
    description: 'Test data only', blocks: structuredClone(blocks)
  };
}

export function sessionFixture(
  overrides: Partial<WorkoutSession> = {}
): WorkoutSession {
  return {
    id: 'test-session', plannedWorkout: workoutFixture(),
    startedAt: '2026-12-01T10:00:00.000Z',
    finishedAt: '2026-12-01T10:10:00.000Z',
    status: 'completed',
    results: [{
      blockId: 'reps-block', exercises: [
        { plannedExerciseId: 'planned-push', attempt: 1, reps: 10 },
        { plannedExerciseId: 'planned-push', attempt: 2, reps: 0 }
      ]
    }],
    ...overrides
  };
}

export function routineFixture(): Routine {
  const weekdays: readonly DayOfWeek[] = [
    'monday', 'tuesday', 'wednesday', 'thursday',
    'friday', 'saturday', 'sunday'
  ];
  return {
    id: 'test-routine', name: 'Synthetic Week', description: '',
    days: weekdays.map(day => ({
      day, workoutIds: day === 'monday' ? ['test-workout'] : []
    }))
  };
}

export function backupFixture(): RepForgeBackup {
  return {
    format: 'repforge-backup', version: 1,
    exportedAt: '2026-12-01T12:00:00.000Z',
    data: {
      workouts: [workoutFixture()], routine: routineFixture(),
      sessions: [sessionFixture()], progression: ['test-level'],
      preferences: { theme: 'light', activeRoutineId: null },
      exerciseSelection: 'test-push'
    }
  };
}
