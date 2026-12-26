import type { BlockTimingEvidence, ExerciseResult } from '../models/session';
import type { WorkAmount, WorkoutBlock } from '../models/workout';

type RoundsBlock = Extract<WorkoutBlock, { mode: 'rounds' }>;

export interface AmrapRoundProgress {
  readonly fullRounds: number;
  readonly completedTasks: number;
  readonly partialTask?: {
    readonly plannedExerciseId: string;
    readonly amount: WorkAmount;
  };
}

export interface TimedEvidenceIssue {
  readonly code: 'unverified-timing' | 'invalid-timing' | 'schedule-not-followed' |
    'time-box-mismatch' | 'incomplete-output' | 'ambiguous-association' |
    'missing-measurement' | 'invalid-measurement';
  readonly message: string;
}

export function isBlockTimingEvidence(value: unknown, block: WorkoutBlock): value is BlockTimingEvidence {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) { return false; }
  const report = value as Record<string, unknown>;
  if (report['source'] !== 'user-reported') { return false; }
  if (block.kind === 'emom') {
    return report['kind'] === 'emom' && typeof report['allScheduledMinutesFollowed'] === 'boolean';
  }
  return block.kind === 'amrap' && block.mode !== 'max-reps-sets' && report['kind'] === 'amrap' &&
    typeof report['elapsedSeconds'] === 'number' && Number.isSafeInteger(report['elapsedSeconds']) &&
    report['elapsedSeconds'] >= 0 && typeof report['outputComplete'] === 'boolean';
}

export function timingIssues(block: WorkoutBlock, timing: unknown): readonly TimedEvidenceIssue[] {
  if (block.kind !== 'emom' && !(block.kind === 'amrap' && block.mode !== 'max-reps-sets')) { return []; }
  if (timing === undefined) {
    return [{ code: 'unverified-timing', message: 'User-reported timing is missing. Planned durations, session timestamps and legacy block duration cannot replace it.' +
      (block.kind === 'amrap' ? ' Recorded rounds and incomplete task attempts alone cannot establish timed output.' : '') }];
  }
  if (!isBlockTimingEvidence(timing, block)) {
    return [{ code: 'invalid-timing', message: 'The timing report is invalid or incompatible with this training method; only user-reported timing is supported.' }];
  }
  if (timing.kind === 'emom') {
    return timing.allScheduledMinutesFollowed ? [] : [{ code: 'schedule-not-followed',
      message: 'The user reported that the scheduled minutes were not all followed. Minute adherence cannot be established for this group.' }];
  }
  const issues: TimedEvidenceIssue[] = [];
  if (block.kind === 'amrap' && timing.elapsedSeconds !== block.seconds) {
    issues.push({ code: 'time-box-mismatch', message: `User-reported elapsed time (${timing.elapsedSeconds} seconds) differs from the planned ${block.seconds}-second time limit; output is not comparable.` });
  }
  if (!timing.outputComplete) {
    issues.push({ code: 'incomplete-output', message: 'The user has not confirmed that all output before the cutoff, including any partial final task, was recorded.' });
  }
  return issues;
}

export function primaryAmount(result: ExerciseResult, kind: WorkAmount['kind']): number | undefined {
  switch (kind) {
    case 'reps': return result.reps;
    case 'time': return result.seconds;
    case 'distance': return result.distanceMeters;
    case 'calories': return result.calories;
  }
}

export function workAmountValue(amount: WorkAmount): number {
  switch (amount.kind) {
    case 'reps': return amount.reps;
    case 'time': return amount.seconds;
    case 'distance': return amount.meters;
    case 'calories': return amount.calories;
  }
}

function withValue(amount: WorkAmount, value: number): WorkAmount {
  switch (amount.kind) {
    case 'reps': return { kind: 'reps', reps: value };
    case 'time': return { kind: 'time', seconds: value };
    case 'distance': return { kind: 'distance', meters: value };
    case 'calories': return { kind: 'calories', calories: value };
  }
}

export type AmrapProgressAnalysis =
  | { readonly progress: AmrapRoundProgress; readonly issue?: never }
  | { readonly progress?: never; readonly issue: TimedEvidenceIssue };

