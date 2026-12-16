import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { HSEEquipmentType, HSEEquipmentTypeUpdateInput } from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import {
  isUUID,
  validateEquipmentTypeCreate,
  validateChecklistMetadata,
} from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useAuth } from '../../auth/AuthProvider';
import { hseKeys } from '../queryKeys';
import { HSEBreadcrumb } from '../HSEBreadcrumb';
import { getHSEPage } from '../navigation';
import { ChecklistDialog } from '../checklist/ChecklistDialog';
import { checklistText } from '../checklist/checklistModel';
import { EquipmentTypeAssignments } from './EquipmentTypeAssignments';
import { AssignChecklistDialog } from './AssignChecklistDialog';
import { useHSEEquipmentType, useHSEEquipmentTypeActions } from '../checklist/checklistQueries';
import {
  equipmentTypeFields,
  equipmentTypeValues,
  equipmentTypeFieldError,
  equipmentTypeCreateInput,
  equipmentTypePatch,
  sameEquipmentType,
  equipmentTypeError,
} from './equipmentTypeModel';

export type EquipmentTypeTarget =
  { mode: 'create' } | { mode: 'view' | 'edit' | 'deactivate'; id: string };

export function EquipmentTypeDialog({
  target,
  onClose,
  onSaved,
  onPendingChange,
  fallbackFocusRef,
}: {
  target: EquipmentTypeTarget;
  onClose(): void;
  onSaved(record: HSEEquipmentType, created: boolean): void;
  onPendingChange(pending: boolean): void;
  fallbackFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const { user, hseRole, loading } = useAuth();
  const query = useHSEEquipmentType(target.mode === 'create' ? undefined : target.id);
  const initial = useRef<HSEEquipmentType | null>(null);
  const busy = useRef(false);
  const [assignmentPending, setAssignmentPending] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [restoreAssignFocus, setRestoreAssignFocus] = useState(false);
  const [createdTemplateId, setCreatedTemplateId] = useState<string>();
  const changePending = useCallback(
    (value: boolean) => {
      busy.current = value;
      setAssignmentPending(value);
      onPendingChange(value);
    },
    [onPendingChange],
  );
  const canManage = Boolean(user && !loading && hseRole === 'hse_engineer');
  useEffect(() => {
    if (!canManage) setAssigning(false);
  }, [canManage]);
  const denied =
    query.isError &&
    query.error instanceof HSEError &&
    ['FORBIDDEN', 'UNAUTHORIZED'].includes(query.error.code);
  const record =
    target.mode !== 'create' && query.data?.id.toLowerCase() === target.id.toLowerCase()
      ? query.data
      : null;
  // Retain the initially loaded form when a later read reports a missing record or a network error.
  if (!initial.current && record) initial.current = record;
  async function reload() {
    const result = await query.refetch({ throwOnError: true });
    if (
      target.mode === 'create' ||
      !result.data ||
      result.data.id.toLowerCase() !== target.id.toLowerCase()
    )
      throw new HSEError('NOT_FOUND');
    return result.data;
  }
  if (target.mode !== 'view' && !canManage) return null;
  return (
    <ChecklistDialog
      title={t(
        assigning && target.mode === 'view'
          ? 'checklistAssignmentCreate.title'
          : target.mode === 'create'
            ? 'equipmentTypes.add'
            : target.mode === 'edit'
              ? 'equipmentTypes.edit'
              : target.mode === 'deactivate'
                ? 'equipmentTypes.deactivateTitle'
                : 'equipmentTypes.details',
      )}
      onClose={() => {
        if (!busy.current) {
          if (assigning) setAssigning(false);
          else onClose();
        }
      }}
      fallbackFocusRef={fallbackFocusRef}
    >
      {target.mode === 'create' ? (
        <EquipmentTypeEditor
          mode="create"
          onClose={onClose}
          onSaved={onSaved}
          onPendingChange={changePending}
          reload={reload}
        />
      ) : !isUUID(target.id) ? (
        <ErrorMessage error={t('equipmentTypes.missing')} />
      ) : denied ? (
        <ErrorMessage
          error={equipmentTypeError(query.error, t)}
          retry={() => void query.refetch()}
        />
      ) : assigning && record && target.mode === 'view' && canManage ? (
        <AssignChecklistDialog
          equipmentType={record}
          onClose={() => {
            if (!busy.current) setAssigning(false);
          }}
          onPendingChange={changePending}
          onCreated={(templateId) => {
            setCreatedTemplateId(templateId);
            setAssigning(false);
          }}
        />
      ) : target.mode !== 'view' && initial.current ? (
        <EquipmentTypeEditor
          mode={target.mode}
          record={initial.current}
          onClose={onClose}
          onSaved={onSaved}
          onPendingChange={changePending}
          reload={reload}
        />
      ) : query.isError ? (
        <ErrorMessage
          error={equipmentTypeError(query.error, t)}
          retry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <p role="status">{t('equipmentTypes.loadingDetails')}</p>
      ) : !record ? (
        <ErrorMessage error={t('equipmentTypes.missing')} />
      ) : (
        <>
          <HSEBreadcrumb
            page={getHSEPage('/hse/equipment-types')}
            current={checklistText(record.name_en, record.name_ar, i18n.language) || record.code}
            onBack={onClose}
            disabled={assignmentPending}
          />
          <dl className="equipment-type-details">
            {equipmentTypeFields.map((field) => (
              <div key={field}>
                <dt>
                  {t(
                    `equipmentTypes.${field === 'description_en' ? 'englishDescription' : field === 'description_ar' ? 'arabicDescription' : field}`,
                  )}
                </dt>
                <dd dir="auto">{record[field] || t('common.notRecorded')}</dd>
              </div>
            ))}
            <div>
              <dt>{t('equipmentTypes.status')}</dt>
              <dd>
                {t(record.is_active ? 'checklistLibrary.active' : 'checklistLibrary.inactive')}
              </dd>
            </div>
          </dl>
          <EquipmentTypeAssignments
            key={record.id}
            equipmentType={record}
            onPendingChange={changePending}
            onAssign={() => {
              setRestoreAssignFocus(true);
              setAssigning(true);
            }}
            restoreAssignFocus={restoreAssignFocus}
            createdTemplateId={createdTemplateId}
          />
          <div className="checklist-dialog-actions">
            <button type="button" disabled={assignmentPending} onClick={onClose}>
              {t('common.close')}
            </button>
          </div>
        </>
      )}
    </ChecklistDialog>
  );
}

function EquipmentTypeEditor({
  mode,
  record,
  reload,
  onClose,
  onSaved,
  onPendingChange,
}: {
  mode: 'create' | 'edit' | 'deactivate';
  record?: HSEEquipmentType;
  reload(): Promise<HSEEquipmentType>;
  onClose(): void;
  onSaved(record: HSEEquipmentType, created: boolean): void;
  onPendingChange(pending: boolean): void;
}) {
  const { t, i18n } = useTranslation();
  const { user, hseRole, loading } = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const actions = useHSEEquipmentTypeActions();
  const [baseline, setBaseline] = useState(record);
  const [fields, setFields] = useState(() => equipmentTypeValues(record));
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [working, setWorking] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onPendingChange(false);
    };
  }, [onPendingChange]);
  const pending = working || actions.create.isPending || actions.update.isPending;
  const allowed = Boolean(user && !loading && hseRole === 'hse_engineer' && !blocked);
  const latestAllowed = useRef(allowed);
  latestAllowed.current = allowed;
  const changed =
    mode !== 'edit' || !baseline || Object.keys(equipmentTypePatch(fields, baseline)).length > 0;
  const canSubmit =
    allowed &&
    !pending &&
    !conflict &&
    changed &&
    (mode !== 'deactivate' || baseline?.is_active === true);

  function start() {
    submitting.current = true;
    setWorking(true);
    onPendingChange(true);
  }
  function finish() {
    submitting.current = false;
    if (mounted.current) {
      setWorking(false);
      onPendingChange(false);
    }
  }
  async function loadLatest() {
    if (pending || submitting.current) return;
    start();
    try {
      const fresh = await reload();
      if (!mounted.current) return;
      setBaseline(fresh);
      setFields(equipmentTypeValues(fresh));
      setConflict(false);
      setAttempted(false);
      setError(null);
    } catch (cause) {
      if (mounted.current) setError(cause);
    } finally {
      finish();
    }
  }
  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!canSubmit || submitting.current) return;
    setAttempted(true);
    setError(null);
    if (
      mode !== 'deactivate' &&
      equipmentTypeFields.some((field) => equipmentTypeFieldError(field, fields[field]))
    )
      return;
    start();
    try {
      let input: HSEEquipmentTypeUpdateInput;
      let result: HSEEquipmentType;
      if (mode === 'create') {
        const values = equipmentTypeCreateInput(fields);
        validateEquipmentTypeCreate(values);
        result = await actions.create.mutateAsync(values);
        input = values;
        if (result.code !== values.code || !isUUID(result.id)) throw new HSEError('INVALID_STATE');
      } else {
        if (!baseline) throw new HSEError('NOT_FOUND');
        const fresh = await reload();
        if (!mounted.current) return;
        if (!latestAllowed.current) throw new HSEError('FORBIDDEN');
        if (!sameEquipmentType(baseline, fresh)) {
          setConflict(true);
          throw new HSEError('INVALID_STATE', { cause: 'EQUIPMENT_TYPE_CHANGED' });
        }
        input = mode === 'deactivate' ? { is_active: false } : equipmentTypePatch(fields, baseline);
        validateChecklistMetadata(input);
        result = await actions.update.mutateAsync({ id: baseline.id, input });
        if (result.id.toLowerCase() !== baseline.id.toLowerCase() || result.code !== baseline.code)
          throw new HSEError('INVALID_STATE');
      }
      const mutableFields = [
        'name_en',
        'name_ar',
        'description_en',
        'description_ar',
        'is_active',
      ] as const;
      if (
        !mutableFields.every(
          (field) => input[field] === undefined || input[field] === result[field],
        )
      )
        throw new HSEError('INVALID_STATE');
      if (!mounted.current) return;
      onPendingChange(false);
      toast.show(
        t(
          mode === 'create'
            ? 'equipmentTypes.created'
            : mode === 'deactivate'
              ? 'equipmentTypes.deactivated'
              : 'equipmentTypes.updated',
        ),
      );
      onSaved(result, mode === 'create');
    } catch (cause) {
      if (!mounted.current) return;
      setError(cause);
      if (
        cause instanceof HSEError &&
        ['FORBIDDEN', 'UNAUTHORIZED', 'NOT_FOUND', 'IMMUTABLE_RECORD'].includes(cause.code)
      )
        setBlocked(true);
      if (
        cause instanceof HSEError &&
        (cause.cause === 'EQUIPMENT_TYPE_CHANGED' || cause.code === 'NOT_FOUND')
      )
        await client.invalidateQueries({ queryKey: hseKeys.genericEquipmentTypeLists });
    } finally {
      finish();
    }
  }

  const feedback = (
    <>
      {pending && <p role="status">{t('common.saving')}</p>}
      {error !== null && <ErrorMessage error={equipmentTypeError(error, t)} />}
      {conflict && (
        <button type="button" disabled={pending} onClick={() => void loadLatest()}>
          {t('equipmentTypes.loadLatest')}
        </button>
      )}
      <div className="checklist-dialog-actions">
        <button type="button" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button
          type={mode === 'deactivate' ? 'button' : 'submit'}
          className={mode === 'deactivate' ? 'checklist-danger' : 'checklist-primary'}
          disabled={!canSubmit}
          onClick={mode === 'deactivate' ? () => void save() : undefined}
        >
          {t(
            mode === 'deactivate'
              ? 'equipmentTypes.confirmDeactivate'
              : mode === 'create'
                ? 'equipmentTypes.create'
                : 'common.saveChanges',
          )}
        </button>
      </div>
    </>
  );
  if (mode === 'deactivate')
    return (
      <div className="equipment-type-confirm" aria-busy={pending}>
        <p dir="auto">
          <strong>
            {baseline && checklistText(baseline.name_en, baseline.name_ar, i18n.language)}
          </strong>
        </p>
        <p>{t('equipmentTypes.deactivateWarning')}</p>
        {!baseline?.is_active && <p role="status">{t('equipmentTypes.stateChanged')}</p>}
        {feedback}
      </div>
    );
  return (
    <form
      className="checklist-form checklist-create-form"
      noValidate
      aria-busy={pending}
      onSubmit={(event) => void save(event)}
    >
      <p className="checklist-library-hint">{t('checklistCreate.requiredHint')}</p>
      <fieldset className="checklist-fields" disabled={pending || !allowed}>
        {equipmentTypeFields.map((field) => {
          const description = field === 'description_en' || field === 'description_ar';
          const immutable = field === 'code' && mode === 'edit';
          const message =
            attempted && !immutable ? equipmentTypeFieldError(field, fields[field]) : null;
          const id = `equipment-type-field-${field}`;
          const props = {
            id,
            name: field,
            value: fields[field],
            required: !description,
            readOnly: immutable,
            lang: field.endsWith('_ar') ? 'ar' : 'en',
            dir: field.endsWith('_ar') ? 'rtl' : 'ltr',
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
                {t(`equipmentTypes.${field}`)}
                {!description && <span aria-hidden="true"> *</span>}
              </label>
              {description ? <textarea {...props} rows={3} /> : <input {...props} type="text" />}
              {field === 'code' && (
                <small id={`${id}-hint`} className="checklist-library-hint">
                  {t(immutable ? 'equipmentTypes.codeImmutable' : 'checklistCreate.codeFormat')}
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
      </fieldset>
      {feedback}
    </form>
  );
}
