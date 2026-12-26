import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Exercise } from '../../../../shared/models/exercise';
import type { WorkoutBlock, ExerciseTask } from '../../../../shared/models/workout';
import type { EmomDraft, TaskDraft } from '../builder-draft';
import {
  createTask,
  getExerciseName,
  getTaskTarget,
  isCompatible,
  isPositiveInteger,
} from '../builder-helpers';
import { ExerciseTaskEditor } from '../exercise-task-editor/exercise-task-editor';

@Component({
  selector: 'app-emom-block-editor',
  imports: [FormsModule, ExerciseTaskEditor],
  templateUrl: './emom-block-editor.html',
  styleUrls: ['../builder-fields.css', '../builder-pattern.css'],
})
export class EmomBlockEditor {
  readonly draft = input.required<EmomDraft>();
  readonly selection = input.required<TaskDraft>();
  readonly exercises = input.required<readonly Exercise[]>();
  readonly resetKey = input(0);
  readonly error = input('');
  readonly draftChange = output<EmomDraft>();
  readonly selectionChange = output<TaskDraft>();
  readonly blockAdded = output<WorkoutBlock>();
  readonly errorChange = output<string>();

  protected readonly selectedExercise = computed(() =>
    this.exercises().find((exercise) => exercise.id === this.selection().exerciseId),
  );
  protected readonly allowedExercises = computed(() =>
    this.exercises().filter((exercise) => isCompatible(exercise, 'emom')),
  );
  protected readonly getTaskTarget = getTaskTarget;

  protected updateDraft(patch: Partial<EmomDraft>): void {
    this.draftChange.emit({ ...this.draft(), ...patch });
  }
  protected getExerciseName(id: string): string {
    return getExerciseName(this.exercises(), id);
  }

  private createTask(): ExerciseTask | null {
    const result = createTask(
      this.selectedExercise(),
      this.selection(),
      false,
      crypto.randomUUID(),
    );
    if (!result.task) {
      this.errorChange.emit(result.error);
    }
    return result.task;
  }

  protected addEmomMinute(appendToPrevious = false): void {
    this.errorChange.emit('');

    const task = this.createTask();

    if (!task) {
      return;
    }

    if (task.amount.kind === 'time' && task.amount.seconds > 60) {
      this.errorChange.emit('A timed exercise cannot exceed 60 seconds in an EMOM minute.');
      return;
    }

    const pattern = this.draft().emomPattern;

    if (appendToPrevious) {
      const previousMinute = pattern[pattern.length - 1];

      if (!previousMinute) {
        this.errorChange.emit('Create an EMOM minute first.');
        return;
      }

      const tasks = [...previousMinute.tasks, task];

      const timedSeconds = tasks.reduce(
        (total, currentTask) =>
          total + (currentTask.amount.kind === 'time' ? currentTask.amount.seconds : 0),
        0,
      );

      if (timedSeconds > 60) {
        this.errorChange.emit('The combined timed exercises cannot exceed 60 seconds.');
        return;
      }

      this.updateDraft({ emomPattern: [...pattern.slice(0, -1), { tasks }] });
    } else {
      this.updateDraft({ emomPattern: [...this.draft().emomPattern, { tasks: [task] }] });
    }
  }

  protected removeEmomMinute(index: number): void {
    this.updateDraft({ emomPattern: this.draft().emomPattern.filter((_, i) => i !== index) });

    this.errorChange.emit('');
  }

  protected removeEmomTask(minuteIndex: number, taskIndex: number): void {
    this.updateDraft({
      emomPattern: this.draft()
        .emomPattern.map((minute, index) =>
          index === minuteIndex
            ? {
                tasks: minute.tasks.filter((_, i) => i !== taskIndex),
              }
            : minute,
        )
        .filter((minute) => minute.tasks.length > 0),
    });

    this.errorChange.emit('');
  }

  protected addEmomBlock(): void {
    this.errorChange.emit('');

    const minutes = this.draft().emomMinutes;
    const pattern = this.draft().emomPattern;

    if (!isPositiveInteger(minutes)) {
      this.errorChange.emit('EMOM duration must be a positive whole number.');
      return;
    }

    if (pattern.length === 0) {
      this.errorChange.emit('Add at least one minute to the EMOM pattern.');
      return;
    }

    if (pattern.length > minutes) {
      this.errorChange.emit('The minute pattern cannot be longer than the total EMOM duration.');
      return;
    }

    this.blockAdded.emit({
      id: crypto.randomUUID(),
      kind: 'emom',
      minutes,
      minutePattern: pattern,
    });

    this.updateDraft({ emomPattern: [] });
  }
}
