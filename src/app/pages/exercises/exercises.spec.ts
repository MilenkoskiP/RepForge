import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { routes } from '../../app.routes';
import { DataService } from '../../shared/services/data.service';
import type { Exercise } from '../../shared/models/exercise';
import { isolateStorage } from '../../shared/services/service-test-helpers';
import { Exercises } from './exercises';

describe('Exercises', () => {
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
