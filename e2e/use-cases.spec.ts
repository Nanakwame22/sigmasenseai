import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fakeSupabase';

test('the use cases page walks through each scenario @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('first warning');
  for (const title of [
    'Heart-failure readmissions are creeping up',
    'Waits climb every evening',
    'A packaging line suddenly makes more defects',
    'On-time deliveries slip, and a data feed goes quiet',
  ]) {
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeAttached();
  }

  // Each scenario has four steps, and the extra detail opens on request.
  const readmissions = page.locator('#healthcare');
  await expect(readmissions.locator('ol > li')).toHaveCount(4);
  const detail = readmissions.getByText(/CPI readmission check counts high-risk patients/);
  await expect(detail).toBeHidden();
  await readmissions.getByText('More detail').first().click();
  await expect(detail).toBeVisible();

  // Links from the site menu and footer still land somewhere.
  for (const id of ['healthcare', 'manufacturing', 'supply-chain', 'retail', 'financial', 'technology']) {
    await expect(page.locator(`#${id}`)).toBeAttached();
  }

  // Calls to action go to real pages.
  await expect(page.getByRole('link', { name: 'Start free trial' })).toHaveAttribute('href', '/auth/signup');
  await page.getByRole('button', { name: 'Book a demo' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Book a Demo' })).toBeVisible();
});

test('a scenario link from the menu scrolls to that scenario', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases#manufacturing');
  await expect(page.getByRole('heading', { level: 2, name: 'A packaging line suddenly makes more defects' })).toBeInViewport();
});
