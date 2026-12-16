import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { HSEShell } from '../../../src/app/HSEShell';
import { RequireHSE } from '../../../src/features/auth/RequireHSE';
import { ChecklistManagementPage } from '../../../src/features/hse/checklist/ChecklistManagementPage';
import { ChecklistDetailsPage } from '../../../src/features/hse/checklist/ChecklistDetailsPage';
import { SectionDialog } from '../../../src/features/hse/checklist/SectionDialog';
import { CheckpointDialog } from '../../../src/features/hse/checklist/CheckpointDialog';
import {
  DeleteChecklistDialog,
  type DeleteTarget,
} from '../../../src/features/hse/checklist/DeleteChecklistDialog';
import { ChecklistContent } from '../../../src/features/hse/checklist/ChecklistContent';
import type { ChecklistSectionWithItems } from '../../../src/domain/hse';
import { ToastProvider } from '../../../src/shared/ui/ToastProvider';
import type {
  HSESectionReorderInput,
  HSEItemReorderInput,
  HSEChecklistSectionCreateInput,
  HSEChecklistSectionUpdateInput,
  HSEChecklistItemCreateInput,
  HSEChecklistItemUpdateInput,
  HSEChecklistLibraryFilter,
  HSEChecklistLibraryItem,
  HSEChecklistCreateInput,
  HSEChecklistCreateResult,
  HSEChecklistTemplate,
  HSEChecklistVersion,
  HSEChecklistVersionDetails,
  HSEChecklistVersionCreateInput,
} from '../../../src/domain/hseChecklist';
import type { HSERole } from '../../../src/features/auth/hseMembership';
import { HSEError, type HSEErrorCode } from '../../../src/services/hse/errors';
import '../../../src/i18n';
import '../../../src/styles/globals.css';
import '../../../src/app/AppShell.css';
import '../../../src/features/hse/hse.css';
import '../../../src/shared/styles/buttons.css';
import '../../../src/shared/styles/components.css';
import '../../../src/shared/styles/modal.css';
import '../../../src/shared/styles/forms.css';

const options = new URLSearchParams(location.search);
const role: HSERole | null =
  options.get('role') === 'anonymous'
    ? null
    : options.get('role') === 'supervisor'
      ? 'hse_supervisor'
      : 'hse_engineer';
export function useAuth() {
  const snapshot = React.useSyncExternalStore(
    (listener) => {
      authListeners.add(listener);
      return () => {
        authListeners.delete(listener);
      };
    },
    () => authSnapshot,
  );
  return {
    ...snapshot,
    isAdmin: false,
    error: null,
    loading: false,
    signOut: async () => {},
  };
}
let authSnapshot = {
  user: role ? { id: 'member', email: 'hse@example.test' } : null,
  hseRole: role,
};
const authListeners = new Set<() => void>();

