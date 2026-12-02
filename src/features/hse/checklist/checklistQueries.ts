import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type {
  HSEChecklistLibraryFilter,
  HSEChecklistCreateInput,
  HSEChecklistUpdateInput,
  HSEChecklistVersionDetails,
  HSEChecklistVersionCreateInput,
  HSEChecklistDuplicateInput,
  HSEChecklistSectionCreateInput,
  HSEChecklistSectionUpdateInput,
  HSESectionReorderInput,
  HSEChecklistItemCreateInput,
  HSEChecklistItemUpdateInput,
  HSEItemReorderInput,
  HSEEquipmentTypeCreateInput,
  HSEEquipmentTypeUpdateInput,
  HSEChecklistAssignmentFilter,
  HSEChecklistAssignmentInput,
  HSEDefaultChecklistInput,
  HSEDeactivateAssignmentInput,
  HSEChecklistSelectionInput,
} from '../../../domain/hseChecklist';
import { useAuth } from '../../auth/AuthProvider';
import { hseChecklistRepository } from '../../../services/hse';
import { isUUID } from '../../../services/hse/validation';
import { canLoadHSE, hseKeys } from '../queryKeys';

function useHSEEnabled(): boolean {
  const { user, hseRole, loading } = useAuth();
  return canLoadHSE(user?.id ?? null, hseRole, loading);
}

function validId(id: string | null | undefined): boolean {
  return typeof id === 'string' && isUUID(id);
}

// All keys passed here belong to the generic namespaces; legacy caches stay intact.
function refresh(client: QueryClient, ...keys: QueryKey[]) {
  return Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
}

function refreshVersion(client: QueryClient, versionId?: string, summaries = true) {
  return refresh(
    client,
    versionId ? hseKeys.genericChecklistVersion(versionId) : hseKeys.genericChecklistVersionDetails,
    ...(summaries ? [hseKeys.genericChecklistLists] : []),
  );
}

/** Deletes/reorder RPCs return no parent ID. Cached content UUIDs identify it when available. */
function cachedVersionId(
  client: QueryClient,
  id: string,
  kind: 'section' | 'item',
): string | undefined {
  const contentId = id.toLowerCase();
  return client
    .getQueriesData<HSEChecklistVersionDetails | null>({
      queryKey: hseKeys.genericChecklistVersionDetails,
    })
    .find(([, details]) =>
      details?.sections.some((section) =>
        kind === 'section'
          ? section.id.toLowerCase() === contentId
          : section.items.some((item) => item.id.toLowerCase() === contentId),
      ),
    )?.[1]?.version_id;
}

/** Template names/active state and publication also affect cached version projections. */
function refreshTemplateDetails(client: QueryClient, templateId: string) {
  return client.invalidateQueries({
    queryKey: hseKeys.genericChecklistVersionDetails,
    predicate: ({ state }) => {
      const data = state.data;
      // An unresolved query has no known template yet; conservatively refresh it.
      return (
        data == null ||
        (typeof data === 'object' &&
          'template_id' in data &&
          typeof data.template_id === 'string' &&
          data.template_id.toLowerCase() === templateId.toLowerCase())
      );
    },
  });
}

export function useHSEChecklistTemplates(filter: HSEChecklistLibraryFilter = {}, active = true) {
  const enabled = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericChecklistList(filter),
    queryFn: () => hseChecklistRepository.listChecklistTemplates(filter),
    enabled: enabled && active,
  });
}

export function useHSEChecklistTemplate(templateId: string | null | undefined, active = true) {
  const enabled = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericChecklistTemplate(templateId),
    queryFn: () => hseChecklistRepository.getChecklistTemplate(templateId ?? ''),
    enabled: enabled && active && validId(templateId),
  });
}

export function useHSEGenericChecklistVersions(
  templateId: string | null | undefined,
  active = true,
) {
  const enabled = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericChecklistVersions(templateId),
    queryFn: () => hseChecklistRepository.listChecklistVersions(templateId ?? ''),
    enabled: enabled && active && validId(templateId),
  });
}

