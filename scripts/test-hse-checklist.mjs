import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { rolldown } from 'rolldown';

const require = createRequire(import.meta.url);
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'hse-checklist-tests-'));
let createRepository;

before(async () => {
  const bundle = await rolldown({ input: 'src/services/hse/checklistRepository.ts' });
  await bundle.write({ dir: output, format: 'cjs' });
  await bundle.close();
  createRepository = require(
    path.join(output, 'checklistRepository.js'),
  ).createHSEChecklistRepository;
});

after(() => {
  assert.equal(path.dirname(path.resolve(output)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(output).startsWith('hse-checklist-tests-'));
  fs.rmSync(output, { recursive: true, force: true });
});

const templateId = '11111111-1111-4111-8111-111111111111';
const versionId = '22222222-2222-4222-8222-222222222222';
const sectionId = '33333333-3333-4333-8333-333333333333';
const itemId = '44444444-4444-4444-8444-444444444444';
const typeId = '55555555-5555-4555-8555-555555555555';
const assignmentId = '66666666-6666-4666-8666-666666666666';
const sourceId = '77777777-7777-4777-8777-777777777777';
const newTemplateId = '88888888-8888-4888-8888-888888888888';
const newVersionId = '99999999-9999-4999-8999-999999999999';
const createdId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const createdAt = '2026-12-02T10:00:00Z';
const metadata = {
  name_en: 'Checklist',
  name_ar: 'قائمة الفحص',
  description_en: null,
  description_ar: null,
};
const template = {
  id: templateId,
  code: 'test_checklist',
  ...metadata,
  is_active: true,
  created_by: null,
  created_at: createdAt,
  updated_at: createdAt,
};
const version = {
  id: versionId,
  template_id: templateId,
  version_number: 3,
  state: 'draft',
  created_by: null,
  created_at: createdAt,
  published_by: null,
  published_at: null,
  legacy_chain_version: null,
};
const section = {
  id: sectionId,
  version_id: versionId,
  section_key: 'condition',
  ...metadata,
  sort_order: 1,
  created_at: createdAt,
};
const item = {
  id: itemId,
  version_id: versionId,
  section_id: sectionId,
  check_text_en: 'Check condition',
  check_text_ar: null,
  description_en: null,
  description_ar: null,
  sort_order: 1,
  created_at: createdAt,
};
const equipmentType = { ...template, id: typeId, code: 'future_sling' };
const assignment = {
  id: assignmentId,
  equipment_type_id: typeId,
  checklist_template_id: templateId,
  is_active: true,
  is_default: false,
  created_by: createdId,
  created_at: createdAt,
  updated_at: createdAt,
};
const libraryItem = {
  template_id: templateId,
  code: template.code,
  ...metadata,
  is_active: true,
  latest_version: 3,
  published_version: null,
  draft_version: 3,
  section_count: 1,
  point_count: 1,
  total_count: 27,
};
const eligible = {
  equipment_type_id: typeId,
  assignment_id: assignmentId,
  checklist_template_id: templateId,
  checklist_code: template.code,
  checklist_name_en: metadata.name_en,
  checklist_name_ar: metadata.name_ar,
  checklist_version_id: sourceId,
  version_number: 2,
  is_default: true,
};
const selection = {
  equipment_type_id: typeId,
  checklist_template_id: templateId,
  version_id: sourceId,
};
const sectionInput = {
  version_id: versionId,
  section_key: 'condition',
  name_en: 'Condition',
  name_ar: 'الحالة',
  sort_order: 1,
};
const itemInput = {
  version_id: versionId,
  section_id: sectionId,
  check_text_en: 'Check',
  sort_order: 1,
};
const createInput = { code: template.code, name_en: metadata.name_en, name_ar: metadata.name_ar };
const duplicateInput = {
  source_version_id: sourceId,
  new_code: 'copied_checklist',
  new_name_en: 'Copy',
  new_name_ar: 'نسخة',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function dbError(code, message, details = 'Backend details') {
  return json({ code, message, details, hint: null }, code === '42501' ? 403 : 400);
}

/** Real Supabase request builders with an isolated in-memory HTTP transport. */
function setup({
  role = 'hse_engineer',
  active = true,
  user = true,
  authError = null,
  tables = {},
  rpc = {},
  intercept,
} = {}) {
  const state = structuredClone({
    hse_members: role === null ? [] : [{ user_id: createdId, role, is_active: active }],
    hse_checklist_templates: [template],
    hse_checklist_template_versions: [version],
    hse_checklist_sections: [section],
    hse_checklist_items: [item],
    hse_equipment_types: [equipmentType],
    hse_equipment_type_checklists: [assignment],
    ...tables,
  });
  const calls = [];
  const defaults = {
    hse_list_checklist_templates: [libraryItem],
    hse_get_checklist_version_details: {
      template_id: templateId,
      template_code: template.code,
      name_en: metadata.name_en,
      name_ar: metadata.name_ar,
      version_id: versionId,
      version_number: 3,
      state: 'draft',
      is_active: true,
      legacy_chain_version: null,
      sections: [],
    },
    hse_create_checklist_template: [{ template_id: newTemplateId, version_id: newVersionId }],
    hse_publish_checklist_version: {
      ...version,
      state: 'published',
      published_by: createdId,
      published_at: createdAt,
    },
    hse_create_checklist_version: newVersionId,
    hse_duplicate_checklist: [{ template_id: newTemplateId, version_id: newVersionId }],
    hse_reorder_checklist_sections: null,
    hse_reorder_checklist_items: null,
    hse_list_equipment_types: [
      {
        type_id: typeId,
        code: equipmentType.code,
        name_en: metadata.name_en,
        name_ar: metadata.name_ar,
        is_active: true,
        active_checklist_count: 0,
        default_checklist_template_id: null,
      },
    ],
    hse_assign_checklist_to_equipment_type: assignmentId,
    hse_set_default_checklist_assignment: () => {
      state.hse_equipment_type_checklists[0].is_default = true;
      return null;
    },
    hse_deactivate_checklist_assignment: () => {
      state.hse_equipment_type_checklists[0].is_active = false;
      state.hse_equipment_type_checklists[0].is_default = false;
      return null;
    },
    hse_get_eligible_checklists: [eligible],
    hse_validate_checklist_selection: true,
    ...rpc,
  };
  const client = createClient('https://checklist-test.example', 'test-publishable-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input);
        const parts = url.pathname.split('/');
        const name = parts.at(-1);
        const request = {
          name,
          rpc: parts.at(-2) === 'rpc',
          method: init.method,
          params: url.searchParams,
          body: init.body ? JSON.parse(init.body) : null,
          headers: new Headers(init.headers),
        };
        calls.push(request);
        const intercepted = await intercept?.(request, state);
        if (intercepted) return intercepted;
        let data;
        if (request.rpc) {
          assert.ok(Object.hasOwn(defaults, name), `Unexpected RPC: ${name}`);
          const value = defaults[name];
          data = typeof value === 'function' ? value(request.body, state) : value;
        } else {
          assert.ok(Object.hasOwn(state, name), `Unexpected table: ${name}`);
          let matching = state[name].filter((row) =>
            [...request.params].every(
              ([key, value]) =>
                !value.startsWith('eq.') ||
                String(row[key]).toLowerCase() === value.slice(3).toLowerCase(),
            ),
          );
          if (request.method === 'POST') {
            data = [{ ...state[name][0], id: createdId, ...request.body }];
            state[name].push(...data);
          } else if (request.method === 'PATCH') {
            matching.forEach((row) => Object.assign(row, request.body));
            data = matching;
          } else if (request.method === 'DELETE') {
            state[name] = state[name].filter((row) => !matching.includes(row));
            data = matching.map(({ id }) => ({ id }));
          } else {
            if (request.params.get('order') === 'version_number.desc')
              matching.sort((a, b) => b.version_number - a.version_number);
            const offset = Number(request.params.get('offset') ?? 0);
            const limit = Number(request.params.get('limit') ?? matching.length);
            data = matching.slice(offset, offset + limit);
          }
        }
        if (
          request.headers.get('accept') === 'application/vnd.pgrst.object+json' &&
          Array.isArray(data)
        ) {
          if (data.length !== 1)
            return dbError(
              'PGRST116',
              'JSON object requested, multiple (or no) rows returned',
              `The result contains ${data.length} rows`,
            );
          data = data[0];
        }
        return json(data);
      },
    },
  });
  client.auth.getUser = async () => ({
    data: { user: user ? { id: createdId } : null },
    error: authError,
  });
  return { repo: createRepository(client), calls, state };
}

