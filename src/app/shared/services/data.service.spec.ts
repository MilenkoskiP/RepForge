import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DataService } from './data.service';
import { workoutFixture, routineFixture } from './service-test-helpers';

describe('DataService', () => {
  let service: DataService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(DataService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try { http.verify(); } finally { TestBed.resetTestingModule(); }
  });

  it('loads all datasets together and ignores duplicate load calls while loading', () => {
    service.loadData();
    service.loadData();
    expect(service.loading()).toBe(true);
    expect(service.error()).toBeNull();
    http.expectOne('data/workouts.json').flush([workoutFixture()]);
    expect(service.workouts()).toEqual([]);
    http.expectOne('data/exercises.json').flush([]);
    http.expectOne('data/routines.json').flush([routineFixture()]);
    http.expectOne('data/progressions.json').flush([]);
    expect(service.loading()).toBe(false);
    expect(service.workouts()).toEqual([workoutFixture()]);
    expect(service.routines()).toEqual([routineFixture()]);
  });

  it('reports a failed request, clears loading and supports a successful retry', () => {
    service.loadData();
    http.expectOne('data/workouts.json').flush([]);
    http.expectOne('data/routines.json').flush([]);
    http.expectOne('data/progressions.json').flush([]);
    http.expectOne('data/exercises.json').flush('Failed', { status: 500, statusText: 'Server Error' });
    expect(service.loading()).toBe(false);
    expect(service.error()).toBe('Failed to load application data.');
    service.loadData();
    expect(service.error()).toBeNull();
    for (const name of ['exercises', 'workouts', 'routines', 'progressions']) {
      http.expectOne(`data/${name}.json`).flush([]);
    }
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
  });

  it('accepts empty datasets without treating them as HTTP failures', () => {
    service.loadData();
    for (const name of ['exercises', 'workouts', 'routines', 'progressions']) {
      http.expectOne(`data/${name}.json`).flush([]);
    }
    expect(service.exercises()).toEqual([]);
    expect(service.workouts()).toEqual([]);
    expect(service.routines()).toEqual([]);
    expect(service.progressions()).toEqual([]);
    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(false);
  });
});
