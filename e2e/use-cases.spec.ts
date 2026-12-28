import { expect, test } from '@playwright/test';
import { FakeSupabase } from './fakeSupabase';

test('the use cases page has featured stories, search, filters and pages of picture cards @phone', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/use-cases');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('solved step by step');

  // Featured stories, each with a photo and a link to the scenario.
  const featured = page.locator('#featured article');
  await expect(featured).toHaveCount(3);
  await expect(featured.first().locator('img')).toHaveAttribute('src', /\/use-cases\/readmissions-1200\.webp$/);

  // Browse: nine picture cards to a page, with a count like the reference layout.
  const browse = page.locator('#browse');
  const cards = browse.locator('ul a[href^="/use-cases/"]');
  await expect(cards).toHaveCount(9);
  await expect(browse.getByText('Displaying 1–9 (40)')).toBeVisible();
  await browse.getByRole('button', { name: 'Page 2' }).click();
  await expect(cards).toHaveCount(9);
  await expect(browse.getByText('Displaying 10–18 (40)')).toBeVisible();
  await browse.getByRole('button', { name: 'Page 5' }).click();
  await expect(cards).toHaveCount(4);
  await expect(browse.getByText('Displaying 37–40 (40)')).toBeVisible();

  // The filter narrows the list and is kept in the address.
  const filters = page.getByRole('group', { name: 'Filter by industry' });
  await filters.getByRole('button', { name: /^Healthcare/ }).click();
  await expect(cards).toHaveCount(9);
  await expect(browse.getByText('Displaying 1–9 (12)')).toBeVisible();
  await expect(page).toHaveURL(/\?industry=healthcare$/);
  await filters.getByRole('button', { name: /^Public sector/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Building permits take longer to approve');
  await filters.getByRole('button', { name: /^All industries/ }).click();

  // Search finds scenarios by what they are about.
  const search = page.getByRole('searchbox', { name: 'Search use cases' });
  await search.fill('deliveries');
  await expect(cards).toHaveCount(1);
  await search.fill('zzz nothing');
  await expect(browse.getByText(/Nothing matches/)).toBeVisible();
  await browse.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(cards).toHaveCount(9);

  // Every scenario's photos are served (cards further down load lazily, so
  // ask for the files directly).
  const ids = await page.locator('#browse ul a[href^="/use-cases/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('/').pop()!));
  for (const id of ids) {
    for (const w of [640, 1200]) {
      const res = await page.request.get(`/use-cases/${id}-${w}.webp`);
      expect(res.status(), `${id}-${w}`).toBe(200);
      expect(res.headers()['content-type']).toContain('image/webp');
    }
  }

  // A card opens the scenario on a new page.
  await cards.filter({ hasText: 'Critical lab results wait too long to be seen' }).click();
  await expect(page).toHaveURL(/\/use-cases\/lab-results$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Critical lab results wait too long to be seen' })).toBeVisible();
  // The business problem: key numbers, why it was missed, what it costs.
  await expect(page.locator('#problem-title')).toBeVisible();
  await expect(page.locator('dl[aria-label^="Key numbers"] dt')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Why nobody acted yet' })).toBeVisible();
  await expect(page.locator('#problem').getByRole('heading', { name: 'What it costs if nothing changes' })).toBeVisible();
  await expect(page.locator('#problem ul.grid > li')).toHaveCount(3);
  // The solution: four steps, each with its own visual.
  await expect(page.locator('#solution li[id^="step-"]')).toHaveCount(4);
  await expect(page.locator('#step-2 figure')).toContainText('What’s driving it');
  await expect(page.locator('#step-3 figure')).toContainText('Action plan');
  await expect(page.locator('#step-4 svg[role="img"]')).toHaveAttribute('aria-label', /before and after the fix/);
  // The result and the tools used.
  await expect(page.locator('#result')).toContainText('From first warning to result');
  await expect(page.getByRole('heading', { level: 2, name: 'SigmaSense tools used here' })).toBeVisible();

  // Next goes to the following scenario; the breadcrumb leads back to the list.
  await page.getByRole('navigation', { name: 'More scenarios' }).getByRole('link', { name: /Next/ }).click();
  await expect(page).toHaveURL(/\/use-cases\/surgery-starts$/);
  await expect(page.getByRole('heading', { level: 1, name: 'First operations of the day keep starting late' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Healthcare' }).click();
  await expect(page).toHaveURL(/\/use-cases\?industry=healthcare$/);
  await expect(cards).toHaveCount(9);
  await expect(browse.getByText('Displaying 1–9 (12)')).toBeVisible();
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

test('the Use Cases menu lists every scenario and opens its page', async ({ page }) => {
  const fake = new FakeSupabase();
  await fake.install(page);
  await page.goto('/');
  await page.getByText('Use Cases', { exact: true }).first().hover();
  const links = page.locator('nav a[href^="/use-cases/"]');
  await expect(links).toHaveCount(40);
  // Grouped under industry headings that open the filtered list.
  await expect(page.locator('nav a[href="/use-cases?industry=energy"]').first()).toContainText('Energy and utilities');
  await links.filter({ hasText: 'More callers hang up before they reach someone' }).click();
  await expect(page).toHaveURL(/\/use-cases\/customer-service$/);
  await expect(page.getByRole('heading', { level: 1, name: 'More callers hang up before they reach someone' })).toBeVisible();
});
