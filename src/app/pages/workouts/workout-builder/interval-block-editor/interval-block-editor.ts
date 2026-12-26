import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Exercise } from '../../../../shared/models/exercise';
import type { WorkoutBlock, ExerciseTask, Recovery } from '../../../../shared/models/workout';
import type { IntervalDraft, TaskDraft } from '../builder-draft';
import { initialTaskDraft } from '../builder-draft';
import {
  createTask,
  getExerciseName,
  getTaskTarget,
  isCompatible,
  isPositiveInteger,
  isNonNegativeInteger,
} from '../builder-helpers';
import { ExerciseTaskEditor } from '../exercise-task-editor/exercise-task-editor';

@Component({
  selector: 'app-interval-block-editor',
  imports: [FormsModule, ExerciseTaskEditor],
  templateUrl: './interval-block-editor.html',
  styleUrls: ['../builder-fields.css', '../builder-pattern.css'],
})
export class IntervalBlockEditor {
  readonly draft = input.required<IntervalDraft>();
  readonly selection = input.required<TaskDraft>();
  readonly exercises = input.required<readonly Exercise[]>();
  readonly resetKey = input(0);
  readonly error = input('');
  readonly draftChange = output<IntervalDraft>();
  readonly selectionChange = output<TaskDraft>();
  readonly blockAdded = output<WorkoutBlock>();
  readonly errorChange = output<string>();

  protected readonly selectedExercise = computed(() =>
    this.exercises().find((exercise) => exercise.id === this.selection().exerciseId),
  );
  protected readonly allowedExercises = computed(() =>
    this.exercises().filter((exercise) => isCompatible(exercise, 'interval')),
  );
  protected readonly getTaskTarget = getTaskTarget;

  protected updateDraft(patch: Partial<IntervalDraft>): void {
    this.draftChange.emit({ ...this.draft(), ...patch });
  }
  protected clearExerciseSelection(): void {
    this.selectionChange.emit(initialTaskDraft());
  }
  protected getExerciseName(id: string): string {
    return getExerciseName(this.exercises(), id);
  }

  private createTask(): ExerciseTask | null {
    const result = createTask(
      this.selectedExercise(),
      this.selection(),
      this.draft().intervalWork === null,
      crypto.randomUUID(),
    );
    if (!result.task) {
      this.errorChange.emit(result.error);
    }
    return result.task;
  }

  protected setIntervalWork(): void {
    this.errorChange.emit('');
    if (this.draft().intervalWork) {
      this.errorChange.emit('Complete or cancel the current station first.');
      return;
    }
    const task = this.createTask();
    if (!task) {
      return;
    }
    this.updateDraft({
      intervalWork:
        this.selection().taskTargetType === 'timed-reps'
          ? { work: task, scoreMetric: 'reps' }
          : { work: task },
    });
    this.clearExerciseSelection();
  }

  protected changeRecoveryType(type: 'rest' | 'active'): void {
    this.updateDraft({ recoveryType: type });
    this.clearExerciseSelection();
    this.errorChange.emit('');
  }

  protected cancelIntervalWork(): void {
    this.updateDraft({ intervalWork: null, recoveryType: 'rest' });
    this.clearExerciseSelection();
    this.errorChange.emit('');
  }

  protected addIntervalStation(): void {
    this.errorChange.emit('');
    const draft = this.draft();
    if (!draft.intervalWork) {
      this.errorChange.emit('Configure the work exercise first.');
      return;
    }
    let recovery: Recovery;
    if (draft.recoveryType === 'rest') {
      if (!isNonNegativeInteger(draft.intervalRestSeconds)) {
        this.errorChange.emit('Recovery duration must be zero or a positive whole number.');
        return;
      }
      recovery = { kind: 'rest', seconds: draft.intervalRestSeconds };
    } else {
      const task = this.createTask();
      if (!task) {
        return;
      }
      recovery = { kind: 'active', task };
    }
    this.updateDraft({
      intervalStations: [...draft.intervalStations, { ...draft.intervalWork, recovery }],
      intervalWork: null,
      recoveryType: 'rest',
    });
    this.clearExerciseSelection();
  }

  protected removeIntervalStation(id: string): void {
    this.updateDraft({
      intervalStations: this.draft().intervalStations.filter(
        (station) => station.work.exercise.id !== id,
      ),
    });
    this.errorChange.emit('');
  }

  protected addIntervalBlock(): void {
    this.errorChange.emit('');
    const draft = this.draft();
    if (!isPositiveInteger(draft.intervalRounds)) {
      this.errorChange.emit('Rounds must be a positive whole number.');
      return;
    }
    if (draft.intervalWork) {
      this.errorChange.emit('Complete or cancel the current station first.');
      return;
    }
    if (draft.intervalStations.length === 0) {
      this.errorChange.emit('Add at least one interval station.');
      return;
    }
    this.blockAdded.emit({
      id: crypto.randomUUID(),
      kind: 'interval',
      rounds: draft.intervalRounds,
      stations: draft.intervalStations,
    });
    this.updateDraft({ intervalStations: [] });
    this.clearExerciseSelection();
  }
}
