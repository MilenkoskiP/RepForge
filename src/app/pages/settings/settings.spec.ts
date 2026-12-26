import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Settings } from './settings';
import { isolateStorage } from '../../shared/services/service-test-helpers';

describe('Settings', () => {
  isolateStorage();
  let component: Settings;
  let fixture: ComponentFixture<Settings>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Settings],
    }).compileComponents();

    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the validation error instead of export success and preserves invalid saved data', async () => {
    localStorage.setItem('repforge.workouts.v1', '{}');
    localStorage.setItem('unrelated', 'leave alone');
    const root = fixture.nativeElement as HTMLElement;
    const button = [...root.querySelectorAll('button')].find(control => control.textContent?.includes('Export Backup'));
    if (!button) { throw new Error('Backup export control was not rendered.'); }
    button.click();
    await fixture.whenStable();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Invalid custom workout data');
    expect(root.textContent).not.toContain('Backup download started');
    expect(localStorage.getItem('repforge.workouts.v1')).toBe('{}');
    expect(localStorage.getItem('unrelated')).toBe('leave alone');
  });
});
