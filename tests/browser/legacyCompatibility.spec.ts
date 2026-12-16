import { expect, test, type Page } from '@playwright/test';
import {
  api,
  inspector,
  engineer,
  inspectionId,
  chainId,
  sectionId,
  itemId,
  templateId,
  versionId,
  chainFixture,
} from './fixtures/legacyChain';

// Keep the real router, AuthProvider, query hooks and repositories. Only the
// browser's Supabase endpoint and session are fixtures.
async function mockSession(page: Page, userId: string) {
  await page.route('https://**/*', (route) => route.abort());
  await page.route('**/src/config/env.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `export const env = { isDemo: false, supabaseUrl: '${api}', supabasePublishableKey: 'test-only' };`,
    }),
  );
  const user = { id: userId, email: `${userId}@example.test` };
  await page.addInitScript((user) => {
    localStorage.setItem('maintenance-portal-language', 'en');
    localStorage.setItem(
      'sb-fe13-auth-token',
      JSON.stringify({
        user,
        access_token: 'test-only',
        refresh_token: 'test-only',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }),
    );
  }, user);
  await page.route(`${api}/auth/v1/user`, (route) => route.fulfill({ json: user }));
  await page.route(`${api}/rest/v1/maintenance_admins?*`, (route) => route.fulfill({ json: [] }));
  await page.route(`${api}/rest/v1/hse_members?*`, (route) =>
    route.fulfill({
      json: [
        {
          user_id: userId,
          role: userId === engineer ? 'hse_engineer' : 'hse_supervisor',
          is_active: true,
        },
      ],
    }),
  );
}

for (const user of [inspector, engineer]) {
  test(`HSE sidebar follows each permitted route for ${user === engineer ? 'Engineer' : 'Supervisor'}`, async ({
    page,
  }) => {
    await mockSession(page, user);
    await page.route(`${api}/rest/v1/**`, (route) => {
      const request = route.request();
      const endpoint = new URL(request.url()).pathname.split('/').pop();
      if (endpoint === 'hse_members' || endpoint === 'maintenance_admins') return route.fallback();
      if (request.method() === 'HEAD')
        return route.fulfill({
          headers: { 'content-range': '*/0', 'access-control-expose-headers': 'content-range' },
        });
      if (request.method() === 'GET' || endpoint?.startsWith('hse_list_'))
        return route.fulfill({ json: [] });
      return route.abort();
    });
    await page.goto('/#/hse/');
    const nav = page.locator('.hse-nav');
    const active = nav.locator('[aria-current="page"]');
    const paths = [
      '',
      '/reports',
      '/chains',
      '/scrapped',
      '/inspections',
      ...(user === engineer ? ['/approvals'] : []),
      '/checklist',
      '/equipment-types',
    ];
    await expect(nav.getByRole('link')).toHaveCount(paths.length);
    await expect(active).toHaveText('Dashboard');
    for (const path of paths) {
      const href = `#/hse${path}`;
      await nav.locator(`a[href="${href}"]`).click();
      await expect(page).toHaveURL('/' + href);
      await expect(active).toHaveAttribute('href', href);
      await expect(nav.locator('.active')).toHaveCount(1);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('.hse-breadcrumb [aria-current]')).toHaveText(
        await active.innerText(),
      );
    }
    await page.goto('/#/hse/checklist/not/a/route');
    await expect(active).toHaveCount(0);
    await page.locator('.hse-breadcrumb').getByRole('link', { name: 'HSE' }).click();
    await expect(active).toHaveText('Dashboard');
    if (user === inspector) {
      await page.goto('/#/hse/approvals');
      await expect(page).toHaveURL(/#\/access-denied$/);
    }
  });
}

test('navigation waits for authorization before showing management links', async ({ page }) => {
  await mockSession(page, engineer);
  let resume!: () => void;
  const held = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(`${api}/rest/v1/hse_members?*`, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/#/hse/chains/new');
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.locator('.hse-nav, .chain-create-page')).toHaveCount(0);
  resume();
  await expect(page.locator('.hse-breadcrumb [aria-current]')).toHaveText('Add chain');
  await expect(page.locator('.hse-nav [aria-current]')).toHaveText('Chain Inventory');
});

