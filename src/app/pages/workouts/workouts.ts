  import { Component, inject } from '@angular/core';

  import { DataService } from '../../shared/services/data.service';
  import { WorkoutBuilder } from './workout-builder/workout-builder';

  @Component({
    selector: 'app-workouts',
    imports: [WorkoutBuilder],
    templateUrl: './workouts.html',
    styleUrl: './workouts.css'
  })
  export class Workouts {
    protected readonly dataService = inject(DataService);
  }