import type { RepForgeBackup } from './backup.service';
import type { Workout, WorkoutBlock } from '../models/workout';
import type { BlockResult, WorkoutSession } from '../models/session';
import { isDifficultyRating } from './workout-summary';
import { isBlockTimingEvidence } from './timed-workout-evidence';

type DataObject = Record<string, unknown>;

function isObject(value: unknown): value is DataObject {
  return typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' &&
    value.trim().length > 0;
}

function isPositive(value: unknown): boolean {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0;
}

function isNonNegative(value: unknown): boolean {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0;
}

function isOptionalNumber(value: unknown): boolean {
  return value === undefined || isNonNegative(value);
}

function isOptionalText(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText);
}

function hasUniqueIds(items: DataObject[]): boolean {
  const ids = items.map(item => item['id']);

  return new Set(ids).size === ids.length;
}

function isMetric(value: unknown): boolean {
  return value === 'reps' ||
    value === 'distance' ||
    value === 'calories';
}

function isDifficulty(value: unknown): boolean {
  return value === undefined ||
    value === 'easy' ||
    value === 'moderate' ||
    value === 'hard' ||
    value === 'very-hard';
}

function isPlannedExercise(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }

  return isText(value['id']) &&
    isText(value['exerciseId']) &&
    (
      value['additionalEquipment'] === undefined ||
      isStringArray(value['additionalEquipment'])
    ) &&
    (
      value['intensity'] === undefined ||
      value['intensity'] === 'light' ||
      value['intensity'] === 'moderate' ||
      value['intensity'] === 'vigorous'
    ) &&
    isOptionalText(value['tempo']) &&
    isOptionalText(value['notes']);
}

function isAmount(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }

  switch (value['kind']) {
    case 'reps':
      return isPositive(value['reps']);

    case 'time':
      return isPositive(value['seconds']);

    case 'distance':
      return isNonNegative(value['meters']) &&
        Number(value['meters']) > 0;

    case 'calories':
      return isNonNegative(value['calories']) &&
        Number(value['calories']) > 0;

    default:
      return false;
  }
}

function isTask(value: unknown): boolean {
  return isObject(value) &&
    isPlannedExercise(value['exercise']) &&
    isAmount(value['amount']);
}

function isTaskList(value: unknown): boolean {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.every(isTask);
}

function isRecovery(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }

  if (value['kind'] === 'rest') {
    return isNonNegative(value['seconds']);
  }

  if (value['kind'] === 'active') {
    return isTask(value['task']);
  }

  return false;
}

function isStation(value: unknown): boolean {
  return isObject(value) &&
    isTask(value['work']) &&
    isRecovery(value['recovery']) &&
    (
      value['scoreMetric'] === undefined ||
      isMetric(value['scoreMetric'])
    );
}

function isBlock(value: unknown): value is DataObject {
  if (!isObject(value) || !isText(value['id'])) {
    return false;
  }

  switch (value['kind']) {
    case 'reps':
      return isPlannedExercise(value['exercise']) &&
        isPositive(value['sets']) &&
        isPositive(value['reps']) &&
        isOptionalNumber(value['restSeconds']);

    case 'hold':
      return isPlannedExercise(value['exercise']) &&
        isPositive(value['sets']) &&
        isPositive(value['seconds']) &&
        isOptionalNumber(value['restSeconds']);

    case 'emom':
      return isPositive(value['minutes']) &&
        Array.isArray(value['minutePattern']) &&
        value['minutePattern'].length > 0 &&
        value['minutePattern'].every(minute =>
          isObject(minute) &&
          isTaskList(minute['tasks'])
        );

    case 'amrap':
      switch (value['mode']) {
        case 'rounds':
          return isPositive(value['seconds']) &&
            isTaskList(value['tasks']);

        case 'max-output':
          return isPositive(value['seconds']) &&
            isPlannedExercise(value['exercise']) &&
            isMetric(value['metric']);

        case 'max-reps-sets':
          return isPlannedExercise(value['exercise']) &&
            isPositive(value['sets']) &&
            isOptionalNumber(value['restSeconds']);

        default:
          return false;
      }

    case 'interval':
      return isPositive(value['rounds']) &&
        Array.isArray(value['stations']) &&
        value['stations'].length > 0 &&
        value['stations'].every(isStation);

    case 'duration':
      return isPlannedExercise(value['exercise']) &&
        isObject(value['target']) &&
        (
          value['target']['kind'] === 'time' ||
          value['target']['kind'] === 'distance'
        ) &&
        isAmount(value['target']) &&
        (
          value['execution'] === undefined ||
          value['execution'] === 'reps' ||
          value['execution'] === 'hold'
        );

    case 'circuit':
      return isPositive(value['rounds']) &&
        isTaskList(value['tasks']) &&
        isOptionalNumber(
          value['restBetweenExercisesSeconds']
        ) &&
        isOptionalNumber(
          value['restBetweenRoundsSeconds']
        );

    default:
      return false;
  }
}

