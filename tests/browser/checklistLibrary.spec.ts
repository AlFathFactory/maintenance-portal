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
      body: 'export { hseChecklistRepository, hseRepository } from "/tests/browser/fixtures/checklistLibrary.tsx";',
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
  await expect(chain.getByText('Latest Version: V2')).toHaveCount(0);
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
  await expect(cards(page).getByRole('link', { name: 'View Checklist' })).toHaveCount(12);
  await expect(cards(page).getByRole('button')).toHaveCount(0);
  const calls = await page.evaluate(() => window.checklistLibraryTest.calls);
  expect(calls).toEqual([{ search: null, active: null, limit: 12, offset: 0 }]);
});

test('library restores search, status and page after browser and in-app returns', async ({
  page,
}) => {
  await openLibrary(page);
  const search = page.getByRole('searchbox');
  const status = page.getByLabel('Checklist status');
  await status.selectOption('inactive');
  await search.fill('checklist');
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const finalCard = page.getByRole('article', { name: 'Checklist 26' });
  await finalCard.getByRole('link').click();
  await expect(page.getByRole('link', { name: 'Back to Checklist Library' })).toBeVisible();
  await page.goBack();
  await expect(finalCard).toBeVisible();
  await expect(search).toHaveValue('checklist');
  await expect(status).toHaveValue('inactive');
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Clear Filters' }).click();
  await search.fill('chain_sling');
  await expect(cards(page)).toHaveCount(1);
  await cards(page).first().getByRole('link').click();
  await page.getByRole('combobox').selectOption('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  await page.getByRole('link', { name: 'Back to Checklist Library' }).click();
  await expect(search).toHaveValue('chain_sling');
  await expect(cards(page)).toHaveCount(1);
  await search.fill('missing-123');
  await expect(page.locator('.checklist-empty')).toContainText('Try part of a name or code');
  await expect(page.getByRole('button', { name: 'Clear Filters' })).toHaveCount(1);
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

test('creation is Engineer-only while Supervisor and anonymous restrictions remain protected', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(page.getByRole('button', { name: 'Create Checklist', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit|Publish|Duplicate|Delete/ })).toHaveCount(0);
  await openLibrary(page, '?role=supervisor');
  await expect(cards(page)).toHaveCount(12);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /Create|Edit|Publish|Duplicate|Delete/ }),
  ).toHaveCount(0);
  await page.getByRole('searchbox').fill('Chain');
  await expect(cards(page)).toHaveCount(1);
  await openLibrary(page, '?role=anonymous');
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.calls)).toEqual([]);
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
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

async function openCreateDialog(page: Page) {
  await page.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create New Checklist', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}
async function fillChecklist(page: Page, code = 'new_checklist') {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Checklist Name — English').fill('New checklist');
  await dialog.getByLabel('Checklist Name — Arabic').fill('قائمة فحص جديدة');
  await dialog.getByLabel('Checklist Code').fill(code);
  return dialog;
}

test('create dialog reuses focus trapping, Cancel and Escape without changing library filters', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await page.getByLabel('Checklist status').selectOption('inactive');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  const dialog = await openCreateDialog(page);
  const name = dialog.getByLabel('Checklist Name — English');
  await expect(name).toBeFocused();
  await expect(dialog.getByRole('textbox')).toHaveCount(5);
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Create Checklist', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create Checklist', exact: true })).toBeFocused();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(page.getByLabel('Checklist status')).toHaveValue('inactive');
  await openCreateDialog(page);
  await name.fill('Discarded value');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await openCreateDialog(page);
  await expect(name).toHaveValue('');
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
});

test('required and whitespace-only fields are rejected and errors update after correction', async ({
  page,
}) => {
  await openLibrary(page);
  const dialog = await openCreateDialog(page);
  await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await expect(dialog.getByText('This field is required.', { exact: true })).toHaveCount(3);
  for (const label of ['Checklist Name — English', 'Checklist Name — Arabic', 'Checklist Code']) {
    await dialog.getByLabel(label).fill('   ');
  }
  await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await expect(dialog.getByText('This field is required.', { exact: true })).toHaveCount(3);
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
  await fillChecklist(page);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByLabel('Checklist Code')).toHaveAttribute('aria-invalid', 'false');
});

