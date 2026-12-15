import type { TFunction } from 'i18next';
import type { InspectionResultValue, InspectionStatus } from '../../../domain/hse';
import { HSEError } from '../../../services/hse/errors';

export const inspectionPageSize = 20;
export const inspectorAttestation =
  'Inspector attests that the recorded checklist responses are accurate to their knowledge.';

export function inspectionPath(id: string): string {
  return `/hse/inspections/${id}`;
}
export function inspectionEditPath(id: string): string {
  return `/hse/inspections/${id}/edit`;
}
export function inspectionNewPath(chainId?: string): string {
  return chainId
    ? `/hse/inspections/new?chainId=${encodeURIComponent(chainId)}`
    : '/hse/inspections/new';
}
export function resultLabel(value: InspectionResultValue | undefined, t: TFunction): string {
  if (value === 'OK') return t('inspectionUI.ok');
  if (value === 'Faulty') return t('inspectionUI.faulty');
  if (value === 'N/A') return t('inspectionUI.notApplicable');
  return t('inspectionUI.unanswered');
}
export function inspectionStatus(status: InspectionStatus, t: TFunction): string {
  return t(`inspectionUI.${status}`);
}
export function inspectionError(cause: unknown, t: TFunction): string {
  return t(inspectionErrorKey(cause));
}

export function inspectionErrorKey(cause: unknown): string {
  if (cause instanceof HSEError) {
    if (cause.code === 'FORBIDDEN') return 'errors.forbidden';
    if (cause.code === 'UNAUTHORIZED') return 'hse.sessionExpired';
    if (cause.code === 'NETWORK_ERROR') return 'errors.network';
    if (cause.code === 'SUPABASE_UNAVAILABLE') return 'errors.supabaseUnavailable';
    if (cause.code === 'INCOMPLETE_INSPECTION') return 'inspectionUI.completeToSign';
    if (cause.code === 'MISSING_SIGNATURE') return 'inspectionUI.submitFailed';
    if (cause.code === 'INVALID_INPUT' || cause.code === 'INVALID_STATE')
      return 'inspectionUI.failed';
  }
  return 'inspectionUI.failed';
}
