import { expect, test } from '@playwright/test';
import { FakeSupabase, ORG_ID } from './fakeSupabase';

// Alerts are raised on the server (scheduled checks against metric readings),
// so here the metric side and the alert side are checked as the user sees
// them: adding a metric sends the right record, and an alert raised for that
// metric can be found and resolved.

test('adding a metric saves it to the workspace and lists it', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard/metrics');

  await page.getByRole('button', { name: 'Add Metric' }).first().click();
  await expect(page.getByRole('heading', { name: 'Add New Metric' })).toBeVisible();
  await page.getByPlaceholder('e.g., Patient Wait Time').fill('ED door-to-doctor time');
  await page.getByPlaceholder('Brief description of the metric').fill('Minutes from arrival to first clinician.');
  const numbers = page.locator('form input[type="number"]');
  await numbers.nth(0).fill('42');
  await numbers.nth(1).fill('30');
  await page.getByPlaceholder('e.g., minutes, %, count').fill('minutes');
  await page.locator('form').getByRole('button', { name: 'Add Metric' }).click();

  await expect(page.getByText('Metric added successfully')).toBeVisible();
  await expect(page.getByText('ED door-to-doctor time').first()).toBeVisible();

  const insert = fake.writes.find((w) => w.method === 'POST' && w.table === 'metrics');
  expect(insert?.body).toEqual([expect.objectContaining({
    name: 'ED door-to-doctor time', current_value: 42, target_value: 30, unit: 'minutes', organization_id: ORG_ID,
  })]);
});

test('an alert raised for a metric can be resolved with a note @phone', async ({ page }) => {
  const fake = new FakeSupabase({
    tables: {
      metrics: [{ id: 'm-1', organization_id: ORG_ID, name: 'ED door-to-doctor time', current_value: 42, target_value: 30, unit: 'minutes', created_at: '2026-12-01T00:00:00Z' }],
      alerts: [{
        id: 'al-1', organization_id: ORG_ID, metric_id: 'm-1', title: 'ED door-to-doctor time is above target',
        description: '42 minutes against a target of 30.', severity: 'high', alert_type: 'warning', category: 'performance',
        status: 'new', is_read: false, created_at: new Date(Date.now() - 600_000).toISOString(),
      }],
    },
  });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard/alerts');

  await expect(page.locator('#workspace-main').getByRole('heading', { name: 'Alerts', exact: true })).toBeVisible();
  await expect(page.getByText('ED door-to-doctor time is above target')).toBeVisible();

  await page.getByRole('button', { name: 'Resolve' }).first().click();
  await page.getByPlaceholder(/describe how this alert was resolved/i).fill('Added a second triage nurse for evenings.');
  await page.getByRole('button', { name: 'Mark as Resolved' }).click();
  await expect(page.getByText('Alert resolved successfully')).toBeVisible();

  const update = fake.writes.find((w) => w.method === 'PATCH' && w.table === 'alerts');
  expect(update?.body).toMatchObject({ status: 'resolved', is_read: true, resolution_notes: 'Added a second triage nurse for evenings.' });
  expect(fake.tables.alerts[0].status).toBe('resolved');
});
