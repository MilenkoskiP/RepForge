import { Component, input, output } from '@angular/core';
import type { WorkoutBlock } from '../../../../shared/models/workout';
import type { Exercise } from '../../../../shared/models/exercise';
import { formatDuration, getExerciseName, getTaskTarget } from '../builder-helpers';

@Component({
  selector: 'app-workout-block-preview',
  templateUrl: './workout-block-preview.html',
  styleUrls: ['../builder-fields.css', './workout-block-preview.css'],
})
export class WorkoutBlockPreview {
  readonly block = input.required<WorkoutBlock>();
  readonly index = input.required<number>();
  readonly exercises = input.required<readonly Exercise[]>();
  readonly removed = output<string>();

  protected readonly formatDuration = formatDuration;
  protected readonly getTaskTarget = getTaskTarget;
  protected getExerciseName(id: string): string {
    return getExerciseName(this.exercises(), id);
  }
}
