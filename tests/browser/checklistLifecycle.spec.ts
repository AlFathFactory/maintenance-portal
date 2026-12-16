import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/checklistLibrary';

const template = '00000000-0000-4000-8000-000000000001';
const draft = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const published = '22222222-2222-4222-8222-222222222222';
const archived = '11111111-1111-4111-8111-111111111111';
const cloned = 'f4444444-4444-4444-8444-444444444444';
const summary = (page: Page) => page.locator('.checklist-details-summary');
const calls = (page: Page) => page.evaluate(() => window.checklistLibraryTest.mutationCalls);
async function open(page: Page, mode = '', version = draft, role = 'engineer') {
  await page.goto(
    `/tests/browser/fixtures/checklistLibrary.html?detail=${mode}&role=${role}#/hse/checklist/${template}?versionId=${version}`,
  );
  await expect(summary(page)).toBeVisible();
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

test('publish confirmation names the template/version, supports Cancel and restores focus', async ({
  page,
}) => {
  await open(page);
  const button = page.getByRole('button', { name: 'Publish Version', exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Publish Version', exact: true });
  await expect(dialog).toContainText('Chain inspection');
  await expect(dialog).toContainText('Version 3');
  await expect(dialog).toContainText('Sections: 1 · Inspection points: 1');
  await expect(dialog).toContainText('read-only');
  await expect(dialog).toContainText('archive it automatically');
  await page.getByRole('button', { name: 'Confirm Publish', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await calls(page)).toEqual([]);
});

test('publish calls once, locks selection and closure while pending, then refreshes Published/Archived state', async ({
  page,
}) => {
  await open(page, '', published);
  await page.getByRole('combobox').selectOption(draft);
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Draft');
  await page.getByRole('button', { name: 'Publish Version', exact: true }).click();
  await page.evaluate(() => window.checklistLibraryTest.holdMutation());
  const confirm = page.getByRole('button', { name: 'Confirm Publish', exact: true });
  await confirm.click();
  await expect(confirm).toBeDisabled();
  await expect(page.getByRole('combobox')).toBeDisabled();
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Saving version changes…');
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Draft');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.modal-backdrop').click({ position: { x: 2, y: 2 } });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`versionId=${draft}$`));
  expect(await calls(page)).toEqual([{ method: 'publishVersion', input: draft }]);
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.evaluate(() => window.checklistLibraryTest.releaseMutation());
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Published');
  await expect(page.getByRole('combobox')).toHaveValue(draft);
  await expect(page.getByRole('combobox')).toBeFocused();
  await expect(page.locator('.toast')).toHaveText('Checklist version published.');
  await expect(page.getByRole('button', { name: 'Add section', exact: true })).toHaveCount(0);
  await page.getByRole('combobox').selectOption(published);
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Archived');
  await page.goBack();
  await expect(page.getByRole('combobox')).toHaveValue(draft);
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Published');
  await page.getByRole('link', { name: 'Back to Checklist Library' }).click();
  await expect(page.getByRole('article').first()).toContainText('Published V3');
  await expect(page.getByRole('article').first().locator('.checklist-card-counts dd')).toHaveText([
    '1',
    '1',
  ]);
  expect(await page.evaluate(() => window.checklistLibraryTest.legacyMutationCalls)).toEqual([]);
});

test('existing Draft offers navigation instead of another creation, including imported Drafts', async ({
  page,
}) => {
  await open(page, '', published);
  await expect(page.getByRole('button', { name: 'Create New Version', exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByText('This checklist already has a Draft. Open it to continue.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Open Draft V3', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`versionId=${draft}$`));
  await expect(page.getByRole('button', { name: 'Add section', exact: true })).toBeVisible();
  await open(page, 'legacy', archived);
  await expect(page.getByRole('button', { name: 'Create New Version', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Open Draft V2', exact: true }).click();
  await expect(page.getByText('Imported Legacy', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish Version', exact: true })).toHaveCount(0);
  expect(await calls(page)).toEqual([]);
});

for (const source of [published, archived]) {
  test(`clones eligible source ${source} into backend-selected Draft and preserves source content`, async ({
    page,
  }) => {
    await open(page, 'noDraft', source);
    const originalText = await page.locator('.checklist-sections').innerText();
    const originalState = await summary(page).locator('dd').nth(1).innerText();
    await page.getByRole('button', { name: 'Create New Version', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`Version ${source === published ? 2 : 1}`);
    await expect(dialog).toContainText(originalState);
    await expect(dialog).toContainText('source version will remain unchanged');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await calls(page)).toEqual([]);
    await page.getByRole('button', { name: 'Create New Version', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm New Version', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`versionId=${cloned}$`));
    await expect(page.getByRole('combobox')).toHaveValue(cloned);
    await expect(summary(page).locator('dd').nth(1)).toHaveText('Draft');
    await expect(page.getByRole('button', { name: 'Add section', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish Version', exact: true })).toBeVisible();
    expect(await calls(page)).toEqual([
      { method: 'createVersion', input: { template_id: template, source_version_id: source } },
    ]);
    await page.getByRole('combobox').selectOption(source);
    await expect(summary(page).locator('dd').nth(1)).toHaveText(originalState);
    await expect(page.locator('.checklist-sections')).toHaveText(originalText, {
      useInnerText: true,
    });
    await page.goBack();
    await expect(page.getByRole('combobox')).toHaveValue(cloned);
    await expect(summary(page).locator('dd').nth(1)).toHaveText('Draft');
  });
}

test('clone waits for invalidation, selects new UUID and never displays old content under the new URL', async ({
  page,
}) => {
  await open(page, 'noDraft', published);
  await page.getByRole('button', { name: 'Create New Version', exact: true }).click();
  await page.evaluate(() => {
    window.checklistLibraryTest.holdDetails('versions');
    window.checklistLibraryTest.holdDetails('content');
  });
  await page.getByRole('button', { name: 'Confirm New Version', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Confirm New Version', exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole('combobox')).toHaveValue(published);
  await expect(page).toHaveURL(new RegExp(`versionId=${published}$`));
  await page.evaluate(() => window.checklistLibraryTest.releaseDetails('versions'));
  await expect(page).toHaveURL(new RegExp(`versionId=${cloned}$`));
  await expect(page.getByText('Loading version content…', { exact: true })).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  await expect(page.locator('.checklist-sections')).toHaveCount(0);
  await page.evaluate(() => window.checklistLibraryTest.releaseDetails('content'));
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Draft');
  await page.getByRole('button', { name: 'Add inspection point', exact: true }).first().click();
  await page
    .getByRole('textbox', { name: 'Inspection point text (English)', exact: true })
    .fill('New Draft checkpoint');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('New Draft checkpoint', { exact: true })).toBeVisible();
  const input = (await calls(page))[1].input;
  expect(input).toMatchObject({ version_id: cloned, check_text_en: 'New Draft checkpoint' });
  expect(input).not.toHaveProperty('template_version');
});

test('verified imported Published source can be copied into a native Draft without changing its snapshot', async ({
  page,
}) => {
  await open(page, 'importedSource', published);
  await expect(page.getByText('Imported Legacy', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish Version', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Create New Version', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm New Version', exact: true }).click();
  await expect(page.getByRole('combobox')).toHaveValue(cloned);
  await expect(page.getByText('Imported Legacy', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add section', exact: true })).toBeVisible();
  await page.getByRole('combobox').selectOption(published);
  await expect(page.getByText('Imported Legacy', { exact: true })).toBeVisible();
  await expect(summary(page).locator('dd').nth(1)).toHaveText('Published');
});

for (const [mode, version, role] of [
  ['', draft, 'supervisor'],
  ['noDraft', published, 'supervisor'],
  ['inactive', draft, 'engineer'],
  ['inactive', published, 'engineer'],
  ['legacy', published, 'engineer'],
] as const) {
  test(`${mode || 'native'} ${version} ${role} cannot access lifecycle writes`, async ({
    page,
  }) => {
    await open(page, mode, version, role);
    await expect(
      page.getByRole('button', { name: /^(Publish Version|Create New Version)$/ }),
    ).toHaveCount(0);
    expect(await calls(page)).toEqual([]);
  });
}

test('foreign/missing selections and anonymous deep links never expose lifecycle actions', async ({
  page,
}) => {
  for (const mode of ['foreignContent', 'wrongVersionContent', 'contentMissing']) {
    await page.goto(
      `/tests/browser/fixtures/checklistLibrary.html?detail=${mode}#/hse/checklist/${template}?versionId=${draft}`,
    );
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^(Publish Version|Create New Version)$/ }),
    ).toHaveCount(0);
  }
  await page.goto(
    `/tests/browser/fixtures/checklistLibrary.html?role=anonymous#/hse/checklist/${template}?versionId=${draft}`,
  );
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  expect(await calls(page)).toEqual([]);
});

for (const action of ['publish', 'create'] as const) {
  test(`${action} network failure preserves source and offers retry without success feedback`, async ({
    page,
  }) => {
    await open(page, action === 'create' ? 'noDraft' : '', action === 'create' ? published : draft);
    const title = action === 'publish' ? 'Publish Version' : 'Create New Version';
    const confirmation = action === 'publish' ? 'Confirm Publish' : 'Confirm New Version';
    await page.getByRole('button', { name: title, exact: true }).click();
    const url = page.url();
    await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
    await page.getByRole('button', { name: confirmation, exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.locator('.checklist-lifecycle-dialog')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('dialog').getByRole('alert')).not.toContainText('sensitive');
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('button', { name: confirmation, exact: true })).toBeEnabled();
    await page.evaluate(() => window.checklistLibraryTest.setMutationFailure(null));
    await page.getByRole('button', { name: confirmation, exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await calls(page)).toHaveLength(2);
  });
}

for (const [mode, message] of [
  ['empty', 'Add at least one section'],
  ['draftEmptySection', 'Add at least one section'],
  ['orderingGap', 'numbering has gaps'],
] as const) {
  test(`${mode} publication rejection remains actionable without adding content or reorder rules to the UI`, async ({
    page,
  }) => {
    await open(page, mode);
    await page.getByRole('button', { name: 'Publish Version', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Publish', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(message);
    await expect(page.locator('.checklist-lifecycle-dialog')).toHaveAttribute('aria-busy', 'false');
    await expect(summary(page).locator('dd').nth(1)).toHaveText('Draft');
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Confirm Publish', exact: true })).toBeEnabled();
  });
}

test('concurrent Draft creation refreshes the list, disables retry and guides to the existing Draft', async ({
  page,
}) => {
  await open(page, 'noDraft', published);
  await page.getByRole('button', { name: 'Create New Version', exact: true }).click();
  await page.evaluate(() => window.checklistLibraryTest.addConcurrentDraft());
  await page.getByRole('button', { name: 'Confirm New Version', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('already has a Draft');
  await expect(page.locator('.checklist-lifecycle-dialog')).toHaveAttribute('aria-busy', 'false');
  await expect(
    page.getByRole('button', { name: 'Confirm New Version', exact: true }),
  ).toBeDisabled();
  await expect(page).toHaveURL(new RegExp(`versionId=${published}$`));
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Open Draft V3', exact: true }).click();
  await expect(page.getByRole('combobox')).toHaveValue(cloned);
});

for (const change of ['publish', 'retire']) {
  test(`concurrent ${change} reconciles eligibility and preserves the selected UUID`, async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Publish Version', exact: true }).click();
    await page.evaluate((change) => {
      if (change === 'publish') window.checklistLibraryTest.publishConcurrently();
      else window.checklistLibraryTest.retireTemplate();
    }, change);
    await page.getByRole('button', { name: 'Confirm Publish', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.locator('.checklist-lifecycle-dialog')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('button', { name: 'Confirm Publish', exact: true })).toBeDisabled();
    await expect(page).toHaveURL(new RegExp(`versionId=${draft}$`));
    await expect(page.locator('.toast')).toHaveCount(0);
  });
}

for (const code of ['FORBIDDEN', 'UNAUTHORIZED', 'NOT_FOUND', 'IMMUTABLE_RECORD'] as const) {
  test(`${code} disables lifecycle retries and sanitizes backend errors`, async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Publish Version', exact: true }).click();
    await page.evaluate((code) => window.checklistLibraryTest.setMutationFailure(code), code);
    await page.getByRole('button', { name: 'Confirm Publish', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.locator('.checklist-lifecycle-dialog')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('dialog').getByRole('alert')).not.toContainText('sensitive');
    await expect(page.getByRole('button', { name: 'Confirm Publish', exact: true })).toBeDisabled();
  });
}

test('membership changes while confirmation is open prevent submission', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Publish Version', exact: true }).click();
  await page.evaluate(() => window.checklistLibraryTest.setAuth('hse_supervisor'));
  await expect(page.getByRole('button', { name: 'Confirm Publish', exact: true })).toBeDisabled();
  expect(await calls(page)).toEqual([]);
  await page.evaluate(() => window.checklistLibraryTest.setAuth(null));
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
});

for (const width of [375, 768, 1366]) {
  test(`lifecycle confirmations fit ${width}px in English and Arabic`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    for (const action of ['publish', 'create']) {
      await open(
        page,
        action === 'create' ? 'longNoDraft' : 'long',
        action === 'create' ? published : draft,
      );
      for (const language of ['EN', 'AR']) {
        await page.getByRole('button', { name: language, exact: true }).click();
        const title =
          language === 'AR'
            ? action === 'publish'
              ? 'نشر الإصدار'
              : 'إنشاء إصدار جديد'
            : action === 'publish'
              ? 'Publish Version'
              : 'Create New Version';
        await page.getByRole('button', { name: title, exact: true }).click();
        const dialog = page.getByRole('dialog', { name: title, exact: true });
        await expect(dialog).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
        expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        await page.screenshot({
          path: testInfo.outputPath(`${action}-${width}-${language}.png`),
          animations: 'disabled',
        });
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: title, exact: true })).toBeFocused();
      }
    }
  });
}
