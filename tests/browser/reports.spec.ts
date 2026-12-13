import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('maintenance-portal-language', 'en'));
  await page.route('**/src/features/auth/AuthProvider.tsx*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { useAuth } from "/tests/browser/fixtures/reportData.ts";',
    }),
  );
  await page.route('**/src/services/hse/index.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { hseRepository } from "/tests/browser/fixtures/reportData.ts";',
    }),
  );
});

async function openReports(page: Page, mode = '') {
  await page.goto(
    `/tests/browser/fixtures/reports.html${mode ? `?mode=${mode}` : ''}#/hse/reports`,
  );
  await expect(page.getByRole('heading', { name: 'HSE Reports', exact: true })).toBeVisible();
}
async function expectNoOverflow(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

test('report filters, pagination, validation, and CSV match the visible records', async ({
  page,
}) => {
  await openReports(page);
  const rows = page.locator('.inspection-table tbody tr');
  await expect(rows).toHaveCount(20);
  await page.getByLabel('Rows per page').selectOption('10');
  await expect(rows).toHaveCount(10);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Showing 11–20 of 23')).toBeVisible();
  await page.getByRole('searchbox').fill('CHAIN-023');
  await expect(rows).toHaveCount(1);
  await expect(page.getByText('Showing 1–1 of 1')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export visible page CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('hse-inspections-visible-page.csv');
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('CHAIN-023');
  expect(csv).not.toContain('CHAIN-001');

  await page.getByPlaceholder('Enter inspector UUID').fill('invalid');
  await expect(page.locator('#report-inspector-error')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export visible page CSV' })).toBeDisabled();
  await page.getByRole('button', { name: /Clear filters/ }).click();
  await expect(rows).toHaveCount(10);
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('approved');
  await expect(rows).toHaveCount(7);
  await expect(page.locator('tbody .inspection-badge-approved')).toHaveCount(7);
});

test('report selection preserves the period and explains current snapshots', async ({ page }) => {
  await openReports(page);
  await page.getByRole('combobox', { name: 'Reporting period', exact: true }).selectOption('last7');
  await page.getByRole('button', { name: 'Active chains', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Reporting period', exact: true })).toBeHidden();
  await expect(
    page.getByText('Current lifecycle snapshot; period filter does not apply'),
  ).toBeVisible();
  await expect(page.locator('.inspection-table tbody tr')).toHaveCount(12);
  await page.getByRole('button', { name: 'Replacement history', exact: true }).click();
  await expect(page.locator('.inspection-table tbody tr')).toHaveCount(20);
  await page.getByRole('button', { name: 'Scrapped chains', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Reporting period', exact: true })).toHaveValue(
    'last7',
  );
  await expect(page.locator('.inspection-table tbody tr')).toHaveCount(11);
  await page
    .getByRole('combobox', { name: 'Reporting period', exact: true })
    .selectOption('custom');
  const appliedStart = (await page.locator('.hse-period-active bdi').innerText()).split(' → ')[0];
  await expect(page.locator('input[type=date]').first()).toHaveValue(appliedStart);
  await page.locator('input[type=date]').first().fill('2026-01-01');
  await page.locator('input[type=date]').last().fill('2026-01-31');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.locator('.hse-report-state')).toContainText('No matching records');
});

test('findings summary presents counts, percentages, and a period export', async ({ page }) => {
  await openReports(page);
  await page.getByRole('button', { name: 'Inspection findings', exact: true }).click();
  await expect(page.locator('.hse-finding-card')).toHaveCount(4);
  await expect(page.locator('.hse-finding-faulty strong')).toHaveText('23');
  await expect(page.locator('.hse-finding-card small').first()).toHaveText(
    '25% of inspection points',
  );
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export period summary CSV' }).click();
  const download = await downloadPromise;
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('"Faulty checkpoints","23"');
  expect(csv).toContain('Africa/Cairo');
});

test('empty, failed, and limited reports do not offer misleading exports', async ({ page }) => {
  await openReports(page, 'empty');
  await expect(page.locator('.hse-report-state')).toContainText('No matching records');
  await expect(page.getByRole('button', { name: 'Export visible page CSV' })).toBeDisabled();
  await openReports(page, 'error');
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export visible page CSV' })).toBeDisabled();
  await openReports(page, 'limit');
  await page.getByRole('button', { name: 'Inspection findings', exact: true }).click();
  await expect(page.locator('.hse-report-state')).toContainText('Narrow the period');
  await expect(page.getByRole('button', { name: 'Export period summary CSV' })).toBeDisabled();
});

for (const width of [320, 390, 768, 1366]) {
  test(`all reports fit ${width}px in English and Arabic`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await openReports(page);
    for (const language of ['en', 'ar']) {
      if (language === 'ar') await page.getByRole('button', { name: 'AR', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
      const options = page.locator('.hse-report-option');
      for (let index = 0; index < 5; index++) {
        await options.nth(index).click();
        await expect(options.nth(index)).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.hse-report-results table, .hse-report-findings')).toBeVisible();
        await expectNoOverflow(page, width);
        if (index === 0 && width === 390) {
          await page
            .locator('.inspection-table tbody tr')
            .first()
            .screenshot({ path: testInfo.outputPath(`inspection-card-${language}.png`) });
        }
        if (width <= 700 && index === 0) {
          await expect(page.getByRole('searchbox')).toBeHidden();
          await page.locator('.hse-report-controls summary').click();
          await expect(page.getByRole('searchbox')).toBeVisible();
          await page.getByRole('searchbox').fill('CHAIN-001');
          await expect(page.locator('.inspection-table tbody tr')).toHaveCount(1);
          await page
            .getByRole('button', { name: language === 'en' ? /Clear filters/ : /مسح المرشحات/ })
            .click();
          await expect(page.locator('.inspection-table tbody tr')).toHaveCount(20);
          await page.locator('.hse-report-controls summary').click();
        }
      }
      if (width === 390 || width === 1366) {
        await page.screenshot({
          path: testInfo.outputPath(`reports-${language}-${width}.png`),
          fullPage: true,
        });
      }
    }
  });
}
