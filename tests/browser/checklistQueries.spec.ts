import { expect, test } from '@playwright/test';
import type {} from './fixtures/checklistQueries';

test.beforeEach(async ({ page }) => {
  await page.route('**/src/features/auth/AuthProvider.tsx*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { useAuth } from "/tests/browser/fixtures/checklistQueries.tsx";',
    }),
  );
  await page.route('**/src/services/hse/index.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'export { hseChecklistRepository } from "/tests/browser/fixtures/checklistQueries.tsx";',
    }),
  );
  await page.goto('/tests/browser/fixtures/checklistQueries.html');
  await expect(page.getByTestId('query-harness')).toBeVisible();
});

test('generic reads wait for authorization, support Supervisor reads and expose empty data', async ({
  page,
}) => {
  expect(await page.evaluate(() => window.hseQueryTest.calls)).toEqual([]);
  for (const auth of [
    { user: { id: 'user' }, hseRole: 'hse_engineer' as const, loading: true },
    { user: { id: 'user' }, hseRole: null, loading: false },
    { user: null, hseRole: 'hse_supervisor' as const, loading: false },
  ]) {
    await page.evaluate((auth) => window.hseQueryTest.configure({ auth }), auth);
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.values(window.hseQueryTest.current.queries).every((q) => !q.isEnabled),
        ),
      )
      .toBe(true);
    expect(await page.evaluate(() => window.hseQueryTest.calls)).toEqual([]);
  }
  await page.evaluate(() =>
    window.hseQueryTest.configure({
      auth: { user: { id: 'user' }, hseRole: 'hse_supervisor', loading: false },
    }),
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.values(window.hseQueryTest.current.queries).every((q) => q.isSuccess),
      ),
    )
    .toBe(true);
  const calls = await page.evaluate(() => window.hseQueryTest.calls);
  expect(calls.map((c) => c.method).sort()).toEqual(
    [
      'listChecklistTemplates',
      'getChecklistTemplate',
      'listChecklistVersions',
      'getChecklistVersionDetails',
      'listEquipmentTypes',
      'getEquipmentType',
      'listChecklistAssignments',
      'getEligibleChecklists',
    ].sort(),
  );
  const ids = await page.evaluate(() => window.hseQueryTest.ids);
  expect(calls.find((c) => c.method === 'getChecklistVersionDetails')?.args).toEqual([ids.version]);
  expect(calls.find((c) => c.method === 'listChecklistVersions')?.args).toEqual([ids.template]);
  expect(calls.find((c) => c.method === 'listChecklistAssignments')?.args).toEqual([
    { equipment_type_id: ids.type },
  ]);
  expect(
    await page.evaluate(() => ({
      library: window.hseQueryTest.current.queries.templates.data,
      template: window.hseQueryTest.current.queries.template.data,
      types: window.hseQueryTest.current.queries.types.data,
    })),
  ).toEqual({ library: [], template: null, types: [] });
});

test('generic detail queries reject missing and malformed UUIDs without repository calls', async ({
  page,
}) => {
  await page.evaluate(() =>
    window.hseQueryTest.configure({
      auth: { user: { id: 'user' }, hseRole: 'hse_engineer', loading: false },
      templateId: null,
      versionId: '2',
      typeId: 'invalid',
    }),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.hseQueryTest.current.queries.templates.isSuccess &&
          window.hseQueryTest.current.queries.types.isSuccess,
      ),
    )
    .toBe(true);
  expect(
    (await page.evaluate(() => window.hseQueryTest.calls)).map((c) => c.method).sort(),
  ).toEqual(['listChecklistTemplates', 'listEquipmentTypes']);
  expect(
    await page.evaluate(() =>
      Object.entries(window.hseQueryTest.current.queries)
        .filter(([, q]) => q.isEnabled)
        .map(([name]) => name)
        .sort(),
    ),
  ).toEqual(['templates', 'types']);
});