export function useHSEGenericChecklistVersion(versionId: string | null | undefined, active = true) {
  const enabled = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericChecklistVersion(versionId),
    queryFn: () => hseChecklistRepository.getChecklistVersionDetails(versionId ?? ''),
    enabled: enabled && active && validId(versionId),
  });
}

export function useHSEEquipmentTypes(active?: boolean | null, enabled = true) {
  const allowed = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericEquipmentTypeList(active),
    queryFn: () => hseChecklistRepository.listEquipmentTypes(active),
    enabled: allowed && enabled,
  });
}

export function useHSEEquipmentType(typeId: string | null | undefined, active = true) {
  const enabled = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericEquipmentType(typeId),
    queryFn: () => hseChecklistRepository.getEquipmentType(typeId ?? ''),
    enabled: enabled && active && validId(typeId),
  });
}

export function useHSEChecklistAssignments(filter: HSEChecklistAssignmentFilter, active = true) {
  const enabled = useHSEEnabled();
  const scoped = validId(filter.equipment_type_id) || validId(filter.checklist_template_id);
  const valid =
    (filter.equipment_type_id === undefined || validId(filter.equipment_type_id)) &&
    (filter.checklist_template_id === undefined || validId(filter.checklist_template_id));
  return useQuery({
    queryKey: hseKeys.genericAssignmentList(filter),
    queryFn: () => hseChecklistRepository.listChecklistAssignments(filter),
    enabled: enabled && active && scoped && valid,
  });
}

export function useHSEEligibleChecklists(
  equipmentTypeId: string | null | undefined,
  active = true,
) {
  const enabled = useHSEEnabled();
  return useQuery({
    queryKey: hseKeys.genericEligibleChecklist(equipmentTypeId),
    queryFn: () => hseChecklistRepository.getEligibleChecklists(equipmentTypeId ?? ''),
    enabled: enabled && active && validId(equipmentTypeId),
  });
}

export function useHSEChecklistTemplateActions() {
  const client = useQueryClient();
  return {
    create: useMutation({
      mutationFn: (input: HSEChecklistCreateInput) => hseChecklistRepository.createChecklist(input),
      onSuccess: () => refresh(client, hseKeys.genericChecklistLists),
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: HSEChecklistUpdateInput }) =>
        hseChecklistRepository.updateChecklistTemplate(id, input),
      onSuccess: (record, { input }) =>
        Promise.all([
          refresh(
            client,
            hseKeys.genericChecklistLists,
            hseKeys.genericChecklistTemplate(record.id),
            hseKeys.genericEligibleChecklists,
            ...(input.is_active !== undefined
              ? [hseKeys.genericEquipmentTypeLists, hseKeys.genericAssignments]
              : []),
          ),
          refreshTemplateDetails(client, record.id),
        ]),
    }),
  };
}

export function useHSEChecklistVersionActions() {
  const client = useQueryClient();
  return {
    publish: useMutation({
      mutationFn: (versionId: string) => hseChecklistRepository.publishChecklistVersion(versionId),
      onSuccess: (record) =>
        Promise.all([
          refresh(
            client,
            hseKeys.genericChecklistLists,
            hseKeys.genericChecklistVersions(record.template_id),
            hseKeys.genericEligibleChecklists,
            hseKeys.genericEquipmentTypeLists,
          ),
          refreshTemplateDetails(client, record.template_id),
        ]),
    }),
    create: useMutation({
      mutationFn: (input: HSEChecklistVersionCreateInput) =>
        hseChecklistRepository.createChecklistVersion(input),
      onSuccess: (_versionId, input) =>
        refresh(
          client,
          hseKeys.genericChecklistVersions(input.template_id),
          hseKeys.genericChecklistLists,
        ),
    }),
    duplicate: useMutation({
      mutationFn: (input: HSEChecklistDuplicateInput) =>
        hseChecklistRepository.duplicateChecklist(input),
      onSuccess: () => refresh(client, hseKeys.genericChecklistLists),
    }),
  };
}

