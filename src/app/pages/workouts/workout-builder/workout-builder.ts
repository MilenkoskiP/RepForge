import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';

import { FormsModule } from '@angular/forms';

import { DataService } from '../../../shared/services/data.service';

import { CustomWorkoutService } from '../../../shared/services/custom-workout.service';

import type {
  Workout,
  WorkoutBlock,
  EmomMinute,
  ExerciseTask,
  IntervalStation,
  Recovery,
  OutputMetric
} from '../../../shared/models/workout';

import type {
  Exercise,
  ExerciseTarget
} from '../../../shared/models/exercise';

type BuilderMethod =
  | 'reps'
  | 'hold'
  | 'emom'
  | 'amrap'
  | 'interval'
  | 'circuit'
  | 'duration';

type AmrapMode =
  | 'rounds'
  | 'max-output'
  | 'max-reps-sets';

type TaskTarget =
  | 'reps'
  | 'time'
  | 'timed-reps';

type AmrapBlock = Extract<
  WorkoutBlock,
  { kind: 'amrap' }
>;

type IntervalWorkDraft = Pick<
  IntervalStation,
  'work' | 'scoreMetric'
>;

@Component({
  selector: 'app-workout-builder',
  imports: [FormsModule],
  templateUrl: './workout-builder.html',
  styleUrl: './workout-builder.css'
})
export class WorkoutBuilder {
  protected readonly dataService = inject(DataService);

  private readonly customWorkoutService =
  inject(CustomWorkoutService);

  protected readonly saveMessage = signal('');
  protected readonly saveErrorMessage = signal('');

  protected readonly editingWorkoutId =
  signal<string | null>(null);

  protected workoutName = '';
  protected workoutDescription = '';

  protected readonly selectedExerciseId = signal('');
  protected readonly exerciseSearch = signal('');
  protected readonly exerciseMenuOpen = signal(false);
  protected readonly activeExerciseIndex = signal(-1);

  private readonly methodState =
    signal<BuilderMethod>('reps');

  private readonly amrapModeState =
    signal<AmrapMode>('rounds');

  protected get selectedMethod(): BuilderMethod {
    return this.methodState();
  }

  protected get amrapMode(): AmrapMode {
    return this.amrapModeState();
  }

  protected readonly selectedExercise = computed(() =>
    this.dataService.exercises().find(
      exercise => exercise.id === this.selectedExerciseId()
    )
  );

  protected sets: number | null = 3;
  protected amount: number | null = 10;
  protected restSeconds: number | null = 60;

  protected taskTargetType: TaskTarget = 'reps';
  protected taskAmount: number | null = 10;

  protected emomMinutes: number | null = 10;

  protected readonly emomPattern =
    signal<readonly EmomMinute[]>([]);

  protected amrapSeconds: number | null = 600;
  protected amrapSets: number | null = 3;
  protected amrapRestSeconds: number | null = 90;

  protected readonly amrapTasks =
    signal<readonly ExerciseTask[]>([]);

  protected intervalRounds: number | null = 3;

  protected recoveryType: 'rest' | 'active' = 'rest';

  protected intervalRestSeconds: number | null = 30;

  protected readonly intervalWork =
    signal<IntervalWorkDraft | null>(null);

  protected readonly intervalStations =
    signal<readonly IntervalStation[]>([]);

  protected circuitRounds: number | null = 3;

  protected circuitExerciseRest: number | null = 15;

  protected circuitRoundRest: number | null = 60;

  protected readonly circuitTasks =
    signal<readonly ExerciseTask[]>([]);

  protected durationSeconds: number | null = 60;

  protected durationExecution: ExerciseTarget = 'reps';

  protected readonly blocks =
    signal<readonly WorkoutBlock[]>([]);

  protected readonly errorMessage = signal('');

  protected readonly filteredExercises = computed(() => {
    const search = this.selectedExerciseId()
      ? ''
      : this.exerciseSearch().trim().toLowerCase();

    return this.dataService.exercises().filter(
      exercise =>
        this.isCompatible(exercise, this.selectedMethod) &&
        exercise.name.toLowerCase().includes(search)
    );
  });

