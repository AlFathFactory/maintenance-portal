import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/checklistLibrary';

const template = '00000000-0000-4000-8000-000000000001';
const draft = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const section = 'd1111111-1111-4111-8111-111111111111';
const item = 'e1111111-1111-4111-8111-111111111111';
const published = '22222222-2222-4222-8222-222222222222';
const archived = '11111111-1111-4111-8111-111111111111';
const calls = (page: Page) => page.evaluate(() => window.checklistLibraryTest.mutationCalls);
async function open(page: Page, mode = '', version = draft, role = 'engineer') {
  await page.goto(
    `/tests/browser/fixtures/checklistLibrary.html?detail=${mode}&role=${role}#/hse/checklist/${template}?versionId=${version}`,
  );
  await expect(page.locator('.checklist-details-summary')).toBeVisible();
}
async function sectionFields(page: Page, key = 'new_section') {
  await page.getByRole('textbox', { name: 'Section key', exact: true }).fill(key);
  await page.getByLabel('English section name').fill('New section');
  await page.getByLabel('Arabic section name').fill('قسم جديد');
}
async function save(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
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

test('native active Draft exposes CRUD; required fields, format and duplicate keys prevent writes', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await save(page);
  expect(await calls(page)).toEqual([]);
  await sectionFields(page, 'INVALID');
  await save(page);
  expect(await calls(page)).toEqual([]);
  await page.getByRole('textbox', { name: 'Section key', exact: true }).fill('condition');
  await save(page);
  await expect(page.getByRole('alert')).toHaveText(
    'This section key already exists in this version.',
  );
  expect(await calls(page)).toEqual([]);
  await page.getByRole('textbox', { name: 'Section key', exact: true }).fill('new_section');
  await page
    .getByRole('textbox', { name: 'Description — English (optional)', exact: true })
    .fill('Section description');
  await page
    .getByRole('textbox', { name: 'Description — Arabic (optional)', exact: true })
    .fill('وصف القسم');
  await expect(page.getByLabel('English section name')).toHaveAttribute('maxlength', '200');
  await expect(
    page.getByRole('textbox', { name: 'Description — English (optional)', exact: true }),
  ).toHaveAttribute('maxlength', '4000');
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.checklist-section h2')).toHaveText(['Condition', 'New section']);
  expect(await calls(page)).toEqual([
    {
      method: 'createSection',
      input: {
        section_key: 'new_section',
        name_en: 'New section',
        name_ar: 'قسم جديد',
        description_en: 'Section description',
        description_ar: 'وصف القسم',
        version_id: draft,
        sort_order: 2,
      },
    },
  ]);
  await expect(page).toHaveURL(new RegExp(`versionId=${draft}$`));
  await expect(page.getByRole('button', { name: 'Add section', exact: true })).toBeFocused();
  expect(await page.evaluate(() => window.checklistLibraryTest.legacyMutationCalls)).toEqual([]);
});

test('section edit prepopulates, preserves fields on network failure and retries with identity unchanged', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Edit section', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Section key', exact: true })).toHaveValue(
    'condition',
  );
  await expect(page.getByLabel('Arabic section name')).toHaveValue('الحالة');
  await expect(
    page.getByRole('textbox', { name: 'Description — English (optional)', exact: true }),
  ).toHaveValue('Check equipment condition.');
  await page.getByLabel('English section name').fill('Changed condition');
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
  await save(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('English section name')).toHaveValue('Changed condition');
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure(null));
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.checklist-section h2')).toHaveText('Changed condition');
  expect((await calls(page))[1]).toEqual({
    method: 'updateSection',
    input: {
      id: section,
      input: {
        section_key: 'condition',
        name_en: 'Changed condition',
        name_ar: 'الحالة',
        description_en: 'Check equipment condition.',
        description_ar: null,
      },
    },
  });
  await expect(page.getByRole('button', { name: 'Edit section', exact: true })).toBeFocused();
});

test('section delete names the section, warns of cascade, retains content on error and deletes once', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Delete section', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Condition');
  await expect(dialog).toContainText('its 1 checkpoints');
  expect(await calls(page)).toEqual([]);
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
  await dialog.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(page.locator('.checklist-section h2')).toHaveText('Condition');
  await page.evaluate(() => {
    window.checklistLibraryTest.setMutationFailure(null);
    window.checklistLibraryTest.holdMutation();
  });
  await dialog.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: 'Confirm deletion', exact: true }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.modal-backdrop').click({ position: { x: 2, y: 2 } });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => window.checklistLibraryTest.releaseMutation());
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.checklist-section')).toHaveCount(0);
  expect(await calls(page)).toEqual([
    { method: 'deleteSection', input: section },
    { method: 'deleteSection', input: section },
  ]);
});

