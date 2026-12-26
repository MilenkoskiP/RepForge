import { Component, computed, input, output } from '@angular/core';
import type { BlockTimingEvidence } from '../../shared/models/session';
import type { WorkoutBlock } from '../../shared/models/workout';

export type TimingFeedbackDraft =
  | { readonly kind: 'emom'; readonly allScheduledMinutesFollowed: boolean }
  | { readonly kind: 'amrap'; readonly elapsedSeconds: string; readonly outputComplete: boolean };

export function timingDraftError(draft: TimingFeedbackDraft | undefined): string | undefined {
  if (!draft || draft.kind === 'emom') { return undefined; }
  if (draft.elapsedSeconds.trim() === '') {
    return draft.outputComplete ? 'Enter the executed seconds or clear this timing report.' : undefined;
  }
  const seconds = Number(draft.elapsedSeconds);
  return !Number.isSafeInteger(seconds) || seconds < 0
    ? 'Executed seconds must be a non-negative safe whole number.' : undefined;
}

export function timingFromDraft(draft: TimingFeedbackDraft | undefined): BlockTimingEvidence | undefined {
  if (!draft || timingDraftError(draft)) { return undefined; }
  if (draft.kind === 'emom') { return { ...draft, source: 'user-reported' }; }
  if (draft.elapsedSeconds.trim() === '') { return undefined; }
  return { kind: 'amrap', source: 'user-reported', elapsedSeconds: Number(draft.elapsedSeconds), outputComplete: draft.outputComplete };
}

@Component({
  selector: 'app-workout-timing-feedback',
  standalone: true,
  templateUrl: './workout-timing-feedback.html',
  styleUrl: './workout-timing-feedback.css'
})
export class WorkoutTimingFeedback {
  readonly block = input.required<WorkoutBlock>();
  readonly controlId = input.required<string>();
  readonly draft = input<TimingFeedbackDraft>();
  readonly draftChange = output<TimingFeedbackDraft | undefined>();
  protected readonly error = computed(() => timingDraftError(this.draft()));
  protected readonly schedule = computed(() => {
    const draft = this.draft();
    return draft?.kind === 'emom' ? String(draft.allScheduledMinutesFollowed) : '';
  });
  protected readonly amrapDraft = computed(() => {
    const draft = this.draft();
    return draft?.kind === 'amrap' ? draft : { elapsedSeconds: '', outputComplete: false };
  });

  protected setSchedule(value: string): void {
    this.draftChange.emit(value === '' ? undefined : { kind: 'emom', allScheduledMinutesFollowed: value === 'true' });
  }

  protected setAmrap(elapsedSeconds: string, outputComplete: boolean): void {
    this.draftChange.emit(elapsedSeconds === '' && !outputComplete ? undefined : { kind: 'amrap', elapsedSeconds, outputComplete });
  }
}