function rpcCall(calls, name) {
  const matches = calls.filter((call) => call.rpc && call.name === name);
  assert.equal(matches.length, 1, `${name} must run once`);
  return matches[0];
}

function mutations(calls) {
  return calls.filter((call) => !call.rpc && ['POST', 'PATCH', 'DELETE'].includes(call.method));
}

test('generic template list maps server pagination, filters and total_count', async () => {
  const { repo, calls } = setup();
  assert.deepEqual(
    await repo.listChecklistTemplates({ search: 'sling', active: false, limit: 10, offset: 20 }),
    [libraryItem],
  );
  assert.deepEqual(rpcCall(calls, 'hse_list_checklist_templates').body, {
    p_search: 'sling',
    p_active: false,
    p_limit: 10,
    p_offset: 20,
  });
  const empty = setup({ rpc: { hse_list_checklist_templates: [] } });
  assert.deepEqual(await empty.repo.listChecklistTemplates(), []);
  assert.deepEqual(rpcCall(empty.calls, 'hse_list_checklist_templates').body, {
    p_search: null,
    p_active: null,
    p_limit: 25,
    p_offset: 0,
  });
});

test('generic reads preserve nullable metadata and scope versions to the template UUID', async () => {
  const { repo, calls } = setup({
    tables: {
      hse_checklist_template_versions: [
        version,
        { ...version, id: sourceId, version_number: 1, legacy_chain_version: 1 },
      ],
    },
  });
  assert.deepEqual(await repo.getChecklistTemplate(templateId), template);
  const versions = await repo.listChecklistVersions(templateId);
  assert.deepEqual(
    versions.map((row) => row.version_number),
    [3, 1],
  );
  assert.equal(versions[1].legacy_chain_version, 1);
  assert.equal(versions[1].created_by, null);
  const call = calls.find((c) => c.name === 'hse_checklist_template_versions');
  assert.equal(call.params.get('template_id'), `eq.${templateId}`);
  assert.equal(call.params.get('order'), 'version_number.desc');
  const empty = setup({
    tables: {
      hse_checklist_templates: [],
      hse_checklist_template_versions: [],
      hse_equipment_types: [],
    },
  });
  assert.equal(await empty.repo.getChecklistTemplate(templateId), null);
  assert.deepEqual(await empty.repo.listChecklistVersions(templateId), []);
  assert.equal(await empty.repo.getEquipmentType(typeId), null);
});

