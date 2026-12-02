import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/checklistLibrary';

async function openLibrary(page: Page, query = '', hash = '/hse/checklist') {
  await page.goto(`/tests/browser/fixtures/checklistLibrary.html${query}#${hash}`);
}
const cards = (page: Page) => page.getByRole('article');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('maintenance-portal-language', 'en'));
  await page.route('**/src/features/auth/AuthProvider.tsx*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { useAuth } from "/tests/browser/fixtures/checklistLibrary.tsx";',
    }),
  );
  await page.route('**/src/services/hse/index.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { hseChecklistRepository } from "/tests/browser/fixtures/checklistLibrary.tsx";',
    }),
  );
});

test('library renders independent templates, versions, current counts and nullable fields', async ({
  page,
}) => {
  await openLibrary(page, '', '/hse/checklist?version=2');
  await expect(page.getByRole('heading', { name: 'Checklist Library', exact: true })).toBeVisible();
  await expect(cards(page)).toHaveCount(12);
  await expect(page.getByText('Matching checklists: 26')).toBeVisible();
  const chain = cards(page).first();
  await expect(chain.getByRole('heading')).toHaveText('Chain inspection');
  await expect(chain.getByText('Active', { exact: true })).toBeVisible();
  await expect(chain.getByText('Published V1')).toBeVisible();
  await expect(chain.getByText('Draft V2')).toBeVisible();
  await expect(chain.getByText('Latest Version: V2')).toBeVisible();
  await expect(chain.locator('dd')).toHaveText(['3', '15']);
  await expect(chain.getByText('Content counts for the Published version.')).toBeVisible();
  const missing = cards(page).nth(1);
  await expect(missing.getByRole('heading')).toHaveText('قائمة الفحص 2');
  await expect(missing.getByText('Inactive', { exact: true })).toBeVisible();
  await expect(missing.getByText('No Published Version')).toBeVisible();
  await expect(missing.locator('.checklist-card-description')).toHaveCount(0);
  await expect(missing.locator('.checklist-card-versions .checklist-badge')).toHaveCount(0);
  await expect(missing.locator('dd')).toHaveText(['0', '0']);
  await expect(cards(page).nth(3).getByText('Content counts for the Draft version.')).toBeVisible();
  await expect(
    page.getByText('Checklist details will be available in a future update.'),
  ).toBeVisible();
  await expect(cards(page).getByRole('link')).toHaveCount(0);
  await expect(cards(page).getByRole('button')).toHaveCount(0);
  const calls = await page.evaluate(() => window.checklistLibraryTest.calls);
  expect(calls).toEqual([{ search: null, active: null, limit: 12, offset: 0 }]);
});

test('search is debounced, uses backend filters and resets the page including Arabic search', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  const input = page.getByRole('searchbox');
  await input.fill('Chain');
  await input.fill('chain_sling');
  await expect(cards(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.calls.at(-1))).toEqual({
    search: 'chain_sling',
    active: null,
    limit: 12,
    offset: 0,
  });
  expect(
    await page.evaluate(() => window.checklistLibraryTest.calls.map((call) => call.search)),
  ).toEqual([null, null, 'chain_sling']);
  await input.fill('فحص السلاسل');
  await expect
    .poll(() => page.evaluate(() => window.checklistLibraryTest.calls.at(-1)?.search))
    .toBe('فحص السلاسل');
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear Filters', exact: true }).click();
  await expect(cards(page)).toHaveCount(12);
  await expect(input).toHaveValue('');
});

test('active and inactive filters use backend values, reset pagination and clear together', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  await page.getByLabel('Checklist status').selectOption('active');
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await expect(page.getByText('Matching checklists: 13')).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.calls.at(-1))).toEqual({
    search: null,
    active: true,
    limit: 12,
    offset: 0,
  });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(cards(page)).toHaveCount(1);
  await page.getByLabel('Checklist status').selectOption('inactive');
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await expect(cards(page)).toHaveCount(12);
  expect(await page.evaluate(() => window.checklistLibraryTest.calls.at(-1)?.active)).toBe(false);
  await page.getByRole('button', { name: 'Clear Filters', exact: true }).click();
  await expect(page.getByText('Matching checklists: 26')).toBeVisible();
  await expect(page.getByLabel('Checklist status')).toHaveValue('');
});

test('pagination preserves search, handles final partial page and disables invalid navigation', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
  await page.getByRole('searchbox').fill('checklist');
  await expect(page.getByText('Matching checklists: 25')).toBeVisible();
  for (const offset of [12, 24]) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => window.checklistLibraryTest.calls.at(-1)?.offset))
      .toBe(offset);
  }
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByText('Page 3 of 3')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => window.checklistLibraryTest.calls.at(-1)?.search)).toBe(
    'checklist',
  );
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(cards(page)).toHaveCount(12);
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
});

