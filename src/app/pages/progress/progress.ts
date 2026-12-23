
import {
  Component,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';

import { DataService } from '../../shared/services/data.service';
import { ProgressionService } from '../../shared/services/progression.service';
import { PerformanceService } from '../../shared/services/performance.service';
import { PerformanceHistory } from './performance-history';
import { PerformanceChart } from './performance-chart';
import { RecommendationService } from '../../shared/services/recommendation.service';
import { ProgressionRecommendations } from './progression-recommendations';

import type {
  ProgressionTrack,
  ProgressionLevel
} from '../../shared/models/progression';

type ProgressView = 'performance' | 'skills';

@Component({
  selector: 'app-progress',
  imports: [PerformanceHistory, PerformanceChart, ProgressionRecommendations],
  templateUrl: './progress.html',
  styleUrl: './progress.css'
})
export class Progress {
  protected readonly dataService = inject(DataService);

  protected readonly progressionService =
    inject(ProgressionService);

  private readonly performanceService =
    inject(PerformanceService);

  private readonly recommendationService = inject(RecommendationService);

  private readonly exerciseSelectionKey =
    'repforge.progress-selection.v1';

  protected readonly storageError =
    this.performanceService.storageError;

  protected readonly activeView =
    signal<ProgressView>('performance');

  protected readonly requestedExerciseId = signal(
    this.loadSelectedExercise()
  );

  protected readonly selectableExercises = computed(() => {
    const ids = [...new Set([
      ...this.performanceService.recordedExerciseIds(),
      ...this.recommendationService.recommendations().map(item => item.exercise.exerciseId)
    ])];
    return ids
      .map(id => ({
        id,
        name: this.dataService.exercises().find(
          exercise => exercise.id === id
        )?.name ?? id
      }))
      .sort((first, second) =>
        first.name.localeCompare(second.name)
      );
  });

  protected readonly selectedExerciseId = computed(() => {
    const exercises = this.selectableExercises();
    const requested = this.requestedExerciseId();

    if (exercises.some(exercise => exercise.id === requested)) {
      return requested;
    }

    const recordedIds = this.performanceService.recordedExerciseIds();
    return exercises.find(exercise => recordedIds.includes(exercise.id))?.id ?? exercises[0]?.id ?? '';
  });

  protected readonly selectedExerciseName = computed(() => {
    return this.selectableExercises().find(
      exercise => exercise.id === this.selectedExerciseId()
    )?.name ?? '';
  });

  protected readonly selectedPerformanceEntries = computed(() => {
    return this.performanceService.getExerciseEntries(
      this.selectedExerciseId()
    );
  });

  protected readonly selectedStatistics = computed(() => {
    return this.performanceService.getExerciseStatistics(
      this.selectedExerciseId()
    );
  });

  protected readonly recordedExerciseCount = computed(
    () => this.performanceService.recordedExerciseIds().length
  );

  protected readonly selectedExerciseSessionCount = computed(
    () => this.selectedStatistics().sessionCount
  );

  protected readonly selectedExerciseAttemptCount = computed(
    () => this.selectedStatistics().attemptCount
  );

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

  constructor() {
    effect(() => {
      const exerciseId = this.requestedExerciseId();

      if (exerciseId) {
        this.saveSelectedExercise(exerciseId);
      }
    });
  }

  private loadSelectedExercise(): string {
    try {
      return localStorage.getItem(
        this.exerciseSelectionKey
      ) ?? '';
    } catch (error) {
      console.warn(
        'Failed to load selected exercise:',
        error
      );

      return '';
    }
  }

  private saveSelectedExercise(exerciseId: string): void {
    try {
      localStorage.setItem(
        this.exerciseSelectionKey,
        exerciseId
      );
    } catch (error) {
      console.warn(
        'Failed to save selected exercise:',
        error
      );
    }
  }

  protected formatDuration(value: number): string {
    const totalSeconds = Math.max(0, Math.floor(value));

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts: string[] = [];

    if (hours > 0) {
      parts.push(`${hours}h`);
    }

    if (minutes > 0) {
      parts.push(`${minutes}m`);
    }

    if (seconds > 0 || parts.length === 0) {
      parts.push(`${seconds}s`);
    }

    return parts.join(' ');
  }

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
        this.progressionService.storageError() ??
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
