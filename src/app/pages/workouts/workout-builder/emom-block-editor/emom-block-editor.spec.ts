import { EmomBlockEditor } from './emom-block-editor';
import { initialEmomDraft } from '../builder-draft';
import { mountEditor } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';

describe('EmomBlockEditor', () => {
  isolateStorage();
  it('allows exactly 60 timed seconds, rejects excess, and preserves task identities on completion', async () => {
    const draft = Object.freeze({ ...initialEmomDraft(), emomPattern: Object.freeze([]) });
    const editor = await mountEditor(EmomBlockEditor, draft);
    editor.pick('Plank');
    editor.enter('#task-amount', '30');
    editor.click('+ Add New Minute');
    editor.click('+ Add to Previous Minute');
    const pattern = editor.draft().emomPattern;
    editor.click('+ Add to Previous Minute');
    expect(editor.error()).toContain('combined timed exercises');
    expect(editor.draft().emomPattern).toEqual(pattern);
    editor.click('+ Add EMOM Block');
    expect(editor.blocks[0]).toMatchObject({ kind: 'emom', minutePattern: pattern });
    expect(editor.draft().emomPattern).toEqual([]);
    expect(draft.emomPattern).toEqual([]);
  });
  it('rejects an empty or overlong pattern and removes an empty minute after its final task', async () => {
    const editor = await mountEditor(EmomBlockEditor, initialEmomDraft());
    editor.click('+ Add EMOM Block');
    expect(editor.error()).toContain('at least one minute');
    editor.pick();
    editor.click('+ Add New Minute');
    editor.click('+ Add New Minute');
    editor.enter('#emom-minutes', '1');
    editor.click('+ Add EMOM Block');
    expect(editor.error()).toContain('cannot be longer');
    editor.click('Remove');
    expect(editor.draft().emomPattern).toHaveLength(1);
    editor.click('+ Add EMOM Block');
    expect(editor.blocks).toHaveLength(1);
  });
  it.each(['', '0', '-1', '1.5'])(
    'rejects invalid total minutes %s without dropping the pattern',
    async (value) => {
      const editor = await mountEditor(EmomBlockEditor, initialEmomDraft());
      editor.pick();
      editor.click('+ Add New Minute');
      editor.enter('#emom-minutes', value);
      editor.click('+ Add EMOM Block');
      expect(editor.blocks).toEqual([]);
      expect(editor.draft().emomPattern).toHaveLength(1);
      expect(editor.error()).toContain('positive whole number');
    },
  );
});
