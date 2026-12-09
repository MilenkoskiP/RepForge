import { Injectable, signal } from '@angular/core';

import type {
  ProgressionTrack
} from '../models/progression';

@Injectable({
  providedIn: 'root'
})
export class ProgressionService {
  private readonly completedState =
    signal<ReadonlySet<string>>(new Set<string>());

  readonly completedLevelIds =
    this.completedState.asReadonly();

  getCompletedCount(track: ProgressionTrack): number {
    return track.levels.filter(
      level => this.completedLevelIds().has(level.id)
    ).length;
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

    this.completedState.update(previous => {
      const updated = new Set(previous);
      updated.add(level.id);
      return updated;
    });

    return true;
  }
}