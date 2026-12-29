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
