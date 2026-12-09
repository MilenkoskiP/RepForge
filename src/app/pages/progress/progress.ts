import { Component, inject, signal } from '@angular/core';

import { DataService } from '../../shared/services/data.service';
import { ProgressionService } from '../../shared/services/progression.service';

import type {
  ProgressionTrack,
  ProgressionLevel
} from '../../shared/models/progression';

@Component({
  selector: 'app-progress',
  imports: [],
  templateUrl: './progress.html',
  styleUrl: './progress.css'
})
export class Progress {
  protected readonly dataService = inject(DataService);

  protected readonly progressionService =
    inject(ProgressionService);

  protected readonly messages = signal<
    Record<string, { text: string; success: boolean }>
  >({});

  private readonly unilateralExercises = new Set([
    'archer-push-up',
    'assisted-one-arm-push-up',
    'one-arm-push-up',
    'archer-pull-up',
    'assisted-one-arm-pull-up',
    'one-arm-pull-up',
    'split-squat',
    'assisted-pistol-squat',
    'box-pistol-squat',
    'pistol-squat',
    'one-leg-l-sit',
    'one-leg-front-lever',
    'side-plank',
    'vertical-flag-hold',
    'tuck-human-flag',
    'straddle-human-flag',
    'human-flag'
  ]);

  protected getExerciseName(exerciseId: string): string {
    return this.dataService.exercises().find(
      exercise => exercise.id === exerciseId
    )?.name ?? 'Unknown exercise';
  }

  protected requiresBothSides(level: ProgressionLevel): boolean {
    return this.unilateralExercises.has(level.exerciseId);
  }

  protected getRequirementText(
    level: ProgressionLevel
  ): string {
    const requirement = level.requirement;

    const suffix = this.requiresBothSides(level)
      ? ' per side'
      : '';

    if (requirement.kind === 'reps') {
      const unit = requirement.reps === 1
        ? 'repetition'
        : 'repetitions';

      return `${requirement.reps} ${unit}${suffix}`;
    }

    return `${requirement.seconds} seconds${suffix}`;
  }

  protected getCurrentLevel(
    track: ProgressionTrack
  ): ProgressionLevel | undefined {
    const index =
      this.progressionService.getCompletedCount(track);

    return track.levels[index];
  }

  protected recordPerformance(
    track: ProgressionTrack,
    level: ProgressionLevel,
    input: HTMLInputElement
  ): void {
    const amount = Number(input.value);

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      this.setMessage(
        track.id,
        'Please enter a valid positive whole number.',
        false
      );

      return;
    }

    const completed = this.progressionService.completeLevel(
      track,
      level.id,
      amount
    );

    if (completed) {
      input.value = '';

      this.setMessage(
        track.id,
        this.getCurrentLevel(track)
          ? 'Challenge completed! Next level unlocked.'
          : 'Congratulations! Skill tree completed!',
        true
      );
    } else {
      this.setMessage(
        track.id,
        'Target not reached. Keep training!',
        false
      );
    }
  }

  private setMessage(
    trackId: string,
    text: string,
    success: boolean
  ): void {
    this.messages.update(previous => ({
      ...previous,
      [trackId]: { text, success }
    }));
  }
}