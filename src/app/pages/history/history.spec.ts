import { ComponentFixture, TestBed } from '@angular/core/testing';
import { History } from './history';
import { isolateStorage, sessionFixture } from '../../shared/services/service-test-helpers';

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
});
