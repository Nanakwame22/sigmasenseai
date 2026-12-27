import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fakeSupabase';

test('scenarios are grouped by industry and open when clicked @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('first warning');

  // All twelve start closed, grouped under their industries.
  const toggles = page.locator('#scenarios h3 > button[aria-expanded]');
  await expect(toggles).toHaveCount(12);
  await expect(page.locator('#scenarios button[aria-expanded="true"]')).toHaveCount(0);
  for (const group of ['Healthcare', 'Manufacturing', 'Supply chain', 'Financial services', 'Retail', 'Technology', 'Customer service']) {
    await expect(page.getByRole('heading', { level: 3, name: new RegExp(`^${group} ·`) })).toBeVisible();
  }

  // Opening one shows its four steps and puts it in the address.
  const lab = page.getByRole('button', { name: /Critical lab results wait too long/ });
  await lab.click();
  await expect(lab).toHaveAttribute('aria-expanded', 'true');
  const panel = page.getByRole('region', { name: /Critical lab results wait too long/ });
  await expect(panel.locator('ol > li')).toHaveCount(4);
  await expect(page).toHaveURL(/#lab-results$/);

  // Opening another closes the first.
  const downtime = page.getByRole('button', { name: /Unplanned downtime keeps creeping up/ });
  await downtime.click();
  await expect(downtime).toHaveAttribute('aria-expanded', 'true');
  await expect(lab).toHaveAttribute('aria-expanded', 'false');

  // Clicking it again closes it.
  await downtime.click();
  await expect(downtime).toHaveAttribute('aria-expanded', 'false');

  // The industry filter narrows the list.
  const filters = page.getByRole('group', { name: 'Filter by industry' });
  await filters.getByRole('button', { name: /^Retail/ }).click();
  await expect(toggles).toHaveCount(1);
  await filters.getByRole('button', { name: /^All industries/ }).click();
  await expect(toggles).toHaveCount(12);

  // Calls to action go to real pages.
  await expect(page.getByRole('link', { name: 'Start free trial' }).last()).toHaveAttribute('href', '/auth/signup');
  await page.getByRole('button', { name: 'Book a demo' }).last().click();
  await expect(page.getByRole('dialog', { name: 'Book a Demo' })).toBeVisible();
});

test('a link to a scenario opens it and scrolls to it', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  // The menu and footer use these addresses.
  await page.goto('/use-cases#manufacturing');
  const item = page.getByRole('button', { name: /A packaging line suddenly makes more defects/ });
  await expect(item).toHaveAttribute('aria-expanded', 'true');
  await expect(item).toBeInViewport();

  for (const id of ['healthcare', 'supply-chain', 'retail', 'financial', 'technology']) {
    await expect(page.locator(`#${id}`)).toBeAttached();
  }
});
