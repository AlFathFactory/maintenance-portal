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
import { isUUID } from '../../../services/hse/validation';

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
    version.template_id?.toLowerCase() === template.id.toLowerCase() &&
    details.template_id?.toLowerCase() === template.id.toLowerCase() &&
    details.version_id?.toLowerCase() === version.id.toLowerCase() &&
    details.version_number === version.version_number,
  );
}

export function nextSortOrder(orders: number[]): number {
  return orders.reduce((highest, order) => Math.max(highest, order), 0) + 1;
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