test('generic page/version switching isolates cache data and reuses fresh results', async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.configure({ auth: { user: { id: 'user' }, hseRole: 'hse_engineer', loading: false } });
  });
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.queries.version.data?.version_id))
    .toBe(await page.evaluate(() => window.hseQueryTest.ids.version));
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.hold('getChecklistVersionDetails');
    f.hold('listChecklistTemplates');
    f.configure({
      versionId: f.ids.otherVersion,
      filter: { search: 'sling', active: false, limit: 10, offset: 10 },
    });
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.hseQueryTest.current.queries.version.isPending &&
          window.hseQueryTest.current.queries.templates.isPending,
      ),
    )
    .toBe(true);
  expect(
    await page.evaluate(() => window.hseQueryTest.current.queries.version.data),
  ).toBeUndefined();
  expect(
    await page.evaluate(
      () =>
        window.hseQueryTest.calls.filter((c) => c.method === 'listChecklistTemplates').at(-1)?.args,
    ),
  ).toEqual([{ search: 'sling', active: false, limit: 10, offset: 10 }]);
  await page.evaluate(() => {
    window.hseQueryTest.release('getChecklistVersionDetails');
    window.hseQueryTest.release('listChecklistTemplates');
  });
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.queries.version.data?.version_id))
    .toBe(await page.evaluate(() => window.hseQueryTest.ids.otherVersion));
  await page.evaluate(() =>
    window.hseQueryTest.configure({ versionId: window.hseQueryTest.ids.version, filter: {} }),
  );
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.queries.version.data?.version_id))
    .toBe(await page.evaluate(() => window.hseQueryTest.ids.version));
  expect(
    await page.evaluate(
      () =>
        window.hseQueryTest.calls.filter((c) => c.method === 'getChecklistVersionDetails').length,
    ),
  ).toBe(2);
  expect(
    await page.evaluate(
      () => window.hseQueryTest.calls.filter((c) => c.method === 'listChecklistTemplates').length,
    ),
  ).toBe(2);
});

test('generic query failures preserve HSEError and support ordinary refetch', async ({ page }) => {
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.fail('getChecklistVersionDetails', 'NETWORK_ERROR');
    f.configure({ auth: { user: { id: 'user' }, hseRole: 'hse_engineer', loading: false } });
  });
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.queries.version.isError))
    .toBe(true);
  expect(
    await page.evaluate(
      () =>
        window.hseQueryTest.current.queries.version.error ===
        window.hseQueryTest.failures.get('getChecklistVersionDetails'),
    ),
  ).toBe(true);
  await page.evaluate(async () => {
    window.hseQueryTest.failures.clear();
    await window.hseQueryTest.current.queries.version.refetch();
  });
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.queries.version.isSuccess))
    .toBe(true);
});

