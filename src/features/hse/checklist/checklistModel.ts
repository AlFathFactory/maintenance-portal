import type { TFunction } from 'i18next';
import type {
  ChecklistSection,
  ChecklistVersion,
  ChecklistVersionState,
} from '../../../domain/hse';
import type { HSERole } from '../../auth/hseMembership';
import { HSEError } from '../../../services/hse/errors';
import type {
  HSEChecklistTemplate,
  HSEChecklistVersion,
  HSEChecklistVersionDetails,
} from '../../../domain/hseChecklist';
import { assertChecklistReorderIds, assertUUID, isUUID } from '../../../services/hse/validation';

/** Only the fields the renderer needs; both legacy rows and generic projections fit. */
export interface ChecklistDisplayItem {
  id: string;
  check_text_en: string;
  check_text_ar?: string | null;
  description_en?: string | null;
  description_ar?: string | null;
}

export interface ChecklistDisplaySection {
  id: string;
  name_en: string;
  name_ar: string;
  description_en?: string | null;
  description_ar?: string | null;
  items: ChecklistDisplayItem[];
}

export function checklistText(
  english: string | null | undefined,
  arabic: string | null | undefined,
  language: string,
): string {
  return (
    (language === 'ar' ? arabic?.trim() : english?.trim()) ||
    (language === 'ar' ? english?.trim() : arabic?.trim()) ||
    ''
  );
}

export function resolveChecklistVersion(
  versions: HSEChecklistVersion[],
  requested: string | null,
): HSEChecklistVersion | null {
  if (requested !== null) {
    return isUUID(requested)
      ? (versions.find((version) => version.id.toLowerCase() === requested.toLowerCase()) ?? null)
      : null;
  }
  const ordered = [...versions].sort(
    (a, b) => b.version_number - a.version_number || a.id.localeCompare(b.id),
  );
  return (
    ordered.find((version) => version.state === 'published') ??
    ordered.find((version) => version.state === 'draft') ??
    ordered[0] ??
    null
  );
}

export function checklistDate(value: string | null, language: string, t: TFunction): string {
  if (!value || !Number.isFinite(Date.parse(value))) return t('checklistDetails.noDate');
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'medium',
    timeZone: 'Africa/Cairo',
  }).format(new Date(value));
}

export function selectedVersion(
  versions: ChecklistVersion[],
  requested: string | null,
): number | null {
  if (requested !== null) {
    const number = Number(requested);
    return Number.isInteger(number) && number > 0 ? number : null;
  }
  return (
    versions.find((version) => version.state === 'published')?.version ??
    versions[0]?.version ??
    null
  );
}

export function canEditChecklist(role: HSERole | null, state: ChecklistVersionState): boolean {
  return role === 'hse_engineer' && state === 'draft';
}

/** AuthProvider supplies only verified active roles. Missing metadata fails closed. */
export function canEditGenericChecklist(
  role: HSERole | null,
  template: HSEChecklistTemplate | null | undefined,
  version: HSEChecklistVersion | null | undefined,
  details: HSEChecklistVersionDetails | null | undefined,
): boolean {
  return Boolean(
    role === 'hse_engineer' &&
    template?.is_active === true &&
    version?.state === 'draft' &&
    version.legacy_chain_version === null &&
    details?.state === 'draft' &&
    details.legacy_chain_version === null &&
    details.is_active === true &&
    isUUID(template.id) &&
    isUUID(version.id) &&
    Number.isInteger(version.version_number) &&
    version.version_number > 0 &&
    version.template_id?.toLowerCase() === template.id.toLowerCase() &&
    details.template_id?.toLowerCase() === template.id.toLowerCase() &&
    details.version_id?.toLowerCase() === version.id.toLowerCase() &&
    details.version_number === version.version_number,
  );
}

/** Publication has the same membership, identity and native Draft requirements as editing. */
export const canPublishGenericChecklist = canEditGenericChecklist;

/** Verified RPC contract: Published/Archived sources, including imports; one Draft per template. */
export function canCreateGenericChecklistVersion(
  role: HSERole | null,
  template: HSEChecklistTemplate | null | undefined,
  source: HSEChecklistVersion | null | undefined,
  details: HSEChecklistVersionDetails | null | undefined,
  versions: HSEChecklistVersion[] | undefined,
): boolean {
  return Boolean(
    role === 'hse_engineer' &&
    template?.is_active === true &&
    details?.is_active === true &&
    source &&
    (source.state === 'published' || source.state === 'archived') &&
    details.state === source.state &&
    (source.legacy_chain_version === null ||
      (typeof source.legacy_chain_version === 'number' &&
        Number.isInteger(source.legacy_chain_version) &&
        source.legacy_chain_version > 0)) &&
    details.legacy_chain_version === source.legacy_chain_version &&
    isUUID(template.id) &&
    isUUID(source.id) &&
    Number.isInteger(source.version_number) &&
    source.version_number > 0 &&
    source.template_id?.toLowerCase() === template.id.toLowerCase() &&
    details.template_id?.toLowerCase() === template.id.toLowerCase() &&
    details.version_id?.toLowerCase() === source.id.toLowerCase() &&
    details.version_number === source.version_number &&
    versions?.some(
      (version) =>
        version.id.toLowerCase() === source.id.toLowerCase() &&
        version.template_id.toLowerCase() === template.id.toLowerCase() &&
        version.state === source.state &&
        version.legacy_chain_version === source.legacy_chain_version,
    ) &&
    !versions.some(
      (version) =>
        version.template_id.toLowerCase() === template.id.toLowerCase() &&
        version.state === 'draft',
    ),
  );
}

