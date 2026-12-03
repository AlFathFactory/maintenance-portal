import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type {
  HSEChecklistSectionDetails,
  HSEChecklistItemDetails,
  HSEChecklistVersionDetails,
} from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import {
  validateGenericSectionCreate,
  validateGenericSectionUpdate,
  validateGenericItemCreate,
  validateGenericItemUpdate,
} from '../../../services/hse/validation';
import { hseKeys } from '../queryKeys';
import { useHSEChecklistSectionActions, useHSEChecklistItemActions } from './checklistQueries';
import { assertUniqueSectionKey, checklistText, nextSortOrder } from './checklistModel';
import { ChecklistContent } from './ChecklistContent';
import { SectionForm } from './SectionDialog';
import { CheckpointForm } from './CheckpointDialog';
import { DeleteChecklistConfirmation } from './DeleteChecklistDialog';

type EditorTarget =
  | { kind: 'section'; section?: HSEChecklistSectionDetails }
  | { kind: 'item'; section: HSEChecklistSectionDetails; item?: HSEChecklistItemDetails }
  | { kind: 'deleteSection'; section: HSEChecklistSectionDetails }
  | { kind: 'deleteItem'; section: HSEChecklistSectionDetails; item: HSEChecklistItemDetails };

/** Orchestrates generic persistence around the existing renderer and dialog forms. */
export function GenericChecklistEditor({
  details,
  editable,
}: {
  details: HSEChecklistVersionDetails;
  editable: boolean;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const sections = useHSEChecklistSectionActions();
  const items = useHSEChecklistItemActions();
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [blocked, setBlocked] = useState(false);
  const pending =
    sections.create.isPending ||
    sections.update.isPending ||
    sections.delete.isPending ||
    items.create.isPending ||
    items.update.isPending ||
    items.delete.isPending;
  const allowed = editable && !blocked;
  const currentSection =
    target?.section && details.sections.find((entry) => entry.id === target.section?.id);
  const currentItem =
    target &&
    'item' in target &&
    target.item &&
    currentSection?.items.find((entry) => entry.id === target.item?.id);
  const missing =
    Boolean(target?.section && !currentSection) ||
    Boolean(target && 'item' in target && target.item && !currentItem);
  const readOnly = !allowed || missing;
  const close = () => setTarget(null);

  async function persist(action: () => Promise<unknown>) {
    if (readOnly) throw new HSEError('IMMUTABLE_RECORD');
    try {
      await action();
    } catch (cause) {
      if (cause instanceof HSEError) {
        const lifecycle = [
          'IMMUTABLE_RECORD',
          'INVALID_STATE',
          'FORBIDDEN',
          'UNAUTHORIZED',
        ].includes(cause.code);
        if (lifecycle) setBlocked(true);
        if (lifecycle || cause.code === 'NOT_FOUND' || cause.code === 'DUPLICATE_RECORD') {
          await Promise.allSettled([
            client.invalidateQueries({
              queryKey: hseKeys.genericChecklistVersion(details.version_id),
            }),
            ...(lifecycle
              ? [
                  client.invalidateQueries({
                    queryKey: hseKeys.genericChecklistTemplate(details.template_id),
                  }),
                  client.invalidateQueries({
                    queryKey: hseKeys.genericChecklistVersions(details.template_id),
                  }),
                ]
              : []),
          ]);
        }
      }
      throw cause;
    }
  }

  function itemTarget(item: HSEChecklistItemDetails, kind: 'item' | 'deleteItem') {
    const section = details.sections.find((entry) =>
      entry.items.some((point) => point.id === item.id),
    );
    if (section) setTarget({ kind, section, item });
  }

  return (
    <>
      {allowed && (
        <div className="checklist-toolbar">
          <p>{t('checklistEditor.intro')}</p>
          <button
            type="button"
            className="checklist-primary"
            disabled={pending}
            onClick={() => setTarget({ kind: 'section' })}
          >
            {t('checklistUI.addSection')}
          </button>
        </div>
      )}
      {blocked && (
        <p className="checklist-readonly" role="status">
          {t('checklistEditor.noLongerEditable')}
        </p>
      )}
      {details.sections.length === 0 ? (
        <p className="checklist-empty">{t('checklistDetails.emptyVersion')}</p>
      ) : (
        <ChecklistContent
          sections={details.sections}
          editable={allowed}
          onAddItem={(section) => setTarget({ kind: 'item', section })}
          onEditSection={(section) => setTarget({ kind: 'section', section })}
          onDeleteSection={(section) => setTarget({ kind: 'deleteSection', section })}
          onEditItem={(item) => itemTarget(item, 'item')}
          onDeleteItem={(item) => itemTarget(item, 'deleteItem')}
        />
      )}
      {target?.kind === 'section' && (
        <SectionForm
          generic
          section={target.section}
          pending={pending}
          readOnly={readOnly}
          onClose={close}
          onSave={async (fields) => {
            assertUniqueSectionKey(details.sections, fields.section_key, target.section?.id);
            if (target.section) {
              const id = target.section.id;
              validateGenericSectionUpdate(fields);
              await persist(() => sections.update.mutateAsync({ id, input: fields }));
            } else {
              const input = {
                ...fields,
                version_id: details.version_id,
                sort_order: nextSortOrder(details.sections.map((entry) => entry.sort_order)),
              };
              validateGenericSectionCreate(input);
              await persist(() => sections.create.mutateAsync(input));
            }
          }}
        />
      )}
      {target?.kind === 'item' && (
        <CheckpointForm
          generic
          item={target.item}
          sectionName={checklistText(target.section.name_en, target.section.name_ar, i18n.language)}
          pending={pending}
          readOnly={readOnly}
          onClose={close}
          onSave={async (fields) => {
            if (target.item) {
              const id = target.item.id;
              validateGenericItemUpdate(fields);
              await persist(() => items.update.mutateAsync({ id, input: fields }));
            } else {
              const input = {
                ...fields,
                section_id: target.section.id,
                version_id: details.version_id,
                sort_order: nextSortOrder(
                  (currentSection?.items ?? []).map((entry) => entry.sort_order),
                ),
              };
              validateGenericItemCreate(input);
              await persist(() => items.create.mutateAsync(input));
            }
          }}
        />
      )}
      {(target?.kind === 'deleteSection' || target?.kind === 'deleteItem') && (
        <DeleteChecklistConfirmation
          name={
            target.kind === 'deleteSection'
              ? checklistText(target.section.name_en, target.section.name_ar, i18n.language)
              : checklistText(target.item.check_text_en, target.item.check_text_ar, i18n.language)
          }
          checkpointCount={
            target.kind === 'deleteSection'
              ? (currentSection?.items.length ?? target.section.items.length)
              : undefined
          }
          pending={pending}
          readOnly={readOnly}
          onClose={close}
          onDelete={() =>
            persist(() =>
              target.kind === 'deleteSection'
                ? sections.delete.mutateAsync(target.section.id)
                : items.delete.mutateAsync(target.item.id),
            )
          }
        />
      )}
    </>
  );
}
