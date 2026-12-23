import type {
  ExerciseRecommendation, RecommendationEvidence, RecommendationReason, RecommendationTarget, SuggestedTarget
} from '../models/recommendation';
import type { WorkoutSession } from '../models/session';
import type { WorkAmount, Workout, WorkoutBlock } from '../models/workout';
import { isStoredWorkout } from './backup-validator';
import { analyzeGroup, measuredAmount, workoutConfiguration } from './recommendation-comparison';
import { amountText, summarizeBlock, type ExerciseSummary } from './workout-summary';

// Transparent application conventions, not validated training prescriptions.
export const RECOMMENDATION_RULES = {
  requiredSessions: 2,
  easyMaximum: 4,
  hardMinimum: 9,
  outputDeclineNumerator: 1n,
  outputDeclineDenominator: 10n,
  repsStep: 1,
  secondsStep: 5,
  metersStep: 10,
  caloriesStep: 1,
  setsStep: 1,
  minimumTarget: 1
} as const;

function currentTarget(block: WorkoutBlock, summary: ExerciseSummary): RecommendationTarget {
  return {
    description: summary.target, amount: summary.amount, requiredAttempts: summary.attempts,
    sets: 'sets' in block ? block.sets : undefined,
    timeBoxSeconds: block.kind === 'amrap' && block.mode !== 'max-reps-sets' ? block.seconds : undefined,
    outputMetric: block.kind === 'amrap' && block.mode === 'max-output' ? block.metric : undefined
  };
}

function adjustAmount(amount: WorkAmount, direction: 1 | -1): WorkAmount {
  const adjust = (value: number, step: number): number => Math.max(RECOMMENDATION_RULES.minimumTarget, value + direction * step);
  switch (amount.kind) {
    case 'reps': return { kind: 'reps', reps: adjust(amount.reps, RECOMMENDATION_RULES.repsStep) };
    case 'time': return { kind: 'time', seconds: adjust(amount.seconds, RECOMMENDATION_RULES.secondsStep) };
    case 'distance': return { kind: 'distance', meters: adjust(amount.meters, RECOMMENDATION_RULES.metersStep) };
    case 'calories': return { kind: 'calories', calories: adjust(amount.calories, RECOMMENDATION_RULES.caloriesStep) };
  }
}

function amountValue(amount: WorkAmount): number {
  switch (amount.kind) {
    case 'reps': return amount.reps;
    case 'time': return amount.seconds;
    case 'distance': return amount.meters;
    case 'calories': return amount.calories;
  }
}

function evidenceText(evidence: RecommendationEvidence, amount?: WorkAmount): string {
  const actual = [...evidence.results].sort((a, b) => a.attempt - b.attempt).map(entry => {
    const value = amount ? measuredAmount(entry, amount.kind) : entry.reps;
    return `attempt ${entry.attempt}: ${value === undefined ? 'unmeasured' : value}`;
  }).join(', ');
  return `${evidence.sessionId} (${evidence.finishedAt}): ${actual || 'no recorded attempts'}; exercise difficulty ${evidence.difficultyRating ?? 'unrated'}/10`;
}

interface Decision {
  readonly outcome: 'increase' | 'maintain' | 'reduce';
  readonly explanation: string;
  readonly suggestedTarget?: SuggestedTarget;
}

