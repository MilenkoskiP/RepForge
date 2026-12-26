import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../../shared/services/data.service';
import { CustomWorkoutService } from '../../../shared/services/custom-workout.service';
import type { Workout, WorkoutBlock } from '../../../shared/models/workout';
import type { BuilderMethod, TaskDraft } from './builder-draft';
import {
  initialTaskDraft,
  initialSimpleDraft,
  initialEmomDraft,
  initialAmrapDraft,
  initialIntervalDraft,
  initialCircuitDraft,
} from './builder-draft';
import { isCompatible, normalizeTaskDraft } from './builder-helpers';
import { SimpleBlockEditor } from './simple-block-editor/simple-block-editor';
import { EmomBlockEditor } from './emom-block-editor/emom-block-editor';
import { AmrapBlockEditor } from './amrap-block-editor/amrap-block-editor';
import { IntervalBlockEditor } from './interval-block-editor/interval-block-editor';
import { CircuitBlockEditor } from './circuit-block-editor/circuit-block-editor';
import { WorkoutBlockPreview } from './workout-block-preview/workout-block-preview';

@Component({
  selector: 'app-workout-builder',
  imports: [
    FormsModule,
    SimpleBlockEditor,
    EmomBlockEditor,
    AmrapBlockEditor,
    IntervalBlockEditor,
    CircuitBlockEditor,
    WorkoutBlockPreview,
  ],
  templateUrl: './workout-builder.html',
  styleUrls: ['./builder-fields.css', './workout-builder.css'],
})
export class WorkoutBuilder {
  protected readonly dataService = inject(DataService);
  private readonly customWorkoutService = inject(CustomWorkoutService);

  protected workoutName = '';
  protected workoutDescription = '';
  protected readonly editingWorkoutId = signal<string | null>(null);
  protected readonly blocks = signal<readonly WorkoutBlock[]>([]);
  protected readonly selectedMethod = signal<BuilderMethod>('reps');
  protected readonly selection = signal(initialTaskDraft());
  protected readonly simpleDraft = signal(initialSimpleDraft());
  protected readonly emomDraft = signal(initialEmomDraft());
  protected readonly amrapDraft = signal(initialAmrapDraft());
  protected readonly intervalDraft = signal(initialIntervalDraft());
  protected readonly circuitDraft = signal(initialCircuitDraft());
  protected readonly errorMessage = signal('');
  protected readonly saveMessage = signal('');
  protected readonly saveErrorMessage = signal('');
  // Resets picker interaction state, including when the active editor stays mounted.
  protected readonly pickerResetKey = signal(0);

  protected readonly hasUnfinishedBlocks = computed(
    () =>
      this.emomDraft().emomPattern.length > 0 ||
      this.amrapDraft().amrapTasks.length > 0 ||
      this.intervalDraft().intervalWork !== null ||
      this.intervalDraft().intervalStations.length > 0 ||
      this.circuitDraft().circuitTasks.length > 0,
  );

  protected changeMethod(method: BuilderMethod): void {
    this.selectedMethod.set(method);
    this.errorMessage.set('');
    if (method === 'reps' || method === 'hold') {
      this.simpleDraft.update((draft) => ({ ...draft, amount: method === 'reps' ? 10 : 30 }));
    }
    this.syncSelection();
    this.pickerResetKey.update((value) => value + 1);
  }

  protected updateSelection(selection: TaskDraft): void {
    this.selection.set(selection);
    if (selection.exerciseId) {
      this.syncSelection();
    }
    this.errorMessage.set('');
  }

