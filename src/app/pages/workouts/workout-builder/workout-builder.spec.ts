import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { WorkoutBuilder } from './workout-builder';
import { DataService } from '../../../shared/services/data.service';
import { CustomWorkoutService } from '../../../shared/services/custom-workout.service';
import { SessionService } from '../../../shared/services/session.service';
import { isolateStorage, workoutFixture } from '../../../shared/services/service-test-helpers';
import type { Exercise } from '../../../shared/models/exercise';
import type { WorkoutBlock } from '../../../shared/models/workout';

const exercises: readonly Exercise[] = [
  {
    id: 'push-up',
    name: 'Push-Up',
    muscleGroups: [],
    equipment: [],
    trainingTypes: [],
    supportedTargets: ['reps'],
    description: '',
  },
  {
    id: 'plank',
    name: 'Plank',
    muscleGroups: [],
    equipment: [],
    trainingTypes: [],
    supportedTargets: ['hold'],
    holdPosition: 'Top position',
    description: '',
  },
  {
    id: 'dual',
    name: 'Dual target',
    muscleGroups: [],
    equipment: [],
    trainingTypes: [],
    supportedTargets: ['reps', 'hold'],
    description: '',
  },
];

// These tests deliberately use the existing UI/public edit API so they survive extraction.
describe('WorkoutBuilder contracts', () => {
  isolateStorage();
  let fixture: ComponentFixture<WorkoutBuilder>;
  let root: HTMLElement;
  let store: CustomWorkoutService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkoutBuilder],
      providers: [{ provide: DataService, useValue: { exercises: signal(exercises) } }],
    }).compileComponents();
    fixture = TestBed.createComponent(WorkoutBuilder);
    root = fixture.nativeElement;
    store = TestBed.inject(CustomWorkoutService);
    await fixture.whenStable();
  });

  function element<T extends HTMLElement = HTMLElement>(selector: string): T {
    const found = root.querySelector<T>(selector);
    if (!found) {
      throw new Error(`Missing ${selector}`);
    }
    return found;
  }
  function enter(selector: string, value: string): void {
    const field = element<HTMLInputElement>(selector);
    field.value = value;
    field.dispatchEvent(
      new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
    );
    fixture.detectChanges();
  }
  function click(text: string): void {
    const button = [...root.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === text,
    );
    if (!button) {
      throw new Error(`Missing button ${text}`);
    }
    button.click();
    fixture.detectChanges();
  }
  function pick(name = 'Push-Up'): void {
    element('#builder-exercise').dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    click(name);
  }
  function method(value: string): void {
    enter('#builder-method', value);
  }
  function save(): readonly WorkoutBlock[] {
    enter('#workout-name', 'Synthetic builder workout');
    click('Save Workout');
    expect(store.workouts()).toHaveLength(1);
    return store.workouts()[0].blocks;
  }
  function simple(): void {
    pick();
    click('+ Add Exercise Block');
  }

  it('creates ordered reps, holds and both duration executions with zero rest', () => {
    pick();
    enter('#builder-rest', '0');
    click('+ Add Exercise Block');
    method('hold');
    pick('Plank');
    expect(root.textContent).toContain('Hold position: Top position');
    click('+ Add Exercise Block');
    method('duration');
    pick('Plank');
    click('+ Add Duration Block');
    pick();
    click('+ Add Duration Block');
    expect(save()).toMatchObject([
      { kind: 'reps', sets: 3, reps: 10, restSeconds: 0 },
      { kind: 'hold', sets: 3, seconds: 30, restSeconds: 0 },
      { kind: 'duration', execution: 'hold', target: { kind: 'time', seconds: 60 } },
      { kind: 'duration', execution: 'reps' },
    ]);
  });

  it('creates a multitask EMOM, rounds and both open-output AMRAP modes', () => {
    method('emom');
    pick();
    click('+ Add New Minute');
    pick('Plank');
    enter('#task-amount', '60');
    click('+ Add to Previous Minute');
    click('+ Add EMOM Block');
    method('amrap');
    pick();
    click('+ Add Exercise to Round');
    click('+ Add AMRAP Block');
    enter('#amrap-mode', 'max-output');
    pick();
    click('+ Add AMRAP Block');
    enter('#amrap-mode', 'max-reps-sets');
    enter('#amrap-rest', '0');
    click('+ Add AMRAP Block');
    const blocks = save();
    expect(blocks).toMatchObject([
      {
        kind: 'emom',
        minutes: 10,
        minutePattern: [{ tasks: [{ amount: { reps: 10 } }, { amount: { seconds: 60 } }] }],
      },
      { kind: 'amrap', mode: 'rounds', seconds: 600, tasks: [{ amount: { reps: 10 } }] },
      { kind: 'amrap', mode: 'max-output', seconds: 60, metric: 'reps' },
      { kind: 'amrap', mode: 'max-reps-sets', sets: 3, restSeconds: 0 },
    ]);
    expect(blocks[2]).not.toHaveProperty('tasks');
    expect(blocks[2]).not.toHaveProperty('reps');
  });

  it('creates timed-repetition intervals with passive/active recovery and an ordered circuit', () => {
    method('interval');
    pick();
    enter('#task-target-type', 'timed-reps');
    click('Set Work Exercise');
    enter('#interval-rest-seconds', '0');
    click('+ Add Interval Station');
    pick();
    click('Set Work Exercise');
    enter('#interval-recovery-type', 'active');
    pick('Plank');
    click('+ Add Interval Station');
    click('+ Add Interval Block');
    method('circuit');
    pick();
    click('+ Add Exercise to Circuit');
    pick('Plank');
    click('+ Add Exercise to Circuit');
    enter('#circuit-exercise-rest', '0');
    enter('#circuit-round-rest', '0');
    click('+ Add Circuit Block');
    const blocks = save();
    expect(blocks).toMatchObject([
      {
        kind: 'interval',
        rounds: 3,
        stations: [
          {
            work: { amount: { kind: 'time', seconds: 30 } },
            scoreMetric: 'reps',
            recovery: { kind: 'rest', seconds: 0 },
          },
          {
            work: { amount: { kind: 'reps' } },
            recovery: { kind: 'active', task: { exercise: { exerciseId: 'plank' } } },
          },
        ],
      },
      {
        kind: 'circuit',
        tasks: [{ exercise: { exerciseId: 'push-up' } }, { exercise: { exerciseId: 'plank' } }],
        restBetweenExercisesSeconds: 0,
        restBetweenRoundsSeconds: 0,
      },
    ]);
    if (blocks[0].kind === 'interval' && blocks[0].stations[1].recovery.kind === 'active') {
      expect(blocks[0].stations[1].work.exercise.id).not.toBe(
        blocks[0].stations[1].recovery.task.exercise.id,
      );
    }
  });

  it.each(['emom', 'amrap', 'interval', 'circuit'])(
    'preserves unfinished %s across switches and blocks saving',
    (value) => {
      method(value);
      pick();
      const action: Record<string, string> = {
        emom: '+ Add New Minute',
        amrap: '+ Add Exercise to Round',
        interval: 'Set Work Exercise',
        circuit: '+ Add Exercise to Circuit',
      };
      click(action[value]);
      method('reps');
      simple();
      enter('#workout-name', 'Pending');
      click('Save Workout');
      expect(element('#workout-save-error').textContent).toContain('unfinished training blocks');
      expect(store.workouts()).toEqual([]);
      method(value);
      expect(root.textContent).toContain('Push-Up');
      if (value === 'interval') {
        click('Cancel');
      } else {
        click(value === 'emom' ? 'Remove minute' : 'Remove');
      }
      click('Save Workout');
      expect(store.workouts()).toHaveLength(1);
    },
  );

  it('retains block IDs and metadata after a failed save and supports retry', () => {
    simple();
    enter('#workout-name', 'Retry');
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Full');
    });
    click('Save Workout');
    expect(store.workouts()).toEqual([]);
    expect(element<HTMLInputElement>('#workout-name').value).toBe('Retry');
    expect(root.querySelectorAll('.preview-block')).toHaveLength(1);
    write.mockRestore();
    click('Save Workout');
    expect(store.workouts()).toHaveLength(1);
    expect(root.querySelectorAll('.preview-block')).toHaveLength(0);
  });

  it('preserves editing identities, imported metrics/optional fields and previous session snapshots', () => {
    const blocks: readonly WorkoutBlock[] = [
      {
        id: 'distance',
        kind: 'duration',
        exercise: { id: 'p1', exerciseId: 'push-up', notes: 'Preserve', tempo: 'slow' },
        target: { kind: 'distance', meters: 50 },
      },
      {
        id: 'calories',
        kind: 'circuit',
        rounds: 1,
        tasks: [
          {
            exercise: { id: 'p2', exerciseId: 'push-up' },
            amount: { kind: 'calories', calories: 12 },
          },
        ],
      },
    ];
    const saved = store.addWorkout('Imported', '', blocks)!;
    const sessions = TestBed.inject(SessionService);
    sessions.startSession(saved);
    expect(fixture.componentInstance.startEditing(saved)).toBe(true);
    fixture.detectChanges();
    expect(root.textContent).toContain('50 meters');
    expect(root.textContent).toContain('12 calories');
    enter('#workout-name', 'Updated');
    click('Save Changes');
    expect(store.workouts()[0]).toEqual({ ...saved, name: 'Updated' });
    expect(sessions.activeSession()?.plannedWorkout).toEqual(saved);
    expect(new CustomWorkoutService().workouts()[0]).toEqual(store.workouts()[0]);
  });

  it('confirms draft discard and cancellation without changing saved data', async () => {
    simple();
    const savedBlocks = save();
    const saved = store.workouts()[0];
    enter('#workout-name', 'Unsaved');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(fixture.componentInstance.startEditing(saved)).toBe(false);
    confirm.mockReturnValue(true);
    expect(fixture.componentInstance.startEditing(saved)).toBe(true);
    fixture.detectChanges();
    expect(fixture.componentInstance.isEditingWorkout(saved.id)).toBe(true);
    confirm.mockReturnValue(false);
    click('Cancel Editing');
    expect(fixture.componentInstance.isEditingWorkout(saved.id)).toBe(true);
    confirm.mockReturnValue(true);
    click('Cancel Editing');
    expect(fixture.componentInstance.isEditingWorkout(saved.id)).toBe(false);
    expect(store.workouts()[0].blocks).toEqual(savedBlocks);
    await fixture.whenStable();
    expect(element<HTMLInputElement>('#workout-name').value).toBe('');
  });

  it.each(['', '0', '-1', '1.5', '9007199254740992'])(
    'rejects invalid simple targets (%s)',
    (amount) => {
      pick();
      enter('#builder-amount', amount);
      click('+ Add Exercise Block');
      expect(element('#builder-block-error').textContent).toContain('positive whole numbers');
      expect(root.querySelectorAll('.preview-block')).toHaveLength(0);
    },
  );

  it('enforces combined EMOM time and pattern length bounds and removes only the chosen task', () => {
    method('emom');
    pick('Plank');
    enter('#task-amount', '30');
    click('+ Add New Minute');
    click('+ Add to Previous Minute');
    click('+ Add to Previous Minute');
    expect(element('#builder-block-error').textContent).toContain('combined timed exercises');
    click('Remove');
    enter('#task-amount', '61');
    click('+ Add New Minute');
    expect(element('#builder-block-error').textContent).toContain('cannot exceed 60');
    enter('#task-amount', '30');
    click('+ Add New Minute');
    enter('#emom-minutes', '1');
    click('+ Add EMOM Block');
    expect(element('#builder-block-error').textContent).toContain('pattern cannot be longer');
    click('Remove minute');
    click('+ Add EMOM Block');
    expect(save()).toMatchObject([
      { kind: 'emom', minutes: 1, minutePattern: [{ tasks: [{ amount: { seconds: 30 } }] }] },
    ]);
  });

  it('filters incompatible exercises, clears selection on search, and keeps native combobox keyboard behavior', () => {
    const input = element<HTMLInputElement>('#builder-exercise');
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(root.querySelectorAll('[role=option]')).toHaveLength(2);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    expect(input.getAttribute('aria-activedescendant')).toBeTruthy();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(input.value).toBe('Push-Up');
    enter('#builder-exercise', 'nonexistent');
    click('+ Add Exercise Block');
    expect(element('#builder-block-error').textContent).toContain('select an exercise');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(input.getAttribute('aria-expanded')).toBe('false');
    method('hold');
    pick('Plank');
    method('reps');
    expect(element<HTMLInputElement>('#builder-exercise').value).toBe('');
  });

  it('removes only the selected preview block without mutating the loaded workout', () => {
    const original = workoutFixture([
      { id: 'one', kind: 'reps', exercise: { id: 'a', exerciseId: 'push-up' }, sets: 1, reps: 5 },
      { id: 'two', kind: 'hold', exercise: { id: 'b', exerciseId: 'plank' }, sets: 1, seconds: 20 },
    ]);
    fixture.componentInstance.startEditing(original);
    fixture.detectChanges();
    element<HTMLButtonElement>('.preview-block .remove-button').click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.preview-block')).toHaveLength(1);
    expect(element('.preview-block').textContent).toContain('Plank');
    expect(original.blocks).toHaveLength(2);
  });

  it('retains all method configurations and completed interval stations through repeated switches', async () => {
    method('emom');
    enter('#emom-minutes', '7');
    pick();
    enter('#task-amount', '6');
    click('+ Add New Minute');
    method('amrap');
    enter('#amrap-seconds', '91');
    pick();
    click('+ Add Exercise to Round');
    method('interval');
    enter('#interval-rounds', '2');
    pick();
    click('Set Work Exercise');
    click('+ Add Interval Station');
    method('circuit');
    enter('#circuit-rounds', '4');
    enter('#circuit-exercise-rest', '2');
    pick();
    click('+ Add Exercise to Circuit');
    method('duration');
    enter('#duration-seconds', '37');
    method('emom');
    await fixture.whenStable();
    expect(element<HTMLInputElement>('#emom-minutes').value).toBe('7');
    click('+ Add EMOM Block');
    method('amrap');
    await fixture.whenStable();
    expect(element<HTMLInputElement>('#amrap-seconds').value).toBe('91');
    click('+ Add AMRAP Block');
    method('interval');
    await fixture.whenStable();
    expect(element<HTMLInputElement>('#interval-rounds').value).toBe('2');
    click('+ Add Interval Block');
    method('circuit');
    await fixture.whenStable();
    expect(element<HTMLInputElement>('#circuit-rounds').value).toBe('4');
    click('+ Add Circuit Block');
    method('duration');
    await fixture.whenStable();
    expect(element<HTMLInputElement>('#duration-seconds').value).toBe('37');
    expect(save()).toMatchObject([
      { kind: 'emom', minutes: 7, minutePattern: [{ tasks: [{ amount: { reps: 6 } }] }] },
      { kind: 'amrap', seconds: 91 },
      { kind: 'interval', rounds: 2 },
      { kind: 'circuit', rounds: 4, restBetweenExercisesSeconds: 2 },
    ]);
  });

  it('clears every pending branch after confirmed discard and leaves no inactive save blocker', () => {
    method('emom');
    pick();
    click('+ Add New Minute');
    method('amrap');
    pick();
    click('+ Add Exercise to Round');
    method('interval');
    pick();
    click('Set Work Exercise');
    method('circuit');
    pick();
    click('+ Add Exercise to Circuit');
    const saved = store.addWorkout('Existing', '', [
      {
        id: 'existing-block',
        kind: 'reps',
        sets: 1,
        reps: 4,
        exercise: { id: 'existing-exercise', exerciseId: 'push-up' },
      },
    ])!;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    expect(fixture.componentInstance.startEditing(saved)).toBe(true);
    fixture.detectChanges();
    click('Save Changes');
    expect(store.workouts()[0]).toEqual(saved);
    expect(root.querySelector('#workout-save-error')).toBeNull();
    method('emom');
    expect(root.textContent).toContain('No minutes added yet.');
    method('amrap');
    expect(root.textContent).toContain('No exercises added yet.');
    method('interval');
    expect(root.textContent).toContain('No interval stations added yet.');
    method('circuit');
    expect(root.textContent).toContain('No exercises added yet.');
  });

  it('retains editing identity and unchanged stored data on update failure, then retries', async () => {
    simple();
    save();
    const original = structuredClone(store.workouts()[0]);
    fixture.componentInstance.startEditing(store.workouts()[0]);
    fixture.detectChanges();
    await fixture.whenStable();
    enter('#workout-description', 'Retry edit');
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Full');
    });
    click('Save Changes');
    expect(fixture.componentInstance.isEditingWorkout(original.id)).toBe(true);
    expect(store.workouts()[0]).toEqual(original);
    expect(element<HTMLTextAreaElement>('#workout-description').value).toBe('Retry edit');
    write.mockRestore();
    click('Save Changes');
    expect(store.workouts()[0]).toEqual({ ...original, description: 'Retry edit' });
  });
});
