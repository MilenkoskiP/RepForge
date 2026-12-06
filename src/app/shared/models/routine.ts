export type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export interface RoutineDay {
  readonly day: DayOfWeek;
  readonly workoutIds: readonly string[];
}

export interface Routine {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly days: readonly RoutineDay[];
}
