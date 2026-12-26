import { TestBed } from '@angular/core/testing';
import { ExercisePicker } from './exercise-picker';
import { builderExercises } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';
import type { Exercise } from '../../../../shared/models/exercise';

describe('ExercisePicker', () => {
  isolateStorage();
  async function setup() {
    const fixture = TestBed.createComponent(ExercisePicker);
    fixture.componentRef.setInput('exercises', builderExercises);
    fixture.componentRef.setInput('selectedExerciseId', '');
    fixture.componentRef.setInput('controlId', 'test-exercise');
    const selected: (Exercise | null)[] = [];
    fixture.componentInstance.selected.subscribe((exercise) => {
      selected.push(exercise);
      fixture.componentRef.setInput('selectedExerciseId', exercise?.id ?? '');
    });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelector('input')!;
    function key(value: string): void {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
      fixture.detectChanges();
    }
    return { fixture, root, input, selected, key };
  }
  it('wraps both arrow keys, selects with Enter and closes on Escape/Tab', async () => {
    const editor = await setup();
    editor.key('ArrowUp');
    expect(editor.input.getAttribute('aria-activedescendant')).toBe('test-exercise-option-2');
    expect(editor.root.querySelector('#test-exercise-option-2')).not.toBeNull();
    editor.key('ArrowDown');
    editor.key('Enter');
    expect(editor.selected.at(-1)?.id).toBe('push-up');
    expect(editor.input.value).toBe('Push-Up');
    editor.key('ArrowDown');
    editor.key('Escape');
    expect(editor.input.getAttribute('aria-expanded')).toBe('false');
    editor.key('ArrowDown');
    editor.key('Tab');
    expect(editor.input.getAttribute('aria-controls')).toBeNull();
  });
  it('clears selection for search, shows an empty state, and resets its query on explicit workflow reset', async () => {
    const editor = await setup();
    editor.input.value = 'missing';
    editor.input.dispatchEvent(new Event('input', { bubbles: true }));
    editor.fixture.detectChanges();
    expect(editor.selected.at(-1)).toBeNull();
    expect(editor.root.textContent).toContain('No matching exercises found.');
    editor.key('ArrowDown');
    editor.key('Enter');
    expect(editor.selected).toHaveLength(1);
    editor.fixture.componentRef.setInput('resetKey', 1);
    editor.fixture.detectChanges();
    expect(editor.input.value).toBe('');
    expect(editor.root.querySelector('label')?.htmlFor).toBe(editor.input.id);
  });
  it('keeps a click inside the combobox open and closes when focus leaves it', async () => {
    const editor = await setup();
    editor.key('ArrowDown');
    const container = editor.root.querySelector('.exercise-combobox')!;
    container.dispatchEvent(
      new FocusEvent('focusout', { relatedTarget: editor.root.querySelector('button') }),
    );
    editor.fixture.detectChanges();
    expect(editor.input.getAttribute('aria-expanded')).toBe('true');
    container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
    editor.fixture.detectChanges();
    expect(editor.input.getAttribute('aria-expanded')).toBe('false');
  });
});
