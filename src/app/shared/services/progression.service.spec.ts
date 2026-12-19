import { ProgressionService } from './progression.service';
import { isolateStorage } from './service-test-helpers';
import type { ProgressionTrack } from '../models/progression';

describe('ProgressionService', () => {
  isolateStorage();
  const key = 'repforge.progression.v1';
  const track: ProgressionTrack = {
    id: 'test-track', name: 'Synthetic Skill', description: '',
    levels: [
      { id: 'first', exerciseId: 'test-push', requirement: { kind: 'reps', reps: 10 } },
      { id: 'second', exerciseId: 'test-hold', requirement: { kind: 'hold', seconds: 30 } }
    ]
  };

  it('unlocks sequentially at the exact targets, persists and completes the track', () => {
    const service = new ProgressionService();
    expect(service.getLevelStatus(track, 0)).toBe('unlocked');
    expect(service.getLevelStatus(track, 1)).toBe('locked');
    expect(service.completeLevel(track, 'first', 9)).toBe(false);
    expect(service.completeLevel(track, 'first', 10)).toBe(true);
    expect(service.getProgressPercentage(track)).toBe(50);
    expect(new ProgressionService().getCompletedCount(track)).toBe(1);
    expect(service.completeLevel(track, 'second', 30)).toBe(true);
    expect(service.getProgressPercentage(track)).toBe(100);
    expect(service.getLevelStatus(track, 1)).toBe('completed');
    expect(service.completeLevel(track, 'second', 40)).toBe(false);
  });

  it('rejects skipped levels, unknown levels and invalid performance inputs', () => {
    const service = new ProgressionService();
    expect(service.completeLevel(track, 'second', 50)).toBe(false);
    expect(service.completeLevel(track, 'missing', 50)).toBe(false);
    for (const amount of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(service.completeLevel(track, 'first', amount)).toBe(false);
    }
    expect(service.completedLevelIds().size).toBe(0);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('ignores out-of-order stored completion and removes later IDs when the first level is earned', () => {
    localStorage.setItem(key, JSON.stringify(['second']));
    const service = new ProgressionService();
    expect(service.getCompletedCount(track)).toBe(0);
    expect(service.getLevelStatus(track, 1)).toBe('locked');
    expect(service.completeLevel(track, 'first', 10)).toBe(true);
    expect([...service.completedLevelIds()]).toEqual(['first']);
  });

  it('handles an empty track without division by zero or completion', () => {
    const empty = { ...track, levels: [] };
    const service = new ProgressionService();
    expect(service.getProgressPercentage(empty)).toBe(0);
    expect(service.completeLevel(empty, 'first', 10)).toBe(false);
  });

  it('does not unlock a level or return success if persistence fails', () => {
    const service = new ProgressionService();
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(service.completeLevel(track, 'first', 10)).toBe(false);
    expect(service.getCompletedCount(track)).toBe(0);
    expect(service.storageError()).toContain('could not be saved');
    write.mockRestore();
    expect(service.completeLevel(track, 'first', 10)).toBe(true);
    expect(service.storageError()).toBeNull();
  });

  it('does not overwrite unreadable saved progress with a new completion', () => {
    for (const stored of ['{', '{}', '[""]']) {
      localStorage.setItem(key, stored);
      const service = new ProgressionService();
      expect(service.storageError()).toContain('could not be loaded');
      expect(service.completeLevel(track, 'first', 10)).toBe(false);
      expect(localStorage.getItem(key)).toBe(stored);
    }
  });
});
