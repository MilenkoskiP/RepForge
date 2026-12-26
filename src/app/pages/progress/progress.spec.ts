import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, type WritableSignal } from '@angular/core';
import { vi } from 'vitest';
import { Progress } from './progress';
import type { Exercise } from '../../shared/models/exercise';
import type { Workout, WorkoutBlock } from '../../shared/models/workout';
import type { BlockResult, WorkoutSession } from '../../shared/models/session';
import type { ProgressionTrack } from '../../shared/models/progression';
import { DataService } from '../../shared/services/data.service';
import { SessionService } from '../../shared/services/session.service';
import { ProgressionService } from '../../shared/services/progression.service';
import { RecommendationService } from '../../shared/services/recommendation.service';
import { isolateStorage, repsBlock, workoutFixture } from '../../shared/services/service-test-helpers';

describe('Progress', () => {
  isolateStorage();
  let component: Progress;
  let fixture: ComponentFixture<Progress>;
  const exercise: Exercise = {
    id: 'test-push', name: 'Synthetic Push-up', description: '', muscleGroups: [],
    equipment: [], trainingTypes: ['strength'], supportedTargets: ['reps', 'hold']
  };
  let workouts: WritableSignal<readonly Workout[]>;
  let loading: WritableSignal<boolean>;
  let error: WritableSignal<string | null>;
  let progressions: WritableSignal<readonly ProgressionTrack[]>;

  beforeEach(async () => {
    workouts = signal<readonly Workout[]>([workoutFixture()]);
    loading = signal(false);
    error = signal<string | null>(null);
    progressions = signal<readonly ProgressionTrack[]>([]);
    await TestBed.configureTestingModule({
      imports: [Progress],
      providers: [{ provide: DataService, useValue: {
        workouts, loading, error, progressions, exercises: signal<readonly Exercise[]>([
          exercise, { ...exercise, id: 'other-move', name: 'Other Exercise' }
        ])
      } }]
    }).compileComponents();
  });

  async function render(sessions: readonly WorkoutSession[] = []): Promise<void> {
    localStorage.setItem('repforge.sessions.v1', JSON.stringify(sessions));
    fixture = TestBed.createComponent(Progress);
    component = fixture.componentInstance;
    await fixture.whenStable();
  }

  function root(): HTMLElement { return fixture.nativeElement; }
  function cards(): HTMLElement[] { return [...root().querySelectorAll<HTMLElement>('.recommendation-card')]; }
  function why(card = cards()[0]): string { return card.querySelector('.recommendation-explanation')?.textContent ?? ''; }
  async function update(): Promise<void> { fixture.detectChanges(); await fixture.whenStable(); }
  function makeWorkout(id: string): Workout { return { ...workoutFixture(), id, name: `${id} workout` }; }
  function sessionsFor(workout: Workout, rating = 3, reps = 10, results?: readonly BlockResult[]): readonly WorkoutSession[] {
    return [1, 2].map(day => ({
      id: `${workout.id}-${day}`, plannedWorkout: workout, status: 'completed',
      startedAt: `2026-12-0${day}T10:00:00.000Z`, finishedAt: `2026-12-0${day}T10:10:00.000Z`,
      results: results ?? [{ blockId: repsBlock.id, exercises: [1, 2].map(attempt => ({
        plannedExerciseId: repsBlock.exercise.id, attempt, reps, difficultyRating: rating
      })) }]
    }));
  }

  it('should create', async () => {
    await render();
    expect(component).toBeTruthy();
  });

  it('renders all four real algorithm outcomes and one group rating per session', async () => {
    const definitions = ['Increase', 'Maintain', 'Reduce', 'Insufficient'].map(makeWorkout);
    workouts.set(definitions);
    await render([
      ...sessionsFor(definitions[0], 3), ...sessionsFor(definitions[1], 5),
      ...sessionsFor(definitions[2], 9, 9), ...sessionsFor(definitions[3]).slice(0, 1)
    ]);
    expect(cards().map(card => card.dataset['outcome'])).toEqual(['increase', 'maintain', 'reduce', 'insufficient-information']);
    expect(cards()[0].querySelector('.recommendation-outcome')?.classList.contains('increase')).toBe(true);
    expect(cards()[2].querySelector('.recommendation-outcome')?.classList.contains('reduce')).toBe(true);
    expect(cards()[1].querySelector('.recommendation-outcome')?.textContent).toContain('Maintain');
    expect(cards()[3].querySelector('.recommendation-outcome')?.textContent).toContain('Insufficient information');
    expect(cards()[0].textContent).toContain('Synthetic Push-up');
    expect(cards()[0].textContent).toContain('Repetitions');
    expect(cards()[0].textContent).toContain('2 sets × 10 reps');
    expect(cards()[0].textContent).toContain('11 reps per set');
    expect(cards()[2].textContent).toContain('9 reps per set');
    expect(cards()[0].querySelector('.suggested-target')?.textContent).toBe('11 reps per set');
    expect(cards()[2].querySelector('.suggested-target')?.textContent).toBe('9 reps per set');
    expect(cards()[1].querySelector('.suggested-target')).toBeNull();
    expect(cards()[3].querySelector('.suggested-target')).toBeNull();
    expect(cards()[0].querySelector('.recommendation-targets dd')?.classList.contains('suggested-target')).toBe(false);
    expect(cards()[0].querySelectorAll('.exercise-difficulty')).toHaveLength(2);
    expect(cards()[0].querySelectorAll('.recorded-attempts li')).toHaveLength(4);
    expect(cards()[0].querySelectorAll('time')).toHaveLength(2);
    expect(cards()[0].querySelector('time')?.getAttribute('datetime')).toBe('2026-12-01T10:10:00.000Z');
    expect(cards()[3].textContent).toContain('No session available');
    expect(root().querySelector('.recommendations-section')?.textContent).toContain('Advisory');
    expect(root().querySelectorAll('.recommendations-section button, .recommendations-section input')).toHaveLength(0);
  });

  it('offers planned unrecorded exercises and shows honest insufficient-information evidence', async () => {
    await render();
    expect(root().querySelector('#performance-exercise')).not.toBeNull();
    expect(root().querySelector('.performance-empty')?.textContent).toContain('No exercise performance recorded');
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(cards()[0].textContent).toContain('Two comparable completed sessions');
    expect(cards()[0].querySelectorAll('time, .exercise-difficulty, .recorded-attempts')).toHaveLength(0);
    expect(cards()[0].textContent).not.toContain('Suggested target');
    expect(why()).not.toContain('Previous session:');
    expect(why()).not.toContain('Latest session:');
  });

  it('uses the existing exercise selection across workouts without counting planned-only options as recorded', async () => {
    const other = { ...makeWorkout('Other'), blocks: [{ ...repsBlock, exercise: { ...repsBlock.exercise, exerciseId: 'other-move' } }] };
    workouts.set([makeWorkout('Recorded'), other]);
    await render(sessionsFor(makeWorkout('Recorded')));
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('Recorded workout');
    expect(root().querySelector('.performance-stat strong')?.textContent?.trim()).toBe('1');
    const select = root().querySelector<HTMLSelectElement>('#performance-exercise');
    if (!select) { throw new Error('Missing exercise selector'); }
    select.value = 'other-move'; select.dispatchEvent(new Event('change'));
    await update();
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('Other workout');
    expect(cards()[0].textContent).not.toContain('Recorded workout');
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(localStorage.getItem('repforge.progress-selection.v1')).toBe('other-move');
  });

  it('keeps repeated exercises in different blocks and work/recovery groups independent', async () => {
    const interval: WorkoutBlock = { id: 'interval', kind: 'interval', rounds: 1, stations: [{
      work: { exercise: { ...repsBlock.exercise, id: 'work' }, amount: { kind: 'reps', reps: 10 } },
      recovery: { kind: 'active', task: { exercise: { ...repsBlock.exercise, id: 'recovery' }, amount: { kind: 'time', seconds: 20 } } }
    }] };
    const workout = { ...makeWorkout('Groups'), blocks: [repsBlock, interval] };
    workouts.set([workout]);
    const results: readonly BlockResult[] = [
      { blockId: repsBlock.id, exercises: [1, 2].map(attempt => ({ plannedExerciseId: repsBlock.exercise.id, attempt, reps: 10, difficultyRating: 3 })) },
      { blockId: interval.id, exercises: [
        { plannedExerciseId: 'work', attempt: 1, reps: 9, difficultyRating: 9 },
        { plannedExerciseId: 'recovery', attempt: 2, seconds: 20, difficultyRating: 5 }
      ] }
    ];
    await render(sessionsFor(workout, 3, 10, results));
    expect(cards().map(card => card.dataset['outcome'])).toEqual(['increase', 'reduce', 'maintain']);
    expect(cards().map(card => card.querySelector('.recommendation-group')?.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['Block 1 · Work', 'Block 2 · Work', 'Block 2 · Active recovery']);
    expect(cards()[2].textContent).toContain('20 sec');
    expect(cards()[2].querySelector('.exercise-difficulty')?.textContent).toBe('5/10');
    expect(cards()[1].querySelector('.exercise-difficulty')?.textContent).toBe('9/10');
  });

  it('updates after history removal, a new completed session and a current target change', async () => {
    const workout = workoutFixture();
    await render(sessionsFor(workout));
    const history = TestBed.inject(SessionService);
    expect(cards()[0].dataset['outcome']).toBe('increase');
    expect(history.deleteSession(`${workout.id}-2`)).toBe(true);
    await update();
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(history.startSession(workout)).toBe(true);
    expect(history.recordBlockResult({ blockId: repsBlock.id, exercises: [1, 2].map(attempt => ({
      plannedExerciseId: repsBlock.exercise.id, attempt, reps: 10
    })) }, true)).toBe(true);
    expect(history.finishSession({ exercises: [{ blockId: repsBlock.id, plannedExerciseId: repsBlock.exercise.id, difficultyRating: 3 }] })).not.toBeNull();
    await update();
    expect(cards()[0].dataset['outcome']).toBe('increase');
    const savedHistory = localStorage.getItem('repforge.sessions.v1');
    workouts.set([{ ...workout, blocks: [{ ...repsBlock, reps: 11 }] }]);
    await update();
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(cards()[0].textContent).toContain('2 sets × 11 reps');
    expect(cards()[0].textContent).toContain('Not comparable with the current workout');
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(savedHistory);
  });

  it('handles loading, source errors and recovery before showing recommendation data', async () => {
    loading.set(true);
    await render();
    expect(root().querySelector('.recommendations-section [role="status"]')?.textContent).toContain('Loading');
    expect(root().querySelector('.recommendations-section')?.getAttribute('aria-busy')).toBe('true');
    expect(cards()).toHaveLength(0);
    loading.set(false); error.set('Dataset unavailable'); await update();
    expect(root().querySelector('.recommendations-section [role="alert"]')?.textContent).toContain('Dataset unavailable');
    expect(cards()).toHaveLength(0);
    error.set(null); await update();
    expect(cards()).toHaveLength(1);
  });

  it('handles no available exercises', async () => {
    workouts.set([]);
    await render();
    expect(root().querySelector('.recommendation-empty')?.textContent).toContain('No exercises available');
  });

  it('keeps historical performance available when the exercise is absent from current workouts', async () => {
    workouts.set([]);
    await render(sessionsFor(workoutFixture()));
    expect(root().querySelector('.recommendation-empty')?.textContent).toContain('No current workout includes this exercise');
    expect(root().querySelector('app-performance-history')).not.toBeNull();
  });

  it('shows a history source error without inventing an empty reliable history', async () => {
    localStorage.setItem('repforge.sessions.v1', 'malformed');
    fixture = TestBed.createComponent(Progress);
    await fixture.whenStable();
    expect(root().querySelector('.recommendations-section [role="alert"]')?.textContent).toContain('Saved workout sessions could not be loaded');
    expect(cards()).toHaveLength(0);
    expect(localStorage.getItem('repforge.sessions.v1')).toBe('malformed');
  });

  it('shows unrated exercise evidence without substituting overall or legacy difficulty', async () => {
    const sessions = sessionsFor(workoutFixture()).map(session => ({
      ...session, difficultyRating: 3, difficulty: 'easy' as const,
      results: session.results.map(block => ({ ...block, exercises: block.exercises.map(result => ({ ...result, difficultyRating: undefined, difficulty: 'easy' as const })) }))
    }));
    await render(sessions);
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect([...cards()[0].querySelectorAll('.exercise-difficulty')].map(item => item.textContent)).toEqual(['Unrated', 'Unrated']);
    expect(cards()[0].textContent).toContain('Exercise difficulty feedback is missing');
    expect(why().match(/Exercise difficulty feedback is missing/g)).toHaveLength(1);
    expect(cards()[0].querySelector('.recommendation-explanation')?.textContent).toContain('Previous and latest sessions');
  });

  it('preserves zero measurements and displays conflicting group feedback as unreliable', async () => {
    const sessions = sessionsFor(workoutFixture(), 9, 0).map(session => ({ ...session, results: session.results.map(block => ({
      ...block, exercises: block.exercises.map((result, index) => ({ ...result, difficultyRating: index === 0 ? 9 : 10 }))
    })) }));
    await render(sessions);
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(cards()[0].textContent).toContain('Attempt 1: 0 reps');
    expect(cards()[0].textContent).toContain('Conflicting ratings: 9, 10');
    expect(cards()[0].textContent).toContain('exercise difficulty ratings conflict');
    expect(cards()[0].querySelectorAll('.exercise-difficulty.unreliable-data')).toHaveLength(2);
    expect(cards()[0].textContent).not.toContain('Suggested target');
  });

  it('shows a latest partial session and its explanation instead of an older favorable decision', async () => {
    const sessions = sessionsFor(workoutFixture()).map((session, index) => index === 1 ? { ...session, status: 'partial' as const } : session);
    await render(sessions);
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(cards()[0].querySelectorAll('.recommendation-session')[1].textContent).toContain('Partial');
    expect(cards()[0].querySelector('.recommendation-session-status.completed')?.textContent).toBe('Completed');
    expect(cards()[0].querySelector('.recommendation-session-status.partial')?.textContent).toBe('Partial');
    expect(root().querySelector('.exercise-history .history-status.completed')?.textContent?.trim()).toBe('Completed');
    expect(root().querySelector('.exercise-history .history-status.partial')?.textContent?.trim()).toBe('Partial');
    expect(cards()[0].textContent).toContain('only partially completed');
  });

  it('keeps ambiguous legacy duplicate groups visible with insufficient-information explanations', async () => {
    const task = { exercise: repsBlock.exercise, amount: { kind: 'reps' as const, reps: 10 } };
    const block: WorkoutBlock = { id: 'legacy', kind: 'circuit', rounds: 1, tasks: [task, task] };
    const workout = { ...workoutFixture(), blocks: [block] };
    workouts.set([workout]);
    await render(sessionsFor(workout, 3, 10, [{ blockId: block.id, exercises: [1, 2].map(attempt => ({
      plannedExerciseId: repsBlock.exercise.id, attempt, reps: 10, difficultyRating: 3
    })) }]));
    expect(cards()).toHaveLength(2);
    expect(cards().every(card => card.dataset['outcome'] === 'insufficient-information')).toBe(true);
    expect(cards()[0].textContent).toContain('cannot be associated uniquely');
  });

  it('renders supported method labels and honest unsupported timing explanations', async () => {
    const exercise = repsBlock.exercise;
    const task = { exercise, amount: { kind: 'reps' as const, reps: 10 } };
    const blocks: readonly WorkoutBlock[] = [
      repsBlock, { id: 'hold', kind: 'hold', exercise, sets: 1, seconds: 20 },
      { id: 'emom', kind: 'emom', minutes: 1, minutePattern: [{ tasks: [task] }] },
      { id: 'rounds', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [task] },
      { id: 'output', kind: 'amrap', mode: 'max-output', seconds: 60, exercise, metric: 'calories' },
      { id: 'sets', kind: 'amrap', mode: 'max-reps-sets', exercise, sets: 1 },
      { id: 'circuit', kind: 'circuit', rounds: 1, tasks: [task] },
      { id: 'duration', kind: 'duration', exercise, target: { kind: 'distance', meters: 100 } }
    ];
    const workout = { ...workoutFixture(), blocks };
    workouts.set([workout]);
    await render(sessionsFor(workout, 3, 10, blocks.map(block => ({ blockId: block.id, exercises: [{
      plannedExerciseId: exercise.id, attempt: 1, reps: 10, seconds: 20, calories: 5, distanceMeters: 100, difficultyRating: 3
    }] }))));
    const text = root().querySelector('.recommendations-section')?.textContent ?? '';
    for (const label of ['Repetitions', 'Isometric Hold', 'EMOM', 'AMRAP - Maximum Rounds', 'AMRAP - Maximum Output',
      'AMRAP - Maximum Repetitions per Set', 'Circuit Training', 'Duration Training']) { expect(text).toContain(label); }
    for (const card of cards().slice(2, 5)) {
      expect(card.dataset['outcome']).toBe('insufficient-information');
      expect(card.textContent).not.toContain('Suggested target');
    }
    expect(text).toContain('EMOM timing is unverified');
    expect(text).toContain('Elapsed AMRAP time is unverified');
    expect(text).toContain('2 sets · maximum repetitions per set');
  });

  it('never writes recommendations or unlocks skills while viewing and changing selection', async () => {
    await render(sessionsFor(workoutFixture()));
    const historyBefore = localStorage.getItem('repforge.sessions.v1');
    const writes = vi.spyOn(localStorage, 'setItem');
    const progression = TestBed.inject(ProgressionService);
    await update();
    const buttons = [...root().querySelectorAll<HTMLButtonElement>('.progress-nav-button')];
    buttons[1].click(); await update();
    expect(root().querySelector('.skills-section')).not.toBeNull();
    expect(root().querySelector('.recommendations-section')).toBeNull();
    buttons[0].click(); await update();
    expect(cards()[0].dataset['outcome']).toBe('increase');
    expect(progression.completedLevelIds().size).toBe(0);
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(historyBefore);
    expect(writes).not.toHaveBeenCalled();
  });

  it('preserves manual skill recording through the existing keyboard control', async () => {
    progressions.set([{ id: 'skill', name: 'Synthetic Skill', description: '', levels: [
      { id: 'level-1', exerciseId: exercise.id, requirement: { kind: 'reps', reps: 5 } },
      { id: 'level-2', exerciseId: exercise.id, requirement: { kind: 'reps', reps: 10 } }
    ] }]);
    await render(sessionsFor(workoutFixture()));
    const progression = TestBed.inject(ProgressionService);
    expect(progression.completedLevelIds().size).toBe(0);
    root().querySelectorAll<HTMLButtonElement>('.progress-nav-button')[1].click();
    await update();
    const input = root().querySelector<HTMLInputElement>('#skill-result');
    if (!input) { throw new Error('Missing manual progression input'); }
    input.value = '5';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await update();
    expect(progression.completedLevelIds().has('level-1')).toBe(true);
    expect(progression.completedLevelIds().has('level-2')).toBe(false);
    expect(root().querySelector('.challenge')?.textContent).toContain('10 repetitions');
    root().querySelectorAll<HTMLButtonElement>('.progress-nav-button')[0].click();
    await update();
    expect(cards()[0].dataset['outcome']).toBe('increase');
  });

  it('shows a concise why heading without raw session IDs, ISO dates or repeated evidence', async () => {
    const sessions = sessionsFor(workoutFixture()).map((session, index) => ({
      ...session, id: index === 0 ? '11111111-1111-4111-8111-111111111111' : '22222222-2222-4222-8222-222222222222'
    }));
    await render(sessions);
    const explanation = cards()[0].querySelector('.recommendation-explanation');
    expect(explanation?.querySelector('h5')?.textContent).toBe('Why this recommendation?');
    expect(explanation?.querySelector('p')?.textContent).toBe('Both sessions met every planned target and felt easy.');
    for (const session of sessions) {
      expect(why()).not.toContain(session.id);
      expect(why()).not.toContain(session.finishedAt);
    }
    expect(why()).not.toMatch(/attempt|Suggested next target|3\/10/i);
    expect(cards()[0].querySelectorAll('time')).toHaveLength(2);
    expect(cards()[0].querySelector('time')?.textContent).toContain('Dec 2026');
    expect(cards()[0].querySelector('time')?.getAttribute('datetime')).toBe(sessions[0].finishedAt);
    expect(cards()[0].textContent).toContain('11 reps per set');
  });

  it.each(['completed', 'partial'] as const)('marks incompatible historical sessions as not comparable and preserves %s status', async status => {
    const sessions = sessionsFor(workoutFixture()).map((session, index) => index === 1 ? { ...session, status } : session);
    const current = { ...workoutFixture(), blocks: [{ ...repsBlock, id: 'changed-block', reps: 12,
      exercise: { ...repsBlock.exercise, id: 'changed-planned-exercise' } }] };
    workouts.set([current]);
    await render(sessions);
    const stored = localStorage.getItem('repforge.sessions.v1');
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    const panels = [...cards()[0].querySelectorAll('.recommendation-session')];
    for (const panel of panels) {
      expect(panel.textContent).toContain('Not comparable with the current workout');
      expect(panel.textContent).toContain('remain available in History');
      expect(panel.textContent).not.toMatch(/Unrated|No recorded performance|No measurement recorded/);
      expect(panel.querySelectorAll('.exercise-difficulty, .recorded-attempts')).toHaveLength(0);
    }
    expect(panels[1].textContent).toContain(status === 'partial' ? 'Partial' : 'Completed');
    expect(cards()[0].querySelectorAll('time')).toHaveLength(2);
    expect(why().match(/Not comparable with the current workout/g)).toHaveLength(1);
    expect(why()).not.toMatch(/feedback is missing|required attempts are missing|cannot be associated/);
    expect(why().includes('partially completed')).toBe(status === 'partial');
    for (const session of sessions) {
      expect(why()).not.toContain(session.id);
      expect(why()).not.toContain(session.finishedAt);
    }
    // The presentation must not repair/reassociate records or change the engine's reasons.
    const raw = TestBed.inject(RecommendationService).recommendations()[0];
    expect(raw.reasons.some(reason => reason.code === 'missing-rating')).toBe(true);
    expect(root().querySelector('.exercise-history')?.textContent).toContain('10 reps');
    await update();
    expect(localStorage.getItem('repforge.sessions.v1')).toBe(stored);
    expect(TestBed.inject(SessionService).sessions()[0].plannedWorkout.blocks[0].id).toBe(repsBlock.id);
  });

  it('distinguishes an incompatible previous session from genuinely unrated current evidence', async () => {
    const currentBlock = { ...repsBlock, id: 'new-block', exercise: { ...repsBlock.exercise, id: 'new-planned-id' } };
    const current = { ...workoutFixture(), blocks: [currentBlock] };
    const latest = sessionsFor(current, 3, 10, [{ blockId: currentBlock.id, exercises: [1, 2].map(attempt => ({
      plannedExerciseId: currentBlock.exercise.id, attempt, reps: 10
    })) }])[1];
    workouts.set([current]);
    await render([sessionsFor(workoutFixture())[0], latest]);
    const panels = [...cards()[0].querySelectorAll('.recommendation-session')];
    expect(panels[0].textContent).toContain('Not comparable with the current workout');
    expect(panels[0].textContent).not.toContain('Unrated');
    expect(panels[1].querySelector('.exercise-difficulty')?.textContent).toBe('Unrated');
    expect(panels[1].textContent).toContain('Attempt 1: 10 reps');
    expect(why()).toContain('Previous session: Not comparable');
    expect(why()).toContain('Latest session: Exercise difficulty feedback is missing');
    expect(why()).not.toContain('Previous session: Exercise difficulty feedback is missing');
  });

  it('keeps different missing-attempt and missing-metric reasons instead of deduplicating by code', async () => {
    const sessions = sessionsFor(workoutFixture()).map((session, index) => ({ ...session, results: [{ blockId: repsBlock.id,
      exercises: index === 0 ? [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, reps: 10, difficultyRating: 3 }]
        : [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, reps: 10, difficultyRating: 3 },
          { plannedExerciseId: repsBlock.exercise.id, attempt: 2, seconds: 10, difficultyRating: 3 }]
    }] }));
    await render(sessions);
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(cards()[0].querySelectorAll('.recommendation-explanation li')).toHaveLength(2);
    expect(why()).toContain('Previous session: Required attempts are missing (1 recorded, 2 required)');
    expect(why()).toContain('Latest session: A required repetition measurement is missing');
    expect(cards()[0].querySelectorAll('.recorded-attempts')).toHaveLength(2);
  });

  it.each([
    { output: [11, 10], before: [10, 10], rating: 3, outcome: 'increase', phrase: 'every set, and both sessions felt easy' },
    { output: [20, 9], before: [10, 10], rating: 9, outcome: 'reduce', phrase: 'set 2 declined by at least 10%' },
    { output: [0, 0], before: [0, 0], rating: 3, outcome: 'maintain', phrase: 'Both sessions measured zero repetitions' }
  ])('preserves the method-specific $outcome explanation without repeating per-set evidence', async testCase => {
    const block: WorkoutBlock = { id: 'open', kind: 'amrap', mode: 'max-reps-sets', exercise: repsBlock.exercise, sets: 2 };
    const workout = { ...workoutFixture(), blocks: [block] };
    workouts.set([workout]);
    const sessions = sessionsFor(workout, 3, 10, []).map((session, index) => ({ ...session, results: [{ blockId: block.id,
      exercises: (index === 0 ? testCase.before : testCase.output).map((reps, set) => ({
        plannedExerciseId: repsBlock.exercise.id, attempt: set + 1, reps, difficultyRating: testCase.rating
      }))
    }] }));
    await render(sessions);
    expect(cards()[0].dataset['outcome']).toBe(testCase.outcome);
    expect(why()).toContain(testCase.phrase);
    expect(why()).not.toMatch(/attempt|Suggested next target|\(10 to 9 reps\)/i);
    if (testCase.outcome === 'increase') { expect(why()).toContain('Changing the set count'); }
    if (testCase.outcome === 'maintain') { expect(why()).toContain('zero previous output cannot establish a percentage decline'); }
  });

  it('retains the positive-minimum limitation when measured misses produce maintain', async () => {
    const workout = { ...workoutFixture(), blocks: [{ ...repsBlock, reps: 1 }] };
    workouts.set([workout]);
    await render(sessionsFor(workout, 9, 0));
    expect(cards()[0].dataset['outcome']).toBe('maintain');
    expect(why()).toContain('cannot validly decrease');
    expect(cards()[0].textContent).not.toContain('Suggested target');
  });

  it('displays a distinct time-limit proposal, configured output units, timing source and baseline change', async () => {
    const block: WorkoutBlock = { id: 'timed', kind: 'amrap', mode: 'max-output', seconds: 60, metric: 'distance', exercise: repsBlock.exercise };
    const workout = workoutFixture([block]);
    workouts.set([workout]);
    await render(sessionsFor(workout, 3, 10, [{ blockId: block.id,
      timing: { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true },
      exercises: [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, distanceMeters: 12.5, difficultyRating: 3 }]
    }]));
    const card = cards()[0];
    expect(card.dataset['outcome']).toBe('increase');
    expect(card.textContent).toContain('Suggested time limit');
    expect(card.querySelector('.suggested-target')?.textContent).toBe('65 seconds · keep maximum distance output');
    expect(card.querySelectorAll('.timing-evidence')).toHaveLength(2);
    expect(card.textContent).toContain('User-reported timing: 60 seconds');
    expect(card.textContent).toContain('Maximum distance output: 12.5');
    expect(why()).toContain('Changing the time limit means building a new set of comparable sessions');
    expect(why()).not.toContain('Suggested next target');
    expect(card.textContent).not.toContain('unmeasured');
  });

  it('shows full rounds, completed tasks and final partial output while keeping AMRAP targets open', async () => {
    const block: WorkoutBlock = { id: 'rounds', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [
      { exercise: repsBlock.exercise, amount: { kind: 'reps', reps: 5 } },
      { exercise: { id: 'hold', exerciseId: 'other-move' }, amount: { kind: 'time', seconds: 20 } }
    ] };
    const workout = workoutFixture([block]);
    workouts.set([workout]);
    await render(sessionsFor(workout, 3, 5, [{ blockId: block.id, completedRounds: 0,
      timing: { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true },
      exercises: [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, reps: 5, difficultyRating: 3 },
        { plannedExerciseId: 'hold', attempt: 2, seconds: 8, difficultyRating: 3 }]
    }]));
    const selector = root().querySelector<HTMLSelectElement>('#performance-exercise')!;
    selector.value = 'test-push';
    selector.dispatchEvent(new Event('change'));
    await update();
    expect(cards()[0].dataset['outcome']).toBe('increase');
    expect(cards()[0].textContent).toContain('6 reps per round');
    expect(cards()[0].querySelector('.round-progress')?.textContent).toContain('Full rounds: 0; completed tasks in next round: 1; partial final task 2: 8 sec');
  });

  it('distinguishes a reported No from missing EMOM timing feedback', async () => {
    const block: WorkoutBlock = { id: 'emom', kind: 'emom', minutes: 1, minutePattern: [{ tasks: [{ exercise: repsBlock.exercise, amount: { kind: 'reps', reps: 10 } }] }] };
    const workout = workoutFixture([block]);
    workouts.set([workout]);
    await render(sessionsFor(workout, 3, 10, [{ blockId: block.id,
      timing: { kind: 'emom', source: 'user-reported', allScheduledMinutesFollowed: false },
      exercises: [{ plannedExerciseId: repsBlock.exercise.id, attempt: 1, reps: 10, difficultyRating: 3 }]
    }]));
    expect(cards()[0].dataset['outcome']).toBe('insufficient-information');
    expect(cards()[0].textContent).toContain('all scheduled minutes followed — No');
    expect(why()).toContain('scheduled minutes were not all followed');
    expect(why()).not.toContain('missing');
  });
});
