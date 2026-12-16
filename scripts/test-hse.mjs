import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { rolldown } from 'rolldown';
import './test-hse-checklist.mjs';

const require = createRequire(import.meta.url);
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'hse-tests-'));
const id = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
let repository;
let validation;
let errors;
let queryKeys;
let checklistModel;
let inspectionModel;
let approvalModel;
let dateRanges;
let reportingModel;
let exportCsv;
let navigation;
let equipmentTypeModel;

before(async () => {
  for (const [name, input] of [
    ['repository', 'src/services/hse/repository.ts'],
    ['validation', 'src/services/hse/validation.ts'],
    ['errors', 'src/services/hse/errors.ts'],
    ['queryKeys', 'src/features/hse/queryKeys.ts'],
    ['checklistModel', 'src/features/hse/checklist/checklistModel.ts'],
    ['inspectionModel', 'src/features/hse/inspections/inspectionModel.ts'],
    ['approvalModel', 'src/features/hse/approvals/approvalModel.ts'],
    ['dateRanges', 'src/features/hse/analytics/dateRanges.ts'],
    ['reportingModel', 'src/features/hse/analytics/reportingModel.ts'],
    ['exportCsv', 'src/features/hse/reports/exportCsv.ts'],
    ['navigation', 'src/features/hse/navigation.ts'],
    ['equipmentTypeModel', 'src/features/hse/equipmentTypes/equipmentTypeModel.ts'],
  ]) {
    const bundle = await rolldown({ input });
    await bundle.write({ dir: output, format: 'cjs' });
    await bundle.close();
  }
  repository = require(path.join(output, 'repository.js'));
  validation = require(path.join(output, 'validation.js'));
  errors = require(path.join(output, 'errors.js'));
  queryKeys = require(path.join(output, 'queryKeys.js'));
  checklistModel = require(path.join(output, 'checklistModel.js'));
  inspectionModel = require(path.join(output, 'inspectionModel.js'));
  approvalModel = require(path.join(output, 'approvalModel.js'));
  dateRanges = require(path.join(output, 'dateRanges.js'));
  reportingModel = require(path.join(output, 'reportingModel.js'));
  exportCsv = require(path.join(output, 'exportCsv.js'));
  navigation = require(path.join(output, 'navigation.js'));
  equipmentTypeModel = require(path.join(output, 'equipmentTypeModel.js'));
});
after(() => fs.rmSync(output, { recursive: true, force: true }));

function fakeDatabase(rows = {}, role = 'hse_engineer') {
  const calls = [];
  const database = {
    auth: {
      async getUser() {
        return { data: { user: { id: userId } }, error: null };
      },
    },
    from(table) {
      calls.push({ table });
      const filters = new Map();
      const query = {
        select(columns, options) {
          calls.push({ table, operation: 'select', columns, options });
          return this;
        },
        eq(column, value) {
          filters.set(column, value);
          calls.push({ table, operation: 'eq', column, value });
          return this;
        },
        ilike(column, value) {
          calls.push({ table, operation: 'ilike', column, value });
          return this;
        },
        or(value) {
          calls.push({ table, operation: 'or', value });
          return this;
        },
        gte(column, value) {
          calls.push({ table, operation: 'gte', column, value });
          return this;
        },
        lte(column, value) {
          calls.push({ table, operation: 'lte', column, value });
          return this;
        },
        in(column, value) {
          calls.push({ table, operation: 'in', column, value });
          return this;
        },
        not(column, operator, value) {
          calls.push({ table, operation: 'not', column, operator, value });
          return this;
        },
        order(column) {
          calls.push({ table, operation: 'order', column });
          return this;
        },
        range(from, to) {
          const data = rows[table] ?? [];
          return Promise.resolve({
            data: Array.isArray(data) ? data.slice(from, to + 1) : data,
            error: null,
          });
        },
        insert(payload) {
          calls.push({ table, operation: 'insert', payload });
          return this;
        },
        update(payload) {
          calls.push({ table, operation: 'update', payload });
          return this;
        },
        upsert(payload) {
          calls.push({ table, operation: 'upsert', payload });
          return this;
        },
        delete() {
          calls.push({ table, operation: 'delete' });
          return this;
        },
        async maybeSingle() {
          if (table === 'hse_chains' && Array.isArray(rows[table])) {
            const matches = rows[table].filter((row) =>
              Array.from(filters).every(([column, value]) => row[column] === value),
            );
            assert.ok(matches.length <= 1);
            return { data: matches[0] ?? null, error: null };
          }
          return {
            data: table === 'hse_members' ? { role, is_active: true } : (rows[table] ?? null),
            error: null,
          };
        },
        async single() {
          return { data: rows[table] ?? { id }, error: null };
        },
        then(resolve) {
          return Promise.resolve({
            data: rows[table] ?? [],
            count: rows.counts?.[table] ?? rows.count ?? null,
            error: null,
          }).then(resolve);
        },
      };
      return query;
    },
    async rpc(name, payload) {
      calls.push({ rpc: name, payload });
      return { data: rows.rpc ?? null, error: rows.rpcError ?? null };
    },
  };
  return { database, calls };
}

test('chain and checklist input validation rejects malformed values', () => {
  assert.throws(() =>
    validation.validateChainCreate({
      tag_no: ' A ',
      number_of_legs: 1,
      working_load_limit_tons: 2,
      length_m: 1,
      start_working_date: '2026-01-01',
    }),
  );
  assert.throws(() =>
    validation.validateChainFields({
      number_of_legs: 5,
      working_load_limit_tons: 2,
      length_m: 1,
      start_working_date: '2026-01-01',
    }),
  );
  assert.throws(() => validation.assertDate('2026-02-30'));
  assert.throws(() => validation.assertInspectionResult('Rejected'));
  assert.deepEqual(validation.pageRange(10, 25), [10, 34]);
});

test('database errors preserve cause while exposing safe codes', () => {
  const cause = { code: '23505', message: 'hse_chains_active_tag_unique_ci' };
  const mapped = errors.hseError(cause);
  assert.equal(mapped.code, 'DUPLICATE_TAG');
  assert.equal(mapped.cause, cause);
  assert.equal(errors.hseError({ code: '42501', message: 'permission denied' }).code, 'FORBIDDEN');
});

test('HSE queries stay disabled until authorization and use isolated keys', () => {
  assert.equal(queryKeys.canLoadHSE(userId, null, false), false);
  assert.equal(queryKeys.canLoadHSE(userId, 'hse_supervisor', true), false);
  assert.equal(queryKeys.canLoadHSE(null, 'hse_engineer', false), false);
  assert.equal(queryKeys.canLoadHSE(userId, 'hse_engineer', false), true);
  for (const key of [
    queryKeys.hseKeys.chain(id),
    queryKeys.hseKeys.chainCount({ status: 'active' }),
    queryKeys.hseKeys.chainReplacements([id]),
    queryKeys.hseKeys.checklistVersion(2),
    queryKeys.hseKeys.inspection(id),
  ]) {
    assert.equal(key[0], 'hse');
  }
  assert.deepEqual(
    queryKeys.hseKeys.chainCount({ status: 'active' }).slice(0, 2),
    queryKeys.hseKeys.chains,
  );
  assert.deepEqual(queryKeys.hseKeys.chainReplacements([id]).slice(0, 2), queryKeys.hseKeys.chains);
});

test('demo mode fails explicitly', async () => {
  await assert.rejects(repository.createHSERepository(null).listChains({ status: 'active' }), {
    code: 'SUPABASE_UNAVAILABLE',
  });
});

