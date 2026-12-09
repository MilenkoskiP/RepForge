export type ProgressionRequirement =
  | {
      readonly kind: 'reps';
      readonly reps: number;
    }
  | {
      readonly kind: 'hold';
      readonly seconds: number;
    };

export interface ProgressionLevel {
  readonly id: string;
  readonly exerciseId: string;
  readonly requirement: ProgressionRequirement;
}

export interface ProgressionTrack {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly levels: readonly ProgressionLevel[];
}