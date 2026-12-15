import { expect, test, type Page } from '@playwright/test';
import type {} from './fixtures/equipmentTypes';

const panel = (page: Page) =>
  page.getByRole('region', { name: 'Assigned Checklists', exact: true });
const assignment = (page: Page, name = 'Routine Inspection') =>
  panel(page).getByRole('article', { name, exact: true });
const writes = (page: Page) =>
  page.evaluate(() =>
    window.equipmentTypesTest.calls.filter((call) =>
      ['default', 'deactivate'].includes(call.method),
    ),
  );
async function open(page: Page, mode = '', role = 'engineer', code = 'lifting_beam') {
  await page.goto(
    `/tests/browser/fixtures/equipmentTypes.html?mode=${mode}&role=${role}#/hse/equipment-types`,
  );
  await page
    .getByRole('article')
    .filter({ hasText: code })
    .getByRole('button', { name: 'View Details', exact: true })
    .click();
  await expect(panel(page)).toBeVisible();
}
async function deactivate(page: Page, name = 'Routine Inspection') {
  await assignment(page, name)
    .getByRole('button', { name: 'Deactivate Assignment', exact: true })
    .click();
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

for (const role of ['engineer', 'supervisor']) {
  test(`${role} follows an assignment by template UUID and returns to Equipment Types`, async ({
    page,
  }) => {
    await page.goto(`/?role=${role}#/hse/equipment-types`);
    await page.getByRole('searchbox').fill('lifting');
    await page.getByRole('combobox').selectOption('active');
    const equipment = page.getByRole('article').filter({ hasText: 'lifting_beam' });
    await equipment.getByRole('button', { name: 'View Details' }).click();
    const dialog = page.getByRole('dialog');
    const breadcrumb = dialog.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(breadcrumb.locator('[aria-current]')).toHaveText('Lifting beam');
    await expect(page.locator('.hse-nav [aria-current]')).toHaveText('Equipment Types');
    await breadcrumb.getByRole('button', { name: 'Equipment Types' }).click();
    await expect(dialog).toHaveCount(0);
    await equipment.getByRole('button', { name: 'View Details' }).click();
    const link = assignment(page).getByRole('link', { name: 'Routine Inspection' });
    const path = '#/hse/checklist/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await expect(link).toHaveAttribute('href', path);
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/?role=${role}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Routine Inspection');
    await expect(page.locator('.hse-nav [aria-current]')).toHaveText('Checklist Library');
    await expect(page.getByRole('combobox')).toHaveValue('77777777-7777-4777-8777-000000000001');
    await expect(page.getByRole('main')).toBeFocused();
    await page.goBack();
    await expect(equipment).toBeVisible();
    await expect(link).toBeVisible();
    await expect(dialog.locator(':focus')).toHaveCount(1);
    await expect(assignment(page)).toHaveAttribute('data-default', 'true');
    await expect(page.getByRole('searchbox')).toHaveValue('lifting');
    await expect(page.getByRole('combobox')).toHaveValue('active');
    await page.goForward();
    await expect(page.locator('.hse-breadcrumb [aria-current]')).toHaveText('Routine Inspection');
    await page.getByRole('link', { name: 'Back to Checklist Library' }).click();
    await expect(page).toHaveURL(/#\/hse\/checklist$/);
    expect(await writes(page)).toEqual([]);
  });
}

test('equipment details restore on reload and stay dismissed on later visits', async ({ page }) => {
  await open(page);
  await page.reload();
  await expect(assignment(page).getByRole('link')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/?role=engineer#/hse/equipment-types');
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await writes(page)).toEqual([]);
});

test('unverified assignment names stay plain text when template lookup fails', async ({ page }) => {
  await open(page);
  await expect(assignment(page).getByRole('link')).toBeVisible();
  await page.evaluate(() => {
    window.equipmentTypesTest.setFailure('template', 'FORBIDDEN');
    return window.equipmentTypesTest.refresh();
  });
  await expect(panel(page).getByRole('alert').first()).toBeVisible();
  await expect(panel(page).getByRole('link')).toHaveCount(0);
});

test('details show scoped active, inactive, default and template states without inventing pinned versions', async ({
  page,
}) => {
  await open(page);
  await expect(panel(page).getByRole('article')).toHaveCount(3);
  await expect(assignment(page).getByText('Default Checklist', { exact: true })).toBeVisible();
  await expect(assignment(page).getByText('Active Assignment', { exact: true })).toBeVisible();
  await expect(assignment(page).getByText('Current Published version: 3')).toBeVisible();
  await expect(
    assignment(page, 'Previous Inspection Template').getByText('Inactive Assignment', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    assignment(page, 'Previous Inspection Template').getByText('Template inactive'),
  ).toBeVisible();
  await expect(assignment(page, 'Previous Inspection Template').getByRole('button')).toHaveCount(0);
  await expect(assignment(page).getByRole('button', { name: 'Set as Default' })).toHaveCount(0);
  await expect(panel(page)).toContainText('no version is pinned');
  await expect(
    panel(page).getByRole('button', { name: 'Assign Checklist', exact: true }),
  ).toBeVisible();
  const calls = await page.evaluate(() => window.equipmentTypesTest.calls);
  expect(calls.find((call) => call.method === 'assignments')?.args).toEqual([
    {
      equipment_type_id: '11111111-1111-4111-8111-111111111111',
      active: null,
      limit: 20,
      offset: 0,
    },
  ]);
  expect(calls.filter((call) => call.method === 'eligible')).toHaveLength(1);
});

test('switching equipment types never leaks the previous assignments', async ({ page }) => {
  await open(page);
  await expect(panel(page).getByRole('article')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page
    .getByRole('article')
    .filter({ hasText: 'textile_sling' })
    .getByRole('button', { name: 'View Details', exact: true })
    .click();
  await expect(panel(page)).toContainText('No checklists assigned yet.');
  await expect(panel(page).getByRole('article')).toHaveCount(0);
});

test('loading and failed reads can recover without exposing stale actions', async ({ page }) => {
  await open(page, 'assignmentsLoading');
  await expect(panel(page).getByRole('status')).toHaveText('Loading checklist assignments…');
  await expect(panel(page).getByRole('article')).toHaveCount(0);
  await page.evaluate(() => window.equipmentTypesTest.release('assignments'));
  await expect(panel(page).getByRole('article')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await open(page, 'assignmentsError');
  await expect(panel(page).getByRole('alert')).toBeVisible();
  await page.evaluate(() => window.equipmentTypesTest.setFailure('assignments', null));
  await panel(page).getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(panel(page).getByRole('article')).toHaveCount(3);
});

test('pagination exposes all returned assignments without fabricated totals', async ({ page }) => {
  await open(page, 'assignmentsPaged');
  await expect(panel(page).getByRole('article')).toHaveCount(20);
  await panel(page).getByRole('button', { name: 'Next', exact: true }).click();
  await expect(panel(page).getByRole('article')).toHaveCount(2);
  await expect(panel(page).getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await panel(page).getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(panel(page).getByRole('article')).toHaveCount(20);
});

test('Engineer changes default once with the assignment UUID and waits for confirmed reads', async ({
  page,
}) => {
  await open(page);
  await assignment(page, 'Detailed Safety Inspection')
    .getByRole('button', { name: 'Set as Default' })
    .click();
  await expect(
    assignment(page, 'Detailed Safety Inspection').getByText('Default Checklist', { exact: true }),
  ).toBeVisible();
  await expect(assignment(page).getByText('Default Checklist', { exact: true })).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveText('Default checklist updated.');
  expect(await writes(page)).toEqual([
    { method: 'default', args: [{ assignment_id: '66666666-6666-4666-8666-000000000002' }] },
  ]);
});

test('deactivation identifies both sides, warns about default removal, and Cancel performs no mutation', async ({
  page,
}) => {
  await open(page);
  await deactivate(page);
  const confirmation = panel(page).getByRole('group', { name: 'Deactivate Checklist Assignment' });
  await expect(confirmation).toContainText('Routine Inspection');
  await expect(confirmation).toContainText('Lifting beam (lifting_beam)');
  await expect(confirmation).toContainText('no replacement is selected automatically');
  await expect(confirmation.getByRole('heading')).toBeFocused();
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await writes(page)).toEqual([]);
  await expect(
    panel(page).getByRole('heading', { name: 'Assigned Checklists', exact: true }),
  ).toBeFocused();
});

test('deactivation preserves assignment records and clears default without selecting a replacement', async ({
  page,
}) => {
  await open(page);
  await deactivate(page);
  await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
  await expect(page.locator('.toast')).toHaveText('Checklist assignment deactivated.');
  await expect(assignment(page).getByText('Inactive Assignment', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('Default Checklist', { exact: true })).toHaveCount(0);
  const records = await page.evaluate(() => window.equipmentTypesTest.assignments());
  expect(records).toHaveLength(3);
  expect(records[0]).toMatchObject({ is_active: false, is_default: false });
  expect(await writes(page)).toEqual([
    { method: 'deactivate', args: [{ assignment_id: records[0].id }] },
  ]);
});

for (const operation of ['default', 'deactivate'] as const) {
  test(`${operation} pending blocks competing actions, duplicate activation, Escape, backdrop and navigation`, async ({
    page,
  }) => {
    await page.goto('/tests/browser/fixtures/equipmentTypes.html#/hse/checklist');
    await page.getByRole('link', { name: 'Equipment Types', exact: true }).click();
    await page
      .getByRole('article')
      .filter({ hasText: 'lifting_beam' })
      .getByRole('button', { name: 'View Details', exact: true })
      .click();
    await expect(assignment(page)).toBeVisible();
    await page.evaluate((method) => window.equipmentTypesTest.hold(method), operation);
    if (operation === 'deactivate') await deactivate(page);
    const action =
      operation === 'default'
        ? assignment(page, 'Detailed Safety Inspection').getByRole('button', {
            name: 'Set as Default',
          })
        : panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true });
    await action.click();
    await expect(action).toBeDisabled();
    await action.evaluate((node: HTMLButtonElement) => node.click());
    await page.keyboard.press('Escape');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close', exact: true })
      .first()
      .click();
    await page.locator('.modal-backdrop').click({ position: { x: 2, y: 2 } });
    await page.goBack();
    await expect(page).toHaveURL(/#\/hse\/equipment-types$/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(async () => (await writes(page)).length).toBe(1);
    await page.evaluate((method) => window.equipmentTypesTest.release(method), operation);
    await expect(page.locator('.toast')).toBeVisible();
  });

  test(`${operation} rejects a stale row before writing and refresh permits a reviewed retry`, async ({
    page,
  }) => {
    await open(page);
    if (operation === 'deactivate') await deactivate(page);
    await page.evaluate(() =>
      window.equipmentTypesTest.remoteAssignment('66666666-6666-4666-8666-000000000002', {
        is_default: false,
      }),
    );
    if (operation === 'default')
      await assignment(page, 'Detailed Safety Inspection')
        .getByRole('button', { name: 'Set as Default' })
        .click();
    else {
      // The confirmation's exact row changed while it was open.
      await page.evaluate(() =>
        window.equipmentTypesTest.remoteAssignment('66666666-6666-4666-8666-000000000001', {
          is_default: true,
        }),
      );
      await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
    }
    await expect(panel(page).getByRole('alert')).toContainText('has changed');
    expect(await writes(page)).toHaveLength(0);
    await panel(page).getByRole('button', { name: 'Refresh and Retry' }).click();
    if (operation === 'default')
      await assignment(page, 'Detailed Safety Inspection')
        .getByRole('button', { name: 'Set as Default' })
        .click();
    else
      await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
    await expect(page.locator('.toast')).toBeVisible();
    expect(await writes(page)).toHaveLength(1);
  });

  for (const mode of ['assignmentNoop', 'assignmentCommitted']) {
    test(`${operation} ${mode} never reports unconfirmed success or automatically resubmits`, async ({
      page,
    }) => {
      await open(page, mode);
      if (operation === 'default')
        await assignment(page, 'Detailed Safety Inspection')
          .getByRole('button', { name: 'Set as Default' })
          .click();
      else {
        await deactivate(page);
        await panel(page)
          .getByRole('button', { name: 'Confirm Deactivation', exact: true })
          .click();
      }
      await expect(panel(page).getByRole('alert')).toBeVisible();
      await expect(page.locator('.toast')).toHaveCount(0);
      expect(await writes(page)).toHaveLength(1);
      await panel(page).getByRole('button', { name: 'Refresh and Retry' }).click();
      await expect(panel(page).getByRole('alert')).toHaveCount(0);
      expect(await writes(page)).toHaveLength(1);
      if (mode === 'assignmentCommitted' && operation === 'deactivate')
        await expect(panel(page).getByRole('group')).toHaveCount(0);
    });
  }
}

for (const code of [
  'NETWORK_ERROR',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'DUPLICATE_RECORD',
  'INVALID_STATE',
  'NOT_FOUND',
] as const) {
  test(`deactivation ${code} preserves current view and safe localized feedback`, async ({
    page,
  }) => {
    await open(page);
    await deactivate(page);
    await page.evaluate(
      (failure) => window.equipmentTypesTest.setFailure('deactivate', failure),
      code,
    );
    await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
    await expect(panel(page).getByRole('alert')).toBeVisible();
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(assignment(page).getByText('Active Assignment', { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).not.toContainText('sensitive database diagnostic');
    if (!['FORBIDDEN', 'UNAUTHORIZED'].includes(code)) {
      await expect(panel(page).getByRole('group')).toBeVisible();
      await page.evaluate(() => window.equipmentTypesTest.setFailure('deactivate', null));
      await panel(page).getByRole('button', { name: 'Refresh and Retry' }).click();
      await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
      await expect(page.locator('.toast')).toHaveText('Checklist assignment deactivated.');
    }
  });
}

test('Supervisor stays read-only and anonymous access makes no repository requests', async ({
  page,
}) => {
  await open(page, '', 'supervisor');
  await expect(panel(page).getByRole('article')).toHaveCount(3);
  await expect(panel(page)).toContainText('read-only for Supervisors');
  await expect(panel(page).getByRole('button')).toHaveCount(0);
  expect(await writes(page)).toEqual([]);
  await page.goto(
    '/tests/browser/fixtures/equipmentTypes.html?role=anonymous#/hse/equipment-types',
  );
  await expect(page).toHaveURL(/access-denied/);
  expect(await page.evaluate(() => window.equipmentTypesTest.calls)).toEqual([]);
});

test('role revocation during preflight prevents a write and hides the confirmation', async ({
  page,
}) => {
  await open(page);
  await deactivate(page);
  await page.evaluate(() => window.equipmentTypesTest.hold('assignments'));
  await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
  await expect(
    panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => {
    window.equipmentTypesTest.setAuth('hse_supervisor');
    window.equipmentTypesTest.release('assignments');
  });
  await expect(panel(page).getByRole('group')).toHaveCount(0);
  await expect(
    panel(page).getByRole('button', { name: 'Deactivate Assignment', exact: true }),
  ).toHaveCount(0);
  expect(await writes(page)).toEqual([]);
});

test('inactive equipment types and eligibility failures cannot offer defaults', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(async () => {
    window.equipmentTypesTest.remoteUpdate(window.equipmentTypesTest.ids[0], { is_active: false });
    await window.equipmentTypesTest.refresh();
  });
  await expect(panel(page)).toContainText('This equipment type is inactive');
  await expect(panel(page).getByRole('button', { name: 'Set as Default' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await open(page);
  await page.evaluate(async () => {
    window.equipmentTypesTest.setFailure('eligible', 'NETWORK_ERROR');
    await window.equipmentTypesTest.refresh();
  });
  await expect(panel(page).getByRole('alert')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Set as Default' })).toHaveCount(0);
});

for (const width of [375, 768, 1366]) {
  test(`assignment details and confirmation fit ${width}px in Arabic/English with keyboard focus`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await open(page, 'assignmentsLong');
    await page.keyboard.press('Escape');
    for (const language of ['EN', 'AR']) {
      await page.getByRole('button', { name: language, exact: true }).click();
      const arabic = language === 'AR';
      const trigger = page
        .getByRole('article')
        .filter({ hasText: 'lifting_beam' })
        .getByRole('button', { name: arabic ? 'عرض التفاصيل' : 'View Details', exact: true });
      await trigger.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(
        dialog.getByText(arabic ? 'ربط نشط' : 'Active Assignment', { exact: true }).first(),
      ).toBeVisible();
      await dialog
        .getByRole('button', {
          name: arabic ? 'إلغاء تفعيل الربط' : 'Deactivate Assignment',
          exact: true,
        })
        .first()
        .click();
      await expect(
        dialog.getByRole('heading', {
          name: arabic ? 'إلغاء تفعيل ربط قائمة الفحص' : 'Deactivate Checklist Assignment',
          exact: true,
        }),
      ).toBeFocused();
      await expect(
        dialog.getByText(
          arabic ? 'لن يُختار بديل تلقائيًا' : 'no replacement is selected automatically',
          { exact: false },
        ),
      ).toBeVisible();
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({
        path: testInfo.outputPath(`assignments-${width}-${language}.png`),
        animations: 'disabled',
      });
      await dialog
        .getByRole('button', { name: arabic ? 'إغلاق' : 'Close', exact: true })
        .last()
        .focus();
      await page.keyboard.press('Tab');
      await expect(
        dialog.getByRole('button', { name: arabic ? 'إغلاق' : 'Close', exact: true }).first(),
      ).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
  });
}

const candidateId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const creationDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Assign Checklist', exact: true });
const creationWrites = (page: Page) =>
  page.evaluate(() => window.equipmentTypesTest.calls.filter((call) => call.method === 'assign'));
async function openCreation(page: Page, mode = '') {
  await open(page, mode);
  await panel(page).getByRole('button', { name: 'Assign Checklist', exact: true }).click();
  await expect(creationDialog(page)).toBeVisible();
}
async function chooseMonthly(page: Page) {
  await creationDialog(page)
    .getByRole('searchbox', { name: 'Search Available Checklists' })
    .fill('monthly');
  const radio = creationDialog(page).getByRole('radio', { name: /Monthly Safety Review/ });
  await expect(radio).toBeEnabled();
  await radio.check();
  await expect(
    creationDialog(page).getByRole('button', { name: 'Confirm Assignment', exact: true }),
  ).toBeEnabled();
}

test('creation reuses one dialog, shows equipment context, restores focus and Cancel makes no writes', async ({
  page,
}) => {
  await openCreation(page);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(creationDialog(page)).toContainText('Lifting beam');
  await expect(creationDialog(page)).toContainText('lifting_beam');
  await expect(creationDialog(page).getByRole('searchbox')).toBeFocused();
  await expect(
    creationDialog(page).getByRole('button', { name: 'Confirm Assignment', exact: true }),
  ).toBeDisabled();
  await creationDialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    panel(page).getByRole('button', { name: 'Assign Checklist', exact: true }),
  ).toBeFocused();
  expect(await creationWrites(page)).toEqual([]);
});

test('candidate search uses the entire paged library, supports Arabic and excludes Draft/inactive templates', async ({
  page,
}) => {
  await openCreation(page);
  const dialog = creationDialog(page);
  await expect(dialog.getByRole('radio')).toHaveCount(12);
  await expect(dialog.getByRole('radio', { name: /Monthly Safety Review/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog).toContainText('Library page 2');
  await expect(dialog.getByRole('radio', { name: /Monthly Safety Review/ })).toBeVisible();
  await dialog.getByRole('searchbox').fill('مراجعة السلامة');
  await expect(dialog.getByRole('radio')).toHaveCount(1);
  await expect(dialog.getByRole('radio', { name: /Monthly Safety Review/ })).toBeEnabled();
  await dialog.getByRole('searchbox').fill('draft_only');
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await expect(dialog).toContainText('No Published checklists on this page');
  await dialog.getByRole('searchbox').fill('retired_checklist');
  await expect(dialog).toContainText('No eligible checklists are available');
  expect(
    await page.evaluate(() =>
      window.equipmentTypesTest.calls
        .filter((call) => call.method === 'library')
        .map((call) => call.args[0]),
    ),
  ).toContainEqual({ search: 'مراجعة السلامة', active: true, limit: 12, offset: 0 });
});

test('active and historical inactive pairs are disabled using exact scoped assignment reads', async ({
  page,
}) => {
  await openCreation(page, 'inactiveAssignment');
  const dialog = creationDialog(page);
  await dialog.getByRole('searchbox').fill('Routine');
  await expect(dialog.getByRole('radio')).toBeDisabled();
  await expect(dialog).toContainText('Already Assigned');
  await dialog.getByRole('searchbox').fill('Previous');
  await expect(dialog.getByRole('radio')).toBeDisabled();
  await expect(dialog).toContainText('Previously assigned — inactive');
  expect(await creationWrites(page)).toEqual([]);
  const scoped = await page.evaluate(() =>
    window.equipmentTypesTest.calls.filter(
      (call) =>
        call.method === 'assignments' &&
        (call.args[0] as { checklist_template_id?: string }).checklist_template_id,
    ),
  );
  expect(scoped.length).toBeGreaterThan(0);
});

test('empty, loading and failed candidate discovery remain distinct and errors can refresh', async ({
  page,
}) => {
  await openCreation(page, 'candidatesEmpty');
  await expect(creationDialog(page)).toContainText('No eligible checklists are available');
  await openCreation(page, 'candidatesLoading');
  await expect(creationDialog(page).getByRole('status')).toHaveText(
    'Loading available checklists…',
  );
  await page.evaluate(() => window.equipmentTypesTest.release('library'));
  await expect(creationDialog(page).getByRole('radio')).toHaveCount(12);
  await openCreation(page, 'candidatesError');
  await expect(creationDialog(page).getByRole('alert')).toBeVisible();
  await expect(creationDialog(page)).not.toContainText('No eligible checklists are available');
  await page.evaluate(() => window.equipmentTypesTest.setFailure('library', null));
  await creationDialog(page).getByRole('button', { name: 'Refresh Candidates' }).click();
  await expect(creationDialog(page).getByRole('radio')).toHaveCount(12);
});

for (const setDefault of [false, true]) {
  test(`creation sends Template UUID and atomic set_default=${setDefault}, then displays confirmed association`, async ({
    page,
  }) => {
    await openCreation(page);
    await chooseMonthly(page);
    if (setDefault)
      await creationDialog(page)
        .getByRole('checkbox', { name: 'Set as Default Checklist' })
        .check();
    await creationDialog(page)
      .getByRole('button', { name: 'Confirm Assignment', exact: true })
      .click();
    await expect(assignment(page, 'Monthly Safety Review')).toBeVisible();
    await expect(page.locator('.toast')).toHaveText('Checklist assigned.');
    expect(await creationWrites(page)).toEqual([
      {
        method: 'assign',
        args: [
          {
            equipment_type_id: '11111111-1111-4111-8111-111111111111',
            checklist_template_id: candidateId,
            set_default: setDefault,
          },
        ],
      },
    ]);
    const records = await page.evaluate(() => window.equipmentTypesTest.assignments());
    expect(records).toHaveLength(4);
    expect(records.filter((row) => row.is_default)).toHaveLength(1);
    expect(records.find((row) => row.checklist_template_id === candidateId)).toMatchObject({
      is_active: true,
      is_default: setDefault,
    });
    await expect(
      (setDefault ? assignment(page, 'Monthly Safety Review') : assignment(page)).getByText(
        'Default Checklist',
        { exact: true },
      ),
    ).toBeVisible();
  });
}

test('a created assignment beyond page one remains visible and supports existing default and deactivation actions', async ({
  page,
}) => {
  await openCreation(page, 'assignmentsPaged');
  await chooseMonthly(page);
  await creationDialog(page)
    .getByRole('button', { name: 'Confirm Assignment', exact: true })
    .click();
  const created = assignment(page, 'Monthly Safety Review');
  await expect(created).toBeVisible();
  await expect(panel(page)).toContainText('The newly assigned checklist is shown first');
  await created.getByRole('button', { name: 'Set as Default' }).click();
  await expect(created.getByText('Default Checklist', { exact: true })).toBeVisible();
  await deactivate(page, 'Monthly Safety Review');
  await panel(page).getByRole('button', { name: 'Confirm Deactivation', exact: true }).click();
  await expect(created.getByText('Inactive Assignment', { exact: true })).toBeVisible();
});

test('pending creation prevents duplicate submission, closing, competing operations and navigation', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/equipmentTypes.html#/hse/checklist');
  await page.getByRole('link', { name: 'Equipment Types', exact: true }).click();
  await page
    .getByRole('article')
    .filter({ hasText: 'lifting_beam' })
    .getByRole('button', { name: 'View Details', exact: true })
    .click();
  await panel(page).getByRole('button', { name: 'Assign Checklist', exact: true }).click();
  await chooseMonthly(page);
  await page.evaluate(() => window.equipmentTypesTest.hold('assign'));
  await creationDialog(page)
    .getByRole('button', { name: 'Confirm Assignment', exact: true })
    .click();
  await expect(
    creationDialog(page).getByRole('button', { name: 'Confirm Assignment', exact: true }),
  ).toBeDisabled();
  await expect(creationDialog(page).getByRole('searchbox')).toBeDisabled();
  await expect(creationDialog(page).getByRole('checkbox')).toBeDisabled();
  await creationDialog(page)
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit());
  await page.keyboard.press('Escape');
  await creationDialog(page).getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.modal-backdrop').click({ position: { x: 2, y: 2 } });
  await page.goBack();
  await expect(page).toHaveURL(/#\/hse\/equipment-types$/);
  await expect(creationDialog(page)).toBeVisible();
  expect(await creationWrites(page)).toHaveLength(1);
  await page.evaluate(() => window.equipmentTypesTest.release('assign'));
  await expect(assignment(page, 'Monthly Safety Review')).toBeVisible();
});

test('invalid selection is rejected before calling the assignment mutation', async ({ page }) => {
  await openCreation(page);
  await creationDialog(page)
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit());
  await expect(creationDialog(page).getByRole('alert')).toHaveText(
    'Select a checklist before confirming.',
  );
  expect(await creationWrites(page)).toEqual([]);
});

test('a selection that loses its Published version during detail loading explains why confirmation is disabled', async ({
  page,
}) => {
  await openCreation(page);
  const dialog = creationDialog(page);
  await dialog.getByRole('searchbox').fill('monthly_safety');
  await expect(dialog.getByRole('radio')).toBeEnabled();
  await page.evaluate((id) => window.equipmentTypesTest.remoteTemplate(id, {}, false), candidateId);
  await dialog.getByRole('radio').check();
  await expect(dialog.getByRole('alert')).toContainText('no longer eligible');
  await expect(
    dialog.getByRole('button', { name: 'Confirm Assignment', exact: true }),
  ).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Refresh Candidates' })).toBeEnabled();
  expect(await creationWrites(page)).toEqual([]);
});

test('a concurrent creation during submission follows the verified upsert contract and keeps one pair', async ({
  page,
}) => {
  await openCreation(page);
  await chooseMonthly(page);
  await page.evaluate(() => window.equipmentTypesTest.hold('assign'));
  await creationDialog(page)
    .getByRole('button', { name: 'Confirm Assignment', exact: true })
    .click();
  await expect.poll(async () => (await creationWrites(page)).length).toBe(1);
  const otherId = await page.evaluate((id) => {
    const f = window.equipmentTypesTest;
    const other = f.remoteAssign({ equipment_type_id: f.ids[0], checklist_template_id: id });
    f.release('assign');
    return other;
  }, candidateId);
  await expect(assignment(page, 'Monthly Safety Review')).toBeVisible();
  const pairs = await page.evaluate(
    (id) =>
      window.equipmentTypesTest.assignments().filter((row) => row.checklist_template_id === id),
    candidateId,
  );
  expect(pairs).toHaveLength(1);
  expect(pairs[0].id).toBe(otherId);
  expect(await creationWrites(page)).toHaveLength(1);
});

for (const change of [
  'templateInactive',
  'unpublished',
  'typeInactive',
  'typeMissing',
  'alreadyAssigned',
  'historicalInactive',
] as const) {
  test(`creation preflight rejects stale eligibility: ${change}`, async ({ page }) => {
    await openCreation(page);
    await chooseMonthly(page);
    await page.evaluate(
      ({ change, id }) => {
        const f = window.equipmentTypesTest;
        if (change === 'templateInactive') f.remoteTemplate(id, { is_active: false });
        if (change === 'unpublished') f.remoteTemplate(id, {}, false);
        if (change === 'typeInactive') f.remoteUpdate(f.ids[0], { is_active: false });
        if (change === 'typeMissing') f.remove(f.ids[0]);
        if (change === 'alreadyAssigned' || change === 'historicalInactive') {
          const assignmentId = f.remoteAssign({
            equipment_type_id: f.ids[0],
            checklist_template_id: id,
          });
          if (change === 'historicalInactive')
            f.remoteAssignment(assignmentId, { is_active: false });
        }
      },
      { change, id: candidateId },
    );
    await creationDialog(page)
      .getByRole('button', { name: 'Confirm Assignment', exact: true })
      .click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    expect(await creationWrites(page)).toEqual([]);
    await expect(page.locator('.toast')).toHaveCount(0);
  });
}

for (const code of [
  'NETWORK_ERROR',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'DUPLICATE_RECORD',
  'INVALID_STATE',
  'SUPABASE_UNAVAILABLE',
] as const) {
  test(`creation ${code} preserves selection and default intent without false success`, async ({
    page,
  }) => {
    await openCreation(page);
    await chooseMonthly(page);
    await creationDialog(page).getByRole('checkbox').check();
    await page.evaluate((code) => window.equipmentTypesTest.setFailure('assign', code), code);
    await creationDialog(page)
      .getByRole('button', { name: 'Confirm Assignment', exact: true })
      .click();
    await expect(creationDialog(page).getByRole('alert').first()).toBeVisible();
    await expect(
      creationDialog(page).getByRole('radio', { name: /Monthly Safety Review/ }),
    ).toBeChecked();
    await expect(creationDialog(page).getByRole('checkbox')).toBeChecked();
    await expect(
      creationDialog(page).getByRole('button', { name: 'Confirm Assignment', exact: true }),
    ).toBeDisabled();
    await expect(creationDialog(page)).not.toContainText('sensitive database diagnostic');
    await expect(page.locator('.toast')).toHaveCount(0);
    expect(await creationWrites(page)).toHaveLength(1);
    if (code === 'NETWORK_ERROR') {
      await page.evaluate(() => window.equipmentTypesTest.setFailure('assign', null));
      await creationDialog(page).getByRole('button', { name: 'Refresh Candidates' }).click();
      await creationDialog(page)
        .getByRole('button', { name: 'Confirm Assignment', exact: true })
        .click();
      await expect(assignment(page, 'Monthly Safety Review')).toBeVisible();
    }
  });
}

for (const mode of ['assignmentNoop', 'assignmentCommitted']) {
  test(`creation ${mode} reconciles uncertain results without automatic resubmission`, async ({
    page,
  }) => {
    await openCreation(page, mode);
    await chooseMonthly(page);
    await creationDialog(page)
      .getByRole('button', { name: 'Confirm Assignment', exact: true })
      .click();
    await expect(creationDialog(page).getByRole('alert').first()).toBeVisible();
    await expect(page.locator('.toast')).toHaveCount(0);
    expect(await creationWrites(page)).toHaveLength(1);
    await creationDialog(page).getByRole('button', { name: 'Refresh Candidates' }).click();
    expect(await creationWrites(page)).toHaveLength(1);
    if (mode === 'assignmentCommitted') {
      await expect(
        creationDialog(page).getByRole('button', { name: 'Confirm Assignment', exact: true }),
      ).toBeDisabled();
      await creationDialog(page).getByRole('button', { name: 'View Existing Assignment' }).click();
      await expect(assignment(page, 'Monthly Safety Review')).toBeVisible();
    }
  });
}

test('Supervisor cannot open creation and role revocation during preflight prevents writes', async ({
  page,
}) => {
  await open(page, '', 'supervisor');
  await expect(
    panel(page).getByRole('button', { name: 'Assign Checklist', exact: true }),
  ).toHaveCount(0);
  await openCreation(page);
  await chooseMonthly(page);
  await page.evaluate(() => window.equipmentTypesTest.hold('versions'));
  await creationDialog(page)
    .getByRole('button', { name: 'Confirm Assignment', exact: true })
    .click();
  await expect(
    creationDialog(page).getByRole('button', { name: 'Confirm Assignment', exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => {
    window.equipmentTypesTest.setAuth('hse_supervisor');
    window.equipmentTypesTest.release('versions');
  });
  await expect(creationDialog(page)).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  expect(await creationWrites(page)).toEqual([]);
});

for (const width of [375, 768, 1366]) {
  test(`creation fits ${width}px in English/Arabic with keyboard selection and focus trapping`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 950 });
    await open(page, 'candidateLong');
    await page.keyboard.press('Escape');
    for (const language of ['EN', 'AR']) {
      const arabic = language === 'AR';
      await page.getByRole('button', { name: language, exact: true }).click();
      await page
        .getByRole('article')
        .filter({ hasText: 'lifting_beam' })
        .getByRole('button', { name: arabic ? 'عرض التفاصيل' : 'View Details', exact: true })
        .click();
      await page
        .getByRole('button', { name: arabic ? 'ربط قائمة فحص' : 'Assign Checklist', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('searchbox')).toBeFocused();
      await dialog.getByRole('searchbox').fill('monthly_safety');
      const radio = dialog.getByRole('radio');
      await expect(radio).toBeEnabled();
      await radio.focus();
      await page.keyboard.press('Space');
      await expect(radio).toBeChecked();
      const confirm = dialog.getByRole('button', {
        name: arabic ? 'تأكيد الربط' : 'Confirm Assignment',
        exact: true,
      });
      await expect(confirm).toBeEnabled();
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({
        path: testInfo.outputPath(`assign-create-${width}-${language}.png`),
        animations: 'disabled',
      });
      await confirm.focus();
      await page.keyboard.press('Tab');
      await expect(
        dialog.getByRole('button', { name: arabic ? 'إغلاق' : 'Close', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('button', {
          name: arabic ? 'ربط قائمة فحص' : 'Assign Checklist',
          exact: true,
        }),
      ).toBeFocused();
      await page.keyboard.press('Escape');
    }
  });
}
