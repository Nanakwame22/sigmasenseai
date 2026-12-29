import { test, expect } from '@playwright/test';
import { EMAIL, FakeSupabase } from './fakeSupabase';

test('recovery request, one-time exchange, password validation and sign-out', async ({ page }) => {
  await new FakeSupabase().install(page);
  await page.goto('/auth/forgot-password');
  await page.locator('input[type=email]').fill(EMAIL);
  const request = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/auth/v1/recover'));
  await page.getByRole('button', { name: /send reset link/i }).click();
  const redirect = new URL((await request).url()).searchParams.get('redirect_to');
  expect(redirect).toBe(new URL('/auth/reset-password', page.url()).href);
  await expect(page.getByText('Reset Link Sent!')).toBeVisible();
  await page.goto(redirect + '?code=fixture-code');
  await page.getByLabel('New password').fill('example-test-1234');
  await page.getByLabel('Confirm password').fill('example-test-1999');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
  await page.getByLabel('Confirm password').fill('example-test-1234');
  const logout = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/auth/v1/logout'));
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('Password updated')).toBeVisible();
  await logout;
});

test('opening reset directly does not authorize a password change', async ({ page }) => {
  await new FakeSupabase().install(page, { signedIn: true });
  await page.goto('/auth/reset-password');
  await expect(page.getByRole('alert')).toContainText('invalid or expired');
  await expect(page.getByLabel('New password')).toHaveCount(0);
});

test('CSV preview, import and repeat preview with six dated readings', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page, { signedIn: true });
  let saved = 0;
  const calls: boolean[] = [];
  await page.route('**/rest/v1/rpc/ss_import_readings', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const {p_rows, p_dry_run} = route.request().postDataJSON();
    expect(p_rows.map((r: {value:number}) => r.value)).toEqual([30,31,36,38,40,42]);
    calls.push(p_dry_run);
    const added = 6 - saved;
    if (!p_dry_run) saved += added;
    await route.fulfill({ headers: {'access-control-allow-origin':'*'}, json: {
      readings_added: added, readings_in_file: 6, readings_skipped: 6 - added,
      first_at: p_rows[0].timestamp, last_at: p_rows[5].timestamp,
      metrics: [{name:'QA queue time', is_new:false, in_file:6, new_readings:added, last_at:p_rows[5].timestamp}],
    }});
  });
  await page.goto('/dashboard/metrics');
  const dialog = page.getByRole('dialog');
  for (const repeat of [false, true]) {
    await page.getByRole('button', { name: /Import readings/i }).first().click();
    await dialog.locator('input[type=file]').setInputFiles({
      name:'readings.csv', mimeType:'text/csv',
      buffer:Buffer.from('Date,QA queue time\n2025-12-22,30\n2025-12-23,31\n2025-12-24,36\n2025-12-25,38\n2025-12-26,40\n2025-12-27,42'),
    });
    await dialog.getByRole('button', {name:'Preview'}).click();
    if (repeat) {
      await expect(dialog.getByRole('button', {name:'Nothing new to add'})).toBeDisabled();
    } else {
      await dialog.getByRole('button', {name:'Import 6 readings'}).click();
      await expect(dialog).toContainText('Added 6 readings');
      await dialog.getByRole('button', {name:'Done'}).click();
    }
  }
  expect(calls).toEqual([true,false,true]);
});
