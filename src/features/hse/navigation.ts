export type HSEPageId =
  | 'dashboard'
  | 'chains'
  | 'scrapped'
  | 'inspections'
  | 'approvals'
  | 'checklist'
  | 'equipmentTypes'
  | 'reports';

export interface HSEPageDefinition {
  id: HSEPageId;
  path: string;
  to: string;
  labelKey: string;
  descriptionKey: string;
  detailKey?: string;
  engineerOnly?: boolean;
}

export const hsePages: readonly HSEPageDefinition[] = [
  {
    id: 'dashboard',
    path: '',
    to: '/hse',
    labelKey: 'hse.dashboard',
    descriptionKey: 'hse.dashboardDescription',
  },
  {
    id: 'reports',
    path: 'reports',
    to: '/hse/reports',
    labelKey: 'hse.reports',
    descriptionKey: 'hse.reportsDescription',
  },
  {
    id: 'chains',
    path: 'chains',
    to: '/hse/chains',
    labelKey: 'hse.chains',
    detailKey: 'chainUI.details',
    descriptionKey: 'hse.chainsDescription',
  },
  {
    id: 'scrapped',
    path: 'scrapped',
    to: '/hse/scrapped',
    labelKey: 'hse.scrapped',
    descriptionKey: 'hse.scrappedDescription',
  },
  {
    id: 'inspections',
    path: 'inspections',
    to: '/hse/inspections',
    labelKey: 'hse.inspections',
    detailKey: 'inspectionUI.details',
    descriptionKey: 'hse.inspectionsDescription',
  },
  {
    id: 'approvals',
    path: 'approvals',
    to: '/hse/approvals',
    labelKey: 'hse.approvals',
    detailKey: 'approvalUI.review',
    descriptionKey: 'hse.approvalsDescription',
    engineerOnly: true,
  },
  {
    id: 'checklist',
    path: 'checklist',
    to: '/hse/checklist',
    labelKey: 'hse.checklist',
    detailKey: 'checklistDetails.title',
    descriptionKey: 'hse.checklistDescription',
  },
  {
    id: 'equipmentTypes',
    path: 'equipment-types',
    to: '/hse/equipment-types',
    labelKey: 'equipmentTypes.title',
    descriptionKey: 'equipmentTypes.intro',
  },
];

export function getHSEPage(pathname: string): HSEPageDefinition | undefined {
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (path === '/hse') return hsePages[0];
  return hsePages.slice(1).find((page) => path === page.to || path.startsWith(`${page.to}/`));
}
