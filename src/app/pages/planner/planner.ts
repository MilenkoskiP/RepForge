import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';

import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';
import { RoutineService } from '../../shared/services/routine.service';

import type {
  DayOfWeek,
  Routine,
  RoutineDay
} from '../../shared/models/routine';

@Component({
  selector: 'app-planner',
  imports: [],
  templateUrl: './planner.html',
  styleUrl: './planner.css'
})
export class Planner {
  protected readonly dataService = inject(DataService);

  protected readonly customWorkoutService =
    inject(CustomWorkoutService);

  protected readonly routineService =
    inject(RoutineService);

  protected readonly weekdays: readonly DayOfWeek[] = [
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday'
  ];

  private readonly draftDays =
    signal<readonly RoutineDay[] | null>(null);

  protected readonly searchByDay =
    signal<Partial<Record<DayOfWeek, string>>>({});

  protected readonly selectedWorkoutIds =
    signal<Partial<Record<DayOfWeek, string>>>({});

  protected readonly successMessage = signal('');

  protected readonly errorMessage = signal('');

  protected readonly availableWorkouts = computed(() => [
    ...this.dataService.workouts(),
    ...this.customWorkoutService.workouts()
  ]);

  protected readonly dataReady = computed(() =>
    !this.dataService.loading() &&
    !this.dataService.error() &&
    this.dataService.workouts().length > 0
  );

  protected readonly days = computed<readonly RoutineDay[]>(() => {
    const draft = this.draftDays();

    if (draft !== null) {
      return draft;
    }

    const routine =
      this.routineService.routine() ??
      this.dataService.routines()[0];

    return this.weekdays.map(day => ({
      day,
      workoutIds: [
        ...(
          routine?.days.find(
            routineDay => routineDay.day === day
          )?.workoutIds ?? []
        )
      ]
    }));
  });

  protected readonly totalScheduledWorkouts = computed(() =>
    this.days().reduce(
      (total, day) => total + day.workoutIds.length,
      0
    )
  );

  protected readonly trainingDays = computed(() =>
    this.days().filter(
      day => day.workoutIds.length > 0
    ).length
  );

  protected readonly restDays = computed(() =>
    this.days().filter(
      day => day.workoutIds.length === 0
    ).length
  );

  protected getWorkoutName(workoutId: string): string {
    return this.availableWorkouts().find(
      workout => workout.id === workoutId
    )?.name ?? 'Workout no longer available';
  }

  protected formatDay(day: DayOfWeek): string {
    return day.charAt(0).toUpperCase() + day.slice(1);
  }

  protected updateSearch(
    day: DayOfWeek,
    value: string
  ): void {
    this.searchByDay.update(previous => ({
      ...previous,
      [day]: value
    }));

    this.selectWorkout(day, '');
  }

  protected getAvailableWorkouts(day: DayOfWeek) {
    const search = (
      this.searchByDay()[day] ?? ''
    ).trim().toLowerCase();

    const assignedIds =
      this.days().find(
        routineDay => routineDay.day === day
      )?.workoutIds ?? [];

    return this.availableWorkouts().filter(
      workout =>
        !assignedIds.includes(workout.id) &&
        workout.name.toLowerCase().includes(search)
    );
  }

  protected selectWorkout(
    day: DayOfWeek,
    workoutId: string
  ): void {
    this.selectedWorkoutIds.update(previous => ({
      ...previous,
      [day]: workoutId
    }));
  }

  protected addWorkout(day: DayOfWeek): void {
    this.successMessage.set('');
    this.errorMessage.set('');

    const workoutId = this.selectedWorkoutIds()[day];

    if (!workoutId) {
      this.errorMessage.set(
        'Please select a workout first.'
      );

      return;
    }

    const workoutExists = this.availableWorkouts().some(
      workout => workout.id === workoutId
    );

    if (!workoutExists) {
      this.errorMessage.set(
        'The selected workout is no longer available.'
      );

      return;
    }

    const currentDay = this.days().find(
      routineDay => routineDay.day === day
    );

    if (!currentDay) {
      return;
    }

    if (currentDay.workoutIds.includes(workoutId)) {
      this.errorMessage.set(
        'This workout is already assigned to this day.'
      );

      return;
    }

    this.draftDays.set(
      this.days().map(routineDay =>
        routineDay.day === day
          ? {
              ...routineDay,
              workoutIds: [
                ...routineDay.workoutIds,
                workoutId
              ]
            }
          : routineDay
      )
    );

    this.selectWorkout(day, '');

    this.updateSearch(day, '');
  }

  protected removeWorkout(
    day: DayOfWeek,
    workoutId: string
  ): void {
    this.successMessage.set('');
    this.errorMessage.set('');

    this.draftDays.set(
      this.days().map(routineDay =>
        routineDay.day === day
          ? {
              ...routineDay,
              workoutIds: routineDay.workoutIds.filter(
                id => id !== workoutId
              )
            }
          : routineDay
      )
    );
  }

  protected saveWeeklyRoutine(): void {
    this.successMessage.set('');
    this.errorMessage.set('');

    if (!this.dataReady()) {
      this.errorMessage.set(
        'Workout data must be loaded before saving.'
      );

      return;
    }

    if (this.customWorkoutService.storageError()) {
      this.errorMessage.set(
        'Custom workout data contains an error. Please resolve it before saving.'
      );

      return;
    }

    const availableIds = new Set(
      this.availableWorkouts().map(
        workout => workout.id
      )
    );

    const cleanedDays = this.days().map(day => ({
      day: day.day,
      workoutIds: day.workoutIds.filter(
        id => availableIds.has(id)
      )
    }));

    const removedUnavailableWorkouts =
      this.totalScheduledWorkouts() -
      cleanedDays.reduce(
        (total, day) => total + day.workoutIds.length,
        0
      );

    const routine: Routine = {
      id: this.routineService.routine()?.id ??
        'personal-weekly-routine',
      name: 'My Weekly Routine',
      description:
        'Your personalized calisthenics training schedule.',
      days: cleanedDays
    };

    const saved =
      this.routineService.saveRoutine(routine);

    if (!saved) {
      this.errorMessage.set(
        this.routineService.storageError() ??
        'The weekly routine could not be saved.'
      );

      return;
    }

    this.draftDays.set(null);

    this.successMessage.set(
      removedUnavailableWorkouts > 0
        ? 'Weekly routine saved. Unavailable workouts were removed.'
        : 'Weekly routine saved successfully.'
    );
  }
}