test('generic checklist keys normalize defaults and isolate UUID resources from legacy keys', () => {
  const keys = queryKeys.hseKeys;
  assert.deepEqual(
    keys.genericChecklistList(),
    keys.genericChecklistList({ search: null, active: null, limit: 25, offset: 0 }),
  );
  assert.notDeepEqual(
    keys.genericChecklistList({ offset: 0 }),
    keys.genericChecklistList({ offset: 25 }),
  );
  assert.notDeepEqual(
    keys.genericChecklistList({ active: true }),
    keys.genericChecklistList({ active: false }),
  );
  assert.notDeepEqual(
    keys.genericChecklistList({ search: 'Chain' }),
    keys.genericChecklistList({ search: 'Wire' }),
  );
  const letterUuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  assert.deepEqual(
    keys.genericChecklistVersion(letterUuid.toUpperCase()),
    keys.genericChecklistVersion(letterUuid),
  );
  assert.notDeepEqual(keys.genericChecklistVersion(id), keys.genericChecklistVersion(userId));
  assert.notDeepEqual(keys.genericChecklistVersions(id), keys.genericChecklistVersions(userId));
  assert.notDeepEqual(keys.genericChecklistTemplate(id), keys.genericChecklistVersion(id));
  assert.notDeepEqual(keys.genericEquipmentType(id), keys.genericEligibleChecklist(id));
  assert.deepEqual(keys.checklistVersion(2), ['hse', 'checklist', 2]);
  for (const key of [
    keys.genericChecklistList(),
    keys.genericChecklistTemplate(id),
    keys.genericChecklistVersions(id),
    keys.genericChecklistVersion(id),
  ]) {
    assert.deepEqual(key.slice(0, 2), keys.genericChecklists);
    assert.notDeepEqual(key.slice(0, 2), keys.checklist);
    assert.doesNotThrow(() => JSON.stringify(key));
  }
});

test('generic equipment and assignment keys preserve filters and pagination', () => {
  const keys = queryKeys.hseKeys;
  assert.deepEqual(keys.genericEquipmentTypeList(), keys.genericEquipmentTypeList(null));
  assert.notDeepEqual(keys.genericEquipmentTypeList(true), keys.genericEquipmentTypeList(false));
  const filter = { equipment_type_id: id };
  assert.deepEqual(
    keys.genericAssignmentList(filter),
    keys.genericAssignmentList({ ...filter, active: null, offset: 0, limit: 50 }),
  );
  assert.notDeepEqual(
    keys.genericAssignmentList(filter),
    keys.genericAssignmentList({ ...filter, offset: 50 }),
  );
  assert.notDeepEqual(
    keys.genericAssignmentList(filter),
    keys.genericAssignmentList({ ...filter, active: false }),
  );
  assert.notDeepEqual(
    keys.genericAssignmentList(filter),
    keys.genericAssignmentList({ checklist_template_id: id }),
  );
});

test('scrapping uses the atomic RPC with exact parameters', async () => {
  const chain = { id, status: 'active', start_working_date: '2025-01-01' };
  const { database, calls } = fakeDatabase({ hse_chains: chain, rpc: null });
  await repository
    .createHSERepository(database)
    .scrapChain({ chainId: id, scrappingDate: '2026-01-01' });
  assert.equal(calls.find((call) => call.rpc)?.rpc, 'hse_scrap_chain');
  assert.deepEqual(calls.find((call) => call.rpc)?.payload, {
    p_chain_id: id,
    p_scrapping_date: '2026-01-01',
    p_scrapping_reason: null,
    p_create_replacement: false,
    p_number_of_legs: null,
    p_working_load_limit_tons: null,
    p_length_m: null,
    p_start_working_date: null,
  });
  assert.equal(
    calls.some((call) => call.operation === 'update' || call.operation === 'insert'),
    false,
  );
});

test('supervisor cannot start an engineer chain mutation', async () => {
  const { database, calls } = fakeDatabase({}, 'hse_supervisor');
  await assert.rejects(
    repository
      .createHSERepository(database)
      .scrapChain({ chainId: id, scrappingDate: '2026-01-01' }),
    { code: 'FORBIDDEN' },
  );
  assert.equal(
    calls.some((call) => call.rpc),
    false,
  );
});

test('published checklist cannot receive section writes', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_checklist_versions: { version: 1, state: 'published' },
  });
  await assert.rejects(
    repository.createHSERepository(database).createChecklistSection({
      template_version: 1,
      section_key: 'hooks',
      sort_order: 1,
      name_en: 'Hooks',
      name_ar: 'خطاطيف',
    }),
    { code: 'IMMUTABLE_RECORD' },
  );
  assert.equal(
    calls.some((call) => call.operation === 'insert'),
    false,
  );
});

test('submission requires a prior explicit inspector signature', async () => {
  const inspection = { id, inspector_id: userId, status: 'draft' };
  const { database, calls } = fakeDatabase({
    hse_chain_inspections: inspection,
    hse_inspection_signatures: null,
  });
  await assert.rejects(repository.createHSERepository(database).submitInspection(id), {
    code: 'MISSING_SIGNATURE',
  });
  assert.equal(
    calls.some((call) => call.rpc),
    false,
  );
});

test('missing chain returns null without inventing a record', async () => {
  const { database } = fakeDatabase();
  assert.equal(await repository.createHSERepository(database).getChain(id), null);
});

test('new inspection sends only editable fields and lets the database set identity and snapshot', async () => {
  const { database, calls } = fakeDatabase({
    hse_chains: { id, status: 'active' },
    hse_chain_checklist_versions: { version: 1, state: 'published' },
  });
  const input = { chain_id: id, template_version: 1, inspection_date: '2026-11-16' };
  await repository.createHSERepository(database).createInspection(input);
  assert.deepEqual(
    calls.find((call) => call.table === 'hse_chain_inspections' && call.operation === 'insert')
      ?.payload,
    input,
  );
});

test('signed inspection submission invokes the existing RPC without inserting another signature', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_inspections: { id, inspector_id: userId, status: 'draft' },
    hse_inspection_signatures: [{ signer_role: 'inspector', signed_by: userId }],
    rpc: { id, status: 'pending_approval' },
  });
  await repository.createHSERepository(database).submitInspection(id);
  assert.deepEqual(
    calls.find((call) => call.rpc),
    {
      rpc: 'hse_submit_chain_inspection',
      payload: { p_inspection_id: id },
    },
  );
  assert.equal(
    calls.some((call) => call.operation === 'insert'),
    false,
  );
});

test('approval waits for an explicit engineer signature', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_inspections: { id, status: 'pending_approval' },
    hse_inspection_signatures: [],
  });
  await assert.rejects(repository.createHSERepository(database).approveInspection(id), {
    code: 'MISSING_SIGNATURE',
  });
  assert.equal(
    calls.some((call) => call.rpc),
    false,
  );
});

test('inventory applies server filters, pagination, and exact count', async () => {
  const { database, calls } = fakeDatabase({ hse_chains: [], count: 137 });
  const repo = repository.createHSERepository(database);
  const filter = {
    status: 'scrapped',
    tagNo: 'CH-0',
    legs: 2,
    scrappedFrom: '2026-01-01',
    scrappedTo: '2026-12-31',
    offset: 20,
    limit: 20,
  };
  await repo.listChains(filter);
  assert.equal(await repo.countChains(filter), 137);
  assert.equal(calls.filter((call) => call.operation === 'ilike').length, 2);
  assert.equal(
    calls.filter((call) => call.operation === 'eq' && call.column === 'number_of_legs').length,
    2,
  );
  assert.equal(
    calls.filter((call) => call.operation === 'gte' && call.column === 'scrapping_date').length,
    2,
  );
  assert.equal(
    calls.filter((call) => call.operation === 'lte' && call.column === 'scrapping_date').length,
    2,
  );
  assert.ok(calls.some((call) => call.options?.count === 'exact' && call.options?.head === true));
});

test('replacement lookup batches predecessor UUIDs', async () => {
  const { database, calls } = fakeDatabase({ hse_chains: [] });
  await repository.createHSERepository(database).listChainReplacements([id]);
  assert.ok(
    calls.some(
      (call) =>
        call.operation === 'in' && call.column === 'replaces_chain_id' && call.value[0] === id,
    ),
  );
});

