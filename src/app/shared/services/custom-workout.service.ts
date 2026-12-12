import { Injectable, signal } from '@angular/core';

import type {
  Workout,
  WorkoutBlock
} from '../models/workout';

@Injectable({
  providedIn: 'root'
})
export class CustomWorkoutService {
  private readonly storageKey = 'repforge.workouts.v1';

  private readonly workoutsState =
    signal<readonly Workout[]>([]);

  private readonly errorState =
    signal<string | null>(null);

  private loadFailed = false;

  readonly workouts = this.workoutsState.asReadonly();

  readonly storageError = this.errorState.asReadonly();

  constructor() {
    this.loadWorkouts();
  }

  private loadWorkouts(): void {
    try {
      const savedData = localStorage.getItem(
        this.storageKey
      );

      if (savedData === null) {
        return;
      }

      const parsed: unknown = JSON.parse(savedData);

      if (
        !Array.isArray(parsed) ||
        !parsed.every(item => this.isStoredWorkout(item))
      ) {
        throw new Error('Invalid saved workout data.');
      }

      const ids = parsed.map(workout => workout.id);

      if (new Set(ids).size !== ids.length) {
        throw new Error('Duplicate workout IDs.');
      }

      this.workoutsState.set(parsed);

    } catch (error) {
      this.loadFailed = true;

      this.errorState.set(
        'Saved workouts could not be loaded.'
      );

      console.warn(
        'Failed to load custom workouts:',
        error
      );
    }
  }

  addWorkout(
    name: string,
    description: string,
    blocks: readonly WorkoutBlock[]
  ): Workout | null {
    const trimmedName = name.trim();

    if (!trimmedName) {
      this.errorState.set(
        'Please enter a workout name.'
      );

      return null;
    }

    if (blocks.length === 0) {
      this.errorState.set(
        'Add at least one workout block.'
      );

      return null;
    }

    const workout: Workout = {
      id: crypto.randomUUID(),
      name: trimmedName,
      description: description.trim(),
      blocks: [...blocks]
    };

    const updatedWorkouts = [
      ...this.workouts(),
      workout
    ];

    if (!this.saveWorkouts(updatedWorkouts)) {
      return null;
    }

    return workout;
  }

  updateWorkout(
    id: string,
    name: string,
    description: string,
    blocks: readonly WorkoutBlock[]
  ): Workout | null {
    const existingWorkout = this.workouts().find(
      workout => workout.id === id
    );

    if (!existingWorkout) {
      this.errorState.set(
        'The workout could not be found.'
      );

      return null;
    }

    const trimmedName = name.trim();

    if (!trimmedName) {
      this.errorState.set(
        'Please enter a workout name.'
      );

      return null;
    }

    if (blocks.length === 0) {
      this.errorState.set(
        'Add at least one workout block.'
      );

      return null;
    }

    const updatedWorkout: Workout = {
      id: existingWorkout.id,
      name: trimmedName,
      description: description.trim(),
      blocks: [...blocks]
    };

    const updatedWorkouts = this.workouts().map(
      workout =>
        workout.id === id
          ? updatedWorkout
          : workout
    );

    if (!this.saveWorkouts(updatedWorkouts)) {
      return null;
    }

    return updatedWorkout;
  }

  deleteWorkout(id: string): boolean {
    const workoutExists = this.workouts().some(
      workout => workout.id === id
    );

    if (!workoutExists) {
      this.errorState.set(
        'The workout could not be found.'
      );

      return false;
    }

    const updatedWorkouts = this.workouts().filter(
      workout => workout.id !== id
    );

    return this.saveWorkouts(updatedWorkouts);
  }

  private saveWorkouts(
    workouts: readonly Workout[]
  ): boolean {
    if (this.loadFailed) {
      this.errorState.set(
        'Workouts cannot be saved because existing data could not be loaded.'
      );

      return false;
    }

    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify(workouts)
      );

      this.workoutsState.set(workouts);
      this.errorState.set(null);

      return true;

    } catch (error) {
      this.errorState.set(
        'Custom workouts could not be saved.'
      );

      console.warn(
        'Failed to save custom workouts:',
        error
      );

      return false;
    }
  }

  private isStoredWorkout(
    value: unknown
  ): value is Workout {
    if (
      typeof value !== 'object' ||
      value === null
    ) {
      return false;
    }

    const workout = value as Partial<Workout>;

    return (
      typeof workout.id === 'string' &&
      workout.id.trim().length > 0 &&
      typeof workout.name === 'string' &&
      workout.name.trim().length > 0 &&
      typeof workout.description === 'string' &&
      Array.isArray(workout.blocks) &&
      workout.blocks.length > 0 &&
      workout.blocks.every(block =>
        typeof block === 'object' &&
        block !== null &&
        typeof block.id === 'string' &&
        [
          'reps',
          'hold',
          'emom',
          'amrap',
          'interval',
          'circuit',
          'duration'
        ].includes(block.kind)
      )
    );
  }
}