import type { TFunction } from 'i18next';
import type {
  HSEEquipmentType,
  HSEEquipmentTypeCreateInput,
  HSEEquipmentTypeListItem,
  HSEEquipmentTypeUpdateInput,
} from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import { assertChecklistCode, validateChecklistMetadata } from '../../../services/hse/validation';
import { checklistError } from '../checklist/checklistModel';

export const equipmentTypeFields = [
  'code',
  'name_en',
  'name_ar',
  'description_en',
  'description_ar',
] as const;
export type EquipmentTypeField = (typeof equipmentTypeFields)[number];
export type EquipmentTypeFields = Record<EquipmentTypeField, string>;

export function equipmentTypeValues(record?: HSEEquipmentType): EquipmentTypeFields {
  return {
    code: record?.code ?? '',
    name_en: record?.name_en ?? '',
    name_ar: record?.name_ar ?? '',
    description_en: record?.description_en ?? '',
    description_ar: record?.description_ar ?? '',
  };
}

export function equipmentTypeFieldError(field: EquipmentTypeField, raw: string): string | null {
  const value = raw.trim();
  const description = field === 'description_en' || field === 'description_ar';
  if (!description && !value) return 'checklistCreate.required';
  try {
    if (field === 'code') assertChecklistCode(value);
    else validateChecklistMetadata({ [field]: value });
    return null;
  } catch {
    return field === 'code'
      ? 'checklistCreate.codeFormat'
      : description
        ? 'checklistCreate.descriptionLength'
        : 'checklistCreate.nameLength';
  }
}

export function equipmentTypeCreateInput(fields: EquipmentTypeFields): HSEEquipmentTypeCreateInput {
  return {
    code: fields.code.trim(),
    name_en: fields.name_en.trim(),
    name_ar: fields.name_ar.trim(),
    description_en: fields.description_en.trim() || null,
    description_ar: fields.description_ar.trim() || null,
    is_active: true,
  };
}

export function equipmentTypePatch(
  fields: EquipmentTypeFields,
  baseline: HSEEquipmentType,
): HSEEquipmentTypeUpdateInput {
  const values = equipmentTypeCreateInput(fields);
  return {
    ...(values.name_en !== baseline.name_en ? { name_en: values.name_en } : {}),
    ...(values.name_ar !== baseline.name_ar ? { name_ar: values.name_ar } : {}),
    ...(values.description_en !== baseline.description_en
      ? { description_en: values.description_en }
      : {}),
    ...(values.description_ar !== baseline.description_ar
      ? { description_ar: values.description_ar }
      : {}),
  };
}

export function sameEquipmentType(before: HSEEquipmentType, after: HSEEquipmentType): boolean {
  return (
    before.id.toLowerCase() === after.id.toLowerCase() &&
    before.updated_at === after.updated_at &&
    before.is_active === after.is_active &&
    equipmentTypeFields.every((field) => before[field] === after[field])
  );
}

export function filterEquipmentTypes(
  rows: HSEEquipmentTypeListItem[],
  search: string,
): HSEEquipmentTypeListItem[] {
  const needle = search.trim().toLowerCase();
  return rows.filter((row) =>
    [row.code, row.name_en, row.name_ar].some((value) => value.toLowerCase().includes(needle)),
  );
}

export function equipmentTypeError(cause: unknown, t: TFunction): string {
  if (cause instanceof HSEError) {
    if (cause.cause === 'EQUIPMENT_TYPE_CHANGED') return t('equipmentTypes.conflict');
    if (cause.code === 'DUPLICATE_RECORD') return t('equipmentTypes.duplicate');
    if (cause.code === 'NOT_FOUND') return t('equipmentTypes.missing');
    if (cause.code === 'UNAUTHORIZED') return t('equipmentTypes.sessionExpired');
    if (cause.code === 'INVALID_STATE' || cause.code === 'IMMUTABLE_RECORD')
      return t('equipmentTypes.stateChanged');
    if (cause.code !== 'UNKNOWN_ERROR') return checklistError(cause, t);
  }
  return t('equipmentTypes.failed');
}