test('active chain create and edit keep server identity and apply the active record filter', async () => {
  const fields = {
    number_of_legs: 2,
    working_load_limit_tons: 3.15,
    length_m: 2.5,
    start_working_date: '2026-10-01',
  };
  const record = { id, status: 'active', tag_no: 'CH-002', ...fields };
  const { database, calls } = fakeDatabase({ hse_chains: record });
  const repo = repository.createHSERepository(database);
  const input = { tag_no: record.tag_no, ...fields };
  assert.equal((await repo.createChain(input)).id, id);
  assert.deepEqual(calls.find((call) => call.operation === 'insert').payload, {
    ...input,
    replaces_chain_id: null,
  });
  await repo.updateChain(id, { ...fields, length_m: 3 });
  const edits = calls.filter((call) => call.table === 'hse_chains');
  const write = edits.findIndex((call) => call.operation === 'update');
  assert.deepEqual(edits[write].payload, { ...fields, length_m: 3 });
  assert.deepEqual(
    edits
      .slice(write + 1)
      .filter((call) => call.operation === 'eq')
      .map((call) => [call.column, call.value]),
    [
      ['id', id],
      ['status', 'active'],
    ],
  );
});

test('immediate replacement returns the new physical UUID from a single scrap transaction', async () => {
  const nextId = '33333333-3333-4333-8333-333333333333';
  const { database, calls } = fakeDatabase({
    hse_chains: { id, status: 'active', start_working_date: '2025-01-01' },
    rpc: nextId,
  });
  const replacement = {
    number_of_legs: 4,
    working_load_limit_tons: 5,
    length_m: 3,
    start_working_date: '2026-11-16',
  };
  const created = await repository
    .createHSERepository(database)
    .scrapChain({ chainId: id, scrappingDate: '2026-11-16', replacement });
  assert.equal(created, nextId);
  assert.deepEqual(
    calls
      .filter((call) => call.rpc)
      .map((call) => [call.rpc, call.payload.p_chain_id, call.payload.p_create_replacement]),
    [['hse_scrap_chain', id, true]],
  );
  assert.equal(
    calls.some((call) => ['insert', 'update', 'delete'].includes(call.operation)),
    false,
  );
});

test('lineage preserves archived physical identities across a reused tag and rejects cycles', async () => {
  const original = {
    id: '33333333-3333-4333-8333-333333333333',
    status: 'scrapped',
    tag_no: 'CH-007',
    replaces_chain_id: null,
  };
  const middle = { ...original, id, replaces_chain_id: original.id };
  const current = {
    ...middle,
    id: '44444444-4444-4444-8444-444444444444',
    status: 'active',
    replaces_chain_id: id,
  };
  const { database, calls } = fakeDatabase({ hse_chains: [original, middle, current] });
  const repo = repository.createHSERepository(database);
  assert.deepEqual(await repo.getChainLineage(id), {
    ancestors: [original],
    chain: middle,
    successors: [current],
  });
  assert.deepEqual((await repo.getChainLineage(current.id)).ancestors, [original, middle]);
  original.replaces_chain_id = current.id;
  await assert.rejects(repo.getChainLineage(current.id), { code: 'INVALID_LINEAGE' });
  assert.equal(
    calls.some((call) => ['insert', 'update', 'delete'].includes(call.operation)),
    false,
  );
});

test('only the owner can change the date of an unsigned inspection Draft without replacing the version', async () => {
  const row = { id, status: 'draft', inspector_id: userId, template_version: 1 };
  const input = { inspection_date: '2026-11-17' };
  const { database, calls } = fakeDatabase({ hse_chain_inspections: row }, 'hse_supervisor');
  await repository.createHSERepository(database).updateInspectionDraft(id, input);
  assert.deepEqual(
    calls.filter((call) => call.operation === 'update').map((call) => [call.table, call.payload]),
    [['hse_chain_inspections', input]],
  );
  for (const [record, signature, code] of [
    [{ ...row, inspector_id: id }, null, 'FORBIDDEN'],
    [{ ...row, status: 'pending_approval' }, null, 'IMMUTABLE_RECORD'],
    [row, { signer_role: 'inspector' }, 'IMMUTABLE_RECORD'],
  ]) {
    const denied = fakeDatabase(
      { hse_chain_inspections: record, hse_inspection_signatures: signature },
      'hse_supervisor',
    );
    await assert.rejects(
      repository.createHSERepository(denied.database).updateInspectionDraft(id, input),
      { code },
    );
    assert.equal(
      denied.calls.some((call) => call.operation === 'update'),
      false,
    );
  }
});

test('delayed replacement preserves predecessor UUID and reuses its tag', async () => {
  const { database, calls } = fakeDatabase({
    hse_chains: { id, status: 'scrapped', tag_no: 'CH-001' },
  });
  await repository.createHSERepository(database).createChain({
    tag_no: 'CH-001',
    replaces_chain_id: id,
    number_of_legs: 2,
    working_load_limit_tons: 3.15,
    length_m: 2.5,
    start_working_date: '2026-11-16',
  });
  const write = calls.find((call) => call.table === 'hse_chains' && call.operation === 'insert');
  assert.equal(write.payload.replaces_chain_id, id);
  assert.equal(write.payload.tag_no, 'CH-001');
  assert.equal(write.payload.id, undefined);
});

test('mismatched predecessor tag is refused before writing', async () => {
  const { database, calls } = fakeDatabase({
    hse_chains: { id, status: 'scrapped', tag_no: 'CH-001' },
  });
  await assert.rejects(
    repository.createHSERepository(database).createChain({
      tag_no: 'CH-002',
      replaces_chain_id: id,
      number_of_legs: 2,
      working_load_limit_tons: 3,
      length_m: 2,
      start_working_date: '2026-11-16',
    }),
    { code: 'INVALID_LINEAGE' },
  );
  assert.equal(
    calls.some((call) => call.operation === 'insert'),
    false,
  );
});

test('scrapped chain edit is refused and supervisor cannot edit', async () => {
  const input = {
    number_of_legs: 2,
    working_load_limit_tons: 3,
    length_m: 2,
    start_working_date: '2026-11-16',
  };
  const scrapped = fakeDatabase({ hse_chains: { id, status: 'scrapped' } });
  await assert.rejects(repository.createHSERepository(scrapped.database).updateChain(id, input), {
    code: 'IMMUTABLE_RECORD',
  });
  assert.equal(
    scrapped.calls.some((call) => call.operation === 'update'),
    false,
  );
  const supervisor = fakeDatabase({}, 'hse_supervisor');
  await assert.rejects(repository.createHSERepository(supervisor.database).updateChain(id, input), {
    code: 'FORBIDDEN',
  });
  assert.equal(
    supervisor.calls.some((call) => call.operation === 'update'),
    false,
  );
});

test('immediate replacement calls one atomic RPC and propagates failure', async () => {
  const { database, calls } = fakeDatabase({
    hse_chains: { id, status: 'active', start_working_date: '2025-01-01' },
    rpcError: { code: '42501', message: 'permission denied' },
  });
  await assert.rejects(
    repository.createHSERepository(database).scrapChain({
      chainId: id,
      scrappingDate: '2026-11-16',
      replacement: {
        number_of_legs: 4,
        working_load_limit_tons: 5,
        length_m: 3,
        start_working_date: '2026-11-16',
      },
    }),
    { code: 'FORBIDDEN' },
  );
  const rpc = calls.find((call) => call.rpc);
  assert.equal(rpc.rpc, 'hse_scrap_chain');
  assert.equal(rpc.payload.p_create_replacement, true);
  assert.equal(rpc.payload.p_number_of_legs, 4);
  assert.equal(
    calls.some((call) => call.operation === 'update' || call.operation === 'insert'),
    false,
  );
});

