import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { App } from './app';

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
  });

  function loadEmptyData(): void {
    httpTesting.expectOne('data/exercises.json').flush([]);
    httpTesting.expectOne('data/workouts.json').flush([]);
    httpTesting.expectOne('data/routines.json').flush([]);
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

  it('should load and display exercise data', () => {
    httpTesting.expectOne('data/exercises.json').flush([
      {
        id: 'push-up',
        name: 'Push-up',
        description: 'Perform a push-up.',
        muscleGroups: ['Chest', 'Triceps'],
        equipment: [],
        trainingTypes: ['strength', 'calisthenics']
      }
    ]);

    httpTesting.expectOne('data/workouts.json').flush([]);
    httpTesting.expectOne('data/routines.json').flush([]);

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Exercises: 1');
    expect(compiled.textContent).toContain('Push-up');
  });

  it('should display an error when data loading fails', () => {
    httpTesting.expectOne('data/workouts.json').flush([]);
    httpTesting.expectOne('data/routines.json').flush([]);

    httpTesting.expectOne('data/exercises.json').flush('Error', {
      status: 500,
      statusText: 'Server Error'
    });

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Failed to load application data.');
    expect(compiled.querySelector('button')?.textContent).toContain('Try again');
  });
});