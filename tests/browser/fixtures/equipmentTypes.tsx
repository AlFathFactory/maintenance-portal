import React, { type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { EquipmentTypesPage } from '../../../src/features/hse/equipmentTypes/EquipmentTypesPage';
import { ChecklistDetailsPage } from '../../../src/features/hse/checklist/ChecklistDetailsPage';
import { HSEShell } from '../../../src/app/HSEShell';
import { RequireHSE } from '../../../src/features/auth/RequireHSE';
import { ToastProvider } from '../../../src/shared/ui/ToastProvider';
import type { HSERole } from '../../../src/features/auth/hseMembership';
import type {
  HSEEquipmentType,
  HSEEquipmentTypeCreateInput,
  HSEEquipmentTypeUpdateInput,
  HSEEquipmentTypeListItem,
  HSEChecklistAssignment,
  HSEChecklistAssignmentFilter,
  HSEChecklistTemplate,
  HSEEligibleChecklist,
  HSEDefaultChecklistInput,
  HSEDeactivateAssignmentInput,
  HSEChecklistLibraryFilter,
  HSEChecklistLibraryItem,
  HSEChecklistAssignmentInput,
  HSEChecklistVersion,
  HSEChecklistVersionDetails,
} from '../../../src/domain/hseChecklist';
import { HSEError, type HSEErrorCode } from '../../../src/services/hse/errors';
import '../../../src/i18n';
import '../../../src/styles/globals.css';
import '../../../src/app/AppShell.css';
import '../../../src/features/hse/hse.css';
import '../../../src/shared/styles/buttons.css';
import '../../../src/shared/styles/components.css';
import '../../../src/shared/styles/modal.css';
import '../../../src/shared/styles/forms.css';

const options = new URLSearchParams(location.search);
const role: HSERole | null =
  options.get('role') === 'anonymous'
    ? null
    : options.get('role') === 'supervisor'
      ? 'hse_supervisor'
      : 'hse_engineer';
let auth = { user: role ? { id: 'member', email: 'hse@example.test' } : null, hseRole: role };
const listeners = new Set<() => void>();
export function AuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
export function useAuth() {
  return {
    ...React.useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      () => auth,
    ),
    isAdmin: false,
    error: null,
    loading: false,
    signOut: async () => {},
  };
}

const ids = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
];
const timestamp = '2026-12-03T10:00:00Z';
let revision = 0;
let rows: HSEEquipmentType[] = [
  {
    id: ids[0],
    code: 'lifting_beam',
    name_en: 'Lifting beam',
    name_ar: 'عارضة الرفع',
    description_en: 'Custom category description.',
    description_ar: 'وصف فئة معدات مخصص.',
    is_active: true,
    created_by: null,
    created_at: timestamp,
    updated_at: timestamp,
  },
  {
    id: ids[1],
    code: 'wire_rope',
    name_en: 'Wire rope',
    name_ar: 'حبل سلكي',
    description_en: null,
    description_ar: null,
    is_active: false,
    created_by: null,
    created_at: timestamp,
    updated_at: timestamp,
  },
  {
    id: ids[2],
    code: 'textile_sling',
    name_en: 'Textile sling',
    name_ar: 'حزام نسيجي',
    description_en: null,
    description_ar: null,
    is_active: true,
    created_by: null,
    created_at: timestamp,
    updated_at: timestamp,
  },
];
if (options.get('mode') === 'empty') rows = [];
if (options.get('mode') === 'long') {
  rows[0].name_en = 'VeryLongEquipmentTypeName'.repeat(15);
  rows[0].name_ar = 'نوعمعداتطويل'.repeat(15);
  rows[0].description_en = 'Long category description. '.repeat(40);
  rows[0].description_ar = 'وصف طويل لفئة المعدات. '.repeat(40);
}
type Method =
  | 'list'
  | 'details'
  | 'create'
  | 'update'
  | 'assignments'
  | 'eligible'
  | 'template'
  | 'default'
  | 'deactivate'
  | 'library'
  | 'versions'
  | 'assign';
