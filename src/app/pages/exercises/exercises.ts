import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { DataService } from '../../shared/services/data.service';
import type { Exercise } from '../../shared/models/exercise';
import { PerformanceHistory } from '../progress/performance-history';

@Component({
  selector: 'app-exercises',
  imports: [PerformanceHistory],
  templateUrl: './exercises.html',
  styleUrl: './exercises.css'
})
export class Exercises {
  protected readonly dataService = inject(DataService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly searchTerm = signal('');
  protected readonly selectedMuscle = signal('');
  protected readonly selectedEquipment = signal('');
  protected readonly selectedTrainingType = signal('');

  // The optional componentless child supplies the ID; the library keeps its filters.
  protected readonly selectedExerciseId = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.route.snapshot.firstChild?.paramMap.get('id') ?? null)
    ),
    { initialValue: this.route.snapshot.firstChild?.paramMap.get('id') ?? null }
  );

  protected readonly exerciseNotFound = computed(() => {
    const id = this.selectedExerciseId();
    return id !== null && !this.dataService.exercises().some(exercise => exercise.id === id);
  });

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
    void this.router.navigate(
      this.selectedExerciseId() === exerciseId
        ? ['/exercises']
        : ['/exercises', exerciseId]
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
    void this.router.navigate(['/exercises']);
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
