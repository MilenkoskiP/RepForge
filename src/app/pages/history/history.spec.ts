import { ComponentFixture, TestBed } from '@angular/core/testing';
import { History } from './history';
import { isolateStorage, sessionFixture } from '../../shared/services/service-test-helpers';
import { workoutFixture } from '../../shared/services/service-test-helpers';
import { SessionService } from '../../shared/services/session.service';
import type { WorkoutBlock } from '../../shared/models/workout';

describe('History', () => {
  isolateStorage();
  let component: History;
  let fixture: ComponentFixture<History>;

  beforeEach(async () => {
    localStorage.setItem('repforge.sessions.v1', JSON.stringify([
      sessionFixture({ difficultyRating: 7, difficulty: 'hard', notes: 'Keep shoulders steady', results: [{
        blockId: 'reps-block', exercises: [
          { plannedExerciseId: 'planned-push', attempt: 1, reps: 10, difficultyRating: 5, difficulty: 'moderate' }
        ]
      }] }),
      sessionFixture({ id: 'older-session' })
    ]));
    await TestBed.configureTestingModule({
      imports: [History],
    }).compileComponents();

    fixture = TestBed.createComponent(History);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows numerical feedback, legacy categories and observations alongside older sessions', () => {
    const root: HTMLElement = fixture.nativeElement;
    const cards = root.querySelectorAll('.session-card');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Overall workout difficulty: 7/10');
    expect(cards[0].textContent).toContain('Exercise difficulty: 5/10');
    expect(cards[0].textContent).toContain('Overall difficulty (legacy): hard');
    expect(cards[0].textContent).toContain('Exercise difficulty (legacy): moderate');
    expect(cards[0].textContent).toContain('Observations: Keep shoulders steady');
    expect(cards[1].textContent).not.toContain('difficulty:');
  });

  it('makes new timing provenance and partial round progress inspectable without backfilling old history', () => {
    const service = TestBed.inject(SessionService);
    const before = JSON.stringify(service.sessions());
    const block: WorkoutBlock = { id: 'rounds', kind: 'amrap', mode: 'rounds', seconds: 60, tasks: [
      { exercise: { id: 'p', exerciseId: 'test-push' }, amount: { kind: 'reps', reps: 5 } }
    ] };
    service.startSession(workoutFixture([block]));
    service.recordBlockResult({ blockId: block.id, completedRounds: 0, exercises: [{ plannedExerciseId: 'p', attempt: 1, reps: 3 }] }, true);
    service.finishSession({ blockTiming: [{ blockId: block.id, timing: { kind: 'amrap', source: 'user-reported', elapsedSeconds: 60, outputComplete: true } }] });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('User-reported timing: 60 seconds');
    expect(root.textContent).toContain('Full rounds: 0; completed tasks in next round: 0; partial final task 1: 3 reps');
    expect(JSON.stringify(service.sessions().slice(1))).toBe(before);
  });
});
