import {
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkoutBuilder } from './workout-builder/workout-builder';
import { DifficultyRating } from './difficulty-rating';
import { WorkoutTimingFeedback, timingDraftError, timingFromDraft, type TimingFeedbackDraft } from './workout-timing-feedback';
import { getAmrapRoundProgress, recordedRoundProgressText } from '../../shared/services/timed-workout-evidence';
import { summarizeBlock } from '../../shared/services/workout-summary';

import type {
  Workout,
  WorkoutBlock,
  ExerciseTask,
  PlannedExercise,
  WorkAmount,
  OutputMetric
} from '../../shared/models/workout';

import type {
  ExerciseResult,
  ExerciseFeedback,
  BlockTimingFeedback
} from '../../shared/models/session';

type RecordingMetric =
  | 'reps'
  | 'seconds'
  | 'distanceMeters'
  | 'calories';

interface RecordingStep {
  readonly exerciseId: string;
  readonly plannedExerciseId: string;
  readonly metric: RecordingMetric;
  readonly secondaryMetric?: RecordingMetric;
  readonly target: string;
  readonly position: string;
  readonly restSeconds: number;
  readonly timeLimitSeconds?: number;
  readonly completeOnRecord: boolean;
  readonly completedRounds?: number;
}

interface RecordingOptions {
  readonly secondaryMetric?: RecordingMetric;
  readonly restSeconds?: number;
  readonly timeLimitSeconds?: number;
  readonly completeOnRecord?: boolean;
  readonly completedRounds?: number;
}

interface IntervalRecordingStep {
  readonly task: ExerciseTask;
  readonly station: number;
  readonly recovery: boolean;
  readonly restSeconds: number;
  readonly scoreMetric?: OutputMetric;
}

@Component({
  selector: 'app-workouts',
  imports: [WorkoutBuilder, DifficultyRating, WorkoutTimingFeedback, FormsModule],
  templateUrl: './workouts.html',
  styleUrl: './workouts.css'
})
export class Workouts {
  protected readonly recordedRoundProgressText = recordedRoundProgressText;
  private readonly sessionSection = viewChild<ElementRef<HTMLElement>>('sessionSection');