test('generic details preserve nested ordering, empty collections and legacy marker', async () => {
  const details = {
    template_id: templateId,
    template_code: template.code,
    name_en: metadata.name_en,
    name_ar: metadata.name_ar,
    version_id: versionId,
    version_number: 2,
    state: 'draft',
    is_active: true,
    legacy_chain_version: 2,
    sections: [
      {
        id: sectionId,
        section_key: 'condition',
        ...metadata,
        sort_order: 1,
        items: [
          {
            id: itemId,
            check_text_en: 'Check',
            check_text_ar: null,
            description_en: null,
            description_ar: null,
            sort_order: 1,
          },
        ],
      },
      { id: createdId, section_key: 'other', ...metadata, sort_order: 2, items: [] },
    ],
  };
  const { repo, calls } = setup({ rpc: { hse_get_checklist_version_details: details } });
  assert.deepEqual(await repo.getChecklistVersionDetails(versionId), details);
  assert.deepEqual(rpcCall(calls, 'hse_get_checklist_version_details').body, {
    p_version_id: versionId,
  });
  const missing = setup({
    intercept: (r) =>
      r.name === 'hse_get_checklist_version_details'
        ? dbError('P0002', 'Checklist version not found')
        : undefined,
  });
  assert.equal(await missing.repo.getChecklistVersionDetails(versionId), null);
  assert.deepEqual((await setup().repo.getChecklistVersionDetails(versionId)).sections, []);
});

test('generic create calls one atomic RPC and returns both created UUIDs', async () => {
  const { repo, calls } = setup();
  assert.deepEqual(await repo.createChecklist({ ...createInput, description_ar: 'وصف' }), {
    template_id: newTemplateId,
    version_id: newVersionId,
  });
  assert.deepEqual(rpcCall(calls, 'hse_create_checklist_template').body, {
    p_code: template.code,
    p_name_en: metadata.name_en,
    p_name_ar: metadata.name_ar,
    p_description_en: null,
    p_description_ar: 'وصف',
  });
  assert.deepEqual(mutations(calls), []);
});

test('generic metadata updates permit soft deactivation and reject immutable fields at runtime', async () => {
  const { repo, calls } = setup();
  const changed = await repo.updateChecklistTemplate(templateId, {
    name_ar: 'محدث',
    description_en: null,
    is_active: false,
  });
  assert.equal(changed.is_active, false);
  assert.equal(changed.code, template.code);
  assert.deepEqual(mutations(calls)[0].body, {
    name_ar: 'محدث',
    description_en: null,
    is_active: false,
  });
  for (const input of [
    { code: 'changed' },
    { created_by: createdId },
    { id: createdId },
    { state: 'published' },
    {},
    { name_en: undefined },
  ]) {
    await assert.rejects(repo.updateChecklistTemplate(templateId, input), {
      code: 'INVALID_INPUT',
    });
  }
});

