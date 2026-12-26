import { TestBed } from '@angular/core/testing';
import { BackupService } from './backup.service';
import { SessionService } from './session.service';
import { backupFixture, isolateStorage, sessionFixture, workoutFixture } from './service-test-helpers';

describe('BackupService', () => {
  isolateStorage();
  it('round trips numerical and categorical feedback, notes and IDs through version 1 JSON and refresh', async () => {
    const session = sessionFixture({ difficultyRating: 10, difficulty: 'hard', notes: 'Keep technique steady.', results: [{
      blockId: 'reps-block', exercises: [
        { plannedExerciseId: 'planned-push', attempt: 1, reps: 10, difficultyRating: 1, difficulty: 'easy' }
      ]
    }] });
    const backup = { ...backupFixture(), data: { ...backupFixture().data, sessions: [session] } };
    const backupService = service();
    const parsed = await backupService.readBackup(fileWithText(JSON.stringify(backup)));
    backupService.restoreBackup(parsed);
    expect(backupService.createBackup().data.sessions).toEqual([session]);
    expect(new SessionService().sessions()).toEqual([session]);
    const previous = localStorage.getItem('repforge.sessions.v1');
    expect(() => backupService.restoreBackup({ ...backup, data: { ...backup.data, sessions: [{ ...session, difficultyRating: 0 }] } })).toThrow();
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(previous);
  });
  const keys = [
    'repforge.workouts.v1', 'repforge.routine.v1', 'repforge.sessions.v1',
    'repforge.progression.v1', 'repforge.preferences.v1', 'repforge.progress-selection.v1'
  ];

  function service(): BackupService {
    TestBed.configureTestingModule({});
    return TestBed.inject(BackupService);
  }

  // readBackup uses the standard File.text API; this keeps the fixture independent of jsdom's File support.
  function fileWithText(content: string): File {
    const file = new File([], 'synthetic.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => content });
    return file;
  }

  it('reads and validates a JSON backup without writing anything', async () => {
    const backup = backupFixture();
    expect(await service().readBackup(fileWithText(JSON.stringify(backup)))).toEqual(backup);
    expect(localStorage.length).toBe(0);
  });

  it('rejects malformed JSON, unsupported versions and unreadable files', async () => {
    const backupService = service();
    await expect(backupService.readBackup(fileWithText('{'))).rejects.toThrow('valid JSON');
    await expect(backupService.readBackup(fileWithText(JSON.stringify({
      ...backupFixture(), version: 2
    })))).rejects.toThrow('Unsupported backup version');
    const unreadable = new File([], 'unreadable.json');
    Object.defineProperty(unreadable, 'text', { value: async () => { throw new Error('Read failed'); } });
    await expect(backupService.readBackup(unreadable)).rejects.toThrow('Unable to read');
  });

  it('restores all six keys, preserves unrelated storage and exports the same data', () => {
    const backupService = service();
    localStorage.setItem('unrelated', 'leave alone');
    backupService.restoreBackup(backupFixture());
    expect(backupService.createBackup().data).toEqual(backupFixture().data);
    expect(localStorage.getItem('repforge.progress-selection.v1')).toBe('test-push');
    expect(localStorage.getItem('unrelated')).toBe('leave alone');
    // Service signals are refreshed by the existing Settings reload after restoration.
    expect(new SessionService().sessions()).toHaveLength(1);
  });

  it('removes only the corresponding keys for null backup sections', () => {
    const backupService = service();
    backupService.restoreBackup(backupFixture());
    backupService.restoreBackup({ ...backupFixture(), data: {
      workouts: null, routine: null, sessions: null, progression: null,
      preferences: null, exerciseSelection: null
    } });
    expect(keys.map(key => localStorage.getItem(key))).toEqual(keys.map(() => null));
  });

  it('preserves every original key when invalid restoration is attempted', () => {
    const backupService = service();
    backupService.restoreBackup(backupFixture());
    const previous = keys.map(key => localStorage.getItem(key));
    expect(() => backupService.restoreBackup({ ...backupFixture(), data: {
      ...backupFixture().data, sessions: [{ corrupt: true }]
    } })).toThrow('Invalid workout history');
    expect(keys.map(key => localStorage.getItem(key))).toEqual(previous);
  });

  it('blocks importing during an active workout without changing stored data', () => {
    const backupService = service();
    TestBed.inject(SessionService).startSession(workoutFixture());
    expect(() => backupService.restoreBackup(backupFixture())).toThrow('Finish or cancel');
    expect(localStorage.length).toBe(0);
  });

  it('rolls back all keys after a one-time storage write failure', () => {
    const backupService = service();
    backupService.restoreBackup(backupFixture());
    const previous = keys.map(key => localStorage.getItem(key));
    const originalSet = localStorage.setItem.bind(localStorage);
    let writes = 0;
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (++writes === 2) { throw new Error('Storage full'); }
      originalSet(key, value);
    });
    expect(() => backupService.restoreBackup({ ...backupFixture(), data: {
      ...backupFixture().data, progression: []
    } })).toThrow('Your original training data has been restored');
    expect(keys.map(key => localStorage.getItem(key))).toEqual(previous);
  });

  it('reports when persistent storage failure also prevents rollback', () => {
    const backupService = service();
    backupService.restoreBackup(backupFixture());
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    expect(() => backupService.restoreBackup(backupFixture())).toThrow('could not be fully restored');
  });

  it('refuses to export unreadable JSON instead of silently replacing it with null', () => {
    const backupService = service();
    localStorage.setItem(keys[0], '{');
    expect(() => backupService.createBackup()).toThrow('Unable to export saved data');
    expect(localStorage.getItem(keys[0])).toBe('{');
  });

  it('exports an empty version 1 backup that passes import validation without changing storage', async () => {
    const backupService = service();
    localStorage.setItem('unrelated', 'leave alone');
    const write = vi.spyOn(localStorage, 'setItem');
    const remove = vi.spyOn(localStorage, 'removeItem');
    const clear = vi.spyOn(localStorage, 'clear');
    const backup = backupService.createBackup();
    expect(backup.format).toBe('repforge-backup');
    expect(backup.version).toBe(1);
    expect(backup.data).toEqual({
      workouts: null, routine: null, sessions: null, progression: null,
      preferences: null, exerciseSelection: null
    });
    expect(await backupService.readBackup(fileWithText(JSON.stringify(backup)))).toEqual(backup);
    expect(localStorage.getItem('unrelated')).toBe('leave alone');
    expect(localStorage.length).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it.each([
    { key: keys[0], value: '{}', error: 'Invalid custom workout data' },
    { key: keys[1], value: '{}', error: 'Invalid weekly routine data' },
    { key: keys[2], value: JSON.stringify([sessionFixture({ difficultyRating: 11 })]), error: 'Invalid workout history data' },
    { key: keys[3], value: '["duplicate","duplicate"]', error: 'Invalid skill progression data' },
    { key: keys[4], value: '{"theme":"purple","activeRoutineId":null}', error: 'Invalid user preferences' },
    { key: keys[5], value: '', error: 'Invalid exercise selection' }
  ])('refuses a download for invalid $key without changing any stored data or creating a download', ({ key, value, error }) => {
    const backupService = service();
    backupService.restoreBackup(backupFixture());
    localStorage.setItem('unrelated', 'leave alone');
    localStorage.setItem(key, value);
    const snapshot = (): readonly (readonly [string, string | null])[] =>
      [...keys, 'unrelated'].map(storageKey => [storageKey, localStorage.getItem(storageKey)] as const);
    const before = snapshot();
    const write = vi.spyOn(localStorage, 'setItem');
    const remove = vi.spyOn(localStorage, 'removeItem');
    const clear = vi.spyOn(localStorage, 'clear');
    const createElement = vi.spyOn(document, 'createElement');
    expect(() => backupService.downloadBackup()).toThrow(error);
    expect(snapshot()).toEqual(before);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });
});