test('version selection prefers actual published state and keeps explicit selection', () => {
  const versions = [
    { version: 2, state: 'draft' },
    { version: 1, state: 'published' },
    { version: 3, state: 'archived' },
  ];
  assert.equal(checklistModel.selectedVersion(versions, null), 1);
  assert.equal(checklistModel.selectedVersion(versions, '3'), 3);
  assert.equal(checklistModel.selectedVersion(versions, 'missing'), null);
  assert.equal(checklistModel.selectedVersion([], null), null);
  assert.equal(checklistModel.canEditChecklist('hse_engineer', 'draft'), true);
  assert.equal(checklistModel.canEditChecklist('hse_engineer', 'published'), false);
  assert.equal(checklistModel.canEditChecklist('hse_engineer', 'archived'), false);
  assert.equal(checklistModel.canEditChecklist('hse_supervisor', 'draft'), false);
});

test('new checklist positions append without changing existing orders', () => {
  assert.equal(checklistModel.nextSortOrder([]), 1);
  assert.equal(checklistModel.nextSortOrder([1, 3, 2]), 4);
  assert.throws(
    () => checklistModel.assertUniqueSectionKey([{ id, section_key: 'hooks' }], 'hooks'),
    { code: 'DUPLICATE_RECORD' },
  );
  checklistModel.assertUniqueSectionKey([{ id, section_key: 'hooks' }], 'hooks', id);
});

test('checklist read nests checkpoints under backend-ordered sections', async () => {
  const secondId = '33333333-3333-4333-8333-333333333333';
  const { database, calls } = fakeDatabase({
    hse_chain_checklist_versions: { version: 1, state: 'published', published_at: '2026-11-16' },
    hse_chain_checklist_sections: [
      { id, template_version: 1, sort_order: 1 },
      { id: secondId, template_version: 1, sort_order: 2 },
    ],
    hse_chain_checklist_items: [
      { id: 'a', section_id: id, sort_order: 1 },
      { id: 'b', section_id: secondId, sort_order: 1 },
    ],
  });
  const checklist = await repository.createHSERepository(database).getChecklist(1);
  assert.equal(checklist.sections.length, 2);
  assert.deepEqual(
    checklist.sections.map((section) => section.items[0].id),
    ['a', 'b'],
  );
  assert.ok(
    calls.some(
      (call) =>
        call.table === 'hse_chain_checklist_sections' &&
        call.operation === 'order' &&
        call.column === 'sort_order',
    ),
  );
  assert.ok(
    calls.some(
      (call) =>
        call.table === 'hse_chain_checklist_items' &&
        call.operation === 'order' &&
        call.column === 'sort_order',
    ),
  );
});

test('Draft section and checkpoint writes use verified tables and stable IDs', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_checklist_versions: { version: 2, state: 'draft' },
    hse_chain_checklist_sections: { id, template_version: 2 },
    hse_chain_checklist_items: { id, template_version: 2 },
  });
  const repo = repository.createHSERepository(database);
  await repo.createChecklistSection({
    template_version: 2,
    section_key: 'hooks',
    sort_order: 7,
    name_en: 'Hooks',
    name_ar: 'خطاطيف',
  });
  await repo.updateChecklistSection(id, { name_en: 'Hooks and links' });
  await repo.createChecklistItem({
    template_version: 2,
    section_id: id,
    sort_order: 30,
    check_text_en: 'Check hooks',
  });
  await repo.updateChecklistItem(id, { check_text_en: 'Check all hooks' });
  assert.ok(
    calls.some(
      (call) =>
        call.table === 'hse_chain_checklist_sections' &&
        call.operation === 'insert' &&
        call.payload.sort_order === 7,
    ),
  );
  assert.ok(
    calls.some(
      (call) =>
        call.table === 'hse_chain_checklist_items' &&
        call.operation === 'insert' &&
        call.payload.section_id === id,
    ),
  );
  assert.ok(
    calls.some(
      (call) =>
        call.table === 'hse_chain_checklist_items' &&
        call.operation === 'update' &&
        call.payload.check_text_en === 'Check all hooks' &&
        !('id' in call.payload),
    ),
  );
});

test('Archived checklist rejects edits and supervisor rejects Draft writes', async () => {
  const input = {
    template_version: 3,
    section_key: 'hooks',
    sort_order: 1,
    name_en: 'Hooks',
    name_ar: 'خطاطيف',
  };
  const archived = fakeDatabase({
    hse_chain_checklist_versions: { version: 3, state: 'archived' },
  });
  await assert.rejects(
    repository.createHSERepository(archived.database).createChecklistSection(input),
    { code: 'IMMUTABLE_RECORD' },
  );
  assert.equal(
    archived.calls.some((call) => call.operation === 'insert'),
    false,
  );
  const supervisor = fakeDatabase(
    { hse_chain_checklist_versions: { version: 3, state: 'draft' } },
    'hse_supervisor',
  );
  await assert.rejects(
    repository.createHSERepository(supervisor.database).createChecklistSection(input),
    { code: 'FORBIDDEN' },
  );
  assert.equal(
    supervisor.calls.some((call) => call.operation === 'insert'),
    false,
  );
});

test('Draft section deletion is one database delete, not browser checkpoint deletes', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_checklist_versions: { version: 2, state: 'draft' },
    hse_chain_checklist_sections: { id, template_version: 2 },
  });
  await repository.createHSERepository(database).deleteChecklistSection(id);
  assert.equal(
    calls.filter(
      (call) => call.operation === 'delete' && call.table === 'hse_chain_checklist_sections',
    ).length,
    1,
  );
  assert.equal(
    calls.some((call) => call.operation === 'delete' && call.table === 'hse_chain_checklist_items'),
    false,
  );
});

test('Draft checkpoint deletion targets only its UUID', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_checklist_versions: { version: 2, state: 'draft' },
    hse_chain_checklist_items: { id, template_version: 2 },
  });
  await repository.createHSERepository(database).deleteChecklistItem(id);
  assert.equal(
    calls.filter(
      (call) => call.operation === 'delete' && call.table === 'hse_chain_checklist_items',
    ).length,
    1,
  );
  assert.ok(
    calls.some(
      (call) =>
        call.table === 'hse_chain_checklist_items' &&
        call.operation === 'eq' &&
        call.column === 'id' &&
        call.value === id,
    ),
  );
});

test('published checkpoint update and invalid Draft input are rejected before writes', async () => {
  const published = fakeDatabase({
    hse_chain_checklist_versions: { version: 1, state: 'published' },
    hse_chain_checklist_items: { id, template_version: 1 },
  });
  await assert.rejects(
    repository
      .createHSERepository(published.database)
      .updateChecklistItem(id, { check_text_en: 'Changed' }),
    { code: 'IMMUTABLE_RECORD' },
  );
  assert.equal(
    published.calls.some((call) => call.operation === 'update'),
    false,
  );
  assert.throws(
    () =>
      validation.validateSectionCreate({
        template_version: 2,
        section_key: ' ',
        sort_order: 1,
        name_en: 'Hooks',
        name_ar: 'خطاطيف',
      }),
    { code: 'INVALID_INPUT' },
  );
  assert.throws(
    () =>
      validation.validateItemCreate({
        template_version: 2,
        section_id: id,
        sort_order: 0,
        check_text_en: 'Check',
      }),
    { code: 'INVALID_INPUT' },
  );
});

test('empty checklist is a valid loaded version with no sections', async () => {
  const { database } = fakeDatabase({
    hse_chain_checklist_versions: { version: 2, state: 'draft', published_at: null },
    hse_chain_checklist_sections: [],
    hse_chain_checklist_items: [],
  });
  const result = await repository.createHSERepository(database).getChecklist(2);
  assert.equal(result.version.published_at, null);
  assert.deepEqual(result.sections, []);
});

