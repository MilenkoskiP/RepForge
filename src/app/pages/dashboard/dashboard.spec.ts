import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import type { DayOfWeek, Routine } from '../../shared/models/routine';
import type { Workout } from '../../shared/models/workout';
import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';
import { RoutineService } from '../../shared/services/routine.service';
import { SessionService } from '../../shared/services/session.service';
import { isolateStorage, routineFixture, sessionFixture, workoutFixture } from '../../shared/services/service-test-helpers';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  isolateStorage();
  let component: Dashboard;
  let fixture: ComponentFixture<Dashboard>;
  let workouts = signal<readonly Workout[]>([]);
  let routines = signal<readonly Routine[]>([]);
  let loading = signal(false);
  let error = signal<string | null>(null);

  const weekdays: readonly DayOfWeek[] = [
    'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'
  ];
  const customWorkout: Workout = { ...workoutFixture(), id: 'custom', name: 'Synthetic Custom Workout' };

  beforeEach(async () => {
    // Fake only Date so Angular's asynchronous rendering still uses real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 21, 0, 30));
    workouts = signal<readonly Workout[]>([workoutFixture()]);
    routines = signal<readonly Routine[]>([routineFixture()]);
    loading = signal(false);
    error = signal<string | null>(null);

    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([]), { provide: DataService, useValue: {
        workouts, routines, loading, error, exercises: signal([])
      } }]
    }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;
    await fixture.whenStable();
  }

  function root(): HTMLElement { return fixture.nativeElement; }
  function todaySection(): HTMLElement { return root().querySelector('[aria-labelledby="today-workout-title"]')!; }
  function activitySection(): HTMLElement { return root().querySelector('[aria-labelledby="recent-activity-title"]')!; }
  function scheduledNames(): string[] {
    return [...root().querySelectorAll('.scheduled-workouts h4')].map(heading => heading.textContent?.trim() ?? '');
  }
  function plan(day: DayOfWeek, workoutIds: readonly string[]): Routine {
    return { ...routineFixture(), days: weekdays.map(weekday => ({
      day: weekday, workoutIds: weekday === day ? workoutIds : []
    })) };
  }

  it('should create', async () => {
    await render();
    expect(component).toBeTruthy();
  });

  it('preserves catalogue statistics including saved custom workouts', async () => {
    localStorage.setItem('repforge.workouts.v1', JSON.stringify([customWorkout]));
    await render();
    expect([...root().querySelectorAll('.stat-value')].map(value => value.textContent?.trim()))
      .toEqual(['0', '2', '1']);
  });

  it('shows all predefined and custom assignments from the default routine without writing data', async () => {
    routines.set([plan('monday', ['custom', 'test-workout'])]);
    localStorage.setItem('repforge.workouts.v1', JSON.stringify([customWorkout]));
    const write = vi.spyOn(localStorage, 'setItem');
    const original = JSON.stringify(routines());
    await render();
    expect(scheduledNames()).toEqual(['Synthetic Custom Workout', 'Synthetic Workout']);
    expect(todaySection().textContent).toContain('Monday');
    expect(todaySection().textContent).not.toContain('Rest day');
    expect(JSON.stringify(routines())).toBe(original);
    expect(write).not.toHaveBeenCalled();
  });

  it('prefers the saved routine over the default without combining assignments', async () => {
    localStorage.setItem('repforge.workouts.v1', JSON.stringify([customWorkout]));
    localStorage.setItem('repforge.routine.v1', JSON.stringify(plan('monday', ['custom'])));
    await render();
    expect(scheduledNames()).toEqual(['Synthetic Custom Workout']);
  });

  it('treats an explicitly empty saved day as rest rather than falling back to the default plan', async () => {
    localStorage.setItem('repforge.routine.v1', JSON.stringify(plan('monday', [])));
    await render();
    expect(todaySection().textContent).toContain('Rest day');
    expect(scheduledNames()).toEqual([]);
  });

  it('distinguishes a missing routine from a rest day', async () => {
    routines.set([]);
    await render();
    expect(todaySection().textContent).toContain('No weekly routine is available');
    expect(todaySection().textContent).not.toContain('Rest day');
  });

  it('does not label a missing catalog day as a rest day', async () => {
    routines.set([{ ...routineFixture(), days: [] }]);
    await render();
    expect(todaySection().textContent).toContain('No schedule is available for today');
    expect(todaySection().textContent).not.toContain('Rest day');
  });

  it('keeps unavailable workout references visible alongside valid assignments', async () => {
    routines.set([plan('monday', ['test-workout', 'deleted-workout'])]);
    await render();
    expect(scheduledNames()).toEqual(['Synthetic Workout', 'Workout unavailable']);
    expect(todaySection().textContent).toContain('no longer available');
    expect(todaySection().textContent).not.toContain('Rest day');
  });

  it.each(weekdays.map((day, index) => ({ day, index })))('selects the browser-local $day, including Sunday', async ({ day, index }) => {
    vi.setSystemTime(new Date(2026, 11, 20 + index, 0, 30));
    routines.set([plan(day, ['test-workout'])]);
    await render();
    expect(scheduledNames()).toEqual(['Synthetic Workout']);
    expect(todaySection().querySelector('time')?.getAttribute('datetime')).toBe(`2026-12-${20 + index}`);
  });

  it('shows loading before interpreting the routine and updates when data becomes ready', async () => {
    loading.set(true);
    await render();
    expect(todaySection().getAttribute('aria-busy')).toBe('true');
    expect(todaySection().querySelector('[role="status"]')?.textContent).toContain('Loading');
    expect(todaySection().textContent).not.toContain('Rest day');
    expect(scheduledNames()).toEqual([]);
    loading.set(false);
    fixture.detectChanges();
    expect(scheduledNames()).toEqual(['Synthetic Workout']);
  });

  it('shows a catalog failure rather than claiming there is no routine', async () => {
    routines.set([]);
    error.set('Synthetic catalog failure');
    await render();
    expect(todaySection().querySelector('[role="alert"]')?.textContent).toContain('Synthetic catalog failure');
    expect(todaySection().textContent).not.toContain('No weekly routine');
  });

  it('does not silently substitute the default after a saved-routine failure, while activity stays available', async () => {
    localStorage.setItem('repforge.routine.v1', '{');
    localStorage.setItem('repforge.sessions.v1', JSON.stringify([sessionFixture()]));
    await render();
    expect(todaySection().querySelector('[role="alert"]')?.textContent).toContain('Saved routine could not be loaded');
    expect(scheduledNames()).toEqual([]);
    expect(activitySection().textContent).toContain('Synthetic Workout');
  });

  it('surfaces custom-workout storage errors instead of treating unresolved data as rest', async () => {
    localStorage.setItem('repforge.workouts.v1', '{}');
    await render();
    expect(todaySection().querySelector('[role="alert"]')?.textContent).toContain('Saved workouts could not be loaded');
    expect(todaySection().textContent).not.toContain('Rest day');
    expect(scheduledNames()).toEqual([]);
  });

  it('reacts to saved routine and custom workout changes through the existing services', async () => {
    await render();
    const custom = TestBed.inject(CustomWorkoutService).addWorkout('New Custom Workout', '', workoutFixture().blocks);
    expect(custom).not.toBeNull();
    expect(TestBed.inject(RoutineService).saveRoutine(plan('monday', [custom!.id]))).toBe(true);
    fixture.detectChanges();
    expect(scheduledNames()).toEqual(['New Custom Workout']);
    expect(TestBed.inject(CustomWorkoutService).deleteWorkout(custom!.id)).toBe(true);
    fixture.detectChanges();
    expect(scheduledNames()).toEqual(['Workout unavailable']);
  });

  it('shows the latest three sessions by finish time with dates and independent semantic statuses', async () => {
    const sessions = [1, 4, 2, 3].map(day => sessionFixture({
      id: `session-${day}`,
      plannedWorkout: { ...workoutFixture(), name: `Workout ${day}` },
      finishedAt: `2026-12-0${day}T10:10:00.000Z`,
      status: day === 4 ? 'partial' : 'completed'
    }));
    const saved = JSON.stringify(sessions);
    localStorage.setItem('repforge.sessions.v1', saved);
    await render();
    expect([...activitySection().querySelectorAll('strong')].map(name => name.textContent))
      .toEqual(['Workout 4', 'Workout 3', 'Workout 2']);
    expect([...activitySection().querySelectorAll('time')].map(time => time.getAttribute('datetime')))
      .toEqual(['2026-12-04T10:10:00.000Z', '2026-12-03T10:10:00.000Z', '2026-12-02T10:10:00.000Z']);
    expect(activitySection().querySelector('.session-status.partial')?.textContent).toContain('Partial');
    expect(activitySection().querySelectorAll('.session-status.completed')).toHaveLength(2);
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(saved);
  });

  it('shows an honest empty activity state and links to the existing interfaces', async () => {
    await render();
    expect(activitySection().textContent).toContain('No workout sessions recorded yet');
    expect(activitySection().querySelectorAll('time, .session-status')).toHaveLength(0);
    expect(todaySection().querySelector('a[href="/planner"]')).not.toBeNull();
    expect(todaySection().querySelector('a[href="/workouts"]')).not.toBeNull();
    expect(activitySection().querySelector('a[href="/history"]')).not.toBeNull();
  });

  it('shows a history storage error instead of fabricated empty activity, without hiding today\'s plan', async () => {
    localStorage.setItem('repforge.sessions.v1', '{');
    await render();
    expect(activitySection().querySelector('[role="alert"]')?.textContent).toContain('Saved workout sessions could not be loaded');
    expect(activitySection().textContent).not.toContain('No workout sessions recorded yet');
    expect(scheduledNames()).toEqual(['Synthetic Workout']);
  });

  it('updates activity after a real service save and delete without refreshing the page', async () => {
    await render();
    const history = TestBed.inject(SessionService);
    expect(history.startSession(workoutFixture())).toBe(true);
    expect(history.recordBlockResult(sessionFixture().results[0], true)).toBe(true);
    const saved = history.finishSession();
    expect(saved).not.toBeNull();
    fixture.detectChanges();
    expect(activitySection().querySelector('.session-status.completed')).not.toBeNull();
    expect(history.deleteSession(saved!.id)).toBe(true);
    fixture.detectChanges();
    expect(activitySection().textContent).toContain('No workout sessions recorded yet');
  });
});
