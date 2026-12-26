import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Workouts } from './workouts';
import { SessionService } from '../../shared/services/session.service';
import { isolateStorage, repsBlock, workoutFixture } from '../../shared/services/service-test-helpers';
import type { WorkoutBlock } from '../../shared/models/workout';

describe('Workouts', () => {
  isolateStorage();
  let component: Workouts;
  let fixture: ComponentFixture<Workouts>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Workouts],
    }).compileComponents();

    fixture = TestBed.createComponent(Workouts);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  function element<T extends HTMLElement>(selector: string): T {
    const root: HTMLElement = fixture.nativeElement;
    const found = root.querySelector<T>(selector);
    if (!found) { throw new Error(`Missing ${selector}`); }
    return found;
  }

  function clickText(text: string): void {
    const root: HTMLElement = fixture.nativeElement;
    const button = [...root.querySelectorAll('button')].find(item => item.textContent?.trim() === text);
    if (!button) { throw new Error(`Missing button ${text}`); }
    button.click();
    fixture.detectChanges();
  }

  function enter(selector: string, value: string): void {
    const input = element<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function startAndRecord(complete: boolean): SessionService {
    const service = TestBed.inject(SessionService);
    service.startSession(workoutFixture());
    fixture.detectChanges();
    enter('#actual-performance', '10');
    clickText('Record Set');
    if (complete) { enter('#actual-performance', '8'); clickText('Record Set'); }
    return service;
  }

  it('reviews original planned and recorded results, then saves completed work without default feedback', () => {
    const service = startAndRecord(true);
    clickText('Finish Workout');
    expect(service.sessions()).toEqual([]);
    expect(element('.workout-feedback').textContent).toContain('2 sets × 10 reps');
    expect(element('.workout-feedback').textContent).toContain('Attempt 1: 10 reps');
    expect(element('.workout-feedback').textContent).toContain('Attempt 2: 8 reps');
    expect(element('.workout-feedback').textContent).toContain('Target not achieved');
    expect(element<HTMLInputElement>('#exercise-rating-0-0').value).toBe('');
    clickText('Save Workout');
    expect(service.sessions()[0].status).toBe('completed');
    expect(service.sessions()[0].difficultyRating).toBeUndefined();
    expect(service.sessions()[0].results[0].exercises.every(entry => entry.difficultyRating === undefined)).toBe(true);
  });

  it('keeps performance and feedback when returning to recording and preserves partial confirmation', async () => {
    const service = startAndRecord(false);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    clickText('Finish Partial Workout');
    expect(fixture.nativeElement.querySelector('.workout-feedback')).toBeNull();
    confirm.mockReturnValue(true);
    clickText('Finish Partial Workout');
    await fixture.whenStable();
    enter('#exercise-rating-0-0', '5');
    enter('#overall-difficulty', '7');
    enter('#feedback-notes', 'Steady technique');
    await fixture.whenStable();
    clickText('Return to workout');
    expect(service.activeSession()?.results[0].exercises).toHaveLength(1);
    expect(element('.current-set').textContent).toContain('Set 2');
    clickText('Finish Partial Workout');
    expect(element<HTMLInputElement>('#exercise-rating-0-0').value).toBe('5');
    clickText('Save Partial Workout');
    expect(service.sessions()[0]).toMatchObject({ status: 'partial', difficultyRating: 7, notes: 'Steady technique' });
    expect(service.sessions()[0].results[0].exercises[0].difficultyRating).toBe(5);
  });

  it('clears feedback, keeps unrecorded blocks unrated, and does not carry feedback into a new workout', () => {
    const service = TestBed.inject(SessionService);
    service.startSession(workoutFixture([repsBlock, { ...repsBlock, id: 'second' }]));
    service.recordBlockResult({ blockId: repsBlock.id, exercises: [{ plannedExerciseId: 'planned-push', attempt: 1, reps: 0 }] }, false);
    fixture.detectChanges();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    clickText('Finish Partial Workout');
    expect(fixture.nativeElement.querySelectorAll('app-difficulty-rating')).toHaveLength(2);
    expect(element('.workout-feedback').textContent).toContain('Not recorded');
    enter('#exercise-rating-0-0', '1');
    element<HTMLButtonElement>('app-difficulty-rating button').click();
    fixture.detectChanges();
    expect(element<HTMLInputElement>('#exercise-rating-0-0').value).toBe('');
    clickText('Save Partial Workout');
    expect(service.sessions()[0].results).toHaveLength(1);
    expect(service.sessions()[0].results[0].exercises[0].difficultyRating).toBeUndefined();
    startAndRecord(true);
    clickText('Finish Workout');
    expect(element<HTMLInputElement>('#overall-difficulty').value).toBe('');
  });

  it('retains the summary and draft feedback after storage failure, allowing retry', () => {
    const service = startAndRecord(true);
    clickText('Finish Workout');
    enter('#exercise-rating-0-0', '10');
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    clickText('Save Workout');
    expect(element('[role="alert"]').textContent).toContain('could not be saved');
    expect(element<HTMLInputElement>('#exercise-rating-0-0').value).toBe('10');
    expect(service.activeSession()).not.toBeNull();
    expect(service.sessions()).toEqual([]);
    write.mockRestore();
    clickText('Save Workout');
    expect(service.sessions()[0].results[0].exercises[0].difficultyRating).toBe(10);
  });

  it('preserves workout cancellation confirmation from the review', () => {
    const service = startAndRecord(true);
    clickText('Finish Workout');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    clickText('Cancel Workout');
    expect(service.activeSession()).not.toBeNull();
    confirm.mockReturnValue(true);
    clickText('Cancel Workout');
    expect(service.activeSession()).toBeNull();
    expect(service.sessions()).toEqual([]);
    expect(localStorage.getItem('repforge.sessions.v1')).toBeNull();
  });

  const timed: WorkoutBlock = { id: 'timed', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [
    { exercise: { id: 'p', exerciseId: 'push-up' }, amount: { kind: 'reps', reps: 5 } },
    { exercise: { id: 'h', exerciseId: 'plank' }, amount: { kind: 'time', seconds: 20 } }
  ] };

  function startTimedReview(): SessionService {
    const service = TestBed.inject(SessionService);
    service.startSession(workoutFixture([timed]));
    service.recordBlockResult({ blockId: timed.id, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 5 }] }, false);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fixture.detectChanges();
    clickText('Finish Partial Workout');
    return service;
  }

  it('keeps optional timing empty, retains it on unchanged return and failed save, then saves its source', () => {
    const service = startTimedReview();
    expect(element<HTMLInputElement>('#block-timing-0').value).toBe('');
    expect(element<HTMLInputElement>('#block-timing-0-complete').checked).toBe(false);
    enter('#block-timing-0', '60');
    element<HTMLInputElement>('#block-timing-0-complete').click();
    fixture.detectChanges();
    clickText('Return to workout');
    clickText('Finish Partial Workout');
    expect(element<HTMLInputElement>('#block-timing-0').value).toBe('60');
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    clickText('Save Partial Workout');
    expect(element<HTMLInputElement>('#block-timing-0').value).toBe('60');
    write.mockRestore();
    clickText('Save Partial Workout');
    expect(service.sessions()[0].results[0].timing).toEqual({ kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true });
  });

  it('invalidates only changed block timing and requires reconfirmation after recording more output', () => {
    const service = startTimedReview();
    enter('#block-timing-0', '60');
    element<HTMLInputElement>('#block-timing-0-complete').click();
    fixture.detectChanges();
    clickText('Return to workout');
    enter('#actual-performance', '8');
    clickText('Record Performance');
    clickText('Finish Partial Workout');
    expect(element<HTMLInputElement>('#block-timing-0').value).toBe('');
    expect(element<HTMLInputElement>('#block-timing-0-complete').checked).toBe(false);
    clickText('Save Partial Workout');
    expect(service.sessions()[0].results[0].timing).toBeUndefined();
    expect(service.sessions()[0].results[0].completedRounds).toBe(0);
  });

  it('prevents a supplied invalid report from saving and clearing it restores optional saving', () => {
    const service = startTimedReview();
    element<HTMLInputElement>('#block-timing-0-complete').click();
    fixture.detectChanges();
    // Dispatch the form event to exercise the parent guard as well as native validity.
    element('form.workout-feedback').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(service.sessions()).toEqual([]);
    expect(element('[role="alert"]').textContent).toContain('Enter the executed seconds');
    clickText('Clear timing report');
    clickText('Save Partial Workout');
    expect(service.sessions()[0].results[0].timing).toBeUndefined();
  });

  it('preserves an unaffected block report when another block changes', () => {
    const service = TestBed.inject(SessionService);
    const other = { ...timed, id: 'other-timed' };
    service.startSession(workoutFixture([timed, other]));
    for (const block of [timed, other]) {
      service.recordBlockResult({ blockId: block.id, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 5 }] }, false);
    }
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fixture.detectChanges();
    clickText('Finish Partial Workout');
    for (const index of [0, 1]) {
      enter(`#block-timing-${index}`, '60');
      element<HTMLInputElement>(`#block-timing-${index}-complete`).click();
      fixture.detectChanges();
    }
    clickText('Return to workout');
    enter('#actual-performance', '8'); clickText('Record Performance');
    clickText('Finish Partial Workout');
    expect(element<HTMLInputElement>('#block-timing-0').value).toBe('');
    expect(element<HTMLInputElement>('#block-timing-1').value).toBe('60');
    expect(element<HTMLInputElement>('#block-timing-1-complete').checked).toBe(true);
    clickText('Save Partial Workout');
    expect(service.sessions()[0].results.find(result => result.blockId === timed.id)?.timing).toBeUndefined();
    expect(service.sessions()[0].results.find(result => result.blockId === other.id)?.timing).toMatchObject({ elapsedSeconds: 60, outputComplete: true });
  });

  it('records a short final task as partial progress and never as a full round', () => {
    const service = TestBed.inject(SessionService);
    service.startSession(workoutFixture([timed]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fixture.detectChanges();
    enter('#actual-performance', '5'); clickText('Record Performance');
    enter('#actual-performance', '8'); clickText('Record Performance');
    expect(service.activeSession()?.results[0].completedRounds).toBe(0);
    enter('#actual-performance', '5'); clickText('Record Performance');
    expect(service.activeSession()?.results[0].exercises).toHaveLength(2);
    expect(element('[role="alert"]').textContent).toContain('under-target round task');
    clickText('Finish AMRAP');
    clickText('Finish Workout');
    clickText('Save Workout');
    expect(service.sessions()[0].status).toBe('completed');
    expect(service.sessions()[0].results[0].completedRounds).toBe(0);
  });
});
