import React, { type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { EquipmentTypesPage } from '../../../src/features/hse/equipmentTypes/EquipmentTypesPage';
import { HSEShell } from '../../../src/app/HSEShell';
import { RequireHSE } from '../../../src/features/auth/RequireHSE';
import { ToastProvider } from '../../../src/shared/ui/ToastProvider';
import type { HSERole } from '../../../src/features/auth/hseMembership';
import type {
  HSEEquipmentType,
  HSEEquipmentTypeCreateInput,
  HSEEquipmentTypeUpdateInput,
  HSEEquipmentTypeListItem,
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
type Method = 'list' | 'details' | 'create' | 'update';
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

// Server-side mocks allocate identity, enforce uniqueness and emulate the verified retirement trigger.
export const hseChecklistRepository = {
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
