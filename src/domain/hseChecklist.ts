import type { ChecklistVersionState } from './hse';

/**
 * Generic HSE configuration contracts, verified against Supabase on 2026-12-02.
 * UUIDs are strings; version numbers are numeric and scoped to a template.
 * RPC input fields map to the same names prefixed with `p_`; table CRUD inputs
 * use column names directly. No legacy Chain inspection contracts are replaced.
 */

// Checklist templates

/** Full row from public.hse_checklist_templates. */
export interface HSEChecklistTemplate {
  readonly id: string;
  readonly code: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  is_active: boolean;
  readonly created_by: string | null;
  readonly created_at: string;
  updated_at: string;
}

/** hse_create_checklist_template; creates an active template and V1 Draft. */
export type HSEChecklistCreateInput = Pick<HSEChecklistTemplate, 'code' | 'name_en' | 'name_ar'> &
  Partial<Pick<HSEChecklistTemplate, 'description_en' | 'description_ar'>>;

/** Stable code, identity and creation metadata cannot be updated. */
export type HSEChecklistUpdateInput = Partial<
  Pick<
    HSEChecklistTemplate,
    'name_en' | 'name_ar' | 'description_en' | 'description_ar' | 'is_active'
  >
>;

/** One returned row from hse_create_checklist_template or hse_duplicate_checklist. */
export interface HSEChecklistCreateResult {
  template_id: string;
  version_id: string;
}

/** One row from hse_list_checklist_templates, not a full template row. */
export interface HSEChecklistLibraryItem {
  template_id: string;
  code: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  is_active: boolean;
  /** Template-scoped version numbers, not version UUIDs. */
  latest_version: number | null;
  published_version: number | null;
  draft_version: number | null;
  /** Counts for the Published version, or the Draft if none is Published. */
  section_count: number;
  point_count: number;
  /** Total matches repeated per row; an empty page carries no total. */
  total_count: number;
}

export interface HSEChecklistLibraryFilter {
  search?: string | null;
  active?: boolean | null;
  /** 1..100; backend default is 25. */
  limit?: number;
  /** 0..1,000,000; backend default is 0. */
  offset?: number;
}

// Checklist versions

/** Full row from public.hse_checklist_template_versions. */
export interface HSEChecklistVersion {
  readonly id: string;
  readonly template_id: string;
  readonly version_number: number;
  state: ChecklistVersionState;
  readonly created_by: string | null;
  readonly created_at: string;
  published_by: string | null;
  published_at: string | null;
  /** Non-null imports are read-only, including imported Drafts. */
  readonly legacy_chain_version: number | null;
}

/** Exact JSON object returned by hse_get_checklist_version_details. */
export interface HSEChecklistVersionDetails {
  template_id: string;
  template_code: string;
  name_en: string;
  name_ar: string;
  version_id: string;
  version_number: number;
  state: ChecklistVersionState;
  is_active: boolean;
  /** Editing also requires an active template, native Draft and Engineer role. */
  legacy_chain_version: number | null;
  sections: HSEChecklistSectionDetails[];
}

/** hse_create_checklist_version; source must be Published or Archived. */
export interface HSEChecklistVersionCreateInput {
  template_id: string;
  source_version_id: string;
}

/** hse_duplicate_checklist; returns rows shaped as HSEChecklistCreateResult. */
export interface HSEChecklistDuplicateInput {
  source_version_id: string;
  new_name_en: string;
  new_name_ar: string;
  new_code: string;
}

/** hse_publish_checklist_version; returns the full HSEChecklistVersion row. */
export interface HSEChecklistPublishInput {
  version_id: string;
}

// Checklist sections

/** Full row from public.hse_checklist_sections. */
export interface HSEChecklistSection {
  readonly id: string;
  readonly version_id: string;
  section_key: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  sort_order: number;
  readonly created_at: string;
}

/** Composition of full table rows, separate from the details RPC projection. */
export interface HSEChecklistSectionWithItems extends HSEChecklistSection {
  items: HSEChecklistItem[];
}

/** Nested section JSON omits version_id and created_at. */
export interface HSEChecklistSectionDetails extends Pick<
  HSEChecklistSection,
  'id' | 'section_key' | 'name_en' | 'name_ar' | 'description_en' | 'description_ar' | 'sort_order'
> {
  items: HSEChecklistItemDetails[];
}

export type HSEChecklistSectionCreateInput = Pick<
  HSEChecklistSection,
  'version_id' | 'section_key' | 'name_en' | 'name_ar' | 'sort_order'
> &
  Partial<Pick<HSEChecklistSection, 'description_en' | 'description_ar'>>;

