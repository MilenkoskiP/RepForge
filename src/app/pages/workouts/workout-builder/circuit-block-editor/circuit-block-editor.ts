import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Exercise } from '../../../../shared/models/exercise';
import type { WorkoutBlock, ExerciseTask } from '../../../../shared/models/workout';
import type { CircuitDraft, TaskDraft } from '../builder-draft';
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
  selector: 'app-circuit-block-editor',
  imports: [FormsModule, ExerciseTaskEditor],
  templateUrl: './circuit-block-editor.html',
  styleUrls: ['../builder-fields.css', '../builder-pattern.css'],
})
export class CircuitBlockEditor {
  readonly draft = input.required<CircuitDraft>();
  readonly selection = input.required<TaskDraft>();
  readonly exercises = input.required<readonly Exercise[]>();
  readonly resetKey = input(0);
  readonly error = input('');
  readonly draftChange = output<CircuitDraft>();
  readonly selectionChange = output<TaskDraft>();
  readonly blockAdded = output<WorkoutBlock>();
  readonly errorChange = output<string>();

  protected readonly selectedExercise = computed(() =>
    this.exercises().find((exercise) => exercise.id === this.selection().exerciseId),
  );
  protected readonly allowedExercises = computed(() =>
    this.exercises().filter((exercise) => isCompatible(exercise, 'circuit')),
  );
  protected readonly getTaskTarget = getTaskTarget;

  protected updateDraft(patch: Partial<CircuitDraft>): void {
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

  protected addCircuitTask(): void {
    this.errorChange.emit('');

    const task = this.createTask();

    if (!task) {
      return;
    }

    this.updateDraft({ circuitTasks: [...this.draft().circuitTasks, task] });
  }

  protected removeCircuitTask(taskId: string): void {
    this.updateDraft({
      circuitTasks: this.draft().circuitTasks.filter((task) => task.exercise.id !== taskId),
    });

    this.errorChange.emit('');
  }

  protected addCircuitBlock(): void {
    this.errorChange.emit('');

    const rounds = this.draft().circuitRounds;
    const exerciseRest = this.draft().circuitExerciseRest;
    const roundRest = this.draft().circuitRoundRest;
    const tasks = this.draft().circuitTasks;

    if (!isPositiveInteger(rounds)) {
      this.errorChange.emit('Circuit rounds must be a positive whole number.');
      return;
    }

    if (!isNonNegativeInteger(exerciseRest) || !isNonNegativeInteger(roundRest)) {
      this.errorChange.emit('Rest durations must be zero or positive whole numbers.');
      return;
    }

    if (tasks.length === 0) {
      this.errorChange.emit('Add at least one exercise to the circuit.');
      return;
    }

    this.blockAdded.emit({
      id: crypto.randomUUID(),
      kind: 'circuit',
      rounds,
      tasks,
      restBetweenExercisesSeconds: exerciseRest,
      restBetweenRoundsSeconds: roundRest,
    });

    this.updateDraft({ circuitTasks: [] });
    this.clearExerciseSelection();
  }
}
