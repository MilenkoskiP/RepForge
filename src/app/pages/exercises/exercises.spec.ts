import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { RouterTestingHarness } from '@angular/router/testing';
import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { routes } from '../../app.routes';
import { DataService } from '../../shared/services/data.service';
import type { Exercise } from '../../shared/models/exercise';
import type { WorkoutSession } from '../../shared/models/session';
import { SessionService } from '../../shared/services/session.service';
import { isolateStorage, repsBlock, sessionFixture, workoutFixture } from '../../shared/services/service-test-helpers';
import { Exercises } from './exercises';

describe('Exercises', () => {
  isolateStorage();
  let component: Exercises;
  let fixture: ComponentFixture<Exercises>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Exercises],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Exercises);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('Exercise detail performance history', () => {
  isolateStorage();
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  const exercises: Exercise[] = ['push-up', 'squat'].map(id => ({
    id, name: id === 'push-up' ? 'Push-up' : 'Squat', description: `Synthetic ${id} instructions.`,
    muscleGroups: [id === 'push-up' ? 'Chest' : 'Legs'], equipment: [],
    trainingTypes: ['strength'], supportedTargets: ['reps']
  }));

  function recordedSession(exerciseId: string, reps: number): WorkoutSession {
    const block = { ...repsBlock, sets: 1, exercise: { ...repsBlock.exercise, exerciseId } };
    return sessionFixture({
      id: `${exerciseId}-session`,
      plannedWorkout: { ...workoutFixture([block]), name: `${exerciseId} practice` },
      status: exerciseId === 'squat' ? 'partial' : 'completed',
      results: [{ blockId: block.id, exercises: [{ plannedExerciseId: block.exercise.id, attempt: 1, reps }] }]
    });
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideLocationMocks(), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(DataService).loadData();
  });

  afterEach(() => http.verify());

  async function render(url = '/exercises/push-up', stored = JSON.stringify([
    recordedSession('push-up', 12), recordedSession('squat', 34)
  ])): Promise<void> {
    // Seed synthetic storage before any page can construct SessionService.
    localStorage.setItem('repforge.sessions.v1', stored);
    harness = await RouterTestingHarness.create(url);
    http.expectOne('data/exercises.json').flush(exercises);
    http.expectOne('data/workouts.json').flush([]);
    http.expectOne('data/routines.json').flush([]);
    http.expectOne('data/progressions.json').flush([]);
    await update();
  }

  async function update(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function page(): HTMLElement { return harness.routeNativeElement!; }
  function history(): HTMLElement { return page().querySelector('app-performance-history')!; }

  it('reuses history for only the directly selected exercise and leaves stored results unchanged', async () => {
    await render();
    const stored = localStorage.getItem('repforge.sessions.v1');
    expect(page().querySelectorAll('app-performance-history')).toHaveLength(1);
    expect(history().querySelector('h4')?.textContent).toBe('Performance History');
    expect(history().textContent).toContain('push-up practice');
    expect(history().querySelector('.entry-value')?.textContent).toContain('12 reps');
    expect(history().textContent).not.toContain('squat practice');
    expect(history().textContent).not.toContain('34 reps');
    expect(history().querySelector('.history-status.completed')).not.toBeNull();

    await harness.navigateByUrl('/exercises/squat', Exercises);
    expect(page().querySelectorAll('app-performance-history')).toHaveLength(1);
    expect(history().textContent).toContain('squat practice');
    expect(history().textContent).not.toContain('push-up practice');
    expect(history().querySelector('.entry-value')?.textContent).toContain('34 reps');
    expect(history().querySelector('.history-status.partial')).not.toBeNull();
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(stored);
  });

  it('preserves search and routed details through Back and Forward navigation', async () => {
    await render('/exercises');
    const search = page().querySelector<HTMLInputElement>('#exercise-search')!;
    search.value = 'push';
    search.dispatchEvent(new Event('input'));
    harness.detectChanges();
    page().querySelector<HTMLButtonElement>('.details-button')!.click();
    await update();
    expect(history().textContent).toContain('12 reps');

    const location = TestBed.inject(Location);
    const router = TestBed.inject(Router);
    // The harness navigates directly; initialize the browser-history listener too.
    router.initialNavigation();
    const backNavigation = firstValueFrom(router.events.pipe(filter(event => event instanceof NavigationEnd)));
    location.back();
    await backNavigation;
    await update();
    expect(router.url).toBe('/exercises');
    expect(page().querySelector('app-performance-history')).toBeNull();
    expect(search.value).toBe('push');
    expect(page().querySelectorAll('.exercise-card')).toHaveLength(1);

    const forwardNavigation = firstValueFrom(router.events.pipe(filter(event => event instanceof NavigationEnd)));
    location.forward();
    await forwardNavigation;
    await update();
    expect(router.url).toBe('/exercises/push-up');
    expect(history().textContent).toContain('12 reps');
    expect(search.value).toBe('push');
  });

  it('shows an empty state for an exercise without saved results', async () => {
    await render('/exercises/push-up', JSON.stringify([recordedSession('squat', 34)]));
    expect(history().textContent).toContain('No recorded performances available');
    expect(history().querySelectorAll('.history-card')).toHaveLength(0);
    expect(history().textContent).not.toContain('34 reps');
  });

  it('reports unreadable session data without presenting it as empty history', async () => {
    await render('/exercises/push-up', '{');
    expect(page().querySelector('.exercise-details')?.textContent).toContain('Synthetic push-up instructions');
    expect(history().querySelector('[role="alert"]')?.textContent).toContain('Saved workout sessions could not be loaded');
    expect(history().textContent).not.toContain('No recorded performances available');
    expect(localStorage.getItem('repforge.sessions.v1')).toBe('{');
  });

  it('updates the selected history after saving and deleting through SessionService', async () => {
    await render('/exercises/push-up', '[]');
    const sessions = TestBed.inject(SessionService);
    const example = recordedSession('push-up', 12);
    expect(sessions.startSession(example.plannedWorkout)).toBe(true);
    expect(sessions.recordBlockResult(example.results[0], true)).toBe(true);
    const saved = sessions.finishSession();
    expect(saved).not.toBeNull();
    await update();
    expect(history().textContent).toContain('12 reps');
    expect(sessions.deleteSession(saved!.id)).toBe(true);
    await update();
    expect(history().textContent).toContain('No recorded performances available');
  });

  it('does not render another exercise\'s history for an invalid route ID', async () => {
    await render('/exercises/unavailable');
    expect(page().textContent).toContain('Exercise not found');
    expect(page().querySelector('app-performance-history')).toBeNull();
  });
});