for (const [path, endpoint, code] of [
  ['checklist', 'rpc/hse_list_checklist_templates', 'PGRST303'],
  ['chains', 'hse_chains', 'PGRST301'],
  [`inspections/${inspectionId}`, 'hse_chain_inspections', 'PGRST303'],
]) {
  test(`expired session on ${endpoint} prompts sign-in`, async ({ page }) => {
    await mockSession(page, engineer);
    await page.route(`${api}/rest/v1/${endpoint}*`, (route) =>
      route.fulfill({ status: 401, json: { code, message: 'JWT expired' } }),
    );
    await page.goto(`/#/hse/${path}`);
    await expect(page.getByText(/Your session has expired\. Sign in again/).first()).toBeVisible();
    await expect(page.getByText(/Incorrect email or password|JWT expired/)).toHaveCount(0);
    if (path === 'checklist')
      await expect(page.getByRole('button', { name: 'Create Checklist' })).toHaveCount(0);
    if (path === 'chains')
      await expect(page.getByRole('link', { name: 'Add chain' })).toHaveCount(0);
    await page.getByRole('button', { name: 'AR', exact: true }).click();
    await expect(page.getByText(/انتهت صلاحية الجلسة/).first()).toBeVisible();
  });
}

test('Library hides creation on permission denial and restores it after a successful retry', async ({
  page,
}) => {
  await mockSession(page, engineer);
  const list = `${api}/rest/v1/rpc/hse_list_checklist_templates`;
  await page.route(list, (route) =>
    route.fulfill({
      status: 403,
      json: { code: '42501', message: 'Permission denied' },
    }),
  );
  await page.goto('/#/hse/checklist');
  await expect(page.getByRole('alert')).toContainText('You do not have permission');
  const create = page.getByRole('button', { name: 'Create Checklist' });
  await expect(create).toHaveCount(0);
  await page.route(list, (route) => route.fulfill({ json: [] }));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(create).toBeVisible();
});

