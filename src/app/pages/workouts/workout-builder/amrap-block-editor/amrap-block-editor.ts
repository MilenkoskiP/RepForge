import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Exercise } from '../../../../shared/models/exercise';
import type { WorkoutBlock, ExerciseTask } from '../../../../shared/models/workout';
import type { AmrapDraft, TaskDraft, AmrapMode } from '../builder-draft';
import { initialTaskDraft } from '../builder-draft';
import {
  createTask,
  formatDuration,
  getExerciseName,
  getTaskTarget,
  isCompatible,
  isPositiveInteger,
  isNonNegativeInteger,
  normalizeTaskDraft,
} from '../builder-helpers';
import { ExercisePicker } from '../exercise-picker/exercise-picker';
import { ExerciseTaskEditor } from '../exercise-task-editor/exercise-task-editor';

type AmrapBlock = Extract<WorkoutBlock, { kind: 'amrap' }>;

@Component({
  selector: 'app-amrap-block-editor',
  imports: [FormsModule, ExercisePicker, ExerciseTaskEditor],
  templateUrl: './amrap-block-editor.html',
  styleUrls: ['../builder-fields.css', '../builder-pattern.css'],
})
export class AmrapBlockEditor {
  readonly draft = input.required<AmrapDraft>();
  readonly selection = input.required<TaskDraft>();
  readonly exercises = input.required<readonly Exercise[]>();
  readonly resetKey = input(0);
  readonly error = input('');
  readonly draftChange = output<AmrapDraft>();
  readonly selectionChange = output<TaskDraft>();
  readonly blockAdded = output<WorkoutBlock>();
  readonly errorChange = output<string>();

  protected readonly selectedExercise = computed(() =>
    this.exercises().find((exercise) => exercise.id === this.selection().exerciseId),
  );
  protected readonly allowedExercises = computed(() =>
    this.exercises().filter((exercise) => isCompatible(exercise, 'amrap', this.draft().amrapMode)),
  );
  protected readonly formatDuration = formatDuration;
  protected readonly getTaskTarget = getTaskTarget;

  protected updateDraft(patch: Partial<AmrapDraft>): void {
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
      false,
      crypto.randomUUID(),
    );
    if (!result.task) {
      this.errorChange.emit(result.error);
    }
    return result.task;
  }

  protected changeAmrapMode(mode: AmrapMode): void {
    const seconds =
      mode === 'rounds' ? 600 : mode === 'max-output' ? 60 : this.draft().amrapSeconds;
    this.updateDraft({ amrapMode: mode, amrapSeconds: seconds });
    this.errorChange.emit('');
    const exercise = this.selectedExercise();
    if (!exercise || !isCompatible(exercise, 'amrap', mode)) {
      this.clearExerciseSelection();
    } else {
      this.selectionChange.emit(
        mode === 'rounds'
          ? normalizeTaskDraft(exercise, this.selection(), false)
          : this.selection(),
      );
    }
  }
  protected addAmrapTask(): void {
    this.errorChange.emit('');

    const task = this.createTask();

    if (!task) {
      return;
    }

    this.updateDraft({ amrapTasks: [...this.draft().amrapTasks, task] });
  }

  protected removeAmrapTask(taskId: string): void {
    this.updateDraft({
      amrapTasks: this.draft().amrapTasks.filter((task) => task.exercise.id !== taskId),
    });

    this.errorChange.emit('');
  }

  protected addAmrapBlock(): void {
    this.errorChange.emit('');

    const seconds = this.draft().amrapSeconds;
    const sets = this.draft().amrapSets;
    const restSeconds = this.draft().amrapRestSeconds;

    let block: AmrapBlock;

    if (this.draft().amrapMode === 'rounds') {
      if (!isPositiveInteger(seconds)) {
        this.errorChange.emit('AMRAP duration must be a positive whole number.');
        return;
      }

      if (this.draft().amrapTasks.length === 0) {
        this.errorChange.emit('Add at least one exercise to the AMRAP round.');
        return;
      }

      block = {
        id: crypto.randomUUID(),
        kind: 'amrap',
        mode: 'rounds',
        seconds,
        tasks: this.draft().amrapTasks,
      };
    } else {
      const exercise = this.selectedExercise();

      if (!exercise) {
        this.errorChange.emit('Please select an exercise from the list.');
        return;
      }

      if (!exercise.supportedTargets.includes('reps')) {
        this.errorChange.emit('This AMRAP mode requires a repetition-based exercise.');
        return;
      }

      const plannedExercise = {
        id: crypto.randomUUID(),
        exerciseId: exercise.id,
      };

      if (this.draft().amrapMode === 'max-output') {
        if (!isPositiveInteger(seconds)) {
          this.errorChange.emit('AMRAP duration must be a positive whole number.');
          return;
        }

        block = {
          id: crypto.randomUUID(),
          kind: 'amrap',
          mode: 'max-output',
          seconds,
          exercise: plannedExercise,
          metric: 'reps',
        };
      } else {
        if (!isPositiveInteger(sets)) {
          this.errorChange.emit('Sets must be a positive whole number.');
          return;
        }

        if (!isNonNegativeInteger(restSeconds)) {
          this.errorChange.emit('Rest duration must be zero or a positive whole number.');
          return;
        }

        block = {
          id: crypto.randomUUID(),
          kind: 'amrap',
          mode: 'max-reps-sets',
          exercise: plannedExercise,
          sets,
          restSeconds,
        };
      }
    }

    this.blockAdded.emit(block);

    if (block.mode === 'rounds') {
      this.updateDraft({ amrapTasks: [] });
    }
  }
}
