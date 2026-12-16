import type { SupabaseClient } from '@supabase/supabase-js';
import type { HSEChecklistDatabase } from './checklistDatabase';
import type {
  HSEChecklistTemplate,
  HSEChecklistCreateInput,
  HSEChecklistUpdateInput,
  HSEChecklistCreateResult,
  HSEChecklistLibraryItem,
  HSEChecklistLibraryFilter,
  HSEChecklistVersion,
  HSEChecklistVersionDetails,
  HSEChecklistVersionCreateInput,
  HSEChecklistDuplicateInput,
  HSEChecklistSection,
  HSEChecklistSectionCreateInput,
  HSEChecklistSectionUpdateInput,
  HSESectionReorderInput,
  HSEChecklistItem,
  HSEChecklistItemCreateInput,
  HSEChecklistItemUpdateInput,
  HSEItemReorderInput,
  HSEEquipmentType,
  HSEEquipmentTypeListItem,
  HSEEquipmentTypeCreateInput,
  HSEEquipmentTypeUpdateInput,
  HSEChecklistAssignment,
  HSEChecklistAssignmentFilter,
  HSEChecklistAssignmentInput,
  HSEDefaultChecklistInput,
  HSEDeactivateAssignmentInput,
  HSEEligibleChecklist,
  HSEChecklistSelectionInput,
} from '../../domain/hseChecklist';
import { HSEError, hseError } from './errors';
import {
  assertUUID,
  pageRange,
  assertChecklistActive,
  assertChecklistReorderIds,
  validateChecklistCreate,
  validateChecklistMetadata,
  validateChecklistPagination,
  validateChecklistSearch,
  validateEquipmentTypeCreate,
  validateGenericSectionCreate,
  validateGenericSectionUpdate,
  validateGenericItemCreate,
  validateGenericItemUpdate,
} from './validation';

export interface HSEChecklistRepository {
  listChecklistTemplates(filter?: HSEChecklistLibraryFilter): Promise<HSEChecklistLibraryItem[]>;
  getChecklistVersionDetails(versionId: string): Promise<HSEChecklistVersionDetails | null>;
  listChecklistVersions(templateId: string): Promise<HSEChecklistVersion[]>;
  getChecklistTemplate(templateId: string): Promise<HSEChecklistTemplate | null>;
  createChecklist(input: HSEChecklistCreateInput): Promise<HSEChecklistCreateResult>;
  updateChecklistTemplate(
    templateId: string,
    input: HSEChecklistUpdateInput,
  ): Promise<HSEChecklistTemplate>;
  publishChecklistVersion(versionId: string): Promise<HSEChecklistVersion>;
  createChecklistVersion(input: HSEChecklistVersionCreateInput): Promise<string>;
  duplicateChecklist(input: HSEChecklistDuplicateInput): Promise<HSEChecklistCreateResult>;
  createChecklistSection(input: HSEChecklistSectionCreateInput): Promise<HSEChecklistSection>;
  updateChecklistSection(
    id: string,
    input: HSEChecklistSectionUpdateInput,
  ): Promise<HSEChecklistSection>;
  deleteChecklistSection(id: string): Promise<void>;
  createChecklistItem(input: HSEChecklistItemCreateInput): Promise<HSEChecklistItem>;
  updateChecklistItem(id: string, input: HSEChecklistItemUpdateInput): Promise<HSEChecklistItem>;
  deleteChecklistItem(id: string): Promise<void>;
  reorderChecklistSections(input: HSESectionReorderInput): Promise<void>;
  reorderChecklistItems(input: HSEItemReorderInput): Promise<void>;
  listEquipmentTypes(active?: boolean | null): Promise<HSEEquipmentTypeListItem[]>;
  getEquipmentType(typeId: string): Promise<HSEEquipmentType | null>;
  createEquipmentType(input: HSEEquipmentTypeCreateInput): Promise<HSEEquipmentType>;
  updateEquipmentType(
    typeId: string,
    input: HSEEquipmentTypeUpdateInput,
  ): Promise<HSEEquipmentType>;
  listChecklistAssignments(filter: HSEChecklistAssignmentFilter): Promise<HSEChecklistAssignment[]>;
  assignChecklistToEquipmentType(input: HSEChecklistAssignmentInput): Promise<string>;
  setDefaultChecklistAssignment(input: HSEDefaultChecklistInput): Promise<void>;
  deactivateChecklistAssignment(input: HSEDeactivateAssignmentInput): Promise<void>;
  getEligibleChecklists(equipmentTypeId: string): Promise<HSEEligibleChecklist[]>;
  validateChecklistSelection(input: HSEChecklistSelectionInput): Promise<boolean>;
}

