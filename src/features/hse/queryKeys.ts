import type { ChainListFilter, InspectionListFilter, HSEPeriod } from '../../domain/hse';
import type { HSERole } from '../auth/hseMembership';
import type {
  HSEChecklistLibraryFilter,
  HSEChecklistAssignmentFilter,
} from '../../domain/hseChecklist';

const genericChecklists = ['hse', 'generic-checklists'] as const;
const genericEquipmentTypes = ['hse', 'generic-equipment-types'] as const;
const genericAssignments = ['hse', 'generic-assignments'] as const;
const genericEligibleChecklists = ['hse', 'generic-eligible-checklists'] as const;
const uuidKey = (id: string | null | undefined) =>
  typeof id === 'string' ? id.toLowerCase() : null;

export const hseKeys = {
  all: ['hse'] as const,
  chains: ['hse', 'chains'] as const,
  chainList: (filter: ChainListFilter) => ['hse', 'chains', 'list', filter] as const,
  chainCount: (filter: Partial<ChainListFilter>) => ['hse', 'chains', 'count', filter] as const,
  chainReplacements: (ids: string[]) => ['hse', 'chains', 'replacements', ids] as const,
  chainInspectionCountsAll: ['hse', 'chains', 'inspection-counts'] as const,
  chainInspectionCounts: (ids: string[]) => ['hse', 'chains', 'inspection-counts', ids] as const,
  chain: (id: string) => ['hse', 'chains', 'detail', id] as const,
  lineage: (id: string) => ['hse', 'chains', 'lineage', id] as const,
  checklist: ['hse', 'checklist'] as const,
  checklistVersions: ['hse', 'checklist', 'versions'] as const,
  checklistVersion: (version: number) => ['hse', 'checklist', version] as const,
  currentChecklist: (state: 'draft' | 'published') =>
    ['hse', 'checklist', 'current', state] as const,
  inspections: ['hse', 'inspections'] as const,
  inspectionList: (filter: InspectionListFilter) => ['hse', 'inspections', 'list', filter] as const,
  inspectionCount: (filter: InspectionListFilter) =>
    ['hse', 'inspections', 'count', filter] as const,
  inspection: (id: string) => ['hse', 'inspections', 'detail', id] as const,
  signatures: (id: string) => ['hse', 'inspections', 'signatures', id] as const,
  reporting: (period: HSEPeriod) => ['hse', 'inspections', 'reporting', period] as const,

  genericChecklists,
  genericChecklistLists: [...genericChecklists, 'lists'] as const,
  genericChecklistList: ({
    search = null,
    active = null,
    limit = 25,
    offset = 0,
  }: HSEChecklistLibraryFilter = {}) =>
    [...genericChecklists, 'lists', { search, active, limit, offset }] as const,
  genericChecklistTemplates: [...genericChecklists, 'templates'] as const,
  genericChecklistTemplate: (id: string | null | undefined) =>
    [...genericChecklists, 'templates', uuidKey(id)] as const,
  genericChecklistVersionLists: [...genericChecklists, 'versions'] as const,
  genericChecklistVersions: (templateId: string | null | undefined) =>
    [...genericChecklists, 'versions', uuidKey(templateId)] as const,
  genericChecklistVersionDetails: [...genericChecklists, 'version-details'] as const,
  genericChecklistVersion: (versionId: string | null | undefined) =>
    [...genericChecklists, 'version-details', uuidKey(versionId)] as const,

  genericEquipmentTypes,
  genericEquipmentTypeLists: [...genericEquipmentTypes, 'lists'] as const,
  genericEquipmentTypeList: (active: boolean | null = null) =>
    [...genericEquipmentTypes, 'lists', active] as const,
  genericEquipmentType: (id: string | null | undefined) =>
    [...genericEquipmentTypes, 'details', uuidKey(id)] as const,

  genericAssignments,
  genericAssignmentList: ({
    equipment_type_id,
    checklist_template_id,
    active = null,
    limit = 50,
    offset = 0,
  }: HSEChecklistAssignmentFilter) =>
    [
      ...genericAssignments,
      {
        equipment_type_id: uuidKey(equipment_type_id),
        checklist_template_id: uuidKey(checklist_template_id),
        active,
        limit,
        offset,
      },
    ] as const,
  genericEligibleChecklists,
  genericEligibleChecklist: (equipmentTypeId: string | null | undefined) =>
    [...genericEligibleChecklists, uuidKey(equipmentTypeId)] as const,
};

export function canLoadHSE(userId: string | null, role: HSERole | null, loading: boolean): boolean {
  return Boolean(userId && role && !loading);
}
