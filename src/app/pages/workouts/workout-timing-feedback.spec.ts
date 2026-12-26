import { TestBed } from '@angular/core/testing';
import type { WorkoutBlock } from '../../shared/models/workout';
import { WorkoutTimingFeedback, timingDraftError, timingFromDraft, type TimingFeedbackDraft } from './workout-timing-feedback';

const emom: WorkoutBlock = { id: 'e', kind: 'emom', minutes: 1, minutePattern: [{ tasks: [] }] };
const amrap: WorkoutBlock = { id: 'a', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [] };

describe('Workout timing feedback controls', () => {
  function setup(block: WorkoutBlock) {
    const fixture = TestBed.createComponent(WorkoutTimingFeedback);
    fixture.componentRef.setInput('block', block);
    fixture.componentRef.setInput('controlId', 'timing-test');
    let draft: TimingFeedbackDraft | undefined;
    fixture.componentInstance.draftChange.subscribe(value => {
      draft = value;
      fixture.componentRef.setInput('draft', value);
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    return { fixture, root, draft: () => draft };
  }

  it('starts EMOM unknown, supports explicit Yes/No and clearing, and explains the source', () => {
    const { fixture, root, draft } = setup(emom);
    const select = root.querySelector('select')!;
    expect(select.value).toBe('');
    expect(root.textContent).toContain('does not measure or independently verify');
    expect(root.querySelector('label')?.htmlFor).toBe(select.id);
    for (const value of ['true', 'false']) {
      select.value = value;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(draft()).toEqual({ kind: 'emom', allScheduledMinutesFollowed: value === 'true' });
    }
    root.querySelector('button')!.click();
    fixture.detectChanges();
    expect(select.value).toBe('');
    expect(timingFromDraft(draft())).toBeUndefined();
  });

  it('never prefills elapsed time or output completeness from the planned time', () => {
    const { fixture, root, draft } = setup(amrap);
    const elapsed = root.querySelector<HTMLInputElement>('input[type="number"]')!;
    const complete = root.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(elapsed.value).toBe('');
    expect(complete.checked).toBe(false);
    complete.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Enter the executed seconds');
    expect(elapsed.getAttribute('aria-invalid')).toBe('true');
    elapsed.value = '60';
    elapsed.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(timingFromDraft(draft())).toEqual({ kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true });
    root.querySelector('button')!.click();
    fixture.detectChanges();
    expect(elapsed.value).toBe('');
    expect(complete.checked).toBe(false);
  });

  it.each(['-1', '0.1', 'Infinity', '9007199254740992', 'nonsense'])('keeps invalid supplied timing %s invalid', elapsedSeconds => {
    const draft: TimingFeedbackDraft = { kind: 'amrap', elapsedSeconds, outputComplete: false };
    expect(timingDraftError(draft)).toBeDefined();
    expect(timingFromDraft(draft)).toBeUndefined();
  });

  it('distinguishes omitted from honestly reported zero and incomplete output', () => {
    expect(timingFromDraft(undefined)).toBeUndefined();
    expect(timingFromDraft({ kind: 'amrap', elapsedSeconds: '', outputComplete: false })).toBeUndefined();
    expect(timingFromDraft({ kind: 'amrap', elapsedSeconds: '0', outputComplete: false })).toMatchObject({ elapsedSeconds: 0, outputComplete: false });
  });
});