const detailIds = {
  template: '00000000-0000-4000-8000-000000000001',
  otherTemplate: '00000000-0000-4000-8000-000000000002',
  archived: '11111111-1111-4111-8111-111111111111',
  published: '22222222-2222-4222-8222-222222222222',
  draft: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  otherVersion: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  createdTemplate: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  createdVersion: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  clonedVersion: 'f4444444-4444-4444-8444-444444444444',
};
type DetailStage = 'template' | 'versions' | 'content';
const detailMode = options.get('detail');
let draftState: HSEChecklistVersion['state'] = 'draft';
let draftImported: number | null = null;
const detailFailures = new Map<DetailStage, HSEErrorCode>();
const detailDelays = new Map<DetailStage, number>();
for (const stage of ['template', 'versions', 'content'] as const) {
  if (detailMode === `error-${stage}`) detailFailures.set(stage, 'FORBIDDEN');
  if (detailMode === `loading-${stage}`) detailDelays.set(stage, 60_000);
}
async function detailResponse<T>(method: DetailStage, id: string, value: T): Promise<T> {
  window.checklistLibraryTest.detailCalls.push({ method, id });
  await detailHolds.get(method)?.promise;
  const delay = detailDelays.get(method);
  if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
  const failure = detailFailures.get(method);
  if (failure) throw new HSEError(failure, { cause: 'sensitive database diagnostic' });
  return value;
}
const timestamp = '2026-12-01T10:00:00Z';
function seedVersions(templateId: string): HSEChecklistVersion[] {
  if (detailMode === 'noVersions') return [];
  const versions: HSEChecklistVersion[] = [
    [detailIds.draft, 3, 'draft'],
    [detailIds.published, 2, 'published'],
    [detailIds.archived, 1, 'archived'],
  ].map(([id, number, state]) => ({
    id: String(id),
    template_id: templateId,
    version_number: Number(number),
    state: state === 'draft' ? 'draft' : state === 'published' ? 'published' : 'archived',
    created_at: timestamp,
    created_by: null,
    published_by: null,
    published_at: state === 'draft' ? null : timestamp,
    legacy_chain_version: null,
  }));
  if (templateId === detailIds.createdTemplate)
    return [{ ...versions[0], id: detailIds.createdVersion, version_number: 1 }];
  if (templateId !== detailIds.template) return [{ ...versions[1], id: detailIds.otherVersion }];
  if (detailMode === 'legacy')
    return versions
      .filter((v) => v.version_number < 3)
      .map((v) => ({
        ...v,
        state: v.version_number === 1 ? 'published' : 'draft',
        legacy_chain_version: v.version_number,
        published_at: v.version_number === 1 ? timestamp : null,
      }));
  if (detailMode === 'inactive') rows[0].is_active = false;
  versions[0].state = draftState;
  versions[0].legacy_chain_version = draftImported;
  if (detailMode === 'draftOnly') return [versions[0]];
  if (['noDraft', 'longNoDraft', 'importedSource'].includes(detailMode ?? '')) {
    if (detailMode === 'importedSource') versions[1].legacy_chain_version = 1;
    return versions.filter((version) => version.state !== 'draft');
  }
  if (detailMode === 'noPublished') versions[1].state = 'archived';
  if (detailMode === 'archived')
    versions.forEach((version) => {
      version.state = 'archived';
    });
  if (detailMode === 'missingDates')
    return versions.map((version) => ({ ...version, created_at: '', published_at: null }));
  if (detailMode === 'foreignList')
    versions.unshift({
      ...versions[1],
      id: detailIds.otherVersion,
      template_id: detailIds.otherTemplate,
    });
  return versions;
}
const versionRecords = new Map<string, HSEChecklistVersion[]>();
function detailVersions(templateId: string) {
  return versionRecords.get(templateId) ?? seedVersions(templateId);
}
function baseDetailContent(versionId: string): HSEChecklistVersionDetails | null {
  if (detailMode === 'contentMissing') return null;
  const templateId =
    versionId === detailIds.createdVersion
      ? detailIds.createdTemplate
      : versionId === detailIds.otherVersion
        ? detailIds.otherTemplate
        : detailIds.template;
  const version = detailVersions(templateId).find((version) => version.id === versionId);
  if (!version) return null;
  const sections: HSEChecklistVersionDetails['sections'] = [
    {
      id: 'd1111111-1111-4111-8111-111111111111',
      section_key: 'condition',
      sort_order: 1,
      name_en: 'Condition',
      name_ar: 'الحالة',
      description_en: 'Check equipment condition.',
      description_ar: null,
      items: [
        {
          id: 'e1111111-1111-4111-8111-111111111111',
          check_text_en: 'Inspect hook',
          check_text_ar: 'افحص الخطاف',
          sort_order: 1,
          description_en: 'Look for damage.',
          description_ar: 'ابحث عن التلف.',
        },
        {
          id: 'e2222222-2222-4222-8222-222222222222',
          check_text_en: 'Inspect latch',
          check_text_ar: null,
          sort_order: 2,
          description_en: null,
          description_ar: null,
        },
      ],
    },
    {
      id: 'd2222222-2222-4222-8222-222222222222',
      section_key: 'identification',
      sort_order: 2,
      name_en: 'Identification',
      name_ar: 'بيانات التعريف',
      description_en: null,
      description_ar: null,
      items: [
        {
          id: 'e3333333-3333-4333-8333-333333333333',
          check_text_en: 'Read tag',
          check_text_ar: 'اقرأ البطاقة',
          sort_order: 1,
          description_en: null,
          description_ar: null,
        },
      ],
    },
  ];
  if (['ordering', 'orderingGaps', 'orderingLong'].includes(detailMode ?? '')) {
    sections.push({
      ...sections[1],
      id: 'd3333333-3333-4333-8333-333333333333',
      section_key: 'review',
      name_en: 'Final review',
      name_ar: sections[1].name_ar,
      sort_order: 3,
      items: [
        {
          ...sections[1].items[0],
          id: 'e6666666-6666-4666-8666-666666666666',
          check_text_en: 'Complete review',
        },
      ],
    });
    sections[0].items.push({
      ...sections[0].items[0],
      id: 'e4444444-4444-4444-8444-444444444444',
      check_text_en: 'Inspect chain',
      sort_order: 3,
    });
    sections[1].items.push({
      ...sections[1].items[0],
      id: 'e5555555-5555-4555-8555-555555555555',
      check_text_en: 'Check serial',
      sort_order: 2,
    });
  } else if (version.version_number === 3) sections.splice(1);
  if (
    version.version_number === 3 &&
    !['ordering', 'orderingGaps', 'orderingLong'].includes(detailMode ?? '')
  )
    sections[0].items.splice(1);
  if (detailMode === 'empty') sections.splice(0);
  if (templateId === detailIds.createdTemplate) sections.splice(0);
  if (detailMode === 'emptySection') sections[1].items.splice(0);
  if (['orderingGaps', 'orderingSingleton'].includes(detailMode ?? '')) {
    sections.forEach((section, index) => {
      section.sort_order = index * 3 + 3;
      section.items.forEach((item, pointIndex) => {
        item.sort_order = pointIndex * 3 + 3;
      });
    });
  }
  if (detailMode === 'orderingLong')
    sections.forEach((section) => {
      section.name_en = 'LongSectionName'.repeat(12);
      section.name_ar = section.name_ar.repeat(15);
      section.items.forEach((item) => {
        item.check_text_en = 'LongCheckpointText'.repeat(15);
        item.check_text_ar = (item.check_text_ar ?? section.name_ar).repeat(3);
      });
    });
  if (detailMode === 'draftEmptySection') sections[0].items.splice(0);
  if (detailMode === 'orderingGap') sections[0].sort_order = 3;
  if (detailMode === 'long' || detailMode === 'longNoDraft') {
    sections[0].name_en = 'LongSectionName'.repeat(20);
    sections[0].name_ar = 'اسمقسمطويل'.repeat(20);
    sections[0].items[0].check_text_en = 'LongCheckpointText'.repeat(30);
    sections[0].items[0].check_text_ar = 'نصفحصطويل'.repeat(30);
  }
  return {
    template_id: detailMode === 'foreignContent' ? detailIds.otherTemplate : templateId,
    template_code: 'chain_sling',
    name_en: 'Chain inspection',
    name_ar: 'فحص السلاسل',
    version_id: detailMode === 'wrongVersionContent' ? detailIds.otherVersion : versionId,
    version_number: version.version_number,
    state: version.state,
    legacy_chain_version: version.legacy_chain_version,
    is_active: rows.find((row) => row.template_id === templateId)?.is_active === true,
    sections,
  };
}