test('generic publishing uses its lifecycle RPC without direct version writes', async () => {
  const { repo, calls } = setup();
  assert.equal((await repo.publishChecklistVersion(versionId)).state, 'published');
  assert.deepEqual(rpcCall(calls, 'hse_publish_checklist_version').body, {
    p_version_id: versionId,
  });
  assert.deepEqual(mutations(calls), []);
});

test('generic cloning and duplication delegate copying to exact backend RPCs', async () => {
  const { repo, calls } = setup();
  assert.equal(
    await repo.createChecklistVersion({ template_id: templateId, source_version_id: sourceId }),
    newVersionId,
  );
  assert.deepEqual(rpcCall(calls, 'hse_create_checklist_version').body, {
    p_template_id: templateId,
    p_source_version_id: sourceId,
  });
  assert.deepEqual(await repo.duplicateChecklist(duplicateInput), {
    template_id: newTemplateId,
    version_id: newVersionId,
  });
  assert.deepEqual(rpcCall(calls, 'hse_duplicate_checklist').body, {
    p_source_version_id: sourceId,
    p_new_name_en: 'Copy',
    p_new_name_ar: 'نسخة',
    p_new_code: 'copied_checklist',
  });
  assert.deepEqual(mutations(calls), []);
});

test('generic section CRUD uses UUID parents, safe fields and one requested delete', async () => {
  const { repo, calls } = setup();
  assert.equal(
    (await repo.createChecklistSection({ ...sectionInput, description_en: null })).version_id,
    versionId,
  );
  assert.equal(
    (await repo.updateChecklistSection(sectionId, { name_en: 'Changed', description_ar: null }))
      .name_en,
    'Changed',
  );
  await repo.deleteChecklistSection(sectionId);
  assert.deepEqual(
    mutations(calls).map((r) => [r.name, r.method]),
    [
      ['hse_checklist_sections', 'POST'],
      ['hse_checklist_sections', 'PATCH'],
      ['hse_checklist_sections', 'DELETE'],
    ],
  );
  assert.deepEqual(mutations(calls)[0].body, { ...sectionInput, description_en: null });
});

test('generic checkpoint CRUD preserves its parent relationship and nullable Arabic content', async () => {
  const { repo, calls } = setup();
  assert.equal(
    (await repo.createChecklistItem({ ...itemInput, check_text_ar: null, description_ar: 'وصف' }))
      .section_id,
    sectionId,
  );
  assert.equal(
    (await repo.updateChecklistItem(itemId, { check_text_ar: 'فحص', description_en: null }))
      .check_text_ar,
    'فحص',
  );
  await repo.deleteChecklistItem(itemId);
  assert.deepEqual(
    mutations(calls).map((r) => [r.name, r.method]),
    [
      ['hse_checklist_items', 'POST'],
      ['hse_checklist_items', 'PATCH'],
      ['hse_checklist_items', 'DELETE'],
    ],
  );
  const wrongParent = setup({
    tables: { hse_checklist_sections: [{ ...section, version_id: sourceId }] },
  });
  await assert.rejects(wrongParent.repo.createChecklistItem(itemInput), { code: 'INVALID_INPUT' });
  assert.deepEqual(mutations(wrongParent.calls), []);
});

test('generic reorder submits complete ordered arrays through one RPC per operation', async () => {
  const { repo, calls } = setup();
  await repo.reorderChecklistSections({
    version_id: versionId,
    ordered_section_ids: [createdId, sectionId],
  });
  await repo.reorderChecklistItems({
    section_id: sectionId,
    ordered_item_ids: [createdId, itemId],
  });
  assert.deepEqual(rpcCall(calls, 'hse_reorder_checklist_sections').body, {
    p_version_id: versionId,
    p_ordered_section_ids: [createdId, sectionId],
  });
  assert.deepEqual(rpcCall(calls, 'hse_reorder_checklist_items').body, {
    p_section_id: sectionId,
    p_ordered_item_ids: [createdId, itemId],
  });
  assert.deepEqual(mutations(calls), []);
  await setup().repo.reorderChecklistSections({ version_id: versionId, ordered_section_ids: [] });
});

