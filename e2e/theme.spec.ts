import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fakeSupabase';

const isDark = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.classList.contains('dark'));
const pageBackground = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.getElementById('workspace-main')!).backgroundColor);

test('the workspace can switch to dark, remembers it, and the website stays light @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page, { signedIn: true });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  expect(await isDark(page)).toBe(false);
  const light = await pageBackground(page);

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
  expect(await isDark(page)).toBe(true);
  expect(await pageBackground(page)).not.toBe(light);

  // Kept after a reload, with no light flash: the class is set before the app starts.
  await page.reload();
  expect(await isDark(page)).toBe(true);

  // Leaving the workspace returns the site to its normal colours.
  await page.goto('/');
  expect(await isDark(page)).toBe(false);
});

test('the top-bar button switches between light and dark @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page, { signedIn: true });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  expect(await isDark(page)).toBe(true);
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  expect(await isDark(page)).toBe(false);
});

test('"System" follows the device setting', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page, { signedIn: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  expect(await isDark(page)).toBe(true);

  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => isDark(page)).toBe(false);

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  expect(await isDark(page)).toBe(true);
  await page.getByRole('radio', { name: 'Light' }).click();
  expect(await isDark(page)).toBe(false);
});
