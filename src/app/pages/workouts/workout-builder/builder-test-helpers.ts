import { TestBed } from '@angular/core/testing';
import type { OutputEmitterRef, Type } from '@angular/core';
import type { Exercise } from '../../../shared/models/exercise';
import type { WorkoutBlock } from '../../../shared/models/workout';
import type { SimpleMethod, TaskDraft } from './builder-draft';
import { initialTaskDraft } from './builder-draft';

export const builderExercises: readonly Exercise[] = [
  {
    id: 'push-up',
    name: 'Push-Up',
    muscleGroups: [],
    equipment: [],
    trainingTypes: [],
    supportedTargets: ['reps'],
    description: '',
  },
  {
    id: 'plank',
    name: 'Plank',
    muscleGroups: [],
    equipment: [],
    trainingTypes: [],
    supportedTargets: ['hold'],
    holdPosition: 'Top position',
    description: '',
  },
  {
    id: 'dual',
    name: 'Dual target',
    muscleGroups: [],
    equipment: [],
    trainingTypes: [],
    supportedTargets: ['reps', 'hold'],
    description: '',
  },
];

interface Editor<D> {
  readonly draftChange: OutputEmitterRef<D>;
  readonly selectionChange: OutputEmitterRef<TaskDraft>;
  readonly errorChange: OutputEmitterRef<string>;
  readonly blockAdded: OutputEmitterRef<WorkoutBlock>;
}

// A small test host: outputs go back through inputs, as they do in WorkoutBuilder.
export async function mountEditor<D>(
  component: Type<Editor<D>>,
  initialDraft: D,
  method?: SimpleMethod,
) {
  await TestBed.configureTestingModule({ imports: [component] }).compileComponents();
  const fixture = TestBed.createComponent(component);
  let draft = initialDraft;
  let selection = initialTaskDraft();
  let error = '';
  const blocks: WorkoutBlock[] = [];
  fixture.componentRef.setInput('draft', draft);
  fixture.componentRef.setInput('selection', selection);
  fixture.componentRef.setInput('exercises', builderExercises);
  if (method) {
    fixture.componentRef.setInput('method', method);
  }
  fixture.componentInstance.draftChange.subscribe((value) => {
    draft = value;
    fixture.componentRef.setInput('draft', value);
  });
  fixture.componentInstance.selectionChange.subscribe((value) => {
    selection = value;
    fixture.componentRef.setInput('selection', value);
  });
  fixture.componentInstance.errorChange.subscribe((value) => {
    error = value;
    fixture.componentRef.setInput('error', value);
  });
  fixture.componentInstance.blockAdded.subscribe((value) => blocks.push(value));
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  function element<T extends HTMLElement = HTMLElement>(selector: string): T {
    const found = root.querySelector<T>(selector);
    if (!found) {
      throw new Error(`Missing ${selector}`);
    }
    return found;
  }
  function enter(selector: string, value: string): void {
    const field = element<HTMLInputElement>(selector);
    field.value = value;
    field.dispatchEvent(
      new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
    );
    fixture.detectChanges();
  }
  function click(text: string): void {
    const button = [...root.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === text,
    );
    if (!button) {
      throw new Error(`Missing button ${text}`);
    }
    button.click();
    fixture.detectChanges();
  }
  function pick(name = 'Push-Up'): void {
    element('#builder-exercise').dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    click(name);
  }
  return {
    fixture,
    root,
    element,
    enter,
    click,
    pick,
    blocks,
    draft: () => draft,
    selection: () => selection,
    error: () => error,
  };
}
