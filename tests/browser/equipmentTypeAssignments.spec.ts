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
  await expect(panel(page)).toContainText('Assigning new checklists is currently unavailable');
  await expect(
    panel(page).getByRole('button', { name: 'Assign Checklist', exact: true }),
  ).toHaveCount(0);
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