export function checklistVersionError(
  cause: unknown,
  action: 'publish' | 'create',
  t: TFunction,
): string {
  if (cause instanceof HSEError) {
    const detail = cause.cause;
    const message =
      detail && typeof detail === 'object' && 'message' in detail ? String(detail.message) : '';
    if (cause.code === 'DUPLICATE_RECORD')
      return t(
        action === 'create'
          ? 'checklistLifecycle.existingDraft'
          : 'checklistLifecycle.stateChanged',
      );
    if (cause.code === 'IMMUTABLE_RECORD') return t('checklistLifecycle.protected');
    if (cause.code === 'NOT_FOUND') return t('checklistLifecycle.unavailable');
    if (cause.code === 'INVALID_STATE' || cause.code === 'INVALID_INPUT') {
      if (action === 'publish' && /must contain sections|section must contain/i.test(message))
        return t('checklistLifecycle.incomplete');
      if (action === 'publish' && /ordering must be contiguous/i.test(message))
        return t('checklistLifecycle.ordering');
      return t('checklistLifecycle.stateChanged');
    }
  }
  return checklistError(cause, t);
}

export function nextSortOrder(orders: number[]): number {
  return orders.reduce((highest, order) => Math.max(highest, order), 0) + 1;
}

export type ChecklistMoveDirection = -1 | 1;

/** Full UUID sequence for an adjacent move; a boundary is a no-op, never a write. */
export function moveChecklistId(
  entries: readonly { id: string }[],
  id: string,
  direction: ChecklistMoveDirection,
): string[] | null {
  const ids = entries.map((entry) => entry.id);
  assertChecklistReorderIds(ids);
  assertUUID(id);
  if (direction !== -1 && direction !== 1) throw new HSEError('INVALID_INPUT');
  const index = ids.findIndex((value) => value.toLowerCase() === id.toLowerCase());
  if (index < 0) throw new HSEError('NOT_FOUND');
  const destination = index + direction;
  if (destination < 0 || destination >= ids.length) return null;
  [ids[index], ids[destination]] = [ids[destination], ids[index]];
  return ids;
}

export function hasChecklistOrderGaps(entries: readonly { sort_order: number }[]): boolean {
  return entries.some((entry, index) => entry.sort_order !== index + 1);
}

export function sameChecklistOrder(
  before: readonly { id: string; sort_order: number }[],
  after: readonly { id: string; sort_order: number }[],
): boolean {
  return (
    before.length === after.length &&
    before.every(
      (entry, index) =>
        entry.id.toLowerCase() === after[index].id.toLowerCase() &&
        entry.sort_order === after[index].sort_order,
    )
  );
}

export function checklistOrderError(cause: unknown, t: TFunction): string {
  if (cause instanceof HSEError) {
    if (['INVALID_INPUT', 'NOT_FOUND', 'DUPLICATE_RECORD'].includes(cause.code))
      return t('checklistOrder.conflict');
    if (cause.code === 'IMMUTABLE_RECORD' || cause.code === 'INVALID_STATE')
      return t('checklistLifecycle.stateChanged');
    if (cause.code !== 'UNKNOWN_ERROR') return checklistError(cause, t);
  }
  return t('checklistOrder.failed');
}

export function assertUniqueSectionKey(
  sections: Pick<ChecklistSection, 'id' | 'section_key'>[],
  key: string,
  currentId?: string,
): void {
  if (sections.some((section) => section.id !== currentId && section.section_key === key))
    throw new HSEError('DUPLICATE_RECORD', { cause: 'SECTION_KEY' });
}

export function checklistError(cause: unknown, t: TFunction): string {
  if (cause instanceof HSEError) {
    if (cause.code === 'UNAUTHORIZED') return t('checklistUI.sessionExpired');
    if (cause.code === 'INVALID_INPUT') return t('checklistUI.invalid');
    if (cause.code === 'DUPLICATE_RECORD') return t('checklistUI.duplicateOrder');
    if (cause.code === 'NOT_FOUND') return t('checklistEditor.missing');
    if (cause.code === 'IMMUTABLE_RECORD' || cause.code === 'INVALID_STATE')
      return t('checklistEditor.noLongerEditable');
    if (cause.code === 'FORBIDDEN') return t('errors.forbidden');
    if (cause.code === 'NETWORK_ERROR') return t('errors.network');
    if (cause.code === 'SUPABASE_UNAVAILABLE') return t('errors.supabaseUnavailable');
  }
  return t('checklistUI.failed');
}
