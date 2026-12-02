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
  HSEChecklistAssignmentInput,
  HSEDefaultChecklistInput,
  HSEDeactivateAssignmentInput,
  HSEEligibleChecklist,
  HSEChecklistSelectionInput,
} from '../../domain/hseChecklist';

// Type-only view of the verified generic schema for the existing client.
// Domain models stay authoritative; no new client or legacy schema is introduced.
type Table<Row, Insert = never, Update = never> = {
  Row: { [K in keyof Row]: Row[K] };
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type RPC<Input, Output> = {
  Args: { [K in keyof Input as `p_${K & string}`]: Input[K] };
  Returns: Output;
};

export type HSEChecklistDatabase = {
  public: {
    Tables: {
      hse_members: Table<{ user_id: string; role: string; is_active: boolean }>;
      hse_checklist_templates: Table<
        HSEChecklistTemplate,
        HSEChecklistCreateInput,
        HSEChecklistUpdateInput
      >;
      hse_checklist_template_versions: Table<HSEChecklistVersion>;
      hse_checklist_sections: Table<
        HSEChecklistSection,
        HSEChecklistSectionCreateInput,
        HSEChecklistSectionUpdateInput
      >;
      hse_checklist_items: Table<
        HSEChecklistItem,
        HSEChecklistItemCreateInput,
        HSEChecklistItemUpdateInput
      >;
      hse_equipment_types: Table<
        HSEEquipmentType,
        HSEEquipmentTypeCreateInput,
        HSEEquipmentTypeUpdateInput
      >;
      hse_equipment_type_checklists: Table<HSEChecklistAssignment>;
    };
    Views: Record<string, never>;
    Functions: {
      hse_list_checklist_templates: RPC<HSEChecklistLibraryFilter, HSEChecklistLibraryItem[]>;
      hse_get_checklist_version_details: RPC<{ version_id: string }, HSEChecklistVersionDetails>;
      hse_create_checklist_template: RPC<HSEChecklistCreateInput, HSEChecklistCreateResult[]>;
      hse_create_checklist_version: RPC<HSEChecklistVersionCreateInput, string>;
      hse_duplicate_checklist: RPC<HSEChecklistDuplicateInput, HSEChecklistCreateResult[]>;
      hse_publish_checklist_version: RPC<{ version_id: string }, HSEChecklistVersion>;
      hse_reorder_checklist_sections: RPC<HSESectionReorderInput, undefined>;
      hse_reorder_checklist_items: RPC<HSEItemReorderInput, undefined>;
      hse_list_equipment_types: RPC<{ active?: boolean | null }, HSEEquipmentTypeListItem[]>;
      hse_assign_checklist_to_equipment_type: RPC<HSEChecklistAssignmentInput, string>;
      hse_set_default_checklist_assignment: RPC<HSEDefaultChecklistInput, undefined>;
      hse_deactivate_checklist_assignment: RPC<HSEDeactivateAssignmentInput, undefined>;
      hse_get_eligible_checklists: RPC<{ equipment_type_id: string }, HSEEligibleChecklist[]>;
      hse_validate_checklist_selection: RPC<HSEChecklistSelectionInput, boolean>;
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