describe('Exercise routing', () => {
  isolateStorage();
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  const exercises: Exercise[] = [
    {
      id: 'push-up', name: 'Push-up', description: 'Synthetic push-up instructions.',
      muscleGroups: ['Chest'], equipment: [], trainingTypes: ['strength'], supportedTargets: ['reps']
    },
    {
      id: 'squat', name: 'Squat', description: 'Synthetic squat instructions.',
      muscleGroups: ['Legs'], equipment: ['None'], trainingTypes: ['calisthenics'], supportedTargets: ['reps']
    }
  ];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(DataService).loadData();
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  function loadExercises(): void {
    http.expectOne('data/exercises.json').flush(exercises);
    http.expectOne('data/workouts.json').flush([]);
    http.expectOne('data/routines.json').flush([]);
    http.expectOne('data/progressions.json').flush([]);
    harness.detectChanges();
  }

  function page(): HTMLElement {
    return harness.routeNativeElement!;
  }

  it('opens details from a direct URL after asynchronous data loading', async () => {
    await harness.navigateByUrl('/exercises/push-up', Exercises);
    expect(page().textContent).toContain('Loading exercises');
    expect(page().textContent).not.toContain('Exercise not found');
    loadExercises();
    expect(page().querySelector('.exercise-details')?.textContent).toContain(exercises[0].description);
    expect(page().querySelectorAll('[aria-expanded="true"]')).toHaveLength(1);
    expect(page().querySelectorAll('.exercise-card')).toHaveLength(2);
  });

  it('handles an unavailable ID and recovers when navigating to another exercise', async () => {
    await harness.navigateByUrl('/exercises/unavailable', Exercises);
    loadExercises();
    expect(page().querySelector('[role="status"]')?.textContent).toContain('Exercise not found');
    expect(page().querySelectorAll('.exercise-details')).toHaveLength(0);
    expect(page().querySelectorAll('.exercise-card')).toHaveLength(2);

    await harness.navigateByUrl('/exercises/squat', Exercises);
    expect(page().textContent).not.toContain('Exercise not found');
    expect(page().querySelector('.exercise-details')?.textContent).toContain(exercises[1].description);
    await harness.navigateByUrl('/exercises', Exercises);
    expect(page().querySelectorAll('.exercise-details')).toHaveLength(0);
  });

  it('keeps search and combined filters when opening and closing routed details', async () => {
    const component = await harness.navigateByUrl('/exercises', Exercises);
    loadExercises();
    const search = page().querySelector<HTMLInputElement>('#exercise-search')!;
    search.value = 'push';
    search.dispatchEvent(new Event('input'));
    for (const [id, value] of [
      ['muscle-filter', 'Chest'], ['equipment-filter', 'No equipment'], ['training-filter', 'strength']
    ]) {
      const select = page().querySelector<HTMLSelectElement>(`#${id}`)!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
    }
    harness.detectChanges();
    expect(page().querySelectorAll('.exercise-card')).toHaveLength(1);
    page().querySelector<HTMLButtonElement>('.details-button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/exercises/push-up');
    expect(harness.routeDebugElement?.componentInstance).toBe(component);
    expect(search.value).toBe('push');
    expect(page().querySelectorAll('.exercise-card')).toHaveLength(1);
    expect(page().querySelector('.exercise-details')).not.toBeNull();

    page().querySelector<HTMLButtonElement>('.details-button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/exercises');
    expect(page().querySelectorAll('.exercise-details')).toHaveLength(0);
    expect(search.value).toBe('push');
    page().querySelector<HTMLButtonElement>('.clear-button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(page().querySelectorAll('.exercise-card')).toHaveLength(2);
    expect(search.value).toBe('');
  });

  it('shows a loading error for a direct exercise URL and selects it after retry', async () => {
    await harness.navigateByUrl('/exercises/push-up', Exercises);
    http.expectOne('data/workouts.json').flush([]);
    http.expectOne('data/routines.json').flush([]);
    http.expectOne('data/progressions.json').flush([]);
    http.expectOne('data/exercises.json').flush('Error', { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(page().querySelector('[role="alert"]')?.textContent).toContain('Failed to load');
    expect(page().textContent).not.toContain('Exercise not found');
    TestBed.inject(DataService).loadData();
    loadExercises();
    expect(page().querySelector('.exercise-details')?.textContent).toContain(exercises[0].description);
  });
});
