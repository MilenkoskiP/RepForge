import { Injectable, signal } from '@angular/core';

import type {
  DayOfWeek,
  Routine
} from '../models/routine';

@Injectable({
  providedIn: 'root'
})
export class RoutineService {
  private readonly storageKey = 'repforge.routine.v1';

  private readonly validDays: readonly DayOfWeek[] = [
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday'
  ];

  private readonly routineState =
    signal<Routine | null>(null);

  private readonly errorState =
    signal<string | null>(null);

  private loadFailed = false;

  readonly routine = this.routineState.asReadonly();

  readonly storageError = this.errorState.asReadonly();

  constructor() {
    this.loadRoutine();
  }

  private loadRoutine(): void {
    try {
      const savedData = localStorage.getItem(
        this.storageKey
      );

      if (savedData === null) {
        return;
      }

      const parsed: unknown = JSON.parse(savedData);

      if (!this.isStoredRoutine(parsed)) {
        throw new Error('Invalid saved routine data.');
      }

      this.routineState.set(parsed);

    } catch (error) {
      this.loadFailed = true;

      this.errorState.set(
        'Saved routine could not be loaded.'
      );

      console.warn(
        'Failed to load weekly routine:',
        error
      );
    }
  }

  saveRoutine(routine: Routine): boolean {
    this.errorState.set(null);

    if (this.loadFailed) {
      this.errorState.set(
        'The routine cannot be saved because existing data could not be loaded.'
      );

      return false;
    }

    if (!this.isStoredRoutine(routine)) {
      this.errorState.set(
        'The weekly routine contains invalid data.'
      );

      return false;
    }

    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify(routine)
      );

      this.routineState.set(routine);

      return true;

    } catch (error) {
      this.errorState.set(
        'The weekly routine could not be saved.'
      );

      console.warn(
        'Failed to save weekly routine:',
        error
      );

      return false;
    }
  }

  private isStoredRoutine(
    value: unknown
  ): value is Routine {
    if (
      typeof value !== 'object' ||
      value === null
    ) {
      return false;
    }

    const routine = value as Partial<Routine>;

    if (
      typeof routine.id !== 'string' ||
      routine.id.trim().length === 0 ||
      typeof routine.name !== 'string' ||
      routine.name.trim().length === 0 ||
      typeof routine.description !== 'string' ||
      !Array.isArray(routine.days) ||
      routine.days.length !== this.validDays.length
    ) {
      return false;
    }

    const seenDays = new Set<DayOfWeek>();

    for (const day of routine.days) {
      if (
        typeof day !== 'object' ||
        day === null ||
        !this.validDays.includes(day.day) ||
        seenDays.has(day.day) ||
        !Array.isArray(day.workoutIds)
      ) {
        return false;
      }

         if (
        !day.workoutIds.every(
         (id: unknown) =>
          typeof id === 'string' &&
          id.trim().length > 0
      )
    ) {
      return false;
    }

      if (
        new Set(day.workoutIds).size !==
        day.workoutIds.length
      ) {
        return false;
      }

      seenDays.add(day.day);
    }

    return true;
  }
}