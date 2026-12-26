import { Component, signal, type Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { DataService } from './shared/services/data.service';
import { isolateStorage } from './shared/services/service-test-helpers';

@Component({ template: '<h2>Draft page</h2><label for="draft">Draft</label><input id="draft">' })
class DraftPage {}

@Component({ template: '<h2>Loaded page</h2>' })
class LoadedPage {}

function deferredPage() {
  let resolve!: (component: Type<unknown>) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<Type<unknown>>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('Application navigation recovery', () => {
  isolateStorage();
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;
  let exercises: ReturnType<typeof deferredPage>;
  let progress: ReturnType<typeof deferredPage>;
  let loadExercises: () => Promise<Type<unknown>>;
  let loadProgress: () => Promise<Type<unknown>>;
  const catalogLoading = signal(false);
  const catalogError = signal<string | null>(null);
  const loadData = vi.fn();

  beforeEach(async () => {
    catalogLoading.set(false);
    catalogError.set(null);
    loadData.mockClear();
    exercises = deferredPage();
    progress = deferredPage();
    loadExercises = vi.fn(() => exercises.promise);
    loadProgress = vi.fn(() => progress.promise);
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...appConfig.providers,
        { provide: DataService, useValue: {
          loading: catalogLoading, error: catalogError, loadData
        } }
      ]
    }).compileComponents();
    router = TestBed.inject(Router);
    router.resetConfig([
      { path: '', component: LoadedPage, pathMatch: 'full' },
      { path: 'workouts', component: DraftPage },
      { path: 'exercises', loadComponent: loadExercises },
      { path: 'progress', loadComponent: loadProgress },
      { path: 'history', component: LoadedPage },
      { path: 'settings', component: LoadedPage, canActivate: [() => false] },
      { path: 'planner', component: LoadedPage, canActivate: [() => router.parseUrl('/history')] },
      { path: 'legacy', redirectTo: 'history' }
    ]);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  async function openDraft(): Promise<HTMLInputElement> {
    await router.navigateByUrl('/workouts');
    await fixture.whenStable();
    const input = root.querySelector<HTMLInputElement>('#draft');
    if (!input) { throw new Error('Draft page was not rendered.'); }
    input.value = 'Keep this unfinished work';
    return input;
  }

  async function failNavigation(): Promise<void> {
    const navigation = router.navigateByUrl('/exercises');
    await vi.waitFor(() => expect(loadExercises).toHaveBeenCalledOnce());
    exercises.reject(new Error('Synthetic lazy chunk download failed'));
    expect(await navigation).toBe(false);
    await fixture.whenStable();
  }

  function recoveryButton(): HTMLButtonElement {
    const button = root.querySelector<HTMLButtonElement>('.navigation-error button');
    if (!button) { throw new Error('Recovery button was not rendered.'); }
    return button;
  }

  it('announces a pending lazy page without replacing the current draft, then clears loading on completion', async () => {
    const draft = await openDraft();
    const navigation = router.navigateByUrl('/exercises');
    await vi.waitFor(() => expect(loadExercises).toHaveBeenCalledOnce());
    fixture.detectChanges();
    expect(root.querySelector('.navigation-status[role="status"]')?.textContent).toContain('Loading page');
    expect(root.querySelector('main')?.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelector('#draft')).toBe(draft);
    expect(draft.value).toBe('Keep this unfinished work');
    exercises.resolve(LoadedPage);
    expect(await navigation).toBe(true);
    await fixture.whenStable();
    expect(root.querySelector('.navigation-status')).toBeNull();
    expect(root.querySelector('.navigation-error')).toBeNull();
    expect(root.querySelector('main')?.getAttribute('aria-busy')).toBe('false');
    expect(root.textContent).toContain('Loaded page');
  });

  it('shows a readable error and recovers focus on the same page without replacing a draft or writing storage', async () => {
    const draft = await openDraft();
    localStorage.setItem('synthetic-sentinel', 'unchanged');
    const write = vi.spyOn(localStorage, 'setItem');
    const remove = vi.spyOn(localStorage, 'removeItem');
    const clear = vi.spyOn(localStorage, 'clear');
    await failNavigation();
    expect(root.querySelector('.navigation-status')).toBeNull();
    expect(root.querySelector('.navigation-error [role="alert"]')?.textContent).toContain('could not be loaded');
    expect(root.textContent).not.toContain('Synthetic lazy chunk');
    expect(root.querySelector('main')?.getAttribute('aria-busy')).toBe('false');
    expect(router.url).toBe('/workouts');
    const main = root.querySelector('main')!;
    const focus = vi.spyOn(main, 'focus');
    const navigate = vi.spyOn(router, 'navigateByUrl');
    expect(recoveryButton().textContent).toContain('Continue on current page');
    recoveryButton().click();
    await fixture.whenStable();
    expect(focus).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
    expect(root.querySelector('.navigation-error')).toBeNull();
    expect(root.querySelector('#draft')).toBe(draft);
    expect(draft.value).toBe('Keep this unfinished work');
    expect(localStorage.getItem('synthetic-sentinel')).toBe('unchanged');
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('offers Dashboard recovery when the first lazy navigation fails without a previous page', async () => {
    await failNavigation();
    expect(root.textContent).not.toContain('Your current page and unsaved work');
    expect(recoveryButton().textContent).toContain('Open Dashboard');
    recoveryButton().click();
    await fixture.whenStable();
    expect(router.url).toBe('/');
    expect(root.textContent).toContain('Loaded page');
    expect(root.querySelector('.navigation-error')).toBeNull();
  });

  it('clears a failed navigation when another page opens normally', async () => {
    await openDraft();
    await failNavigation();
    expect(await router.navigateByUrl('/history')).toBe(true);
    await fixture.whenStable();
    expect(router.url).toBe('/history');
    expect(root.querySelector('.navigation-error')).toBeNull();
    expect(root.querySelector('.navigation-status')).toBeNull();
  });

  it('does not treat a guard cancellation as a load failure or replace existing work', async () => {
    const draft = await openDraft();
    expect(await router.navigateByUrl('/settings')).toBe(false);
    await fixture.whenStable();
    expect(router.url).toBe('/workouts');
    expect(root.querySelector('#draft')).toBe(draft);
    expect(root.querySelector('.navigation-error')).toBeNull();
    expect(root.querySelector('.navigation-status')).toBeNull();
    expect(root.querySelector('main')?.getAttribute('aria-busy')).toBe('false');
  });

  it.each(['/planner', '/legacy'])('completes redirect %s without a false error or stuck loading', async url => {
    await openDraft();
    expect(await router.navigateByUrl(url)).toBe(true);
    await fixture.whenStable();
    expect(router.url).toBe('/history');
    expect(root.querySelector('.navigation-error')).toBeNull();
    expect(root.querySelector('.navigation-status')).toBeNull();
    expect(root.querySelector('main')?.getAttribute('aria-busy')).toBe('false');
  });

  it('clears an error on a skipped navigation to the already active page', async () => {
    const draft = await openDraft();
    await failNavigation();
    expect(await router.navigateByUrl('/workouts')).toBe(false);
    await fixture.whenStable();
    expect(root.querySelector('#draft')).toBe(draft);
    expect(root.querySelector('.navigation-error')).toBeNull();
    expect(root.querySelector('.navigation-status')).toBeNull();
  });

  it('keeps the newer navigation busy after superseding a pending lazy navigation', async () => {
    await openDraft();
    const first = router.navigateByUrl('/exercises');
    await vi.waitFor(() => expect(loadExercises).toHaveBeenCalledOnce());
    const second = router.navigateByUrl('/progress');
    await vi.waitFor(() => expect(loadProgress).toHaveBeenCalledOnce());
    expect(await first).toBe(false);
    fixture.detectChanges();
    expect(root.querySelector('.navigation-status')).not.toBeNull();
    expect(root.querySelector('.navigation-error')).toBeNull();
    exercises.resolve(LoadedPage);
    progress.resolve(LoadedPage);
    expect(await second).toBe(true);
    await fixture.whenStable();
    expect(router.url).toBe('/progress');
    expect(root.querySelector('.navigation-status')).toBeNull();
    expect(root.querySelector('.navigation-error')).toBeNull();
  });

  it('preserves independent catalog loading, error and retry controls alongside navigation feedback', async () => {
    catalogLoading.set(true);
    fixture.detectChanges();
    expect(root.textContent).toContain('Loading workout data');
    await failNavigation();
    expect(root.textContent).toContain('Loading workout data');
    expect(root.querySelector('.navigation-error')).not.toBeNull();
    expect(root.querySelector('main')?.getAttribute('aria-busy')).toBe('true');
    catalogLoading.set(false);
    catalogError.set('Synthetic catalog unavailable');
    fixture.detectChanges();
    expect(root.textContent).toContain('Synthetic catalog unavailable');
    const retry = [...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Try again');
    retry?.click();
    expect(loadData).toHaveBeenCalledTimes(2);
    expect(root.querySelector('.navigation-error')).not.toBeNull();
  });
});
