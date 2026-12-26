import { Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import type { ExerciseRecommendation, RecommendationEvidence, RecommendationReason } from '../../shared/models/recommendation';
import type { ExerciseResult } from '../../shared/models/session';
import { DataService } from '../../shared/services/data.service';
import { CustomWorkoutService } from '../../shared/services/custom-workout.service';
import { RecommendationService } from '../../shared/services/recommendation.service';
import { amountText } from '../../shared/services/workout-summary';
import { roundProgressText, timingEvidenceText } from '../../shared/services/timed-workout-evidence';

@Component({
  selector: 'app-progression-recommendations',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './progression-recommendations.html',
  styleUrl: './progression-recommendations.css'
})
export class ProgressionRecommendations {
  readonly exerciseId = input.required<string>();
  protected readonly timingEvidenceText = timingEvidenceText;
  protected readonly roundProgressText = roundProgressText;

  protected readonly recommendationService = inject(RecommendationService);
  private readonly data = inject(DataService);
  private readonly customWorkouts = inject(CustomWorkoutService);

  protected readonly cards = computed(() => {
    const workouts = [...this.data.workouts(), ...this.customWorkouts.workouts()];
    return this.recommendationService.recommendations()
      .filter(item => item.exercise.exerciseId === this.exerciseId())
      .map((item, index) => {
        const workout = workouts.find(workout => workout.id === item.workoutId);
        const blockIndex = workout?.blocks.indexOf(item.currentBlock) ?? -1;
        return {
          ...item,
          // An occurrence index also keeps ambiguous legacy duplicate groups visible.
          key: JSON.stringify([item.workoutId, item.blockId, item.exercise.id, item.role, index]),
          exerciseName: this.data.exercises().find(exercise => exercise.id === item.exercise.exerciseId)?.name ?? item.exercise.exerciseId,
          blockNumber: blockIndex >= 0 ? blockIndex + 1 : undefined,
          explanationLines: this.explanationLines(item),
          sessions: [
            { label: 'Previous', evidence: item.previous },
            { label: 'Latest', evidence: item.latest }
          ].map(session => ({
            ...session,
            date: session.evidence && Number.isFinite(Date.parse(session.evidence.finishedAt))
              ? session.evidence.finishedAt : null,
            incompatible: item.reasons.some(reason => reason.code === 'incompatible-configuration' &&
              reason.sessionId === session.evidence?.sessionId),
            ambiguous: item.reasons.some(reason => reason.code === 'ambiguous-association' &&
              reason.sessionId === session.evidence?.sessionId)
          }))
        };
      });
  });

  private explanationLines(recommendation: ExerciseRecommendation): readonly string[] {
    if (recommendation.outcome !== 'insufficient-information') {
      // Keep the engine's decision narrative, after its two evidence summaries.
      // This is text formatting only: no target/rating/decline gates are evaluated here.
      const evidenceEnd = recommendation.explanation.lastIndexOf('/10.');
      let text = evidenceEnd >= 0 ? recommendation.explanation.slice(evidenceEnd + '/10.'.length).trim()
        : this.withoutSessionReferences(recommendation.explanation, recommendation);
      const suggestionStart = text.indexOf(' Suggested next target:');
      if (suggestionStart >= 0) {
        const baselineStart = text.indexOf(' Changing sets establishes a new comparison baseline.', suggestionStart) >= 0
          ? text.indexOf(' Changing sets establishes a new comparison baseline.', suggestionStart)
          : text.indexOf(' Changing the time limit establishes a new comparison baseline.', suggestionStart);
        text = text.slice(0, suggestionStart) + (baselineStart >= 0 ? text.slice(baselineStart) : '');
      }
      text = text
        .replace('Both completed sessions achieved every required target and both ratings were 1–4.',
          'Both sessions met every planned target and felt easy.')
        .replace('Both completed sessions had measured performance below at least one required target and both ratings were 9–10.',
          'Both sessions missed a measured target and felt very hard.')
        .replace('in every aligned set and both ratings were 1–4.', 'in every set, and both sessions felt easy.')
        .replace(/ \(\d+ to \d+ reps\)/g, '')
        .replace('and both ratings were 9–10.', 'and both sessions felt very hard.')
        .replace('the aligned per-set output and ratings do not jointly meet an adjustment rule',
          'the set-by-set results and difficulty feedback do not support a change')
        .replace('both comparable sessions recorded zero total repetitions, so there is no positive output evidence for increasing sets',
          'both sessions measured zero repetitions, so an increase is not supported')
        .replace('Changing sets establishes a new comparison baseline.',
          'Changing the set count means building a new set of comparable sessions.')
        .replace('Changing the time limit establishes a new comparison baseline.',
          'Changing the time limit means building a new set of comparable sessions.')
        .replace(/^Maintain:\s*/, '');
      return [text.charAt(0).toUpperCase() + text.slice(1)];
    }

    const incompatibleIds = new Set(recommendation.reasons
      .filter(reason => reason.code === 'incompatible-configuration')
      .flatMap(reason => reason.sessionId === undefined ? [] : [reason.sessionId]));
    const groupReasons = new Set<RecommendationReason['code']>([
      'missing-rating', 'invalid-rating', 'conflicting-ratings', 'missing-measurement',
      'invalid-measurement', 'ambiguous-association'
    ]);
    const groups = new Map<string, string[]>();
    for (const reason of recommendation.reasons) {
      // An incompatible snapshot cannot establish missing feedback/performance for
      // the current group. Its records remain untouched and visible in History.
      if (reason.sessionId !== undefined && incompatibleIds.has(reason.sessionId) && groupReasons.has(reason.code)) { continue; }
      const text = this.reasonText(reason, recommendation);
      const labels = groups.get(text) ?? [];
      const label = reason.sessionId === undefined ? undefined
        : reason.sessionId === recommendation.previous?.sessionId ? 'Previous'
        : reason.sessionId === recommendation.latest?.sessionId ? 'Latest' : undefined;
      if (label && !labels.includes(label)) { labels.push(label); }
      groups.set(text, labels);
    }
    return [...groups].map(([text, labels]) => {
      if (labels.length === 2) { return `Previous and latest sessions: ${text}`; }
      return labels.length === 1 ? `${labels[0]} session: ${text}` : text;
    });
  }

  private reasonText(reason: RecommendationReason, recommendation: ExerciseRecommendation): string {
    switch (reason.code) {
      case 'insufficient-history': return 'Two comparable completed sessions with exercise difficulty feedback are needed.';
      case 'incompatible-configuration': return 'Not comparable with the current workout. Two completed sessions matching the current plan are needed.';
      case 'partial-session': return 'This workout was only partially completed, so it cannot support a progression suggestion.';
      case 'missing-rating': return 'Exercise difficulty feedback is missing. Overall workout feedback cannot replace it.';
      case 'conflicting-ratings': return 'The exercise difficulty ratings conflict within this session.';
      case 'invalid-rating': return 'Exercise difficulty must be a whole number from 1 to 10.';
      case 'ambiguous-history': return 'Session dates or duplicate records prevent a reliable chronological comparison.';
      case 'unverified-timing': return recommendation.method === 'emom'
        ? 'EMOM timing is unverified: user-reported schedule adherence is missing. The app does not measure timing.'
        : 'Elapsed AMRAP time is unverified: user-reported timing is missing, so its output cannot be compared reliably.';
      default: {
        const evidence = [recommendation.previous, recommendation.latest].find(item => item?.sessionId === reason.sessionId);
        const prefix = evidence ? `Session ${evidence.sessionId} (${evidence.finishedAt}): ` : '';
        const message = prefix && reason.message.startsWith(prefix) ? reason.message.slice(prefix.length) : reason.message;
        const text = this.withoutSessionReferences(message, recommendation)
          .replace('planned exercise', 'exercise')
          .replace('block attempt numbers', 'attempt numbers')
          .replace('scheduled exercise appearances', 'planned exercise order')
          .replace('a required reps measurement', 'a required repetition measurement');
        return text.charAt(0).toUpperCase() + text.slice(1);
      }
    }
  }

  private withoutSessionReferences(text: string, recommendation: ExerciseRecommendation): string {
    for (const [label, evidence] of [['Previous', recommendation.previous], ['Latest', recommendation.latest]] as const) {
      if (evidence?.sessionId) { text = text.replaceAll(evidence.sessionId, `${label.toLowerCase()} session`); }
      if (evidence?.finishedAt) { text = text.replaceAll(` (${evidence.finishedAt})`, '').replaceAll(evidence.finishedAt, ''); }
    }
    return text;
  }

  protected methodLabel(recommendation: ExerciseRecommendation): string {
    switch (recommendation.method) {
      case 'reps': return 'Repetitions';
      case 'hold': return 'Isometric Hold';
      case 'emom': return 'EMOM';
      case 'interval': return 'Interval Training';
      case 'circuit': return 'Circuit Training';
      case 'duration': return 'Duration Training';
      case 'amrap':
        switch (recommendation.amrapMode) {
          case 'rounds': return 'AMRAP - Maximum Rounds';
          case 'max-output': return 'AMRAP - Maximum Output';
          case 'max-reps-sets': return 'AMRAP - Maximum Repetitions per Set';
          default: return 'AMRAP';
        }
    }
  }

  protected outcomeLabel(recommendation: ExerciseRecommendation): string {
    switch (recommendation.outcome) {
      case 'increase': return 'Increase';
      case 'maintain': return 'Maintain';
      case 'reduce': return 'Reduce';
      case 'insufficient-information': return 'Insufficient information';
    }
  }

  protected suggestedTarget(recommendation: ExerciseRecommendation): string {
    const target = recommendation.suggestedTarget;
    if (!target) { return ''; }
    if (target.kind === 'sets') { return `${target.sets} sets · maximum repetitions per set`; }
    if (target.kind === 'time-box') { return `${target.seconds} seconds · keep maximum ${recommendation.currentTarget.outputMetric} output`; }
    const suffix = recommendation.method === 'reps' || recommendation.method === 'hold' ? ' per set'
      : recommendation.method === 'circuit' || recommendation.method === 'interval' ||
        (recommendation.method === 'amrap' && recommendation.amrapMode === 'rounds') ? ' per round' : '';
    return amountText(target.amount) + suffix;
  }

  protected difficultyText(evidence: RecommendationEvidence): string {
    if (evidence.difficultyRating !== undefined) { return `${evidence.difficultyRating}/10`; }
    if (evidence.recordedRatings.length > 1) { return `Conflicting ratings: ${evidence.recordedRatings.join(', ')}`; }
    return evidence.recordedRatings.length > 0 ? 'Invalid exercise rating' : 'Unrated';
  }

  protected performanceText(result: ExerciseResult): string {
    const parts: string[] = [];
    const add = (value: number | undefined, unit: string): void => {
      if (value !== undefined) {
        parts.push(Number.isFinite(value) ? `${value} ${unit}` : `Invalid ${unit} measurement`);
      }
    };
    add(result.reps, 'reps');
    add(result.seconds, 'sec');
    add(result.distanceMeters, 'm');
    add(result.calories, 'cal');
    return parts.join(' · ') || 'No measurement recorded';
  }
}