function isWorkout(value: unknown): value is DataObject {
  if (!isObject(value)) {
    return false;
  }

  const blocks = value['blocks'];

  return isText(value['id']) &&
    isText(value['name']) &&
    typeof value['description'] === 'string' &&
    Array.isArray(blocks) &&
    blocks.length > 0 &&
    blocks.every(isBlock) &&
    hasUniqueIds(blocks);
}

function isWorkoutList(value: unknown): boolean {
  return Array.isArray(value) &&
    value.every(isWorkout) &&
    hasUniqueIds(value);
}

function isRoutine(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }

  const validDays = [
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday'
  ];

  const days = value['days'];

  if (
    !isText(value['id']) ||
    !isText(value['name']) ||
    typeof value['description'] !== 'string' ||
    !Array.isArray(days) ||
    days.length !== validDays.length
  ) {
    return false;
  }

  const seenDays = new Set<string>();

  for (const day of days) {
    if (!isObject(day)) {
      return false;
    }

    const name = day['day'];
    const workoutIds = day['workoutIds'];

    if (
      typeof name !== 'string' ||
      !validDays.includes(name) ||
      seenDays.has(name) ||
      !isStringArray(workoutIds) ||
      new Set(workoutIds).size !== workoutIds.length
    ) {
      return false;
    }

    seenDays.add(name);
  }

  return true;
}

function isExerciseResult(value: unknown): boolean {
  return isObject(value) &&
    isText(value['plannedExerciseId']) &&
    isPositive(value['attempt']) &&
    isOptionalNumber(value['reps']) &&
    isOptionalNumber(value['seconds']) &&
    isOptionalNumber(value['distanceMeters']) &&
    isOptionalNumber(value['calories']) &&
    isDifficulty(value['difficulty']) &&
    (value['difficultyRating'] === undefined || isDifficultyRating(value['difficultyRating'])) &&
    (value['difficultyRating'] === undefined ||
      ['reps', 'seconds', 'distanceMeters', 'calories'].some(key => value[key] !== undefined)) &&
    isOptionalText(value['notes']);
}

function isBlockResult(value: unknown): value is DataObject {
  return isObject(value) &&
    isText(value['blockId']) &&
    Array.isArray(value['exercises']) &&
    value['exercises'].every(isExerciseResult) &&
    isOptionalNumber(value['completedRounds']) &&
    isOptionalNumber(value['durationSeconds']) &&
    isOptionalText(value['notes']);
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' &&
    Number.isFinite(Date.parse(value));
}


function getPlannedExerciseIds(
  block: WorkoutBlock
): string[] {
  switch (block.kind) {
    case 'reps':
    case 'hold':
    case 'duration':
      return [block.exercise.id];

    case 'emom':
      return block.minutePattern.flatMap(
        minute => minute.tasks.map(
          task => task.exercise.id
        )
      );

    case 'amrap':
      return block.mode === 'rounds'
        ? block.tasks.map(task => task.exercise.id)
        : [block.exercise.id];

    case 'interval':
      return block.stations.flatMap(station =>
        station.recovery.kind === 'active'
          ? [
              station.work.exercise.id,
              station.recovery.task.exercise.id
            ]
          : [station.work.exercise.id]
      );

    case 'circuit':
      return block.tasks.map(
        task => task.exercise.id
      );
  }
}