const editedContent = new Map<string, HSEChecklistVersionDetails>();
function detailContent(versionId: string) {
  const base = baseDetailContent(versionId);
  const edited = editedContent.get(versionId);
  return base && edited ? { ...base, sections: edited.sections } : base;
}
let mutationFailure: HSEErrorCode | null = null;
let mutationMessage = 'sensitive database diagnostic';
const detailHolds = new Map<DetailStage, { promise: Promise<void>; release(): void }>();
let mutationHold: Promise<void> | null = null;
let releaseMutation: (() => void) | undefined;
async function mutate(method: string, input: unknown) {
  window.checklistLibraryTest.mutationCalls.push({ method, input });
  await mutationHold;
  if (mutationFailure) throw new HSEError(mutationFailure, { cause: { message: mutationMessage } });
}
function mutableDetails(versionId: string) {
  const details = detailContent(versionId);
  if (!details) throw new HSEError('NOT_FOUND');
  editedContent.set(versionId, details);
  return details;
}
function findSection(id: string) {
  for (const version of [detailIds.draft, detailIds.createdVersion, detailIds.clonedVersion]) {
    if (!detailContent(version)) continue;
    const details = mutableDetails(version);
    const section = details.sections.find((entry) => entry.id === id);
    if (section) return { details, section };
  }
  throw new HSEError('NOT_FOUND');
}
function findItem(id: string) {
  for (const version of [detailIds.draft, detailIds.createdVersion, detailIds.clonedVersion]) {
    if (!detailContent(version)) continue;
    const details = mutableDetails(version);
    for (const section of details.sections) {
      const item = section.items.find((entry) => entry.id === id);
      if (item) return { details, section, item };
    }
  }
  throw new HSEError('NOT_FOUND');
}
function updateCounts(details: HSEChecklistVersionDetails) {
  const row = rows.find((row) => row.template_id === details.template_id);
  if (row && (detailMode === 'draftOnly' || row.published_version === null)) {
    row.section_count = details.sections.length;
    row.point_count = details.sections.reduce((sum, section) => sum + section.items.length, 0);
  }
}

