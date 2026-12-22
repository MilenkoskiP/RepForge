import { SessionService } from './session.service';
import { isolateStorage, workoutFixture, sessionFixture, repsBlock } from './service-test-helpers';
import type { BlockResult } from '../models/session';

describe('SessionService', () => {
  isolateStorage();
  const key = 'repforge.sessions.v1';
  const result: BlockResult = {
    blockId: 'reps-block',
    exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: 0 }]
  };

  it('starts one session with a separate snapshot of the plan', () => {
    const service = new SessionService();
    const workout = workoutFixture();
    expect(service.startSession(workout)).toBe(true);
    expect(service.activeSession()?.plannedWorkout).toEqual(workout);
    expect(service.activeSession()?.plannedWorkout).not.toBe(workout);
    expect(service.activeSession()?.results).toEqual([]);
    expect(service.startSession(workout)).toBe(false);
  });

  it('rejects empty and malformed workout plans before starting', () => {
    const service = new SessionService();
    expect(service.startSession(workoutFixture([]))).toBe(false);
    expect(service.startSession(workoutFixture([{
      id: 'bad', kind: 'reps', exercise: { id: 'p', exerciseId: 'test' },
      sets: -1, reps: 10
    }]))).toBe(false);
    expect(service.activeSession()).toBeNull();
  });

  it('records zero, replaces a block result and updates its completion flag', () => {
    const service = new SessionService();
    expect(service.recordBlockResult(result, true)).toBe(false);
    service.startSession(workoutFixture());
    expect(service.recordBlockResult(result, true)).toBe(true);
    expect(service.activeSession()?.completedBlockIds).toEqual(['reps-block']);
    expect(service.recordBlockResult(result, false)).toBe(true);
    expect(service.activeSession()?.results).toEqual([result]);
    expect(service.activeSession()?.results[0]).not.toBe(result);
    expect(service.activeSession()?.completedBlockIds).toEqual([]);
  });

  it('rejects invalid amounts, attempts and references without changing results', () => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    const invalid: readonly BlockResult[] = [
      { ...result, blockId: 'missing' },
      { ...result, completedRounds: -1 },
      ...[-1, NaN, Infinity].map(reps => ({
        ...result, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps }]
      })),
      { ...result, exercises: [{ plannedExerciseId: 'missing', attempt: 1, reps: 2 }] },
      { ...result, exercises: [{ plannedExerciseId: 'planned-push', attempt: 0, reps: 2 }] }
    ];
    for (const entry of invalid) {
      expect(service.recordBlockResult(entry, true)).toBe(false);
    }
    expect(service.activeSession()?.results).toEqual([]);
  });

  it('saves a completed session and recovers it in a fresh service', () => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult(result, true);
    const saved = service.finishSession();
    expect(saved?.status).toBe('completed');
    expect(saved?.results).toEqual([result]);
    expect(Date.parse(saved?.finishedAt ?? '')).toBeGreaterThanOrEqual(
      Date.parse(saved?.startedAt ?? '')
    );
    expect(service.activeSession()).toBeNull();
    expect(new SessionService().sessions()).toEqual([saved]);
  });

  it('saves unfinished work as partial and cancels without writing history', () => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult(result, false);
    expect(service.finishSession()?.status).toBe('partial');
    const stored = localStorage.getItem(key);
    service.startSession(workoutFixture());
    service.cancelSession();
    expect(service.activeSession()).toBeNull();
    expect(localStorage.getItem(key)).toBe(stored);
    expect(service.finishSession()).toBeNull();
  });

  it('keeps active sessions in memory across service use, but does not recover them after reload', () => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult(result, false);
    expect(service.activeSession()?.results).toHaveLength(1);
    expect(new SessionService().activeSession()).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('keeps an active session and previous history when saving fails, allowing retry', () => {
    localStorage.setItem(key, JSON.stringify([sessionFixture()]));
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult(result, true);
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(service.finishSession()).toBeNull();
    expect(service.activeSession()).not.toBeNull();
    expect(service.sessions()).toHaveLength(1);
    expect(service.storageError()).toContain('could not be saved');
    write.mockRestore();
    expect(service.finishSession()?.status).toBe('completed');
    expect(service.sessions()).toHaveLength(2);
  });

  it('does not remove history from state when deletion fails', () => {
    localStorage.setItem(key, JSON.stringify([sessionFixture()]));
    const service = new SessionService();
    expect(service.deleteSession('missing')).toBe(false);
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(service.deleteSession('test-session')).toBe(false);
    expect(service.sessions()).toHaveLength(1);
    write.mockRestore();
    expect(service.deleteSession('test-session')).toBe(true);
    expect(new SessionService().sessions()).toEqual([]);
  });

  it('protects malformed JSON, nested corrupted records and duplicate IDs from overwrite', () => {
    for (const stored of [
      '{', JSON.stringify([{ ...sessionFixture(), results: [null] }]),
      JSON.stringify([sessionFixture(), sessionFixture()])
    ]) {
      localStorage.setItem(key, stored);
      const service = new SessionService();
      expect(service.storageError()).not.toBeNull();
      expect(service.sessions()).toEqual([]);
      expect(service.startSession(workoutFixture())).toBe(false);
      expect(service.deleteSession('test-session')).toBe(false);
      expect(localStorage.getItem(key)).toBe(stored);
    }
  });

  it('reports a storage read failure and prevents replacement writes', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    const service = new SessionService();
    expect(service.storageError()).toContain('could not be loaded');
    expect(service.startSession(workoutFixture())).toBe(false);
  });

  it.each([1, 5, 10])('persists exercise and overall ratings of %s with notes, IDs and legacy feedback intact', rating => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult({ ...result, exercises: [
      { ...result.exercises[0], difficulty: 'hard' },
      { ...result.exercises[0], attempt: 2, reps: 9 }
    ] }, true);
    const id = service.activeSession()?.id;
    const saved = service.finishSession({ difficultyRating: rating, notes: '  Keep elbows steady.  ', exercises: [
      { blockId: result.blockId, plannedExerciseId: 'planned-push', difficultyRating: rating }
    ] });
    expect(saved?.id).toBe(id);
    expect(saved?.difficultyRating).toBe(rating);
    expect(saved?.notes).toBe('Keep elbows steady.');
    expect(saved?.results[0].exercises.map(entry => entry.difficultyRating)).toEqual([rating, rating]);
    expect(saved?.results[0].exercises[0].difficulty).toBe('hard');
    expect(new SessionService().sessions()).toEqual([saved]);
  });

  it.each([0, 11, -1, 1.5, NaN, Infinity])('rejects invalid feedback %s before writing or clearing active results', difficultyRating => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult(result, false);
    const active = service.activeSession();
    const write = vi.spyOn(localStorage, 'setItem');
    expect(service.finishSession({ difficultyRating })).toBeNull();
    expect(service.finishSession({ exercises: [{ blockId: result.blockId, plannedExerciseId: 'planned-push', difficultyRating }] })).toBeNull();
    expect(service.activeSession()).toBe(active);
    expect(write).not.toHaveBeenCalled();
  });

  it('keeps ratings independent across exercises, blocks and work/recovery roles', () => {
    const service = new SessionService();
    const work = { id: 'work', exerciseId: 'test-push' };
    const recovery = { id: 'recovery', exerciseId: 'test-push' };
    service.startSession(workoutFixture([
      { id: 'interval', kind: 'interval', rounds: 1, stations: [{ work: { exercise: work, amount: { kind: 'reps', reps: 10 } },
        recovery: { kind: 'active', task: { exercise: recovery, amount: { kind: 'time', seconds: 20 } } } }] },
      repsBlock
    ]));
    service.recordBlockResult({ blockId: 'interval', exercises: [
      { plannedExerciseId: 'work', attempt: 1, reps: 10 },
      { plannedExerciseId: 'recovery', attempt: 2, seconds: 20 }
    ] }, true);
    service.recordBlockResult(result, false);
    const saved = service.finishSession({ difficultyRating: 9, exercises: [
      { blockId: 'interval', plannedExerciseId: 'work', difficultyRating: 7 },
      { blockId: 'interval', plannedExerciseId: 'recovery', difficultyRating: 2 }
    ] });
    expect(saved?.status).toBe('partial');
    expect(saved?.results[0].exercises.map(entry => entry.difficultyRating)).toEqual([7, 2]);
    expect(saved?.results[1].exercises[0].difficultyRating).toBeUndefined();
    expect(saved?.difficultyRating).toBe(9);
  });

  it('rejects feedback for absent or unmeasured results and duplicate group feedback', () => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    const entry = { blockId: result.blockId, plannedExerciseId: 'planned-push', difficultyRating: 5 };
    expect(service.finishSession({ exercises: [entry] })).toBeNull();
    service.recordBlockResult({ ...result, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1 }] }, false);
    expect(service.finishSession({ exercises: [entry] })).toBeNull();
    service.recordBlockResult(result, false);
    expect(service.finishSession({ exercises: [entry, entry] })).toBeNull();
    expect(service.finishSession({ exercises: [{ ...entry, blockId: 'missing' }] })).toBeNull();
    const saved = service.finishSession({ notes: '  ' });
    expect(saved?.notes).toBeUndefined();
    expect(saved?.difficultyRating).toBeUndefined();
    expect(saved?.results[0].exercises[0].difficultyRating).toBeUndefined();
  });

  it('retries feedback after a failed write without changing performance, then starts with no feedback', () => {
    const service = new SessionService();
    service.startSession(workoutFixture());
    service.recordBlockResult(result, true);
    const active = service.activeSession();
    const feedback = { difficultyRating: 10, notes: 'Technique notes', exercises: [
      { blockId: result.blockId, plannedExerciseId: 'planned-push', difficultyRating: 1 }
    ] };
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    expect(service.finishSession(feedback)).toBeNull();
    expect(service.activeSession()).toBe(active);
    expect(service.sessions()).toEqual([]);
    write.mockRestore();
    expect(service.finishSession(feedback)?.notes).toBe(feedback.notes);
    service.startSession(workoutFixture());
    service.recordBlockResult(result, true);
    expect(service.finishSession()?.difficultyRating).toBeUndefined();
  });

  it('protects invalid stored numerical feedback from overwrite', () => {
    const stored = JSON.stringify([sessionFixture({ difficultyRating: 11 })]);
    localStorage.setItem(key, stored);
    const service = new SessionService();
    expect(service.storageError()).toContain('could not be loaded');
    expect(service.startSession(workoutFixture())).toBe(false);
    expect(localStorage.getItem(key)).toBe(stored);
  });
});