test('generic equipment type registry supports future codes and soft deactivation', async () => {
  const { repo, calls } = setup();
  const types = await repo.listEquipmentTypes(false);
  assert.equal(types[0].default_checklist_template_id, null);
  assert.deepEqual(rpcCall(calls, 'hse_list_equipment_types').body, { p_active: false });
  assert.deepEqual(await repo.getEquipmentType(typeId), equipmentType);
  assert.equal(
    (await repo.createEquipmentType({ ...createInput, code: 'future_equipment', is_active: false }))
      .code,
    'future_equipment',
  );
  assert.equal(
    (await repo.updateEquipmentType(typeId, { description_ar: null, is_active: false })).is_active,
    false,
  );
  await assert.rejects(repo.updateEquipmentType(typeId, { code: 'changed' }), {
    code: 'INVALID_INPUT',
  });
  assert.deepEqual(
    mutations(calls).map((r) => [r.name, r.method]),
    [
      ['hse_equipment_types', 'POST'],
      ['hse_equipment_types', 'PATCH'],
    ],
  );
  assert.deepEqual(
    await setup({ rpc: { hse_list_equipment_types: [] } }).repo.listEquipmentTypes(),
    [],
  );
});

test('generic assignments require scoped queries and support active filters and pagination', async () => {
  const { repo, calls } = setup();
  assert.deepEqual(
    await repo.listChecklistAssignments({
      equipment_type_id: typeId,
      checklist_template_id: templateId,
      active: true,
      limit: 10,
      offset: 0,
    }),
    [assignment],
  );
  const call = calls.find((r) => r.name === 'hse_equipment_type_checklists');
  assert.equal(call.params.get('equipment_type_id'), `eq.${typeId}`);
  assert.equal(call.params.get('checklist_template_id'), `eq.${templateId}`);
  assert.equal(call.params.get('is_active'), 'eq.true');
  assert.equal(call.params.get('limit'), '10');
  assert.equal(call.params.get('order'), 'created_at.asc,id.asc');
  assert.deepEqual(
    await repo.listChecklistAssignments({ checklist_template_id: templateId, active: false }),
    [],
  );
  assert.deepEqual(
    await repo.listChecklistAssignments({ equipment_type_id: typeId, offset: 1 }),
    [],
  );
  await assert.rejects(repo.listChecklistAssignments({}), { code: 'INVALID_INPUT' });
});

test('generic assignment mutations use assignment IDs and verify void RPC postconditions', async () => {
  const { repo, calls, state } = setup();
  assert.equal(
    await repo.assignChecklistToEquipmentType({
      equipment_type_id: typeId,
      checklist_template_id: templateId,
      set_default: true,
    }),
    assignmentId,
  );
  assert.deepEqual(rpcCall(calls, 'hse_assign_checklist_to_equipment_type').body, {
    p_equipment_type_id: typeId,
    p_checklist_template_id: templateId,
    p_set_default: true,
  });
  await repo.setDefaultChecklistAssignment({ assignment_id: assignmentId });
  assert.deepEqual(rpcCall(calls, 'hse_set_default_checklist_assignment').body, {
    p_assignment_id: assignmentId,
  });
  assert.equal(state.hse_equipment_type_checklists[0].is_default, true);
  await repo.deactivateChecklistAssignment({ assignment_id: assignmentId });
  assert.deepEqual(rpcCall(calls, 'hse_deactivate_checklist_assignment').body, {
    p_assignment_id: assignmentId,
  });
  assert.equal(state.hse_equipment_type_checklists[0].is_active, false);
  assert.deepEqual(mutations(calls), []);
  const defaultFlags = setup();
  await defaultFlags.repo.assignChecklistToEquipmentType({
    equipment_type_id: typeId,
    checklist_template_id: templateId,
  });
  assert.equal(
    rpcCall(defaultFlags.calls, 'hse_assign_checklist_to_equipment_type').body.p_set_default,
    false,
  );
});

