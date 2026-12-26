import { TestBed } from '@angular/core/testing';
import type { BlockTimingFeedback, BlockTimingEvidence } from '../models/session';
import type { WorkoutBlock } from '../models/workout';
import { BackupService } from './backup.service';
import { SessionService } from './session.service';
import { isolateStorage, sessionFixture, workoutFixture } from './service-test-helpers';

const block: WorkoutBlock = { id: 'a', kind: 'amrap', mode: 'max-output', seconds: 60, metric: 'reps', exercise: { id: 'p', exerciseId: 'push-up' } };
const timing: BlockTimingEvidence = { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true };

describe('Session timing feedback and backup compatibility', () => {
  isolateStorage();
  function start(record = true): SessionService {
    const service = TestBed.inject(SessionService);
    expect(service.startSession(workoutFixture([block]))).toBe(true);
    if (record) { expect(service.recordBlockResult({ blockId: block.id, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 22 }] }, true)).toBe(true); }
    return service;
  }

  it('saves/reloads optional timing, retains historical records and survives an actual JSON backup round trip', async () => {
    const historical = sessionFixture();
    const oldJson = JSON.stringify(historical);
    localStorage.setItem('repforge.sessions.v1', JSON.stringify([historical]));
    localStorage.setItem('unrelated', 'keep');
    const service = start();
    expect(service.finishSession({ blockTiming: [{ blockId: block.id, timing }] })?.results[0].timing).toEqual(timing);
    expect(JSON.stringify(service.sessions()[1])).toBe(oldJson);
    const backup = TestBed.inject(BackupService);
    const json = JSON.stringify(backup.createBackup());
    expect(JSON.parse(json).version).toBe(1);
    localStorage.removeItem('repforge.sessions.v1');
    backup.restoreBackup(await backup.readBackup({ text: async () => json } as File));
    TestBed.resetTestingModule();
    expect(TestBed.inject(SessionService).sessions()[0].results[0].timing).toEqual(timing);
    expect(JSON.stringify(TestBed.inject(SessionService).sessions()[1])).toBe(oldJson);
    expect(localStorage.getItem('unrelated')).toBe('keep');
  });

  it('keeps no-report sessions optional and does not copy planned seconds or timestamps', () => {
    const saved = start().finishSession();
    expect(saved?.results[0].timing).toBeUndefined();
    expect(saved?.results[0].durationSeconds).toBeUndefined();
  });

  it('retains explicit negative EMOM evidence and permits clearing an existing active report', () => {
    const service = TestBed.inject(SessionService);
    const emom: WorkoutBlock = { id: 'e', kind: 'emom', minutes: 1, minutePattern: [{ tasks: [{ exercise: block.exercise, amount: { kind: 'reps', reps: 5 } }] }] };
    service.startSession(workoutFixture([emom]));
    service.recordBlockResult({ blockId: emom.id, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 4 }] }, true);
    expect(service.finishSession({ blockTiming: [{ blockId: emom.id, timing: { kind: 'emom', source: 'user-reported', allScheduledMinutesFollowed: false } }] })?.results[0].timing).toMatchObject({ allScheduledMinutesFollowed: false });
    service.startSession(workoutFixture([block]));
    service.recordBlockResult({ blockId: block.id, timing, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 20 }] }, true);
    expect(service.finishSession({ blockTiming: [{ blockId: block.id }] })?.results[0].timing).toBeUndefined();
  });

  it.each([
    [{ blockId: 'missing', timing }], [{ blockId: block.id, timing }, { blockId: block.id, timing }],
    [{ blockId: block.id, timing: { ...timing, source: 'measured' } }],
    [{ blockId: block.id, timing: { ...timing, elapsedSeconds: NaN } }],
    [{ blockId: block.id, timing: { kind: 'emom', source: 'user-reported', allScheduledMinutesFollowed: true } }]
  ].map(blockTiming => ({ blockTiming })))('rejects invalid timing references or values without losing active output %#', ({ blockTiming }) => {
    const service = start();
    expect(service.finishSession({ blockTiming: blockTiming as readonly BlockTimingFeedback[] })).toBeNull();
    expect(service.activeSession()?.results[0].exercises[0].reps).toBe(22);
    expect(service.sessions()).toEqual([]);
    expect(service.storageError()).toContain('Timing feedback');
  });

  it('does not manufacture a missing block result for a timing report', () => {
    const service = start(false);
    expect(service.finishSession({ blockTiming: [{ blockId: block.id, timing }] })).toBeNull();
    expect(service.activeSession()?.results).toEqual([]);
  });

  it('preserves evidence and output on failed save and permits retry', () => {
    const service = start();
    const before = JSON.stringify(service.activeSession());
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    const feedback = { blockTiming: [{ blockId: block.id, timing }] };
    expect(service.finishSession(feedback)).toBeNull();
    expect(JSON.stringify(service.activeSession())).toBe(before);
    write.mockRestore();
    expect(service.finishSession(feedback)?.results[0].timing).toEqual(timing);
  });
});