test('code validation follows the existing validator without silently changing codes', async ({
  page,
}) => {
  await openLibrary(page);
  await openCreateDialog(page);
  const dialog = await fillChecklist(page);
  for (const code of ['invalid-code', 'UPPER_CODE', '1bad', 'a', 'has space', 'كود']) {
    await dialog.getByLabel('Checklist Code').fill(code);
    await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
    await expect(dialog.locator('#create-checklist-code-error')).toBeVisible();
    await expect(dialog.getByLabel('Checklist Code')).toHaveValue(code);
  }
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
});

test('backend length limits reject overflow and accept Unicode names at the boundary', async ({
  page,
}) => {
  await openLibrary(page);
  const dialog = await openCreateDialog(page);
  await dialog.getByLabel('Checklist Name — English').fill('x'.repeat(201));
  await dialog.getByLabel('Checklist Name — Arabic').fill('س'.repeat(201));
  await dialog.getByLabel('Checklist Code').fill('a'.repeat(81));
  await dialog.getByLabel('Description — English (optional)').fill('x'.repeat(4001));
  await dialog.getByLabel('Description — Arabic (optional)').fill('س'.repeat(4001));
  await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await expect(dialog.getByText('Use no more than 200 characters.', { exact: true })).toHaveCount(
    2,
  );
  await expect(dialog.getByText('Use no more than 4,000 characters.', { exact: true })).toHaveCount(
    2,
  );
  await expect(dialog.locator('#create-checklist-code-error')).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
  await dialog.getByLabel('Checklist Name — English').fill('😀'.repeat(200));
  await dialog.getByLabel('Checklist Name — Arabic').fill('س'.repeat(200));
  await dialog.getByLabel('Checklist Code').fill('a'.repeat(80));
  await dialog.getByLabel('Description — English (optional)').fill('x'.repeat(4000));
  await dialog.getByLabel('Description — Arabic (optional)').fill('س'.repeat(4000));
  await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls.length)).toBe(1);
});

test('pending creation prevents duplicate submissions, Escape, backdrop, Close and Cancel', async ({
  page,
}) => {
  await openLibrary(page);
  await openCreateDialog(page);
  const dialog = await fillChecklist(page);
  await page.evaluate(() => window.checklistLibraryTest.holdCreation());
  await dialog.locator('form').evaluate((form) => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await expect(
    dialog.getByRole('button', { name: 'Creating checklist…', exact: true }),
  ).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
  await expect(dialog.getByLabel('Checklist Code')).toHaveAttribute('readonly', '');
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.modal-backdrop').click({ position: { x: 2, y: 2 } });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls.length)).toBe(1);
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.evaluate(() => window.checklistLibraryTest.releaseCreation());
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveText('Checklist created successfully.');
});

test('successful creation trims data, refreshes the library and shows a checklist beyond page one', async ({
  page,
}) => {
  await openLibrary(page);
  await expect(cards(page)).toHaveCount(12);
  await page.getByRole('searchbox').fill('checklist');
  await expect(page.getByText('Matching checklists: 25')).toBeVisible();
  await page.getByLabel('Checklist status').selectOption('inactive');
  await expect(page.getByText('Matching checklists: 13')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await openCreateDialog(page);
  const dialog = await fillChecklist(page, '  zzz_daily  ');
  await dialog.getByLabel('Checklist Name — English').fill('  ZZZ daily checklist  ');
  await dialog.getByLabel('Checklist Name — Arabic').fill('  قائمة الفحص اليومية  ');
  await dialog.getByLabel('Description — English (optional)').fill('  First line\nSecond line  ');
  await dialog.getByLabel('Description — Arabic (optional)').fill('   ');
  await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveText('Checklist created successfully.');
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.getByLabel('Checklist status')).toHaveValue('');
  await expect(page.getByText('Page 1 of 3')).toBeVisible();
  await expect(page.getByText('Matching checklists: 27')).toBeVisible();
  await expect(page.locator('.checklist-created-summary')).toContainText('ZZZ daily checklist');
  await expect(page.locator('.checklist-created-summary')).toContainText('zzz_daily');
  await expect(page.locator('.checklist-created-summary')).not.toContainText('aaaaaaaa-aaaa');
  await expect(cards(page).getByRole('heading', { name: 'ZZZ daily checklist' })).toHaveCount(0);
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([
    {
      code: 'zzz_daily',
      name_en: 'ZZZ daily checklist',
      name_ar: 'قائمة الفحص اليومية',
      description_en: 'First line\nSecond line',
      description_ar: null,
    },
  ]);
  await page.getByRole('searchbox').fill('zzz_daily');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).getByText('Draft V1')).toBeVisible();
  await expect(cards(page).locator('dd')).toHaveText(['0', '0']);
  await expect(page).toHaveURL(/#\/hse\/checklist$/);
  const ids = await page.evaluate(() => window.checklistLibraryTest.ids);
  await expect(
    page.locator('.checklist-created-summary').getByRole('link', { name: 'View Checklist' }),
  ).toHaveAttribute(
    'href',
    `#/hse/checklist/${ids.createdTemplate}?versionId=${ids.createdVersion}`,
  );
  await page
    .locator('.checklist-created-summary')
    .getByRole('link', { name: 'View Checklist' })
    .click();
  await expect(page.getByText('This version does not contain any sections yet.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ZZZ daily checklist');
});

test('creation works from an empty library with null optional descriptions', async ({ page }) => {
  await openLibrary(page, '?mode=empty');
  await expect(page.getByText('No checklists have been created yet.')).toBeVisible();
  await openCreateDialog(page);
  const dialog = await fillChecklist(page);
  await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
  await expect(cards(page)).toHaveCount(1);
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls[0])).toMatchObject({
    description_en: null,
    description_ar: null,
  });
});

