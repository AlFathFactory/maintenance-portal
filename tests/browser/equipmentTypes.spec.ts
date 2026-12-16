import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/equipmentTypes';

const firstId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const card = (page: Page, code = 'lifting_beam') =>
  page.getByRole('article').filter({ hasText: code });
const mutations = (page: Page) =>
  page.evaluate(() =>
    window.equipmentTypesTest.calls.filter(
      (call) => call.method === 'create' || call.method === 'update',
    ),
  );
async function open(page: Page, mode = '', role = 'engineer') {
  await page.goto(
    `/tests/browser/fixtures/equipmentTypes.html?mode=${mode}&role=${role}#/hse/equipment-types`,
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'Equipment Types', exact: true }),
  ).toBeVisible();
}
async function fill(
  page: Page,
  values: Record<string, string> = {
    code: 'new_type',
    name_en: 'New category',
    name_ar: 'فئة جديدة',
  },
) {
  for (const [field, value] of Object.entries(values))
    await page.getByRole('dialog').locator(`[name="${field}"]`).fill(value);
}
async function create(page: Page) {
  await page.getByRole('button', { name: 'Create Equipment Type', exact: true }).click();
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('maintenance-portal-language', 'en'));
  await page.route('**/src/features/auth/AuthProvider.tsx*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { useAuth, AuthProvider } from "/tests/browser/fixtures/equipmentTypes.tsx";',
    }),
  );
  await page.route('**/src/services/hse/index.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { hseChecklistRepository, hseRepository } from "/tests/browser/fixtures/equipmentTypes.tsx";',
    }),
  );
});

