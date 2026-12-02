import React, { createContext, useContext, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query';
import type { HSERole } from '../../../src/features/auth/hseMembership';
import type { HSEChecklistRepository } from '../../../src/services/hse/checklistRepository';
import type {
  HSEChecklistLibraryFilter,
  HSEChecklistVersionDetails,
} from '../../../src/domain/hseChecklist';
import { HSEError, type HSEErrorCode } from '../../../src/services/hse/errors';
import { hseKeys } from '../../../src/features/hse/queryKeys';
import * as hooks from '../../../src/features/hse/checklist/checklistQueries';

const ids = {
  template: '11111111-1111-4111-8111-111111111111',
  version: '22222222-2222-4222-8222-222222222222',
  section: '33333333-3333-4333-8333-333333333333',
  item: '44444444-4444-4444-8444-444444444444',
  type: '55555555-5555-4555-8555-555555555555',
  assignment: '66666666-6666-4666-8666-666666666666',
  otherTemplate: '77777777-7777-4777-8777-777777777777',
  otherVersion: '88888888-8888-4888-8888-888888888888',
  otherType: '99999999-9999-4999-8999-999999999999',
  oldVersion: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};
const timestamp = '2026-12-02T10:00:00Z';
const template = {
  id: ids.template,
  code: 'checklist',
  name_en: 'Checklist',
  name_ar: 'فحص',
  description_en: null,
  description_ar: null,
  is_active: true,
  created_by: null,
  created_at: timestamp,
  updated_at: timestamp,
};
const version = {
  id: ids.version,
  template_id: ids.template,
  version_number: 3,
  state: 'draft' as const,
  created_by: null,
  created_at: timestamp,
  published_by: null,
  published_at: null,
  legacy_chain_version: null,
};
const section = {
  id: ids.section,
  version_id: ids.version,
  section_key: 'condition',
  name_en: 'Condition',
  name_ar: 'الحالة',
  description_en: null,
  description_ar: null,
  sort_order: 1,
  created_at: timestamp,
};
const item = {
  id: ids.item,
  version_id: ids.version,
  section_id: ids.section,
  check_text_en: 'Check',
  check_text_ar: null,
  description_en: null,
  description_ar: null,
  sort_order: 1,
  created_at: timestamp,
};
const details: HSEChecklistVersionDetails = {
  template_id: ids.template,
  template_code: template.code,
  name_en: template.name_en,
  name_ar: template.name_ar,
  version_id: ids.version,
  version_number: 3,
  state: 'draft',
  is_active: true,
  legacy_chain_version: null,
  sections: [
    {
      id: ids.section,
      section_key: section.section_key,
      name_en: section.name_en,
      name_ar: section.name_ar,
      description_en: null,
      description_ar: null,
      sort_order: 1,
      items: [
        {
          id: ids.item,
          check_text_en: 'Check',
          check_text_ar: null,
          description_en: null,
          description_ar: null,
          sort_order: 1,
        },
      ],
    },
  ],
};
const equipmentType = { ...template, id: ids.type, code: 'future_sling' };
const assignment = {
  id: ids.assignment,
  equipment_type_id: ids.type,
  checklist_template_id: ids.template,
  is_active: true,
  is_default: false,
  created_by: ids.template,
  created_at: timestamp,
  updated_at: timestamp,
};
const calls: { method: string; args: unknown[] }[] = [];
const failures = new Map<string, HSEError>();
const held = new Map<string, { promise: Promise<void>; resolve: () => void }>();

async function respond<T>(method: string, args: unknown[], value: T): Promise<T> {
  calls.push({ method, args });
  await held.get(method)?.promise;
  const failure = failures.get(method);
  if (failure) throw failure;
  return value;
}

// Only these two exports replace production modules in this test page.
export const hseChecklistRepository: HSEChecklistRepository = {
  listChecklistTemplates: (filter) => respond('listChecklistTemplates', [filter], []),
  getChecklistTemplate: (id) => respond('getChecklistTemplate', [id], null),
  listChecklistVersions: (id) => respond('listChecklistVersions', [id], []),
  getChecklistVersionDetails: (id) =>
    respond('getChecklistVersionDetails', [id], { ...details, version_id: id }),
  createChecklist: (input) =>
    respond('createChecklist', [input], { template_id: ids.template, version_id: ids.version }),
  updateChecklistTemplate: (id, input) =>
    respond('updateChecklistTemplate', [id, input], { ...template, id, ...input }),
  publishChecklistVersion: (id) =>
    respond('publishChecklistVersion', [id], {
      ...version,
      id,
      state: 'published',
      published_at: timestamp,
      published_by: ids.template,
    }),
  createChecklistVersion: (input) => respond('createChecklistVersion', [input], ids.version),
  duplicateChecklist: (input) =>
    respond('duplicateChecklist', [input], { template_id: ids.template, version_id: ids.version }),
  createChecklistSection: (input) =>
    respond('createChecklistSection', [input], { ...section, ...input }),
  updateChecklistSection: (id, input) =>
    respond('updateChecklistSection', [id, input], { ...section, id, ...input }),
  deleteChecklistSection: (id) => respond('deleteChecklistSection', [id], undefined),
  reorderChecklistSections: (input) => respond('reorderChecklistSections', [input], undefined),
  createChecklistItem: (input) => respond('createChecklistItem', [input], { ...item, ...input }),
  updateChecklistItem: (id, input) =>
    respond('updateChecklistItem', [id, input], { ...item, id, ...input }),
  deleteChecklistItem: (id) => respond('deleteChecklistItem', [id], undefined),
  reorderChecklistItems: (input) => respond('reorderChecklistItems', [input], undefined),
  listEquipmentTypes: (active) => respond('listEquipmentTypes', [active], []),
  getEquipmentType: (id) => respond('getEquipmentType', [id], null),
  createEquipmentType: (input) =>
    respond('createEquipmentType', [input], { ...equipmentType, ...input }),
  updateEquipmentType: (id, input) =>
    respond('updateEquipmentType', [id, input], { ...equipmentType, id, ...input }),
  listChecklistAssignments: (filter) => respond('listChecklistAssignments', [filter], []),
  assignChecklistToEquipmentType: (input) =>
    respond('assignChecklistToEquipmentType', [input], ids.assignment),
  setDefaultChecklistAssignment: (input) =>
    respond('setDefaultChecklistAssignment', [input], undefined),
  deactivateChecklistAssignment: (input) =>
    respond('deactivateChecklistAssignment', [input], undefined),
  getEligibleChecklists: (id) => respond('getEligibleChecklists', [id], []),
  validateChecklistSelection: (input) => respond('validateChecklistSelection', [input], false),
};

interface AuthState {
  user: { id: string } | null;
  hseRole: HSERole | null;
  loading: boolean;
}
const signedOut: AuthState = { user: null, hseRole: null, loading: false };
const AuthContext = createContext(signedOut);
export function useAuth() {
  return useContext(AuthContext);
}

interface Config {
  auth: AuthState;
  enabled: boolean;
  templateId: string | null;
  versionId: string | null;
  typeId: string | null;
  filter: HSEChecklistLibraryFilter;
}
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

function useTestHooks(config: Config) {
  return {
    queries: {
      templates: hooks.useHSEChecklistTemplates(config.filter, config.enabled),
      template: hooks.useHSEChecklistTemplate(config.templateId, config.enabled),
      versions: hooks.useHSEGenericChecklistVersions(config.templateId, config.enabled),
      version: hooks.useHSEGenericChecklistVersion(config.versionId, config.enabled),
      types: hooks.useHSEEquipmentTypes(config.filter.active, config.enabled),
      type: hooks.useHSEEquipmentType(config.typeId, config.enabled),
      assignments: hooks.useHSEChecklistAssignments(
        { equipment_type_id: config.typeId ?? undefined, active: config.filter.active },
        config.enabled,
      ),
      eligible: hooks.useHSEEligibleChecklists(config.typeId, config.enabled),
    },
    templates: hooks.useHSEChecklistTemplateActions(),
    versions: hooks.useHSEChecklistVersionActions(),
    sections: hooks.useHSEChecklistSectionActions(),
    items: hooks.useHSEChecklistItemActions(),
    types: hooks.useHSEEquipmentTypeActions(),
    assignments: hooks.useHSEChecklistAssignmentActions(),
    validation: hooks.useHSEChecklistSelectionValidation(),
  };
}
let current: ReturnType<typeof useTestHooks>;
const seeded = new Map<string, QueryKey>();
function seedCache() {
  const entries: [string, QueryKey, unknown][] = [
    ['library', hseKeys.genericChecklistList(), []],
    ['filteredLibrary', hseKeys.genericChecklistList({ active: false }), []],
    ['template', hseKeys.genericChecklistTemplate(ids.template), template],
    [
      'otherTemplate',
      hseKeys.genericChecklistTemplate(ids.otherTemplate),
      { ...template, id: ids.otherTemplate },
    ],
    ['versions', hseKeys.genericChecklistVersions(ids.template), [version]],
    ['otherVersions', hseKeys.genericChecklistVersions(ids.otherTemplate), []],
    ['version', hseKeys.genericChecklistVersion(ids.version), details],
    [
      'oldVersion',
      hseKeys.genericChecklistVersion(ids.oldVersion),
      { ...details, version_id: ids.oldVersion, sections: [], state: 'published' },
    ],
    [
      'otherVersion',
      hseKeys.genericChecklistVersion(ids.otherVersion),
      { ...details, template_id: ids.otherTemplate, version_id: ids.otherVersion, sections: [] },
    ],
    ['types', hseKeys.genericEquipmentTypeList(), []],
    ['activeTypes', hseKeys.genericEquipmentTypeList(true), []],
    ['inactiveTypes', hseKeys.genericEquipmentTypeList(false), []],
    ['type', hseKeys.genericEquipmentType(ids.type), equipmentType],
    [
      'otherType',
      hseKeys.genericEquipmentType(ids.otherType),
      { ...equipmentType, id: ids.otherType },
    ],
    ['assignments', hseKeys.genericAssignmentList({ equipment_type_id: ids.type }), [assignment]],
    ['otherAssignments', hseKeys.genericAssignmentList({ equipment_type_id: ids.otherType }), []],
    ['eligible', hseKeys.genericEligibleChecklist(ids.type), []],
    ['otherEligible', hseKeys.genericEligibleChecklist(ids.otherType), []],
    ['legacyChecklist', hseKeys.checklistVersion(1), {}],
    ['chains', hseKeys.chainList({}), []],
    ['inspections', hseKeys.inspectionList({}), []],
    ['reports', hseKeys.reporting({}), {}],
    ['maintenance', ['equipment'], []],
  ];
  for (const [label, key, value] of entries) {
    seeded.set(label, key);
    client.setQueryData(key, value);
  }
}

const controls = {
  ids,
  keys: hseKeys,
  client,
  calls,
  failures,
  section,
  item,
  createInput: { code: 'checklist', name_en: 'Checklist', name_ar: 'فحص' },
  configure: (_config: Partial<Config>): void => {
    throw new Error('Harness has not mounted');
  },
  get current() {
    return current;
  },
  seedCache,
  invalidated: () =>
    [...seeded]
      .filter(([, key]) => client.getQueryState(key)?.isInvalidated)
      .map(([label]) => label)
      .sort(),
  fail(method: string, code: HSEErrorCode = 'FORBIDDEN') {
    failures.set(method, new HSEError(code));
  },
  hold(method: string) {
    let release = () => {};
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    held.set(method, { promise, resolve: release });
  },
  release(method: string) {
    held.get(method)?.resolve();
    held.delete(method);
  },
};
declare global {
  interface Window {
    hseQueryTest: typeof controls;
  }
}
window.hseQueryTest = controls;

function Harness({ config }: { config: Config }) {
  current = useTestHooks(config);
  return <output data-testid="query-harness">{current.queries.templates.status}</output>;
}
function Root() {
  const [config, setConfig] = useState<Config>({
    auth: signedOut,
    enabled: true,
    templateId: ids.template,
    versionId: ids.version,
    typeId: ids.type,
    filter: {},
  });
  controls.configure = (next) => setConfig((previous) => ({ ...previous, ...next }));
  return (
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={config.auth}>
        <Harness config={config} />
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
const root = document.getElementById('root');
if (!root) throw new Error('Missing query test root');
createRoot(root).render(<Root />);
