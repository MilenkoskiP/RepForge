import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { DataService } from './data.service';
import { TrainingReportService } from './training-report.service';
import { ExcelReportService } from './excel-report.service';
import { isolateStorage, sessionFixture, workoutFixture } from './service-test-helpers';
import type { WorkoutBlock } from '../models/workout';

interface ReportSheet {
  readonly sheet: string;
  readonly data: readonly (readonly {
    readonly value: string | number;
    readonly textColor?: string;
    readonly backgroundColor?: string;
  }[])[];
}

const excel = vi.hoisted(() => ({
  toFile: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  write: vi.fn<(sheets: readonly ReportSheet[]) => { toFile: () => Promise<void> }>()
}));

vi.mock('write-excel-file/browser', () => ({ default: excel.write }));

describe('Training report feedback', () => {
  isolateStorage();

  beforeEach(() => {
    excel.write.mockClear();
    excel.write.mockReturnValue({ toFile: excel.toFile });
    localStorage.setItem('repforge.sessions.v1', JSON.stringify([
      sessionFixture({ difficultyRating: 7, difficulty: 'hard', notes: 'Technique observations', results: [{
        blockId: 'reps-block', exercises: [
          { plannedExerciseId: 'planned-push', attempt: 1, reps: 10, difficultyRating: 5, difficulty: 'easy', notes: 'Exercise note' },
          { plannedExerciseId: 'planned-push', attempt: 2, reps: 8, difficultyRating: 5 }
        ]
      }] }),
      sessionFixture({ id: 'older-session' }),
      sessionFixture({ id: 'no-attempts', results: [], difficultyRating: 1, difficulty: 'moderate' })
    ]));
    TestBed.configureTestingModule({ providers: [{ provide: DataService, useValue: {
      exercises: signal([{ id: 'test-push', name: 'Synthetic Push-up' }]),
      progressions: signal([]), loading: signal(false), error: signal(null)
    } }] });
  });

  it('exports numerical ratings, legacy categories, observations and unchanged totals to TXT', async () => {
    let reportBlob: Blob | undefined;
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => { reportBlob = blob; return 'blob:synthetic'; },
      revokeObjectURL: vi.fn()
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    TestBed.inject(TrainingReportService).downloadTextReport();
    if (!reportBlob) { throw new Error('No TXT file produced'); }
    const blob = reportBlob;
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(text).toContain('Overall workout difficulty: 7/10');
    expect(text).toContain('Exercise difficulty: 5/10');
    expect(text).toContain('Difficulty: hard');
    expect(text).toContain('Difficulty: easy');
    expect(text).toContain('Technique observations');
    expect(text).toContain('Total repetitions: 28');
    expect(text).not.toContain('undefined/10');
  });

  it('adds separate numerical/legacy columns and group identifiers to the existing XLSX history sheet', async () => {
    await TestBed.inject(ExcelReportService).downloadExcel();
    const sheets = excel.write.mock.calls[0][0];
    expect(sheets.map(sheet => sheet.sheet)).toEqual(['Training Overview', 'Exercise Performance', 'Workout History', 'Skill Progressions']);
    const history = sheets[2].data.map(row => row.map(cell => cell.value));
    const headers = history[0];
    const column = (name: string): number => headers.indexOf(name);
    const first = history.find((row, index) => index > 0 && row[column('Session ID')] === 'test-session');
    expect(first?.[column('Exercise difficulty (1-10; repeated group rating)')]).toBe(5);
    expect(first?.[column('Overall workout difficulty (1-10)')]).toBe(7);
    expect(first?.[column('Exercise difficulty (legacy)')]).toBe('easy');
    expect(first?.[column('Overall difficulty (legacy)')]).toBe('hard');
    expect(first?.[column('Session notes')]).toBe('Technique observations');
    expect(first?.[column('Block ID')]).toBe('reps-block');
    expect(first?.[column('Planned exercise ID')]).toBe('planned-push');
    const older = history.find(row => row[column('Session ID')] === 'older-session');
    expect(older?.[column('Exercise difficulty (1-10; repeated group rating)')]).toBe('');
    expect(older?.[column('Overall workout difficulty (1-10)')]).toBe('');
    const empty = history.find(row => row[column('Session ID')] === 'no-attempts');
    expect(empty?.[column('Overall workout difficulty (1-10)')]).toBe(1);
    expect(empty?.[column('Overall difficulty (legacy)')]).toBe('moderate');
    expect(sheets[0].data.find(row => row[0].value === 'Total repetitions')?.[1].value).toBe(28);
    expect(history.every(row => row.length === headers.length)).toBe(true);
  });

  it('uses orange for Partial spreadsheet statuses while preserving green Completed statuses and report structure', async () => {
    localStorage.setItem('repforge.sessions.v1', JSON.stringify([
      sessionFixture({ id: 'completed-colour', status: 'completed' }),
      sessionFixture({ id: 'partial-colour', status: 'partial' })
    ]));
    await TestBed.inject(ExcelReportService).downloadExcel();
    const sheets = excel.write.mock.calls[0][0];
    expect(sheets).toHaveLength(4);
    const cells = sheets[2].data.flat();
    const completed = cells.filter(cell => cell.value === 'Completed');
    const partial = cells.filter(cell => cell.value === 'Partial');
    expect(completed.length).toBeGreaterThan(0);
    expect(partial.length).toBeGreaterThan(0);
    for (const cell of completed) {
      expect(cell.textColor).toBe('#166534');
      expect(cell.backgroundColor).toBe('#dcfce7');
    }
    for (const cell of partial) {
      expect(cell.textColor).toBe('#c2410c');
      expect(cell.backgroundColor).toBe('#fff7ed');
    }
  });

  function seedTimedReports(): void {
    const block: WorkoutBlock = { id: 'rounds', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [
      { exercise: { id: 'p', exerciseId: 'test-push' }, amount: { kind: 'reps', reps: 5 } }
    ] };
    localStorage.setItem('repforge.sessions.v1', JSON.stringify([
      sessionFixture({ id: 'timed-partial-task', plannedWorkout: workoutFixture([block]), results: [{ blockId: block.id, completedRounds: 0,
        timing: { kind: 'amrap', source: 'user-reported', elapsedSeconds: 50, outputComplete: false },
        exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 3 }]
      }] }),
      sessionFixture({ id: 'timed-no-attempts', plannedWorkout: workoutFixture([block]), results: [{ blockId: block.id, completedRounds: 0,
        timing: { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true }, exercises: []
      }] }), sessionFixture({ id: 'legacy' })
    ]));
  }

  it('exports explicit reported timing and accurate final partial progress to TXT', async () => {
    seedTimedReports();
    let reportBlob: Blob | undefined;
    vi.stubGlobal('URL', { createObjectURL: (blob: Blob) => { reportBlob = blob; return 'blob:test'; }, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    TestBed.inject(TrainingReportService).downloadTextReport();
    if (!reportBlob) { throw new Error('No TXT file produced'); }
    const blob = reportBlob;
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsText(blob);
    });
    expect(text).toContain('User-reported timing: 50 seconds; all output before the cutoff recorded — No');
    expect(text).toContain('Full rounds: 0; completed tasks in next round: 0; partial final task 1: 3 reps');
    expect(text).toContain('User-reported timing: 60 seconds');
    expect(text.match(/User-reported timing:/g)).toHaveLength(2);
  });

  it('keeps reported timing in XLSX including empty block output and leaves legacy columns blank', async () => {
    seedTimedReports();
    await TestBed.inject(ExcelReportService).downloadExcel();
    const rows = excel.write.mock.calls[0][0][2].data.map(row => row.map(cell => cell.value));
    const headers = rows[0];
    const column = (name: string): number => headers.indexOf(name);
    const timingColumn = column('User-reported timing (not app-measured)');
    const progressColumn = column('Recorded ordered round progress');
    const partial = rows.find(row => row[column('Session ID')] === 'timed-partial-task')!;
    expect(partial[timingColumn]).toContain('50 seconds');
    expect(partial[progressColumn]).toContain('partial final task 1: 3 reps');
    const empty = rows.find(row => row[column('Session ID')] === 'timed-no-attempts')!;
    expect(empty[timingColumn]).toContain('User-reported timing: 60 seconds');
    expect(empty[column('Repetitions')]).toBe('');
    expect(empty[column('Attempt')]).toBe('');
    expect(rows.filter(row => row[column('Session ID')] === 'legacy').every(row => row[timingColumn] === '')).toBe(true);
    expect(rows.every(row => row.length === headers.length)).toBe(true);
  });
});
