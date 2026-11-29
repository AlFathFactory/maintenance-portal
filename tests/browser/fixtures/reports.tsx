import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { HSEShell } from '../../../src/app/HSEShell';
import { HSEReportsPage } from '../../../src/features/hse/reports/HSEReportsPage';
import { ToastProvider } from '../../../src/shared/ui/ToastProvider';
import '../../../src/i18n';
import '../../../src/styles/globals.css';
import '../../../src/features/hse/hse.css';
import '../../../src/shared/styles/buttons.css';
import '../../../src/shared/styles/components.css';

// The browser tests replace only auth and repository modules with reportData.ts.
// The shell, report UI, query hooks, translations, and CSV generation are real.
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
});
const router = createHashRouter([
  {
    path: '/hse',
    element: <HSEShell />,
    children: [{ path: 'reports', element: <HSEReportsPage /> }],
  },
]);

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  </QueryClientProvider>,
);