async function confirmAction(page: Page, name: string, trigger = name) {
  await page.getByRole('button', { name: trigger, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name, exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
}

for (const width of [375, 768, 1366]) {
  test(`inspection guidance, focus and saved results at ${width}px`, async ({ page }, testInfo) => {
    const { attach, writes } = chainFixture();
    await mockSession(page, inspector);
    await attach(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/hse/inspections/new?chainId=' + chainId);
    await page.getByRole('button', { name: 'Create Draft' }).click();
    const sign = page.getByRole('button', { name: 'Sign as inspector', exact: true });
    await expect(sign).toBeDisabled();
    await expect(page.getByLabel('Inspection date')).toBeVisible();
    for (const locale of ['EN', 'AR']) {
      const ar = locale === 'AR';
      await page.getByRole('button', { name: locale, exact: true }).click();
      await expect(
        page.getByRole('progressbar', { name: ar ? /الفحص/ : /Inspection progress/ }),
      ).toHaveAttribute('value', '0');
      const jump = page.getByRole('button', {
        name: ar ? 'انتقل إلى أول نقطة بلا نتيجة' : 'Go to first unanswered point',
      });
      if (width < 900) await expect(page.locator('.hse-sidebar')).toBeHidden();
      await jump.press('Enter');
      const ok = page.getByRole('radio', { name: ar ? 'سليم' : 'OK' });
      await expect(ok).toBeFocused();
      await expect(ok).not.toBeChecked();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({
        animations: 'disabled',
        style: '.toast {visibility:hidden}',
        path: testInfo.outputPath(`inspection-${locale}-${width}.png`),
      });
    }
    await page.getByRole('radio', { name: 'معيب' }).check();
    await expect(page.locator('.inspection-next')).toContainText('احفظ التغييرات');
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(sign).toBeDisabled();
    await expect(page.getByRole('radio', { name: 'Faulty' })).toBeChecked();
    await page.getByRole('button', { name: 'Save Draft' }).click();
    await expect(sign).toBeEnabled();
    await expect(page.locator('.inspection-next')).toContainText('All results saved');
    expect(
      writes.filter(
        ([, body]) =>
          typeof body === 'object' && body && 'result' in body && body.result === 'Faulty',
      ),
    ).toHaveLength(1);
    await page.route(`${api}/rest/v1/hse_inspection_signatures*`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 403, json: { code: '42501', message: 'permission denied' } })
        : route.fallback(),
    );
    await sign.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox').check();
    await dialog.getByRole('button', { name: 'Sign as inspector' }).click();
    await expect(dialog.getByRole('alert')).toContainText('permission');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(sign).toBeFocused();
  });
}

test('Chain inspection and approval survive independent generic V1 publication', async ({
  page,
  context,
}) => {
  const { attach, writes, reads, unexpected, legacyVersion } = chainFixture();
  await mockSession(page, inspector);
  await attach(page);
  await page.goto('/#/hse/chains');
  await page.getByRole('link', { name: 'View details' }).click();
  await expect(page).toHaveURL(`/#/hse/chains/${chainId}`);
  await expect(page.locator('.hse-breadcrumb [aria-current]')).toHaveText('CHAIN-007');
  await expect(page.locator('.hse-nav [aria-current]')).toHaveText('Chain Inventory');
  await page.getByRole('link', { name: 'New inspection' }).click();
  await expect(page.locator('.inspection-checklist-version strong')).toHaveText('Version 1');
  const date = await page.locator('input[type=date]').inputValue();
  await page.getByRole('button', { name: 'Create Draft' }).click();
  await expect(page).toHaveURL(`/#/hse/inspections/${inspectionId}/edit`);
  await expect(page.locator('.hse-nav [aria-current]')).toHaveText('Inspections');
  await expect(page.locator('.hse-breadcrumb')).toContainText('Edit Draft · CHAIN-007');
  await page.getByRole('radio', { name: 'Faulty' }).check();
  await page
    .getByRole('textbox', { name: 'Comments & Corrective Actions' })
    .fill('Original comment');
  await page.getByRole('button', { name: 'Save Draft' }).click();
  await confirmAction(page, 'Sign as inspector');
  await confirmAction(page, 'Submit for approval');
  await expect(
    page.getByText('Submitted for engineer approval. Inspection results are read-only.'),
  ).toBeVisible();
  await expect(page.locator('.inspection-record-heading .inspection-badge')).toHaveText(
    'Pending approval',
  );
  await expect(page.getByRole('link', { name: 'Review' })).toHaveCount(0);
  expect(writes).toEqual([
    ['hse_chain_inspections', { chain_id: chainId, template_version: 1, inspection_date: date }],
    [
      'hse_chain_inspection_results',
      { inspection_id: inspectionId, item_id: itemId, result: 'Faulty' },
    ],
    [
      'hse_chain_inspection_comments',
      {
        inspection_id: inspectionId,
        section_id: sectionId,
        comments_corrective_actions: 'Original comment',
      },
    ],
    [
      'hse_inspection_signatures',
      { inspection_id: inspectionId, signer_role: 'inspector', signed_by: inspector },
    ],
    ['rpc/hse_submit_chain_inspection', { p_inspection_id: inspectionId }],
  ]);
  await page.goto(`/#/hse/approvals/${inspectionId}`);
  await expect(page).toHaveURL(/#\/access-denied$/);
  await page.close();

  const review = await context.newPage();
  await mockSession(review, engineer);
  await attach(review);
  const historyPath = `/#/hse/inspections/${inspectionId}`;
  await review.goto(historyPath);
  await expect(review.locator('.hse-breadcrumb')).toContainText('CHAIN-007');
  await expect(review.locator('.hse-breadcrumb')).not.toContainText(inspectionId);
  await review.getByRole('link', { name: 'Review' }).click();
  await expect(review.locator('.hse-nav [aria-current]')).toHaveText('Pending Approvals');
  await expect(review.locator('.hse-breadcrumb')).toContainText('Review · CHAIN-007');
  await confirmAction(review, 'Sign as HSE Engineer');
  await confirmAction(review, 'Approve inspection');
  await expect(review).toHaveURL(historyPath);
  await expect(review.locator('.inspection-record-heading .inspection-badge')).toHaveText(
    'Approved',
  );
  expect(writes.slice(5)).toEqual([
    [
      'hse_inspection_signatures',
      { inspection_id: inspectionId, signer_role: 'hse_engineer', signed_by: engineer },
    ],
    ['rpc/hse_approve_chain_inspection', { p_inspection_id: inspectionId }],
  ]);
  expect(reads).not.toContain('rpc/hse_get_checklist_version_details');
  expect(reads.some((name) => name.startsWith('hse_checklist_'))).toBe(false);

  const before = reads.length;
  await review.goto(`/#/hse/checklist/${templateId}?versionId=${versionId}`);
  await expect(review.getByText('Generic checkpoint')).toBeVisible();
  await review.getByRole('button', { name: 'Publish Version', exact: true }).click();
  await review.getByRole('button', { name: 'Confirm Publish' }).click();
  await expect(review.locator('.checklist-details-summary .checklist-badge')).toHaveText(
    'Published',
  );
  expect(writes.slice(7)).toEqual([
    ['rpc/hse_publish_checklist_version', { p_version_id: versionId }],
  ]);
  expect(new Set(reads.slice(before))).toEqual(
    new Set([
      'hse_checklist_templates',
      'hse_checklist_template_versions',
      'rpc/hse_get_checklist_version_details',
    ]),
  );

  await review.getByRole('link', { name: 'Chain Inventory' }).click();
  await review.getByRole('link', { name: 'View details' }).click();
  await review.getByRole('link', { name: inspectionId }).click();
  await expect(review).toHaveURL(historyPath);
  await expect(review.locator('.inspection-result')).toHaveText('Faulty');
  // Historical reads must use the stored version even once it is no longer current.
  legacyVersion.state = 'archived';
  await review.reload();
  await expect(review.getByRole('heading', { name: 'CHAIN-007' })).toBeVisible();
  await expect(review.locator(`#inspection-item-${itemId}`)).toContainText('Legacy link condition');
  await expect(review.locator('.inspection-result')).toHaveText('Faulty');
  await expect(review.locator(`#comment-${sectionId}`)).toHaveText('Original comment');
  await expect(review.getByText('Stored inspector attestation')).toBeVisible();
  await expect(review.getByText('Stored hse_engineer attestation')).toBeVisible();
  await expect(review.locator('.inspection-approval-panel')).toContainText(
    `${engineer}@example.test`,
  );
  expect(unexpected).toEqual([]);
  expect(writes).toHaveLength(8);
});

test('HSE access grants no Maintenance admin rights and preserves the public QR lookup', async ({
  page,
}) => {
  await mockSession(page, engineer);
  await page.goto('/#/dashboard');
  await expect(page).toHaveURL(/#\/access-denied$/);
  const token = 'a'.repeat(64);
  const requests: unknown[] = [];
  await page.route(`${api}/rest/v1/rpc/get_equipment_by_qr`, (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        equipment: {
          id: 'machine-1',
          name: 'Maintenance press',
          type: 'machine',
          status: 'operational',
        },
        maintenance_records: [
          {
            id: 'record-1',
            performed_on: '2026-11-01',
            notes: 'Original service history',
            kind: 'periodic',
          },
        ],
      },
    });
  });
  await page.goto(`/#/qr/${token}`);
  await expect(page.getByRole('heading', { name: 'Maintenance press' })).toBeVisible();
  await expect(page.getByText('Original service history')).toBeVisible();
  expect(requests).toEqual([{ p_token: token }]);
});

