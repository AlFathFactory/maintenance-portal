import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChecklistItem, ChecklistSectionWithItems } from '../../../domain/hse';
import type { HSEChecklistItemUpdateInput } from '../../../domain/hseChecklist';
import { validateItemCreate, validateItemUpdate } from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { ChecklistDialog } from './ChecklistDialog';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useHSEChecklistActions } from '../queries';
import { checklistError, nextSortOrder } from './checklistModel';

export function CheckpointDialog({
  section,
  item,
  onClose,
}: {
  section: ChecklistSectionWithItems;
  item?: ChecklistItem;
  onClose(): void;
}) {
  const { createItem, updateItem } = useHSEChecklistActions();
  return (
    <CheckpointForm
      item={item}
      sectionName={section.name_en}
      pending={createItem.isPending || updateItem.isPending}
      onClose={onClose}
      onSave={async ({ check_text_en }) => {
        const fields = { check_text_en };
        if (item) {
          validateItemUpdate(fields);
          await updateItem.mutateAsync({ id: item.id, input: fields });
        } else {
          const input = {
            ...fields,
            section_id: section.id,
            template_version: section.template_version,
            sort_order: nextSortOrder(section.items.map((entry) => entry.sort_order)),
          };
          validateItemCreate(input);
          await createItem.mutateAsync(input);
        }
      }}
    />
  );
}

type CheckpointFields = HSEChecklistItemUpdateInput & { check_text_en: string };

export function CheckpointForm({
  sectionName,
  item,
  generic = false,
  pending,
  readOnly = false,
  onSave,
  onClose,
}: {
  sectionName: string;
  item?: CheckpointFields;
  generic?: boolean;
  pending: boolean;
  readOnly?: boolean;
  onSave(fields: CheckpointFields): Promise<void>;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState(item?.check_text_en ?? '');
  const [arabic, setArabic] = useState(item?.check_text_ar ?? '');
  const [descriptionEnglish, setDescriptionEnglish] = useState(item?.description_en ?? '');
  const [descriptionArabic, setDescriptionArabic] = useState(item?.description_ar ?? '');
  const [error, setError] = useState<unknown>(null);
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || readOnly || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      await onSave({
        check_text_en: text.trim(),
        ...(generic
          ? {
              check_text_ar: arabic.trim() || null,
              description_en: descriptionEnglish.trim() || null,
              description_ar: descriptionArabic.trim() || null,
            }
          : {}),
      });
      toast.show(t('checklistUI.saved'));
      onClose();
    } catch (cause) {
      setError(cause);
    } finally {
      submitting.current = false;
    }
  }
  return (
    <ChecklistDialog
      title={t(item ? 'checklistUI.editCheckpoint' : 'checklistUI.addCheckpoint')}
      subtitle={sectionName}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <form className="checklist-form" aria-busy={pending} onSubmit={(event) => void submit(event)}>
        {generic && <p className="checklist-language-note">{t('checklistCreate.requiredHint')}</p>}
        <fieldset className="checklist-fields" disabled={pending || readOnly}>
          <label>
            <span>
              {t('checklistUI.checkpointText')} {generic && <span aria-hidden="true">*</span>}
            </span>
            <textarea
              required
              maxLength={generic ? 2000 : undefined}
              rows={5}
              lang="en"
              dir="ltr"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          {generic && (
            <>
              <label>
                {t('checklistEditor.checkpointArabic')}
                <textarea
                  rows={4}
                  maxLength={2000}
                  lang="ar"
                  dir="rtl"
                  value={arabic}
                  onChange={(event) => setArabic(event.target.value)}
                />
              </label>
              <label>
                {t('checklistCreate.description_en')}
                <textarea
                  rows={3}
                  maxLength={4000}
                  lang="en"
                  dir="ltr"
                  value={descriptionEnglish}
                  onChange={(event) => setDescriptionEnglish(event.target.value)}
                />
              </label>
              <label>
                {t('checklistCreate.description_ar')}
                <textarea
                  rows={3}
                  maxLength={4000}
                  lang="ar"
                  dir="rtl"
                  value={descriptionArabic}
                  onChange={(event) => setDescriptionArabic(event.target.value)}
                />
              </label>
            </>
          )}
        </fieldset>
        {readOnly && <p role="status">{t('checklistEditor.noLongerEditable')}</p>}
        {error !== null && <ErrorMessage error={checklistError(error, t)} />}
        <div className="checklist-dialog-actions">
          <button type="button" onClick={onClose} disabled={pending}>
            {t('checklistUI.cancel')}
          </button>
          <button type="submit" className="checklist-primary" disabled={pending || readOnly}>
            {t('checklistUI.save')}
          </button>
        </div>
      </form>
    </ChecklistDialog>
  );
}
