import type { RecommendationEvidence, RecommendationReason } from '../models/recommendation';
import type { ExerciseResult, WorkoutSession } from '../models/session';
import type { ExerciseTask, PlannedExercise, WorkAmount, Workout, WorkoutBlock } from '../models/workout';
import { isStoredWorkout } from './backup-validator';
import { isDifficultyRating, summarizeBlock, type ExerciseSummary } from './workout-summary';
import { getAmrapRoundProgress, hasValidEmomStructure, isBlockTimingEvidence, timingIssues, workAmountValue } from './timed-workout-evidence';

function exerciseConfiguration(exercise: PlannedExercise): unknown {
  return [exercise.id, exercise.exerciseId, [...(exercise.additionalEquipment ?? [])].sort(),
    exercise.intensity ?? null, exercise.tempo ?? null];
}

function taskConfiguration(task: ExerciseTask): unknown {
  return [exerciseConfiguration(task.exercise), amountConfiguration(task.amount)];
}

function amountConfiguration(amount: WorkAmount): unknown {
  switch (amount.kind) {
    case 'reps': return ['reps', amount.reps];
    case 'time': return ['time', amount.seconds];
    case 'distance': return ['distance', amount.meters];
    case 'calories': return ['calories', amount.calories];
  }
}

function blockConfiguration(block: WorkoutBlock): unknown {
  const identity = [block.id, block.kind];
  switch (block.kind) {
    case 'reps': return [...identity, exerciseConfiguration(block.exercise), block.sets, block.reps, block.restSeconds ?? 0];
    case 'hold': return [...identity, exerciseConfiguration(block.exercise), block.sets, block.seconds, block.restSeconds ?? 0];
    case 'duration': return [...identity, exerciseConfiguration(block.exercise), amountConfiguration(block.target), block.execution ?? null];
    case 'emom': return [...identity, block.minutes, block.minutePattern.map(minute => minute.tasks.map(taskConfiguration))];
    case 'amrap':
      switch (block.mode) {
        case 'rounds': return [...identity, block.mode, block.seconds, block.tasks.map(taskConfiguration)];
        case 'max-output': return [...identity, block.mode, block.seconds, exerciseConfiguration(block.exercise), block.metric];
        case 'max-reps-sets': return [...identity, block.mode, exerciseConfiguration(block.exercise), block.sets, block.restSeconds ?? 0];
      }
    case 'circuit': return [...identity, block.rounds, block.tasks.map(taskConfiguration),
      block.restBetweenExercisesSeconds ?? 0, block.restBetweenRoundsSeconds ?? 0];
    case 'interval': return [...identity, block.rounds, block.stations.map(station => [
      taskConfiguration(station.work), station.scoreMetric ?? null,
      station.recovery.kind === 'rest' ? ['rest', station.recovery.seconds]
        : ['active', taskConfiguration(station.recovery.task)]
    ])];
  }
}

// Compare the whole ordered workout conservatively: other blocks can change fatigue.
// Names/descriptions/notes are display text; object property insertion order is irrelevant.
export function workoutConfiguration(workout: Workout): string {
  return JSON.stringify([workout.id, workout.blocks.map(blockConfiguration)]);
}

interface AttemptPattern {
  readonly ids: readonly string[];
  readonly repeats: number;
  readonly tail: readonly string[];
}

// Store only the authored pattern, never one entry per planned set/round/minute.
function attemptPattern(block: WorkoutBlock): AttemptPattern {
  const repeated = (ids: readonly string[], repeats: number): AttemptPattern => ({ ids, repeats, tail: [] });
  switch (block.kind) {
    case 'reps': case 'hold': return repeated([block.exercise.id], block.sets);
    case 'duration': return repeated([block.exercise.id], 1);
    case 'circuit': return repeated(block.tasks.map(task => task.exercise.id), block.rounds);
    case 'interval': return repeated(block.stations.flatMap(station => station.recovery.kind === 'active'
      ? [station.work.exercise.id, station.recovery.task.exercise.id] : [station.work.exercise.id]), block.rounds);
    case 'emom': return {
      ids: block.minutePattern.flatMap(minute => minute.tasks.map(task => task.exercise.id)),
      repeats: Math.floor(block.minutes / block.minutePattern.length),
      tail: block.minutePattern.slice(0, block.minutes % block.minutePattern.length)
        .flatMap(minute => minute.tasks.map(task => task.exercise.id))
    };
    case 'amrap': return block.mode === 'max-reps-sets'
      ? repeated([block.exercise.id], block.sets)
      : block.mode === 'max-output' ? repeated([block.exercise.id], 1) : repeated([], 0);
  }
}

// Bound evidence allocation per group without changing stored workout definitions.
const MAX_EXPECTED_ATTEMPTS = 10_000;