test('inspection progress treats N/A as completed and excludes stale item IDs', () => {
  const checklist = { sections: [{ id, items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] };
  const answers = { a: 'OK', b: 'N/A', obsolete: 'Faulty' };
  assert.deepEqual(inspectionModel.inspectionProgress(checklist, answers), {
    total: 3,
    completed: 2,
    unanswered: 1,
    OK: 1,
    Faulty: 0,
    'N/A': 1,
  });
  assert.deepEqual(inspectionModel.changedAnswers(checklist, answers, { a: 'OK' }), [
    { itemId: 'b', result: 'N/A' },
  ]);
});

test('inspection draft editing requires owner, Draft status, and no signature', () => {
  const record = { status: 'draft', inspector_id: userId };
  assert.equal(inspectionModel.canEditInspection(record, userId, false), true);
  assert.equal(inspectionModel.canEditInspection(record, id, false), false);
  assert.equal(inspectionModel.canEditInspection(record, userId, true), false);
  assert.equal(
    inspectionModel.canEditInspection({ ...record, status: 'pending_approval' }, userId, false),
    false,
  );
});

test('inspection list and count apply the same UUID, status, and date filters', async () => {
  const { database, calls } = fakeDatabase({ hse_chain_inspections: [], count: 2 });
  const repo = repository.createHSERepository(database);
  const filter = { search: id, status: 'draft', dateFrom: '2026-01-01', dateTo: '2026-12-31' };
  await repo.listInspections(filter);
  assert.equal(await repo.countInspections(filter), 2);
  assert.equal(calls.filter((call) => call.operation === 'or').length, 2);
  assert.equal(calls.filter((call) => call.operation === 'gte').length, 2);
  assert.equal(calls.filter((call) => call.operation === 'lte').length, 2);
  assert.ok(
    calls.some((call) => call.operation === 'select' && call.columns.includes('template_version')),
  );
});

test('inspection creation rejects scrapped chains and unpublished checklists before insert', async () => {
  const input = { chain_id: id, template_version: 2, inspection_date: '2026-11-17' };
  const scrapped = fakeDatabase({ hse_chains: { id, status: 'scrapped' } });
  await assert.rejects(repository.createHSERepository(scrapped.database).createInspection(input), {
    code: 'INVALID_STATE',
  });
  assert.equal(
    scrapped.calls.some((call) => call.operation === 'insert'),
    false,
  );
  const draft = fakeDatabase({
    hse_chains: { id, status: 'active' },
    hse_chain_checklist_versions: { version: 2, state: 'draft' },
  });
  await assert.rejects(repository.createHSERepository(draft.database).createInspection(input), {
    code: 'INVALID_STATE',
  });
  assert.equal(
    draft.calls.some((call) => call.operation === 'insert'),
    false,
  );
});

test('signature insertion uses authenticated inspector identity on an owned Draft', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_inspections: { id, inspector_id: userId, status: 'draft' },
    hse_inspection_signatures: null,
  });
  await repository.createHSERepository(database).signAsInspector(id);
  assert.deepEqual(
    calls.find((call) => call.table === 'hse_inspection_signatures' && call.operation === 'insert')
      .payload,
    {
      inspection_id: id,
      signer_role: 'inspector',
      signed_by: userId,
    },
  );
});

test('Draft results and section comments save under inspection UUID with matching checklist version', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_inspections: { id, inspector_id: userId, status: 'draft', template_version: 1 },
    hse_inspection_signatures: null,
    hse_chain_checklist_items: { id, template_version: 1 },
    hse_chain_checklist_sections: { id, template_version: 1 },
  });
  const repo = repository.createHSERepository(database);
  await repo.saveInspectionResult({ inspectionId: id, itemId: id, result: 'Faulty' });
  await repo.saveInspectionComment({ inspectionId: id, sectionId: id, comments: 'Replace hook' });
  assert.deepEqual(
    calls.find(
      (call) => call.table === 'hse_chain_inspection_results' && call.operation === 'upsert',
    ).payload,
    {
      inspection_id: id,
      item_id: id,
      result: 'Faulty',
    },
  );
  assert.deepEqual(
    calls.find(
      (call) => call.table === 'hse_chain_inspection_comments' && call.operation === 'upsert',
    ).payload,
    {
      inspection_id: id,
      section_id: id,
      comments_corrective_actions: 'Replace hook',
    },
  );
});

test('signed Draft rejects further result edits before upsert', async () => {
  const { database, calls } = fakeDatabase({
    hse_chain_inspections: { id, inspector_id: userId, status: 'draft', template_version: 1 },
    hse_inspection_signatures: { signer_role: 'inspector' },
  });
  await assert.rejects(
    repository
      .createHSERepository(database)
      .saveInspectionResult({ inspectionId: id, itemId: id, result: 'OK' }),
    {
      code: 'IMMUTABLE_RECORD',
    },
  );
  assert.equal(
    calls.some((call) => call.operation === 'upsert'),
    false,
  );
});

function approvalDetails(status = 'pending_approval', result = 'Faulty', engineerSigner = null) {
  return {
    inspection: { id, inspector_id: id, status },
    checklist: { sections: [{ id, items: [{ id: 'checkpoint' }] }] },
    results: result ? [{ item_id: 'checkpoint', result }] : [],
    comments: [{ section_id: id, comments_corrective_actions: 'Replace hook' }],
    signatures: [
      { signer_role: 'inspector', signed_by: id },
      ...(engineerSigner ? [{ signer_role: 'hse_engineer', signed_by: engineerSigner }] : []),
    ],
  };
}

test('approval readiness separates Engineer signing from final approval and allows Faulty findings', () => {
  const pending = approvalDetails();
  assert.equal(approvalModel.approvalReadiness(pending, userId, true).canSign, true);
  assert.equal(approvalModel.approvalReadiness(pending, userId, true).canApprove, false);
  assert.equal(approvalModel.approvalReadiness(pending, userId, false).canSign, false);
  const signed = approvalDetails('pending_approval', 'Faulty', userId);
  assert.equal(approvalModel.approvalReadiness(signed, userId, true).canSign, false);
  assert.equal(approvalModel.approvalReadiness(signed, userId, true).canApprove, true);
  assert.equal(approvalModel.approvalReadiness(signed, id, true).canApprove, false);
  assert.equal(
    approvalModel.approvalReadiness(approvalDetails('approved', 'Faulty', userId), userId, true)
      .canApprove,
    false,
  );
});

test('approval readiness blocks incomplete results and missing inspector attestation', () => {
  const incomplete = approvalDetails('pending_approval', null);
  assert.equal(approvalModel.approvalReadiness(incomplete, userId, true).canSign, false);
  const unsigned = approvalDetails();
  unsigned.signatures = [];
  assert.equal(approvalModel.approvalReadiness(unsigned, userId, true).canSign, false);
});

test('supervisor cannot sign as Engineer even on a submitted inspection', async () => {
  const { database, calls } = fakeDatabase(
    { hse_chain_inspections: { id, status: 'pending_approval' } },
    'hse_supervisor',
  );
  await assert.rejects(repository.createHSERepository(database).signAsEngineer(id), {
    code: 'FORBIDDEN',
  });
  assert.equal(
    calls.some((call) => call.operation === 'insert'),
    false,
  );
});

test('Engineer signature uses authenticated identity and rejects a duplicate', async () => {
  const rows = {
    hse_chain_inspections: { id, inspector_id: id, status: 'pending_approval' },
    hse_inspection_signatures: [{ signer_role: 'inspector', signed_by: id }],
  };
  const { database, calls } = fakeDatabase(rows);
  await repository.createHSERepository(database).signAsEngineer(id);
  assert.deepEqual(
    calls.find((call) => call.table === 'hse_inspection_signatures' && call.operation === 'insert')
      .payload,
    {
      inspection_id: id,
      signer_role: 'hse_engineer',
      signed_by: userId,
    },
  );
  rows.hse_inspection_signatures.push({ signer_role: 'hse_engineer', signed_by: userId });
  await assert.rejects(repository.createHSERepository(database).signAsEngineer(id), {
    code: 'DUPLICATE_RECORD',
  });
  assert.equal(
    calls.filter(
      (call) => call.table === 'hse_inspection_signatures' && call.operation === 'insert',
    ).length,
    1,
  );
});