test('checkpoint create uses selected UUID parents, next order, nullable Arabic and bilingual descriptions', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add checkpoint', exact: true }).click();
  await save(page);
  expect(await calls(page)).toEqual([]);
  await page
    .getByRole('textbox', { name: 'Checkpoint text (English)', exact: true })
    .fill('New point');
  await page
    .getByRole('textbox', { name: 'Description — English (optional)', exact: true })
    .fill('Point details');
  await page
    .getByRole('textbox', { name: 'Description — Arabic (optional)', exact: true })
    .fill('وصف النقطة');
  await expect(
    page.getByRole('textbox', { name: 'Checkpoint text (English)', exact: true }),
  ).toHaveAttribute('maxlength', '2000');
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.checklist-item-number')).toHaveText(['1.1', '1.2']);
  expect(await calls(page)).toEqual([
    {
      method: 'createItem',
      input: {
        check_text_en: 'New point',
        check_text_ar: null,
        description_en: 'Point details',
        description_ar: 'وصف النقطة',
        section_id: section,
        version_id: draft,
        sort_order: 2,
      },
    },
  ]);
  await page.getByRole('button', { name: 'AR', exact: true }).click();
  await expect(page.locator('.checklist-item-text').last()).toContainText('New point');
  await expect(page.locator('.checklist-item-text').last()).toContainText('وصف النقطة');
});

test('checkpoint edit and delete preserve relationships, failed text and explicit confirmation', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Edit checkpoint: Inspect hook', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Checkpoint text (Arabic, optional)', exact: true }),
  ).toHaveValue('افحص الخطاف');
  await expect(
    page.getByRole('textbox', { name: 'Description — Arabic (optional)', exact: true }),
  ).toHaveValue('ابحث عن التلف.');
  await page
    .getByRole('textbox', { name: 'Checkpoint text (English)', exact: true })
    .fill('Updated hook');
  await page
    .getByRole('textbox', { name: 'Checkpoint text (Arabic, optional)', exact: true })
    .fill('فحص محدث');
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
  await save(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Checkpoint text (English)', exact: true }),
  ).toHaveValue('Updated hook');
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure(null));
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await calls(page))[1]).toEqual({
    method: 'updateItem',
    input: {
      id: item,
      input: {
        check_text_en: 'Updated hook',
        check_text_ar: 'فحص محدث',
        description_en: 'Look for damage.',
        description_ar: 'ابحث عن التلف.',
      },
    },
  });
  await page.getByRole('button', { name: 'Delete checkpoint: Updated hook', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Updated hook');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await calls(page)).toHaveLength(2);
  await page.getByRole('button', { name: 'Delete checkpoint: Updated hook', exact: true }).click();
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
  await page.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure(null));
  await page.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.checklist-item-text')).toHaveCount(0);
  expect((await calls(page)).slice(2)).toEqual([
    { method: 'deleteItem', input: item },
    { method: 'deleteItem', input: item },
  ]);
});

test('pending forms lock inputs, trap focus and prevent duplicate submit, Escape and close', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await sectionFields(page);
  await page.getByRole('button', { name: 'Save', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeFocused();
  await page.evaluate(() => window.checklistLibraryTest.holdMutation());
  await save(page);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(page.getByLabel('English section name')).toBeDisabled();
  await page
    .getByRole('dialog')
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit());
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
  await page.evaluate(() => window.checklistLibraryTest.releaseMutation());
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const [mode, version, role] of [
  ['', published, 'engineer'],
  ['', archived, 'engineer'],
  ['legacy', published, 'engineer'],
  ['inactive', draft, 'engineer'],
  ['', draft, 'supervisor'],
] as const) {
  test(`${mode || 'native'} ${version} ${role} stays read-only`, async ({ page }) => {
    await open(page, mode, version, role);
    await expect(
      page.getByRole('button', { name: /^(Add|Edit|Delete|Publish|Clone|Duplicate|Move)/ }),
    ).toHaveCount(0);
    expect(await calls(page)).toEqual([]);
  });
}

for (const code of ['IMMUTABLE_RECORD', 'INVALID_STATE', 'FORBIDDEN', 'UNAUTHORIZED'] as const) {
  test(`${code} reconciles metadata and disables stale editing`, async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Edit section', exact: true }).click();
    await page.evaluate((code) => {
      window.checklistLibraryTest.setMutationFailure(code);
      if (code === 'IMMUTABLE_RECORD') window.checklistLibraryTest.changeDraft('published');
      if (code === 'INVALID_STATE') window.checklistLibraryTest.retireTemplate();
    }, code);
    await save(page);
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('alert')).not.toContainText('sensitive');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await expect(page.getByLabel('English section name')).toHaveValue('Condition');
    expect(
      (await page.evaluate(() => window.checklistLibraryTest.detailCalls)).filter(
        (call) => call.method === 'versions',
      ),
    ).toHaveLength(2);
  });
}