interface ExpectedAttempts {
  readonly count?: number;
  readonly numbers: readonly number[];
  readonly error?: string;
}

function expectedAttempts(block: WorkoutBlock, exerciseId: string): ExpectedAttempts {
  const pattern = attemptPattern(block);
  const positions = pattern.ids.flatMap((id, index) => id === exerciseId ? [index + 1] : []);
  const tailPositions = pattern.tail.flatMap((id, index) => id === exerciseId ? [index + 1] : []);
  const blockCount = pattern.ids.length * pattern.repeats + pattern.tail.length;
  const count = positions.length * pattern.repeats + tailPositions.length;
  if (!Number.isSafeInteger(blockCount) || !Number.isSafeInteger(count) || blockCount < 0 || count < 0) {
    return { numbers: [], error: 'The planned attempt count exceeds safe integer arithmetic; block-wide associations cannot be verified.' };
  }
  if (count > MAX_EXPECTED_ATTEMPTS) {
    return { count, numbers: [], error: `The exercise requires ${count} attempts, exceeding the analysis limit of ${MAX_EXPECTED_ATTEMPTS}; expected attempt evidence was not expanded.` };
  }
  const numbers: number[] = [];
  // At most MAX_EXPECTED_ATTEMPTS entries, even for a huge pattern with no matches.
  for (let cycle = 0; positions.length > 0 && cycle < pattern.repeats; cycle++) {
    for (const position of positions) { numbers.push(cycle * pattern.ids.length + position); }
  }
  for (const position of tailPositions) { numbers.push(pattern.repeats * pattern.ids.length + position); }
  return { count, numbers };
}

export function measuredAmount(result: ExerciseResult, kind: WorkAmount['kind']): number | undefined {
  switch (kind) {
    case 'reps': return result.reps;
    case 'time': return result.seconds;
    case 'distance': return result.distanceMeters;
    case 'calories': return result.calories;
  }
}

export interface GroupAnalysis {
  readonly evidence: RecommendationEvidence;
  readonly reasons: readonly RecommendationReason[];
}