const calls: { method: Method; args: unknown[] }[] = [];
const failures = new Map<Method, HSEErrorCode>();
const holds = new Map<Method, { promise: Promise<void>; release(): void }>();
const assignmentCounts = new Map([[ids[0], 2]]);
function hold(method: Method) {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  holds.set(method, { promise, release });
}
if (options.get('mode') === 'loading') hold('list');
if (options.get('mode') === 'error') failures.set('list', 'NETWORK_ERROR');
if (options.get('mode') === 'forbidden') failures.set('list', 'FORBIDDEN');
if (options.get('mode') === 'expired') failures.set('list', 'UNAUTHORIZED');
async function respond(method: Method, args: unknown[]) {
  calls.push({ method, args });
  await holds.get(method)?.promise;
  const failure = failures.get(method);
  if (failure) throw new HSEError(failure, { cause: { message: 'sensitive database diagnostic' } });
}

const templateIds = [
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
];
const templates: HSEChecklistTemplate[] = templateIds.map((id, index) => ({
  id,
  code: `checklist_${index + 1}`,
  name_en: ['Routine Inspection', 'Detailed Safety Inspection', 'Previous Inspection Template'][
    index
  ],
  name_ar: ['الفحص الدوري', 'فحص السلامة التفصيلي', 'قائمة الفحص السابقة'][index],
  description_en: null,
  description_ar: null,
  is_active: index !== 2,
  created_by: null,
  created_at: timestamp,
  updated_at: timestamp,
}));
const assignments: HSEChecklistAssignment[] = templateIds.map((checklist_template_id, index) => ({
  id: `66666666-6666-4666-8666-${String(index + 1).padStart(12, '0')}`,
  equipment_type_id: ids[0],
  checklist_template_id,
  is_active: index !== 2,
  is_default: index === 0,
  created_by: 'member',
  created_at: timestamp,
  updated_at: timestamp,
}));
if (options.get('mode') === 'assignmentsEmpty') assignments.length = 0;
if (options.get('mode') === 'assignmentsLoading') hold('assignments');
if (options.get('mode') === 'assignmentsError') failures.set('assignments', 'NETWORK_ERROR');
if (options.get('mode') === 'assignmentsForbidden') failures.set('assignments', 'FORBIDDEN');
if (options.get('mode') === 'assignmentsLong') {
  templates[0].name_en = 'VeryLongChecklistName'.repeat(20);
  templates[0].name_ar = 'اسملقائمةفحصطويل'.repeat(20);
}
if (options.get('mode') === 'assignmentsPaged') {
  for (let index = 3; index < 22; index++) {
    const templateId = crypto.randomUUID();
    templates.push({ ...templates[0], id: templateId, code: `checklist_${index + 1}` });
    assignments.push({
      ...assignments[0],
      id: crypto.randomUUID(),
      checklist_template_id: templateId,
      is_default: false,
      is_active: false,
    });
  }
}
const publishedVersions = new Map(templates.map((template) => [template.id, 3]));
const candidateId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const draftId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const inactiveId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
templates.push(
  {
    ...templates[0],
    id: candidateId,
    code: 'monthly_safety',
    name_en: 'Monthly Safety Review',
    name_ar: 'مراجعة السلامة الشهرية',
  },
  {
    ...templates[0],
    id: draftId,
    code: 'draft_only',
    name_en: 'Draft Only Checklist',
    name_ar: 'قائمة مسودة فقط',
  },
  {
    ...templates[0],
    id: inactiveId,
    code: 'retired_checklist',
    name_en: 'Retired Published Checklist',
    name_ar: 'قائمة منشورة غير نشطة',
    is_active: false,
  },
);
publishedVersions.set(candidateId, 2);
publishedVersions.set(inactiveId, 1);
for (let index = 1; index <= 14; index++) {
  const id = `88888888-8888-4888-8888-${String(index).padStart(12, '0')}`;
  templates.push({
    ...templates[0],
    id,
    code: `available_${index}`,
    name_en: `Available Checklist ${String(index).padStart(2, '0')}`,
    name_ar: `قائمة متاحة ${index}`,
  });
  publishedVersions.set(id, 1);
}
if (options.get('mode') === 'candidatesEmpty') templates.length = 0;
if (options.get('mode') === 'candidatesDraftOnly')
  templates.splice(
    0,
    templates.length,
    templates.find((row) => row.id === draftId)!,
  );
