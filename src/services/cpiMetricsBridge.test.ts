// The CPI bridge turns CPI domain scores into an organization's metric
// readings, KPIs and alerts. Two bugs here once put demo numbers into real
// workspaces and saved the same reading 98 times; these tests keep them out.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, hasFilter, type Responder } from '../test/fakeSupabase';
import type { CPIDomainSnapshot } from '../hooks/useCPIData';

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('../test/fakeSupabase').fakeSupabase> }));
vi.mock('../lib/supabase', () => ({
  get supabase() { return db.current.client; },
}));
vi.mock('../lib/activeOrganization', () => ({
  fetchOrgMembership: async () => ({ data: { organization_id: ORG } }),
}));

import { CPIMetricsBridge, CPI_METRIC_DEFS } from './cpiMetricsBridge';

const ORG = 'org-1';
const metricId = (key: string) => `metric-${key}`;

/** The org already has every CPI metric, so the bridge inserts none. */
const existingMetrics = CPI_METRIC_DEFS.map(d => ({
  id: metricId(d.key),
  tags: ['cpi-bridge', `cpi-key:${d.key}`],
  created_at: '2026-01-01T00:00:00Z',
}));

function setup(extra: Responder = () => undefined) {
  db.current = fakeSupabase(call => {
    const r = extra(call);
    if (r) return r;
    if (call.table === 'metrics' && call.op === 'select' && hasFilter(call, 'contains', 'tags')) {
      return { data: existingMetrics };
    }
    return undefined;
  });
  return db.current;
}

function domain(over: Partial<CPIDomainSnapshot> = {}): CPIDomainSnapshot {
  return {
    id: 'snap-1',
    domain_id: 'ed',
    risk_score: 72,
    status: 'stable',
    metrics: { 'Average Wait Time': '47 min' },
    predictive_insight: '',
    alerts_count: 0,
    updated_at: '2026-12-20T10:00:00.000Z',
    has_data: true,
    ...over,
  };
}

/** A shared demo snapshot: read from cpi_domain_snapshots with no org. */
const demo = (over: Partial<CPIDomainSnapshot> = {}) =>
  domain({ has_data: undefined, organization_id: null, risk_score: 84, status: 'critical', updated_at: '2026-03-26T23:00:06.233Z', ...over });

beforeEach(() => setup());

describe('runFullSync: only the organization’s own numbers', () => {
  it('stores no readings, snapshots or alerts from the shared demo snapshots', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).runFullSync(
      [demo(), demo({ domain_id: 'lab', risk_score: 55 }), demo({ domain_id: 'staffing', risk_score: 57 })],
      'user-1',
    );
    expect(fake.writes('metric_data')).toHaveLength(0);
    expect(fake.writes('alerts')).toHaveLength(0);
    expect(fake.writes('cpi_domain_snapshots')).toHaveLength(0);
    expect(fake.writes('metrics').filter(c => c.op === 'update')).toHaveLength(0);
  });

  it('stores no readings from another organization’s saved snapshot', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).runFullSync([demo({ organization_id: 'other-org' })], 'user-1');
    expect(fake.writes('metric_data')).toHaveLength(0);
    expect(fake.writes('alerts')).toHaveLength(0);
  });

  it('skips a domain with no input data (placeholder score of 0)', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).runFullSync([domain({ has_data: false, risk_score: 0 })], 'user-1');
    expect(fake.writes('metric_data')).toHaveLength(0);
  });

  it('stores a live domain’s score and sub-metrics, stamped with when the inputs were measured', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).runFullSync([domain()], 'user-1');
    const [insert] = fake.writes('metric_data');
    expect(insert.op).toBe('insert');
    const rows = insert.payload as Array<{ metric_id: string; value: number; timestamp: string; organization_id: string }>;
    expect(rows).toEqual([
      expect.objectContaining({ metric_id: metricId('cpi_ed_risk_score'), value: 72, timestamp: '2026-12-20T10:00:00.000Z', organization_id: ORG }),
      expect.objectContaining({ metric_id: metricId('cpi_ed_wait_time'), value: 47, timestamp: '2026-12-20T10:00:00.000Z', organization_id: ORG }),
    ]);
  });
});

