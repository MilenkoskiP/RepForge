import { computed, inject, Injectable } from '@angular/core';
import type { ExerciseRecommendation } from '../models/recommendation';
import { CustomWorkoutService } from './custom-workout.service';
import { DataService } from './data.service';
import { SessionService } from './session.service';
import { recommendWorkout } from './workout-recommendations';

@Injectable({ providedIn: 'root' })
export class RecommendationService {
  private readonly data = inject(DataService);
  private readonly customWorkouts = inject(CustomWorkoutService);
  private readonly history = inject(SessionService);

  readonly loading = this.data.loading;
  readonly sourceError = computed<string | null>(() => {
    const error = this.data.error() ?? this.customWorkouts.storageError() ?? this.history.storageError();
    const ids = [...this.data.workouts(), ...this.customWorkouts.workouts()].map(workout => workout.id);
    return error ?? (new Set(ids).size !== ids.length ? 'Workout identities are ambiguous across workout sources.' : null);
  });

  // No storage, writes, automatic edits or connection to manual skill levels.
  readonly recommendations = computed<readonly ExerciseRecommendation[]>(() => {
    if (this.loading() || this.sourceError()) { return []; }
    const sessions = this.history.sessions();
    return [...this.data.workouts(), ...this.customWorkouts.workouts()]
      .flatMap(workout => recommendWorkout(workout, sessions));
  });

  forWorkout(workoutId: string): readonly ExerciseRecommendation[] {
    return this.recommendations().filter(recommendation => recommendation.workoutId === workoutId);
  }
}
