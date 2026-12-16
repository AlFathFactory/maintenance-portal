import type {
  ChainCreateInput,
  ChainUpdateInput,
  ScrapChainInput,
  ChecklistSectionCreateInput,
  ChecklistSectionUpdateInput,
  ChecklistItemCreateInput,
  ChecklistItemUpdateInput,
  InspectionResultValue,
} from '../../domain/hse';
import { HSEError } from './errors';
import type {
  HSEChecklistCreateInput,
  HSEChecklistUpdateInput,
  HSEChecklistSectionCreateInput,
  HSEChecklistSectionUpdateInput,
  HSEChecklistItemCreateInput,
  HSEChecklistItemUpdateInput,
  HSEEquipmentTypeCreateInput,
} from '../../domain/hseChecklist';

export function isUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function assertUUID(value: string): void {
  if (!isUUID(value)) throw new HSEError('INVALID_INPUT');
}

export function assertDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new HSEError('INVALID_INPUT');
  }
  const parsed = new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10);
  if (parsed !== value) throw new HSEError('INVALID_INPUT');
}

export function assertPositiveInteger(value: number): void {
  if (!Number.isInteger(value) || value < 1) throw new HSEError('INVALID_INPUT');
}

function assertNonempty(value: string, maxLength?: number): void {
  if (!value.trim() || value !== value.trim() || (maxLength && value.length > maxLength)) {
    throw new HSEError('INVALID_INPUT');
  }
}

export function validateChainFields(input: ChainUpdateInput): void {
  if (![1, 2, 3, 4].includes(input.number_of_legs)) throw new HSEError('INVALID_INPUT');
  if (!Number.isFinite(input.working_load_limit_tons) || input.working_load_limit_tons <= 0)
    throw new HSEError('INVALID_INPUT');
  if (!Number.isFinite(input.length_m) || input.length_m <= 0) throw new HSEError('INVALID_INPUT');
  assertDate(input.start_working_date);
}

export function validateChainCreate(input: ChainCreateInput): void {
  assertNonempty(input.tag_no, 100);
  validateChainFields(input);
  if (input.replaces_chain_id) assertUUID(input.replaces_chain_id);
}

export function validateScrap(input: ScrapChainInput, startWorkingDate: string): void {
  assertUUID(input.chainId);
  assertDate(input.scrappingDate);
  if (input.scrappingDate < startWorkingDate) throw new HSEError('INVALID_INPUT');
  if (input.reason && input.reason !== input.reason.trim()) throw new HSEError('INVALID_INPUT');
  if (input.replacement) validateChainFields(input.replacement);
}

export function validateSectionCreate(input: ChecklistSectionCreateInput): void {
  assertPositiveInteger(input.template_version);
  assertPositiveInteger(input.sort_order);
  assertNonempty(input.section_key);
  assertNonempty(input.name_en);
  assertNonempty(input.name_ar);
}

export function validateSectionUpdate(input: ChecklistSectionUpdateInput): void {
  if (!Object.keys(input).length) throw new HSEError('INVALID_INPUT');
  if (input.sort_order !== undefined) assertPositiveInteger(input.sort_order);
  for (const value of [input.section_key, input.name_en, input.name_ar]) {
    if (value !== undefined) assertNonempty(value);
  }
}

export function validateItemCreate(input: ChecklistItemCreateInput): void {
  assertPositiveInteger(input.template_version);
  assertUUID(input.section_id);
  assertPositiveInteger(input.sort_order);
  assertNonempty(input.check_text_en);
}

export function validateItemUpdate(input: ChecklistItemUpdateInput): void {
  if (!Object.keys(input).length) throw new HSEError('INVALID_INPUT');
  if (input.sort_order !== undefined) assertPositiveInteger(input.sort_order);
  if (input.check_text_en !== undefined) assertNonempty(input.check_text_en);
}

export function assertInspectionResult(value: string): asserts value is InspectionResultValue {
  if (value !== 'OK' && value !== 'Faulty' && value !== 'N/A') throw new HSEError('INVALID_INPUT');
}

export function pageRange(offset = 0, limit = 50): [number, number] {
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new HSEError('INVALID_INPUT');
  return [offset, offset + limit - 1];
}

// Generic checklist validators are separate from legacy numeric Chain inputs.
const descriptions = ['description_en', 'description_ar'];
const names = ['name_en', 'name_ar'];

function assertFields(input: object, allowed: string[], patch = false): void {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !allowed.includes(key)) ||
    (patch && !Object.values(input).some((value) => value !== undefined))
  )
    throw new HSEError('INVALID_INPUT');
}

function assertChecklistText(value: unknown, max: number): void {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > max)
    throw new HSEError('INVALID_INPUT');
}

