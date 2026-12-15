import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChecklistSectionWithItems } from '../../../domain/hse';
import type { HSEChecklistSectionCreateInput } from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import { validateSectionCreate, validateSectionUpdate } from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { ChecklistDialog } from './ChecklistDialog';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useHSEChecklistActions } from '../queries';
import { assertUniqueSectionKey, checklistError, nextSortOrder } from './checklistModel';

export function SectionDialog({
  version,
  sections,
  section,
  onClose,
}: {
  version: number;
  sections: ChecklistSectionWithItems[];
  section?: ChecklistSectionWithItems;
  onClose(): void;
}) {
  const { createSection, updateSection } = useHSEChecklistActions();
  return (
    <SectionForm
      section={section}
      pending={createSection.isPending || updateSection.isPending}
      onClose={onClose}
      onSave={async ({ section_key, name_en, name_ar }) => {
        const fields = { section_key, name_en, name_ar };
        assertUniqueSectionKey(sections, section_key, section?.id);
        if (section) {
          validateSectionUpdate(fields);
          await updateSection.mutateAsync({ id: section.id, input: fields });
        } else {
          const input = {
            ...fields,
            template_version: version,
            sort_order: nextSortOrder(sections.map((entry) => entry.sort_order)),
          };
          validateSectionCreate(input);
          await createSection.mutateAsync(input);
        }
      }}
    />
  );
}

type SectionFields = Pick<
  HSEChecklistSectionCreateInput,
  'section_key' | 'name_en' | 'name_ar' | 'description_en' | 'description_ar'
>;

/** Shared fields only; callers explicitly select generic or legacy persistence. */
export function SectionForm({
  section,
  generic = false,
  pending,
  readOnly = false,
  onSave,
  onClose,
}: {
  section?: SectionFields;
  generic?: boolean;
  pending: boolean;
  readOnly?: boolean;
  onSave(fields: SectionFields): Promise<void>;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [key, setKey] = useState(section?.section_key ?? '');
  const [english, setEnglish] = useState(section?.name_en ?? '');
  const [arabic, setArabic] = useState(section?.name_ar ?? '');
  const [descriptionEnglish, setDescriptionEnglish] = useState(section?.description_en ?? '');
  const [descriptionArabic, setDescriptionArabic] = useState(section?.description_ar ?? '');
  const [error, setError] = useState<unknown>(null);
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || readOnly || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      await onSave({
        section_key: key.trim(),
        name_en: english.trim(),
        name_ar: arabic.trim(),
        ...(generic
          ? {
              description_en: descriptionEnglish.trim() || null,
              description_ar: descriptionArabic.trim() || null,
            }
          : {}),
      });
      toast.show(t('checklistUI.saved'));
      onClose();
    } catch (cause) {
      const detail = cause instanceof HSEError ? cause.cause : null;
      const duplicateKey =
        cause instanceof HSEError &&
        cause.code === 'DUPLICATE_RECORD' &&
        (detail === 'SECTION_KEY' ||
          (detail !== null &&
            typeof detail === 'object' &&
            'message' in detail &&
            /section_key/i.test(String(detail.message))));
      setError(duplicateKey ? 'SECTION_KEY' : cause);
    } finally {
      submitting.current = false;
    }
  }
  return (
    <ChecklistDialog
      title={t(section ? 'checklistUI.editSection' : 'checklistUI.addSection')}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <form className="checklist-form" aria-busy={pending} onSubmit={(event) => void submit(event)}>
        {generic && <p className="checklist-language-note">{t('checklistCreate.requiredHint')}</p>}
        <fieldset className="checklist-fields" disabled={pending || readOnly}>
          <label>
            <span>
              {t('checklistUI.sectionKey')} {generic && <span aria-hidden="true">*</span>}
            </span>
            <input
              required
              maxLength={generic ? 80 : undefined}
              pattern={generic ? '[a-z][a-z0-9_]{0,79}' : undefined}
              aria-describedby={generic ? 'section-key-hint' : undefined}
              dir="ltr"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </label>
          {generic && (
            <p id="section-key-hint" className="checklist-language-note">
              {t('checklistEditor.keyHint')}
            </p>
          )}
          <label>
            <span>
              {t('checklistUI.nameEnglish')} {generic && <span aria-hidden="true">*</span>}
            </span>
            <input
              required
              maxLength={generic ? 200 : undefined}
              lang="en"
              dir="ltr"
              value={english}
              onChange={(event) => setEnglish(event.target.value)}
            />
          </label>
          <label>
            <span>
              {t('checklistUI.nameArabic')} {generic && <span aria-hidden="true">*</span>}
            </span>
            <input
              required
              maxLength={generic ? 200 : undefined}
              lang="ar"
              dir="rtl"
              value={arabic}
              onChange={(event) => setArabic(event.target.value)}
            />
          </label>
          {generic && (
            <>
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
        {error !== null && (
          <ErrorMessage
            error={
              error === 'SECTION_KEY' ? t('checklistUI.duplicateKey') : checklistError(error, t)
            }
          />
        )}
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