/** Ordering changes use hse_reorder_checklist_sections, not row updates. */
export type HSEChecklistSectionUpdateInput = Partial<
  Pick<
    HSEChecklistSection,
    'section_key' | 'name_en' | 'name_ar' | 'description_en' | 'description_ar'
  >
>;

/** hse_reorder_checklist_sections; every section UUID exactly once. */
export interface HSESectionReorderInput {
  version_id: string;
  ordered_section_ids: string[];
}

// Checklist inspection points

/** Full row from public.hse_checklist_items. */
export interface HSEChecklistItem {
  readonly id: string;
  readonly section_id: string;
  readonly version_id: string;
  check_text_en: string;
  check_text_ar: string | null;
  description_en: string | null;
  description_ar: string | null;
  sort_order: number;
  readonly created_at: string;
}

/** Nested checkpoint JSON omits section_id, version_id and created_at. */
export type HSEChecklistItemDetails = Pick<
  HSEChecklistItem,
  'id' | 'check_text_en' | 'check_text_ar' | 'description_en' | 'description_ar' | 'sort_order'
>;

export type HSEChecklistItemCreateInput = Pick<
  HSEChecklistItem,
  'section_id' | 'version_id' | 'check_text_en' | 'sort_order'
> &
  Partial<Pick<HSEChecklistItem, 'check_text_ar' | 'description_en' | 'description_ar'>>;

/** Ordering changes use hse_reorder_checklist_items, not row updates. */
export type HSEChecklistItemUpdateInput = Partial<
  Pick<HSEChecklistItem, 'check_text_en' | 'check_text_ar' | 'description_en' | 'description_ar'>
>;

/** hse_reorder_checklist_items; every checkpoint UUID in the section exactly once. */
export interface HSEItemReorderInput {
  section_id: string;
  ordered_item_ids: string[];
}

// HSE equipment types (independent of Maintenance equipment)

/** Full row from public.hse_equipment_types. */
export interface HSEEquipmentType {
  readonly id: string;
  /** Open string supports Chain, Steel Wire, Webbing Slings and future types. */
  readonly code: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  is_active: boolean;
  readonly created_by: string | null;
  readonly created_at: string;
  updated_at: string;
}

/** One row from hse_list_equipment_types, not a full equipment type row. */
export interface HSEEquipmentTypeListItem {
  type_id: string;
  code: string;
  name_en: string;
  name_ar: string;
  is_active: boolean;
  active_checklist_count: number;
  default_checklist_template_id: string | null;
}

export type HSEEquipmentTypeCreateInput = Pick<HSEEquipmentType, 'code' | 'name_en' | 'name_ar'> &
  Partial<Pick<HSEEquipmentType, 'description_en' | 'description_ar' | 'is_active'>>;

export type HSEEquipmentTypeUpdateInput = Partial<
  Pick<HSEEquipmentType, 'name_en' | 'name_ar' | 'description_en' | 'description_ar' | 'is_active'>
>;

// Checklist assignments

/** Full row from public.hse_equipment_type_checklists. */
export interface HSEChecklistAssignment {
  readonly id: string;
  readonly equipment_type_id: string;
  readonly checklist_template_id: string;
  is_active: boolean;
  is_default: boolean;
  readonly created_by: string;
  readonly created_at: string;
  updated_at: string;
}

/** One row from hse_get_eligible_checklists; only active, Published choices. */
export interface HSEEligibleChecklist {
  equipment_type_id: string;
  assignment_id: string;
  checklist_template_id: string;
  checklist_code: string;
  checklist_name_en: string;
  checklist_name_ar: string;
  checklist_version_id: string;
  version_number: number;
  is_default: boolean;
}

/** hse_assign_checklist_to_equipment_type; returns the assignment UUID. */
export interface HSEChecklistAssignmentInput {
  equipment_type_id: string;
  checklist_template_id: string;
  set_default?: boolean;
}

/** hse_set_default_checklist_assignment; takes the assignment UUID, not template UUID. */
export interface HSEDefaultChecklistInput {
  assignment_id: string;
}

/** hse_deactivate_checklist_assignment; soft deactivation preserves history. */
export interface HSEDeactivateAssignmentInput {
  assignment_id: string;
}

/** Assignment lists must be scoped to an equipment type or checklist template. */
export interface HSEChecklistAssignmentFilter {
  equipment_type_id?: string;
  checklist_template_id?: string;
  active?: boolean | null;
  limit?: number;
  offset?: number;
}

/** hse_validate_checklist_selection checks this exact Published selection. */
export interface HSEChecklistSelectionInput {
  equipment_type_id: string;
  checklist_template_id: string;
  version_id: string;
}
