export type Theme = 'light' | 'dark';

export interface UserPreferences {
  readonly theme: Theme;
  readonly activeRoutineId: string | null;
}
