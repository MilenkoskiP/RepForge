import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';

import { DataService } from '../../shared/services/data.service';
import type { Exercise } from '../../shared/models/exercise';

@Component({
  selector: 'app-exercises',
  imports: [],
  templateUrl: './exercises.html',
  styleUrl: './exercises.css'
})
export class Exercises {
  protected readonly dataService = inject(DataService);

  protected readonly searchTerm = signal('');
  protected readonly selectedMuscle = signal('');
  protected readonly selectedEquipment = signal('');
  protected readonly selectedTrainingType = signal('');

  protected readonly selectedExerciseId =
    signal<string | null>(null);

  protected readonly muscleGroups = computed(() =>
    this.uniqueOptions(
      this.dataService.exercises().flatMap(
        exercise => exercise.muscleGroups
      )
    )
  );

  protected readonly equipmentOptions = computed(() =>
    this.uniqueOptions(
      this.dataService.exercises().flatMap(
        exercise => this.getEquipment(exercise)
      )
    )
  );

  protected readonly trainingTypes = computed(() =>
    this.uniqueOptions(
      this.dataService.exercises().flatMap(
        exercise => exercise.trainingTypes
      )
    )
  );

  protected readonly filteredExercises = computed(() => {
    const search = this.searchTerm().trim().toLowerCase();

    const muscle = this.selectedMuscle().toLowerCase();
    const equipment = this.selectedEquipment().toLowerCase();
    const trainingType =
      this.selectedTrainingType().toLowerCase();

    return this.dataService.exercises().filter(exercise => {
      const matchesSearch =
        exercise.name.toLowerCase().includes(search) ||
        exercise.description.toLowerCase().includes(search);

      const matchesMuscle =
        !muscle ||
        exercise.muscleGroups.some(
          group => group.toLowerCase() === muscle
        );

      const matchesEquipment =
        !equipment ||
        this.getEquipment(exercise).some(
          item => item.toLowerCase() === equipment
        );

      const matchesTrainingType =
        !trainingType ||
        exercise.trainingTypes.some(
          type => type.toLowerCase() === trainingType
        );

      return (
        matchesSearch &&
        matchesMuscle &&
        matchesEquipment &&
        matchesTrainingType
      );
    });
  });

  protected getEquipment(
    exercise: Exercise
  ): readonly string[] {
    const equipment = exercise.equipment.filter(item =>
      !['none', 'no equipment'].includes(
        item.trim().toLowerCase()
      )
    );

    return equipment.length
      ? equipment
      : ['No equipment'];
  }

  protected formatTrainingType(type: string): string {
    if (['emom', 'amrap', 'hiit'].includes(type)) {
      return type.toUpperCase();
    }

    return type.charAt(0).toUpperCase() + type.slice(1);
  }

  protected toggleDetails(exerciseId: string): void {
    this.selectedExerciseId.update(current =>
      current === exerciseId ? null : exerciseId
    );
  }

  protected getRelatedProgressions(exerciseId: string) {
    return this.dataService.progressions().filter(track =>
      track.levels.some(
        level => level.exerciseId === exerciseId
      )
    );
  }

  protected clearFilters(): void {
    this.searchTerm.set('');
    this.selectedMuscle.set('');
    this.selectedEquipment.set('');
    this.selectedTrainingType.set('');
    this.selectedExerciseId.set(null);
  }

  private uniqueOptions(
    values: readonly string[]
  ): string[] {
    const unique = new Map<string, string>();

    for (const value of values) {
      const cleaned = value.trim();

      if (cleaned) {
        unique.set(cleaned.toLowerCase(), cleaned);
      }
    }

    return [...unique.values()].sort(
      (a, b) => a.localeCompare(b)
    );
  }
}