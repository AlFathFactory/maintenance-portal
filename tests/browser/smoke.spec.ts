import { expect, test } from '@playwright/test';

test('anonymous visitors cannot open protected HSE or Maintenance routes', async ({ page }) => {
  for (const route of [
    '#/hse',
    '#/hse/approvals',
    '#/hse/checklist/00000000-0000-4000-8000-000000000001',
    '#/hse/equipment-types',
    '#/dashboard',
  ]) {
    await page.goto(`/${route}`);
    await expect(page).toHaveURL(/#\/access-denied$/);
    await expect(page.locator('main.access-page')).toBeVisible();
  }
});

test('invalid public QR route is available in Arabic and English', async ({ page }) => {
  await page.goto('/#/qr/invalid');
  await expect(page.locator('.public-qr-state h1')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('.public-qr-state h1')).toBeVisible();
});

for (const width of [375, 768, 1366]) {
  test(`public access pages fit ${width}px without horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/hse');
    await expect(page.locator('main.access-page')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.goto('/#/qr/invalid');
    await expect(page.locator('.public-qr-state')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test('unsaved inspection guard blocks link and browser history navigation', async ({ page }) => {
  await page.goto('/tests/browser/fixtures/navigation.html#/next');
  await page.getByRole('link', { name: 'Edit inspection' }).click();
  await page.getByRole('textbox', { name: 'Answer' }).fill('Faulty');

  const linkDialog = page.waitForEvent('dialog');
  const blockedLink = page.getByRole('link', { name: 'Next page' }).click();
  await (await linkDialog).dismiss();
  await blockedLink;
  await expect(page.getByRole('textbox', { name: 'Answer' })).toHaveValue('Faulty');

  const historyDialog = page.waitForEvent('dialog');
  const blockedHistory = page.goBack();
  await (await historyDialog).dismiss();
  await blockedHistory;
  await expect(page.getByRole('textbox', { name: 'Answer' })).toHaveValue('Faulty');

  const acceptedDialog = page.waitForEvent('dialog');
  const acceptedLink = page.getByRole('link', { name: 'Next page' }).click();
  await (await acceptedDialog).accept();
  await acceptedLink;
  await expect(page).toHaveURL(/#\/next$/);
  await expect(page.getByRole('link', { name: 'Edit inspection' })).toBeVisible();
});