function propose(block: WorkoutBlock, amount: WorkAmount | undefined, direction: 1 | -1, explanation: string): Decision {
  const outcome = direction === 1 ? 'increase' : 'reduce';
  if (amount) {
    const next = adjustAmount(amount, direction);
    const valid = Number.isFinite(amountValue(next)) &&
      ((next.kind !== 'reps' && next.kind !== 'time') || Number.isSafeInteger(amountValue(next)));
    if ((amountValue(next) - amountValue(amount)) * direction <= 0 || !valid) {
      return { outcome: 'maintain', explanation: `${explanation} Maintain: the target cannot validly ${direction === 1 ? 'increase' : 'decrease'} further within the positive target bounds.` };
    }
    return { outcome, suggestedTarget: { kind: 'amount', amount: next },
      explanation: `${explanation} Suggested next target: ${amountText(next)} per required attempt; keep the remaining configuration unchanged.` };
  }
  if (block.kind === 'amrap' && block.mode === 'max-reps-sets') {
    const sets = Math.max(RECOMMENDATION_RULES.minimumTarget, block.sets + direction * RECOMMENDATION_RULES.setsStep);
    if (sets === block.sets || !Number.isSafeInteger(sets)) {
      return { outcome: 'maintain', explanation: `${explanation} Maintain: the set count cannot validly ${direction === 1 ? 'increase' : 'decrease'} further.` };
    }
    return { outcome, suggestedTarget: { kind: 'sets', sets },
      explanation: `${explanation} Suggested next target: ${sets} maximum-repetition sets with the same rest. Changing sets establishes a new comparison baseline.` };
  }
  return { outcome: 'maintain', explanation: `${explanation} No supported target adjustment is available.` };
}

function decide(block: WorkoutBlock, summary: ExerciseSummary, previous: RecommendationEvidence, latest: RecommendationEvidence): Decision {
  const ratings = [previous.difficultyRating, latest.difficultyRating];
  const bothEasy = ratings.every(rating => rating !== undefined && rating <= RECOMMENDATION_RULES.easyMaximum);
  const bothHard = ratings.every(rating => rating !== undefined && rating >= RECOMMENDATION_RULES.hardMinimum);
  const evidence = `Planned ${summary.role} target: ${summary.target}. ${evidenceText(previous, summary.amount)}. ${evidenceText(latest, summary.amount)}.`;

  if (block.kind === 'amrap' && block.mode === 'max-reps-sets') {
    const outputs = (entry: RecommendationEvidence): readonly number[] => [...entry.results]
      .sort((a, b) => a.attempt - b.attempt).flatMap(result => result.reps === undefined ? [] : [result.reps]);
    const before = outputs(previous);
    const after = outputs(latest);
    if (before.every(value => value === 0) && after.every(value => value === 0)) {
      return { outcome: 'maintain', explanation: `${evidence} Maintain: both comparable sessions recorded zero total repetitions, so there is no positive output evidence for increasing sets. A zero previous output cannot establish a percentage decline for any set.` };
    }
    const maintainedEverySet = after.every((value, index) => value >= before[index]);
    // Any aligned set dropping by >=10% is enough; totals cannot conceal fatigue.
    // Exact integer products avoid rounding a decline below 10% up to the threshold.
    // Measurements have already passed safe-integer validation; zero baselines are excluded.
    const remainingOutputNumerator = RECOMMENDATION_RULES.outputDeclineDenominator -
      RECOMMENDATION_RULES.outputDeclineNumerator;
    const declinedSet = before.findIndex((value, index) => value > 0 &&
      BigInt(after[index]) * RECOMMENDATION_RULES.outputDeclineDenominator <=
        BigInt(value) * remainingOutputNumerator);
    if (maintainedEverySet && bothEasy) {
      return propose(block, undefined, 1, `${evidence} Output was maintained or improved in every aligned set and both ratings were 1–4.`);
    }
    if (declinedSet >= 0 && bothHard) {
      return propose(block, undefined, -1, `${evidence} Output in set ${declinedSet + 1} declined by at least 10% (${before[declinedSet]} to ${after[declinedSet]} reps) and both ratings were 9–10.`);
    }
    return { outcome: 'maintain', explanation: `${evidence} Maintain: the aligned per-set output and ratings do not jointly meet an adjustment rule.${before.includes(0) ? ' A zero previous output cannot establish a percentage decline for that set.' : ''}` };
  }

  const bothAchieved = previous.allTargetsAchieved === true && latest.allTargetsAchieved === true;
  const bothMissed = previous.allTargetsAchieved === false && latest.allTargetsAchieved === false;
  if (bothAchieved && bothEasy) {
    return propose(block, summary.amount, 1, `${evidence} Both completed sessions achieved every required target and both ratings were 1–4.`);
  }
  if (bothMissed && bothHard) {
    return propose(block, summary.amount, -1, `${evidence} Both completed sessions had measured performance below at least one required target and both ratings were 9–10.`);
  }
  return { outcome: 'maintain', explanation: `${evidence} Maintain: ${bothAchieved
    ? 'both sessions achieved every required target, but the exercise ratings do not support an increase'
    : bothMissed ? 'both sessions missed a measured target, but the exercise ratings do not support a reduction'
      : 'target achievement was mixed between the two completed sessions'}.` };
}

