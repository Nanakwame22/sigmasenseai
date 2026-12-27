import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fakeSupabase';

// The database hides a workspace's data from a blocked session; the access
// gate explains why and lets the member fix it without leaving the page.

test('a member on a network outside the allow-list sees why and their address @phone', async ({ page }) => {
  const fake = new FakeSupabase({ problems: ['ip_blocked'], ip: '198.51.100.9' });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard');

  await expect(page.getByRole('heading', { name: 'Not on an approved network' })).toBeVisible();
  await expect(page.getByText('198.51.100.9')).toBeVisible();

  // Once an admin adds the address, "Check again" lets them in.
  fake.problems = [];
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('heading', { name: 'Not on an approved network' })).toBeHidden();
});

test('a member who has two-factor on enters a code to open the workspace', async ({ page }) => {
  const fake = new FakeSupabase({ twoFactor: true, problems: ['two_factor'] });
  await fake.install(page, { signedIn: true });
  fake.aal = 'aal1';
  await page.goto('/dashboard');

  await expect(page.getByRole('heading', { name: 'Enter your two-factor code' })).toBeVisible();
  await page.getByLabel('Authentication code').fill('123456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your two-factor code' })).toBeHidden();
  expect(fake.aal).toBe('aal2');
});

test('an expired password must be changed, and weak ones are refused', async ({ page }) => {
  const fake = new FakeSupabase({ problems: ['password_expired'] });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard');

  await expect(page.getByRole('heading', { name: 'Your password has expired' })).toBeVisible();
  await page.getByLabel('New password', { exact: true }).fill('short1');
  await page.getByLabel('Confirm new password').fill('short1');
  await page.getByRole('button', { name: 'Set new password and continue' }).click();
  await expect(page.getByRole('alert')).toContainText(/12 characters/i);

  fake.problems = [];
  await page.getByLabel('New password', { exact: true }).fill('a-much-longer-pass-2026');
  await page.getByLabel('Confirm new password').fill('a-much-longer-pass-2026');
  await page.getByRole('button', { name: 'Set new password and continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your password has expired' })).toBeHidden();
});

test('sign out from the blocked screen returns to the sign-in page', async ({ page }) => {
  const fake = new FakeSupabase({ problems: ['ip_blocked'] });
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Sign out' }).last().click();
  await expect(page).toHaveURL(/\/(auth\/login)?$/);
});