type IDs = typeof window.hseQueryTest.ids;
const library = ['library', 'filteredLibrary'];
const types = ['types', 'activeTypes', 'inactiveTypes'];
const assignments = ['assignments', 'otherAssignments'];
const eligible = ['eligible', 'otherEligible'];
interface MutationCase {
  name: string;
  method: string;
  run: () => Promise<unknown>;
  args: (ids: IDs) => unknown[];
  invalidated: string[];
}
const mutations: MutationCase[] = [
  {
    name: 'create template',
    method: 'createChecklist',
    run: () =>
      window.hseQueryTest.current.templates.create.mutateAsync(window.hseQueryTest.createInput),
    args: () => [{ code: 'checklist', name_en: 'Checklist', name_ar: 'فحص' }],
    invalidated: library,
  },
  {
    name: 'retire template',
    method: 'updateChecklistTemplate',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.templates.update.mutateAsync({
        id: f.ids.template,
        input: { is_active: false },
      });
    },
    args: (ids) => [ids.template, { is_active: false }],
    invalidated: [
      ...library,
      'template',
      'version',
      'oldVersion',
      ...types,
      ...assignments,
      ...eligible,
    ],
  },
  {
    name: 'publish version',
    method: 'publishChecklistVersion',
    run: () =>
      window.hseQueryTest.current.versions.publish.mutateAsync(window.hseQueryTest.ids.version),
    args: (ids) => [ids.version],
    invalidated: [...library, 'versions', 'version', 'oldVersion', ...types, ...eligible],
  },
  {
    name: 'clone version',
    method: 'createChecklistVersion',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.versions.create.mutateAsync({
        template_id: f.ids.template,
        source_version_id: f.ids.oldVersion,
      });
    },
    args: (ids) => [{ template_id: ids.template, source_version_id: ids.oldVersion }],
    invalidated: [...library, 'versions'],
  },
  {
    name: 'duplicate checklist',
    method: 'duplicateChecklist',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.versions.duplicate.mutateAsync({
        source_version_id: f.ids.oldVersion,
        new_code: 'copy',
        new_name_en: 'Copy',
        new_name_ar: 'نسخة',
      });
    },
    args: (ids) => [
      {
        source_version_id: ids.oldVersion,
        new_code: 'copy',
        new_name_en: 'Copy',
        new_name_ar: 'نسخة',
      },
    ],
    invalidated: library,
  },
  {
    name: 'create section',
    method: 'createChecklistSection',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.sections.create.mutateAsync({
        version_id: f.ids.version,
        section_key: 'new',
        name_en: 'New',
        name_ar: 'جديد',
        sort_order: 2,
      });
    },
    args: (ids) => [
      {
        version_id: ids.version,
        section_key: 'new',
        name_en: 'New',
        name_ar: 'جديد',
        sort_order: 2,
      },
    ],
    invalidated: [...library, 'version'],
  },
  {
    name: 'update section',
    method: 'updateChecklistSection',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.sections.update.mutateAsync({
        id: f.ids.section,
        input: { name_en: 'Updated' },
      });
    },
    args: (ids) => [ids.section, { name_en: 'Updated' }],
    invalidated: [...library, 'version'],
  },
  {
    name: 'delete section',
    method: 'deleteChecklistSection',
    run: () =>
      window.hseQueryTest.current.sections.delete.mutateAsync(window.hseQueryTest.ids.section),
    args: (ids) => [ids.section],
    invalidated: [...library, 'version'],
  },
  {
    name: 'reorder sections',
    method: 'reorderChecklistSections',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.sections.reorder.mutateAsync({
        version_id: f.ids.version,
        ordered_section_ids: [f.ids.section],
      });
    },
    args: (ids) => [{ version_id: ids.version, ordered_section_ids: [ids.section] }],
    invalidated: ['version'],
  },
  {
    name: 'create checkpoint',
    method: 'createChecklistItem',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.items.create.mutateAsync({
        version_id: f.ids.version,
        section_id: f.ids.section,
        check_text_en: 'New',
        sort_order: 2,
      });
    },
    args: (ids) => [
      { version_id: ids.version, section_id: ids.section, check_text_en: 'New', sort_order: 2 },
    ],
    invalidated: [...library, 'version'],
  },
  {
    name: 'update checkpoint',
    method: 'updateChecklistItem',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.items.update.mutateAsync({ id: f.ids.item, input: { check_text_ar: null } });
    },
    args: (ids) => [ids.item, { check_text_ar: null }],
    invalidated: [...library, 'version'],
  },
  {
    name: 'delete checkpoint',
    method: 'deleteChecklistItem',
    run: () => window.hseQueryTest.current.items.delete.mutateAsync(window.hseQueryTest.ids.item),
    args: (ids) => [ids.item],
    invalidated: [...library, 'version'],
  },
  {
    name: 'reorder checkpoints',
    method: 'reorderChecklistItems',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.items.reorder.mutateAsync({
        section_id: f.ids.section,
        ordered_item_ids: [f.ids.item],
      });
    },
    args: (ids) => [{ section_id: ids.section, ordered_item_ids: [ids.item] }],
    invalidated: ['version'],
  },
  {
    name: 'create equipment type',
    method: 'createEquipmentType',
    run: () =>
      window.hseQueryTest.current.types.create.mutateAsync(window.hseQueryTest.createInput),
    args: () => [{ code: 'checklist', name_en: 'Checklist', name_ar: 'فحص' }],
    invalidated: [...types, 'type', 'eligible'],
  },
  {
    name: 'retire equipment type',
    method: 'updateEquipmentType',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.types.update.mutateAsync({ id: f.ids.type, input: { is_active: false } });
    },
    args: (ids) => [ids.type, { is_active: false }],
    invalidated: [...types, 'type', 'eligible', ...assignments],
  },
  {
    name: 'assign checklist',
    method: 'assignChecklistToEquipmentType',
    run: () => {
      const f = window.hseQueryTest;
      return f.current.assignments.assign.mutateAsync({
        equipment_type_id: f.ids.type,
        checklist_template_id: f.ids.template,
        set_default: true,
      });
    },
    args: (ids) => [
      { equipment_type_id: ids.type, checklist_template_id: ids.template, set_default: true },
    ],
    invalidated: [...types, ...assignments, 'eligible'],
  },
  {
    name: 'set default assignment',
    method: 'setDefaultChecklistAssignment',
    run: () =>
      window.hseQueryTest.current.assignments.setDefault.mutateAsync({
        assignment_id: window.hseQueryTest.ids.assignment,
      }),
    args: (ids) => [{ assignment_id: ids.assignment }],
    invalidated: [...types, ...assignments, ...eligible],
  },
  {
    name: 'deactivate assignment',
    method: 'deactivateChecklistAssignment',
    run: () =>
      window.hseQueryTest.current.assignments.deactivate.mutateAsync({
        assignment_id: window.hseQueryTest.ids.assignment,
      }),
    args: (ids) => [{ assignment_id: ids.assignment }],
    invalidated: [...types, ...assignments, ...eligible],
  },
];