  private isCompatible(
    exercise: Exercise,
    method: BuilderMethod
  ): boolean {
    if (method === 'reps' || method === 'hold') {
      return exercise.supportedTargets.includes(method);
    }

    if (
      method === 'amrap' &&
      this.amrapMode !== 'rounds'
    ) {
      return exercise.supportedTargets.includes('reps');
    }

    return exercise.supportedTargets.length > 0;
  }

  protected supportsSelectedTarget(
    target: ExerciseTarget
  ): boolean {
    return this.selectedExercise()
      ?.supportedTargets.includes(target) ?? false;
  }

  protected supportsTimedRepetitions(): boolean {
    return (
      this.selectedMethod === 'interval' &&
      this.intervalWork() === null &&
      this.supportsSelectedTarget('reps')
    );
  }

  protected get showExerciseSelector(): boolean {
    return (
      this.selectedMethod !== 'interval' ||
      !this.intervalWork() ||
      this.recoveryType === 'active'
    );
  }

  protected get showTaskTarget(): boolean {
    return (
      this.selectedMethod === 'emom' ||
      this.selectedMethod === 'circuit' ||
      (
        this.selectedMethod === 'amrap' &&
        this.amrapMode === 'rounds'
      ) ||
      (
        this.selectedMethod === 'interval' &&
        this.showExerciseSelector
      )
    );
  }

  protected get showHoldPosition(): boolean {
    return (
      this.selectedMethod === 'hold' ||
      (
        this.showTaskTarget &&
        this.taskTargetType === 'time'
      ) ||
      (
        this.selectedMethod === 'duration' &&
        this.durationExecution === 'hold'
      )
    );
  }

  private syncTaskTarget(exercise: Exercise): void {
    const current = this.taskTargetType === 'time'
      ? 'hold'
      : 'reps';

    const timedRepsInvalid =
      this.taskTargetType === 'timed-reps' &&
      !this.supportsTimedRepetitions();

    if (
      timedRepsInvalid ||
      !exercise.supportedTargets.includes(current)
    ) {
      this.changeTaskTargetType(
        exercise.supportedTargets.includes('reps')
          ? 'reps'
          : 'time'
      );
    }
  }

  private syncDurationExecution(
    exercise: Exercise
  ): void {
    if (
      !exercise.supportedTargets.includes(
        this.durationExecution
      )
    ) {
      this.durationExecution =
        exercise.supportedTargets.includes('reps')
          ? 'reps'
          : 'hold';
    }
  }

  private clearExerciseSelection(): void {
    this.selectedExerciseId.set('');
    this.exerciseSearch.set('');
    this.taskTargetType = 'reps';
    this.taskAmount = 10;
    this.closeExerciseMenu();
  }

  private syncSelection(): void {
    this.closeExerciseMenu();

    const exercise = this.selectedExercise();

    if (
      !exercise ||
      !this.isCompatible(exercise, this.selectedMethod)
    ) {
      this.clearExerciseSelection();
      return;
    }

    if (this.showTaskTarget) {
      this.syncTaskTarget(exercise);
    }

    if (this.selectedMethod === 'duration') {
      this.syncDurationExecution(exercise);
    }
  }

  protected openExerciseMenu(): void {
    if (!this.exerciseMenuOpen()) {
      this.exerciseMenuOpen.set(true);
      this.activeExerciseIndex.set(-1);
    }
  }

  protected toggleExerciseMenu(
    input: HTMLInputElement
  ): void {
    if (this.exerciseMenuOpen()) {
      this.closeExerciseMenu();
    } else {
      input.focus();
      this.openExerciseMenu();
    }
  }

  protected closeExerciseMenu(): void {
    this.exerciseMenuOpen.set(false);
    this.activeExerciseIndex.set(-1);
  }

  protected updateExerciseSearch(value: string): void {
    this.selectedExerciseId.set('');
    this.exerciseSearch.set(value);
    this.exerciseMenuOpen.set(true);

    this.activeExerciseIndex.set(
      this.filteredExercises().length > 0 ? 0 : -1
    );

    this.errorMessage.set('');
  }

  protected selectExercise(exercise: Exercise): void {
    if (!this.isCompatible(exercise, this.selectedMethod)) {
      return;
    }

    this.selectedExerciseId.set(exercise.id);
    this.exerciseSearch.set(exercise.name);

    if (this.showTaskTarget) {
      this.syncTaskTarget(exercise);
    }

    if (this.selectedMethod === 'duration') {
      this.syncDurationExecution(exercise);
    }

    this.closeExerciseMenu();
    this.errorMessage.set('');
  }

