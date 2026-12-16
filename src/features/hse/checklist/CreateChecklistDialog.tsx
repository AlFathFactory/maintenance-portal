import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  HSEChecklistCreateInput,
  HSEChecklistCreateResult,
} from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import {
  assertChecklistCode,
  validateChecklistCreate,
  validateChecklistMetadata,
} from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useAuth } from '../../auth/AuthProvider';
import { ChecklistDialog } from './ChecklistDialog';
import { checklistError } from './checklistModel';
import { useHSEChecklistTemplateActions } from './checklistQueries';

const initialFields = {
  name_en: '',
  name_ar: '',
  code: '',
  description_en: '',
  description_ar: '',
};
type Field = keyof typeof initialFields;
const fieldDefinitions: { field: Field; arabic?: boolean; optional?: boolean }[] = [
  { field: 'name_en' },
  { field: 'name_ar', arabic: true },
  { field: 'code' },
  { field: 'description_en', optional: true },
  { field: 'description_ar', arabic: true, optional: true },
];

function fieldError(field: Field, raw: string): string | null {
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

export function CreateChecklistDialog({
  onClose,
  onCreated,
}: {
  onClose(): void;
  onCreated(result: HSEChecklistCreateResult, input: HSEChecklistCreateInput): void;
}) {
  const { t } = useTranslation();
  const { hseRole } = useAuth();
  const toast = useToast();
  const { create } = useHSEChecklistTemplateActions();
  const [fields, setFields] = useState(initialFields);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submitting = useRef(false);
  const pending = create.isPending;

  function close() {
    if (!submitting.current && !pending) onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || pending || hseRole !== 'hse_engineer') return;
    setAttempted(true);
    setError(null);
    if (fieldDefinitions.some(({ field }) => fieldError(field, fields[field]))) return;
    const input: HSEChecklistCreateInput = {
      code: fields.code.trim(),
      name_en: fields.name_en.trim(),
      name_ar: fields.name_ar.trim(),
      description_en: fields.description_en.trim() || null,
      description_ar: fields.description_ar.trim() || null,
    };
    submitting.current = true;
    try {
      validateChecklistCreate(input);
      const result = await create.mutateAsync(input);
      toast.show(t('checklistCreate.success'));
      onCreated(result, input);
    } catch (cause) {
      setError(cause);
    } finally {
      submitting.current = false;
    }
  }

  if (hseRole !== 'hse_engineer') return null;

  return (
    <ChecklistDialog
      title={t('checklistCreate.title')}
      subtitle={t('checklistCreate.intro')}
      onClose={close}
    >
      <form
        className="checklist-form checklist-create-form"
        noValidate
        aria-busy={pending}
        onSubmit={(event) => void submit(event)}
      >
        <p className="checklist-library-hint">{t('checklistCreate.requiredHint')}</p>
        {fieldDefinitions.map(({ field, arabic, optional }) => {
          const id = `create-checklist-${field}`;
          const message = attempted ? fieldError(field, fields[field]) : null;
          const props = {
            id,
            name: field,
            value: fields[field],
            required: !optional,
            readOnly: pending,
            dir: arabic ? 'rtl' : 'ltr',
            lang: arabic ? 'ar' : 'en',
            'aria-invalid': Boolean(message),
            'aria-describedby':
              [field === 'code' ? `${id}-hint` : '', message ? `${id}-error` : '']
                .filter(Boolean)
                .join(' ') || undefined,
            onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              setFields((current) => ({ ...current, [field]: event.target.value }));
              setError(null);
            },
          };
          return (
            <div key={field} className="checklist-create-field">
              <label htmlFor={id}>
                {t(`checklistCreate.${field}`)}
                {!optional && <span aria-hidden="true"> *</span>}
              </label>
              {optional ? <textarea {...props} rows={3} /> : <input {...props} type="text" />}
              {field === 'code' && (
                <small id={`${id}-hint`} className="checklist-library-hint">
                  {t('checklistCreate.codeFormat')}
                </small>
              )}
              {message && (
                <span id={`${id}-error`} className="checklist-field-error" role="alert">
                  {t(message)}
                </span>
              )}
            </div>
          );
        })}
        {Boolean(error) && (
          <ErrorMessage
            error={
              error instanceof HSEError && error.code === 'DUPLICATE_RECORD'
                ? t('checklistCreate.duplicate')
                : checklistError(error, t)
            }
          />
        )}
        <div className="checklist-dialog-actions">
          <button type="button" disabled={pending} onClick={close}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="checklist-primary" disabled={pending}>
            {t(pending ? 'checklistCreate.saving' : 'checklistCreate.submit')}
          </button>
        </div>
      </form>
    </ChecklistDialog>
  );
}
