import { Routes } from '@angular/router';

import { Dashboard } from './pages/dashboard/dashboard';
import { Exercises } from './pages/exercises/exercises';
import { Workouts } from './pages/workouts/workouts';
import { Planner } from './pages/planner/planner';
import { History } from './pages/history/history';
import { Progress } from './pages/progress/progress';
import { Settings } from './pages/settings/settings';

export const routes: Routes = [
  { path: '', component: Dashboard },
  { path: 'exercises', component: Exercises },
  { path: 'workouts', component: Workouts },
  { path: 'planner', component: Planner },
  { path: 'history', component: History },
  { path: 'progress', component: Progress },
  { path: 'settings', component: Settings },
  { path: '**', redirectTo: '' }
];