for (const [code, message] of [
  ['DUPLICATE_RECORD', 'A checklist with this code already exists.'],
  ['FORBIDDEN', 'You do not have permission to do this.'],
  ['UNAUTHORIZED', 'Your session has expired. Sign in again to view checklists.'],
  ['NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.'],
  ['SUPABASE_UNAVAILABLE', 'Supabase connection is not configured.'],
  ['INVALID_INPUT', 'Enter valid, nonempty values.'],
  ['UNKNOWN_ERROR', 'The checklist action failed. Try again.'],
] as const) {
  test(`creation ${code} preserves form values, shows a safe error and allows retry`, async ({
    page,
  }) => {
    await openLibrary(page);
    await openCreateDialog(page);
    const dialog = await fillChecklist(page);
    await page.evaluate((code) => window.checklistLibraryTest.setCreateFailure(code), code);
    await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
    await expect(dialog.getByRole('alert')).toHaveText(message);
    await expect(dialog.getByRole('alert')).not.toContainText('sensitive database diagnostic');
    await expect(dialog.getByLabel('Checklist Code')).toHaveValue('new_checklist');
    await expect(dialog.getByLabel('Checklist Name — Arabic')).toHaveValue('قائمة فحص جديدة');
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.locator('.checklist-created-summary')).toHaveCount(0);
    await page.evaluate(() => window.checklistLibraryTest.setCreateFailure(null));
    await dialog.getByRole('button', { name: 'Create Checklist', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.toast')).toHaveText('Checklist created successfully.');
    expect(await page.evaluate(() => window.checklistLibraryTest.createCalls.length)).toBe(2);
  });
}

for (const width of [375, 768, 1366]) {
  test(`create dialog fits ${width}px in Arabic and English`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await openLibrary(page);
    await expect(cards(page)).toHaveCount(12);
    for (const language of ['EN', 'AR']) {
      await page.getByRole('button', { name: language, exact: true }).click();
      const arabic = language === 'AR';
      await page
        .getByRole('button', { name: arabic ? 'إنشاء قائمة فحص' : 'Create Checklist', exact: true })
        .click();
      const dialog = page.getByRole('dialog', {
        name: arabic ? 'إنشاء قائمة فحص جديدة' : 'Create New Checklist',
        exact: true,
      });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('[name="name_en"]')).toBeFocused();
      await expect(dialog.locator('[name="name_ar"]')).toHaveAttribute('dir', 'rtl');
      await expect(dialog.locator('[name="code"]')).toHaveAttribute('dir', 'ltr');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
      await dialog.locator('[name="name_ar"]').fill('قائمة فحص المعدات');
      if (width !== 768)
        await page.screenshot({
          path: testInfo.outputPath(`create-${width}-${language}.png`),
          animations: 'disabled',
        });
      await dialog.getByRole('button', { name: arabic ? 'إلغاء' : 'Cancel', exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
  });
}
