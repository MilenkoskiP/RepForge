import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Workouts } from './workouts';
import { SessionService } from '../../shared/services/session.service';
import { isolateStorage, repsBlock, workoutFixture } from '../../shared/services/service-test-helpers';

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
});
