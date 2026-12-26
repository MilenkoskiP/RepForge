import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Exercise, ExerciseTarget } from '../../../../shared/models/exercise';
import type { TaskDraft, TaskTarget } from '../builder-draft';
import { normalizeTaskDraft } from '../builder-helpers';
import { ExercisePicker } from '../exercise-picker/exercise-picker';

@Component({
  selector: 'app-exercise-task-editor',
  imports: [FormsModule, ExercisePicker],
  templateUrl: './exercise-task-editor.html',
  styleUrl: '../builder-fields.css',
})
export class ExerciseTaskEditor {
  readonly exercises = input.required<readonly Exercise[]>();
  readonly draft = input.required<TaskDraft>();
  readonly allowTimedReps = input(false);
  readonly maxHoldSeconds = input<number | null>(null);
  readonly label = input('Exercise');
  readonly resetKey = input(0);
  readonly draftChange = output<TaskDraft>();
  readonly edited = output<void>();

  protected readonly selectedExercise = computed(() =>
    this.exercises().find((exercise) => exercise.id === this.draft().exerciseId),
  );
  protected supportsSelectedTarget(target: ExerciseTarget): boolean {
    return this.selectedExercise()?.supportedTargets.includes(target) ?? false;
  }
  protected supportsTimedRepetitions(): boolean {
    return this.allowTimedReps() && this.supportsSelectedTarget('reps');
  }
  protected updateDraft(patch: Partial<TaskDraft>): void {
    this.draftChange.emit({ ...this.draft(), ...patch });
    this.edited.emit();
  }
  protected pick(exercise: Exercise | null): void {
    const draft = { ...this.draft(), exerciseId: exercise?.id ?? '' };
    this.draftChange.emit(
      exercise ? normalizeTaskDraft(exercise, draft, this.allowTimedReps()) : draft,
    );
    this.edited.emit();
  }
  protected changeTaskTargetType(type: TaskTarget): void {
    if (
      (type === 'timed-reps' && !this.supportsTimedRepetitions()) ||
      !this.supportsSelectedTarget(type === 'time' ? 'hold' : 'reps')
    ) {
      return;
    }
    this.updateDraft({ taskTargetType: type, taskAmount: type === 'reps' ? 10 : 30 });
  }
}
