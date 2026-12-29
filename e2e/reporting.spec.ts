import { expect, test } from '@playwright/test';
import { FakeSupabase, ORG_ID } from './fakeSupabase';

const emptyMetric = {
  id: 'qa-satisfaction', organization_id: ORG_ID, name: 'Patient Satisfaction Score',
  target_value: 90, current_value: 0, unit: '%',
};

test('Control does not turn a definition into a stable process @phone', async ({ page }) => {
  const fake = new FakeSupabase({ tables: { metrics: [emptyMetric] } });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard/control');
  await expect(page.getByText(/No valid readings yet/)).toBeVisible();
  await expect(page.getByText(/currently stable|meeting target|meeting or beating|drift risk/i)).toHaveCount(0);
});

test('no alerts and no readings do not imply normal operation', async ({ page }) => {
  const fake = new FakeSupabase({
    tables: { metrics: [emptyMetric] },
    rpc: { ss_data_freshness: { metrics: {}, metrics_with_data: 0, stale_count: 0, newest_at: null } },
  });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard');
  await expect(page.getByText(/1 awaiting readings/)).toBeVisible();
  await expect(page.getByText(/all systems normal|^1 active$|^live$/i)).toHaveCount(0);
});

test('switching to an overdue metric clears the previous target verdict', async ({ page }) => {
  const metrics = [emptyMetric, { ...emptyMetric, id: 'qa-wait', name: 'Wait time', unit: 'min' }];
  const metric_data = metrics.flatMap(metric => Array.from({ length: 20 }, (_, i) => ({
    organization_id: ORG_ID, metric_id: metric.id, value: 70 + i % 4,
    timestamp: new Date(Date.UTC(2025, 0, 20 - i)).toISOString(),
  })));
  const last_at = metric_data[0].timestamp;
  const fake = new FakeSupabase({
    tables: { metrics, metric_data },
    rpc: { ss_data_freshness: { metrics: {
      'qa-satisfaction': { last_at, is_stale: false },
      'qa-wait': { last_at, is_stale: true },
    } } },
  });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard/control');
  await expect(page.getByText('Outside target', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Metric', exact: true }).selectOption('qa-wait');
  await expect(page.getByText(/Readings are overdue/)).toBeVisible();
  await expect(page.getByText(/Outside target|Meeting target|Statistical Process Control Lab/)).toHaveCount(0);
});