if (options.get('mode') === 'inactiveAssignment') templates[2].is_active = true;
if (options.get('mode') === 'candidatesLoading') hold('library');
if (options.get('mode') === 'candidatesError') failures.set('library', 'NETWORK_ERROR');
if (options.get('mode') === 'candidateLong') {
  const row = templates.find((row) => row.id === candidateId)!;
  row.name_en = 'LongChecklistName'.repeat(30);
  row.name_ar = 'اسملقائمةفحصطويل'.repeat(30);
}
function assign(input: HSEChecklistAssignmentInput) {
  assertEngineer();
  const template = templates.find((row) => row.id === input.checklist_template_id);
  if (
    !rows.find((row) => row.id === input.equipment_type_id)?.is_active ||
    !template?.is_active ||
    !publishedVersions.has(template.id)
  )
    throw new HSEError('INVALID_STATE');
  let record = assignments.find(
    (row) =>
      row.equipment_type_id === input.equipment_type_id &&
      row.checklist_template_id === input.checklist_template_id,
  );
  if (!record) {
    record = {
      id: crypto.randomUUID(),
      equipment_type_id: input.equipment_type_id,
      checklist_template_id: input.checklist_template_id,
      is_active: true,
      is_default: false,
      created_by: 'member',
      created_at: timestamp,
      updated_at: `${timestamp}-${++revision}`,
    };
    assignments.push(record);
  } else record.is_active = true;
  if (input.set_default)
    assignments
      .filter((row) => row.equipment_type_id === input.equipment_type_id)
      .forEach((row) => {
        row.is_default = row.id === record.id;
        row.updated_at = `${timestamp}-${++revision}`;
      });
  assignmentCounts.set(
    input.equipment_type_id,
    assignments.filter((row) => row.equipment_type_id === input.equipment_type_id && row.is_active)
      .length,
  );
  return record.id;
}
function assertEngineer() {
  if (!auth.user || auth.hseRole !== 'hse_engineer') throw new HSEError('FORBIDDEN');
}
function versionId(index: number) {
  return `77777777-7777-4777-8777-${String(index + 1).padStart(12, '0')}`;
}
function choices(typeId: string): HSEEligibleChecklist[] {
  if (!rows.find((row) => row.id === typeId)?.is_active) return [];
  return assignments
    .filter((row) => row.equipment_type_id === typeId && row.is_active)
    .flatMap((row) => {
      const template = templates.find(
        (template) =>
          template.id === row.checklist_template_id &&
          template.is_active &&
          publishedVersions.has(template.id),
      );
      return template
        ? [
            {
              equipment_type_id: typeId,
              assignment_id: row.id,
              checklist_template_id: template.id,
              checklist_code: template.code,
              checklist_name_en: template.name_en,
              checklist_name_ar: template.name_ar,
              checklist_version_id: versionId(templates.indexOf(template)),
              version_number: publishedVersions.get(template.id)!,
              is_default: row.is_default,
            },
          ]
        : [];
    });
}