  // Selection/target entry is shared; each method retains its configuration and tasks.
  private syncSelection(): void {
    const method = this.selectedMethod();
    const exercise = this.dataService
      .exercises()
      .find((item) => item.id === this.selection().exerciseId);
    if (!exercise || !isCompatible(exercise, method, this.amrapDraft().amrapMode)) {
      this.selection.set(initialTaskDraft());
      return;
    }
    const hasTaskTarget =
      method === 'emom' ||
      method === 'circuit' ||
      (method === 'amrap' && this.amrapDraft().amrapMode === 'rounds') ||
      (method === 'interval' &&
        (!this.intervalDraft().intervalWork || this.intervalDraft().recoveryType === 'active'));
    if (hasTaskTarget) {
      this.selection.set(
        normalizeTaskDraft(
          exercise,
          this.selection(),
          method === 'interval' && !this.intervalDraft().intervalWork,
        ),
      );
    }
    if (
      method === 'duration' &&
      !exercise.supportedTargets.includes(this.simpleDraft().durationExecution)
    ) {
      this.simpleDraft.update((draft) => ({
        ...draft,
        durationExecution: exercise.supportedTargets.includes('reps') ? 'reps' : 'hold',
      }));
    }
  }

  protected appendBlock(block: WorkoutBlock): void {
    this.blocks.update((previous) => [...previous, block]);
  }

  protected removeBlock(blockId: string): void {
    this.blocks.update((previous) => previous.filter((block) => block.id !== blockId));
  }

  isEditingWorkout(workoutId: string): boolean {
    return this.editingWorkoutId() === workoutId;
  }

  startEditing(workout: Workout): boolean {
    const hasDraft =
      this.workoutName.trim().length > 0 ||
      this.workoutDescription.trim().length > 0 ||
      this.blocks().length > 0 ||
      this.hasUnfinishedBlocks();
    if (hasDraft && !window.confirm('Discard the current unsaved workout?')) {
      return false;
    }
    this.resetWorkoutDraft();
    this.editingWorkoutId.set(workout.id);
    this.workoutName = workout.name;
    this.workoutDescription = workout.description;
    // Imported blocks retain every identity and optional field.
    this.blocks.set([...workout.blocks]);
    return true;
  }

  protected cancelEditing(): void {
    if (window.confirm('Cancel editing and discard unsaved changes?')) {
      this.resetWorkoutDraft();
    }
  }

  private resetWorkoutDraft(): void {
    this.editingWorkoutId.set(null);
    this.workoutName = '';
    this.workoutDescription = '';
    this.blocks.set([]);
    // As before, preserve configuration values while discarding pending compositions.
    this.emomDraft.update((draft) => ({ ...draft, emomPattern: [] }));
    this.amrapDraft.update((draft) => ({ ...draft, amrapTasks: [] }));
    this.intervalDraft.update((draft) => ({
      ...draft,
      intervalWork: null,
      intervalStations: [],
      recoveryType: 'rest',
    }));
    this.circuitDraft.update((draft) => ({ ...draft, circuitTasks: [] }));
    this.selection.set(initialTaskDraft());
    this.pickerResetKey.update((value) => value + 1);
    this.saveMessage.set('');
    this.saveErrorMessage.set('');
    this.errorMessage.set('');
  }

  protected saveWorkout(): void {
    this.saveMessage.set('');
    this.saveErrorMessage.set('');
    if (this.hasUnfinishedBlocks()) {
      this.saveErrorMessage.set('Complete or remove unfinished training blocks before saving.');
      return;
    }
    const editingId = this.editingWorkoutId();
    const workout =
      editingId === null
        ? this.customWorkoutService.addWorkout(
            this.workoutName,
            this.workoutDescription,
            this.blocks(),
          )
        : this.customWorkoutService.updateWorkout(
            editingId,
            this.workoutName,
            this.workoutDescription,
            this.blocks(),
          );
    if (!workout) {
      this.saveErrorMessage.set(
        this.customWorkoutService.storageError() ?? 'The workout could not be saved.',
      );
      return;
    }
    this.resetWorkoutDraft();
    this.saveMessage.set(
      editingId === null
        ? `Workout "${workout.name}" saved successfully.`
        : `Workout "${workout.name}" updated successfully.`,
    );
  }
}
