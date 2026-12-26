import { AmrapBlockEditor } from './amrap-block-editor';
import { initialAmrapDraft } from '../builder-draft';
import { mountEditor } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';

describe('AmrapBlockEditor', () => {
  isolateStorage();
  it('keeps round tasks through mode switches and never converts open output into a fixed target', async () => {
    const editor = await mountEditor(AmrapBlockEditor, initialAmrapDraft());
    editor.pick();
    editor.click('+ Add Exercise to Round');
    const tasks = editor.draft().amrapTasks;
    editor.enter('#amrap-mode', 'max-output');
    expect(editor.draft().amrapSeconds).toBe(60);
    editor.click('+ Add AMRAP Block');
    expect(editor.blocks[0]).toMatchObject({ mode: 'max-output', metric: 'reps', seconds: 60 });
    expect(editor.blocks[0]).not.toHaveProperty('reps');
    expect(editor.draft().amrapTasks).toEqual(tasks);
    editor.enter('#amrap-mode', 'rounds');
    expect(editor.draft().amrapSeconds).toBe(600);
    editor.click('+ Add AMRAP Block');
    expect(editor.blocks[1]).toMatchObject({ mode: 'rounds', tasks });
    expect(editor.draft().amrapTasks).toEqual([]);
  });
  it('clears a hold-only selection for output modes and permits zero rest for maximum sets', async () => {
    const editor = await mountEditor(AmrapBlockEditor, initialAmrapDraft());
    editor.pick('Plank');
    editor.enter('#amrap-mode', 'max-reps-sets');
    expect(editor.selection().exerciseId).toBe('');
    editor.click('+ Add AMRAP Block');
    expect(editor.blocks).toEqual([]);
    editor.pick();
    editor.enter('#amrap-rest', '0');
    editor.click('+ Add AMRAP Block');
    expect(editor.blocks[0]).toMatchObject({ mode: 'max-reps-sets', sets: 3, restSeconds: 0 });
  });
  it.each(['rounds', 'max-output', 'max-reps-sets'] as const)(
    'rejects invalid %s configuration and retains tasks',
    async (mode) => {
      const editor = await mountEditor(AmrapBlockEditor, {
        ...initialAmrapDraft(),
        amrapMode: mode,
      });
      editor.pick();
      if (mode === 'rounds') {
        editor.click('+ Add Exercise to Round');
      }
      editor.enter(mode === 'max-reps-sets' ? '#amrap-sets' : '#amrap-seconds', '0');
      editor.click('+ Add AMRAP Block');
      expect(editor.blocks).toEqual([]);
      expect(editor.error()).toContain('positive whole number');
      expect(editor.draft().amrapTasks).toHaveLength(mode === 'rounds' ? 1 : 0);
    },
  );
});