test('final approval invokes RPC only when the current Engineer signed', async () => {
  const rows = {
    hse_chain_inspections: { id, status: 'pending_approval' },
    hse_inspection_signatures: [{ signer_role: 'hse_engineer', signed_by: id }],
    rpc: { id, status: 'approved' },
  };
  const { database, calls } = fakeDatabase(rows);
  const repo = repository.createHSERepository(database);
  await assert.rejects(repo.approveInspection(id), { code: 'MISSING_SIGNATURE' });
  assert.equal(
    calls.some((call) => call.rpc),
    false,
  );
  rows.hse_inspection_signatures = [{ signer_role: 'hse_engineer', signed_by: userId }];
  await repo.approveInspection(id);
  assert.deepEqual(
    calls.find((call) => call.rpc),
    { rpc: 'hse_approve_chain_inspection', payload: { p_inspection_id: id } },
  );
  assert.equal(
    calls.some((call) => call.operation === 'update'),
    false,
  );
});

test('pending approval list filters by inspector and submission date without fetching results per row', async () => {
  const { database, calls } = fakeDatabase({ hse_chain_inspections: [], count: 3 });
  const repo = repository.createHSERepository(database);
  const filter = {
    status: 'pending_approval',
    inspectorId: userId,
    sortBy: 'submitted_at',
    offset: 20,
    limit: 20,
  };
  await repo.listInspections(filter);
  assert.equal(await repo.countInspections(filter), 3);
  assert.equal(
    calls.filter((call) => call.operation === 'eq' && call.column === 'inspector_id').length,
    2,
  );
  assert.ok(calls.some((call) => call.operation === 'order' && call.column === 'submitted_at'));
  assert.equal(
    calls.some((call) => call.table === 'hse_chain_inspection_results'),
    false,
  );
});

test('recovery interprets persisted signatures and approved state before retrying', () => {
  assert.equal(
    approvalModel.signRecovery(approvalDetails('pending_approval', 'OK', userId), userId),
    'signed',
  );
  assert.equal(
    approvalModel.signRecovery(approvalDetails('pending_approval', 'OK', id), userId),
    'other_signer',
  );
  assert.equal(approvalModel.signRecovery(approvalDetails(), userId), 'retry');
  assert.equal(
    approvalModel.signRecovery(approvalDetails('approved', 'OK', userId), userId),
    'state_changed',
  );
  assert.equal(
    approvalModel.approvalRecovery(approvalDetails('approved', 'Faulty', userId), userId, true),
    'approved',
  );
  assert.equal(
    approvalModel.approvalRecovery(
      approvalDetails('pending_approval', 'Faulty', userId),
      userId,
      true,
    ),
    'retry',
  );
  assert.equal(
    approvalModel.approvalRecovery(approvalDetails('pending_approval', 'Faulty', id), userId, true),
    'state_changed',
  );
});

test('reporting periods use Cairo calendar dates and reject impossible custom ranges', () => {
  assert.equal(dateRanges.cairoToday(new Date('2026-11-16T22:30:00Z')), '2026-11-17');
  assert.deepEqual(dateRanges.resolvePeriod('last7', {}, '2026-01-03'), {
    from: '2025-12-28',
    to: '2026-01-03',
  });
  assert.deepEqual(dateRanges.resolvePeriod('month', {}, '2026-11-17'), {
    from: '2026-11-01',
    to: '2026-11-17',
  });
  assert.equal(dateRanges.resolvePeriod('custom', { from: '2026-02-30', to: '2026-03-01' }), null);
  assert.equal(dateRanges.resolvePeriod('custom', { from: '2026-03-02', to: '2026-03-01' }), null);
  assert.equal(dateRanges.trendBucket('2026-01-01', 'week'), '2025-12-29');
});

test('reporting model counts checkpoint results separately from distinct Faulty inspections', () => {
  const second = '33333333-3333-4333-8333-333333333333';
  const data = {
    total: 2,
    inspectionLimit: 500,
    inspections: [
      {
        id,
        chain_id: id,
        chain_tag_snapshot: 'TAG-1',
        inspection_date: '2026-11-16',
        status: 'approved',
        template_version: 1,
      },
      {
        id: second,
        chain_id: second,
        chain_tag_snapshot: 'TAG-1',
        inspection_date: '2026-11-17',
        status: 'draft',
        template_version: 1,
      },
    ],
    results: [
      { inspection_id: id, item_id: 'a', result: 'Faulty' },
      { inspection_id: id, item_id: 'b', result: 'Faulty' },
      { inspection_id: second, item_id: 'a', result: 'OK' },
    ],
    checklistItemCounts: { 1: 2 },
  };
  const view = reportingModel.buildReportingView(data, 'day');
  assert.deepEqual(view.findings, {
    OK: 1,
    Faulty: 2,
    'N/A': 0,
    unanswered: 1,
    faultyInspections: 1,
  });
  assert.equal(
    view.trend.reduce((sum, point) => sum + point.inspections, 0),
    2,
  );
  assert.equal(
    view.trend.reduce((sum, point) => sum + point.faultyCheckpoints, 0),
    2,
  );
  assert.equal(view.status.approved, 1);
  assert.equal(view.status.draft, 1);
});

test('reporting data refuses to present a partial trend beyond its inspection limit', async () => {
  const { database, calls } = fakeDatabase({ counts: { hse_chain_inspections: 501 } });
  const data = await repository
    .createHSERepository(database)
    .getInspectionReportingData({ from: '2026-01-01', to: '2026-12-31' });
  assert.equal(data.total, 501);
  assert.equal(data.inspections, null);
  assert.equal(
    calls.some((call) => call.table === 'hse_chain_inspection_results'),
    false,
  );
});

test('reporting data retrieves complete bounded inspection, result, and checklist populations', async () => {
  const second = '33333333-3333-4333-8333-333333333333';
  const { database } = fakeDatabase({
    hse_chain_inspections: [
      { id, template_version: 1, inspection_date: '2026-11-16', status: 'approved' },
      { id: second, template_version: 1, inspection_date: '2026-11-17', status: 'draft' },
    ],
    hse_chain_inspection_results: [{ inspection_id: id, item_id: 'a', result: 'Faulty' }],
    hse_chain_checklist_items: [{ template_version: 1 }, { template_version: 1 }],
    counts: {
      hse_chain_inspections: 2,
      hse_chain_inspection_results: 1,
      hse_chain_checklist_items: 2,
    },
  });
  const data = await repository
    .createHSERepository(database)
    .getInspectionReportingData({ from: '2026-11-01', to: '2026-11-30' });
  assert.equal(data.inspections.length, 2);
  assert.equal(data.results.length, 1);
  assert.deepEqual(data.checklistItemCounts, { 1: 2 });
});

test('replacement report and per-chain inspection counts use physical UUIDs', async () => {
  const second = '33333333-3333-4333-8333-333333333333';
  const { database, calls } = fakeDatabase({
    hse_chains: [{ id: second, tag_no: 'TAG-1', replaces_chain_id: id }],
    hse_chain_inspections: [{ chain_id: id }, { chain_id: second }, { chain_id: second }],
    counts: { hse_chain_inspections: 3 },
  });
  const repo = repository.createHSERepository(database);
  await repo.listChains({ replacedOnly: true, limit: 20 });
  await repo.listChains({ chainId: second, limit: 20 });
  assert.ok(calls.some((call) => call.operation === 'not' && call.column === 'replaces_chain_id'));
  assert.ok(
    calls.some((call) => call.operation === 'eq' && call.column === 'id' && call.value === second),
  );
  assert.deepEqual(await repo.countInspectionsByChain([id, second]), { [id]: 1, [second]: 2 });
});

