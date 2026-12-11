import { Component, inject } from '@angular/core';
import { DataService } from '../../shared/services/data.service';

@Component({
  selector: 'app-planner',
  imports: [],
  templateUrl: './planner.html',
  styleUrl: './planner.css'
})
export class Planner {
  protected readonly dataService = inject(DataService);

  protected getWorkoutName(workoutId: string): string {
    return this.dataService.workouts().find(
      workout => workout.id === workoutId
    )?.name ?? 'Unknown workout';
  }
}