import { Component, computed, input, output } from '@angular/core';
import { isDifficultyRating } from '../../shared/services/workout-summary';

@Component({
  selector: 'app-difficulty-rating',
  template: `
    <label [for]="controlId()">{{ label() }} (optional, 1–10)</label>
    <div class="rating-control">
      <input #control [id]="controlId()" type="number" min="1" max="10" step="1"
        inputmode="numeric" autocomplete="off" [value]="rating() ?? ''"
        [attr.aria-invalid]="invalid()" [attr.aria-describedby]="descriptionId()"
        (input)="ratingChange.emit(control.value === '' ? undefined : control.valueAsNumber)">
      <span aria-live="polite">{{ rating() === undefined ? 'Unrated' : rating() + '/10' }}</span>
      <button type="button" [disabled]="rating() === undefined" (click)="clear(control)">Clear rating</button>
    </div>
    @if (invalid()) { <p class="rating-error" role="alert">Enter a whole number from 1 to 10.</p> }
  `,
  styles: `
    :host { display: block; margin: 12px 0; }
    label { display: block; margin-bottom: 6px; }
    .rating-control { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
    input { width: 5rem; padding: 10px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--control-border); border-radius: 8px; }
    button { font-size: 14px; }
    button:disabled { opacity: .5; cursor: default; }
    .rating-error { color: var(--danger); }
  `
})
export class DifficultyRating {
  readonly controlId = input.required<string>();
  readonly label = input.required<string>();
  readonly descriptionId = input('difficulty-guide');
  readonly rating = input<number | undefined>();
  readonly ratingChange = output<number | undefined>();
  protected readonly invalid = computed(() => this.rating() !== undefined && !isDifficultyRating(this.rating()));

  protected clear(control: HTMLInputElement): void {
    this.ratingChange.emit(undefined);
    control.value = '';
    control.focus();
  }
}