test('missing concurrent section disables retry and stale cached parents cannot be used', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add checkpoint', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Checkpoint text (English)', exact: true })
    .fill('Keep this text');
  await page.evaluate((id) => {
    window.checklistLibraryTest.removeSection(id);
    window.checklistLibraryTest.setMutationFailure('NOT_FOUND');
  }, section);
  await save(page);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('no longer available');
  await expect(
    page.getByRole('textbox', { name: 'Checkpoint text (English)', exact: true }),
  ).toHaveValue('Keep this text');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
});

test('server uniqueness rejection preserves fields, refreshes ordering and permits retry', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await sectionFields(page);
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('DUPLICATE_RECORD'));
  await save(page);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'position is already occupied',
  );
  await expect(page.getByRole('textbox', { name: 'Section key', exact: true })).toHaveValue(
    'new_section',
  );
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure(null));
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('successful CRUD refreshes draft-only library counts and preserves section expansion', async ({
  page,
}) => {
  await open(page, 'draftOnly');
  await page.getByRole('button', { name: 'Collapse section Condition', exact: true }).click();
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await sectionFields(page);
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Expand section Condition', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('link', { name: 'Back to Checklist Library' }).click();
  await expect(page.getByRole('article').first().locator('.checklist-card-counts dd')).toHaveText([
    '2',
    '1',
  ]);
  expect(await page.evaluate(() => window.checklistLibraryTest.calls.length)).toBeGreaterThan(0);
});

test('legacy dialog wrappers continue to call numeric Chain mutations exclusively', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/checklistLibrary.html#/legacy-editor');
  await page.getByRole('button', { name: 'Legacy add section', exact: true }).click();
  await sectionFields(page);
  await expect(
    page.getByRole('textbox', { name: 'Description — English (optional)', exact: true }),
  ).toHaveCount(0);
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Legacy add checkpoint', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Checkpoint text (English)', exact: true })
    .fill('Legacy point');
  await expect(
    page.getByRole('textbox', { name: 'Checkpoint text (Arabic, optional)', exact: true }),
  ).toHaveCount(0);
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Legacy delete section', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const legacy = await page.evaluate(() => window.checklistLibraryTest.legacyMutationCalls);
  expect(legacy.map((call) => call.method)).toEqual([
    'createChecklistSection',
    'createChecklistItem',
    'deleteChecklistSection',
  ]);
  expect(legacy[0].input).toEqual([
    {
      section_key: 'new_section',
      name_en: 'New section',
      name_ar: 'قسم جديد',
      template_version: 1,
      sort_order: 2,
    },
  ]);
  expect(legacy[1].input).toEqual([
    { check_text_en: 'Legacy point', section_id: section, template_version: 1, sort_order: 2 },
  ]);
  expect(await calls(page)).toEqual([]);
});

for (const width of [375, 768, 1366]) {
  test(`editor and all dialogs fit ${width}px in English and Arabic`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await open(page, 'long');
    for (const language of ['EN', 'AR']) {
      await page.getByRole('button', { name: language, exact: true }).click();
      const arabic = language === 'AR';
      await page
        .getByRole('button', { name: arabic ? 'إضافة قسم' : 'Add section', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const fields = dialog.locator('input, textarea');
      for (let index = 0; index < (await fields.count()); index++) {
        await expect(fields.nth(index)).toHaveAttribute(
          'dir',
          index === 2 || index === 4 ? 'rtl' : 'ltr',
        );
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`editor-${width}-${language}.png`),
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      await page
        .getByRole('button', { name: arabic ? 'إضافة نقطة فحص' : 'Add checkpoint', exact: true })
        .click();
      await expect(dialog).toBeVisible();
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.keyboard.press('Escape');
      await page
        .getByRole('button', { name: arabic ? 'حذف القسم' : 'Delete section', exact: true })
        .click();
      await expect(dialog).toBeVisible();
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.keyboard.press('Escape');
    }
  });
}