function hasValidSessionDates(session: WorkoutSession): boolean {
  const startedAt = Date.parse(session.startedAt);
  const finishedAt = Date.parse(session.finishedAt);
  return Number.isFinite(startedAt) && Number.isFinite(finishedAt) && finishedAt >= startedAt;
}

/** Derive suggestions for the current definition; never skip a recent same-workout session. */
export function recommendWorkout(workout: Workout, sessions: readonly WorkoutSession[]): readonly ExerciseRecommendation[] {
  const relevant = sessions.filter(session => session.plannedWorkout.id === workout.id);
  const recent = [...relevant].sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt) || a.id.localeCompare(b.id))
    .slice(0, RECOMMENDATION_RULES.requiredSessions);
  const commonReasons: RecommendationReason[] = [];
  if (!isStoredWorkout(workout)) {
    commonReasons.push({ code: 'invalid-configuration', message: 'The current workout configuration is invalid.' });
  }
  if (recent.length < RECOMMENDATION_RULES.requiredSessions) {
    commonReasons.push({ code: 'insufficient-history', message: `Two comparable completed sessions with numerical exercise difficulty are required; ${recent.length} recent session(s) available.` });
  }
  if (new Set(relevant.map(session => session.id)).size !== relevant.length || relevant.some(session => !hasValidSessionDates(session)) ||
    (recent[1] !== undefined && relevant.filter(session => Date.parse(session.finishedAt) === Date.parse(recent[1].finishedAt)).length > 1)) {
    commonReasons.push({ code: 'ambiguous-history', message: 'Duplicate session identities, invalid start/finish dates, a finish before its start or tied recent completion times prevent reliable chronological comparison.' });
  }
  for (const session of recent) {
    if (!isStoredWorkout(session.plannedWorkout) || workoutConfiguration(session.plannedWorkout) !== workoutConfiguration(workout)) {
      commonReasons.push({ code: 'incompatible-configuration', sessionId: session.id,
        message: `Session ${session.id} (${session.finishedAt}) has an incompatible workout configuration. Two recent sessions matching the current targets, methods, units and ordered training structure must establish a new baseline.` });
    }
  }

  return workout.blocks.flatMap(block => summarizeBlock(block).map(summary => {
    const analyses = recent.map(session => analyzeGroup(session, block.id, summary));
    const latest = analyses[0]?.evidence;
    const previous = analyses[1]?.evidence;
    const reasons = [...commonReasons, ...analyses.flatMap(analysis => analysis.reasons)];
    if (block.kind === 'emom' || (block.kind === 'amrap' && block.mode !== 'max-reps-sets')) {
      reasons.push({ code: 'unverified-timing', message: block.kind === 'emom'
        ? 'EMOM recorded amounts do not verify completion within scheduled minutes. Reliable minute adherence is unavailable.'
        : 'Reliable elapsed AMRAP execution time is unavailable. Planned time, session timestamps, completed status and the generic block duration field do not verify full-time execution; recorded rounds and incomplete task attempts cannot establish timed output.' });
    }
    const base = {
      workoutId: workout.id, workoutName: workout.name, blockId: block.id,
      exercise: summary.exercise, method: block.kind, amrapMode: block.kind === 'amrap' ? block.mode : undefined,
      role: summary.role, currentBlock: block, currentTarget: currentTarget(block, summary), previous, latest, reasons
    };
    if (reasons.length > 0 || !previous || !latest) {
      return { ...base, outcome: 'insufficient-information' as const,
        explanation: `Insufficient information for ${summary.role} target ${summary.target}. ${reasons.map(reason => reason.message).join(' ')}` };
    }
    return { ...base, ...decide(block, summary, previous, latest) };
  }));
}
