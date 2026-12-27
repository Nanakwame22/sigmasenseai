import { expect, test } from '@playwright/test';
import { EMAIL, FakeSupabase } from './fakeSupabase';

async function signIn(page: import('@playwright/test').Page, password = 'correct-horse-42') {
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: /^sign in$/i }).click();
}

test('signs in with a password and opens the dashboard @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
});

test('shows the error for a wrong password and stays on the sign-in page', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await signIn(page, 'wrong-password');
  await expect(page.getByText(/invalid login credentials/i)).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/login/);
});

test('asks for the two-factor code after the password', async ({ page }) => {
  const fake = new FakeSupabase({ twoFactor: true });
  await fake.install(page);
  await signIn(page);

  const code = page.getByLabel('Authentication code');
  await expect(code).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/login/);

  await code.fill('000000');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toContainText(/code is not right/i);

  // Typed the way authenticator apps show it, with a space.
  await code.fill('123 456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(fake.aal).toBe('aal2');
});
