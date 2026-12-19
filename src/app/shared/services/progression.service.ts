import { Injectable, signal } from '@angular/core';

import type {
  ProgressionTrack
} from '../models/progression';

@Injectable({
  providedIn: 'root'
})
export class ProgressionService {
  private readonly storageKey = 'repforge.progression.v1';

  private readonly storageErrorState =
    signal<string | null>(null);

  private loadFailed = false;

  private readonly completedState =
    signal<ReadonlySet<string>>(this.loadCompletedLevels());

  readonly completedLevelIds =
    this.completedState.asReadonly();

  readonly storageError =
    this.storageErrorState.asReadonly();

  private loadCompletedLevels(): ReadonlySet<string> {
    try {
      const savedData = localStorage.getItem(this.storageKey);

      if (savedData === null) {
        return new Set<string>();
      }

      const parsed: unknown = JSON.parse(savedData);

      if (
        !Array.isArray(parsed) ||
        !parsed.every(
          id => typeof id === 'string' && id.trim().length > 0
        )
      ) {
        throw new Error('Invalid progression data.');
      }

      return new Set<string>(parsed);

    } catch (error) {
      this.loadFailed = true;
      this.storageErrorState.set(
        'Saved progression could not be loaded.'
      );

      console.warn('Failed to load saved progression:', error);

      return new Set<string>();
    }
  }

  private saveCompletedLevels(completedLevels: ReadonlySet<string>): boolean {
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify([...completedLevels])
      );

      this.completedState.set(completedLevels);
      this.storageErrorState.set(null);
      return true;

    } catch (error) {
      this.storageErrorState.set(
        'Progress could not be saved.'
      );

      console.warn('Failed to save progression:', error);
      return false;
    }
  }

  getCompletedCount(track: ProgressionTrack): number {
    let completed = 0;

    for (const level of track.levels) {
      if (!this.completedLevelIds().has(level.id)) {
        break;
      }

      completed++;
    }

    return completed;
  }

  getProgressPercentage(track: ProgressionTrack): number {
    if (track.levels.length === 0) {
      return 0;
    }

    return Math.round(
      this.getCompletedCount(track) /
      track.levels.length * 100
    );
  }

  getLevelStatus(
    track: ProgressionTrack,
    index: number
  ): 'completed' | 'unlocked' | 'locked' {
    const completed = this.getCompletedCount(track);

    if (index < completed) {
      return 'completed';
    }

    if (index === completed) {
      return 'unlocked';
    }

    return 'locked';
  }

  completeLevel(
    track: ProgressionTrack,
    levelId: string,
    amount: number
  ): boolean {
    if (this.loadFailed) {
      return false;
    }

    const currentIndex = this.getCompletedCount(track);
    const level = track.levels[currentIndex];

    if (!level || level.id !== levelId) {
      return false;
    }

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return false;
    }

    const target = level.requirement.kind === 'reps'
      ? level.requirement.reps
      : level.requirement.seconds;

    if (amount < target) {
      return false;
    }

    const updated = new Set(this.completedLevelIds());

    for (const laterLevel of track.levels.slice(currentIndex + 1)) {
      updated.delete(laterLevel.id);
    }

    updated.add(level.id);

    return this.saveCompletedLevels(updated);
  }
}