test('generic eligibility preserves independent assignment/template/version IDs and Boolean false', async () => {
  const { repo, calls } = setup({
    rpc: {
      hse_get_eligible_checklists: [
        eligible,
        {
          ...eligible,
          assignment_id: createdId,
          checklist_template_id: newTemplateId,
          is_default: false,
        },
      ],
      hse_validate_checklist_selection: false,
    },
  });
  const choices = await repo.getEligibleChecklists(typeId);
  assert.equal(choices.length, 2);
  assert.equal(choices[0].is_default, true);
  assert.notEqual(choices[0].assignment_id, choices[0].checklist_template_id);
  assert.deepEqual(rpcCall(calls, 'hse_get_eligible_checklists').body, {
    p_equipment_type_id: typeId,
  });
  assert.equal(await repo.validateChecklistSelection(selection), false);
  assert.deepEqual(rpcCall(calls, 'hse_validate_checklist_selection').body, {
    p_equipment_type_id: typeId,
    p_checklist_template_id: templateId,
    p_version_id: sourceId,
  });
  assert.equal(await setup().repo.validateChecklistSelection(selection), true);
  assert.deepEqual(
    await setup({ rpc: { hse_get_eligible_checklists: [] } }).repo.getEligibleChecklists(typeId),
    [],
  );
  await assert.rejects(
    setup({ rpc: { hse_validate_checklist_selection: null } }).repo.validateChecklistSelection(
      selection,
    ),
    { code: 'UNKNOWN_ERROR' },
  );
});

const allOperations = [
  ['listChecklistTemplates', [{}], false],
  ['getChecklistVersionDetails', [versionId], false],
  ['listChecklistVersions', [templateId], false],
  ['getChecklistTemplate', [templateId], false],
  ['createChecklist', [createInput], true],
  ['updateChecklistTemplate', [templateId, { is_active: false }], true],
  ['publishChecklistVersion', [versionId], true],
  ['createChecklistVersion', [{ template_id: templateId, source_version_id: sourceId }], true],
  ['duplicateChecklist', [duplicateInput], true],
  ['createChecklistSection', [sectionInput], true],
  ['updateChecklistSection', [sectionId, { name_en: 'Updated' }], true],
  ['deleteChecklistSection', [sectionId], true],
  ['createChecklistItem', [itemInput], true],
  ['updateChecklistItem', [itemId, { check_text_en: 'Updated' }], true],
  ['deleteChecklistItem', [itemId], true],
  ['reorderChecklistSections', [{ version_id: versionId, ordered_section_ids: [sectionId] }], true],
  ['reorderChecklistItems', [{ section_id: sectionId, ordered_item_ids: [itemId] }], true],
  ['listEquipmentTypes', [], false],
  ['getEquipmentType', [typeId], false],
  ['createEquipmentType', [{ ...createInput, code: 'future_equipment' }], true],
  ['updateEquipmentType', [typeId, { is_active: false }], true],
  ['listChecklistAssignments', [{ equipment_type_id: typeId }], false],
  [
    'assignChecklistToEquipmentType',
    [{ equipment_type_id: typeId, checklist_template_id: templateId }],
    true,
  ],
  ['setDefaultChecklistAssignment', [{ assignment_id: assignmentId }], true],
  ['deactivateChecklistAssignment', [{ assignment_id: assignmentId }], true],
  ['getEligibleChecklists', [typeId], false],
  ['validateChecklistSelection', [selection], false],
];

test('generic authorization allows Supervisor reads and denies every management operation', async () => {
  for (const [name, args, writes] of allOperations) {
    const { repo, calls } = setup({ role: 'hse_supervisor' });
    if (writes) {
      await assert.rejects(repo[name](...args), { code: 'FORBIDDEN' }, name);
      assert.ok(
        calls.every((r) => r.name === 'hse_members'),
        name,
      );
    } else await repo[name](...args);
  }
});

test('generic authorization rejects anonymous, inactive, missing and non-HSE memberships', async () => {
  for (const options of [
    { user: false },
    { active: false },
    { role: null },
    { role: 'maintenance_admin' },
  ]) {
    for (const [name, args] of allOperations) {
      const { repo, calls } = setup(options);
      await assert.rejects(
        repo[name](...args),
        { code: options.user === false ? 'UNAUTHORIZED' : 'FORBIDDEN' },
        name,
      );
      assert.ok(
        calls.every((r) => r.name === 'hse_members'),
        name,
      );
    }
  }
  await assert.rejects(
    setup({
      authError: { code: 'session_expired', message: 'Expired session' },
    }).repo.listChecklistTemplates(),
    { code: 'UNAUTHORIZED' },
  );
});

test('generic demo repository fails explicitly for every operation', async () => {
  const repo = createRepository(null);
  for (const [name, args] of allOperations)
    await assert.rejects(repo[name](...args), { code: 'SUPABASE_UNAVAILABLE' }, name);
});