function isSession(value: unknown): value is DataObject {
  if (!isObject(value)) {
    return false;
  }

  const workout = value['plannedWorkout'];
  const results = value['results'];
  const startedAt = value['startedAt'];
  const finishedAt = value['finishedAt'];

  if (
    !isText(value['id']) ||
    !isWorkout(workout) ||
    !isDate(startedAt) ||
    !isDate(finishedAt) ||
    Date.parse(finishedAt) < Date.parse(startedAt) ||
    (
      value['status'] !== 'completed' &&
      value['status'] !== 'partial'
    ) ||
    !Array.isArray(results) ||
    !results.every(isBlockResult) ||
    !isDifficulty(value['difficulty']) ||
    (value['difficultyRating'] !== undefined && !isDifficultyRating(value['difficultyRating'])) ||
    !isOptionalText(value['notes'])
  ) {
    return false;
  }

  const blocks = workout['blocks'];

  if (!Array.isArray(blocks)) {
    return false;
  }

  const blockIds = new Set(
    blocks.map(block => block.id)
  );

  const resultIds = results.map(
    result => result['blockId']
  );

  
  return resultIds.every(id => blockIds.has(id)) &&
    new Set(resultIds).size === resultIds.length &&
    results.every(result => {
      const block = blocks.find(
        item => item.id === result['blockId']
      );

      if (!block) {
        return false;
      }

      const plannedIds = new Set(
        getPlannedExerciseIds(block as WorkoutBlock)
      );

      const exercises = result['exercises'];

      return (result['timing'] === undefined || isBlockTimingEvidence(result['timing'], block as WorkoutBlock)) &&
        Array.isArray(exercises) &&
        exercises.every(exercise =>
          isObject(exercise) &&
          typeof exercise['plannedExerciseId'] === 'string' &&
          plannedIds.has(exercise['plannedExerciseId'])
        );
    });

}

function isSessionList(value: unknown): boolean {
  return Array.isArray(value) &&
    value.every(isSession) &&
    hasUniqueIds(value);
}

// Apply the same nested validation to saved records and imported backups.
export function isStoredWorkout(value: unknown): value is Workout {
  return isWorkout(value);
}

export function isStoredSession(value: unknown): value is WorkoutSession {
  return isSession(value);
}

export function isRecordedBlockResult(
  value: unknown,
  block: WorkoutBlock
): value is BlockResult {
  if (!isBlockResult(value) || value['blockId'] !== block.id) {
    return false;
  }

  const plannedIds = new Set(getPlannedExerciseIds(block));
  const exercises = value['exercises'];

  return (value['timing'] === undefined || isBlockTimingEvidence(value['timing'], block)) &&
    Array.isArray(exercises) && exercises.every(exercise =>
    isObject(exercise) &&
    typeof exercise['plannedExerciseId'] === 'string' &&
    plannedIds.has(exercise['plannedExerciseId'])
  );
}

function isPreferences(value: unknown): boolean {
  return isObject(value) &&
    (
      value['theme'] === 'dark' ||
      value['theme'] === 'light'
    ) &&
    (
      value['activeRoutineId'] === null ||
      isText(value['activeRoutineId'])
    );
}

export function validateBackup(
  value: unknown
): asserts value is RepForgeBackup {
  if (!isObject(value)) {
    throw new Error('Invalid backup file.');
  }

  if (value['format'] !== 'repforge-backup') {
    throw new Error('This is not a RepForge backup.');
  }

  if (value['version'] !== 1) {
    throw new Error('Unsupported backup version.');
  }

  if (!isDate(value['exportedAt'])) {
    throw new Error('Invalid backup date.');
  }

  const data = value['data'];

  if (!isObject(data)) {
    throw new Error('Backup data is missing.');
  }

  const requiredKeys = [
    'workouts',
    'routine',
    'sessions',
    'progression',
    'preferences',
    'exerciseSelection'
  ];

  if (!requiredKeys.every(
    key => Object.prototype.hasOwnProperty.call(data, key)
  )) {
    throw new Error('The backup is incomplete.');
  }

  if (
    data['workouts'] !== null &&
    !isWorkoutList(data['workouts'])
  ) {
    throw new Error('Invalid custom workout data.');
  }

  if (
    data['routine'] !== null &&
    !isRoutine(data['routine'])
  ) {
    throw new Error('Invalid weekly routine data.');
  }

  if (
    data['sessions'] !== null &&
    !isSessionList(data['sessions'])
  ) {
    throw new Error('Invalid workout history data.');
  }

  if (data['progression'] !== null) {
    const progression = data['progression'];

    if (
      !isStringArray(progression) ||
      new Set(progression).size !== progression.length
    ) {
      throw new Error('Invalid skill progression data.');
    }
  }

  if (
    data['preferences'] !== null &&
    !isPreferences(data['preferences'])
  ) {
    throw new Error('Invalid user preferences.');
  }

  if (
    data['exerciseSelection'] !== null &&
    !isText(data['exerciseSelection'])
  ) {
    throw new Error('Invalid exercise selection.');
  }
}
