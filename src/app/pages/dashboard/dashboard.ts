import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';
import { RoutineService } from '../../shared/services/routine.service';
import { SessionService } from '../../shared/services/session.service';
import type { DayOfWeek } from '../../shared/models/routine';

@Component({
  selector: 'app-dashboard',
  imports: [DatePipe, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard {
  protected readonly dataService = inject(DataService);

  protected readonly customWorkoutService =
    inject(CustomWorkoutService);

  private readonly routineService = inject(RoutineService);
  protected readonly sessionService = inject(SessionService);

  // Read the browser's local date when the Dashboard is opened.
  protected readonly today = new Date();
  private readonly weekdays: readonly DayOfWeek[] = [
    'sunday', 'monday', 'tuesday', 'wednesday',
    'thursday', 'friday', 'saturday'
  ];

  protected readonly totalWorkouts = computed(() =>
    this.dataService.workouts().length +
    this.customWorkoutService.workouts().length
  );

  protected readonly routine = computed(() =>
    this.routineService.routine() ?? this.dataService.routines()[0] ?? null
  );

  protected readonly todayPlan = computed(() =>
    this.routine()?.days.find(day => day.day === this.weekdays[this.today.getDay()])
  );

  protected readonly todayWorkouts = computed(() => {
    const workouts = [
      ...this.dataService.workouts(),
      ...this.customWorkoutService.workouts()
    ];

    return (this.todayPlan()?.workoutIds ?? []).map(id => ({
      id,
      workout: workouts.find(workout => workout.id === id)
    }));
  });

  protected readonly routineError = computed(() =>
    this.dataService.error() ??
    this.routineService.storageError() ??
    this.customWorkoutService.storageError()
  );

  protected readonly recentSessions = computed(() =>
    [...this.sessionService.sessions()]
      .sort((first, second) => Date.parse(second.finishedAt) - Date.parse(first.finishedAt))
      .slice(0, 3)
  );
}