describe('syncDomainSnapshots: never the same reading twice', () => {
  it('does not insert a reading the metric already has at that timestamp', async () => {
    const fake = setup(call =>
      call.table === 'metric_data' && call.op === 'select'
        // Postgres returns the timestamp in its own format; same instant.
        ? { data: [{ metric_id: metricId('cpi_ed_risk_score'), timestamp: '2026-12-20T10:00:00+00:00' }] }
        : undefined,
    );
    const bridge = new CPIMetricsBridge(ORG);
    await bridge.ensureMetricsRegistered();
    await bridge.syncDomainSnapshots([domain()]);
    const rows = fake.writes('metric_data')[0].payload as Array<{ metric_id: string }>;
    expect(rows.map(r => r.metric_id)).toEqual([metricId('cpi_ed_wait_time')]);
  });

  it('writes nothing when every reading already exists (repeat page visits)', async () => {
    const fake = setup(call =>
      call.table === 'metric_data' && call.op === 'select'
        ? { data: [
            { metric_id: metricId('cpi_ed_risk_score'), timestamp: '2026-12-20T10:00:00.000Z' },
            { metric_id: metricId('cpi_ed_wait_time'), timestamp: '2026-12-20T10:00:00.000Z' },
          ] }
        : undefined,
    );
    const bridge = new CPIMetricsBridge(ORG);
    await bridge.ensureMetricsRegistered();
    await bridge.syncDomainSnapshots([domain()]);
    await bridge.syncDomainSnapshots([domain()]);
    expect(fake.writes('metric_data')).toHaveLength(0);
  });

  it('writes nothing if it cannot check for existing readings', async () => {
    const fake = setup(call =>
      call.table === 'metric_data' && call.op === 'select' ? { error: { message: 'timeout' } } : undefined,
    );
    const bridge = new CPIMetricsBridge(ORG);
    await bridge.ensureMetricsRegistered();
    await bridge.syncDomainSnapshots([domain()]);
    expect(fake.writes('metric_data')).toHaveLength(0);
  });

  it('only updates metrics that belong to the organization', async () => {
    const fake = setup();
    const bridge = new CPIMetricsBridge(ORG);
    await bridge.ensureMetricsRegistered();
    await bridge.syncDomainSnapshots([domain()]);
    const updates = fake.writes('metrics').filter(c => c.op === 'update');
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(u.filters).toContainEqual(['eq', 'organization_id', ORG]);
  });
});

describe('ensureMetricsRegistered', () => {
  it('inserts no metrics if it cannot read the existing ones (that is how duplicates start)', async () => {
    const fake = setup(call =>
      call.table === 'metrics' && call.op === 'select' ? { error: { message: 'timeout' } } : undefined,
    );
    await new CPIMetricsBridge(ORG).ensureMetricsRegistered();
    expect(fake.writes('metrics')).toHaveLength(0);
  });
});

describe('syncAlerts: one alert at a time', () => {
  const critical = (over: Partial<CPIDomainSnapshot> = {}) =>
    domain({ status: 'critical', risk_score: 91, updated_at: new Date().toISOString(), freshness_state: 'live', ...over });

  it('raises an alert for a critical domain with no recent alert', async () => {
    const fake = setup();
    const bridge = new CPIMetricsBridge(ORG);
    await bridge.syncAlerts([critical()]);
    const [insert] = fake.writes('alerts');
    expect(insert.payload).toEqual(expect.objectContaining({ organization_id: ORG, severity: 'critical', auto_generated: true }));
  });

  it('does not raise it again while one is open or was raised in the last day', async () => {
    const fake = setup(call => (call.table === 'alerts' && call.op === 'select' ? { data: [{ id: 'a1' }] } : undefined));
    await new CPIMetricsBridge(ORG).syncAlerts([critical()]);
    expect(fake.writes('alerts')).toHaveLength(0);
  });

  it('does not raise one if it cannot check', async () => {
    const fake = setup(call => (call.table === 'alerts' && call.op === 'select' ? { error: { message: 'timeout' } } : undefined));
    await new CPIMetricsBridge(ORG).syncAlerts([critical()]);
    expect(fake.writes('alerts')).toHaveLength(0);
  });

  it('does not raise one from stale data (readings over a day old)', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).syncAlerts([
      critical({ freshness_state: 'stale', updated_at: '2026-01-28T04:05:55Z' }),
      critical({ freshness_state: undefined, updated_at: '2026-01-28T04:05:55Z' }),
    ]);
    expect(fake.writes('alerts')).toHaveLength(0);
  });

  it('still raises one from data a few hours old', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).syncAlerts([critical({ freshness_state: 'delayed' })]);
    expect(fake.writes('alerts')).toHaveLength(1);
  });

  it('ignores stable domains', async () => {
    const fake = setup();
    await new CPIMetricsBridge(ORG).syncAlerts([domain({ status: 'stable' })]);
    expect(fake.writes('alerts')).toHaveLength(0);
  });
});
