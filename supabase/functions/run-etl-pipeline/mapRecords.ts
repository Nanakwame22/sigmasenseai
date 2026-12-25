// Turning source records into metric readings, for the ETL runner.
//
// A pipeline can map one value column (long tables: a metric-name column
// plus a value column) or several value columns, each to its own metric
// (wide tables like the CDC data: one row per week, one column per measure).
//
// Re-running a pipeline must not duplicate readings: dedupePoints compares
// with what is already stored for the same metric and timestamp, skips
// unchanged values and updates values the source has since corrected.

export interface Mapping {
  sourceField: string;
  destinationType: 'metric_name' | 'value' | 'timestamp' | 'unit';
  targetMetricId?: string;
}

export interface DataPoint { metric_id: string; value: number; timestamp: string }

export interface FailureSample { row_index: number; reason: string; [k: string]: unknown }

export interface PlanInput {
  records: Record<string, unknown>[];
  mappings: Mapping[];
  /** Metric ids by exact name (for metric-name columns and auto-created metrics). */
  metricsByName: Map<string, string>;
  parseTimestamp: (raw: unknown) => Date | null;
  now?: () => string;
}

export interface PlanResult {
  points: DataPoint[];
  recordsSuccess: number;
  recordsFailed: number;
  /** Rows with no value in any mapped column (nothing reported then): skipped, not failed. */
  recordsEmpty: number;
  failureSamples: FailureSample[];
  /** Latest value per metric, to refresh metrics.current_value. */
  latest: Map<string, { value: number; timestamp: string }>;
}

export const valueMappingsOf = (mappings: Mapping[]) => mappings.filter((m) => m.destinationType === 'value' && m.sourceField);

/**
 * Metric names to auto-create: a value column with no target metric and no
 * metric-name column is stored under a metric named after the column.
 */
export function autoCreateNames(mappings: Mapping[]): string[] {
  const hasNameColumn = mappings.some((m) => m.destinationType === 'metric_name' && m.sourceField);
  if (hasNameColumn) return [];
  return valueMappingsOf(mappings).filter((m) => !m.targetMetricId).map((m) => m.sourceField.trim()).filter(Boolean);
}

export function planDataPoints(input: PlanInput): PlanResult {
  const valueMappings = valueMappingsOf(input.mappings);
  const nameMapping = input.mappings.find((m) => m.destinationType === 'metric_name' && m.sourceField);
  const tsMapping = input.mappings.find((m) => m.destinationType === 'timestamp' && m.sourceField);
  const now = input.now ?? (() => new Date().toISOString());
  const points: DataPoint[] = [];
  const failureSamples: FailureSample[] = [];
  const latest = new Map<string, { value: number; timestamp: string }>();
  let recordsSuccess = 0, recordsFailed = 0, recordsEmpty = 0;
  const fail = (sample: FailureSample) => { if (failureSamples.length < 5) failureSamples.push(sample); };

  for (const [index, record] of input.records.entries()) {
    let timestamp = now();
    if (tsMapping) {
      const parsed = input.parseTimestamp(record[tsMapping.sourceField]);
      if (parsed) timestamp = parsed.toISOString();
    }
    let wrote = 0, present = 0;
    let firstReason: FailureSample | null = null;
    for (const vm of valueMappings) {
      const raw = record[vm.sourceField];
      // Missing cells are common in wide tables (a measure not reported that week).
      if (raw === undefined || raw === null || raw === '') {
        firstReason ??= { row_index: index, reason: 'Value is missing', value_field: vm.sourceField };
        continue;
      }
      present++;
      const value = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/,/g, ''));
      if (!Number.isFinite(value)) {
        firstReason ??= { row_index: index, reason: 'Mapped value is not numeric', value_field: vm.sourceField, raw_value: raw };
        continue;
      }
      let metricId = vm.targetMetricId;
      if (!metricId && nameMapping && valueMappings.length === 1) {
        const name = String(record[nameMapping.sourceField] ?? '').trim();
        if (!name) { firstReason ??= { row_index: index, reason: 'Metric name is empty', metric_name_field: nameMapping.sourceField }; continue; }
        metricId = input.metricsByName.get(name);
      }
      if (!metricId && !nameMapping) metricId = input.metricsByName.get(vm.sourceField.trim());
      if (!metricId) {
        firstReason ??= { row_index: index, reason: 'No metric target could be resolved', value_field: vm.sourceField };
        continue;
      }
      points.push({ metric_id: metricId, value, timestamp });
      const prev = latest.get(metricId);
      if (!prev || Date.parse(timestamp) >= Date.parse(prev.timestamp)) latest.set(metricId, { value, timestamp });
      wrote++;
    }
    if (wrote > 0) recordsSuccess++;
    else if (present === 0 && valueMappings.length > 0) recordsEmpty++;
    else { recordsFailed++; if (firstReason) fail(firstReason); }
  }
  return { points, recordsSuccess, recordsFailed, recordsEmpty, failureSamples, latest };
}

export interface ExistingReading { id: string; metric_id: string; timestamp: string; value: number | string }

/** Splits points into new readings and corrections of stored ones; unchanged ones are dropped. */
export function dedupePoints(points: DataPoint[], existing: ExistingReading[]) {
  const key = (metricId: string, ts: string) => `${metricId}|${Date.parse(ts)}`;
  const stored = new Map(existing.map((e) => [key(e.metric_id, e.timestamp), e]));
  const inserts: DataPoint[] = [];
  const updates: Array<{ id: string; value: number }> = [];
  const seen = new Set<string>();
  let unchanged = 0;
  for (const p of points) {
    const k = key(p.metric_id, p.timestamp);
    if (seen.has(k)) continue; // the same reading twice in one batch
    seen.add(k);
    const e = stored.get(k);
    if (!e) inserts.push(p);
    else if (Math.abs(Number(e.value) - p.value) > 1e-9) updates.push({ id: e.id, value: p.value });
    else unchanged++;
  }
  return { inserts, updates, unchanged };
}