export function useHSEChecklistSectionActions() {
  const client = useQueryClient();
  return {
    create: useMutation({
      mutationFn: (input: HSEChecklistSectionCreateInput) =>
        hseChecklistRepository.createChecklistSection(input),
      onSuccess: (record) => refreshVersion(client, record.version_id),
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: HSEChecklistSectionUpdateInput }) =>
        hseChecklistRepository.updateChecklistSection(id, input),
      onSuccess: (record) => refreshVersion(client, record.version_id),
    }),
    delete: useMutation({
      mutationFn: (id: string) => hseChecklistRepository.deleteChecklistSection(id),
      onSuccess: (_result, id) => refreshVersion(client, cachedVersionId(client, id, 'section')),
    }),
    reorder: useMutation({
      mutationFn: (input: HSESectionReorderInput) =>
        hseChecklistRepository.reorderChecklistSections(input),
      onSuccess: (_result, input) => refreshVersion(client, input.version_id, false),
    }),
  };
}

export function useHSEChecklistItemActions() {
  const client = useQueryClient();
  return {
    create: useMutation({
      mutationFn: (input: HSEChecklistItemCreateInput) =>
        hseChecklistRepository.createChecklistItem(input),
      onSuccess: (record) => refreshVersion(client, record.version_id),
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: HSEChecklistItemUpdateInput }) =>
        hseChecklistRepository.updateChecklistItem(id, input),
      onSuccess: (record) => refreshVersion(client, record.version_id),
    }),
    delete: useMutation({
      mutationFn: (id: string) => hseChecklistRepository.deleteChecklistItem(id),
      onSuccess: (_result, id) => refreshVersion(client, cachedVersionId(client, id, 'item')),
    }),
    reorder: useMutation({
      mutationFn: (input: HSEItemReorderInput) =>
        hseChecklistRepository.reorderChecklistItems(input),
      onSuccess: (_result, input) =>
        refreshVersion(client, cachedVersionId(client, input.section_id, 'section'), false),
    }),
  };
}

export function useHSEEquipmentTypeActions() {
  const client = useQueryClient();
  return {
    create: useMutation({
      mutationFn: (input: HSEEquipmentTypeCreateInput) =>
        hseChecklistRepository.createEquipmentType(input),
      onSuccess: (record) =>
        refresh(
          client,
          hseKeys.genericEquipmentTypeLists,
          hseKeys.genericEquipmentType(record.id),
          hseKeys.genericEligibleChecklist(record.id),
        ),
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: HSEEquipmentTypeUpdateInput }) =>
        hseChecklistRepository.updateEquipmentType(id, input),
      onSuccess: (record, { input }) =>
        refresh(
          client,
          hseKeys.genericEquipmentTypeLists,
          hseKeys.genericEquipmentType(record.id),
          hseKeys.genericEligibleChecklist(record.id),
          ...(input.is_active !== undefined ? [hseKeys.genericAssignments] : []),
        ),
    }),
  };
}

export function useHSEChecklistAssignmentActions() {
  const client = useQueryClient();
  return {
    assign: useMutation({
      mutationFn: (input: HSEChecklistAssignmentInput) =>
        hseChecklistRepository.assignChecklistToEquipmentType(input),
      onSuccess: (_id, input) =>
        refresh(
          client,
          hseKeys.genericAssignments,
          hseKeys.genericEquipmentTypeLists,
          hseKeys.genericEligibleChecklist(input.equipment_type_id),
        ),
    }),
    setDefault: useMutation({
      mutationFn: (input: HSEDefaultChecklistInput) =>
        hseChecklistRepository.setDefaultChecklistAssignment(input),
      onSuccess: () =>
        refresh(
          client,
          hseKeys.genericAssignments,
          hseKeys.genericEquipmentTypeLists,
          hseKeys.genericEligibleChecklists,
        ),
    }),
    deactivate: useMutation({
      mutationFn: (input: HSEDeactivateAssignmentInput) =>
        hseChecklistRepository.deactivateChecklistAssignment(input),
      onSuccess: () =>
        refresh(
          client,
          hseKeys.genericAssignments,
          hseKeys.genericEquipmentTypeLists,
          hseKeys.genericEligibleChecklists,
        ),
    }),
  };
}

/** Explicit check only; the Boolean is never stored as inspection or query state. */
export function useHSEChecklistSelectionValidation() {
  return useMutation({
    mutationFn: (input: HSEChecklistSelectionInput) =>
      hseChecklistRepository.validateChecklistSelection(input),
  });
}
