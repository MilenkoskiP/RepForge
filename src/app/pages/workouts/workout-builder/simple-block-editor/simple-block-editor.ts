import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Exercise, ExerciseTarget } from '../../../../shared/models/exercise';
import type { WorkoutBlock } from '../../../../shared/models/workout';
import type { SimpleDraft, TaskDraft, SimpleMethod } from '../builder-draft';
import { initialTaskDraft } from '../builder-draft';
import {
  formatDuration,
  isCompatible,
  isPositiveInteger,
  isNonNegativeInteger,
} from '../builder-helpers';
import { ExercisePicker } from '../exercise-picker/exercise-picker';

@Component({
  selector: 'app-simple-block-editor',
  imports: [FormsModule, ExercisePicker],
  templateUrl: './simple-block-editor.html',
  styleUrls: ['../builder-fields.css', '../builder-pattern.css'],
})
export class SimpleBlockEditor {
  readonly draft = input.required<SimpleDraft>();
  readonly selection = input.required<TaskDraft>();
  readonly exercises = input.required<readonly Exercise[]>();
  readonly resetKey = input(0);
  readonly error = input('');
  readonly draftChange = output<SimpleDraft>();
  readonly selectionChange = output<TaskDraft>();
  readonly blockAdded = output<WorkoutBlock>();
  readonly errorChange = output<string>();
  readonly method = input.required<SimpleMethod>();

  protected readonly selectedExercise = computed(() =>
    this.exercises().find((exercise) => exercise.id === this.selection().exerciseId),
  );
  protected readonly allowedExercises = computed(() =>
    this.exercises().filter((exercise) => isCompatible(exercise, this.method())),
  );
  protected readonly formatDuration = formatDuration;

  protected updateDraft(patch: Partial<SimpleDraft>): void {
    this.draftChange.emit({ ...this.draft(), ...patch });
  }
  protected clearExerciseSelection(): void {
    this.selectionChange.emit(initialTaskDraft());
  }
  protected supportsSelectedTarget(target: ExerciseTarget): boolean {
    return this.selectedExercise()?.supportedTargets.includes(target) ?? false;
  }

  protected changeDurationExecution(execution: ExerciseTarget): void {
    if (!this.supportsSelectedTarget(execution)) {
      return;
    }

    this.updateDraft({ durationExecution: execution });
    this.errorChange.emit('');
  }

  protected addDurationBlock(): void {
    this.errorChange.emit('');

    const exercise = this.selectedExercise();
    const seconds = this.draft().durationSeconds;

    if (!exercise) {
      this.errorChange.emit('Please select an exercise from the list.');
      return;
    }

    if (!exercise.supportedTargets.includes(this.draft().durationExecution)) {
      this.errorChange.emit('This exercise does not support the selected execution type.');
      return;
    }

    if (!isPositiveInteger(seconds)) {
      this.errorChange.emit('Duration must be a positive whole number.');
      return;
    }

    this.blockAdded.emit({
      id: crypto.randomUUID(),
      kind: 'duration',
      exercise: {
        id: crypto.randomUUID(),
        exerciseId: exercise.id,
      },
      target: {
        kind: 'time',
        seconds,
      },
      execution: this.draft().durationExecution,
    });

    this.clearExerciseSelection();
  }

  private addSimpleBlock(method: 'reps' | 'hold'): void {
    const sets = this.draft().sets;
    const amount = this.draft().amount;
    const restSeconds = this.draft().restSeconds;
    const selectedExercise = this.selectedExercise();

    if (!selectedExercise) {
      this.errorChange.emit('Please select an exercise from the list.');
      return;
    }

    if (!isCompatible(selectedExercise, method)) {
      this.errorChange.emit('This exercise does not support the selected training method.');
      return;
    }

    if (!isPositiveInteger(sets) || !isPositiveInteger(amount)) {
      this.errorChange.emit('Sets and performance targets must be positive whole numbers.');
      return;
    }

    if (!isNonNegativeInteger(restSeconds)) {
      this.errorChange.emit('Rest duration must be zero or a positive whole number.');
      return;
    }

    const exercise = {
      id: crypto.randomUUID(),
      exerciseId: selectedExercise.id,
    };

    if (method === 'reps') {
      this.blockAdded.emit({
        id: crypto.randomUUID(),
        kind: 'reps',
        exercise,
        sets,
        reps: amount,
        restSeconds,
      });
    } else {
      this.blockAdded.emit({
        id: crypto.randomUUID(),
        kind: 'hold',
        exercise,
        sets,
        seconds: amount,
        restSeconds,
      });
    }
  }

  protected addBlock(): void {
    this.errorChange.emit('');
    const method = this.method();
    if (method === 'duration') {
      this.addDurationBlock();
    } else {
      this.addSimpleBlock(method);
    }
  }
}