  protected onExerciseFocusOut(event: FocusEvent): void {
    const container = event.currentTarget as HTMLElement;
    const nextElement = event.relatedTarget as Node | null;

    if (!nextElement || !container.contains(nextElement)) {
      this.closeExerciseMenu();
    }
  }

  protected onExerciseKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      this.closeExerciseMenu();
      return;
    }

    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp'
    ) {
      event.preventDefault();
      this.openExerciseMenu();

      const count = this.filteredExercises().length;

      if (count === 0) {
        return;
      }

      const current = this.activeExerciseIndex();

      const next = event.key === 'ArrowDown'
        ? (current + 1) % count
        : current <= 0 ? count - 1 : current - 1;

      this.activeExerciseIndex.set(next);

      requestAnimationFrame(() => {
        if (this.exerciseMenuOpen()) {
          document
            .getElementById('exercise-option-' + next)
            ?.scrollIntoView({ block: 'nearest' });
        }
      });

      return;
    }

    if (
      event.key === 'Enter' &&
      this.exerciseMenuOpen()
    ) {
      event.preventDefault();

      const exercise =
        this.filteredExercises()[this.activeExerciseIndex()];

      if (exercise) {
        this.selectExercise(exercise);
      }
    }
  }

  protected changeMethod(method: BuilderMethod): void {
    this.methodState.set(method);
    this.errorMessage.set('');

    if (method === 'reps') {
      this.amount = 10;
    } else if (method === 'hold') {
      this.amount = 30;
    }

    this.syncSelection();
  }

  protected changeAmrapMode(mode: AmrapMode): void {
    this.amrapModeState.set(mode);

    if (mode === 'rounds') {
      this.amrapSeconds = 600;
    } else if (mode === 'max-output') {
      this.amrapSeconds = 60;
    }

    this.errorMessage.set('');
    this.syncSelection();
  }

  protected changeTaskTargetType(type: TaskTarget): void {
    const target = type === 'time'
      ? 'hold'
      : 'reps';

    if (
      type === 'timed-reps' &&
      !this.supportsTimedRepetitions()
    ) {
      return;
    }

    if (!this.supportsSelectedTarget(target)) {
      return;
    }

    this.taskTargetType = type;
    this.taskAmount = type === 'reps' ? 10 : 30;

    this.errorMessage.set('');
  }

  protected changeDurationExecution(
    execution: ExerciseTarget
  ): void {
    if (!this.supportsSelectedTarget(execution)) {
      return;
    }

    this.durationExecution = execution;
    this.errorMessage.set('');
  }

  private createTask(): ExerciseTask | null {
    const exercise = this.selectedExercise();
    const amount = this.taskAmount;

    if (!exercise) {
      this.errorMessage.set(
        'Please select an exercise from the list.'
      );
      return null;
    }

    const target = this.taskTargetType === 'time'
      ? 'hold'
      : 'reps';

    if (!exercise.supportedTargets.includes(target)) {
      this.errorMessage.set(
        'This exercise does not support the selected target.'
      );
      return null;
    }

    if (
      this.taskTargetType === 'timed-reps' &&
      !this.supportsTimedRepetitions()
    ) {
      this.errorMessage.set(
        'Timed repetitions are available for interval work.'
      );
      return null;
    }

    if (!this.isPositiveInteger(amount)) {
      this.errorMessage.set(
        'The target must be a positive whole number.'
      );
      return null;
    }

    return {
      exercise: {
        id: crypto.randomUUID(),
        exerciseId: exercise.id
      },
      amount: this.taskTargetType === 'reps'
        ? {
            kind: 'reps',
            reps: amount
          }
        : {
            kind: 'time',
            seconds: amount
          }
    };
  }

  private appendBlock(block: WorkoutBlock): void {
    this.blocks.update(previous => [
      ...previous,
      block
    ]);

    this.closeExerciseMenu();
  }

  protected addEmomMinute(
    appendToPrevious = false
  ): void {
    this.errorMessage.set('');

    const task = this.createTask();

    if (!task) {
      return;
    }

    if (
      task.amount.kind === 'time' &&
      task.amount.seconds > 60
    ) {
      this.errorMessage.set(
        'A timed exercise cannot exceed 60 seconds in an EMOM minute.'
      );
      return;
    }

    const pattern = this.emomPattern();

    if (appendToPrevious) {
      const previousMinute =
        pattern[pattern.length - 1];

      if (!previousMinute) {
        this.errorMessage.set(
          'Create an EMOM minute first.'
        );
        return;
      }

      const tasks = [
        ...previousMinute.tasks,
        task
      ];

      const timedSeconds = tasks.reduce(
        (total, currentTask) =>
          total + (
            currentTask.amount.kind === 'time'
              ? currentTask.amount.seconds
              : 0
          ),
        0
      );

      if (timedSeconds > 60) {
        this.errorMessage.set(
          'The combined timed exercises cannot exceed 60 seconds.'
        );
        return;
      }

      this.emomPattern.set([
        ...pattern.slice(0, -1),
        { tasks }
      ]);
    } else {
      this.emomPattern.update(previous => [
        ...previous,
        { tasks: [task] }
      ]);
    }

    this.closeExerciseMenu();
  }

  protected removeEmomMinute(index: number): void {
    this.emomPattern.update(previous =>
      previous.filter((_, i) => i !== index)
    );

    this.errorMessage.set('');
  }

  protected removeEmomTask(
    minuteIndex: number,
    taskIndex: number
  ): void {
    this.emomPattern.update(previous =>
      previous
        .map((minute, index) =>
          index === minuteIndex
            ? {
                tasks: minute.tasks.filter(
                  (_, i) => i !== taskIndex
                )
              }
            : minute
        )
        .filter(minute => minute.tasks.length > 0)
    );

    this.errorMessage.set('');
  }

  protected addEmomBlock(): void {
    this.errorMessage.set('');

    const minutes = this.emomMinutes;
    const pattern = this.emomPattern();

    if (!this.isPositiveInteger(minutes)) {
      this.errorMessage.set(
        'EMOM duration must be a positive whole number.'
      );
      return;
    }

    if (pattern.length === 0) {
      this.errorMessage.set(
        'Add at least one minute to the EMOM pattern.'
      );
      return;
    }

    if (pattern.length > minutes) {
      this.errorMessage.set(
        'The minute pattern cannot be longer than the total EMOM duration.'
      );
      return;
    }

    this.appendBlock({
      id: crypto.randomUUID(),
      kind: 'emom',
      minutes,
      minutePattern: pattern
    });

    this.emomPattern.set([]);
  }

  protected addAmrapTask(): void {
    this.errorMessage.set('');

    const task = this.createTask();

    if (!task) {
      return;
    }

    this.amrapTasks.update(previous => [
      ...previous,
      task
    ]);

    this.closeExerciseMenu();
  }

  protected removeAmrapTask(taskId: string): void {
    this.amrapTasks.update(previous =>
      previous.filter(
        task => task.exercise.id !== taskId
      )
    );

    this.errorMessage.set('');
  }

  protected addAmrapBlock(): void {
    this.errorMessage.set('');

    const seconds = this.amrapSeconds;
    const sets = this.amrapSets;
    const restSeconds = this.amrapRestSeconds;

    let block: AmrapBlock;

    if (this.amrapMode === 'rounds') {
      if (!this.isPositiveInteger(seconds)) {
        this.errorMessage.set(
          'AMRAP duration must be a positive whole number.'
        );
        return;
      }

      if (this.amrapTasks().length === 0) {
        this.errorMessage.set(
          'Add at least one exercise to the AMRAP round.'
        );
        return;
      }

      block = {
        id: crypto.randomUUID(),
        kind: 'amrap',
        mode: 'rounds',
        seconds,
        tasks: this.amrapTasks()
      };

    } else {
      const exercise = this.selectedExercise();

      if (!exercise) {
        this.errorMessage.set(
          'Please select an exercise from the list.'
        );
        return;
      }

      if (!exercise.supportedTargets.includes('reps')) {
        this.errorMessage.set(
          'This AMRAP mode requires a repetition-based exercise.'
        );
        return;
      }

      const plannedExercise = {
        id: crypto.randomUUID(),
        exerciseId: exercise.id
      };

      if (this.amrapMode === 'max-output') {
        if (!this.isPositiveInteger(seconds)) {
          this.errorMessage.set(
            'AMRAP duration must be a positive whole number.'
          );
          return;
        }

        block = {
          id: crypto.randomUUID(),
          kind: 'amrap',
          mode: 'max-output',
          seconds,
          exercise: plannedExercise,
          metric: 'reps'
        };

      } else {
        if (!this.isPositiveInteger(sets)) {
          this.errorMessage.set(
            'Sets must be a positive whole number.'
          );
          return;
        }

        if (!this.isNonNegativeInteger(restSeconds)) {
          this.errorMessage.set(
            'Rest duration must be zero or a positive whole number.'
          );
          return;
        }

        block = {
          id: crypto.randomUUID(),
          kind: 'amrap',
          mode: 'max-reps-sets',
          exercise: plannedExercise,
          sets,
          restSeconds
        };
      }
    }

    this.appendBlock(block);

    if (block.mode === 'rounds') {
      this.amrapTasks.set([]);
    }
  }

  protected setIntervalWork(): void {
    this.errorMessage.set('');

    if (this.intervalWork()) {
      this.errorMessage.set(
        'Complete or cancel the current station first.'
      );
      return;
    }

    const task = this.createTask();

    if (!task) {
      return;
    }

    const draft: IntervalWorkDraft =
      this.taskTargetType === 'timed-reps'
        ? {
            work: task,
            scoreMetric: 'reps'
          }
        : {
            work: task
          };

    this.intervalWork.set(draft);
    this.clearExerciseSelection();
  }

  protected changeRecoveryType(
    type: 'rest' | 'active'
  ): void {
    this.recoveryType = type;
    this.clearExerciseSelection();
    this.errorMessage.set('');
  }

  protected cancelIntervalWork(): void {
    this.intervalWork.set(null);
    this.recoveryType = 'rest';
    this.clearExerciseSelection();
    this.errorMessage.set('');
  }

  protected addIntervalStation(): void {
    this.errorMessage.set('');

    const draft = this.intervalWork();

    if (!draft) {
      this.errorMessage.set(
        'Configure the work exercise first.'
      );
      return;
    }

    let recovery: Recovery;

    if (this.recoveryType === 'rest') {
      const seconds = this.intervalRestSeconds;

      if (!this.isNonNegativeInteger(seconds)) {
        this.errorMessage.set(
          'Recovery duration must be zero or a positive whole number.'
        );
        return;
      }

      recovery = {
        kind: 'rest',
        seconds
      };

    } else {
      const task = this.createTask();

      if (!task) {
        return;
      }

      recovery = {
        kind: 'active',
        task
      };
    }

    const station: IntervalStation = {
      ...draft,
      recovery
    };

    this.intervalStations.update(previous => [
      ...previous,
      station
    ]);

    this.intervalWork.set(null);
    this.recoveryType = 'rest';
    this.clearExerciseSelection();
  }

  protected removeIntervalStation(
    stationId: string
  ): void {
    this.intervalStations.update(previous =>
      previous.filter(
        station => station.work.exercise.id !== stationId
      )
    );

    this.errorMessage.set('');
  }

  protected addIntervalBlock(): void {
    this.errorMessage.set('');

    const rounds = this.intervalRounds;
    const stations = this.intervalStations();

    if (!this.isPositiveInteger(rounds)) {
      this.errorMessage.set(
        'Rounds must be a positive whole number.'
      );
      return;
    }

    if (this.intervalWork()) {
      this.errorMessage.set(
        'Complete or cancel the current station first.'
      );
      return;
    }

    if (stations.length === 0) {
      this.errorMessage.set(
        'Add at least one interval station.'
      );
      return;
    }

    this.appendBlock({
      id: crypto.randomUUID(),
      kind: 'interval',
      rounds,
      stations
    });

    this.intervalStations.set([]);
    this.clearExerciseSelection();
  }

  protected addCircuitTask(): void {
    this.errorMessage.set('');

    const task = this.createTask();

    if (!task) {
      return;
    }

    this.circuitTasks.update(previous => [
      ...previous,
      task
    ]);

    this.closeExerciseMenu();
  }

  protected removeCircuitTask(taskId: string): void {
    this.circuitTasks.update(previous =>
      previous.filter(
        task => task.exercise.id !== taskId
      )
    );

    this.errorMessage.set('');
  }

  protected addCircuitBlock(): void {
    this.errorMessage.set('');

    const rounds = this.circuitRounds;
    const exerciseRest = this.circuitExerciseRest;
    const roundRest = this.circuitRoundRest;
    const tasks = this.circuitTasks();

    if (!this.isPositiveInteger(rounds)) {
      this.errorMessage.set(
        'Circuit rounds must be a positive whole number.'
      );
      return;
    }

    if (
      !this.isNonNegativeInteger(exerciseRest) ||
      !this.isNonNegativeInteger(roundRest)
    ) {
      this.errorMessage.set(
        'Rest durations must be zero or positive whole numbers.'
      );
      return;
    }

    if (tasks.length === 0) {
      this.errorMessage.set(
        'Add at least one exercise to the circuit.'
      );
      return;
    }

    this.appendBlock({
      id: crypto.randomUUID(),
      kind: 'circuit',
      rounds,
      tasks,
      restBetweenExercisesSeconds: exerciseRest,
      restBetweenRoundsSeconds: roundRest
    });

    this.circuitTasks.set([]);
    this.clearExerciseSelection();
  }

  protected addDurationBlock(): void {
    this.errorMessage.set('');

    const exercise = this.selectedExercise();
    const seconds = this.durationSeconds;

    if (!exercise) {
      this.errorMessage.set(
        'Please select an exercise from the list.'
      );
      return;
    }

    if (
      !exercise.supportedTargets.includes(
        this.durationExecution
      )
    ) {
      this.errorMessage.set(
        'This exercise does not support the selected execution type.'
      );
      return;
    }

    if (!this.isPositiveInteger(seconds)) {
      this.errorMessage.set(
        'Duration must be a positive whole number.'
      );
      return;
    }

    this.appendBlock({
      id: crypto.randomUUID(),
      kind: 'duration',
      exercise: {
        id: crypto.randomUUID(),
        exerciseId: exercise.id
      },
      target: {
        kind: 'time',
        seconds
      },
      execution: this.durationExecution
    });

    this.clearExerciseSelection();
  }

  protected getTaskTarget(
    task: ExerciseTask,
    scoreMetric?: OutputMetric
  ): string {
    switch (task.amount.kind) {
      case 'reps':
        return `${task.amount.reps} repetitions`;

      case 'time':
        return scoreMetric === 'reps'
          ? `${task.amount.seconds} seconds of repetitions`
          : `${task.amount.seconds} seconds`;

      case 'distance':
        return `${task.amount.meters} meters`;

      case 'calories':
        return `${task.amount.calories} calories`;
    }
  }

  protected formatDuration(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes === 0) {
      return `${remainingSeconds} seconds`;
    }

    if (remainingSeconds === 0) {
      return `${minutes} min`;
    }

    return `${minutes} min ${remainingSeconds} sec`;
  }

  protected addBlock(): void {
    this.errorMessage.set('');

    switch (this.selectedMethod) {
      case 'emom':
        this.addEmomBlock();
        return;

      case 'amrap':
        this.addAmrapBlock();
        return;

      case 'interval':
        this.addIntervalBlock();
        return;

      case 'circuit':
        this.addCircuitBlock();
        return;

      case 'duration':
        this.addDurationBlock();
        return;

      case 'reps':
        this.addSimpleBlock('reps');
        return;

      case 'hold':
        this.addSimpleBlock('hold');
        return;
    }
  }

  private addSimpleBlock(
    method: 'reps' | 'hold'
  ): void {
    const sets = this.sets;
    const amount = this.amount;
    const restSeconds = this.restSeconds;
    const selectedExercise = this.selectedExercise();

    if (!selectedExercise) {
      this.errorMessage.set(
        'Please select an exercise from the list.'
      );
      return;
    }

    if (!this.isCompatible(selectedExercise, method)) {
      this.errorMessage.set(
        'This exercise does not support the selected training method.'
      );
      return;
    }

    if (
      !this.isPositiveInteger(sets) ||
      !this.isPositiveInteger(amount)
    ) {
      this.errorMessage.set(
        'Sets and performance targets must be positive whole numbers.'
      );
      return;
    }

    if (!this.isNonNegativeInteger(restSeconds)) {
      this.errorMessage.set(
        'Rest duration must be zero or a positive whole number.'
      );
      return;
    }

    const exercise = {
      id: crypto.randomUUID(),
      exerciseId: selectedExercise.id
    };

    if (method === 'reps') {
      this.appendBlock({
        id: crypto.randomUUID(),
        kind: 'reps',
        exercise,
        sets,
        reps: amount,
        restSeconds
      });
    } else {
      this.appendBlock({
        id: crypto.randomUUID(),
        kind: 'hold',
        exercise,
        sets,
        seconds: amount,
        restSeconds
      });
    }
  }

      isEditingWorkout(workoutId: string): boolean {
    return this.editingWorkoutId() === workoutId;
  }

    startEditing(workout: Workout): boolean {
    const hasDraft =
      this.workoutName.trim().length > 0 ||
      this.workoutDescription.trim().length > 0 ||
      this.blocks().length > 0 ||
      this.emomPattern().length > 0 ||
      this.amrapTasks().length > 0 ||
      this.intervalWork() !== null ||
      this.intervalStations().length > 0 ||
      this.circuitTasks().length > 0;

    if (
      hasDraft &&
      !window.confirm(
        'Discard the current unsaved workout?'
      )
    ) {
      return false;
    }

    this.resetWorkoutDraft();

    this.editingWorkoutId.set(workout.id);

    this.workoutName = workout.name;
    this.workoutDescription = workout.description;
    this.blocks.set([...workout.blocks]);

    return true;
  }

  protected cancelEditing(): void {
    const confirmed = window.confirm(
      'Cancel editing and discard unsaved changes?'
    );

    if (!confirmed) {
      return;
    }

    this.resetWorkoutDraft();
  }

  private resetWorkoutDraft(): void {
    this.editingWorkoutId.set(null);

    this.workoutName = '';
    this.workoutDescription = '';

    this.blocks.set([]);
    this.emomPattern.set([]);
    this.amrapTasks.set([]);
    this.intervalWork.set(null);
    this.intervalStations.set([]);
    this.circuitTasks.set([]);

    this.recoveryType = 'rest';

    this.saveMessage.set('');
    this.saveErrorMessage.set('');
    this.errorMessage.set('');

    this.clearExerciseSelection();
  }

   protected saveWorkout(): void {
    this.saveMessage.set('');
    this.saveErrorMessage.set('');

    if (
      this.emomPattern().length > 0 ||
      this.amrapTasks().length > 0 ||
      this.intervalWork() !== null ||
      this.intervalStations().length > 0 ||
      this.circuitTasks().length > 0
    ) {
      this.saveErrorMessage.set(
        'Complete or remove unfinished training blocks before saving.'
      );

      return;
    }

    const editingId = this.editingWorkoutId();

    const workout = editingId === null
      ? this.customWorkoutService.addWorkout(
          this.workoutName,
          this.workoutDescription,
          this.blocks()
        )
      : this.customWorkoutService.updateWorkout(
          editingId,
          this.workoutName,
          this.workoutDescription,
          this.blocks()
        );

    if (!workout) {
      this.saveErrorMessage.set(
        this.customWorkoutService.storageError() ??
        'The workout could not be saved.'
      );

      return;
    }

    this.resetWorkoutDraft();

    this.saveMessage.set(
      editingId === null
        ? `Workout "${workout.name}" saved successfully.`
        : `Workout "${workout.name}" updated successfully.`
    );
  }

  protected removeBlock(blockId: string): void {
    this.blocks.update(previous =>
      previous.filter(block => block.id !== blockId)
    );
  }

  protected getExerciseName(exerciseId: string): string {
    return this.dataService.exercises().find(
      exercise => exercise.id === exerciseId
    )?.name ?? 'Unknown exercise';
  }

  private isPositiveInteger(
    value: number | null
  ): value is number {
    return (
      value !== null &&
      Number.isSafeInteger(value) &&
      value > 0
    );
  }

  private isNonNegativeInteger(
    value: number | null
  ): value is number {
    return (
      value !== null &&
      Number.isSafeInteger(value) &&
      value >= 0
    );
  }
}