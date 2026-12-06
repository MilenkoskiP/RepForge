export type TrainingType =
  | 'strength'
  | 'calisthenics'
  | 'emom'
  | 'amrap'
  | 'isometric'
  | 'hiit'
  | 'circuit'
  | 'cardio'
  | 'endurance'
  | 'mobility';

export interface Exercise {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly muscleGroups: readonly string[];
  readonly equipment: readonly string[];
  readonly trainingTypes: readonly TrainingType[];
}
