import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fakeSupabase';

test('the use cases list is grouped by industry and each scenario opens its own page @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('first warning');

  const cards = page.locator('#scenarios a[href^="/use-cases/"]');
  await expect(cards).toHaveCount(12);
  for (const group of ['Healthcare', 'Manufacturing', 'Supply chain', 'Financial services', 'Retail', 'Technology', 'Customer service']) {
    await expect(page.getByRole('heading', { level: 3, name: new RegExp(`^${group} ·`) })).toBeVisible();
  }

  // The filter narrows the list and is kept in the address.
  const filters = page.getByRole('group', { name: 'Filter by industry' });
  await filters.getByRole('button', { name: /^Healthcare/ }).click();
  await expect(cards).toHaveCount(4);
  await expect(page).toHaveURL(/\?industry=healthcare$/);
  await filters.getByRole('button', { name: /^All industries/ }).click();
  await expect(cards).toHaveCount(12);

  // A card opens the scenario on a new page.
  await page.getByRole('link', { name: /Critical lab results wait too long to be seen/ }).click();
  await expect(page).toHaveURL(/\/use-cases\/lab-results$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Critical lab results wait too long to be seen' })).toBeVisible();
  await expect(page.locator('main ol > li').filter({ has: page.getByRole('heading', { level: 3 }) })).toHaveCount(4);

  // Next goes to the following scenario; the breadcrumb leads back to the list.
  await page.getByRole('navigation', { name: 'More scenarios' }).getByRole('link', { name: /Next/ }).click();
  await expect(page).toHaveURL(/\/use-cases\/downtime$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Unplanned downtime keeps creeping up' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Manufacturing' }).click();
  await expect(page).toHaveURL(/\/use-cases\?industry=manufacturing$/);
  await expect(cards).toHaveCount(2);
});

test('scenario pages offer a demo and a trial', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases/readmissions');
  await expect(page.getByRole('heading', { level: 1, name: 'Heart-failure readmissions are creeping up' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start free trial' }).last()).toHaveAttribute('href', '/auth/signup');
  await page.getByRole('button', { name: 'Book a demo' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Book a Demo' })).toBeVisible();
});

test('old links to sections of the page forward to the scenario pages', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases#manufacturing');
  await expect(page).toHaveURL(/\/use-cases\/packaging-defects$/);
  await page.goto('/use-cases#lab-results');
  await expect(page).toHaveURL(/\/use-cases\/lab-results$/);
  // An unknown scenario goes back to the list.
  await page.goto('/use-cases/not-a-scenario');
  await expect(page).toHaveURL(/\/use-cases$/);
});
