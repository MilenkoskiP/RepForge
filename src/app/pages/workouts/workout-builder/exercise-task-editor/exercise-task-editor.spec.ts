import { TestBed } from '@angular/core/testing';
import { ExerciseTaskEditor } from './exercise-task-editor';
import { builderExercises } from '../builder-test-helpers';
import { initialTaskDraft } from '../builder-draft';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';

describe('ExerciseTaskEditor', () => {
  isolateStorage();
  it('emits immutable target changes with existing defaults and exposes timed reps only for interval work', async () => {
    const fixture = TestBed.createComponent(ExerciseTaskEditor);
    const draft = Object.freeze({ ...initialTaskDraft(), exerciseId: 'dual' });
    fixture.componentRef.setInput('exercises', builderExercises);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('maxHoldSeconds', 60);
    fixture.componentInstance.draftChange.subscribe((value) =>
      fixture.componentRef.setInput('draft', value),
    );
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const select = root.querySelector<HTMLSelectElement>('#task-target-type')!;
    select.value = 'time';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector<HTMLInputElement>('#task-amount')?.value).toBe('30');
    expect(root.querySelector<HTMLInputElement>('#task-amount')?.max).toBe('60');
    expect(root.querySelector('option[value="timed-reps"]')).toBeNull();
    expect(draft.taskTargetType).toBe('reps');
    fixture.componentRef.setInput('allowTimedReps', true);
    fixture.detectChanges();
    expect(root.querySelector('option[value="timed-reps"]')).not.toBeNull();
    select.value = 'reps';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector<HTMLInputElement>('#task-amount')?.value).toBe('10');
    expect(root.querySelector<HTMLInputElement>('#task-amount')?.hasAttribute('max')).toBe(false);
  });
});
