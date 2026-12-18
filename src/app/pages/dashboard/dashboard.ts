import { Component, computed, inject } from '@angular/core';

import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';

@Component({
  selector: 'app-dashboard',
  imports: [],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard {
  protected readonly dataService = inject(DataService);

  protected readonly customWorkoutService =
    inject(CustomWorkoutService);

  protected readonly totalWorkouts = computed(() =>
    this.dataService.workouts().length +
    this.customWorkoutService.workouts().length
  );
}