import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { App } from './app';
import type { Exercise } from './shared/models/exercise';
import { DataService } from './shared/services/data.service';
import { routes } from './app.routes';

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      // Keep later tests isolated even if HTTP verification fails.
      TestBed.resetTestingModule();
    }
  });

  function loadEmptyData(): void {
    httpTesting.expectOne('data/exercises.json').flush([]);
    httpTesting.expectOne('data/workouts.json').flush([]);
    httpTesting.expectOne('data/routines.json').flush([]);
    httpTesting.expectOne('data/progressions.json').flush([]);
    fixture.detectChanges();
  }

  it('should create the app', () => {
    loadEmptyData();

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the title', () => {
    loadEmptyData();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('RepForge');
  });

  it('should load and display exercise data', async () => {
    const exercises: Exercise[] = [
      {
        id: 'push-up',
        name: 'Push-up',
        description: 'Perform a push-up.',
        muscleGroups: ['Chest', 'Triceps'],
        equipment: [],
        trainingTypes: ['strength', 'calisthenics'],
        supportedTargets: ['reps']
      }
    ];

    httpTesting.expectOne('data/exercises.json').flush(exercises);

    httpTesting.expectOne('data/workouts.json').flush([]);
    httpTesting.expectOne('data/routines.json').flush([]);
    httpTesting.expectOne('data/progressions.json').flush([]);

    fixture.detectChanges();

    await TestBed.inject(Router).navigateByUrl('/exercises');
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(TestBed.inject(DataService).exercises()).toEqual(exercises);
    expect(
      compiled.querySelector('.result-count')?.textContent?.replace(/\s+/g, ' ').trim()
    ).toBe('Showing 1 of 1 exercises');
    expect(compiled.querySelectorAll('.exercise-card')).toHaveLength(1);
    expect(compiled.querySelector('.exercise-card h3')?.textContent).toContain('Push-up');
  });

  it('should display an error when data loading fails', () => {
    httpTesting.expectOne('data/workouts.json').flush([]);
    httpTesting.expectOne('data/routines.json').flush([]);
    httpTesting.expectOne('data/progressions.json').flush([]);

    httpTesting.expectOne('data/exercises.json').flush('Error', {
      status: 500,
      statusText: 'Server Error'
    });

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Failed to load application data.');
    expect(compiled.querySelector('button')?.textContent).toContain('Try again');
  });

  it.each(['/exercises', '/exercises/push-up', '/settings'])(
    'keeps the current URL and focuses main content when skipping navigation on %s',
    async url => {
      loadEmptyData();
      const router = TestBed.inject(Router);
      await router.navigateByUrl(url);
      await fixture.whenStable();

      const compiled = fixture.nativeElement as HTMLElement;
      const main = compiled.querySelector('main')!;
      const scroll = vi.fn();
      Object.defineProperty(main, 'scrollIntoView', { configurable: true, value: scroll });
      const focus = vi.spyOn(main, 'focus');
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      compiled.querySelector<HTMLAnchorElement>('.skip-link')!.dispatchEvent(click);
      await fixture.whenStable();

      expect(click.defaultPrevented).toBe(true);
      expect(focus).toHaveBeenCalledOnce();
      expect(scroll).toHaveBeenCalledWith({ block: 'start' });
      expect(router.url).toBe(url);
      const activeLinks = compiled.querySelectorAll('nav a[aria-current="page"]');
      expect(activeLinks).toHaveLength(1);
      expect(activeLinks[0].textContent).toBe(url === '/settings' ? 'Settings' : 'Exercises');
    }
  );
});
