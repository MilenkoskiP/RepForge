import { CircuitBlockEditor } from './circuit-block-editor';
import { initialCircuitDraft } from '../builder-draft';
import { mountEditor } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';

describe('CircuitBlockEditor', () => {
  isolateStorage();
  it('preserves task order/IDs and allows zero rest without mutating input', async () => {
    const draft = Object.freeze({ ...initialCircuitDraft(), circuitTasks: Object.freeze([]) });
    const editor = await mountEditor(CircuitBlockEditor, draft);
    editor.pick();
    editor.click('+ Add Exercise to Circuit');
    editor.pick('Plank');
    editor.click('+ Add Exercise to Circuit');
    const tasks = editor.draft().circuitTasks;
    editor.enter('#circuit-exercise-rest', '0');
    editor.enter('#circuit-round-rest', '0');
    editor.click('+ Add Circuit Block');
    expect(editor.blocks[0]).toMatchObject({
      tasks,
      restBetweenExercisesSeconds: 0,
      restBetweenRoundsSeconds: 0,
    });
    expect(editor.draft().circuitTasks).toEqual([]);
    expect(editor.selection().exerciseId).toBe('');
    expect(draft.circuitTasks).toEqual([]);
  });
  it.each(['#circuit-rounds', '#circuit-exercise-rest', '#circuit-round-rest'])(
    'rejects invalid %s and retains task order',
    async (selector) => {
      const editor = await mountEditor(CircuitBlockEditor, initialCircuitDraft());
      editor.pick();
      editor.click('+ Add Exercise to Circuit');
      editor.enter(selector, '-1');
      editor.click('+ Add Circuit Block');
      expect(editor.blocks).toEqual([]);
      expect(editor.error()).toBeTruthy();
      expect(editor.draft().circuitTasks).toHaveLength(1);
    },
  );
  it('requires a task and removes only the chosen task', async () => {
    const editor = await mountEditor(CircuitBlockEditor, initialCircuitDraft());
    editor.click('+ Add Circuit Block');
    expect(editor.error()).toContain('at least one exercise');
    editor.pick();
    editor.click('+ Add Exercise to Circuit');
    editor.pick('Plank');
    editor.click('+ Add Exercise to Circuit');
    editor.click('Remove');
    expect(editor.draft().circuitTasks).toMatchObject([{ exercise: { exerciseId: 'plank' } }]);
  });
});
