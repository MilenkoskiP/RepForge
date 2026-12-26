import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withRouterConfig } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // App presents NavigationError without an unhandled navigation promise.
    provideRouter(routes, withRouterConfig({ resolveNavigationPromiseOnError: true })),
    provideHttpClient()
  ]
};
