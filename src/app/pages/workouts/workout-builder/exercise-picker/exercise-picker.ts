import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import type { Exercise } from '../../../../shared/models/exercise';

@Component({
  selector: 'app-exercise-picker',
  templateUrl: './exercise-picker.html',
  styleUrls: ['../builder-fields.css', './exercise-picker.css'],
})
export class ExercisePicker {
  readonly exercises = input.required<readonly Exercise[]>();
  readonly selectedExerciseId = input.required<string>();
  readonly label = input('Exercise');
  readonly controlId = input('builder-exercise');
  readonly resetKey = input(0);
  readonly selected = output<Exercise | null>();

  protected readonly exerciseSearch = linkedSignal(() => {
    this.resetKey();
    return '';
  });
  protected readonly exerciseMenuOpen = signal(false);
  protected readonly activeExerciseIndex = signal(-1);
  protected readonly displayValue = computed(() =>
    this.selectedExerciseId()
      ? (this.exercises().find((exercise) => exercise.id === this.selectedExerciseId())?.name ?? '')
      : this.exerciseSearch(),
  );
  protected readonly filteredExercises = computed(() => {
    const search = this.selectedExerciseId() ? '' : this.exerciseSearch().trim().toLowerCase();
    return this.exercises().filter((exercise) => exercise.name.toLowerCase().includes(search));
  });
  protected openExerciseMenu(): void {
    if (!this.exerciseMenuOpen()) {
      this.exerciseMenuOpen.set(true);
      this.activeExerciseIndex.set(-1);
    }
  }

  protected toggleExerciseMenu(input: HTMLInputElement): void {
    if (this.exerciseMenuOpen()) {
      this.closeExerciseMenu();
    } else {
      input.focus();
      this.openExerciseMenu();
    }
  }

  protected closeExerciseMenu(): void {
    this.exerciseMenuOpen.set(false);
    this.activeExerciseIndex.set(-1);
  }

  protected updateExerciseSearch(value: string): void {
    this.exerciseSearch.set(value);
    this.selected.emit(null);
    this.exerciseMenuOpen.set(true);
    this.activeExerciseIndex.set(this.filteredExercises().length > 0 ? 0 : -1);
  }

  protected selectExercise(exercise: Exercise): void {
    this.exerciseSearch.set('');
    this.selected.emit(exercise);
    this.closeExerciseMenu();
  }

  protected onExerciseFocusOut(event: FocusEvent): void {
    const container = event.currentTarget as HTMLElement;
    const nextElement = event.relatedTarget as Node | null;

    if (!nextElement || !container.contains(nextElement)) {
      this.closeExerciseMenu();
    }
  }

  protected onExerciseKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      this.closeExerciseMenu();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.openExerciseMenu();

      const count = this.filteredExercises().length;

      if (count === 0) {
        return;
      }

      const current = this.activeExerciseIndex();

      const next =
        event.key === 'ArrowDown' ? (current + 1) % count : current <= 0 ? count - 1 : current - 1;

      this.activeExerciseIndex.set(next);

      requestAnimationFrame(() => {
        if (this.exerciseMenuOpen()) {
          document
            .getElementById(this.controlId() + '-option-' + next)
            ?.scrollIntoView({ block: 'nearest' });
        }
      });

      return;
    }

    if (event.key === 'Enter' && this.exerciseMenuOpen()) {
      event.preventDefault();

      const exercise = this.filteredExercises()[this.activeExerciseIndex()];

      if (exercise) {
        this.selectExercise(exercise);
      }
    }
  }
}