test('list uses backend categories and status without fetching every detail row', async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(card(page).getByRole('heading')).toHaveText('Lifting beam');
  await expect(card(page).getByText('عارضة الرفع', { exact: true })).toBeVisible();
  await expect(card(page).getByText('Active', { exact: true })).toBeVisible();
  await expect(card(page, 'wire_rope').getByText('Inactive', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.equipmentTypesTest.calls)).toEqual([
    { method: 'list', args: [null] },
  ]);
  await expect(page.getByRole('button', { name: /Delete|Assign|Inspect|QR/ })).toHaveCount(0);
  await card(page).getByRole('button', { name: 'View Details', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Custom category description.');
  await expect(page.getByRole('dialog')).toContainText('وصف فئة معدات مخصص.');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click();
  await card(page, 'wire_rope').getByRole('button', { name: 'View Details', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Not recorded');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click();
  await page.getByRole('button', { name: 'AR', exact: true }).click();
  await expect(card(page).getByRole('heading')).toHaveText('عارضة الرفع');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('local search supports code, English and Arabic, while status filtering uses the supported argument', async ({
  page,
}) => {
  await open(page);
  const search = page.getByRole('searchbox', { name: 'Search equipment types', exact: true });
  await search.fill('  LIFTING_BEAM  ');
  await expect(page.getByRole('article')).toHaveCount(1);
  await search.fill('حزام');
  await expect(page.getByRole('article').getByRole('heading')).toHaveText('Textile sling');
  await search.fill(' rope ');
  await expect(page.getByRole('article').getByRole('heading')).toHaveText('Wire rope');
  expect(await page.evaluate(() => window.equipmentTypesTest.calls)).toHaveLength(1);
  await page
    .getByRole('combobox', { name: 'Equipment type status', exact: true })
    .selectOption('active');
  await expect(
    page.getByText('No equipment types match your search or filters.', { exact: true }),
  ).toBeVisible();
  await search.fill('');
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.getByRole('combobox').selectOption('inactive');
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear Filters', exact: true }).first().click();
  await expect(page.getByRole('article')).toHaveCount(3);
  expect(
    await page.evaluate(() =>
      window.equipmentTypesTest.calls
        .filter((call) => call.method === 'list')
        .map((call) => call.args),
    ),
  ).toEqual([[null], [true], [false]]);
});

test('empty dataset, loading and fetch failure have distinct states and retry works', async ({
  page,
}) => {
  await open(page, 'empty');
  await expect(
    page.getByText('No equipment types have been configured yet.', { exact: true }),
  ).toBeVisible();
  await open(page, 'loading');
  await expect(page.getByText('Loading equipment types…', { exact: true })).toBeVisible();
  await page.evaluate(() => window.equipmentTypesTest.release('list'));
  await expect(page.getByRole('article')).toHaveCount(3);
  await open(page, 'error');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('alert')).not.toContainText('sensitive database diagnostic');
  await page.evaluate(() => window.equipmentTypesTest.setFailure('list', null));
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
});

for (const mode of ['forbidden', 'expired']) {
  test(`${mode} list responses hide management and protected data`, async ({ page }) => {
    await open(page, mode);
    await expect(page.getByRole('alert')).toBeVisible();
    if (mode === 'expired')
      await expect(page.getByRole('alert')).toContainText('Your session has expired');
    await expect(page.getByRole('article')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add Equipment Type', exact: true })).toHaveCount(
      0,
    );
  });
}

test('creation validation handles blank fields, code format and verified length limits', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add Equipment Type', exact: true }).click();
  await create(page);
  await expect(page.getByRole('alert')).toHaveCount(3);
  await fill(page, { code: 'Bad-Code', name_en: '   ', name_ar: 'فئة جديدة' });
  await create(page);
  await expect(page.getByText('This field is required.', { exact: true })).toBeVisible();
  await expect(
    page
      .getByText(
        'Use 2–80 lowercase English letters, digits or underscores, starting with a letter.',
        { exact: true },
      )
      .last(),
  ).toBeVisible();
  await fill(page, {
    code: 'new_type',
    name_en: 'A'.repeat(201),
    description_en: 'A'.repeat(4001),
  });
  await create(page);
  await expect(page.getByText('Use no more than 200 characters.', { exact: true })).toBeVisible();
  await expect(page.getByText('Use no more than 4,000 characters.', { exact: true })).toBeVisible();
  expect(await mutations(page)).toEqual([]);
});

test('create trims metadata, uses backend identity and displays the new type across existing filters', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('combobox').selectOption('inactive');
  await page.getByRole('searchbox').fill('no-match');
  await page.getByRole('button', { name: 'Add Equipment Type', exact: true }).click();
  await fill(page, {
    code: '  new_type  ',
    name_en: '  New category  ',
    name_ar: '  فئة جديدة  ',
    description_en: '  Description  ',
    description_ar: '   ',
  });
  await create(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.getByRole('combobox')).toHaveValue('all');
  await expect(card(page, 'new_type').getByRole('heading')).toHaveText('New category');
  expect(await mutations(page)).toEqual([
    {
      method: 'create',
      args: [
        {
          code: 'new_type',
          name_en: 'New category',
          name_ar: 'فئة جديدة',
          description_en: 'Description',
          description_ar: null,
          is_active: true,
        },
      ],
    },
  ]);
  await expect(page.locator('.toast')).toHaveText('Equipment type created.');
  await expect(page.getByRole('button', { name: 'Add Equipment Type', exact: true })).toBeFocused();
});

test('duplicate code preserves entered values and allows a corrected retry', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add Equipment Type', exact: true }).click();
  await fill(page, { code: 'lifting_beam', name_en: 'New category', name_ar: 'فئة جديدة' });
  await create(page);
  await expect(page.getByRole('alert')).toHaveText('This equipment type code already exists.');
  await expect(page.getByRole('textbox', { name: 'English Name', exact: true })).toHaveValue(
    'New category',
  );
  await expect(page.locator('.toast')).toHaveCount(0);
  await fill(page, { code: 'new_type' });
  await create(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await mutations(page)).toHaveLength(2);
});

test('pending creation blocks duplicate requests, closure and browser navigation', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/equipmentTypes.html#/hse/checklist');
  await page.getByRole('link', { name: 'Equipment Types', exact: true }).click();
  await page.getByRole('button', { name: 'Add Equipment Type', exact: true }).click();
  await fill(page);
  await page.evaluate(() => window.equipmentTypesTest.hold('create'));
  await create(page);
  await expect(
    page.getByRole('button', { name: 'Create Equipment Type', exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole('textbox', { name: 'English Name', exact: true })).toBeDisabled();
  await page
    .getByRole('dialog')
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit());
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.modal-backdrop').click({ position: { x: 2, y: 2 } });
  await page.goBack();
  await expect(page).toHaveURL(/#\/hse\/equipment-types$/);
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await mutations(page)).toHaveLength(1);
  await page.evaluate(() => window.equipmentTypesTest.release('create'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('edit prepopulates full metadata, preserves immutable code and updates only changed fields', async ({
  page,
}) => {
  await open(page);
  await card(page).getByRole('button', { name: 'Edit Equipment Type', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Equipment Type Code', exact: true }),
  ).toHaveAttribute('readonly', '');
  await expect(
    page.getByRole('textbox', { name: 'Description — Arabic (optional)', exact: true }),
  ).toHaveValue('وصف فئة معدات مخصص.');
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await fill(page, { name_en: 'Changed beam' });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page).getByRole('heading')).toHaveText('Changed beam');
  expect(await mutations(page)).toEqual([
    { method: 'update', args: [firstId, { name_en: 'Changed beam' }] },
  ]);
  await expect(
    card(page).getByRole('button', { name: 'Edit Equipment Type', exact: true }),
  ).toBeFocused();
});

test('failed edit retains values and retries without a false success toast', async ({ page }) => {
  await open(page);
  await card(page).getByRole('button', { name: 'Edit Equipment Type', exact: true }).click();
  await fill(page, { name_en: 'My change' });
  await page.evaluate(() => window.equipmentTypesTest.setFailure('update', 'NETWORK_ERROR'));
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'English Name', exact: true })).toHaveValue(
    'My change',
  );
  await expect(card(page).getByRole('heading')).toHaveText('Lifting beam');
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.evaluate(() => window.equipmentTypesTest.setFailure('update', null));
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await mutations(page)).toHaveLength(2);
});

