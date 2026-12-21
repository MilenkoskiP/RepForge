
import { Routes } from '@angular/router';

import { Dashboard } from './pages/dashboard/dashboard';

export const routes: Routes = [
  {
    path: '',
    component: Dashboard,
    pathMatch: 'full'
  },
  {
    path: 'exercises',
    loadComponent: () =>
      import('./pages/exercises/exercises')
        .then(module => module.Exercises),
    // Keep the library mounted when opening or closing exercise details.
    children: [{ path: ':id', children: [] }]
  },
  {
    path: 'workouts',
    loadComponent: () =>
      import('./pages/workouts/workouts')
        .then(module => module.Workouts)
  },
  {
    path: 'planner',
    loadComponent: () =>
      import('./pages/planner/planner')
        .then(module => module.Planner)
  },
  {
    path: 'history',
    loadComponent: () =>
      import('./pages/history/history')
        .then(module => module.History)
  },
  {
    path: 'progress',
    loadComponent: () =>
      import('./pages/progress/progress')
        .then(module => module.Progress)
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./pages/settings/settings')
        .then(module => module.Settings)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
