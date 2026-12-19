import { Injectable, signal } from '@angular/core';
import { isStoredWorkout, isStoredSession, isRecordedBlockResult } from './backup-validator';
import type { Workout } from '../models/workout';
import type {
  BlockResult,
  WorkoutSession
} from '../models/session';

interface ActiveSession {
  readonly id: string;
  readonly plannedWorkout: Workout;
  readonly startedAt: string;
  readonly results: readonly BlockResult[];
  readonly completedBlockIds: readonly string[];
}

@Injectable({
  providedIn: 'root'
})
export class SessionService {
  private readonly storageKey = 'repforge.sessions.v1';

  private readonly activeSessionState =
    signal<ActiveSession | null>(null);

  private readonly sessionsState =
    signal<readonly WorkoutSession[]>([]);

  private readonly errorState =
    signal<string | null>(null);

  private loadFailed = false;

  readonly activeSession =
    this.activeSessionState.asReadonly();

  readonly sessions =
    this.sessionsState.asReadonly();

  readonly storageError =
    this.errorState.asReadonly();

  constructor() {
    this.loadSessions();
  }

  startSession(workout: Workout): boolean {
    if (
      this.activeSession() !== null ||
      !isStoredWorkout(workout) ||
      this.loadFailed
    ) {
      return false;
    }

    this.errorState.set(null);

    this.activeSessionState.set({
      id: crypto.randomUUID(),
      plannedWorkout: structuredClone(workout),
      startedAt: new Date().toISOString(),
      results: [],
      completedBlockIds: []
    });

    return true;
  }

  recordBlockResult(
    result: BlockResult,
    completed: boolean
  ): boolean {
    const session = this.activeSession();

    if (!session) {
      return false;
    }

    const block = session.plannedWorkout.blocks.find(
      item => item.id === result.blockId
    );

    if (!block || !isRecordedBlockResult(result, block)) {
      return false;
    }

    const results = [
      ...session.results.filter(
        previous => previous.blockId !== result.blockId
      ),
      structuredClone(result)
    ];

    const completedBlockIds =
      session.completedBlockIds.filter(
        id => id !== result.blockId
      );

    if (completed) {
      completedBlockIds.push(result.blockId);
    }

    this.activeSessionState.set({
      ...session,
      results,
      completedBlockIds
    });

    return true;
  }

  finishSession(): WorkoutSession | null {
    const session = this.activeSession();

    if (!session || this.loadFailed) {
      return null;
    }

    const allBlocksCompleted =
      session.plannedWorkout.blocks.every(
        block => session.completedBlockIds.includes(block.id)
      );

    const finishedSession: WorkoutSession = {
      id: session.id,
      plannedWorkout: session.plannedWorkout,
      startedAt: session.startedAt,
      finishedAt: new Date().toISOString(),
      status: allBlocksCompleted ? 'completed' : 'partial',
      results: session.results
    };

    if (
      !this.saveSessions([
        finishedSession,
        ...this.sessions()
      ])
    ) {
      return null;
    }

    this.activeSessionState.set(null);

    return finishedSession;
  }

  cancelSession(): void {
    this.activeSessionState.set(null);
  }

  deleteSession(sessionId: string): boolean {
    if (this.loadFailed) {
      return false;
    }

    const sessionExists = this.sessions().some(
      session => session.id === sessionId
    );

    if (!sessionExists) {
      return false;
    }

    const updatedSessions = this.sessions().filter(
      session => session.id !== sessionId
    );

    return this.saveSessions(updatedSessions);
  }

  private loadSessions(): void {
    try {
      const savedData = localStorage.getItem(
        this.storageKey
      );

      if (savedData === null) {
        return;
      }

      const parsed: unknown = JSON.parse(savedData);

      if (
        !Array.isArray(parsed) ||
        !parsed.every(
          (session: unknown) => isStoredSession(session)
        ) ||
        new Set(parsed.map(session => session.id)).size !== parsed.length
      ) {
        throw new Error('Invalid workout session data.');
      }

      this.sessionsState.set(parsed);
    } catch (error) {
      this.loadFailed = true;

      this.errorState.set(
        'Saved workout sessions could not be loaded.'
      );

      console.warn(
        'Failed to load workout sessions:',
        error
      );
    }
  }

  private saveSessions(
    sessions: readonly WorkoutSession[]
  ): boolean {
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify(sessions)
      );

      this.sessionsState.set(sessions);
      this.errorState.set(null);

      return true;
    } catch (error) {
      this.errorState.set(
        'Workout session changes could not be saved.'
      );

      console.warn(
        'Failed to save workout sessions:',
        error
      );

      return false;
    }
  }

}