test('concurrent edits preserve entered values and require an explicit reload before saving', async ({
  page,
}) => {
  await open(page);
  await card(page).getByRole('button', { name: 'Edit Equipment Type', exact: true }).click();
  await fill(page, { name_en: 'My draft' });
  await page.evaluate(
    (id) => window.equipmentTypesTest.remoteUpdate(id, { name_en: 'Remote change' }),
    firstId,
  );
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed while you were editing');
  await expect(page.getByRole('textbox', { name: 'English Name', exact: true })).toHaveValue(
    'My draft',
  );
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  expect(await mutations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Load Latest Values', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'English Name', exact: true })).toHaveValue(
    'Remote change',
  );
  await fill(page, { name_en: 'Reviewed change' });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page).getByRole('heading')).toHaveText('Reviewed change');
});

test('a missing record does not overwrite stale data or discard the entered form', async ({
  page,
}) => {
  await open(page);
  await card(page).getByRole('button', { name: 'Edit Equipment Type', exact: true }).click();
  await fill(page, { name_en: 'Keep this value' });
  await page.evaluate((id) => window.equipmentTypesTest.remove(id), firstId);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('no longer available');
  await expect(page.getByRole('textbox', { name: 'English Name', exact: true })).toHaveValue(
    'Keep this value',
  );
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  expect(await mutations(page)).toEqual([]);
});

test('deactivation requires confirmation, preserves history and refreshes status and dependent summaries', async ({
  page,
}) => {
  await open(page);
  await card(page).getByRole('button', { name: 'Deactivate', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Lifting beam');
  await expect(dialog).toContainText('disables its checklist assignments');
  await expect(dialog).toContainText('Historical records are preserved');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await mutations(page)).toEqual([]);
  await card(page).getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.evaluate(() => window.equipmentTypesTest.hold('update'));
  await page.getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Confirm Deactivation', exact: true }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(card(page).getByText('Active', { exact: true })).toBeVisible();
  await page.evaluate(() => window.equipmentTypesTest.release('update'));
  await expect(dialog).toHaveCount(0);
  await expect(card(page).getByText('Inactive', { exact: true })).toBeVisible();
  expect(await mutations(page)).toEqual([
    { method: 'update', args: [firstId, { is_active: false }] },
  ]);
  expect(
    await page.evaluate(() =>
      window.equipmentTypesTest.assignmentCount(window.equipmentTypesTest.ids[0]),
    ),
  ).toBe(0);
  await card(page).getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(card(page).getByText('Active', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.equipmentTypesTest.assignmentCount(window.equipmentTypesTest.ids[0]),
    ),
  ).toBe(0);
  expect((await mutations(page))[1]).toEqual({
    method: 'update',
    args: [firstId, { is_active: true }],
  });
  expect(
    (await page.evaluate(() => window.equipmentTypesTest.rows())).map((row) => row.id),
  ).toContain(firstId);
});

test('activation is a single status update and disappearance under an Inactive filter is handled', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('combobox').selectOption('inactive');
  await card(page, 'wire_rope').getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveText('Equipment type activated.');
  expect(await mutations(page)).toEqual([
    { method: 'update', args: [secondId, { is_active: true }] },
  ]);
});

