import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable } from 'rxjs';

import type { Exercise } from '../models/exercise';
import type { Workout } from '../models/workout';
import type { Routine } from '../models/routine';
import type { ProgressionTrack } from '../models/progression';

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private readonly http = inject(HttpClient);

  private readonly exercisesState = signal<readonly Exercise[]>([]);
  private readonly workoutsState = signal<readonly Workout[]>([]);
  private readonly routinesState = signal<readonly Routine[]>([]);
  private readonly progressionsState = signal<readonly ProgressionTrack[]>([]);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<string | null>(null);

  readonly exercises = this.exercisesState.asReadonly();
  readonly workouts = this.workoutsState.asReadonly();
  readonly routines = this.routinesState.asReadonly();
  readonly progressions = this.progressionsState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();

  getExercises(): Observable<Exercise[]> {
    return this.http.get<Exercise[]>('data/exercises.json');
  }

  getWorkouts(): Observable<Workout[]> {
    return this.http.get<Workout[]>('data/workouts.json');
  }

  getRoutines(): Observable<Routine[]> {
    return this.http.get<Routine[]>('data/routines.json');
  }

  getProgressions(): Observable<ProgressionTrack[]> {
    return this.http.get<ProgressionTrack[]>('data/progressions.json');
  }

  loadData(): void {
    if (this.loading()) {
      return;
    }

    this.loadingState.set(true);
    this.errorState.set(null);

    forkJoin({
      exercises: this.getExercises(),
      workouts: this.getWorkouts(),
      routines: this.getRoutines(),
      progressions: this.getProgressions()
    }).subscribe({
      next: data => {
        this.exercisesState.set(data.exercises);
        this.workoutsState.set(data.workouts);
        this.routinesState.set(data.routines);
        this.progressionsState.set(data.progressions);
        this.loadingState.set(false);
      },
      error: () => {
        this.errorState.set('Failed to load application data.');
        this.loadingState.set(false);
      }
    });
  }
}