export function analyzeGroup(session: WorkoutSession, blockId: string, target: ExerciseSummary): GroupAnalysis {
  const reasons: RecommendationReason[] = [];
  const reason = (code: RecommendationReason['code'], message: string): void => {
    reasons.push({ code, message: `Session ${session.id} (${session.finishedAt}): ${message}`, sessionId: session.id });
  };
  const blocks = session.plannedWorkout.blocks.filter(block => block.id === blockId);
  const block = blocks[0];
  const blockResults = session.results.filter(result => result.blockId === blockId);
  const result = blockResults[0];
  const validConfiguration = isStoredWorkout(session.plannedWorkout);
  const summaries = block && validConfiguration ? summarizeBlock(block, result) : [];
  const matches = summaries.filter(item => item.exercise.id === target.exercise.id);
  const summary = matches[0];
  const results = summary?.results ?? [];
  const expected: ExpectedAttempts = block?.kind === 'amrap' && block.mode === 'rounds'
    ? { numbers: [] } : block && validConfiguration ? expectedAttempts(block, target.exercise.id) : { count: 0, numbers: [] };
  const expectedAttemptNumbers = expected.numbers;

  if (expected.error) { reason('unsupported-attempt-count', expected.error); }
  if (block) {
    for (const issue of timingIssues(block, result?.timing)) { reason(issue.code, issue.message); }
  }
  if (block?.kind === 'emom' && validConfiguration) {
    if (!hasValidEmomStructure(block)) {
      reason('invalid-configuration', 'The EMOM pattern exceeds its scheduled minutes or its known timed work exceeds the 60-second minute limit.');
    }
    const pattern = attemptPattern(block);
    const total = pattern.ids.length * pattern.repeats + pattern.tail.length;
    if (!Number.isSafeInteger(total)) {
      reason('unsupported-attempt-count', 'The EMOM block-wide attempt count exceeds safe integer arithmetic.');
    } else if (result?.exercises.some(entry => entry.attempt > total ||
      entry.plannedExerciseId !== (entry.attempt <= pattern.ids.length * pattern.repeats
        ? pattern.ids[(entry.attempt - 1) % pattern.ids.length]
        : pattern.tail[entry.attempt - pattern.ids.length * pattern.repeats - 1]))) {
      reason('ambiguous-association', 'EMOM output does not match the scheduled minute pattern.');
    }
  }

  if (session.status !== 'completed') {
    reason('partial-session', 'the recent workout is partial; it cannot be skipped for older completed sessions.');
  }
  if (blocks.length !== 1 || matches.length !== 1 || summary?.role !== target.role || blockResults.length > 1) {
    reason('ambiguous-association', 'the workout block, planned exercise or work/recovery role cannot be associated uniquely.');
  }
  const allAttempts = result?.exercises.map(entry => entry.attempt) ?? [];
  if (new Set(allAttempts).size !== allAttempts.length || allAttempts.some(attempt => !Number.isSafeInteger(attempt) || attempt < 1)) {
    reason('ambiguous-association', 'duplicate or invalid block attempt numbers prevent reliable association.');
  }

  const recordedRatings = [...new Set(results.flatMap(entry => entry.difficultyRating === undefined ? [] : [entry.difficultyRating]))];
  if (recordedRatings.length === 0) {
    reason('missing-rating', 'numerical exercise difficulty is missing; overall and legacy difficulty cannot replace it.');
  } else if (recordedRatings.some(value => !isDifficultyRating(value))) {
    reason('invalid-rating', 'exercise difficulty must be a whole number from 1 to 10.');
  }
  if (recordedRatings.length > 1) {
    reason('conflicting-ratings', `conflicting exercise group ratings (${recordedRatings.join(', ')}) must be resolved.`);
  }
  const difficultyRating = recordedRatings.length === 1 && isDifficultyRating(recordedRatings[0]) ? recordedRatings[0] : undefined;

  if (results.some(entry => entry.reps !== undefined && (!Number.isSafeInteger(entry.reps) || entry.reps < 0))) {
    reason('invalid-measurement', 'recorded repetitions must be finite, non-negative safe integers; zero is valid measured performance.');
  }

  const isUntimedOpenOutput = block?.kind === 'amrap' && block.mode === 'max-reps-sets';
  const isTimedOutput = block?.kind === 'amrap' && block.mode === 'max-output';
  const metric = summary?.amount?.kind ?? (isUntimedOpenOutput ? 'reps' : isTimedOutput ? block.metric : undefined);
  if (isTimedOutput && result && (result.exercises.length !== 1 || result.exercises[0]?.plannedExerciseId !== block.exercise.id)) {
    reason('ambiguous-association', 'Timed maximum output requires exactly one correctly associated output attempt.');
  }
  if (metric !== undefined) {
    if (expected.count !== undefined && (results.length < expected.count || results.length === 0)) {
      reason('missing-measurement', `required attempts are missing (${results.length} recorded, ${expected.count} required); missing is not zero.`);
    }
    const expectedNumbers = new Set(expectedAttemptNumbers);
    if (!expected.error && (results.length > expectedAttemptNumbers.length || results.some(entry => !expectedNumbers.has(entry.attempt)))) {
      reason('ambiguous-association', 'recorded attempts do not match the scheduled exercise appearances.');
    }
    const amounts = results.map(entry => measuredAmount(entry, metric));
    if (amounts.some(value => value === undefined)) {
      reason('missing-measurement', `a required ${metric} measurement is missing; another output metric cannot replace it.`);
    }
    if (metric !== 'reps' && amounts.some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) {
      reason('invalid-measurement', 'required performance must be finite and non-negative.');
    }
  }

  const roundAnalysis = block?.kind === 'amrap' && block.mode === 'rounds' && validConfiguration
    ? getAmrapRoundProgress(block, result?.exercises ?? [], result?.completedRounds) : undefined;
  if (roundAnalysis?.issue) { reason(roundAnalysis.issue.code, roundAnalysis.issue.message); }
  const roundTask = block?.kind === 'amrap' && block.mode === 'rounds'
    ? block.tasks.find(task => task.exercise.id === target.exercise.id) : undefined;
  const outputValue = isTimedOutput && results[0] ? measuredAmount(results[0], block.metric) : undefined;

  return {
    evidence: {
      sessionId: session.id, blockId, plannedExerciseId: target.exercise.id,
      finishedAt: session.finishedAt, status: session.status, results,
      expectedAttemptNumbers, recordedRatings, difficultyRating,
      allTargetsAchieved: metric !== undefined && !isUntimedOpenOutput &&
        !reasons.some(item => item.code === 'ambiguous-association' || item.code === 'missing-measurement' || item.code === 'invalid-measurement' || item.code === 'unsupported-attempt-count')
        ? summary?.achievement === 'Target achieved' : undefined,
      completedRounds: result?.completedRounds, recordedDurationSeconds: result?.durationSeconds,
      timing: block && isBlockTimingEvidence(result?.timing, block) ? result?.timing : undefined,
      roundProgress: roundAnalysis?.progress,
      taskTargetAchieved: roundTask ? results.some(entry => {
        const value = measuredAmount(entry, roundTask.amount.kind);
        return value !== undefined && value >= workAmountValue(roundTask.amount);
      }) : undefined,
      output: isTimedOutput && outputValue !== undefined ? { metric: block.metric, value: outputValue } : undefined
    },
    reasons
  };
}