test('HSE account checks never render backend diagnostic text', async ({ page }) => {
  await mockSession(page, inspector);
  await chainFixture().attach(page);
  await page.route(`${api}/rest/v1/maintenance_admins?*`, (route) =>
    route.fulfill({ status: 403, json: { code: '42501', message: 'internal-admin-diagnostic' } }),
  );
  await page.goto('/#/hse/chains');
  await expect(page.getByRole('link', { name: 'View details' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Could not verify account access', {
    timeout: 3000,
  });
  await expect(page.getByRole('link', { name: 'Add chain' })).toHaveCount(0);
  await page.getByRole('button', { name: 'AR', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(/[\u0600-\u06ff]/);
  await expect(page.getByRole('alert')).not.toContainText('internal-admin-diagnostic');
});

test('failed submission and approval require fresh confirmation and preserve signatures', async ({
  page,
  context,
}) => {
  const { attach, writes, unexpected } = chainFixture();
  await mockSession(page, inspector);
  await attach(page);
  await page.goto('/#/hse/inspections/new?chainId=' + chainId);
  await page.getByRole('button', { name: 'Create Draft' }).click();
  await page.getByRole('radio', { name: 'OK', exact: true }).check();
  await page.getByRole('button', { name: 'Save Draft' }).click();
  await confirmAction(page, 'Sign as inspector');

  let submits = 0;
  await page.route(`${api}/rest/v1/rpc/hse_submit_chain_inspection*`, (route) => {
    if (++submits === 1)
      return route.fulfill({
        status: 400,
        json: { code: 'P0001', message: 'internal-submit-diagnostic' },
      });
    return route.fallback();
  });
  await confirmAction(page, 'Submit for approval');
  await expect(page.getByRole('alert')).toContainText('Retry submission without signing again');
  await expect(page.locator('body')).not.toContainText('internal-submit-diagnostic');
  await expect(page.getByRole('button', { name: 'Sign as inspector' })).toHaveCount(0);
  await expect(page.locator('.inspection-badge')).toHaveText('Draft');
  expect(submits).toBe(1);
  await confirmAction(page, 'Submit for approval', 'Retry submission');
  await expect(page.locator('.inspection-badge')).toHaveText('Pending approval');
  expect(submits).toBe(2);
  await page.close();

  const review = await context.newPage();
  await mockSession(review, engineer);
  await attach(review);
  await review.goto(`/#/hse/approvals/${inspectionId}`);
  await confirmAction(review, 'Sign as HSE Engineer');
  let approvals = 0;
  await review.route(`${api}/rest/v1/rpc/hse_approve_chain_inspection*`, (route) => {
    if (++approvals === 1)
      return route.fulfill({
        status: 400,
        json: { code: 'P0001', message: 'internal-approval-diagnostic' },
      });
    return route.fallback();
  });
  await confirmAction(review, 'Approve inspection');
  await expect(review.getByRole('alert')).toContainText('Approval did not complete');
  await expect(review.locator('body')).not.toContainText('internal-approval-diagnostic');
  await expect(review.locator('.inspection-badge')).toHaveText('Pending approval');
  expect(approvals).toBe(1);

  // A failed read before retry must invalidate the current confirmation.
  const read = `${api}/rest/v1/hse_chain_inspections?*`;
  await review.route(read, (route) =>
    route.fulfill({ status: 400, json: { code: 'P0001', message: 'internal-refresh-diagnostic' } }),
  );
  await confirmAction(review, 'Approve inspection', 'Retry approval');
  await expect(review.getByText(/The outcome could not be confirmed/)).toBeVisible();
  await expect(review.locator('body')).not.toContainText('internal-refresh-diagnostic');
  await expect(review.getByRole('button', { name: 'Retry approval', exact: true })).toBeDisabled();
  expect(approvals).toBe(1);
  await review.unroute(read);
  await review.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(review.getByText(/The outcome could not be confirmed/)).toHaveCount(0);
  await confirmAction(review, 'Approve inspection');
  await expect(review).toHaveURL(`/#/hse/inspections/${inspectionId}`);
  await expect(review.locator('.inspection-badge')).toHaveText('Approved');
  expect(approvals).toBe(2);
  expect(writes.filter(([name]) => name === 'hse_inspection_signatures')).toHaveLength(2);
  expect(unexpected).toEqual([]);
});