const legacySections: ChecklistSectionWithItems[] = [
  {
    id: 'legacy-section',
    template_version: 1,
    section_key: 'legacy',
    sort_order: 1,
    name_en: 'Legacy section',
    name_ar: 'قسم قديم',
    created_at: timestamp,
    items: [
      {
        id: 'legacy-item',
        section_id: 'legacy-section',
        template_version: 1,
        check_text_en: 'Legacy checkpoint',
        sort_order: 1,
        created_at: timestamp,
      },
    ],
  },
];
function LegacyRenderer() {
  return (
    <section className="checklist-page">
      <ChecklistContent
        sections={legacySections}
        editable
        onEditSection={(section) => {
          window.checklistLibraryTest.legacyActions.push(`section:${section.template_version}`);
        }}
        onEditItem={(item) => {
          window.checklistLibraryTest.legacyActions.push(`item:${item.template_version}`);
        }}
      />
    </section>
  );
}

function LegacyEditor() {
  const [dialog, setDialog] = React.useState<'section' | 'item' | DeleteTarget | null>(null);
  const section = { ...legacySections[0], id: 'd1111111-1111-4111-8111-111111111111' };
  return (
    <section className="checklist-page">
      <button onClick={() => setDialog('section')}>Legacy add section</button>
      <button onClick={() => setDialog('item')}>Legacy add checkpoint</button>
      <button onClick={() => setDialog({ kind: 'section', section })}>Legacy delete section</button>
      {dialog === 'section' && (
        <SectionDialog version={1} sections={[section]} onClose={() => setDialog(null)} />
      )}
      {dialog === 'item' && <CheckpointDialog section={section} onClose={() => setDialog(null)} />}
      {typeof dialog === 'object' && dialog && (
        <DeleteChecklistDialog target={dialog} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}
export const hseRepository = Object.fromEntries(
  [
    'createChecklistSection',
    'updateChecklistSection',
    'deleteChecklistSection',
    'createChecklistItem',
    'updateChecklistItem',
    'deleteChecklistItem',
  ].map((method) => [
    method,
    async (...input: unknown[]) => {
      window.checklistLibraryTest.legacyMutationCalls.push({ method, input });
      return {};
    },
  ]),
);

const rows: HSEChecklistLibraryItem[] = Array.from({ length: 26 }, (_, index) => ({
  template_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  code: index === 0 ? 'chain_sling' : `checklist_${index + 1}`,
  name_en: index === 0 ? 'Chain inspection' : index === 1 ? '' : `Checklist ${index + 1}`,
  name_ar: index === 0 ? 'فحص السلاسل' : index === 2 ? '' : `قائمة الفحص ${index + 1}`,
  description_en: index === 1 ? null : 'Inspection criteria for safe equipment operation.',
  description_ar: index === 0 ? 'معايير الفحص للتشغيل الآمن للمعدات.' : null,
  is_active: index % 2 === 0,
  latest_version: index === 1 ? null : 2,
  published_version: index === 1 || index === 3 ? null : 1,
  draft_version: index === 1 ? null : 2,
  section_count: index === 1 ? 0 : 3,
  point_count: index === 1 ? 0 : 15,
  total_count: 26,
}));
if (options.get('mode') === 'long') {
  rows[0].name_en = 'VeryLongChecklistName'.repeat(12);
  rows[0].name_ar = 'قائمةفحصطويلة'.repeat(12);
  rows[0].code = 'LONG_CODE_'.repeat(20);
  rows[0].description_en = 'Long equipment checklist description. '.repeat(30);
  rows[0].description_ar = 'وصف طويل لقائمة فحص المعدات. '.repeat(30);
}
if (options.get('mode') === 'empty') rows.splice(0);
let failure: HSEErrorCode | null = options.get('mode') === 'error' ? 'FORBIDDEN' : null;
let createFailure: HSEErrorCode | null = null;
let creationHold: Promise<void> | null = null;
let releaseCreation: (() => void) | undefined;
let delay = options.get('mode') === 'loading' ? 60_000 : 0;
let emptyLater = options.get('mode') === 'outOfRange';
// These mocks model server-side lifecycle changes; production UI never copies content or allocates versions.
function publishVersion(versionId: string) {
  const details = mutableDetails(versionId);
  const versions = detailVersions(details.template_id);
  const version = versions.find((entry) => entry.id === versionId);
  if (!version || !rows.find((row) => row.template_id === details.template_id)?.is_active)
    throw new HSEError('INVALID_STATE');
  if (version.state !== 'draft') throw new HSEError('INVALID_STATE');
  if (
    version.legacy_chain_version !== null ||
    versions.some((entry) => entry.state === 'published' && entry.legacy_chain_version !== null)
  )
    throw new HSEError('IMMUTABLE_RECORD');
  if (!details.sections.length || details.sections.some((section) => !section.items.length))
    throw new HSEError('INVALID_STATE', {
      cause: { message: 'Every checklist section must contain at least one point' },
    });
  if (
    details.sections.some(
      (section, index) =>
        section.sort_order !== index + 1 ||
        section.items.some((item, pointIndex) => item.sort_order !== pointIndex + 1),
    )
  )
    throw new HSEError('INVALID_STATE', {
      cause: { message: 'Section and checkpoint ordering must be contiguous, starting at 1' },
    });
  const published = {
    ...version,
    state: 'published' as const,
    published_at: timestamp,
    published_by: 'member',
  };
  versionRecords.set(
    details.template_id,
    versions.map((entry) =>
      entry.id === versionId
        ? published
        : entry.state === 'published'
          ? { ...entry, state: 'archived' }
          : entry,
    ),
  );
  const row = rows.find((row) => row.template_id === details.template_id);
  if (row) {
    row.published_version = version.version_number;
    row.draft_version = null;
    row.section_count = details.sections.length;
    row.point_count = details.sections.reduce((sum, section) => sum + section.items.length, 0);
  }
  return published;
}
function cloneVersion(input: HSEChecklistVersionCreateInput) {
  const source = mutableDetails(input.source_version_id);
  const versions = detailVersions(input.template_id);
  if (versions.some((entry) => entry.state === 'draft')) throw new HSEError('DUPLICATE_RECORD');
  if (!rows.find((row) => row.template_id === input.template_id)?.is_active)
    throw new HSEError('NOT_FOUND');
  if (source.template_id !== input.template_id || !['published', 'archived'].includes(source.state))
    throw new HSEError('INVALID_STATE');
  const version = {
    id: detailIds.clonedVersion,
    template_id: input.template_id,
    version_number: Math.max(...versions.map((entry) => entry.version_number)) + 1,
    state: 'draft' as const,
    legacy_chain_version: null,
    created_at: timestamp,
    created_by: 'member',
    published_at: null,
    published_by: null,
  };
  const content = structuredClone(source);
  content.sections.forEach((section) => {
    section.id = crypto.randomUUID();
    section.items.forEach((item) => {
      item.id = crypto.randomUUID();
    });
  });
  editedContent.set(version.id, {
    ...content,
    version_id: version.id,
    version_number: version.version_number,
    state: 'draft',
    legacy_chain_version: null,
  });
  versionRecords.set(input.template_id, [version, ...versions]);
  const row = rows.find((row) => row.template_id === input.template_id);
  if (row) {
    row.draft_version = version.version_number;
    row.latest_version = version.version_number;
  }
  return version.id;
}
let ignoreReorder = false;
function exactOrder(ids: string[], expected: string[]) {
  if (
    ids.length !== expected.length ||
    new Set(ids.map((id) => id.toLowerCase())).size !== expected.length ||
    ids.some((id) => !expected.includes(id))
  )
    throw new HSEError('INVALID_INPUT');
}
function reorderSections(input: HSESectionReorderInput) {
  const details = structuredClone(mutableDetails(input.version_id));
  if (details.state !== 'draft' || details.legacy_chain_version !== null || !details.is_active)
    throw new HSEError('IMMUTABLE_RECORD');
  exactOrder(
    input.ordered_section_ids,
    details.sections.map((section) => section.id),
  );
  details.sections = input.ordered_section_ids.map((id, index) => ({
    ...details.sections.find((section) => section.id === id)!,
    sort_order: index + 1,
  }));
  editedContent.set(input.version_id, details);
}
function reorderItems(input: HSEItemReorderInput) {
  const found = findSection(input.section_id);
  const details = structuredClone(found.details);
  if (details.state !== 'draft' || details.legacy_chain_version !== null || !details.is_active)
    throw new HSEError('IMMUTABLE_RECORD');
  const section = details.sections.find((section) => section.id === input.section_id)!;
  exactOrder(
    input.ordered_item_ids,
    section.items.map((item) => item.id),
  );
  section.items = input.ordered_item_ids.map((id, index) => ({
    ...section.items.find((item) => item.id === id)!,
    sort_order: index + 1,
  }));
  editedContent.set(details.version_id, details);
}
export const hseChecklistRepository = {
  async reorderChecklistSections(input: HSESectionReorderInput) {
    await mutate('reorderSections', input);
    if (!ignoreReorder) reorderSections(input);
  },
  async reorderChecklistItems(input: HSEItemReorderInput) {
    await mutate('reorderItems', input);
    if (!ignoreReorder) reorderItems(input);
  },
  async publishChecklistVersion(versionId: string) {
    await mutate('publishVersion', versionId);
    return publishVersion(versionId);
  },
  async createChecklistVersion(input: HSEChecklistVersionCreateInput) {
    await mutate('createVersion', input);
    return cloneVersion(input);
  },
  async createChecklistSection(input: HSEChecklistSectionCreateInput) {
    await mutate('createSection', input);
    const details = mutableDetails(input.version_id);
    const section = {
      ...input,
      id: crypto.randomUUID(),
      description_en: input.description_en ?? null,
      description_ar: input.description_ar ?? null,
      items: [],
    };
    details.sections.push(section);
    updateCounts(details);
    return { ...section, created_at: timestamp };
  },
  async updateChecklistSection(id: string, input: HSEChecklistSectionUpdateInput) {
    await mutate('updateSection', { id, input });
    const { details, section } = findSection(id);
    Object.assign(section, input);
    return { ...section, version_id: details.version_id, created_at: timestamp };
  },
  async deleteChecklistSection(id: string) {
    await mutate('deleteSection', id);
    const { details } = findSection(id);
    details.sections = details.sections.filter((entry) => entry.id !== id);
    updateCounts(details);
  },
  async createChecklistItem(input: HSEChecklistItemCreateInput) {
    await mutate('createItem', input);
    const { details, section } = findSection(input.section_id);
    const item = {
      ...input,
      id: crypto.randomUUID(),
      check_text_ar: input.check_text_ar ?? null,
      description_en: input.description_en ?? null,
      description_ar: input.description_ar ?? null,
    };
    section.items.push(item);
    updateCounts(details);
    return { ...item, created_at: timestamp };
  },
  async updateChecklistItem(id: string, input: HSEChecklistItemUpdateInput) {
    await mutate('updateItem', { id, input });
    const { details, section, item } = findItem(id);
    Object.assign(item, input);
    return {
      ...item,
      version_id: details.version_id,
      section_id: section.id,
      created_at: timestamp,
    };
  },
  async deleteChecklistItem(id: string) {
    await mutate('deleteItem', id);
    const { details, section } = findItem(id);
    section.items = section.items.filter((entry) => entry.id !== id);
    updateCounts(details);
  },
  async getChecklistTemplate(id: string): Promise<HSEChecklistTemplate | null> {
    const row = rows.find((row) => row.template_id === id);
    return detailResponse(
      'template',
      id,
      !row || detailMode === 'missing'
        ? null
        : {
            id,
            code: row.code,
            name_en:
              detailMode === 'long' || detailMode === 'longNoDraft'
                ? 'LongChecklistName'.repeat(20)
                : row.name_en,
            name_ar:
              detailMode === 'long' || detailMode === 'longNoDraft'
                ? 'اسمقائمةطويل'.repeat(20)
                : row.name_ar,
            description_en: row.description_en,
            description_ar: detailMode === 'fallbackDescriptions' ? null : row.description_ar,
            is_active: row.is_active,
            created_at: timestamp,
            updated_at: timestamp,
            created_by: null,
          },
    );
  },
  async listChecklistVersions(id: string) {
    return detailResponse('versions', id, detailVersions(id));
  },
  async getChecklistVersionDetails(id: string) {
    return detailResponse('content', id, detailContent(id));
  },
  async createChecklist(input: HSEChecklistCreateInput): Promise<HSEChecklistCreateResult> {
    window.checklistLibraryTest.createCalls.push(input);
    await creationHold;
    if (createFailure)
      throw new HSEError(createFailure, { cause: 'sensitive database diagnostic' });
    if (rows.some((row) => row.code.toLowerCase() === input.code.toLowerCase())) {
      throw new HSEError('DUPLICATE_RECORD');
    }
    const result = {
      template_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      version_id: detailIds.createdVersion,
    };
    rows.push({
      ...input,
      template_id: result.template_id,
      description_en: input.description_en ?? null,
      description_ar: input.description_ar ?? null,
      is_active: true,
      latest_version: 1,
      draft_version: 1,
      published_version: null,
      section_count: 0,
      point_count: 0,
      total_count: rows.length + 1,
    });
    return result;
  },
  async listChecklistTemplates(filter: HSEChecklistLibraryFilter = {}) {
    window.checklistLibraryTest.calls.push(filter);
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (failure) throw new HSEError(failure, { cause: 'sensitive database diagnostic' });
    const search = filter.search?.toLowerCase() ?? '';
    const matched = rows.filter(
      (row) =>
        (filter.active == null || row.is_active === filter.active) &&
        [row.code, row.name_en, row.name_ar].some((value) => value.toLowerCase().includes(search)),
    );
    if (emptyLater && filter.offset) {
      emptyLater = false;
      rows.splice(12);
      return [];
    }
    return matched
      .slice(filter.offset ?? 0, (filter.offset ?? 0) + (filter.limit ?? 25))
      .map((row) => ({ ...row, total_count: matched.length }));
  },
};
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
window.checklistLibraryTest = {
  ids: detailIds,
  setIgnoreReorder(value) {
    ignoreReorder = value;
  },
  remoteSectionOrder(ids) {
    reorderSections({ version_id: detailIds.draft, ordered_section_ids: ids });
  },
  addRemoteCheckpoint(sectionId) {
    const details = structuredClone(mutableDetails(detailIds.draft));
    const section = details.sections.find((section) => section.id === sectionId)!;
    section.items.push({
      ...section.items[0],
      id: 'e9999999-9999-4999-8999-999999999999',
      check_text_en: 'Concurrent checkpoint',
      sort_order: section.items.length + 1,
    });
    editedContent.set(details.version_id, details);
  },
  currentContent() {
    return detailContent(detailIds.draft);
  },
  mutationCalls: [],
  legacyMutationCalls: [],
  setMutationFailure(code, message) {
    mutationFailure = code;
    mutationMessage = message ?? 'sensitive database diagnostic';
  },
  holdDetails(stage) {
    let release = () => {};
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    detailHolds.set(stage, { promise, release });
  },
  releaseDetails(stage) {
    detailHolds.get(stage)?.release();
    detailHolds.delete(stage);
  },
  addConcurrentDraft() {
    return cloneVersion({
      template_id: detailIds.template,
      source_version_id: detailIds.published,
    });
  },
  publishConcurrently() {
    return publishVersion(detailIds.draft);
  },
  holdMutation() {
    mutationHold = new Promise<void>((resolve) => {
      releaseMutation = resolve;
    });
  },
  releaseMutation() {
    releaseMutation?.();
    mutationHold = null;
  },
  changeDraft(state, imported = null) {
    draftState = state;
    draftImported = imported;
  },
  retireTemplate() {
    rows[0].is_active = false;
  },
  removeSection(id) {
    const details = mutableDetails(detailIds.draft);
    details.sections = details.sections.filter((section) => section.id !== id);
  },
  detailCalls: [],
  legacyActions: [],
  setDetailFailure(stage, code) {
    if (code) detailFailures.set(stage, code);
    else detailFailures.delete(stage);
  },
  setAuth(nextRole) {
    authSnapshot = {
      user: nextRole ? { id: 'member', email: 'hse@example.test' } : null,
      hseRole: nextRole,
    };
    authListeners.forEach((listener) => listener());
  },
  calls: [],
  createCalls: [],
  setCreateFailure(code) {
    createFailure = code;
  },
  holdCreation() {
    creationHold = new Promise<void>((resolve) => {
      releaseCreation = resolve;
    });
  },
  releaseCreation() {
    releaseCreation?.();
    creationHold = null;
  },
  setFailure(code) {
    failure = code;
  },
  setDelay(value) {
    delay = value;
  },
  refresh() {
    return client.invalidateQueries();
  },
};
declare global {
  interface Window {
    checklistLibraryTest: {
      ids: typeof detailIds;
      setIgnoreReorder(value: boolean): void;
      remoteSectionOrder(ids: string[]): void;
      addRemoteCheckpoint(sectionId: string): void;
      currentContent(): HSEChecklistVersionDetails | null;
      mutationCalls: { method: string; input: unknown }[];
      legacyMutationCalls: { method: string; input: unknown[] }[];
      setMutationFailure(code: HSEErrorCode | null, message?: string): void;
      holdDetails(stage: DetailStage): void;
      releaseDetails(stage: DetailStage): void;
      addConcurrentDraft(): string;
      publishConcurrently(): HSEChecklistVersion;
      holdMutation(): void;
      releaseMutation(): void;
      changeDraft(state: HSEChecklistVersion['state'], imported?: number | null): void;
      retireTemplate(): void;
      removeSection(id: string): void;
      detailCalls: { method: DetailStage; id: string }[];
      legacyActions: string[];
      setDetailFailure(stage: DetailStage, code: HSEErrorCode | null): void;
      setAuth(role: HSERole | null): void;
      calls: HSEChecklistLibraryFilter[];
      createCalls: HSEChecklistCreateInput[];
      setCreateFailure(code: HSEErrorCode | null): void;
      holdCreation(): void;
      releaseCreation(): void;
      setFailure(code: HSEErrorCode | null): void;
      setDelay(value: number): void;
      refresh(): Promise<void>;
    };
  }
}
const router = createHashRouter([
  {
    element: <RequireHSE />,
    children: [
      {
        path: '/hse',
        element: <HSEShell />,
        children: [
          { path: 'checklist', element: <ChecklistManagementPage /> },
          { path: 'checklist/:templateId', element: <ChecklistDetailsPage /> },
        ],
      },
    ],
  },
  { path: '/access-denied', element: <p>Access denied</p> },
  { path: '/legacy-editor', element: <LegacyEditor /> },
  { path: '/legacy-renderer', element: <LegacyRenderer /> },
]);
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  </QueryClientProvider>,
);