/** Converts both PostgREST errors and rejected network requests in one place. */
async function response<T extends { data: unknown; error: unknown }>(
  query: PromiseLike<T>,
): Promise<T['data']> {
  try {
    const result = await query;
    if (result.error) throw result.error;
    return result.data;
  } catch (cause) {
    throw hseError(cause);
  }
}

function required<T>(value: T | null): T {
  if (value === null) throw new HSEError('NOT_FOUND');
  return value;
}

/** Uses the existing injected client; demo mode has no generic HSE backend. */
export function createHSEChecklistRepository(
  client: SupabaseClient | null,
): HSEChecklistRepository {
  const database: SupabaseClient<HSEChecklistDatabase> | null = client;
  function db(): SupabaseClient<HSEChecklistDatabase> {
    if (!database) throw new HSEError('SUPABASE_UNAVAILABLE');
    return database;
  }

  // Same server membership preflight as the legacy repository. RLS/RPC guards
  // remain authoritative, including when membership changes after this read.
  async function member(engineer = false): Promise<void> {
    const auth = await response(db().auth.getUser());
    if (!auth.user) throw new HSEError('UNAUTHORIZED');
    const membership = await response(
      db().from('hse_members').select('role,is_active').eq('user_id', auth.user.id).maybeSingle(),
    );
    if (
      !membership?.is_active ||
      !['hse_engineer', 'hse_supervisor'].includes(membership.role) ||
      (engineer && membership.role !== 'hse_engineer')
    )
      throw new HSEError('FORBIDDEN');
  }

  async function template(id: string): Promise<HSEChecklistTemplate | null> {
    return response(db().from('hse_checklist_templates').select('*').eq('id', id).maybeSingle());
  }

  async function editableVersion(id: string): Promise<void> {
    const version = required(
      await response(
        db().from('hse_checklist_template_versions').select('*').eq('id', id).maybeSingle(),
      ),
    );
    if (version.state !== 'draft' || version.legacy_chain_version !== null)
      throw new HSEError('IMMUTABLE_RECORD');
    if (!required(await template(version.template_id)).is_active)
      throw new HSEError('INVALID_STATE');
  }

  async function section(id: string): Promise<HSEChecklistSection> {
    return required(
      await response(db().from('hse_checklist_sections').select('*').eq('id', id).maybeSingle()),
    );
  }

  async function editableItem(id: string): Promise<void> {
    const item = required(
      await response(db().from('hse_checklist_items').select('*').eq('id', id).maybeSingle()),
    );
    await editableVersion(item.version_id);
  }

  async function assignment(id: string): Promise<HSEChecklistAssignment> {
    return required(
      await response(
        db().from('hse_equipment_type_checklists').select('*').eq('id', id).maybeSingle(),
      ),
    );
  }

  return {
    async listChecklistTemplates(filter = {}) {
      const { search = null, active = null, limit = 25, offset = 0 } = filter;
      validateChecklistPagination(offset, limit);
      validateChecklistSearch(search);
      assertChecklistActive(active, true);
      await member();
      return (
        (await response(
          db().rpc('hse_list_checklist_templates', {
            p_search: search,
            p_active: active,
            p_limit: limit,
            p_offset: offset,
          }),
        )) ?? []
      );
    },

    async getChecklistVersionDetails(versionId) {
      assertUUID(versionId);
      await member();
      try {
        return await response(
          db().rpc('hse_get_checklist_version_details', {
            p_version_id: versionId,
          }),
        );
      } catch (cause) {
        if (cause instanceof HSEError && cause.code === 'NOT_FOUND') return null;
        throw cause;
      }
    },

    async listChecklistVersions(templateId) {
      assertUUID(templateId);
      await member();
      return (
        (await response(
          db()
            .from('hse_checklist_template_versions')
            .select('*')
            .eq('template_id', templateId)
            .order('version_number', { ascending: false }),
        )) ?? []
      );
    },

    async getChecklistTemplate(templateId) {
      assertUUID(templateId);
      await member();
      return template(templateId);
    },

    async createChecklist(input) {
      validateChecklistCreate(input);
      await member(true);
      return required(
        await response(
          db()
            .rpc('hse_create_checklist_template', {
              p_code: input.code,
              p_name_en: input.name_en,
              p_name_ar: input.name_ar,
              p_description_en: input.description_en ?? null,
              p_description_ar: input.description_ar ?? null,
            })
            .single(),
        ),
      );
    },

    async updateChecklistTemplate(templateId, input) {
      assertUUID(templateId);
      validateChecklistMetadata(input);
      await member(true);
      return required(
        await response(
          db()
            .from('hse_checklist_templates')
            .update(input)
            .eq('id', templateId)
            .select('*')
            .maybeSingle(),
        ),
      );
    },

    async publishChecklistVersion(versionId) {
      assertUUID(versionId);
      await member(true);
      await editableVersion(versionId);
      return required(
        await response(
          db().rpc('hse_publish_checklist_version', {
            p_version_id: versionId,
          }),
        ),
      );
    },

    async createChecklistVersion(input) {
      assertUUID(input.template_id);
      assertUUID(input.source_version_id);
      await member(true);
      return required(
        await response(
          db().rpc('hse_create_checklist_version', {
            p_template_id: input.template_id,
            p_source_version_id: input.source_version_id,
          }),
        ),
      );
    },

    async duplicateChecklist(input) {
      assertUUID(input.source_version_id);
      validateChecklistCreate({
        code: input.new_code,
        name_en: input.new_name_en,
        name_ar: input.new_name_ar,
      });
      await member(true);
      return required(
        await response(
          db()
            .rpc('hse_duplicate_checklist', {
              p_source_version_id: input.source_version_id,
              p_new_name_en: input.new_name_en,
              p_new_name_ar: input.new_name_ar,
              p_new_code: input.new_code,
            })
            .single(),
        ),
      );
    },

    async createChecklistSection(input) {
      validateGenericSectionCreate(input);
      await member(true);
      await editableVersion(input.version_id);
      return required(
        await response(db().from('hse_checklist_sections').insert(input).select('*').single()),
      );
    },

    async updateChecklistSection(id, input) {
      assertUUID(id);
      validateGenericSectionUpdate(input);
      await member(true);
      await editableVersion((await section(id)).version_id);
      return required(
        await response(
          db().from('hse_checklist_sections').update(input).eq('id', id).select('*').maybeSingle(),
        ),
      );
    },

    async deleteChecklistSection(id) {
      assertUUID(id);
      await member(true);
      await editableVersion((await section(id)).version_id);
      // One requested delete; the backend cascades only generic checkpoints.
      required(
        await response(
          db().from('hse_checklist_sections').delete().eq('id', id).select('id').maybeSingle(),
        ),
      );
    },

    async createChecklistItem(input) {
      validateGenericItemCreate(input);
      await member(true);
      await editableVersion(input.version_id);
      const parent = await section(input.section_id);
      if (parent.version_id.toLowerCase() !== input.version_id.toLowerCase())
        throw new HSEError('INVALID_INPUT');
      return required(
        await response(db().from('hse_checklist_items').insert(input).select('*').single()),
      );
    },

    async updateChecklistItem(id, input) {
      assertUUID(id);
      validateGenericItemUpdate(input);
      await member(true);
      await editableItem(id);
      return required(
        await response(
          db().from('hse_checklist_items').update(input).eq('id', id).select('*').maybeSingle(),
        ),
      );
    },

    async deleteChecklistItem(id) {
      assertUUID(id);
      await member(true);
      await editableItem(id);
      required(
        await response(
          db().from('hse_checklist_items').delete().eq('id', id).select('id').maybeSingle(),
        ),
      );
    },

    async reorderChecklistSections(input) {
      assertUUID(input.version_id);
      assertChecklistReorderIds(input.ordered_section_ids);
      await member(true);
      await editableVersion(input.version_id);
      await response(
        db().rpc('hse_reorder_checklist_sections', {
          p_version_id: input.version_id,
          p_ordered_section_ids: input.ordered_section_ids,
        }),
      );
    },

    async reorderChecklistItems(input) {
      assertUUID(input.section_id);
      assertChecklistReorderIds(input.ordered_item_ids);
      await member(true);
      await editableVersion((await section(input.section_id)).version_id);
      await response(
        db().rpc('hse_reorder_checklist_items', {
          p_section_id: input.section_id,
          p_ordered_item_ids: input.ordered_item_ids,
        }),
      );
    },

    async listEquipmentTypes(active = null) {
      assertChecklistActive(active, true);
      await member();
      return (await response(db().rpc('hse_list_equipment_types', { p_active: active }))) ?? [];
    },

    async getEquipmentType(typeId) {
      assertUUID(typeId);
      await member();
      return response(db().from('hse_equipment_types').select('*').eq('id', typeId).maybeSingle());
    },

    async createEquipmentType(input) {
      validateEquipmentTypeCreate(input);
      await member(true);
      return required(
        await response(db().from('hse_equipment_types').insert(input).select('*').single()),
      );
    },

    async updateEquipmentType(typeId, input) {
      assertUUID(typeId);
      validateChecklistMetadata(input);
      await member(true);
      return required(
        await response(
          db().from('hse_equipment_types').update(input).eq('id', typeId).select('*').maybeSingle(),
        ),
      );
    },

    async listChecklistAssignments(filter) {
      const { equipment_type_id, checklist_template_id, active, limit = 50, offset = 0 } = filter;
      if (equipment_type_id === undefined && checklist_template_id === undefined)
        throw new HSEError('INVALID_INPUT');
      if (equipment_type_id !== undefined) assertUUID(equipment_type_id);
      if (checklist_template_id !== undefined) assertUUID(checklist_template_id);
      assertChecklistActive(active, true);
      validateChecklistPagination(offset, limit);
      const [from, to] = pageRange(offset, limit);
      await member();
      let query = db().from('hse_equipment_type_checklists').select('*');
      if (equipment_type_id !== undefined) query = query.eq('equipment_type_id', equipment_type_id);
      if (checklist_template_id !== undefined)
        query = query.eq('checklist_template_id', checklist_template_id);
      if (active !== undefined && active !== null) query = query.eq('is_active', active);
      return (await response(query.order('created_at').order('id').range(from, to))) ?? [];
    },

    async assignChecklistToEquipmentType(input) {
      assertUUID(input.equipment_type_id);
      assertUUID(input.checklist_template_id);
      assertChecklistActive(input.set_default);
      await member(true);
      return required(
        await response(
          db().rpc('hse_assign_checklist_to_equipment_type', {
            p_equipment_type_id: input.equipment_type_id,
            p_checklist_template_id: input.checklist_template_id,
            p_set_default: input.set_default ?? false,
          }),
        ),
      );
    },

    async setDefaultChecklistAssignment(input) {
      assertUUID(input.assignment_id);
      await member(true);
      await response(
        db().rpc('hse_set_default_checklist_assignment', { p_assignment_id: input.assignment_id }),
      );
      const record = await assignment(input.assignment_id);
      if (!record.is_active || !record.is_default) throw new HSEError('INVALID_STATE');
    },

    async deactivateChecklistAssignment(input) {
      assertUUID(input.assignment_id);
      await member(true);
      await response(
        db().rpc('hse_deactivate_checklist_assignment', { p_assignment_id: input.assignment_id }),
      );
      const record = await assignment(input.assignment_id);
      if (record.is_active || record.is_default) throw new HSEError('INVALID_STATE');
    },

    async getEligibleChecklists(equipmentTypeId) {
      assertUUID(equipmentTypeId);
      await member();
      return (
        (await response(
          db().rpc('hse_get_eligible_checklists', { p_equipment_type_id: equipmentTypeId }),
        )) ?? []
      );
    },

    async validateChecklistSelection(input) {
      assertUUID(input.equipment_type_id);
      assertUUID(input.checklist_template_id);
      assertUUID(input.version_id);
      await member();
      const valid = await response(
        db().rpc('hse_validate_checklist_selection', {
          p_equipment_type_id: input.equipment_type_id,
          p_checklist_template_id: input.checklist_template_id,
          p_version_id: input.version_id,
        }),
      );
      if (typeof valid !== 'boolean') throw new HSEError('UNKNOWN_ERROR');
      return valid;
    },
  };
}
