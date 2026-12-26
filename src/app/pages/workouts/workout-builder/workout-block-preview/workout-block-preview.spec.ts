import { TestBed } from '@angular/core/testing';
import { WorkoutBlockPreview } from './workout-block-preview';
import { builderExercises } from '../builder-test-helpers';
import { isolateStorage } from '../../../../shared/services/service-test-helpers';
import type { WorkoutBlock } from '../../../../shared/models/workout';

const exercise = { id: 'planned', exerciseId: 'push-up', notes: 'Keep optional metadata' };
const task = { exercise, amount: { kind: 'reps' as const, reps: 5 } };
const cases: readonly (readonly [WorkoutBlock, string])[] = [
  [{ id: 'r', kind: 'reps', exercise, sets: 2, reps: 5 }, '5 repetitions'],
  [{ id: 'h', kind: 'hold', exercise, sets: 2, seconds: 20 }, '20 seconds'],
  [
    { id: 'e', kind: 'emom', minutes: 3, minutePattern: [{ tasks: [task] }] },
    'Pattern: 1 minute(s)',
  ],
  [{ id: 'a', kind: 'amrap', mode: 'rounds', seconds: 75, tasks: [task] }, '1 min 15 sec'],
  [
    { id: 'o', kind: 'amrap', mode: 'max-output', exercise, seconds: 60, metric: 'calories' },
    'Maximum Repetitions',
  ],
  [{ id: 's', kind: 'amrap', mode: 'max-reps-sets', exercise, sets: 3 }, 'Rest: 0 seconds'],
  [
    {
      id: 'i',
      kind: 'interval',
      rounds: 2,
      stations: [
        {
          work: { exercise, amount: { kind: 'time', seconds: 30 } },
          scoreMetric: 'reps',
          recovery: { kind: 'rest', seconds: 0 },
        },
      ],
    },
    '30 seconds of repetitions',
  ],
  [
    {
      id: 'c',
      kind: 'circuit',
      rounds: 2,
      tasks: [{ exercise, amount: { kind: 'calories', calories: 8 } }],
    },
    '8 calories',
  ],
  [
    {
      id: 'd',
      kind: 'duration',
      exercise,
      execution: 'reps',
      target: { kind: 'distance', meters: 42 },
    },
    '42 meters',
  ],
];

describe('WorkoutBlockPreview', () => {
  isolateStorage();
  it.each(cases)('renders and removes a block without rebuilding it: %j', async (block, text) => {
    const original = structuredClone(block);
    const fixture = TestBed.createComponent(WorkoutBlockPreview);
    fixture.componentRef.setInput('block', Object.freeze(block));
    fixture.componentRef.setInput('index', 2);
    fixture.componentRef.setInput('exercises', builderExercises);
    const removed: string[] = [];
    fixture.componentInstance.removed.subscribe((id) => removed.push(id));
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent?.replace(/\s+/g, ' ')).toContain(text);
    expect(root.querySelector('h4')?.textContent).toContain('3.');
    root.querySelector('button')!.click();
    expect(removed).toEqual([block.id]);
    expect(block).toEqual(original);
  });
});
