
import {
  Component,
  computed,
  inject,
  input,
  signal
} from '@angular/core';

import { DatePipe } from '@angular/common';

import {
  PerformanceService
} from '../../shared/services/performance.service';

import type {
  PerformanceEntry
} from '../../shared/services/performance.service';

interface ChartMetric {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly aggregation: 'maximum' | 'sum';
}

interface SessionPoint {
  readonly sessionId: string;
  readonly workoutName: string;
  readonly recordedAt: string;
  readonly value: number;
}

@Component({
  selector: 'app-performance-chart',
  standalone: true,
  imports: [DatePipe],
  template: `
    <div class="chart-section">
      <h3>Performance Charts</h3>

      <p>
        Track your recorded performance across workout sessions.
      </p>

      @if (availableMetrics().length === 0) {
        <div class="chart-empty">
          <p>No chartable performance results available.</p>
        </div>
      } @else {
        <div class="chart-selector">
          <label for="chart-metric">
            Performance Metric
          </label>

          <select
            #metricSelect
            id="chart-metric"
            (change)="requestedMetric.set(metricSelect.value)"
          >
            @for (
              metric of availableMetrics();
              track metric.id
            ) {
              <option
                [value]="metric.id"
                [selected]="metric.id === selectedMetric()?.id"
              >
                {{ metric.label }}
              </option>
            }
          </select>
        </div>

        @if (selectedMetric(); as metric) {
          <div class="chart-stats">
            <div class="chart-stat">
              <span>Latest Performance</span>
              <strong>
                {{ latestValue() }} {{ metric.unit }}
              </strong>
            </div>

            <div class="chart-stat">
              <span>Best Displayed Performance</span>
              <strong>
                {{ bestValue() }} {{ metric.unit }}
              </strong>
            </div>
          </div>

          <div class="chart-container">
            <h4>{{ metric.label }}</h4>

            <div
              class="chart-plot"
              tabindex="0"
              role="region"
              aria-label="Performance chart; scroll horizontally to view all sessions"
            >
            <svg
              viewBox="0 0 640 240"
              role="img"
              [attr.aria-label]="metric.label + ' across workout sessions'"
            >
              @for (tick of chartTicks(); track tick.value) {
                <line
                  x1="64"
                  x2="616"
                  [attr.y1]="tick.y"
                  [attr.y2]="tick.y"
                  class="grid-line"
                />

                <text
                  x="54"
                  [attr.y]="tick.y + 4"
                  text-anchor="end"
                  class="axis-label"
                >
                  {{ tick.value }}
                </text>
              }

              <line
                x1="64"
                y1="24"
                x2="64"
                y2="192"
                class="axis-line"
              />

              <line
                x1="64"
                y1="192"
                x2="616"
                y2="192"
                class="axis-line"
              />

              @if (chartPoints().length > 1) {
                <polygon
                  [attr.points]="chartArea()"
                  class="chart-area"
                />

                <polyline
                  [attr.points]="chartLine()"
                  class="chart-line"
                />
              }

              @for (point of chartPoints(); track point.sessionId) {
                <circle
                  [attr.cx]="point.x"
                  [attr.cy]="point.y"
                  r="5"
                  class="chart-point"
                >
                  <title>
                    {{ point.workoutName }}:
                    {{ point.value }} {{ metric.unit }}
                  </title>
                </circle>

                <text
                  [attr.x]="point.x"
                  [attr.y]="point.y - 12"
                  text-anchor="middle"
                  class="point-label"
                >
                  {{ point.value }}
                </text>

                <text
                  [attr.x]="point.x"
                  y="214"
                  text-anchor="middle"
                  class="axis-label"
                >
                  S{{ point.number }}
                </text>
              }
            </svg>
            </div>

            <p class="chart-caption">
              Workout sessions - oldest to newest
            </p>
          </div>

          <p>
            Showing {{ visibleSessions().length }}
            of {{ selectedSeries().length }}
            sessions with matching results.
          </p>

          @if (visibleSessions().length === 1) {
            <p>
              Record another comparable workout
              to start visualizing your performance trend.
            </p>
          }

          <details class="chart-details">
            <summary>View Chart Data</summary>

            <div
              class="chart-table-container"
              tabindex="0"
              role="region"
              aria-label="Performance chart data; scroll horizontally to view all columns"
            >
              <table>
                <caption class="visually-hidden">{{ metric.label }} across workout sessions</caption>
                <thead>
                  <tr>
                    <th scope="col">Session</th>
                    <th scope="col">Workout</th>
                    <th scope="col">Date</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>

                <tbody>
                  @for (
                    point of chartPoints();
                    track point.sessionId
                  ) {
                    <tr>
                      <td>S{{ point.number }}</td>

                      <td>{{ point.workoutName }}</td>

                      <td>
                        {{ point.recordedAt | date:'d MMM yyyy, HH:mm' }}
                      </td>

                      <td>
                        {{ point.value }} {{ metric.unit }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </details>
        }
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }

    .chart-section {
      display: grid;
      gap: 14px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .chart-section > h3 {
      margin: 0;
      color: var(--text);
      font-size: 1.3rem;
    }

    .chart-section > p {
      margin: 0;
      color: var(--muted);
      line-height: 1.5;
    }

    .chart-selector {
      display: grid;
      gap: 8px;
    }

    .chart-selector label {
      color: var(--muted);
      font-size: 0.9rem;
      font-weight: 600;
    }

    .chart-selector select {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      min-height: 44px;
      padding: 10px 14px;
      color: var(--text);
      background: var(--background);
      border: 1px solid var(--control-border);
      border-radius: 8px;
      font: inherit;
      cursor: pointer;
    }

    .chart-selector select:focus {
      outline: 1px solid var(--primary);
      border-color: var(--primary);
    }

    .chart-stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .chart-stat {
      display: grid;
      gap: 8px;
      min-width: 0;
      padding: 16px;
      background: var(--background);
      border: 1px solid var(--border);
      border-radius: 10px;
    }

    .chart-stat span {
      color: var(--muted);
      font-size: 0.85rem;
    }

    .chart-stat strong {
      color: var(--primary);
      font-size: 1.7rem;
      overflow-wrap: anywhere;
    }

    .chart-container {
      display: grid;
      gap: 12px;
      min-width: 0;
      padding: 18px;
      background: var(--background);
      border: 1px solid var(--border);
      border-radius: 10px;
    }

    .chart-container h4 {
      margin: 0;
      color: var(--text);
    }

    .chart-container svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }

    .chart-plot {
      min-width: 0;
      max-width: 100%;
      overflow-x: auto;
    }

    .chart-plot:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }

    .grid-line {
      stroke: var(--border);
      stroke-width: 1;
      stroke-dasharray: 4 4;
    }

    .axis-line {
      stroke: var(--muted);
      stroke-width: 1;
    }

    .axis-label {
      fill: var(--muted);
      font-size: 11px;
    }

    .chart-area {
      fill: var(--primary);
      fill-opacity: 0.08;
    }

    .chart-line {
      fill: none;
      stroke: var(--primary);
      stroke-width: 2.5;
      stroke-linejoin: round;
      stroke-linecap: round;
    }

    .chart-point {
      fill: var(--primary);
      stroke: var(--background);
      stroke-width: 2;
    }

    .point-label {
      fill: var(--primary);
      font-size: 12px;
      font-weight: 600;
    }

    .chart-caption {
      margin: 0;
      text-align: center;
      color: var(--muted);
      font-size: 0.8rem;
    }

    .chart-details {
      min-width: 0;
      padding: 12px;
      background: var(--background);
      border: 1px solid var(--border);
      border-radius: 8px;
    }

    .chart-details summary {
      color: var(--primary);
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
    }

    .chart-details summary:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 4px;
    }

    .chart-table-container {
      overflow-x: auto;
      min-width: 0;
      max-width: 100%;
      margin-top: 12px;
    }

    table {
      width: 100%;
      min-width: 540px;
      border-collapse: collapse;
      font-size: 0.85rem;
    }

    th,
    td {
      padding: 10px;
      text-align: left;
      border-bottom: 1px solid var(--border);
    }

    th {
      color: var(--muted);
    }

    td {
      color: var(--text);
    }

    td:last-child {
      color: var(--primary);
      font-weight: 600;
      white-space: nowrap;
    }

    .chart-empty {
      padding: 24px 16px;
      text-align: center;
      border: 1px dashed var(--border);
      border-radius: 8px;
      background: var(--background);
    }

    .chart-empty p {
      margin: 0;
      color: var(--muted);
    }

    @media (max-width: 600px) {
      .chart-container svg {
        min-width: 640px;
      }

      .chart-container {
        padding: 10px;
      }

      .chart-stat {
        padding: 12px;
      }

      .chart-stat strong {
        font-size: 1.3rem;
      }

      .chart-stat span {
        font-size: 0.85rem;
      }
    }
  `]
})
export class PerformanceChart {
  private readonly performanceService =
    inject(PerformanceService);