test('CSV export escapes quotes, line breaks, Arabic, and spreadsheet formulas', () => {
  const csv = exportCsv.csvDocument(
    ['Name', 'Note'],
    [
      ['جنزير', 'A,"B"\nC'],
      ['=SUM(1,1)', '  +2'],
      ['@cmd', '-1'],
    ],
  );
  assert.ok(csv.startsWith('\uFEFF"Name","Note"\r\n'));
  assert.ok(csv.includes('"A,""B""\nC"'));
  assert.ok(csv.includes('"\'=SUM(1,1)"'));
  assert.ok(csv.includes('"\'  +2"'));
  assert.ok(csv.includes('"\'@cmd","\'-1"'));
});

test('HSE reports navigation is available to both HSE roles while approvals stay Engineer-only', () => {
  assert.equal(navigation.getHSEPage('/hse/reports')?.id, 'reports');
  assert.equal(navigation.hsePages.find((page) => page.id === 'reports').engineerOnly, undefined);
  assert.equal(navigation.hsePages.find((page) => page.id === 'approvals').engineerOnly, true);
});

test('finding totals become unavailable if result rows exceed version checkpoint population', () => {
  const data = {
    total: 1,
    inspectionLimit: 500,
    inspections: [{ id, template_version: 1, status: 'draft', inspection_date: '2026-11-17' }],
    results: [
      { inspection_id: id, result: 'OK' },
      { inspection_id: id, result: 'Faulty' },
    ],
    checklistItemCounts: { 1: 1 },
  };
  assert.equal(reportingModel.buildReportingView(data, 'day').findings, null);
});

test('generic editing eligibility fails closed for every role, lifecycle and identity mismatch', () => {
  const template = { id, is_active: true };
  const version = {
    id: userId,
    template_id: id,
    state: 'draft',
    legacy_chain_version: null,
    version_number: 1,
  };
  const details = {
    template_id: id,
    version_id: userId,
    state: 'draft',
    legacy_chain_version: null,
    is_active: true,
    version_number: 1,
  };
  const allowed = (role = 'hse_engineer', t = template, v = version, d = details) =>
    checklistModel.canEditGenericChecklist(role, t, v, d);
  assert.equal(allowed(), true);
  for (const role of ['hse_supervisor', null, undefined])
    assert.equal(checklistModel.canEditGenericChecklist(role, template, version, details), false);
  for (const state of ['published', 'archived', undefined, null]) {
    assert.equal(allowed('hse_engineer', template, { ...version, state }), false);
    assert.equal(allowed('hse_engineer', template, version, { ...details, state }), false);
  }
  for (const legacy_chain_version of [1, 2, undefined]) {
    assert.equal(allowed('hse_engineer', template, { ...version, legacy_chain_version }), false);
    assert.equal(
      allowed('hse_engineer', template, version, { ...details, legacy_chain_version }),
      false,
    );
  }
  for (const is_active of [false, undefined, null]) {
    assert.equal(allowed('hse_engineer', { ...template, is_active }), false);
    assert.equal(allowed('hse_engineer', template, version, { ...details, is_active }), false);
  }
  for (const value of [null, undefined]) {
    assert.equal(
      checklistModel.canEditGenericChecklist('hse_engineer', value, version, details),
      false,
    );
    assert.equal(
      checklistModel.canEditGenericChecklist('hse_engineer', template, value, details),
      false,
    );
    assert.equal(
      checklistModel.canEditGenericChecklist('hse_engineer', template, version, value),
      false,
    );
  }
  assert.equal(allowed('hse_engineer', template, { ...version, template_id: userId }), false);
  assert.equal(
    allowed('hse_engineer', template, version, { ...details, template_id: userId }),
    false,
  );
  assert.equal(allowed('hse_engineer', template, version, { ...details, version_id: id }), false);
  assert.equal(
    allowed('hse_engineer', template, version, { ...details, version_number: 2 }),
    false,
  );
});

test('version publication shares strict native Draft eligibility and cloning enforces verified source rules', () => {
  const template = { id, is_active: true };
  const source = {
    id: userId,
    template_id: id,
    state: 'published',
    legacy_chain_version: null,
    version_number: 2,
  };
  const details = {
    template_id: id,
    version_id: userId,
    state: 'published',
    legacy_chain_version: null,
    is_active: true,
    version_number: 2,
  };
  const create = (role = 'hse_engineer', t = template, v = source, d = details, versions = [v]) =>
    checklistModel.canCreateGenericChecklistVersion(role, t, v, d, versions);
  assert.equal(create(), true);
  assert.equal(
    create(
      'hse_engineer',
      template,
      { ...source, state: 'archived' },
      { ...details, state: 'archived' },
    ),
    true,
  );
  assert.equal(
    create(
      'hse_engineer',
      template,
      { ...source, legacy_chain_version: 1 },
      { ...details, legacy_chain_version: 1 },
    ),
    true,
  );
  assert.equal(
    create('hse_engineer', template, { ...source, state: 'draft' }, { ...details, state: 'draft' }),
    false,
  );
  assert.equal(create('hse_supervisor'), false);
  assert.equal(create(null), false);
  assert.equal(create('hse_engineer', { ...template, is_active: false }), false);
  assert.equal(create('hse_engineer', template, source, { ...details, is_active: false }), false);
  assert.equal(create('hse_engineer', template, source, details, []), false);
  assert.equal(
    checklistModel.canCreateGenericChecklistVersion(
      'hse_engineer',
      template,
      source,
      details,
      undefined,
    ),
    false,
  );
  assert.equal(
    create('hse_engineer', template, source, details, [
      source,
      { ...source, id, state: 'draft', legacy_chain_version: 2 },
    ]),
    false,
  );
  assert.equal(
    create('hse_engineer', template, source, details, [
      source,
      { ...source, id, template_id: userId, state: 'draft' },
    ]),
    true,
  );
  for (const legacy_chain_version of [undefined, -1, 0, NaN])
    assert.equal(
      create(
        'hse_engineer',
        template,
        { ...source, legacy_chain_version },
        { ...details, legacy_chain_version },
      ),
      false,
    );
  assert.equal(
    create('hse_engineer', template, source, { ...details, legacy_chain_version: 1 }),
    false,
  );
  assert.equal(create('hse_engineer', template, { ...source, template_id: userId }), false);
  assert.equal(
    create('hse_engineer', template, source, { ...details, template_id: userId }),
    false,
  );
  assert.equal(create('hse_engineer', template, source, { ...details, version_id: id }), false);
  assert.equal(create('hse_engineer', template, source, { ...details, state: 'archived' }), false);
  assert.equal(
    create(
      'hse_engineer',
      template,
      { ...source, version_number: undefined },
      { ...details, version_number: undefined },
    ),
    false,
  );
  const draft = { ...source, state: 'draft' };
  const draftDetails = { ...details, state: 'draft' };
  assert.equal(
    checklistModel.canPublishGenericChecklist('hse_engineer', template, draft, draftDetails),
    true,
  );
  for (const state of ['published', 'archived'])
    assert.equal(
      checklistModel.canPublishGenericChecklist(
        'hse_engineer',
        template,
        { ...draft, state },
        { ...draftDetails, state },
      ),
      false,
    );
  assert.equal(
    checklistModel.canPublishGenericChecklist(
      'hse_engineer',
      template,
      { ...draft, legacy_chain_version: 2 },
      { ...draftDetails, legacy_chain_version: 2 },
    ),
    false,
  );
  assert.equal(
    checklistModel.canPublishGenericChecklist('hse_supervisor', template, draft, draftDetails),
    false,
  );
  assert.equal(
    checklistModel.canPublishGenericChecklist(null, template, draft, draftDetails),
    false,
  );
  assert.equal(
    checklistModel.canPublishGenericChecklist(
      'hse_engineer',
      { ...template, is_active: false },
      draft,
      draftDetails,
    ),
    false,
  );
});