  private focusSessionControl(selector: string): void {
    requestAnimationFrame(() => {
      this.sessionSection()?.nativeElement.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  protected readonly dataService = inject(DataService);

  protected readonly customWorkoutService =
    inject(CustomWorkoutService);

  protected readonly sessionService =
    inject(SessionService);

  protected readonly selectedWorkoutId =
    signal<string | null>(null);

  protected readonly deleteErrorMessage = signal('');

  protected readonly sessionErrorMessage = signal('');

  protected readonly sessionSuccessMessage = signal('');
  protected readonly reviewingFeedback = signal(false);
  protected readonly exerciseFeedback = signal<readonly ExerciseFeedback[]>([]);
  private readonly timingFeedback = signal<readonly {
    readonly blockId: string; readonly draft: TimingFeedbackDraft; readonly performance: string;
  }[]>([]);

  protected timingDraft(blockId: string): TimingFeedbackDraft | undefined {
    const result = this.sessionService.activeSession()?.results.find(item => item.blockId === blockId);
    const entry = this.timingFeedback().find(item => item.blockId === blockId);
    return entry?.performance === JSON.stringify(result) ? entry?.draft : undefined;
  }

  protected setTimingDraft(blockId: string, draft: TimingFeedbackDraft | undefined): void {
    const result = this.sessionService.activeSession()?.results.find(item => item.blockId === blockId);
    this.timingFeedback.update(entries => [
      ...entries.filter(item => item.blockId !== blockId),
      ...(draft && result ? [{ blockId, draft, performance: JSON.stringify(result) }] : [])
    ]);
  }
  protected readonly overallDifficulty = signal<number | undefined>(undefined);
  protected readonly feedbackNotes = signal('');
  protected readonly workoutSummary = computed(() => {
    const session = this.sessionService.activeSession();
    return session?.plannedWorkout.blocks.map(block => {
      const result = session.results.find(item => item.blockId === block.id);
      return { block, result, exercises: summarizeBlock(block, result) };
    }) ?? [];
  });
  protected readonly hasEmom = computed(() =>
    this.workoutSummary().some(summary => summary.block.kind === 'emom')
  );
  protected readonly hasAmrap = computed(() =>
    this.workoutSummary().some(summary => summary.block.kind === 'amrap')
  );

  protected getBlockLabel(block: WorkoutBlock): string {
    // Use the same method names as the workout builder and history details.
    switch (block.kind) {
      case 'reps': return 'Repetitions';
      case 'hold': return 'Isometric Hold';
      case 'emom': return 'EMOM';
      case 'interval': return 'Interval Training';
      case 'circuit': return 'Circuit Training';
      case 'duration': return 'Duration Training';
      case 'amrap':
        switch (block.mode) {
          case 'rounds': return 'AMRAP - Maximum Rounds';
          case 'max-output': return 'AMRAP - Maximum Output';
          case 'max-reps-sets': return 'AMRAP - Maximum Repetitions per Set';
        }
    }
  }

  protected exerciseRating(blockId: string, plannedExerciseId: string): number | undefined {
    return this.exerciseFeedback().find(item => item.blockId === blockId && item.plannedExerciseId === plannedExerciseId)?.difficultyRating;
  }

  protected setExerciseRating(blockId: string, plannedExerciseId: string, difficultyRating: number | undefined): void {
    this.exerciseFeedback.update(entries => [
      ...entries.filter(item => item.blockId !== blockId || item.plannedExerciseId !== plannedExerciseId),
      { blockId, plannedExerciseId, difficultyRating }
    ]);
  }

  private resetFeedback(): void {
    this.reviewingFeedback.set(false);
    this.exerciseFeedback.set([]);
    this.timingFeedback.set([]);
    this.overallDifficulty.set(undefined);
    this.feedbackNotes.set('');
  }

  protected returnToRecording(): void {
    this.reviewingFeedback.set(false);
    this.sessionErrorMessage.set('');
    this.focusSessionControl(this.currentRecording() ? '#actual-performance' : '.finish-session-button');
  }
  protected readonly sessionMessageType =
  signal<'completed' | 'partial' | 'cancelled'>('completed');

  protected readonly totalWorkouts = computed(() =>
    this.dataService.workouts().length +
    this.customWorkoutService.workouts().length
  );

  protected readonly currentBlock = computed(() => {
    const session = this.sessionService.activeSession();

    if (!session) {
      return null;
    }

    return session.plannedWorkout.blocks.find(
      block =>
        !session.completedBlockIds.includes(block.id)
    ) ?? null;
  });

  protected readonly currentBlockResults = computed(
    (): readonly ExerciseResult[] => {
      const session = this.sessionService.activeSession();
      const block = this.currentBlock();

      if (!session || !block) {
        return [];
      }

      return session.results.find(
        result => result.blockId === block.id
      )?.exercises ?? [];
    }
  );

  protected readonly currentSetNumber = computed(() =>
    this.currentBlockResults().length + 1
  );

  protected readonly currentRecording = computed(
    (): RecordingStep | null => {
      const block = this.currentBlock();

      if (!block) {
        return null;
      }

      return this.buildRecordingStep(
        block,
        this.currentBlockResults().length
      );
    }
  );

  protected readonly currentAmrapRounds = computed(() => {
    const block = this.currentBlock();

    if (
      !block ||
      block.kind !== 'amrap' ||
      block.mode !== 'rounds' ||
      block.tasks.length === 0
    ) {
      return 0;
    }

    return getAmrapRoundProgress(block, this.currentBlockResults()).progress?.fullRounds;
  });

  protected readonly sessionProgress = computed(() => {
    const session = this.sessionService.activeSession();

    if (!session || session.plannedWorkout.blocks.length === 0) {
      return 0;
    }

    return Math.round(
      session.completedBlockIds.length /
      session.plannedWorkout.blocks.length * 100
    );
  });

  protected getExerciseName(exerciseId: string): string {
    return this.dataService.exercises().find(
      exercise => exercise.id === exerciseId
    )?.name ?? exerciseId;
  }

  protected getMetricLabel(metric: RecordingMetric): string {
    switch (metric) {
      case 'reps':
        return 'Actual repetitions';

      case 'seconds':
        return 'Actual duration (seconds)';

      case 'distanceMeters':
        return 'Actual distance (meters)';

      case 'calories':
        return 'Actual calories';
    }
  }

  protected getMetricPlaceholder(
    metric: RecordingMetric
  ): string {
    switch (metric) {
      case 'reps':
        return 'Enter repetitions';

      case 'seconds':
        return 'Enter seconds';

      case 'distanceMeters':
        return 'Enter meters';

      case 'calories':
        return 'Enter calories';
    }
  }

  protected getResultText(result: ExerciseResult): string {
    const values: string[] = [];

    if (result.reps !== undefined) {
      values.push(`${result.reps} reps`);
    }

    if (result.seconds !== undefined) {
      values.push(`${result.seconds} sec`);
    }

    if (result.distanceMeters !== undefined) {
      values.push(`${result.distanceMeters} m`);
    }

    if (result.calories !== undefined) {
      values.push(`${result.calories} cal`);
    }

    return values.join(' / ') || 'No performance recorded';
  }

  private getAmountMetric(
    amount: WorkAmount
  ): RecordingMetric {
    switch (amount.kind) {
      case 'reps':
        return 'reps';

      case 'time':
        return 'seconds';

      case 'distance':
        return 'distanceMeters';

      case 'calories':
        return 'calories';
    }
  }

  private getOutputMetric(
    metric: OutputMetric
  ): RecordingMetric {
    switch (metric) {
      case 'reps':
        return 'reps';

      case 'distance':
        return 'distanceMeters';

      case 'calories':
        return 'calories';
    }
  }

  private getAmountTarget(amount: WorkAmount): string {
    switch (amount.kind) {
      case 'reps':
        return `${amount.reps} reps`;

      case 'time':
        return `${amount.seconds} sec`;

      case 'distance':
        return `${amount.meters} m`;

      case 'calories':
        return `${amount.calories} cal`;
    }
  }

  private createRecordingStep(
    exercise: PlannedExercise,
    metric: RecordingMetric,
    target: string,
    position: string,
    options: RecordingOptions = {}
  ): RecordingStep {
    return {
      exerciseId: exercise.exerciseId,
      plannedExerciseId: exercise.id,
      metric,
      target,
      position,
      restSeconds: options.restSeconds ?? 0,
      completeOnRecord: options.completeOnRecord ?? false,
      ...(options.secondaryMetric !== undefined
        ? { secondaryMetric: options.secondaryMetric }
        : {}),
      ...(options.timeLimitSeconds !== undefined
        ? { timeLimitSeconds: options.timeLimitSeconds }
        : {}),
      ...(options.completedRounds !== undefined
        ? { completedRounds: options.completedRounds }
        : {})
    };
  }

  private createTaskRecording(
    task: ExerciseTask,
    position: string,
    options: RecordingOptions = {}
  ): RecordingStep {
    return this.createRecordingStep(
      task.exercise,
      this.getAmountMetric(task.amount),
      this.getAmountTarget(task.amount),
      position,
      options
    );
  }

  private buildRecordingStep(
    block: WorkoutBlock,
    index: number
  ): RecordingStep | null {
    switch (block.kind) {
      case 'reps':
        if (index >= block.sets) {
          return null;
        }

        return this.createRecordingStep(
          block.exercise,
          'reps',
          `${block.reps} reps`,
          `Set ${index + 1} of ${block.sets}`,
          {
            restSeconds: block.restSeconds ?? 0,
            completeOnRecord: index + 1 === block.sets
          }
        );

      case 'hold':
        if (index >= block.sets) {
          return null;
        }

        return this.createRecordingStep(
          block.exercise,
          'seconds',
          `${block.seconds} sec`,
          `Set ${index + 1} of ${block.sets}`,
          {
            restSeconds: block.restSeconds ?? 0,
            completeOnRecord: index + 1 === block.sets
          }
        );

      case 'emom':
        return this.buildEmomRecording(block, index);

      case 'amrap':
        return this.buildAmrapRecording(block, index);

      case 'interval':
        return this.buildIntervalRecording(block, index);

      case 'circuit':
        return this.buildCircuitRecording(block, index);

      case 'duration':
        return this.buildDurationRecording(block, index);
    }
  }

  private buildEmomRecording(
    block: Extract<WorkoutBlock, { kind: 'emom' }>,
    index: number
  ): RecordingStep | null {
    const pattern = block.minutePattern;

    if (
      pattern.length === 0 ||
      block.minutes <= 0 ||
      pattern.some(minute => minute.tasks.length === 0)
    ) {
      return null;
    }

    const tasksPerPattern = pattern.reduce(
      (total, minute) => total + minute.tasks.length,
      0
    );

    const cycle = Math.floor(index / tasksPerPattern);

    let offset = index % tasksPerPattern;

    for (
      let minuteIndex = 0;
      minuteIndex < pattern.length;
      minuteIndex++
    ) {
      const minute = pattern[minuteIndex];

      if (offset < minute.tasks.length) {
        const minuteNumber =
          cycle * pattern.length + minuteIndex + 1;

        if (minuteNumber > block.minutes) {
          return null;
        }

        const task = minute.tasks[offset];

        const lastTask =
          minuteNumber === block.minutes &&
          offset + 1 === minute.tasks.length;

        return this.createTaskRecording(
          task,
          `Minute ${minuteNumber} of ${block.minutes} · Exercise ${offset + 1} of ${minute.tasks.length}`,
          {
            timeLimitSeconds: 60,
            completeOnRecord: lastTask
          }
        );
      }

      offset -= minute.tasks.length;
    }

    return null;
  }

  private buildAmrapRecording(
    block: Extract<WorkoutBlock, { kind: 'amrap' }>,
    index: number
  ): RecordingStep | null {
    switch (block.mode) {
      case 'rounds': {
        if (block.tasks.length === 0) {
          return null;
        }

        const round =
          Math.floor(index / block.tasks.length) + 1;

        const exerciseIndex =
          index % block.tasks.length;

        const task = block.tasks[exerciseIndex];

        return this.createTaskRecording(
          task,
          `Round ${round} · Exercise ${exerciseIndex + 1} of ${block.tasks.length}`,
          {
            timeLimitSeconds: block.seconds
          }
        );
      }

      case 'max-output':
        if (index > 0) {
          return null;
        }

        return this.createRecordingStep(
          block.exercise,
          this.getOutputMetric(block.metric),
          'Maximum possible output',
          'Maximum output attempt',
          {
            timeLimitSeconds: block.seconds,
            completeOnRecord: true
          }
        );

      case 'max-reps-sets':
        if (index >= block.sets) {
          return null;
        }

        return this.createRecordingStep(
          block.exercise,
          'reps',
          'Maximum repetitions',
          `Set ${index + 1} of ${block.sets}`,
          {
            restSeconds: block.restSeconds ?? 0,
            completeOnRecord: index + 1 === block.sets
          }
        );
    }
  }

  private buildIntervalRecording(
    block: Extract<WorkoutBlock, { kind: 'interval' }>,
    index: number
  ): RecordingStep | null {
    if (
      block.stations.length === 0 ||
      block.rounds <= 0
    ) {
      return null;
    }

    const steps: IntervalRecordingStep[] = [];

    block.stations.forEach((station, stationIndex) => {
      steps.push({
        task: station.work,
        station: stationIndex + 1,
        recovery: false,
        restSeconds:
          station.recovery.kind === 'rest'
            ? station.recovery.seconds
            : 0,
        ...(station.scoreMetric !== undefined
          ? { scoreMetric: station.scoreMetric }
          : {})
      });

      if (station.recovery.kind === 'active') {
        steps.push({
          task: station.recovery.task,
          station: stationIndex + 1,
          recovery: true,
          restSeconds: 0
        });
      }
    });

    if (steps.length === 0) {
      return null;
    }

    const round = Math.floor(index / steps.length) + 1;

    if (round > block.rounds) {
      return null;
    }

    const stepIndex = index % steps.length;

    const step = steps[stepIndex];

    const primaryMetric =
      this.getAmountMetric(step.task.amount);

    const secondaryMetric =
      step.scoreMetric !== undefined
        ? this.getOutputMetric(step.scoreMetric)
        : undefined;

    const lastStep =
      round === block.rounds &&
      stepIndex + 1 === steps.length;

    return this.createTaskRecording(
      step.task,
      `Round ${round} of ${block.rounds} · Station ${step.station} of ${block.stations.length} · ${step.recovery ? 'Active Recovery' : 'Work'}`,
      {
        restSeconds: step.restSeconds,
        completeOnRecord: lastStep,
        completedRounds: Math.floor(
          (index + 1) / steps.length
        ),
        ...(secondaryMetric !== undefined &&
        secondaryMetric !== primaryMetric
          ? { secondaryMetric }
          : {})
      }
    );
  }

  private buildCircuitRecording(
    block: Extract<WorkoutBlock, { kind: 'circuit' }>,
    index: number
  ): RecordingStep | null {
    if (
      block.tasks.length === 0 ||
      block.rounds <= 0
    ) {
      return null;
    }

    const round =
      Math.floor(index / block.tasks.length) + 1;

    if (round > block.rounds) {
      return null;
    }

    const exerciseIndex =
      index % block.tasks.length;

    const task = block.tasks[exerciseIndex];

    const lastExercise =
      exerciseIndex + 1 === block.tasks.length;

    const lastStep =
      round === block.rounds && lastExercise;

    let restSeconds = 0;

    if (!lastStep) {
      restSeconds = lastExercise
        ? block.restBetweenRoundsSeconds ?? 0
        : block.restBetweenExercisesSeconds ?? 0;
    }

    return this.createTaskRecording(
      task,
      `Round ${round} of ${block.rounds} · Exercise ${exerciseIndex + 1} of ${block.tasks.length}`,
      {
        restSeconds,
        completeOnRecord: lastStep,
        completedRounds: Math.floor(
          (index + 1) / block.tasks.length
        )
      }
    );
  }

  private buildDurationRecording(
    block: Extract<WorkoutBlock, { kind: 'duration' }>,
    index: number
  ): RecordingStep | null {
    if (index > 0) {
      return null;
    }

    const continuousRepetitions =
      'execution' in block &&
      block.execution === 'reps' &&
      block.target.kind === 'time';

    return this.createRecordingStep(
      block.exercise,
      this.getAmountMetric(block.target),
      this.getAmountTarget(block.target),
      'Duration exercise',
      {
        completeOnRecord: true,
        ...(continuousRepetitions
          ? { secondaryMetric: 'reps' as const }
          : {})
      }
    );
  }

  private isValidPerformance(
    input: HTMLInputElement
  ): boolean {
    return (
      input.value.trim() !== '' &&
      Number.isSafeInteger(input.valueAsNumber) &&
      input.valueAsNumber >= 0
    );
  }

  protected recordCurrentSet(
    input: HTMLInputElement
  ): void {
    this.recordCurrentPerformance(input);
  }

  protected recordCurrentPerformance(
    input: HTMLInputElement,
    secondaryInput?: HTMLInputElement
  ): void {
    this.sessionErrorMessage.set('');

    const block = this.currentBlock();
    const recording = this.currentRecording();

    if (!block || !recording) {
      this.sessionErrorMessage.set(
        'No exercise is available for recording.'
      );

      return;
    }

    if (!this.isValidPerformance(input)) {
      this.sessionErrorMessage.set(
        'Please enter a valid non-negative whole number.'
      );

      return;
    }

    const hasSecondaryValue =
      secondaryInput !== undefined &&
      secondaryInput.value.trim() !== '';

    if (
      hasSecondaryValue &&
      secondaryInput &&
      !this.isValidPerformance(secondaryInput)
    ) {
      this.sessionErrorMessage.set(
        'Please enter a valid additional performance value.'
      );

      return;
    }

    const result: ExerciseResult = {
      plannedExerciseId: recording.plannedExerciseId,
      attempt: this.currentBlockResults().length + 1,
      [recording.metric]: input.valueAsNumber,
      ...(recording.secondaryMetric &&
      hasSecondaryValue &&
      secondaryInput
        ? {
            [recording.secondaryMetric]:
              secondaryInput.valueAsNumber
          }
        : {})
    };

    const exercises = [
      ...this.currentBlockResults(),
      result
    ];

    const roundProgress = block.kind === 'amrap' && block.mode === 'rounds'
      ? getAmrapRoundProgress(block, exercises) : undefined;
    if (roundProgress?.issue) {
      this.sessionErrorMessage.set(roundProgress.issue.message + ' Finish the AMRAP block after recording its final partial task.');
      return;
    }

    const recorded =
      this.sessionService.recordBlockResult(
        {
          blockId: block.id,
          exercises,
          ...(roundProgress?.progress ? { completedRounds: roundProgress.progress.fullRounds } : {}),
          ...(recording.completedRounds !== undefined
            ? {
                completedRounds:
                  recording.completedRounds
              }
            : {})
        },
        recording.completeOnRecord
      );

    if (!recorded) {
      this.sessionErrorMessage.set(
        'The exercise result could not be recorded.'
      );

      return;
    }

    input.value = '';
    this.setTimingDraft(block.id, undefined);

    if (secondaryInput) {
      secondaryInput.value = '';
    }

    this.focusSessionControl(this.currentRecording() ? '#actual-performance' : '.finish-session-button');
  }

  protected finishAmrapRounds(): void {
    this.sessionErrorMessage.set('');

    const block = this.currentBlock();

    if (
      !block ||
      block.kind !== 'amrap' ||
      block.mode !== 'rounds' ||
      block.tasks.length === 0
    ) {
      return;
    }

    const confirmed = window.confirm(
      'Has the AMRAP time limit finished? Confirm to record your completed rounds and exercises.'
    );

    if (!confirmed) {
      return;
    }

    const progress = getAmrapRoundProgress(block, this.currentBlockResults());
    if (progress.issue) {
      this.sessionErrorMessage.set(progress.issue.message);
      return;
    }

    const recorded =
      this.sessionService.recordBlockResult(
        {
          blockId: block.id,
          completedRounds: progress.progress.fullRounds,
          exercises: this.currentBlockResults()
        },
        true
      );

    if (!recorded) {
      this.sessionErrorMessage.set(
        'The AMRAP results could not be saved.'
      );
    } else {
      this.focusSessionControl(this.currentRecording() ? '#actual-performance' : '.finish-session-button');
    }
  }

  protected startWorkout(
    workout: Workout,
    sessionSection: HTMLElement
  ): void {
    this.sessionErrorMessage.set('');
    this.sessionSuccessMessage.set('');

    const started =
      this.sessionService.startSession(workout);

    if (!started) {
      this.sessionErrorMessage.set(
        this.sessionService.storageError() ??
        'Unable to start this workout. Finish or cancel any active workout first.'
      );
    } else {
      this.resetFeedback();
      this.selectedWorkoutId.set(null);
      this.focusSessionControl('#actual-performance');
    }

    sessionSection.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  protected finishActiveWorkout(): void {
    this.sessionErrorMessage.set('');
    this.sessionSuccessMessage.set('');

    const session = this.sessionService.activeSession();

    if (!session) {
      return;
    }

    if (session.results.length === 0) {
      this.sessionErrorMessage.set(
        'Record at least one exercise result before finishing.'
      );

      return;
    }

    const allBlocksCompleted =
      session.plannedWorkout.blocks.every(
        block =>
          session.completedBlockIds.includes(block.id)
      );

    if (!allBlocksCompleted) {
      const confirmed = window.confirm(
        'This workout is not fully completed. Save your current progress as a partial workout?'
      );

      if (!confirmed) {
        return;
      }
    }

    this.reviewingFeedback.set(true);
    this.focusSessionControl('#feedback-heading');
  }

  protected saveWorkoutFeedback(): void {
    this.sessionErrorMessage.set('');
    const blockTiming: BlockTimingFeedback[] = [];
    for (const { block, result } of this.workoutSummary()) {
      if (!result || !(block.kind === 'emom' || (block.kind === 'amrap' && block.mode !== 'max-reps-sets'))) { continue; }
      const draft = this.timingDraft(block.id);
      const error = timingDraftError(draft);
      if (error) { this.sessionErrorMessage.set(error); return; }
      blockTiming.push({ blockId: block.id, timing: timingFromDraft(draft) });
    }
    const finishedSession = this.sessionService.finishSession({
      exercises: this.exerciseFeedback(),
      blockTiming,
      difficultyRating: this.overallDifficulty(),
      notes: this.feedbackNotes()
    });

    if (!finishedSession) {
      this.sessionErrorMessage.set(
        this.sessionService.storageError() ??
        'The workout could not be saved.'
      );

      return;
    }

    this.sessionMessageType.set(finishedSession.status);
    this.resetFeedback();

this.sessionSuccessMessage.set(
  finishedSession.status === 'completed'
    ? 'Workout completed and saved successfully!'
    : 'Partial workout saved successfully!'
);
    this.focusSessionControl('.session-success-message');
  }

  protected cancelActiveWorkout(): void {
  const confirmed = window.confirm(
    'Cancel this workout? Unsaved progress will be lost.'
  );

  if (!confirmed) {
    return;
  }

  this.sessionService.cancelSession();
  this.resetFeedback();
  this.sessionErrorMessage.set('');

  this.sessionMessageType.set('cancelled');

  this.sessionSuccessMessage.set(
    'Workout cancelled successfully. No progress was saved.'
  );
  this.focusSessionControl('.session-success-message');
}

  protected toggleWorkout(workoutId: string): void {
    this.selectedWorkoutId.update(current =>
      current === workoutId ? null : workoutId
    );

    this.deleteErrorMessage.set('');
  }

  protected editWorkout(
    workout: Workout,
    builder: WorkoutBuilder,
    builderSection: HTMLElement
  ): void {
    const started = builder.startEditing(workout);

    if (!started) {
      return;
    }

    this.selectedWorkoutId.set(null);

    builderSection.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });

    requestAnimationFrame(() => {
      builderSection.querySelector<HTMLInputElement>('#workout-name')?.focus();
    });
  }

  protected deleteWorkout(workout: Workout): void {
    this.deleteErrorMessage.set('');

    const confirmed = window.confirm(
      `Are you sure you want to delete "${workout.name}"?`
    );

    if (!confirmed) {
      return;
    }

    const deleted = this.customWorkoutService
      .deleteWorkout(workout.id);

    if (!deleted) {
      this.deleteErrorMessage.set(
        this.customWorkoutService.storageError() ??
        'The workout could not be deleted.'
      );

      return;
    }

    this.selectedWorkoutId.set(null);
  }
}