  readonly exerciseId = input.required<string>();

  protected readonly requestedMetric = signal('');

  private readonly exerciseEntries = computed(() =>
    this.performanceService.getExerciseEntries(
      this.exerciseId()
    )
  );

  protected readonly availableMetrics = computed(() => {
    const entries = this.exerciseEntries();

    const metrics: ChartMetric[] = [
      {
        id: 'best-set',
        label: 'Best Single Set',
        unit: 'reps',
        aggregation: 'maximum'
      },
      {
        id: 'total-reps',
        label: 'Total Repetitions',
        unit: 'reps',
        aggregation: 'sum'
      },
      {
        id: 'longest-hold',
        label: 'Longest Isometric Hold',
        unit: 's',
        aggregation: 'maximum'
      },
      {
        id: 'total-time',
        label: 'Recorded Exercise Time',
        unit: 's',
        aggregation: 'sum'
      }
    ];

    const amrapDurations = new Set<number>();

    for (const entry of entries) {
      const block = entry.block;

      if (
        block.kind === 'amrap' &&
        block.mode === 'max-output' &&
        block.metric === 'reps' &&
        Number.isFinite(block.seconds) &&
        block.seconds > 0
      ) {
        amrapDurations.add(block.seconds);
      }
    }

    for (
      const seconds of [...amrapDurations].sort(
        (first, second) => first - second
      )
    ) {
      metrics.push({
        id: `amrap:${seconds}`,
        label: `Timed AMRAP - ${this.formatDuration(seconds)}`,
        unit: 'reps',
        aggregation: 'maximum'
      });
    }

    return metrics.filter(metric =>
      entries.some(entry =>
        this.getEntryValue(entry, metric.id) !== undefined
      )
    );
  });