test('adjacent ordering produces complete UUID sequences without changing source identity or fields', () => {
  const thirdId = '33333333-3333-4333-8333-333333333333';
  const entries = [
    { id, sort_order: 1 },
    { id: userId, sort_order: 3 },
    { id: thirdId, sort_order: 7 },
  ];
  const original = structuredClone(entries);
  assert.deepEqual(checklistModel.moveChecklistId(entries, thirdId, -1), [id, thirdId, userId]);
  assert.deepEqual(checklistModel.moveChecklistId(entries, id, 1), [userId, id, thirdId]);
  assert.deepEqual(checklistModel.moveChecklistId(entries, userId, -1), [userId, id, thirdId]);
  assert.deepEqual(checklistModel.moveChecklistId(entries, userId, 1), [id, thirdId, userId]);
  assert.equal(checklistModel.moveChecklistId(entries, id, -1), null);
  assert.equal(checklistModel.moveChecklistId(entries, thirdId, 1), null);
  assert.equal(checklistModel.moveChecklistId([entries[0]], id, 1), null);
  assert.deepEqual(entries, original);
});

test('ordering rejects missing, malformed and repeated UUIDs and invalid directions', () => {
  const entries = [{ id }, { id: userId }];
  for (const attempt of [
    () => checklistModel.moveChecklistId(entries, 'missing', 1),
    () => checklistModel.moveChecklistId(entries, id, 0),
    () => checklistModel.moveChecklistId([{ id }, { id }], id, 1),
    () => checklistModel.moveChecklistId([{ id: 'bad-id' }, { id }], id, -1),
  ])
    assert.throws(attempt, (error) => error.code === 'INVALID_INPUT');
  assert.throws(
    () => checklistModel.moveChecklistId([{ id }], userId, 1),
    (error) => error.code === 'NOT_FOUND',
  );
  assert.throws(
    () => checklistModel.moveChecklistId([], id, 1),
    (error) => error.code === 'NOT_FOUND',
  );
  const mixedCaseId = 'abcdefab-cdef-4abc-8abc-abcdefabcdef';
  assert.throws(
    () =>
      checklistModel.moveChecklistId(
        [{ id: mixedCaseId }, { id: mixedCaseId.toUpperCase() }],
        mixedCaseId,
        1,
      ),
    (error) => error.code === 'INVALID_INPUT',
  );
});

test('order comparisons detect gaps and stale collection changes while ignoring unrelated text edits', () => {
  const entries = [
    { id, sort_order: 1, name_en: 'Before' },
    { id: userId, sort_order: 2 },
  ];
  assert.equal(checklistModel.hasChecklistOrderGaps(entries), false);
  assert.equal(checklistModel.hasChecklistOrderGaps([]), false);
  assert.equal(checklistModel.hasChecklistOrderGaps([{ id, sort_order: 3 }]), true);
  assert.equal(
    checklistModel.hasChecklistOrderGaps([
      { id, sort_order: 1 },
      { id: userId, sort_order: 3 },
    ]),
    true,
  );
  assert.equal(checklistModel.sameChecklistOrder(entries, structuredClone(entries)), true);
  assert.equal(
    checklistModel.sameChecklistOrder(entries, [{ ...entries[0], name_en: 'After' }, entries[1]]),
    true,
  );
  assert.equal(checklistModel.sameChecklistOrder(entries, [...entries].reverse()), false);
  assert.equal(checklistModel.sameChecklistOrder(entries, entries.slice(1)), false);
  assert.equal(
    checklistModel.sameChecklistOrder(entries, [{ ...entries[0], sort_order: 2 }, entries[1]]),
    false,
  );
});

test('equipment type fields reuse verified limits and required/code validation', () => {
  assert.equal(
    equipmentTypeModel.equipmentTypeFieldError('name_en', '   '),
    'checklistCreate.required',
  );
  assert.equal(
    equipmentTypeModel.equipmentTypeFieldError('code', 'A_type'),
    'checklistCreate.codeFormat',
  );
  assert.equal(
    equipmentTypeModel.equipmentTypeFieldError('code', 'a'),
    'checklistCreate.codeFormat',
  );
  assert.equal(equipmentTypeModel.equipmentTypeFieldError('code', 'valid_type'), null);
  assert.equal(
    equipmentTypeModel.equipmentTypeFieldError('name_ar', 'a'.repeat(201)),
    'checklistCreate.nameLength',
  );
  assert.equal(
    equipmentTypeModel.equipmentTypeFieldError('description_en', 'a'.repeat(4001)),
    'checklistCreate.descriptionLength',
  );
  assert.equal(equipmentTypeModel.equipmentTypeFieldError('description_ar', ''), null);
  assert.equal(
    equipmentTypeModel.equipmentTypeFieldError(
      'name_en',
      String.fromCodePoint(0x1f6e0).repeat(200),
    ),
    null,
  );
});

test('equipment type metadata patches preserve identity and detect concurrent record changes', () => {
  const record = {
    id,
    code: 'lifting_beam',
    name_en: 'Beam',
    name_ar: 'Name',
    description_en: null,
    description_ar: 'Description',
    is_active: true,
    updated_at: '2026-12-03T10:00:00Z',
  };
  const fields = {
    ...equipmentTypeModel.equipmentTypeValues(record),
    code: 'tampered',
    name_en: '  New beam  ',
    description_en: '   ',
  };
  assert.deepEqual(equipmentTypeModel.equipmentTypePatch(fields, record), { name_en: 'New beam' });
  assert.deepEqual(
    equipmentTypeModel.equipmentTypePatch(equipmentTypeModel.equipmentTypeValues(record), record),
    {},
  );
  assert.deepEqual(equipmentTypeModel.equipmentTypeCreateInput(fields), {
    code: 'tampered',
    name_en: 'New beam',
    name_ar: 'Name',
    description_en: null,
    description_ar: 'Description',
    is_active: true,
  });
  assert.equal(equipmentTypeModel.sameEquipmentType(record, { ...record }), true);
  for (const change of [
    { updated_at: 'later' },
    { name_en: 'Remote beam' },
    { description_ar: null },
    { is_active: false },
    { id: userId },
    { code: 'different' },
  ])
    assert.equal(equipmentTypeModel.sameEquipmentType(record, { ...record, ...change }), false);
});

test('equipment type local search matches code and names without mutating the list', () => {
  const rows = [
    { code: 'lifting_beam', name_en: 'Lifting beam', name_ar: '\u0639\u0627\u0631\u0636\u0629' },
    { code: 'rope', name_en: 'Rope', name_ar: 'Other' },
  ];
  assert.deepEqual(equipmentTypeModel.filterEquipmentTypes(rows, '  LIFTING_BEAM '), [rows[0]]);
  assert.deepEqual(
    equipmentTypeModel.filterEquipmentTypes(rows, '\u0639\u0627\u0631\u0636\u0629'),
    [rows[0]],
  );
  assert.deepEqual(equipmentTypeModel.filterEquipmentTypes(rows, ' beam '), [rows[0]]);
  assert.deepEqual(equipmentTypeModel.filterEquipmentTypes(rows, 'missing'), []);
  assert.deepEqual(equipmentTypeModel.filterEquipmentTypes(rows, '  '), rows);
  assert.equal(rows.length, 2);
});

test('equipment type navigation is HSE-member accessible and stays separate from inventory', () => {
  const page = navigation.getHSEPage('/hse/equipment-types');
  assert.equal(page?.id, 'equipmentTypes');
  assert.equal(page?.engineerOnly, undefined);
  assert.equal(page?.to, '/hse/equipment-types');
  assert.equal(navigation.getHSEPage('/hse/equipment-types-other'), undefined);
  assert.equal(navigation.getHSEPage('/hse/chains')?.id, 'chains');
});
