import { CustomWorkoutService } from './custom-workout.service';
import { isolateStorage, repsBlock, workoutFixture } from './service-test-helpers';

describe('CustomWorkoutService', () => {
  isolateStorage();
  const key = 'repforge.workouts.v1';

  it('trims, saves, reloads, updates the same ID and deletes a workout', () => {
    const service = new CustomWorkoutService();
    const saved = service.addWorkout('  Test  ', '  Description  ', [repsBlock]);
    expect(saved).toMatchObject({ name: 'Test', description: 'Description' });
    expect(new CustomWorkoutService().workouts()).toEqual([saved]);
    const updated = service.updateWorkout(saved?.id ?? '', 'Edited', '', [repsBlock]);
    expect(updated?.id).toBe(saved?.id);
    expect(service.workouts()).toHaveLength(1);
    expect(service.deleteWorkout(saved?.id ?? '')).toBe(true);
    expect(new CustomWorkoutService().workouts()).toEqual([]);
  });

  it('rejects missing names, empty blocks and invalid numeric block configurations', () => {
    const service = new CustomWorkoutService();
    expect(service.addWorkout('  ', '', [repsBlock])).toBeNull();
    expect(service.addWorkout('Test', '', [])).toBeNull();
    expect(service.addWorkout('Test', '', [{ ...repsBlock, sets: -1 }])).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('rejects invalid edits and unknown IDs without changing a valid workout', () => {
    const service = new CustomWorkoutService();
    const saved = service.addWorkout('Test', '', [repsBlock]);
    expect(service.updateWorkout('missing', 'Edited', '', [repsBlock])).toBeNull();
    expect(service.deleteWorkout('missing')).toBe(false);
    expect(service.updateWorkout(saved?.id ?? '', ' ', '', [repsBlock])).toBeNull();
    expect(service.updateWorkout(saved?.id ?? '', 'Edited', '', [
      { ...repsBlock, sets: 0 }
    ])).toBeNull();
    expect(service.workouts()).toEqual([saved]);
  });

  it('protects malformed JSON, duplicate IDs and corrupt nested blocks from overwrite', () => {
    for (const stored of [
      '{', JSON.stringify([workoutFixture(), workoutFixture()]),
      JSON.stringify([workoutFixture([{ id: 'bad', kind: 'emom', minutes: 2, minutePattern: [] }])])
    ]) {
      localStorage.setItem(key, stored);
      const service = new CustomWorkoutService();
      expect(service.storageError()).toContain('could not be loaded');
      expect(service.addWorkout('New', '', [repsBlock])).toBeNull();
      expect(localStorage.getItem(key)).toBe(stored);
    }
  });

  it('retains the previous state and storage when a write fails', () => {
    localStorage.setItem(key, JSON.stringify([workoutFixture()]));
    const service = new CustomWorkoutService();
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(service.deleteWorkout('test-workout')).toBe(false);
    expect(service.workouts()).toEqual([workoutFixture()]);
    expect(service.storageError()).toContain('could not be saved');
  });
});
