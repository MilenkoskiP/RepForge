import { RoutineService } from './routine.service';
import { isolateStorage, routineFixture } from './service-test-helpers';
import type { Routine } from '../models/routine';

describe('RoutineService', () => {
  isolateStorage();
  const key = 'repforge.routine.v1';

  it('saves and reloads all seven weekdays, including rest days', () => {
    const service = new RoutineService();
    expect(service.routine()).toBeNull();
    expect(service.saveRoutine(routineFixture())).toBe(true);
    expect(new RoutineService().routine()).toEqual(routineFixture());
  });

  it('allows the same workout on different days and preserves unavailable references for the planner', () => {
    const routine = routineFixture();
    const updated: Routine = {
      ...routine, days: routine.days.map(day => ({
        ...day, workoutIds: ['not-in-current-catalog']
      }))
    };
    const service = new RoutineService();
    expect(service.saveRoutine(updated)).toBe(true);
    expect(new RoutineService().routine()).toEqual(updated);
  });

  it('rejects duplicate assignments within one day without changing saved data', () => {
    const service = new RoutineService();
    service.saveRoutine(routineFixture());
    const stored = localStorage.getItem(key);
    const routine = routineFixture();
    expect(service.saveRoutine({
      ...routine, days: routine.days.map(day => ({
        ...day, workoutIds: ['test-workout', 'test-workout']
      }))
    })).toBe(false);
    expect(localStorage.getItem(key)).toBe(stored);
    expect(service.routine()).toEqual(routine);
  });

  it('rejects invalid or duplicate weekdays and missing required fields on load', () => {
    const routine = routineFixture();
    const { name: _name, ...withoutName } = routine;
    const invalid: readonly unknown[] = [
      null, [], withoutName, { ...routine, name: ' ' },
      { ...routine, days: routine.days.slice(1) },
      { ...routine, days: routine.days.map(day => ({ ...day, day: 'monday' })) },
      { ...routine, days: [{ day: 'funday', workoutIds: [] }, ...routine.days.slice(1)] },
      { ...routine, days: [{ day: 'monday', workoutIds: [''] }, ...routine.days.slice(1)] },
      { ...routine, days: [null, ...routine.days.slice(1)] }
    ];
    for (const value of invalid) {
      const stored = JSON.stringify(value);
      localStorage.setItem(key, stored);
      const service = new RoutineService();
      expect(service.routine()).toBeNull();
      expect(service.storageError()).toContain('could not be loaded');
      expect(service.saveRoutine(routine)).toBe(false);
      expect(localStorage.getItem(key)).toBe(stored);
    }
  });

  it('protects malformed JSON and handles storage read errors', () => {
    localStorage.setItem(key, '{');
    expect(new RoutineService().storageError()).toContain('could not be loaded');
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    expect(new RoutineService().saveRoutine(routineFixture())).toBe(false);
  });

  it('does not update state after a failed save and supports retry', () => {
    const service = new RoutineService();
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(service.saveRoutine(routineFixture())).toBe(false);
    expect(service.routine()).toBeNull();
    expect(service.storageError()).toContain('could not be saved');
    write.mockRestore();
    expect(service.saveRoutine(routineFixture())).toBe(true);
    expect(service.storageError()).toBeNull();
  });
});
