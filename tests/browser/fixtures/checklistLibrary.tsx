import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { HSEShell } from '../../../src/app/HSEShell';
import { RequireHSE } from '../../../src/features/auth/RequireHSE';
import { ChecklistManagementPage } from '../../../src/features/hse/checklist/ChecklistManagementPage';
import { ToastProvider } from '../../../src/shared/ui/ToastProvider';
import type {
  HSEChecklistLibraryFilter,
  HSEChecklistLibraryItem,
} from '../../../src/domain/hseChecklist';
import type { HSERole } from '../../../src/features/auth/hseMembership';
import { HSEError, type HSEErrorCode } from '../../../src/services/hse/errors';
import '../../../src/i18n';
import '../../../src/styles/globals.css';
import '../../../src/app/AppShell.css';
import '../../../src/features/hse/hse.css';
import '../../../src/shared/styles/buttons.css';
import '../../../src/shared/styles/components.css';

const options = new URLSearchParams(location.search);
const role: HSERole | null =
  options.get('role') === 'anonymous'
    ? null
    : options.get('role') === 'supervisor'
      ? 'hse_supervisor'
      : 'hse_engineer';
export function useAuth() {
  return {
    user: role ? { id: 'member', email: 'hse@example.test' } : null,
    hseRole: role,
    isAdmin: false,
    error: null,
    loading: false,
    signOut: async () => {},
  };
}

const rows: HSEChecklistLibraryItem[] = Array.from({ length: 26 }, (_, index) => ({
  template_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  code: index === 0 ? 'chain_sling' : `checklist_${index + 1}`,
  name_en: index === 0 ? 'Chain inspection' : index === 1 ? '' : `Checklist ${index + 1}`,
  name_ar: index === 0 ? 'فحص السلاسل' : index === 2 ? '' : `قائمة الفحص ${index + 1}`,
  description_en: index === 1 ? null : 'Inspection criteria for safe equipment operation.',
  description_ar: index === 0 ? 'معايير الفحص للتشغيل الآمن للمعدات.' : null,
  is_active: index % 2 === 0,
  latest_version: index === 1 ? null : 2,
  published_version: index === 1 || index === 3 ? null : 1,
  draft_version: index === 1 ? null : 2,
  section_count: index === 1 ? 0 : 3,
  point_count: index === 1 ? 0 : 15,
  total_count: 26,
}));
if (options.get('mode') === 'long') {
  rows[0].name_en = 'VeryLongChecklistName'.repeat(12);
  rows[0].name_ar = 'قائمةفحصطويلة'.repeat(12);
  rows[0].code = 'LONG_CODE_'.repeat(20);
  rows[0].description_en = 'Long equipment checklist description. '.repeat(30);
  rows[0].description_ar = 'وصف طويل لقائمة فحص المعدات. '.repeat(30);
}
let failure: HSEErrorCode | null = options.get('mode') === 'error' ? 'FORBIDDEN' : null;
let delay = options.get('mode') === 'loading' ? 60_000 : 0;
let emptyLater = options.get('mode') === 'outOfRange';
export const hseChecklistRepository = {
  async listChecklistTemplates(filter: HSEChecklistLibraryFilter = {}) {
    window.checklistLibraryTest.calls.push(filter);
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (failure) throw new HSEError(failure, { cause: 'sensitive database diagnostic' });
    const search = filter.search?.toLowerCase() ?? '';
    const matched =
      options.get('mode') === 'empty'
        ? []
        : rows.filter(
            (row) =>
              (filter.active == null || row.is_active === filter.active) &&
              [row.code, row.name_en, row.name_ar].some((value) =>
                value.toLowerCase().includes(search),
              ),
          );
    if (emptyLater && filter.offset) {
      emptyLater = false;
      rows.splice(12);
      return [];
    }
    return matched
      .slice(filter.offset ?? 0, (filter.offset ?? 0) + (filter.limit ?? 25))
      .map((row) => ({ ...row, total_count: matched.length }));
  },
};
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
window.checklistLibraryTest = {
  calls: [],
  setFailure(code) {
    failure = code;
  },
  setDelay(value) {
    delay = value;
  },
  refresh() {
    return client.invalidateQueries();
  },
};
declare global {
  interface Window {
    checklistLibraryTest: {
      calls: HSEChecklistLibraryFilter[];
      setFailure(code: HSEErrorCode | null): void;
      setDelay(value: number): void;
      refresh(): Promise<void>;
    };
  }
}
const router = createHashRouter([
  {
    element: <RequireHSE />,
    children: [
      {
        path: '/hse',
        element: <HSEShell />,
        children: [{ path: 'checklist', element: <ChecklistManagementPage /> }],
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
