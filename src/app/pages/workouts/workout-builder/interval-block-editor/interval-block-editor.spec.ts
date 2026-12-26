import { IntervalBlockEditor } from './interval-block-editor';
import { initialIntervalDraft } from '../builder-draft';
import { mountEditor } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';

describe('IntervalBlockEditor', () => {
  isolateStorage();
  it('retains work identity and secondary scoring while adding active recovery immutably', async () => {
    const draft = Object.freeze({ ...initialIntervalDraft(), intervalStations: Object.freeze([]) });
    const editor = await mountEditor(IntervalBlockEditor, draft);
    editor.pick();
    editor.enter('#task-target-type', 'timed-reps');
    editor.click('Set Work Exercise');
    const work = editor.draft().intervalWork;
    expect(editor.selection().exerciseId).toBe('');
    editor.click('+ Add Interval Block');
    expect(editor.error()).toContain('Complete or cancel');
    editor.enter('#interval-recovery-type', 'active');
    editor.pick('Plank');
    expect(
      [...editor.root.querySelectorAll('option')].some((item) => item.value === 'timed-reps'),
    ).toBe(false);
    editor.click('+ Add Interval Station');
    expect(editor.draft().intervalWork).toBeNull();
    expect(editor.draft().intervalStations).toMatchObject([
      { ...work, recovery: { kind: 'active', task: { exercise: { exerciseId: 'plank' } } } },
    ]);
    editor.click('+ Add Interval Block');
    expect(editor.blocks[0]).toMatchObject({ kind: 'interval', stations: [{ ...work }] });
    expect(editor.draft().intervalStations).toEqual([]);
    expect(draft.intervalStations).toEqual([]);
  });
  it('validates passive recovery, allows zero, and cancels only the pending station', async () => {
    const editor = await mountEditor(IntervalBlockEditor, initialIntervalDraft());
    editor.pick();
    editor.click('Set Work Exercise');
    editor.enter('#interval-rest-seconds', '-1');
    editor.click('+ Add Interval Station');
    expect(editor.error()).toContain('Recovery duration');
    expect(editor.draft().intervalWork).not.toBeNull();
    editor.enter('#interval-rest-seconds', '0');
    editor.click('+ Add Interval Station');
    editor.pick();
    editor.click('Set Work Exercise');
    editor.click('Cancel');
    expect(editor.draft().intervalWork).toBeNull();
    expect(editor.draft().intervalStations).toHaveLength(1);
    editor.click('+ Add Interval Block');
    expect(editor.blocks[0]).toMatchObject({
      stations: [{ recovery: { kind: 'rest', seconds: 0 } }],
    });
  });
  it('rejects empty stations and invalid rounds without deleting work', async () => {
    const editor = await mountEditor(IntervalBlockEditor, initialIntervalDraft());
    editor.click('+ Add Interval Block');
    expect(editor.error()).toContain('at least one interval station');
    editor.pick();
    editor.click('Set Work Exercise');
    editor.click('+ Add Interval Station');
    editor.enter('#interval-rounds', '1.5');
    editor.click('+ Add Interval Block');
    expect(editor.blocks).toEqual([]);
    expect(editor.draft().intervalStations).toHaveLength(1);
    editor.click('Remove');
    expect(editor.draft().intervalStations).toEqual([]);
  });
});