for (const operation of mutations) {
  test(`generic ${operation.name} forwards input and invalidates only related caches`, async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.hseQueryTest.configure({ enabled: false });
      window.hseQueryTest.seedCache();
    });
    await page.evaluate(operation.run);
    await expect
      .poll(() => page.evaluate(() => window.hseQueryTest.invalidated()))
      .toEqual([...operation.invalidated].sort());
    const ids = await page.evaluate(() => window.hseQueryTest.ids);
    expect(await page.evaluate(() => window.hseQueryTest.calls)).toEqual([
      { method: operation.method, args: operation.args(ids) },
    ]);
  });
}

test('generic failed mutations preserve HSEError and never invalidate success caches', async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.configure({ enabled: false });
    f.seedCache();
  });
  for (const operation of mutations) {
    await page.evaluate((method) => window.hseQueryTest.fail(method), operation.method);
    await expect(page.evaluate(operation.run)).rejects.toThrow();
    expect(await page.evaluate(() => window.hseQueryTest.invalidated())).toEqual([]);
  }
  expect(
    await page.evaluate(
      () =>
        window.hseQueryTest.current.assignments.deactivate.error ===
        window.hseQueryTest.failures.get('deactivateChecklistAssignment'),
    ),
  ).toBe(true);
});

test('generic mutation state remains pending until success and exposes standard reset', async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.configure({ enabled: false });
    f.seedCache();
    f.hold('createChecklist');
  });
  const creation = page.evaluate(() =>
    window.hseQueryTest.current.templates.create.mutateAsync(window.hseQueryTest.createInput),
  );
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.templates.create.isPending))
    .toBe(true);
  expect(await page.evaluate(() => window.hseQueryTest.invalidated())).toEqual([]);
  await page.evaluate(() => window.hseQueryTest.release('createChecklist'));
  await creation;
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.templates.create.isSuccess))
    .toBe(true);
  await page.evaluate(() => window.hseQueryTest.current.templates.create.reset());
  await expect
    .poll(() => page.evaluate(() => window.hseQueryTest.current.templates.create.isIdle))
    .toBe(true);
});

test('generic deletes and checkpoint reorder safely refresh generic details without a cached parent', async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.configure({ enabled: false });
    f.seedCache();
    f.client.setQueryData(f.keys.genericChecklistVersion(f.ids.version), (value: unknown) =>
      typeof value === 'object' && value && 'sections' in value
        ? { ...value, sections: [] }
        : value,
    );
  });
  await page.evaluate(() =>
    window.hseQueryTest.current.items.delete.mutateAsync(window.hseQueryTest.ids.item),
  );
  expect(await page.evaluate(() => window.hseQueryTest.invalidated())).toEqual(
    [...library, 'version', 'oldVersion', 'otherVersion'].sort(),
  );
  await page.evaluate(() => window.hseQueryTest.seedCache());
  await page.evaluate(() =>
    window.hseQueryTest.current.items.reorder.mutateAsync({
      section_id: window.hseQueryTest.ids.otherTemplate,
      ordered_item_ids: [],
    }),
  );
  expect(await page.evaluate(() => window.hseQueryTest.invalidated())).toEqual(
    ['version', 'oldVersion', 'otherVersion'].sort(),
  );
});

test('generic template name changes refresh projected names without retiring assignments', async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = window.hseQueryTest;
    f.configure({ enabled: false });
    f.seedCache();
  });
  await page.evaluate(() =>
    window.hseQueryTest.current.templates.update.mutateAsync({
      id: window.hseQueryTest.ids.template,
      input: { name_en: 'Renamed' },
    }),
  );
  expect(await page.evaluate(() => window.hseQueryTest.invalidated())).toEqual(
    [...library, 'template', 'version', 'oldVersion', ...eligible].sort(),
  );
});

test('generic selection validation is explicit, preserves Boolean false and changes no query cache', async ({
  page,
}) => {
  await page.evaluate(() => {
    window.hseQueryTest.configure({ enabled: false });
    window.hseQueryTest.seedCache();
  });
  expect(await page.evaluate(() => window.hseQueryTest.current.validation.isIdle)).toBe(true);
  expect(await page.evaluate(() => window.hseQueryTest.calls)).toEqual([]);
  expect(
    await page.evaluate(() => {
      const f = window.hseQueryTest;
      return f.current.validation.mutateAsync({
        equipment_type_id: f.ids.type,
        checklist_template_id: f.ids.template,
        version_id: f.ids.version,
      });
    }),
  ).toBe(false);
  expect(await page.evaluate(() => window.hseQueryTest.invalidated())).toEqual([]);
  const ids = await page.evaluate(() => window.hseQueryTest.ids);
  expect(await page.evaluate(() => window.hseQueryTest.calls)).toEqual([
    {
      method: 'validateChecklistSelection',
      args: [
        {
          equipment_type_id: ids.type,
          checklist_template_id: ids.template,
          version_id: ids.version,
        },
      ],
    },
  ]);
});
