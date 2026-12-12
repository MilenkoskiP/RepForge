import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';

import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';
import { WorkoutBuilder } from './workout-builder/workout-builder';
import type { Workout } from '../../shared/models/workout';

@Component({
  selector: 'app-workouts',
  imports: [WorkoutBuilder],
  templateUrl: './workouts.html',
  styleUrl: './workouts.css'
})
export class Workouts {
  protected readonly dataService = inject(DataService);

  protected readonly customWorkoutService =
    inject(CustomWorkoutService);

  protected readonly selectedWorkoutId =
    signal<string | null>(null);

  protected readonly deleteErrorMessage = signal('');

  protected readonly totalWorkouts = computed(() =>
    this.dataService.workouts().length +
    this.customWorkoutService.workouts().length
  );

  protected toggleWorkout(workoutId: string): void {
    this.selectedWorkoutId.update(current =>
      current === workoutId ? null : workoutId
    );

    this.deleteErrorMessage.set('');
  }

    protected editWorkout(
    workout: Workout,
    builder: WorkoutBuilder,
    builderSection: HTMLElement
  ): void {
    const started = builder.startEditing(workout);

    if (!started) {
      return;
    }

    this.selectedWorkoutId.set(null);

    builderSection.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  protected deleteWorkout(workout: Workout): void {
    this.deleteErrorMessage.set('');

    const confirmed = window.confirm(
      `Are you sure you want to delete "${workout.name}"?`
    );

    if (!confirmed) {
      return;
    }

    const deleted = this.customWorkoutService
      .deleteWorkout(workout.id);

    if (!deleted) {
      this.deleteErrorMessage.set(
        this.customWorkoutService.storageError() ??
        'The workout could not be deleted.'
      );

      return;
    }

    this.selectedWorkoutId.set(null);
  }
}