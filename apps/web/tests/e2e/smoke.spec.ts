import { expect, test } from '@playwright/test';

test.describe('Aligarh Doctor Finder E2E', () => {
  test('renders home, switches EN/HI, searches symptom, and opens doctor profile + emergency page', async ({
    page,
  }) => {
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Aligarh');

    // Language switch to Hindi
    await page.getByLabel('Switch language').click();
    await expect(page).toHaveURL(/\/hi/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('अलीगढ़');

    // Switch back to English and search
    await page.getByLabel('Switch language').click();
    await expect(page).toHaveURL(/\/en/);

    const search = page.getByRole('searchbox');
    await search.fill('chest pain');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/en\/search\?q=chest(\+|%20)pain/);
    await expect(page.getByText(/Dr\./).first()).toBeVisible();

    // Filter changes use the server-rendered results without a duplicate browser API call.
    const apiCalls: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname.endsWith('/api/v1/search')) apiCalls.push(url.pathname);
    });
    await page.getByRole('combobox').first().selectOption('cardiologist');
    await expect(page).toHaveURL(/specialty=cardiologist/);
    expect(apiCalls).toEqual([]);

    // Visit doctor profile & verify sticky/book action
    await page.getByRole('link', { name: 'View Profile' }).first().click();
    await expect(page).toHaveURL(/\/en\/doctor\//);
    await expect(page.getByText(/^Verified \(/)).toBeVisible();
    await expect(page.locator('.leaflet-container')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show clinic map' }).click();
    await expect(page.locator('.leaflet-container')).toBeVisible();

    // Emergency page
    await page.goto('/en/emergency');
    await expect(page.locator('a[href="tel:108"]')).toBeVisible();
  });
});

test('sample mode cannot submit a booking or request a login code', async ({ page }) => {
  const response = await page.goto('/en');
  test.skip(!response?.headers()['x-robots-tag']?.includes('noindex'), 'Only applies to preview builds');
  await expect(page.getByText(/Sample directory/)).toBeVisible();
  await page.getByRole('link', { name: 'Book Appointment' }).first().click();
  await expect(page.getByText(/Booking is disabled/)).toBeVisible();
  await page.goto('/en/bookings');
  await expect(page.getByText(/Sign-in is disabled/)).toBeVisible();
  await expect(page.locator('input[type=tel]')).toHaveCount(0);
});
