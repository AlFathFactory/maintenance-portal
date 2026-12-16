import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/checklistLibrary';
import type { HSEChecklistVersionDetails } from '../../src/domain/hseChecklist';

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
  const key = page.getByRole('textbox', { name: 'Section key', exact: true });
  await expect(key).toHaveAccessibleDescription(/lowercase English letters/);
  await expect(key).toHaveAttribute('required', '');
  await expect(page.getByText('Fields marked * are required.')).toBeVisible();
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
  // Simulate an app language change without dismissing the modal.
  await page.getByRole('button', { name: 'AR', exact: true }).dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'إضافة قسم' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('مفتاح هذا القسم موجود بالفعل في الإصدار.');
  await expect(page.getByRole('textbox', { name: 'مفتاح القسم' })).toHaveValue('condition');
  await page.getByRole('button', { name: 'EN', exact: true }).dispatchEvent('click');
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
  await expect(dialog).toContainText('its inspection points (1)');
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
  await page.getByRole('button', { name: 'Add inspection point', exact: true }).click();
  await save(page);
  expect(await calls(page)).toEqual([]);
  await page
    .getByRole('textbox', { name: 'Inspection point text (English)', exact: true })
    .fill('New point');
  await page
    .getByRole('textbox', { name: 'Description — English (optional)', exact: true })
    .fill('Point details');
  await page
    .getByRole('textbox', { name: 'Description — Arabic (optional)', exact: true })
    .fill('وصف النقطة');
  await expect(
    page.getByRole('textbox', { name: 'Inspection point text (English)', exact: true }),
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
  await page
    .getByRole('button', { name: 'Edit inspection point: Inspect hook', exact: true })
    .click();
  await expect(
    page.getByRole('textbox', { name: 'Inspection point text (Arabic, optional)', exact: true }),
  ).toHaveValue('افحص الخطاف');
  await expect(
    page.getByRole('textbox', { name: 'Description — Arabic (optional)', exact: true }),
  ).toHaveValue('ابحث عن التلف.');
  await page
    .getByRole('textbox', { name: 'Inspection point text (English)', exact: true })
    .fill('Updated hook');
  await page
    .getByRole('textbox', { name: 'Inspection point text (Arabic, optional)', exact: true })
    .fill('فحص محدث');
  await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
  await save(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Inspection point text (English)', exact: true }),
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
  await page
    .getByRole('button', { name: 'Delete inspection point: Updated hook', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toContainText('Updated hook');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await calls(page)).toHaveLength(2);
  await page
    .getByRole('button', { name: 'Delete inspection point: Updated hook', exact: true })
    .click();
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
  await page.getByRole('button', { name: 'Add inspection point', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Inspection point text (English)', exact: true })
    .fill('Keep this text');
  await page.evaluate((id) => {
    window.checklistLibraryTest.removeSection(id);
    window.checklistLibraryTest.setMutationFailure('NOT_FOUND');
  }, section);
  await save(page);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('no longer available');
  await expect(
    page.getByRole('textbox', { name: 'Inspection point text (English)', exact: true }),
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
    .getByRole('textbox', { name: 'Inspection point text (English)', exact: true })
    .fill('Legacy point');
  await expect(
    page.getByRole('textbox', { name: 'Inspection point text (Arabic, optional)', exact: true }),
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
        .getByRole('button', {
          name: arabic ? 'إضافة نقطة فحص' : 'Add inspection point',
          exact: true,
        })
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

test.describe('ordering', () => {
  const s2 = 'd2222222-2222-4222-8222-222222222222';
  const s3 = 'd3333333-3333-4333-8333-333333333333';
  const i2 = 'e2222222-2222-4222-8222-222222222222';
  const i3 = 'e4444444-4444-4444-8444-444444444444';
  const sectionIds = [section, s2, s3];
  const itemIds = [item, i2, i3];
  const sectionView = (page: Page, id: string) =>
    page.locator('.checklist-section').filter({ has: page.locator(`#checklist-heading-${id}`) });
  const serverContent = (page: Page) =>
    page.evaluate(() => window.checklistLibraryTest.currentContent());
  const contentByParent = (data: HSEChecklistVersionDetails | null) =>
    Object.fromEntries(
      (data?.sections ?? []).map((section) => [
        section.id,
        section.items.map((item) => ({ ...item })),
      ]),
    );

  test('sections move both directions with complete UUID sets and preserve children and expansion', async ({
    page,
  }) => {
    await open(page, 'ordering');
    const original = contentByParent(await serverContent(page));
    await expect(
      page.getByRole('button', { name: 'Move Section Up: Condition', exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Move Section Down: Final review', exact: true }),
    ).toBeDisabled();
    await page
      .getByRole('button', { name: 'Collapse section Identification', exact: true })
      .click();
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Identification',
      'Condition',
      'Final review',
    ]);
    await expect(page.locator('.checklist-section-number')).toHaveText(['1', '2', '3']);
    await expect(
      page.getByRole('button', { name: 'Expand section Identification', exact: true }),
    ).toHaveAttribute('aria-expanded', 'false');
    await expect(
      page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }),
    ).toBeFocused();
    await page.getByRole('button', { name: 'Move Section Up: Condition', exact: true }).click();
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Condition',
      'Identification',
      'Final review',
    ]);
    expect(await calls(page)).toEqual([
      {
        method: 'reorderSections',
        input: { version_id: draft, ordered_section_ids: [s2, section, s3] },
      },
      { method: 'reorderSections', input: { version_id: draft, ordered_section_ids: sectionIds } },
    ]);
    expect(contentByParent(await serverContent(page))).toEqual(original);
    await expect(page).toHaveURL(new RegExp(`versionId=${draft}$`));
    expect(await page.evaluate(() => window.checklistLibraryTest.legacyMutationCalls)).toEqual([]);
  });

  test('checkpoints move both directions only within their parent section and preserve content', async ({
    page,
  }) => {
    await open(page, 'ordering');
    const before = await serverContent(page);
    const view = sectionView(page, section);
    await expect(
      view.getByRole('button', { name: 'Move Inspection Point Up: Inspect hook', exact: true }),
    ).toBeDisabled();
    await expect(
      view.getByRole('button', { name: 'Move Inspection Point Down: Inspect chain', exact: true }),
    ).toBeDisabled();
    await view
      .getByRole('button', { name: 'Move Inspection Point Down: Inspect hook', exact: true })
      .click();
    await expect(view.locator('.checklist-item-text')).toHaveText([
      'Inspect latch',
      'Inspect hookLook for damage.',
      'Inspect chainLook for damage.',
    ]);
    await view
      .getByRole('button', { name: 'Move Inspection Point Up: Inspect chain', exact: true })
      .click();
    await expect(view.locator('.checklist-item-text')).toHaveText([
      'Inspect latch',
      'Inspect chainLook for damage.',
      'Inspect hookLook for damage.',
    ]);
    await expect(view.locator('.checklist-item-number')).toHaveText(['1.1', '1.2', '1.3']);
    expect(await calls(page)).toEqual([
      { method: 'reorderItems', input: { section_id: section, ordered_item_ids: [i2, item, i3] } },
      { method: 'reorderItems', input: { section_id: section, ordered_item_ids: [i2, i3, item] } },
    ]);
    const after = await serverContent(page);
    expect(after?.sections.slice(1)).toEqual(before?.sections.slice(1));
    const textById = (data: HSEChecklistVersionDetails | null) =>
      Object.fromEntries(
        (data?.sections[0].items ?? []).map(({ sort_order: _sort, ...entry }) => [entry.id, entry]),
      );
    expect(textById(after)).toEqual(textById(before));
  });

  test('pending moves lock competing actions and navigation without optimistic order or duplicate requests', async ({
    page,
  }) => {
    await open(page, 'ordering', published);
    await page.getByRole('combobox').selectOption(draft);
    await expect(page.getByRole('button', { name: 'Add section', exact: true })).toBeVisible();
    await page.evaluate(() => window.checklistLibraryTest.holdMutation());
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
    await expect.poll(async () => (await calls(page)).length).toBe(1);
    await expect(page.getByText('Saving order', { exact: false })).toBeVisible();
    for (const name of [
      'Move Section Down: Condition',
      'Move Inspection Point Down: Inspect hook',
      'Edit section',
      'Publish Version',
    ]) {
      await expect(page.getByRole('button', { name, exact: true }).first()).toBeDisabled();
    }
    await expect(page.getByRole('combobox')).toBeDisabled();
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Condition',
      'Identification',
      'Final review',
    ]);
    await expect(page.locator('.toast')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`versionId=${draft}$`));
    expect(await calls(page)).toHaveLength(1);
    await page.evaluate(() => window.checklistLibraryTest.releaseMutation());
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Identification',
      'Condition',
      'Final review',
    ]);
    await expect(page.locator('.toast')).toHaveText('Order updated.');
  });

  test('failed writes preserve confirmed order, show no success and allow refresh and retry', async ({
    page,
  }) => {
    await open(page, 'ordering');
    await page.evaluate(() => window.checklistLibraryTest.setMutationFailure('NETWORK_ERROR'));
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Condition',
      'Identification',
      'Final review',
    ]);
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.getByRole('alert')).not.toContainText('sensitive database diagnostic');
    await page.evaluate(() => window.checklistLibraryTest.setMutationFailure(null));
    await page.getByRole('button', { name: 'Refresh and try again', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Identification',
      'Condition',
      'Final review',
    ]);
    expect(await calls(page)).toHaveLength(2);
  });

  test('preflight detects a stale visible order and requires a new move against refreshed content', async ({
    page,
  }) => {
    await open(page, 'ordering');
    await page.evaluate(
      (ids) => window.checklistLibraryTest.remoteSectionOrder(ids),
      [s2, section, s3],
    );
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Refresh the content and try again');
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Identification',
      'Condition',
      'Final review',
    ]);
    expect(await calls(page)).toEqual([]);
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Identification',
      'Final review',
      'Condition',
    ]);
    expect(await calls(page)).toEqual([
      {
        method: 'reorderSections',
        input: { version_id: draft, ordered_section_ids: [s2, s3, section] },
      },
    ]);
  });

  test('backend exact-set conflict refreshes concurrent checkpoints and permits a safe retry', async ({
    page,
  }) => {
    await open(page, 'ordering');
    await page.evaluate(() => window.checklistLibraryTest.holdMutation());
    await page
      .getByRole('button', { name: 'Move Inspection Point Down: Inspect hook', exact: true })
      .click();
    await expect.poll(async () => (await calls(page)).length).toBe(1);
    await page.evaluate((id) => window.checklistLibraryTest.addRemoteCheckpoint(id), section);
    await page.evaluate(() => window.checklistLibraryTest.releaseMutation());
    await expect(page.getByRole('alert')).toContainText('Refresh the content and try again');
    await expect(sectionView(page, section).locator('.checklist-item-text')).toHaveCount(4);
    await expect(page.locator('.toast')).toHaveCount(0);
    await page
      .getByRole('button', { name: 'Move Inspection Point Down: Inspect hook', exact: true })
      .click();
    await expect(page.locator('.toast')).toHaveText('Order updated.');
    expect((await calls(page))[1]).toEqual({
      method: 'reorderItems',
      input: {
        section_id: section,
        ordered_item_ids: [i2, item, i3, 'e9999999-9999-4999-8999-999999999999'],
      },
    });
  });

  test('void RPC success is verified against refreshed order before reporting success', async ({
    page,
  }) => {
    await open(page, 'ordering');
    await page.evaluate(() => window.checklistLibraryTest.setIgnoreReorder(true));
    await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.locator('.checklist-section h2')).toHaveText([
      'Condition',
      'Identification',
      'Final review',
    ]);
    expect(await calls(page)).toHaveLength(1);
  });

  for (const code of ['IMMUTABLE_RECORD', 'INVALID_STATE', 'FORBIDDEN', 'UNAUTHORIZED'] as const) {
    test(`${code} removes reorder controls and retains a sanitized error`, async ({ page }) => {
      await open(page, 'ordering');
      await page.evaluate((code) => window.checklistLibraryTest.setMutationFailure(code), code);
      await page.getByRole('button', { name: 'Move Section Down: Condition', exact: true }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(
        page.getByRole('button', { name: /^Move (Section|Inspection Point)/ }),
      ).toHaveCount(0);
      await expect(page.getByRole('alert')).not.toContainText('sensitive database diagnostic');
      await expect(page.locator('.toast')).toHaveCount(0);
    });
  }

  for (const [mode, version, role] of [
    ['ordering', published, 'engineer'],
    ['ordering', archived, 'engineer'],
    ['ordering', draft, 'supervisor'],
    ['legacy', published, 'engineer'],
    ['legacy', archived, 'engineer'],
    ['inactive', draft, 'engineer'],
  ] as const) {
    test(`${mode} ${version} ${role} exposes no ordering controls`, async ({ page }) => {
      await page.goto(
        `/tests/browser/fixtures/checklistLibrary.html?detail=${mode}&role=${role}#/hse/checklist/${template}?versionId=${version}`,
      );
      await expect(page.locator('.checklist-details-summary')).toBeVisible();
      await expect(
        page.getByRole('button', { name: /^Move (Section|Inspection Point)/ }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: /^Update (section|inspection point) numbering/ }),
      ).toHaveCount(0);
      expect(await calls(page)).toEqual([]);
    });
  }

  test('foreign version content and anonymous access cannot expose ordering actions', async ({
    page,
  }) => {
    await open(page, 'ordering');
    await page.goto(
      `/tests/browser/fixtures/checklistLibrary.html?detail=foreignContent#/hse/checklist/${template}?versionId=${draft}`,
    );
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^Move (Section|Inspection Point)/ }),
    ).toHaveCount(0);
    await page.goto(
      `/tests/browser/fixtures/checklistLibrary.html?role=anonymous#/hse/checklist/${template}?versionId=${draft}`,
    );
    await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  });

  for (const mode of ['orderingGaps', 'orderingSingleton']) {
    test(`${mode} repairs numbering through complete-set RPCs and permits publication`, async ({
      page,
    }) => {
      await open(page, mode);
      const initial = await serverContent(page);
      await page.getByRole('button', { name: 'Update section numbering', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Update section numbering', exact: true }),
      ).toHaveCount(0);
      for (const entry of initial?.sections ?? []) {
        await sectionView(page, entry.id)
          .getByRole('button', { name: 'Update inspection point numbering', exact: true })
          .click();
        await expect(
          sectionView(page, entry.id).getByRole('button', {
            name: 'Update inspection point numbering',
            exact: true,
          }),
        ).toHaveCount(0);
      }
      const after = await serverContent(page);
      expect(after?.sections.map((section) => section.id)).toEqual(
        initial?.sections.map((section) => section.id),
      );
      after?.sections.forEach((entry, index) => {
        expect(entry.sort_order).toBe(index + 1);
        expect(entry.items.map((item) => item.id)).toEqual(
          initial?.sections[index].items.map((item) => item.id),
        );
        expect(entry.items.map((item) => item.sort_order)).toEqual(
          entry.items.map((_, i) => i + 1),
        );
      });
      expect((await calls(page)).map((call) => call.method)).toEqual([
        'reorderSections',
        ...(initial?.sections.map(() => 'reorderItems') ?? []),
      ]);
      await page.getByRole('button', { name: 'Publish Version', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm Publish', exact: true }).click();
      await expect(page.locator('.checklist-details-summary dd').nth(1)).toHaveText('Published');
    });
  }

  for (const width of [375, 768, 1366]) {
    test(`ordering fits ${width}px with keyboard moves in English and Arabic`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 950 });
      await open(page, 'orderingLong');
      for (const language of ['EN', 'AR']) {
        await page.getByRole('button', { name: language, exact: true }).click();
        const section = page.locator('.checklist-section').first();
        const button = section.getByRole('button', {
          name:
            language === 'AR'
              ? /^\u062a\u062d\u0631\u064a\u0643 \u0627\u0644\u0642\u0633\u0645 \u0644\u0623\u0633\u0641\u0644/
              : /^Move Section Down/,
        });
        await expect(button).toBeEnabled();
        await expect(button).toHaveAttribute(
          'title',
          (await button.getAttribute('aria-label')) ?? '',
        );
        await button.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('.toast')).toHaveText(
          language === 'AR'
            ? '\u062a\u0645 \u062a\u062d\u062f\u064a\u062b \u0627\u0644\u062a\u0631\u062a\u064a\u0628.'
            : 'Order updated.',
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
        await page.screenshot({
          path: testInfo.outputPath(`ordering-${width}-${language}.png`),
          animations: 'disabled',
        });
      }
    });
  }
});