/** Scan supplied output only. A round count never controls allocation or iteration. */
export function getAmrapRoundProgress(
  block: RoundsBlock, results: readonly ExerciseResult[], completedRounds?: number
): AmrapProgressAnalysis {
  const fail = (code: TimedEvidenceIssue['code'], message: string): AmrapProgressAnalysis => ({ issue: { code, message } });
  if (block.tasks.length === 0 || new Set(block.tasks.map(task => task.exercise.id)).size !== block.tasks.length) {
    return fail('ambiguous-association', 'Round tasks must have unique identities in a non-empty ordered pattern.');
  }
  const ordered = [...results].sort((a, b) => a.attempt - b.attempt);
  let completed = 0;
  let partialTask: AmrapRoundProgress['partialTask'];
  for (let index = 0; index < ordered.length; index++) {
    const result = ordered[index];
    const task = block.tasks[index % block.tasks.length];
    if (result.attempt !== index + 1 || result.plannedExerciseId !== task.exercise.id) {
      return fail('ambiguous-association', 'Round output must have contiguous, unique attempt numbers matching the cyclic task order.');
    }
    const value = primaryAmount(result, task.amount.kind);
    if (value === undefined) { return fail('missing-measurement', 'A primary round-task measurement is missing; missing is not zero.'); }
    if (!Number.isFinite(value) || value < 0 || (task.amount.kind === 'reps' && !Number.isSafeInteger(value))) {
      return fail('invalid-measurement', 'Round-task output must be finite and non-negative, with safe whole-number repetitions.');
    }
    if (value < workAmountValue(task.amount)) {
      if (index !== ordered.length - 1) {
        return fail('ambiguous-association', 'An under-target round task is followed by later output; a completed ordered prefix cannot be established.');
      }
      partialTask = { plannedExerciseId: task.exercise.id, amount: withValue(task.amount, value) };
    } else { completed++; }
  }
  const fullRounds = Math.floor(completed / block.tasks.length);
  if (completedRounds !== undefined && (!Number.isSafeInteger(completedRounds) || completedRounds !== fullRounds)) {
    return fail('ambiguous-association', 'Recorded completed rounds disagree with the full rounds justified by the ordered task output.');
  }
  return { progress: { fullRounds, completedTasks: completed % block.tasks.length, ...(partialTask ? { partialTask } : {}) } };
}

/** Compare like positions/units only; absence means no further output after completeness is confirmed. */
export function compareAmrapRoundProgress(previous: AmrapRoundProgress, latest: AmrapRoundProgress): number | undefined {
  if (latest.fullRounds !== previous.fullRounds) { return Math.sign(latest.fullRounds - previous.fullRounds); }
  if (latest.completedTasks !== previous.completedTasks) { return Math.sign(latest.completedTasks - previous.completedTasks); }
  const before = previous.partialTask;
  const after = latest.partialTask;
  if (before && after && (before.plannedExerciseId !== after.plannedExerciseId || before.amount.kind !== after.amount.kind)) { return undefined; }
  return Math.sign((after ? workAmountValue(after.amount) : 0) - (before ? workAmountValue(before.amount) : 0));
}

export function hasValidEmomStructure(block: Extract<WorkoutBlock, { kind: 'emom' }>): boolean {
  return block.minutePattern.length > 0 && block.minutePattern.length <= block.minutes &&
    block.minutePattern.every(minute => minute.tasks.length > 0 &&
      minute.tasks.reduce((seconds, task) => seconds + (task.amount.kind === 'time' ? task.amount.seconds : 0), 0) <= 60);
}

export function timingEvidenceText(timing: BlockTimingEvidence): string {
  return timing.kind === 'emom'
    ? `User-reported timing: all scheduled minutes followed — ${timing.allScheduledMinutesFollowed ? 'Yes' : 'No'}.`
    : `User-reported timing: ${timing.elapsedSeconds} seconds; all output before the cutoff recorded — ${timing.outputComplete ? 'Yes' : 'No'}.`;
}

export function roundProgressText(progress: AmrapRoundProgress): string {
  const partial = progress.partialTask;
  const units = { reps: 'reps', time: 'sec', distance: 'm', calories: 'cal' } as const;
  return `Full rounds: ${progress.fullRounds}; completed tasks in next round: ${progress.completedTasks}` +
    (partial ? `; partial final task ${progress.completedTasks + 1}: ${workAmountValue(partial.amount)} ${units[partial.amount.kind]}` : '');
}

export function recordedRoundProgressText(block: WorkoutBlock, result: { readonly exercises: readonly ExerciseResult[]; readonly completedRounds?: number }): string | undefined {
  if (block.kind !== 'amrap' || block.mode !== 'rounds') { return undefined; }
  const analysis = getAmrapRoundProgress(block, result.exercises, result.completedRounds);
  return analysis.progress ? roundProgressText(analysis.progress) : `Ordered round progress unavailable: ${analysis.issue.message}`;
}
