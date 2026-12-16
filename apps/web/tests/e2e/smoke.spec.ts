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

    await page.goto('/en/search?q=chest%20pain');
    await expect(page.getByText(/Dr\./).first()).toBeVisible();

    // Visit doctor profile & verify sticky/book action
    await page.getByRole('link', { name: 'View Profile' }).first().click();
    await expect(page).toHaveURL(/\/en\/doctor\//);
    await expect(page.getByText(/Verified/)).toBeVisible();

    // Emergency page
    await page.goto('/en/emergency');
    await expect(page.getByText('108')).toBeVisible();
  });
});