// Server-side mocks allocate identity, enforce uniqueness and emulate the verified retirement trigger.
export const hseChecklistRepository = {
  async listChecklistTemplates(
    filter: HSEChecklistLibraryFilter = {},
  ): Promise<HSEChecklistLibraryItem[]> {
    await respond('library', [filter]);
    const matches = templates
      .filter(
        (row) =>
          (filter.active == null || row.is_active === filter.active) &&
          (!filter.search ||
            [row.code, row.name_en, row.name_ar].some((value) =>
              value.toLowerCase().includes(filter.search!.trim().toLowerCase()),
            )),
      )
      .sort((a, b) => a.name_en.localeCompare(b.name_en) || a.id.localeCompare(b.id));
    return structuredClone(
      matches.slice(filter.offset ?? 0, (filter.offset ?? 0) + (filter.limit ?? 25)).map((row) => ({
        ...row,
        template_id: row.id,
        latest_version: publishedVersions.get(row.id) ?? 1,
        published_version: publishedVersions.get(row.id) ?? null,
        draft_version: publishedVersions.has(row.id) ? null : 1,
        section_count: 1,
        point_count: 1,
        total_count: matches.length,
      })),
    );
  },
  async getChecklistVersionDetails(id: string): Promise<HSEChecklistVersionDetails | null> {
    const row = templates.find((_, index) => versionId(index) === id);
    if (!row) return null;
    return {
      template_id: row.id,
      template_code: row.code,
      name_en: row.name_en,
      name_ar: row.name_ar,
      version_id: id,
      version_number: publishedVersions.get(row.id) ?? 1,
      state: publishedVersions.has(row.id) ? 'published' : 'draft',
      legacy_chain_version: null,
      is_active: row.is_active,
      sections: [],
    };
  },
  async listChecklistVersions(id: string): Promise<HSEChecklistVersion[]> {
    await respond('versions', [id]);
    if (!templates.some((row) => row.id === id)) return [];
    return [
      {
        id: versionId(templates.findIndex((row) => row.id === id)),
        template_id: id,
        version_number: publishedVersions.get(id) ?? 1,
        state: publishedVersions.has(id) ? 'published' : 'draft',
        created_by: null,
        created_at: timestamp,
        published_by: null,
        published_at: null,
        legacy_chain_version: null,
      },
    ];
  },
  async assignChecklistToEquipmentType(input: HSEChecklistAssignmentInput) {
    await respond('assign', [input]);
    if (options.get('mode') === 'assignmentNoop') return '99999999-9999-4999-8999-999999999999';
    const id = assign(input);
    if (options.get('mode') === 'assignmentCommitted') throw new HSEError('NETWORK_ERROR');
    return id;
  },
  async listChecklistAssignments(filter: HSEChecklistAssignmentFilter) {
    await respond('assignments', [filter]);
    const start = filter.offset ?? 0;
    return structuredClone(
      assignments
        .filter(
          (row) =>
            row.equipment_type_id === filter.equipment_type_id &&
            (!filter.checklist_template_id ||
              row.checklist_template_id === filter.checklist_template_id) &&
            (filter.active == null || row.is_active === filter.active),
        )
        .slice(start, start + (filter.limit ?? 50)),
    );
  },
  async getEligibleChecklists(id: string) {
    await respond('eligible', [id]);
    return structuredClone(choices(id));
  },
  async getChecklistTemplate(id: string) {
    await respond('template', [id]);
    return structuredClone(templates.find((row) => row.id === id) ?? null);
  },
  async setDefaultChecklistAssignment(input: HSEDefaultChecklistInput) {
    await respond('default', [input]);
    assertEngineer();
    const row = assignments.find((row) => row.id === input.assignment_id);
    if (!row || !choices(row.equipment_type_id).some((choice) => choice.assignment_id === row.id))
      throw new HSEError('INVALID_STATE');
    if (options.get('mode') === 'assignmentNoop') return;
    assignments
      .filter((other) => other.equipment_type_id === row.equipment_type_id)
      .forEach((other) => {
        other.is_default = other.id === row.id;
        other.updated_at = `${timestamp}-${++revision}`;
      });
    if (options.get('mode') === 'assignmentCommitted') throw new HSEError('NETWORK_ERROR');
  },
  async deactivateChecklistAssignment(input: HSEDeactivateAssignmentInput) {
    await respond('deactivate', [input]);
    assertEngineer();
    const row = assignments.find((row) => row.id === input.assignment_id);
    if (!row) throw new HSEError('NOT_FOUND');
    if (options.get('mode') === 'assignmentNoop') return;
    row.is_active = false;
    row.is_default = false;
    row.updated_at = `${timestamp}-${++revision}`;
    assignmentCounts.set(row.equipment_type_id, choices(row.equipment_type_id).length);
    if (options.get('mode') === 'assignmentCommitted') throw new HSEError('NETWORK_ERROR');
  },
  async listEquipmentTypes(active: boolean | null = null): Promise<HSEEquipmentTypeListItem[]> {
    await respond('list', [active]);
    return rows
      .filter((row) => active === null || row.is_active === active)
      .map((row) => ({
        type_id: row.id,
        code: row.code,
        name_en: row.name_en,
        name_ar: row.name_ar,
        is_active: row.is_active,
        active_checklist_count: assignmentCounts.get(row.id) ?? 0,
        default_checklist_template_id: null,
      }));
  },
  async getEquipmentType(id: string): Promise<HSEEquipmentType | null> {
    await respond('details', [id]);
    const record = rows.find((row) => row.id === id);
    return record ? structuredClone(record) : null;
  },
  async createEquipmentType(input: HSEEquipmentTypeCreateInput): Promise<HSEEquipmentType> {
    await respond('create', [input]);
    if (rows.some((row) => row.code.toLowerCase() === input.code.toLowerCase()))
      throw new HSEError('DUPLICATE_RECORD');
    const record: HSEEquipmentType = {
      ...input,
      id: crypto.randomUUID(),
      description_en: input.description_en ?? null,
      description_ar: input.description_ar ?? null,
      is_active: input.is_active ?? true,
      created_by: 'member',
      created_at: timestamp,
      updated_at: timestamp,
    };
    rows.push(record);
    return structuredClone(record);
  },
  async updateEquipmentType(
    id: string,
    input: HSEEquipmentTypeUpdateInput,
  ): Promise<HSEEquipmentType> {
    await respond('update', [id, input]);
    const record = rows.find((row) => row.id === id);
    if (!record) throw new HSEError('NOT_FOUND');
    Object.assign(record, input, { updated_at: `${timestamp}-${++revision}` });
    if (input.is_active === false) assignmentCounts.set(id, 0);
    return structuredClone(record);
  },
};
export const hseRepository = {};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
});
window.equipmentTypesTest = {
  ids,
  calls,
  setFailure(method, code) {
    if (code) failures.set(method, code);
    else failures.delete(method);
  },
  hold,
  release(method) {
    holds.get(method)?.release();
    holds.delete(method);
  },
  rows() {
    return structuredClone(rows);
  },
  assignmentCount(id) {
    return assignmentCounts.get(id) ?? 0;
  },
  assignments() {
    return structuredClone(assignments);
  },
  remoteAssign(input) {
    return assign(input);
  },
  remoteTemplate(id, input, published) {
    const row = templates.find((row) => row.id === id);
    if (row) Object.assign(row, input);
    if (published === false) publishedVersions.delete(id);
  },
  remoteAssignment(id, input) {
    const row = assignments.find((row) => row.id === id);
    if (row) Object.assign(row, input, { updated_at: `${timestamp}-${++revision}` });
  },
  remove(id) {
    rows = rows.filter((row) => row.id !== id);
  },
  remoteUpdate(id, input) {
    const row = rows.find((row) => row.id === id);
    if (row) Object.assign(row, input, { updated_at: `${timestamp}-${++revision}` });
  },
  setAuth(nextRole) {
    auth = {
      user: nextRole ? { id: 'member', email: 'hse@example.test' } : null,
      hseRole: nextRole,
    };
    listeners.forEach((listener) => listener());
  },
  refresh() {
    return client.invalidateQueries();
  },
};
declare global {
  interface Window {
    equipmentTypesTest: {
      ids: string[];
      calls: typeof calls;
      setFailure(method: Method, code: HSEErrorCode | null): void;
      hold(method: Method): void;
      release(method: Method): void;
      rows(): HSEEquipmentType[];
      assignmentCount(id: string): number;
      assignments(): HSEChecklistAssignment[];
      remoteAssign(input: HSEChecklistAssignmentInput): string;
      remoteTemplate(id: string, input: Partial<HSEChecklistTemplate>, published?: boolean): void;
      remoteAssignment(
        id: string,
        input: Partial<Pick<HSEChecklistAssignment, 'is_active' | 'is_default'>>,
      ): void;
      remove(id: string): void;
      remoteUpdate(id: string, input: HSEEquipmentTypeUpdateInput): void;
      setAuth(role: HSERole | null): void;
      refresh(): Promise<void>;
    };
  }
}
if (location.pathname.endsWith('/equipmentTypes.html')) {
  const router = createHashRouter([
    {
      element: <RequireHSE />,
      children: [
        {
          path: '/hse',
          element: <HSEShell />,
          children: [
            { path: 'equipment-types', element: <EquipmentTypesPage /> },
            { path: 'checklist/:templateId', element: <ChecklistDetailsPage /> },
            { path: 'checklist', element: <p>Checklist library fixture</p> },
          ],
        },
      ],
    },
    { path: '/access-denied', element: <p>Access denied</p> },
  ]);
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}