  protected readonly selectedMetric = computed(() => {
    const metrics = this.availableMetrics();

    return metrics.find(
      metric => metric.id === this.requestedMetric()
    ) ?? metrics[0];
  });

  protected readonly selectedSeries = computed(() => {
    const metric = this.selectedMetric();

    if (!metric) {
      return [];
    }

    const groups = new Map<string, SessionPoint>();

    for (const entry of this.exerciseEntries()) {
      const value = this.getEntryValue(entry, metric.id);

      if (value === undefined) {
        continue;
      }

      const previous = groups.get(entry.sessionId);

      if (previous) {
        groups.set(entry.sessionId, {
          ...previous,
          value: metric.aggregation === 'maximum'
            ? Math.max(previous.value, value)
            : previous.value + value
        });
      } else {
        groups.set(entry.sessionId, {
          sessionId: entry.sessionId,
          workoutName: entry.workoutName,
          recordedAt: entry.recordedAt,
          value
        });
      }
    }

    return [...groups.values()].sort(
      (first, second) =>
        Date.parse(first.recordedAt) -
        Date.parse(second.recordedAt)
    );
  });

  protected readonly visibleSessions = computed(
    () => this.selectedSeries().slice(-12)
  );

  protected readonly latestValue = computed(
    () => this.visibleSessions().at(-1)?.value ?? 0
  );

  protected readonly bestValue = computed(() =>
    this.visibleSessions().reduce(
      (best, point) => Math.max(best, point.value),
      0
    )
  );

  private readonly chartMaximum = computed(() =>
    Math.max(
      4,
      Math.ceil(this.bestValue() / 4) * 4
    )
  );

  protected readonly chartTicks = computed(() =>
    Array.from({ length: 5 }, (_, index) => ({
      value: this.chartMaximum() / 4 * index,
      y: 192 - index * 42
    }))
  );

  protected readonly chartPoints = computed(() => {
    const sessions = this.visibleSessions();
    const maximum = this.chartMaximum();

    return sessions.map((session, index) => ({
      ...session,
      number: index + 1,
      x: sessions.length === 1
        ? 340
        : 76 + index / (sessions.length - 1) * 528,
      y: 192 - session.value / maximum * 168
    }));
  });

  protected readonly chartLine = computed(() =>
    this.chartPoints().map(
      point => `${point.x},${point.y}`
    ).join(' ')
  );

  protected readonly chartArea = computed(() => {
    const points = this.chartPoints();

    if (points.length === 0) {
      return '';
    }

    return [
      `${points[0].x},192`,
      this.chartLine(),
      `${points[points.length - 1].x},192`
    ].join(' ');
  });

  private getEntryValue(
    entry: PerformanceEntry,
    metricId: string
  ): number | undefined {
    const block = entry.block;
    const result = entry.result;

    switch (metricId) {
      case 'best-set':
        if (
          entry.role === 'work' &&
          (
            block.kind === 'reps' ||
            (
              block.kind === 'amrap' &&
              block.mode === 'max-reps-sets'
            )
          )
        ) {
          return this.validAmount(result.reps);
        }

        return undefined;

      case 'total-reps':
        return this.validAmount(result.reps);

      case 'longest-hold':
        if (
          block.kind === 'hold' &&
          entry.role === 'work'
        ) {
          return this.validAmount(result.seconds);
        }

        return undefined;

      case 'total-time':
        return this.validAmount(result.seconds);

      default:
        if (
          block.kind === 'amrap' &&
          block.mode === 'max-output' &&
          block.metric === 'reps' &&
          entry.role === 'work' &&
          metricId === `amrap:${block.seconds}`
        ) {
          return this.validAmount(result.reps);
        }

        return undefined;
    }
  }

  private validAmount(
    value: number | undefined
  ): number | undefined {
    return (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0
    ) ? value : undefined;
  }

  private formatDuration(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;

    if (minutes === 0) {
      return `${remainder}s`;
    }

    return remainder === 0
      ? `${minutes}m`
      : `${minutes}m ${remainder}s`;
  }
}
