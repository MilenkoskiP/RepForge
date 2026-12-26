import { SimpleBlockEditor } from './simple-block-editor';
import { initialSimpleDraft } from '../builder-draft';
import { mountEditor } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';

describe('SimpleBlockEditor', () => {
  isolateStorage();
  it.each(['reps', 'hold', 'duration'] as const)(
    'emits a %s block without changing its readonly draft',
    async (method) => {
      const draft = Object.freeze(initialSimpleDraft());
      const editor = await mountEditor(SimpleBlockEditor, draft, method);
      editor.pick(method === 'reps' ? 'Push-Up' : 'Dual target');
      editor.click(method === 'duration' ? '+ Add Duration Block' : '+ Add Exercise Block');
      expect(editor.blocks).toHaveLength(1);
      expect(editor.blocks[0].kind).toBe(method);
      expect(draft).toEqual(initialSimpleDraft());
    },
  );
  it.each([null, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid rest %s and keeps the draft',
    async (rest) => {
      const draft = { ...initialSimpleDraft(), restSeconds: rest };
      const editor = await mountEditor(SimpleBlockEditor, draft, 'reps');
      editor.pick();
      editor.click('+ Add Exercise Block');
      expect(editor.blocks).toEqual([]);
      expect(editor.error()).toContain('Rest duration');
      expect(editor.draft()).toEqual(draft);
    },
  );
  it('rejects incompatible duration execution instead of silently changing it', async () => {
    const editor = await mountEditor(SimpleBlockEditor, initialSimpleDraft(), 'duration');
    editor.pick('Plank');
    editor.click('+ Add Duration Block');
    expect(editor.blocks).toEqual([]);
    expect(editor.error()).toContain('execution type');
    editor.enter('#duration-execution', 'hold');
    editor.click('+ Add Duration Block');
    expect(editor.blocks[0]).toMatchObject({ execution: 'hold' });
  });
});