for (const code of ['INVALID_STATE', 'FORBIDDEN', 'UNAUTHORIZED', 'NOT_FOUND'] as const) {
  test(`${code} deactivation rejection stays localized and never reports success`, async ({
    page,
  }) => {
    await open(page);
    await card(page).getByRole('button', { name: 'Deactivate', exact: true }).click();
    await page.evaluate((code) => window.equipmentTypesTest.setFailure('update', code), code);
    await page.getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('alert')).not.toContainText(
      'sensitive database diagnostic',
    );
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(card(page).getByText('Active', { exact: true })).toBeVisible();
  });
}

test('Supervisor can read details and filter but cannot open management dialogs', async ({
  page,
}) => {
  await open(page, '', 'supervisor');
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(
    page.getByRole('button', {
      name: /^(Add Equipment Type|Edit Equipment Type|Activate|Deactivate)$/,
    }),
  ).toHaveCount(0);
  await card(page).getByRole('button', { name: 'View Details', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Custom category description.');
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(await mutations(page)).toEqual([]);
});

test('lost membership removes management dialogs and anonymous deep links are protected', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add Equipment Type', exact: true }).click();
  await page.evaluate(() => window.equipmentTypesTest.setAuth('hse_supervisor'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Equipment Type', exact: true })).toHaveCount(
    0,
  );
  await page.evaluate(() => window.equipmentTypesTest.setAuth(null));
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  await page.goto(
    '/tests/browser/fixtures/equipmentTypes.html?role=anonymous#/hse/equipment-types',
  );
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.equipmentTypesTest.calls)).toEqual([]);
});

test('actual application route and navigation highlight work with mocked HSE auth/repository', async ({
  page,
}) => {
  await page.goto('/#/hse/equipment-types');
  await expect(page.getByRole('heading', { name: 'Equipment Types', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Equipment Types', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('article')).toHaveCount(3);
});

test('Arabic validation and duplicate-code feedback remain actionable', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'AR', exact: true }).click();
  await page.getByRole('button', { name: 'إضافة نوع معدات', exact: true }).click();
  await fill(page, { code: 'lifting_beam', name_en: 'Category', name_ar: 'فئة' });
  await page.getByRole('button', { name: 'إنشاء نوع معدات', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('يوجد نوع معدات بهذا الكود بالفعل.');
});

for (const width of [375, 768, 1366]) {
  test(`equipment categories and dialogs fit ${width}px in English and Arabic`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await open(page, 'long');
    for (const language of ['EN', 'AR']) {
      await page.getByRole('button', { name: language, exact: true }).click();
      const arabic = language === 'AR';
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({
        path: testInfo.outputPath(`types-${width}-${language}.png`),
        animations: 'disabled',
      });
      const add = page.getByRole('button', {
        name: arabic ? 'إضافة نوع معدات' : 'Add Equipment Type',
        exact: true,
      });
      await add.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page
        .getByRole('button', {
          name: arabic ? 'إنشاء نوع معدات' : 'Create Equipment Type',
          exact: true,
        })
        .focus();
      await page.keyboard.press('Tab');
      await expect(
        dialog.getByRole('button', { name: arabic ? 'إغلاق' : 'Close', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(add).toBeFocused();
      await card(page)
        .getByRole('button', {
          name: arabic ? 'تعديل نوع المعدات' : 'Edit Equipment Type',
          exact: true,
        })
        .click();
      await expect(
        dialog.getByRole('textbox', {
          name: arabic ? 'الاسم بالإنجليزية' : 'English Name',
          exact: true,
        }),
      ).toBeVisible();
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`type-dialog-${width}-${language}.png`),
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      await card(page)
        .getByRole('button', { name: arabic ? 'إيقاف التفعيل' : 'Deactivate', exact: true })
        .click();
      await expect(dialog).toContainText(arabic ? 'السجلات التاريخية' : 'Historical records');
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await page.keyboard.press('Escape');
    }
  });
}
