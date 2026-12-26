# RepForge — Workout Planner & Progress Tracker

RepForge is a personal calisthenics workout planner and progress tracker developed for the Internet Programming course at UACS. It supports building mixed workouts, arranging a weekly routine, recording results and reviewing progress. Its main technical challenge is generating explainable progression recommendations from planned targets, recorded performance and exercise-specific difficulty feedback.

## Student and project links

- **Student:** Petar Milenkoski
- **Student ID:** 6246
- **Course:** Internet Programming
- **Repository:** [MilenkoskiP/RepForge](https://github.com/MilenkoskiP/RepForge)
- **Live application:** [repforge-pm.netlify.app](https://repforge-pm.netlify.app/)

## Main functionality

| Page | Functionality |
| --- | --- |
| Dashboard | Today's scheduled workouts from the personal or default routine, rest and unavailable-workout states, and the three most recently saved completed or partial sessions. |
| Exercises | Search and combined muscle-group, equipment and training-type filters; exercise descriptions, related skill trees and exercise-specific performance history. |
| Workouts | Predefined workouts, custom workout creation/editing/deletion, block previews, manual recording, completed/partial session saving and optional feedback. |
| Planner | A weekly routine with multiple workouts per day, search, assignment/removal and training/rest-day totals. |
| History | Searchable, filterable saved sessions with original workout snapshots, exercise results, difficulty, notes and reported timing. |
| Progress | Exercise statistics, personal records, interactive SVG charts with data tables, performance history, progression recommendations and separate manual skill progressions. |
| Settings | Persistent light/dark theme, validated JSON backup restoration and JSON, TXT and XLSX exports. |

The initial catalog contains **87 exercises, 15 predefined workouts, one weekly routine and 13 skill progression tracks with 85 levels**. The development log records how the student's training routine informed the data and how AI helped prepare and expand it. Personal workout history is created in the browser; no personal session archive is bundled with the public application. Synthetic records used in tests are separate from the application dataset.

## Supported workout methods

Workouts contain ordered blocks, so different methods can be combined in one session.

| Method | Supported configuration and recording |
| --- | --- |
| Repetitions | Sets, repetitions and optional rest. |
| Isometric holds | Sets, hold duration and optional rest. |
| EMOM | Total minutes and a repeating ordered minute pattern containing one or more tasks. |
| AMRAP | Maximum rounds in a time limit, maximum output in a time limit, or maximum repetitions per set. |
| Intervals | Repeated work stations with passive rest or active recovery; timed repetitions can include a secondary repetition score. |
| Circuits | Ordered tasks, rounds and rest between exercises or rounds. |
| Duration | A time target performed dynamically or as a hold. |

The builder validates exercise/target compatibility and numeric values before adding blocks. Unfinished method configurations remain available when switching methods. Saved workout editing preserves existing identities and optional imported fields. The model and recorder also accept supported distance/calorie variants, although the builder does not author every such variant.

Recording is manual. Planned durations and rest periods are displayed; RepForge has no automatic EMOM, interval or rest timer.

## Progression recommendations: the hard part

The pure TypeScript function `recommendWorkout()` compares the current workout with the **two most recently finished sessions for that same workout**. It checks completion, chronology, the ordered workout configuration, attempt identities, required measurements and numerical exercise-group difficulty ratings. A recent partial, unrated or incompatible session is retained in the comparison rather than skipped to find more favorable older results.

The four outcomes are **Increase**, **Maintain**, **Reduce** and **Insufficient information**. For fixed targets, achieving every required target in both sessions with difficulty ratings of 1–4 supports an increase. Measured misses in both sessions with ratings of 9–10 support a reduction. Other adequate evidence maintains the target; missing or ambiguous evidence prevents a suggestion. A measured zero is distinct from a missing result.

Method-specific rules preserve the meaning of the workout:

- Repetition, hold, interval, circuit and duration suggestions adjust the applicable primary target within positive numeric bounds.
- EMOM also requires explicit **user-reported adherence to every scheduled minute**. Suggestions preserve the minute pattern and respect the structural 60-second bound for known timed tasks.
- Timed AMRAP requires reported elapsed time matching the planned time limit and confirmation that output includes all work before the cutoff. Rounds are compared as full rounds, completed next-round tasks and a final partial task, without adding unlike measurement units or inventing a completed round.
- Timed maximum-output AMRAP can suggest a five-second change to the time limit while retaining open output. For example, comparable output of 20 then 22 repetitions with easy ratings can support a 60-to-65-second suggestion.
- Maximum repetitions per set compares aligned set outputs. It can suggest changing the number of sets; an exact integer comparison handles the ten-percent decline boundary.

Cards display current and suggested targets, previous/latest evidence and readable reasons. Recommendations are derived from existing data, never saved as a separate record and never automatically applied to workouts or manual skill levels. Changing the structured workout configuration requires a fresh matching comparison baseline.

These thresholds and increments are application decisions. Timing and exercise performance are user reports; the application does not independently verify execution. Historical sessions without timing reports remain unknown rather than receiving inferred timing.

## Technology and architecture

- Angular 22 with standalone components, Angular Router and template-driven forms.
- Strict TypeScript 6, readonly interfaces and discriminated unions.
- Signals for state, `computed()` for derived values and `inject()` for dependency injection.
- Angular HttpClient and RxJS for asynchronous JSON loading.
- Semantic HTML, plain CSS, responsive layouts and shared light/dark theme variables.
- Vitest and jsdom through Angular's test builder.
- `write-excel-file`, loaded dynamically for XLSX reports; SVG charts use no chart library.
- Local Storage, Git/GitHub and Netlify; no separate backend or user accounts.

```text
public/data/                  Prepared exercise, workout, routine and skill data
src/app/app.routes.ts         Seven page routes and /exercises/:id
src/app/pages/                Page components and reusable interface components
src/app/pages/workouts/
  workout-builder/            Parent builder, eight child components and helpers
src/app/shared/models/        Typed domain and recommendation models
src/app/shared/services/      Shared state, persistence, validation and calculations
```

The seven main routes are `/`, `/exercises`, `/workouts`, `/planner`, `/history`, `/progress` and `/settings`. `/exercises/:id` opens the selected exercise within the library and preserves its filters during detail navigation. The Dashboard is eager; the other six pages are lazy-loaded.

Navigation announces a loading state while a page is opening. If a page fails to load, a readable alert appears while the existing page and unfinished draft remain mounted. **Continue on current page** dismisses the error and returns keyboard focus to the page. When no page has loaded yet, **Open Dashboard** provides recovery. Completion, redirects, canceled navigation and same-page navigation clear the loading state without false errors. Recovery does not reload the application or clear saved data.

| Responsibility | Components or services |
| --- | --- |
| Catalog loading | `DataService` loads four bundled JSON datasets together and exposes loading/error state and retry. |
| Personal state | `CustomWorkoutService`, `RoutineService`, `SessionService`, `ProgressionService` and `PreferencesService` own their shared state and persistence. |
| Builder composition | `WorkoutBuilder` owns metadata, drafts, block ordering, edit/save/cancel and persistence calls. |
| Focused builder controls | `ExercisePicker`, `ExerciseTaskEditor`, `SimpleBlockEditor`, `EmomBlockEditor`, `AmrapBlockEditor`, `IntervalBlockEditor`, `CircuitBlockEditor` and `WorkoutBlockPreview` communicate through typed `input()`/`output()` contracts. |
| Recording and evidence | `Workouts`, `DifficultyRating` and `WorkoutTimingFeedback` collect actual results and optional feedback; `SessionService` preserves the original plan as a session snapshot. |
| Progress calculations | `PerformanceService` derives statistics; `RecommendationService` computes recommendations using pure comparison, summary and timed-evidence functions. Manual skill completion remains separate in `ProgressionService`. |
| Reusable progress interface | `PerformanceHistory`, `PerformanceChart` and `ProgressionRecommendations` render selected-exercise data. |
| Backup and reporting | `BackupService` uses the separate backup validator before export and restoration; `TrainingReportService` and `ExcelReportService` generate readable reports. |

Services expose readonly signal views and controlled update methods. Derived statistics and recommendations are calculated rather than duplicated in storage. This is sufficient for a personal application and keeps the data flow understandable without another state-management framework.

## Local data and backups

Personal data belongs to the current browser profile and site origin. Localhost and the Netlify site have separate storage. Data is not synchronized across browsers or devices, and clearing browser data can remove it.

| Local Storage key | Saved content |
| --- | --- |
| `repforge.workouts.v1` | Custom workouts |
| `repforge.routine.v1` | Personal weekly routine |
| `repforge.sessions.v1` | Saved session snapshots, results and feedback |
| `repforge.progression.v1` | Completed manual skill levels |
| `repforge.preferences.v1` | Preferences, including theme |
| `repforge.progress-selection.v1` | Selected exercise on Progress |

To transfer or protect saved data:

1. Open **Settings → Data Management** and export a JSON backup.
2. Select that JSON file in the import section. RepForge validates the versioned envelope, nested workout/session structures, references, dates and supplied ratings/timing before showing a preview.
3. Review the preview and confirm restoration, or cancel it. **Import replaces existing RepForge saved data**, so export the current data first. Import is blocked during an active workout.

JSON export validates the assembled version 1 backup before creating a download. Invalid saved data produces an error in Settings and is left unchanged; export does not delete, repair or migrate it. The same validation architecture checks imported backups, including older valid version 1 backups without optional timing reports.

Restoration validates again, preserves unrelated storage keys and attempts to restore the original data if a write fails. Browser storage does not support a guaranteed multi-key transaction if both writing and rollback fail. JSON is the restorable backup format; TXT and the four-sheet XLSX workbook are readable reports. Unsaved workout, recording and feedback drafts are memory-only and are not included in backups.

Keep downloaded backups private. Personal training records and private development reviews should not be added to the public repository.

## Installation and local development

The December 26 validation used **Node.js 24.21.0 and npm 11.19.0**. Use a Node version compatible with the locked Angular dependencies. Project commands use the local Angular CLI; a global CLI installation is unnecessary.

```sh
git clone https://github.com/MilenkoskiP/RepForge.git
cd RepForge
npm ci
npm start
```

Open [localhost:4200](http://localhost:4200/). `npm ci` installs the versions in `package-lock.json`.

On Windows PowerShell, use `npm.cmd` in place of `npm` if the execution policy blocks `npm.ps1`.

## Automated validation

Run the complete suite once:

```sh
npm test -- --watch=false
```

Run the two TypeScript checks:

```sh
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.app.json
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json
```

The December 26 validation passed **568 tests in 36 files**, preserving the previous 550 tests and adding 18 reliability regressions. The suite includes 76 builder regressions. Coverage includes progression decisions, timing eligibility, partial rounds, invalid inputs, extreme numeric boundaries, immutable calculations, persistence failures, validated backup export/restoration, navigation loading/recovery, routing, Dashboard/history integration and builder behavior. Tests use synthetic fixtures and isolated in-memory storage.

Codex's focused production Chrome verification passed **59 assertions**, including real failed lazy-chunk requests, retained unfinished drafts, keyboard recovery, redirects/cancellation, catalog retry and valid/invalid backup exports. It used a fresh profile, synthetic data, both themes and 390/1280-pixel viewports. Earlier builder browser verification covered the complete mixed-method recording workflow; the student separately tested creation, saving, editing, reloading and recording of the seven-block **Demo Builder Refactor** workout. These checks do not constitute complete device or accessibility certification. Actual failures, corrections and verification attribution are recorded in [DEVLOG.md](DEVLOG.md).

## Production build and hosting

```sh
npm run build
```

The default build is production and writes browser assets to `dist/repforge/browser`. The December 26 build passed its existing budgets without warnings: **326.09 kB initial raw size**, with **87.25 kB estimated transfer**. The lazy Workouts chunk is 203.13 kB raw.

[`netlify.toml`](netlify.toml) defines `npm run build`, publishes that browser directory and rewrites application routes to `index.html` so deep links can load. The datasets are served with the frontend; no localhost API is required. Before submission, verify that the deployed application matches the final reviewed commit, that direct exercise links refresh correctly and that the site remains online until grades are published. Verify deployment and university submission separately from the build/test results recorded here.

## Known limitations and unresolved scope

- Structured weight/load planning, recording and load-based progression are absent. The original proposals included them; the later calisthenics focus is a documented development decision, and formal approval of that scope change was unavailable to the final audit.
- `/exercises/:id` is implemented; the additional proposed `/workouts/:id` route is absent. Workouts are selected within `/workouts`.
- The original proposal described loading previous results from JSON. The public application instead keeps personal session history in Local Storage and supports private JSON backups.
- Automatic timers, personal-record notifications and a combined planned/completed calendar remain optional unfinished proposal features.
- Drafts do not survive page reload or leaving their component. The Dashboard date is read when opened and does not advance automatically if left open across midnight.
- Timing is user-reported, recommendations require comparable evidence, and unusually wide circuit configurations repeat calculations and can be slow.
- Known edges remain in achievement labels for ambiguous imported attempts, Planner availability with an empty predefined catalog, and XLSX omission of an empty block without timing in a mixed session. These findings remain documented; normal validated backup and recording paths are covered by tests.
- Browser verification covered Chrome and synthetic viewports. Physical-device, other-engine and screen-reader testing, and investigation of the earlier desktop Excel accessibility advisory, remain incomplete.

## AI assistance and student responsibility

**ChatGPT** helped with requirements and lecture review, planning, model and algorithm discussions, TypeScript/HTML/CSS generation and revision, debugging, styling, test scenarios and documentation. Its role extended beyond initial planning.

**Codex** assisted with substantial implementation and refactoring, source review, debugging, regression tests, bounded stress checks, automated test/TypeScript/build execution, isolated automated Chrome verification, requirements audits and documentation. Automated browser checks attributed to Codex were executed by Codex, not personally by the student.

The student chose the project and training focus, directed features and priorities, reviewed reports and generated changes, approved implementation stages and corrections, and performed the personal manual checks recorded in the development log. Those include recommendation outcomes, history preservation, backups/reports and the seven-method builder workflow. The student also reported independently rerunning automated validation. This does not mean the student personally wrote every line or executed the agent's browser harness. The student remains responsible for understanding and explaining the submitted code.

AI-generated mistakes required correction. Examples include allowing repetition targets for static exercises, a skip link that navigated away from the current page, missing chronology checks, floating-point error at an extreme AMRAP threshold, retained picker search state during refactoring, and test fixtures/selectors or asynchronous assertions that did not match actual behavior. Manual review, compilation and regression tests exposed these issues; [DEVLOG.md](DEVLOG.md) records the corrections and remaining limits.

[`AGENTS.md`](AGENTS.md) is tracked and records the project's coding and agent instructions. [DEVLOG.md](DEVLOG.md) preserves the dated development history, decisions, difficulties, AI use and verification evidence.
