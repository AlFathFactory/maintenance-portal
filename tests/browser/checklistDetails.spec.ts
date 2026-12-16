import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/checklistLibrary';

const templateId = '00000000-0000-4000-8000-000000000001';
const otherTemplate = '00000000-0000-4000-8000-000000000002';
const publishedId = '22222222-2222-4222-8222-222222222222';
const archivedId = '11111111-1111-4111-8111-111111111111';
const draftId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherVersion = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const summary = (page: Page) => page.locator('.checklist-details-summary');
async function openDetails(page: Page, mode = '', version: string | null = null, id = templateId) {
  await page.goto(
    `/tests/browser/fixtures/checklistLibrary.html${mode ? `?detail=${mode}` : ''}#/hse/checklist/${id}${version !== null ? `?versionId=${version}` : ''}`,
  );
}
async function expectContent(page: Page) {
  await expect(summary(page)).toBeVisible();
  await expect(page.locator('.checklist-sections')).toBeVisible();
}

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

for (const width of [375, 768, 1366]) {
  test(`nested navigation and localized breadcrumbs at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await openDetails(page, '', draftId);
    await expectContent(page);
    const url = page.url();
    const trail = page.locator('.hse-breadcrumb');
    const current = trail.locator('[aria-current="page"]');
    const active = page.locator('.hse-nav [aria-current="page"]');
    const toggle = page.locator('.hse-menu-toggle');
    for (const language of ['en', 'ar']) {
      const arabic = language === 'ar';
      const library = arabic ? 'مكتبة قوائم الفحص' : 'Checklist Library';
      const name = arabic ? 'فحص السلاسل' : 'Chain inspection';
      await page.getByRole('button', { name: language.toUpperCase(), exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('dir', arabic ? 'rtl' : 'ltr');
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('combobox')).toHaveValue(draftId);
      await expect(current).toHaveText(name);
      if (width === 375) {
        await expect(page.locator('.checklist-version-links')).toBeHidden();
        await expect(page.locator('.checklist-toolbar .checklist-primary').last()).toBeInViewport();
      } else {
        await expect(page.locator('.checklist-version-links [aria-pressed=true]')).toContainText(
          arabic ? 'مسودة' : 'Draft',
        );
      }
      await expect(page).toHaveTitle(new RegExp(name));
      await expect(trail).not.toContainText(templateId);
      await expect(trail).not.toContainText(draftId);
      await expect(trail.getByRole('link', { name: library })).toBeVisible();
      await expect(summary(page).locator('dd').nth(1)).toHaveText(arabic ? 'مسودة' : 'Draft');
      await expect(active).toHaveText(library);
      await expect(active).toHaveClass(/active/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({ path: testInfo.outputPath(`checklist-${language}-${width}.png`) });
      if (width < 900) {
        await toggle.press('Enter');
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('.hse-nav a').first()).toBeFocused();
        await expect(active).toBeInViewport();
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
      }
    }
    await page.reload();
    await expect(current).toHaveText('Chain inspection');
    await expect(page.getByRole('combobox')).toHaveValue(draftId);
    await trail.getByRole('link', { name: 'Checklist Library' }).press('Enter');
    await expect(page).toHaveURL(/#\/hse\/checklist$/);
    await expect(page.getByRole('main')).toBeFocused();
    await page.goBack();
    await expect(page.getByRole('combobox')).toHaveValue(draftId);
    await page.goForward();
    await expect(current).toHaveText('Checklist Library');
    await openDetails(page, 'long');
    await expect(current).toHaveText('LongChecklistName'.repeat(20));
    await page.getByRole('button', { name: 'AR', exact: true }).click();
    await expect(current).toHaveText('اسمقائمةطويل'.repeat(20));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test('library links use template UUIDs, default to Published and fetch only selected content', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/checklistLibrary.html#/hse/checklist');
  const view = page.getByRole('article').first().getByRole('link', { name: 'View Checklist' });
  await expect(view).toHaveAttribute('href', `#/hse/checklist/${templateId}`);
  await view.focus();
  await page.keyboard.press('Enter');
  await expectContent(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chain inspection');
  await expect(
    page.locator('.hse-page-heading').getByText('Active', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Select checklist version' })).toHaveValue(
    publishedId,
  );
  await expect(summary(page).locator('dd')).toHaveText([
    '2',
    'Published',
    '2',
    '3',
    '1 Dec 2026',
    '1 Dec 2026',
  ]);
  expect(await page.evaluate(() => window.checklistLibraryTest.detailCalls)).toEqual([
    { method: 'template', id: templateId },
    { method: 'versions', id: templateId },
    { method: 'content', id: publishedId },
  ]);
  await expect(page.getByText('Imported Legacy', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
  await page.getByRole('link', { name: 'Back to Checklist Library' }).click();
  await expect(page.getByRole('article')).toHaveCount(12);
  await page.getByRole('article').nth(1).getByRole('link', { name: 'View Checklist' }).click();
  await expectContent(page);
  await expect(page.getByRole('combobox')).toHaveValue(otherVersion);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('قائمة الفحص 2');
  expect((await page.evaluate(() => window.checklistLibraryTest.detailCalls)).at(-1)).toEqual({
    method: 'content',
    id: otherVersion,
  });
});

test('version URLs, browser history, counts and expand/collapse follow the selected version', async ({
  page,
}) => {
  await openDetails(page);
  await expectContent(page);
  await page.getByRole('button', { name: 'Collapse section Condition', exact: true }).click();
  await expect(page.locator('.checklist-item-text').first()).toBeHidden();
  const selector = page.getByRole('combobox', { name: 'Select checklist version' });
  await selector.selectOption(draftId);
  await expect(page).toHaveURL(new RegExp(`versionId=${draftId}$`));
  await expect(summary(page).locator('dd')).toHaveText([
    '3',
    'Draft',
    '1',
    '1',
    '1 Dec 2026',
    'Not available',
  ]);
  await expect(page.locator('.checklist-item-text').first()).toBeVisible();
  await page
    .getByRole('group', { name: 'Checklist versions' })
    .getByRole('button', { name: /^Version 1/ })
    .click();
  await expect(selector).toHaveValue(archivedId);
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Archived');
  await page.goBack();
  await expect(selector).toHaveValue(draftId);
  await page.goBack();
  await expect(selector).toHaveValue(publishedId);
  await page.goForward();
  await expect(selector).toHaveValue(draftId);
  await page.reload();
  await expect(selector).toHaveValue(draftId);
  await expect(summary(page).locator('dd').nth(0)).toHaveText('3');
});

for (const [mode, expectedId, state] of [
  ['noPublished', draftId, 'Draft'],
  ['archived', draftId, 'Archived'],
] as const) {
  test(`${mode} follows deterministic Draft then latest available fallback`, async ({ page }) => {
    await openDetails(page, mode);
    await expectContent(page);
    await expect(page.getByRole('combobox')).toHaveValue(expectedId);
    await expect(summary(page).locator('dd').nth(1)).toHaveText(state);
    expect(
      (await page.evaluate(() => window.checklistLibraryTest.detailCalls)).filter(
        (call) => call.method === 'content',
      ),
    ).toEqual([{ method: 'content', id: expectedId }]);
  });
}

test('explicit uppercase UUID deep links resolve without numeric-version confusion', async ({
  page,
}) => {
  await openDetails(page, '', draftId.toUpperCase());
  await expectContent(page);
  await expect(page.getByRole('combobox')).toHaveValue(draftId);
  await expect(summary(page).locator('dd').nth(0)).toHaveText('3');
});

for (const version of ['2', '', 'ffffffff-ffff-4fff-8fff-ffffffffffff', otherVersion]) {
  test(`invalid or foreign selection ${version || '(empty)'} makes no content request and can reset`, async ({
    page,
  }) => {
    await openDetails(page, '', version);
    await expect(page.getByRole('alert')).toHaveText(
      'The selected version is unavailable or does not belong to this checklist.',
    );
    expect(
      (await page.evaluate(() => window.checklistLibraryTest.detailCalls)).filter(
        (call) => call.method === 'content',
      ),
    ).toEqual([]);
    await expect(page.locator('.checklist-sections')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show default version' }).click();
    await expectContent(page);
    await expect(page).toHaveURL(new RegExp(`${templateId}$`));
  });
}

for (const mode of ['foreignContent', 'wrongVersionContent', 'contentMissing']) {
  test(`${mode} cannot expose mismatched or missing content`, async ({ page }) => {
    await openDetails(page, mode);
    await expect(page.getByRole('alert')).toHaveText(
      'The selected version is unavailable or does not belong to this checklist.',
    );
    await expect(summary(page)).toHaveCount(0);
    await expect(page.locator('.checklist-sections')).toHaveCount(0);
  });
}

test('foreign rows in a version response are excluded from the selector', async ({ page }) => {
  await openDetails(page, 'foreignList', otherVersion);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('combobox').locator('option')).toHaveCount(4);
  expect(
    (await page.evaluate(() => window.checklistLibraryTest.detailCalls)).some(
      (call) => call.method === 'content',
    ),
  ).toBe(false);
});

test('invalid and missing templates show Not Found with no invalid requests', async ({ page }) => {
  await openDetails(page, '', null, 'bad-id');
  await expect(page.getByRole('alert')).toHaveText('This checklist could not be found.');
  expect(await page.evaluate(() => window.checklistLibraryTest.detailCalls)).toEqual([]);
  await openDetails(page, 'missing');
  await expect(page.getByRole('alert')).toHaveText('This checklist could not be found.');
  expect(await page.evaluate(() => window.checklistLibraryTest.detailCalls)).toEqual([
    { method: 'template', id: templateId },
  ]);
  await expect(page.getByRole('link', { name: 'Back to Checklist Library' })).toBeVisible();
});

test('no versions, empty Drafts, empty sections and unavailable dates remain distinct', async ({
  page,
}) => {
  await openDetails(page, 'noVersions');
  await expect(page.getByText('This checklist has no versions yet.')).toBeVisible();
  expect(
    (await page.evaluate(() => window.checklistLibraryTest.detailCalls)).some(
      (call) => call.method === 'content',
    ),
  ).toBe(false);
  await openDetails(page, 'empty', draftId);
  await expect(page.getByText('This version does not contain any sections yet.')).toBeVisible();
  await expect(summary(page).locator('dd').nth(2)).toHaveText('0');
  await expect(summary(page).locator('dd').nth(3)).toHaveText('0');
  await openDetails(page, 'emptySection');
  await expect(page.getByText('No inspection points in this section.')).toBeVisible();
  await expect(summary(page).locator('dd').nth(3)).toHaveText('2');
  await openDetails(page, 'missingDates');
  await expectContent(page);
  await expect(summary(page).locator('dd').nth(4)).toHaveText('Not available');
  await expect(summary(page).locator('dd').nth(5)).toHaveText('Not available');
});

test('bilingual metadata and ordered content use language fallback and accurate numbering', async ({
  page,
}) => {
  await openDetails(page, 'fallbackDescriptions');
  await expectContent(page);
  await expect(page.locator('.checklist-section h2')).toHaveText(['Condition', 'Identification']);
  await expect(page.locator('.checklist-item-number')).toHaveText(['1.1', '1.2', '2.1']);
  await expect(page.locator('.checklist-item-text')).toHaveText([
    'Inspect hookLook for damage.',
    'Inspect latch',
    'Read tag',
  ]);
  await page.getByRole('button', { name: 'AR', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('فحص السلاسل');
  await expect(
    page
      .locator('.hse-page-heading')
      .getByText('Inspection criteria for safe equipment operation.'),
  ).toBeVisible();
  await expect(page.locator('.checklist-section h2')).toHaveText(['الحالة', 'بيانات التعريف']);
  await expect(page.locator('.checklist-item-text')).toHaveText([
    'افحص الخطافابحث عن التلف.',
    'Inspect latch',
    'اقرأ البطاقة',
  ]);
  await expect(page.locator('.checklist-item-text').nth(1)).toHaveAttribute('dir', 'auto');
  await openDetails(page, '', null, otherTemplate);
  await expectContent(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('قائمة الفحص 2');
  await expect(
    page.locator('.hse-page-heading').getByText('Inactive', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('.hse-page-heading p')).toHaveCount(1);
  await expect(page.getByRole('combobox')).toHaveValue(otherVersion);
});

for (const version of [archivedId, publishedId]) {
  test(`legacy snapshot ${version} is marked and read-only even when Draft`, async ({ page }) => {
    await openDetails(page, 'legacy', version);
    await expectContent(page);
    await expect(page.getByText('Imported Legacy', { exact: true })).toBeVisible();
    await expect(
      page.getByText('This version is a preserved historical snapshot and cannot be changed.'),
    ).toBeVisible();
    await expect(summary(page).locator('dd').nth(1)).toHaveText(
      version === archivedId ? 'Published' : 'Draft',
    );
    await expect(
      page.getByRole('button', { name: /^(Edit|Add|Delete|Publish|Clone|Duplicate|Reorder)/ }),
    ).toHaveCount(0);
    expect(await page.evaluate(() => window.checklistLibraryTest.createCalls)).toEqual([]);
  });
}

for (const [stage, loading] of [
  ['template', 'Loading checklist details…'],
  ['versions', 'Loading checklist versions…'],
  ['content', 'Loading version content…'],
] as const) {
  test(`${stage} has a separate loading state`, async ({ page }) => {
    await openDetails(page, `loading-${stage}`);
    await expect(page.getByText(loading, { exact: true })).toBeVisible();
    await expect(page.locator('.checklist-sections')).toHaveCount(0);
    await expect(page.getByText('This checklist has no versions yet.')).toHaveCount(0);
  });
  test(`${stage} errors remain errors and Retry fetches the failed query`, async ({ page }) => {
    await openDetails(page, `error-${stage}`);
    await expect(page.getByRole('alert')).toHaveText(
      'You do not have permission to do this.Try again',
    );
    await expect(page.getByRole('alert')).not.toContainText('sensitive database diagnostic');
    await expect(page.locator('.checklist-sections')).toHaveCount(0);
    await page.evaluate(
      (stage) => window.checklistLibraryTest.setDetailFailure(stage, null),
      stage,
    );
    await page.getByRole('button', { name: 'Try again' }).click();
    await expectContent(page);
    expect(
      (await page.evaluate(() => window.checklistLibraryTest.detailCalls)).filter(
        (call) => call.method === stage,
      ),
    ).toHaveLength(2);
  });
}

test('expired-session errors and lost membership hide cached protected content', async ({
  page,
}) => {
  await openDetails(page);
  await expectContent(page);
  await page.evaluate(() => {
    window.checklistLibraryTest.setDetailFailure('content', 'UNAUTHORIZED');
    void window.checklistLibraryTest.refresh();
  });
  await expect(page.getByRole('alert')).toContainText(
    'Your session has expired. Sign in again to view checklists.',
  );
  await expect(page.getByRole('heading', { name: 'Chain inspection', exact: true })).toHaveCount(0);
  await expect(page.locator('.checklist-sections')).toHaveCount(0);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.evaluate(() => window.checklistLibraryTest.setDetailFailure('content', null));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expectContent(page);
  await page.evaluate(() => window.checklistLibraryTest.setAuth(null));
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  await expect(page.locator('.checklist-sections')).toHaveCount(0);
});

test('Supervisor details are read-only and anonymous deep links are protected', async ({
  page,
}) => {
  await page.goto(
    `/tests/browser/fixtures/checklistLibrary.html?role=supervisor#/hse/checklist/${templateId}?versionId=${draftId}`,
  );
  await expectContent(page);
  await expect(page.getByText('Checklist versions are read-only in this view.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^(Create|Edit|Add|Delete|Publish|Clone|Duplicate)/ }),
  ).toHaveCount(0);
  await page.getByRole('combobox').selectOption(publishedId);
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Published');
  await page.goto(
    `/tests/browser/fixtures/checklistLibrary.html?role=anonymous#/hse/checklist/${templateId}`,
  );
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.checklistLibraryTest.detailCalls)).toEqual([]);
});

test('shared renderer keeps typed legacy callbacks and English checkpoint fallback', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/checklistLibrary.html#/legacy-renderer');
  await expect(page.getByText('Legacy checkpoint', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit section', exact: true }).click();
  await page
    .getByRole('button', { name: 'Edit inspection point: Legacy checkpoint', exact: true })
    .click();
  expect(await page.evaluate(() => window.checklistLibraryTest.legacyActions)).toEqual([
    'section:1',
    'item:1',
  ]);
  await page.getByRole('button', { name: 'Collapse section Legacy section' }).click();
  await expect(page.getByText('Legacy checkpoint', { exact: true })).toBeHidden();
});

for (const width of [375, 768, 1366]) {
  test(`details fit ${width}px with long bilingual text and keyboard version selection`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await openDetails(page, 'long');
    await expectContent(page);
    const selector = page.getByRole('combobox');
    await selector.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(selector).toHaveValue(archivedId);
    for (const language of ['EN', 'AR']) {
      await page.getByRole('button', { name: language, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
    if (width !== 768) {
      await openDetails(page);
      await expectContent(page);
      for (const language of ['EN', 'AR']) {
        await page.getByRole('button', { name: language, exact: true }).click();
        await page.screenshot({
          path: testInfo.outputPath(`details-${width}-${language}.png`),
          animations: 'disabled',
          fullPage: width !== 375,
        });
      }
    }
  });
}