test('generic write guards block Published, Archived and imported Draft content', async () => {
  const guarded = allOperations.filter(([name]) =>
    [
      'publishChecklistVersion',
      'createChecklistSection',
      'updateChecklistSection',
      'deleteChecklistSection',
      'createChecklistItem',
      'updateChecklistItem',
      'deleteChecklistItem',
      'reorderChecklistSections',
      'reorderChecklistItems',
    ].includes(name),
  );
  for (const changes of [
    { state: 'published' },
    { state: 'archived' },
    { state: 'draft', legacy_chain_version: 2 },
  ]) {
    for (const [name, args] of guarded) {
      const { repo, calls } = setup({
        tables: { hse_checklist_template_versions: [{ ...version, ...changes }] },
      });
      await assert.rejects(repo[name](...args), { code: 'IMMUTABLE_RECORD' }, name);
      assert.deepEqual(mutations(calls), []);
      assert.ok(calls.every((r) => !r.rpc));
    }
  }
  const inactive = setup({
    tables: { hse_checklist_templates: [{ ...template, is_active: false }] },
  });
  await assert.rejects(inactive.repo.createChecklistSection(sectionInput), {
    code: 'INVALID_STATE',
  });
  assert.deepEqual(mutations(inactive.calls), []);
});

test('generic zero-row updates and deletes never report success', async () => {
  for (const [name, args] of allOperations.filter(([name]) =>
    [
      'updateChecklistTemplate',
      'updateEquipmentType',
      'updateChecklistSection',
      'deleteChecklistSection',
      'updateChecklistItem',
      'deleteChecklistItem',
    ].includes(name),
  )) {
    const { repo } = setup({
      intercept: (r) =>
        !r.rpc && ['PATCH', 'DELETE'].includes(r.method)
          ? dbError(
              'PGRST116',
              'JSON object requested, multiple (or no) rows returned',
              'The result contains 0 rows',
            )
          : undefined,
    });
    await assert.rejects(repo[name](...args), { code: 'NOT_FOUND' }, name);
  }
  const defaultNoop = setup({ rpc: { hse_set_default_checklist_assignment: null } });
  await assert.rejects(
    defaultNoop.repo.setDefaultChecklistAssignment({ assignment_id: assignmentId }),
    { code: 'INVALID_STATE' },
  );
  const deactivateNoop = setup({ rpc: { hse_deactivate_checklist_assignment: null } });
  await assert.rejects(
    deactivateNoop.repo.deactivateChecklistAssignment({ assignment_id: assignmentId }),
    { code: 'INVALID_STATE' },
  );
  const hidden = setup({
    tables: { hse_equipment_type_checklists: [] },
    rpc: { hse_deactivate_checklist_assignment: null },
  });
  await assert.rejects(hidden.repo.deactivateChecklistAssignment({ assignment_id: assignmentId }), {
    code: 'NOT_FOUND',
  });
});

test('generic Supabase failures retain causes and map known SQLSTATEs', async () => {
  const cases = [
    ['42501', 'Permission denied', 'FORBIDDEN'],
    ['23505', 'Duplicate checklist code', 'DUPLICATE_RECORD'],
    ['23503', 'Foreign key violation', 'INVALID_INPUT'],
    ['22023', 'Section order must contain every section exactly once', 'INVALID_INPUT'],
    ['22003', 'Section order exceeds integer range', 'INVALID_INPUT'],
    ['23514', 'Only a Draft version may be published', 'INVALID_STATE'],
    [
      '23514',
      'Imported legacy Chain version is read-only until controlled cutover',
      'IMMUTABLE_RECORD',
    ],
    ['23514', 'Checklist is not an editable generic Draft', 'IMMUTABLE_RECORD'],
    ['P0002', 'Assignment not found', 'NOT_FOUND'],
    ['XX000', 'Unexpected backend failure', 'UNKNOWN_ERROR'],
  ];
  for (const [code, message, category] of cases) {
    const { repo } = setup({ intercept: (r) => (r.rpc ? dbError(code, message) : undefined) });
    await assert.rejects(repo.createChecklist(createInput), (error) => {
      assert.equal(error.code, category);
      assert.equal(error.cause.code, code);
      assert.equal(error.cause.details, 'Backend details');
      return true;
    });
  }
  const network = setup({
    intercept: () => {
      throw new TypeError('fetch failed');
    },
  });
  await assert.rejects(network.repo.listChecklistTemplates(), { code: 'NETWORK_ERROR' });
  const lostPermission = setup({
    intercept: (r) =>
      r.name === 'hse_checklist_sections' && r.method === 'POST'
        ? dbError('42501', 'new row violates row-level security policy')
        : undefined,
  });
  await assert.rejects(lostPermission.repo.createChecklistSection(sectionInput), {
    code: 'FORBIDDEN',
  });
});