function assertDescriptions(input: {
  description_en?: string | null;
  description_ar?: string | null;
}): void {
  for (const value of [input.description_en, input.description_ar]) {
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== 'string' || [...value].length > 4000)
    )
      throw new HSEError('INVALID_INPUT');
  }
}

export function assertChecklistActive(value: unknown, nullable = false): void {
  if (value !== undefined && !(nullable && value === null) && typeof value !== 'boolean')
    throw new HSEError('INVALID_INPUT');
}

export function assertChecklistCode(value: string): void {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_]{1,79}$/.test(value))
    throw new HSEError('INVALID_INPUT');
}

export function validateChecklistMetadata(input: HSEChecklistUpdateInput): void {
  assertFields(input, [...names, ...descriptions, 'is_active'], true);
  if (input.name_en !== undefined) assertChecklistText(input.name_en, 200);
  if (input.name_ar !== undefined) assertChecklistText(input.name_ar, 200);
  assertDescriptions(input);
  assertChecklistActive(input.is_active);
}

export function validateChecklistCreate(input: HSEChecklistCreateInput): void {
  assertFields(input, ['code', ...names, ...descriptions]);
  assertChecklistCode(input.code);
  assertChecklistText(input.name_en, 200);
  assertChecklistText(input.name_ar, 200);
  assertDescriptions(input);
}

export function validateEquipmentTypeCreate(input: HSEEquipmentTypeCreateInput): void {
  assertFields(input, ['code', ...names, ...descriptions, 'is_active']);
  assertChecklistCode(input.code);
  assertChecklistText(input.name_en, 200);
  assertChecklistText(input.name_ar, 200);
  assertDescriptions(input);
  assertChecklistActive(input.is_active);
}

function assertSectionKey(value: string): void {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_]{0,79}$/.test(value))
    throw new HSEError('INVALID_INPUT');
}

function assertChecklistOrder(value: number): void {
  assertPositiveInteger(value);
  if (value > 2_147_483_647) throw new HSEError('INVALID_INPUT');
}

export function validateGenericSectionCreate(input: HSEChecklistSectionCreateInput): void {
  assertFields(input, ['version_id', 'section_key', 'sort_order', ...names, ...descriptions]);
  assertUUID(input.version_id);
  assertSectionKey(input.section_key);
  assertChecklistOrder(input.sort_order);
  assertChecklistText(input.name_en, 200);
  assertChecklistText(input.name_ar, 200);
  assertDescriptions(input);
}

export function validateGenericSectionUpdate(input: HSEChecklistSectionUpdateInput): void {
  assertFields(input, ['section_key', ...names, ...descriptions], true);
  if (input.section_key !== undefined) assertSectionKey(input.section_key);
  if (input.name_en !== undefined) assertChecklistText(input.name_en, 200);
  if (input.name_ar !== undefined) assertChecklistText(input.name_ar, 200);
  assertDescriptions(input);
}

function validateGenericItemText(input: HSEChecklistItemUpdateInput): void {
  if (input.check_text_en !== undefined) assertChecklistText(input.check_text_en, 2000);
  if (input.check_text_ar !== undefined && input.check_text_ar !== null)
    assertChecklistText(input.check_text_ar, 2000);
  assertDescriptions(input);
}

export function validateGenericItemCreate(input: HSEChecklistItemCreateInput): void {
  assertFields(input, [
    'version_id',
    'section_id',
    'sort_order',
    'check_text_en',
    'check_text_ar',
    ...descriptions,
  ]);
  assertUUID(input.version_id);
  assertUUID(input.section_id);
  assertChecklistOrder(input.sort_order);
  assertChecklistText(input.check_text_en, 2000);
  validateGenericItemText(input);
}

export function validateGenericItemUpdate(input: HSEChecklistItemUpdateInput): void {
  assertFields(input, ['check_text_en', 'check_text_ar', ...descriptions], true);
  validateGenericItemText(input);
}

export function validateChecklistPagination(offset = 0, limit = 25): void {
  pageRange(offset, limit);
  if (offset > 1_000_000) throw new HSEError('INVALID_INPUT');
}

export function validateChecklistSearch(search: string | null | undefined): void {
  if (search !== undefined && search !== null && typeof search !== 'string')
    throw new HSEError('INVALID_INPUT');
}

export function assertChecklistReorderIds(ids: string[]): void {
  if (!Array.isArray(ids)) throw new HSEError('INVALID_INPUT');
  for (const id of ids) {
    if (typeof id !== 'string') throw new HSEError('INVALID_INPUT');
    assertUUID(id);
  }
  // UUID equality is case-insensitive in PostgreSQL.
  if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length)
    throw new HSEError('INVALID_INPUT');
}
