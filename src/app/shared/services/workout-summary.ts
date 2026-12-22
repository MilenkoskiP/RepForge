import type { BlockResult, ExerciseResult } from '../models/session';
import type { PlannedExercise, WorkAmount, WorkoutBlock } from '../models/workout';

export function isDifficultyRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10;
}

export function hasRecordedPerformance(result: ExerciseResult): boolean {
  return [result.reps, result.seconds, result.distanceMeters, result.calories]
    .some(value => value !== undefined);
}

interface SummaryTarget {
  readonly exercise: PlannedExercise;
  readonly role: 'work' | 'recovery';
  readonly target: string;
  readonly amount?: WorkAmount;
  readonly attempts?: number;
}

export interface ExerciseSummary extends SummaryTarget {
  readonly results: readonly ExerciseResult[];
  readonly achievement: 'Target achieved' | 'Target not achieved' | 'Not recorded' | 'Not enough information' | 'Open target';
  readonly canRate: boolean;
}

export function amountText(amount: WorkAmount): string {
  switch (amount.kind) {
    case 'reps': return `${amount.reps} reps`;
    case 'time': return `${amount.seconds} sec`;
    case 'distance': return `${amount.meters} m`;
    case 'calories': return `${amount.calories} cal`;
  }
}

function targetMet(result: ExerciseResult, amount: WorkAmount): boolean | undefined {
  let actual: number | undefined;
  let target: number;
  switch (amount.kind) {
    case 'reps': actual = result.reps; target = amount.reps; break;
    case 'time': actual = result.seconds; target = amount.seconds; break;
    case 'distance': actual = result.distanceMeters; target = amount.meters; break;
    case 'calories': actual = result.calories; target = amount.calories; break;
  }
  return actual === undefined ? undefined : actual >= target;
}

function blockTargets(block: WorkoutBlock): readonly SummaryTarget[] {
  const work = (exercise: PlannedExercise, target: string, amount?: WorkAmount, attempts?: number): SummaryTarget =>
    ({ exercise, role: 'work', target, amount, attempts });
  switch (block.kind) {
    case 'reps': return [work(block.exercise, `${block.sets} sets × ${block.reps} reps`, { kind: 'reps', reps: block.reps }, block.sets)];
    case 'hold': return [work(block.exercise, `${block.sets} sets × ${block.seconds} sec`, { kind: 'time', seconds: block.seconds }, block.sets)];
    case 'duration': return [work(block.exercise, amountText(block.target), block.target, 1)];
    case 'emom': return block.minutePattern.flatMap((minute, index) => {
      const attempts = Math.floor(block.minutes / block.minutePattern.length) +
        (index < block.minutes % block.minutePattern.length ? 1 : 0);
      return minute.tasks.map(task => work(task.exercise,
        `${block.minutes} min EMOM · ${attempts} scheduled minutes × ${amountText(task.amount)}`, task.amount, attempts));
    });
    case 'circuit': return block.tasks.map(task => work(task.exercise,
      `${block.rounds} rounds × ${amountText(task.amount)}`, task.amount, block.rounds));
    case 'interval': return block.stations.flatMap(station => {
      const targets: SummaryTarget[] = [work(station.work.exercise,
        `${block.rounds} rounds × ${amountText(station.work.amount)}`, station.work.amount, block.rounds)];
      if (station.recovery.kind === 'active') {
        targets.push({ exercise: station.recovery.task.exercise, role: 'recovery',
          target: `${block.rounds} rounds × ${amountText(station.recovery.task.amount)}`,
          amount: station.recovery.task.amount, attempts: block.rounds });
      }
      return targets;
    });
    case 'amrap':
      switch (block.mode) {
        case 'rounds': return block.tasks.map(task => work(task.exercise,
          `As many rounds as possible in ${block.seconds} sec · ${amountText(task.amount)} per round`));
        case 'max-output': return [work(block.exercise, `Maximum ${block.metric} in ${block.seconds} sec`)];
        case 'max-reps-sets': return [work(block.exercise, `${block.sets} sets · maximum repetitions per set`)];
      }
  }
}

export function summarizeBlock(block: WorkoutBlock, result?: BlockResult): readonly ExerciseSummary[] {
  const targets = blockTargets(block);
  return targets.map(target => {
    const results = result?.exercises.filter(entry => entry.plannedExerciseId === target.exercise.id) ?? [];
    // Legacy imports can reuse an ID within a block. Do not guess its role or rate ambiguous attempts.
    const unique = targets.filter(item => item.exercise.id === target.exercise.id).length === 1;
    let achievement: ExerciseSummary['achievement'] = 'Not recorded';
    if (results.length > 0) {
      if (!unique) {
        achievement = 'Not enough information';
      } else if (!target.amount || target.attempts === undefined) {
        achievement = 'Open target';
      } else {
        const amount = target.amount;
        const checks = results.map(entry => targetMet(entry, amount));
        achievement = checks.some(value => value === undefined) ? 'Not enough information'
          : results.length >= target.attempts && checks.every(Boolean) ? 'Target achieved' : 'Target not achieved';
      }
    }
    return { ...target, results, achievement, canRate: unique && results.some(hasRecordedPerformance) };
  });
}