test('generic local validation rejects invalid IDs, pagination, fields and reorder duplicates', async () => {
  const invalidCalls = [
    ['getChecklistVersionDetails', [2]],
    ['getChecklistTemplate', ['invalid']],
    ['listChecklistVersions', ['invalid']],
    ['createChecklist', [{ ...createInput, name_en: ' ' }]],
    ['createChecklist', [{ ...createInput, code: 'bad-code' }]],
    ['createChecklist', [{ ...createInput, name_ar: 'س'.repeat(201) }]],
    ['createChecklist', [{ ...createInput, description_en: 'x'.repeat(4001) }]],
    ['duplicateChecklist', [{ ...duplicateInput, new_code: 'bad-code' }]],
    ['createChecklistVersion', [{ template_id: templateId, source_version_id: 'bad' }]],
    ['createChecklistSection', [{ ...sectionInput, section_key: 'Invalid Key' }]],
    ['createChecklistSection', [{ ...sectionInput, sort_order: 2_147_483_648 }]],
    ['createChecklistSection', [{ ...sectionInput, sort_order: 0 }]],
    ['updateChecklistSection', [sectionId, { version_id: sourceId }]],
    ['updateChecklistSection', [sectionId, { sort_order: 2 }]],
    ['updateChecklistItem', [itemId, { section_id: createdId }]],
    ['updateChecklistItem', [itemId, { sort_order: 2 }]],
    ['createChecklistItem', [{ ...itemInput, check_text_en: 'x'.repeat(2001) }]],
    ['createChecklistItem', [{ ...itemInput, check_text_ar: '' }]],
    ['createChecklistItem', [{ ...itemInput, section_id: 'bad' }]],
    [
      'reorderChecklistSections',
      [{ version_id: versionId, ordered_section_ids: [createdId, createdId.toUpperCase()] }],
    ],
    ['reorderChecklistItems', [{ section_id: sectionId, ordered_item_ids: ['bad'] }]],
    ['reorderChecklistItems', [{ section_id: sectionId, ordered_item_ids: null }]],
    ['createEquipmentType', [{ ...createInput, is_active: 'true' }]],
    ['updateEquipmentType', [typeId, { created_at: createdAt }]],
    [
      'assignChecklistToEquipmentType',
      [{ equipment_type_id: 'bad', checklist_template_id: templateId }],
    ],
    [
      'assignChecklistToEquipmentType',
      [{ equipment_type_id: typeId, checklist_template_id: templateId, set_default: 'true' }],
    ],
    ['validateChecklistSelection', [{ ...selection, version_id: 1 }]],
    ['listChecklistAssignments', [{ equipment_type_id: 'bad' }]],
    ['listChecklistTemplates', [{ active: 'true' }]],
    ['listEquipmentTypes', ['true']],
  ];
  for (const filter of [
    { limit: 0 },
    { limit: 101 },
    { limit: null },
    { offset: -1 },
    { offset: 1.5 },
    { offset: 1_000_001 },
    { search: 1 },
  ])
    invalidCalls.push(['listChecklistTemplates', [filter]]);
  for (const [name, args] of invalidCalls) {
    const { repo, calls } = setup();
    await assert.rejects(repo[name](...args), { code: 'INVALID_INPUT' }, name);
    assert.deepEqual(calls, [], name);
  }
});

test('generic missing content is explicit and never mutates a guessed record', async () => {
  for (const table of [
    'hse_checklist_template_versions',
    'hse_checklist_templates',
    'hse_checklist_sections',
    'hse_checklist_items',
  ]) {
    const { repo, calls } = setup({ tables: { [table]: [] } });
    const operation =
      table === 'hse_checklist_items'
        ? () => repo.deleteChecklistItem(itemId)
        : () => repo.updateChecklistSection(sectionId, { name_en: 'Changed' });
    await assert.rejects(operation(), { code: 'NOT_FOUND' });
    assert.deepEqual(mutations(calls), []);
  }
});

test('generic operations stay isolated from legacy Chain and Maintenance APIs', async () => {
  for (const [name, args] of allOperations) {
    const { repo, calls } = setup();
    await repo[name](...args);
    assert.ok(
      calls.every((r) => !/hse_chain|inspection|signature|maintenance|equipment_qr/.test(r.name)),
      name,
    );
    assert.ok(
      mutations(calls).every((r) =>
        [
          'hse_checklist_templates',
          'hse_checklist_sections',
          'hse_checklist_items',
          'hse_equipment_types',
        ].includes(r.name),
      ),
      name,
    );
  }
});
