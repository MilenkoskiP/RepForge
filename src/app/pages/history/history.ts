import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DataService } from '../../shared/services/data.service';
import { SessionService } from '../../shared/services/session.service';
import { recordedRoundProgressText, timingEvidenceText } from '../../shared/services/timed-workout-evidence';
import type {
  WorkoutSession,
  ExerciseResult,
  BlockResult
} from '../../shared/models/session';
import type {
  WorkoutBlock,
  PlannedExercise
} from '../../shared/models/workout';

type HistoryFilter = 'all' | 'completed' | 'partial';

@Component({
  imports: [DatePipe],
  selector: 'app-history',
  styleUrl: './history.css',
  templateUrl: './history.html',
})
export class History {
  protected readonly timingEvidenceText = timingEvidenceText;
  protected readonly recordedRoundProgressText = recordedRoundProgressText;
  private readonly sessionService = inject(SessionService);
  private readonly dataService = inject(DataService);

  protected readonly sessions = this.sessionService.sessions;
  protected readonly storageError = this.sessionService.storageError;

  protected readonly searchQuery = signal('');
  protected readonly statusFilter = signal<HistoryFilter>('all');
  protected readonly actionError = signal<string | null>(null);

  protected readonly totalSessions = computed(
    () => this.sessions().length
  );

  protected readonly completedSessions = computed(
    () => this.sessions().filter(
      session => session.status === 'completed'
    ).length
  );

  protected readonly partialSessions = computed(
    () => this.sessions().filter(
      session => session.status === 'partial'
    ).length
  );

  protected readonly filteredSessions = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const filter = this.statusFilter();

    return this.sessions().filter(session => {
      const matchesSearch = session.plannedWorkout.name
        .toLowerCase()
        .includes(query);

      const matchesStatus =
        filter === 'all' || session.status === filter;

      return matchesSearch && matchesStatus;
    });
  });

  protected resetFilters(): void {
    this.searchQuery.set('');
    this.statusFilter.set('all');
  }

  protected deleteSession(session: WorkoutSession): void {
    const confirmed = window.confirm(
      `Delete the recorded session "${session.plannedWorkout.name}"? This action cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    this.actionError.set(null);

    const deleted = this.sessionService.deleteSession(session.id);

    if (!deleted && !this.storageError()) {
      this.actionError.set('The workout session could not be deleted.');
    }
  }

  protected getSessionDuration(session: WorkoutSession): string {
    const start = new Date(session.startedAt).getTime();
    const end = new Date(session.finishedAt).getTime();

    const totalSeconds = Math.max(
      0,
      Math.floor((end - start) / 1000)
    );

    return this.formatDuration(totalSeconds);
  }

  protected formatDuration(totalSeconds: number): string {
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

  protected getBlockResult(
    session: WorkoutSession,
    blockId: string
  ): BlockResult | undefined {
    return session.results.find(
      result => result.blockId === blockId
    );
  }

  protected getBlockLabel(block: WorkoutBlock): string {
    switch (block.kind) {
      case 'reps':
        return 'Repetitions';

      case 'hold':
        return 'Isometric Hold';

      case 'emom':
        return 'EMOM';

      case 'amrap':
        switch (block.mode) {
          case 'rounds':
            return 'AMRAP - Maximum Rounds';

          case 'max-output':
            return 'AMRAP - Maximum Output';

          case 'max-reps-sets':
            return 'AMRAP - Maximum Repetitions per Set';
        }

      case 'interval':
        return 'Interval Training';

      case 'circuit':
        return 'Circuit Training';

      case 'duration':
        return 'Duration Training';

      default:
        return 'Workout Block';
    }
  }

  protected getExerciseName(
    block: WorkoutBlock,
    plannedExerciseId: string
  ): string {
    const plannedExercise = this.getPlannedExercises(block).find(
      exercise => exercise.id === plannedExerciseId
    );

    if (!plannedExercise) {
      return 'Unknown exercise';
    }

    return this.dataService.exercises().find(
      exercise => exercise.id === plannedExercise.exerciseId
    )?.name ?? plannedExercise.exerciseId;
  }

  private getPlannedExercises(
    block: WorkoutBlock
  ): readonly PlannedExercise[] {
    switch (block.kind) {
      case 'reps':
      case 'hold':
      case 'duration':
        return [block.exercise];

      case 'emom':
        return block.minutePattern.flatMap(
          minute => minute.tasks.map(task => task.exercise)
        );

      case 'amrap':
        if (block.mode === 'rounds') {
          return block.tasks.map(task => task.exercise);
        }

        return [block.exercise];

      case 'interval':
        return block.stations.flatMap(station => {
          const exercises = [station.work.exercise];

          if ('task' in station.recovery) {
            exercises.push(station.recovery.task.exercise);
          }

          return exercises;
        });

      case 'circuit':
        return block.tasks.map(task => task.exercise);

      default:
        return [];
    }
  }

  protected getResultText(result: ExerciseResult): string {
    const parts: string[] = [];

    if (result.reps !== undefined) {
      parts.push(`${result.reps} reps`);
    }

    if (result.seconds !== undefined) {
      parts.push(this.formatDuration(result.seconds));
    }

    if (result.distanceMeters !== undefined) {
      parts.push(`${result.distanceMeters} m`);
    }

    if (result.calories !== undefined) {
      parts.push(`${result.calories} kcal`);
    }

    return parts.length > 0
      ? parts.join(' · ')
      : 'No performance recorded';
  }
}
