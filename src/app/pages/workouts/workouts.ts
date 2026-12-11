import { Component, inject } from '@angular/core';
import { DataService } from '../../shared/services/data.service';

@Component({
  selector: 'app-workouts',
  imports: [],
  templateUrl: './workouts.html',
  styleUrl: './workouts.css'
})
export class Workouts {
  protected readonly dataService = inject(DataService);
}