test('empty later pages recover to page one without claiming the library is empty', async ({
  page,
}) => {
  await openLibrary(page, '?mode=outOfRange');
  await expect(cards(page)).toHaveCount(12);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Matching checklists: 12')).toBeVisible();
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
  await expect(page.getByText('No checklists have been created yet.')).toHaveCount(0);
  expect(
    (await page.evaluate(() => window.checklistLibraryTest.calls)).map((call) => call.offset),
  ).toEqual([0, 12, 0]);
});

test('empty library and unmatched filters have distinct states with a clear action', async ({
  page,
}) => {
  await openLibrary(page, '?mode=empty');
  await expect(page.getByText('No checklists have been created yet.')).toBeVisible();
  await expect(page.getByText('Matching checklists: 0')).toBeVisible();
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await page.getByRole('searchbox').fill('no-match');
  await expect(page.getByText('No checklists match your search or filters.')).toBeVisible();
  await page.locator('.checklist-empty').getByRole('button', { name: 'Clear Filters' }).click();
  await expect(cards(page)).toHaveCount(12);
});

test('loading and refetching preserve understandable results without showing stale filter matches', async ({
  page,
}) => {
  await openLibrary(page, '?mode=loading');
  await expect(page.getByText('Loading checklists…')).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await page.evaluate(() => {
    window.checklistLibraryTest.setDelay(1000);
    void window.checklistLibraryTest.refresh();
  });
  await expect(page.getByText('Updating checklists…')).toBeVisible();
  await expect(cards(page)).toHaveCount(12);
  await page.getByRole('searchbox').fill('no-match');
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('Loading checklists…')).toBeVisible();
  await expect(page.getByText('No checklists match your search or filters.')).toBeVisible();
});

test('authorization errors are safe, support Retry and never appear as empty results', async ({
  page,
}) => {
  await openLibrary(page, '?mode=error');
  const error = page.getByRole('alert');
  await expect(error).toBeVisible();
  await expect(error).not.toContainText('sensitive database diagnostic');
  await expect(page.getByText('No checklists have been created yet.')).toHaveCount(0);
  await page.evaluate(() => window.checklistLibraryTest.setFailure(null));
  await error.getByRole('button', { name: 'Try again' }).click();
  await expect(cards(page)).toHaveCount(12);
  await expect(error).toHaveCount(0);
  await page.evaluate(() => {
    window.checklistLibraryTest.setFailure('NETWORK_ERROR');
    void window.checklistLibraryTest.refresh();
  });
  await expect(error).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('Matching checklists: 26')).toHaveCount(0);
});

for (const code of ['UNAUTHORIZED', 'UNKNOWN_ERROR'] as const) {
  test(`${code} errors display a safe message and hide cached records`, async ({ page }) => {
    await openLibrary(page);
    await expect(cards(page)).toHaveCount(12);
    await page.evaluate((code) => {
      window.checklistLibraryTest.setFailure(code);
      void window.checklistLibraryTest.refresh();
    }, code);
    await expect(page.getByRole('alert')).toContainText(
      code === 'UNAUTHORIZED'
        ? 'Your session has expired. Sign in again to view checklists.'
        : 'The checklist action failed. Try again.',
    );
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).not.toContainText('sensitive database diagnostic');
  });
}

test('Engineer and Supervisor stay read-only in FE-04 and anonymous access is protected', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(
    page.getByText('Checklist creation will be available in a future update.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Create|Edit|Publish|Duplicate|Delete/ }),
  ).toHaveCount(0);
  await openLibrary(page, '?role=supervisor');
  await expect(cards(page)).toHaveCount(12);
  await expect(
    page.getByText('Checklist creation will be available in a future update.'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /Create|Edit|Publish|Duplicate|Delete/ }),
  ).toHaveCount(0);
  await page.getByRole('searchbox').fill('Chain');
  await expect(cards(page)).toHaveCount(1);
  await openLibrary(page, '?role=anonymous');
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.calls)).toEqual([]);
});

for (const width of [375, 768, 1366]) {
  test(`library fits ${width}px with long bilingual text, RTL and keyboard controls`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await openLibrary(page, '?mode=long');
    await expect(cards(page)).toHaveCount(12);
    const input = page.getByRole('searchbox');
    await input.focus();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Checklist status')).toBeFocused();
    for (const language of ['EN', 'AR']) {
      await page.getByRole('button', { name: language, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('dir', language === 'AR' ? 'rtl' : 'ltr');
      await expect(cards(page).nth(2).getByRole('heading')).toHaveText('Checklist 3');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await expect(cards(page).first().getByRole('heading')).toHaveAttribute('dir', 'auto');
    }
    if (width === 375 || width === 1366) {
      await openLibrary(page);
      await expect(cards(page)).toHaveCount(12);
      for (const language of ['EN', 'AR']) {
        await page.getByRole('button', { name: language, exact: true }).click();
        await page.screenshot({
          path: testInfo.outputPath(`library-${width}-${language}.png`),
          animations: 'disabled',
          fullPage: width !== 375,
        });
      }
    }
  });
}
