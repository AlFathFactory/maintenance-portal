import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { isUUID } from '../../../services/hse/validation';
import type { TFunction } from 'i18next';
import type {
  HSEChecklistAssignment,
  HSEEligibleChecklist,
  HSEEquipmentType,
} from '../../../domain/hseChecklist';
import { HSEError, isHSEAccessError } from '../../../services/hse/errors';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useAuth } from '../../auth/AuthProvider';
import { checklistError, checklistText } from '../checklist/checklistModel';
import {
  useHSEChecklistAssignments,
  useHSEChecklistAssignmentActions,
  useHSEChecklistTemplate,
  useHSEEligibleChecklists,
  useHSEEquipmentType,
} from '../checklist/checklistQueries';

const pageSize = 20;

function assignmentError(cause: unknown, t: TFunction): string {
  if (cause instanceof HSEError) {
    if (
      [
        'INVALID_STATE',
        'INVALID_INPUT',
        'NOT_FOUND',
        'DUPLICATE_RECORD',
        'IMMUTABLE_RECORD',
      ].includes(cause.code)
    )
      return t('checklistAssignments.changed');
    if (cause.code !== 'UNKNOWN_ERROR') return checklistError(cause, t);
  }
  return t('checklistAssignments.failed');
}

export function EquipmentTypeAssignments({
  equipmentType,
  onPendingChange,
  onAssign,
  restoreAssignFocus = false,
  createdTemplateId,
}: {
  equipmentType: HSEEquipmentType;
  onPendingChange(pending: boolean): void;
  onAssign(): void;
  restoreAssignFocus?: boolean;
  createdTemplateId?: string;
}) {
  const { t, i18n } = useTranslation();
  const { user, hseRole, loading } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    assignment: HSEChecklistAssignment;
    name: string;
  } | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const assignButton = useRef<HTMLButtonElement>(null);
  const focusRestored = useRef(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const list = useHSEChecklistAssignments({
    equipment_type_id: equipmentType.id,
    active: null,
    limit: pageSize,
    offset: page * pageSize,
  });
  const eligible = useHSEEligibleChecklists(equipmentType.id);
  const created = useHSEChecklistAssignments(
    { equipment_type_id: equipmentType.id, checklist_template_id: createdTemplateId, limit: 1 },
    Boolean(createdTemplateId),
  );
  const createdRow = !created.isError
    ? created.data?.find(
        (row) =>
          row.checklist_template_id === createdTemplateId &&
          row.equipment_type_id === equipmentType.id,
      )
    : undefined;
  const type = useHSEEquipmentType(equipmentType.id);
  const actions = useHSEChecklistAssignmentActions();
  const denied = [list.error, eligible.error, type.error, error].some(isHSEAccessError);
  const canManage = Boolean(user && !loading && hseRole === 'hse_engineer' && !denied);
  const allowed = useRef(canManage);
  allowed.current = canManage;
  const ready = !list.isError && list.data !== undefined;
  const rows = ready ? list.data.filter((row) => row.equipment_type_id === equipmentType.id) : [];
  const locked =
    pending || needsRefresh || list.isFetching || eligible.isFetching || type.isFetching;
  const displayRows =
    createdRow && !rows.some((row) => row.id === createdRow.id) ? [createdRow, ...rows] : rows;

  useEffect(() => {
    if (restoreAssignFocus && !focusRestored.current && !locked && assignButton.current) {
      assignButton.current.focus();
      focusRestored.current = true;
    }
  }, [restoreAssignFocus, locked]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onPendingChange(false);
    };
  }, [onPendingChange]);
  useEffect(() => {
    if (!canManage) setConfirmation(null);
  }, [canManage]);
  useEffect(() => {
    if (confirmation) confirmationHeading.current?.focus();
  }, [confirmation]);

  function changePending(value: boolean) {
    busy.current = value;
    setPending(value);
    onPendingChange(value);
  }
  async function refresh() {
    const [assignments, choices, equipment, recent] = await Promise.all([
      list.refetch({ throwOnError: true }),
      eligible.refetch({ throwOnError: true }),
      type.refetch({ throwOnError: true }),
      createdTemplateId ? created.refetch({ throwOnError: true }) : undefined,
    ]);
    if (!assignments.data || !choices.data || equipment.data?.id !== equipmentType.id)
      throw new HSEError('NOT_FOUND');
    const additional =
      recent?.data?.filter(
        (row) =>
          row.equipment_type_id === equipmentType.id &&
          !assignments.data.some((entry) => entry.id === row.id),
      ) ?? [];
    return {
      assignments: [...assignments.data, ...additional],
      choices: choices.data,
      equipment: equipment.data,
    };
  }
  async function retry() {
    if (busy.current) return;
    changePending(true);
    try {
      const fresh = await refresh();
      if (mounted.current) {
        setNeedsRefresh(false);
        setError(null);
        setConfirmation((current) => {
          if (!current) return null;
          const assignment = fresh.assignments.find(
            (row) => row.id === current.assignment.id && row.is_active,
          );
          return assignment ? { ...current, assignment } : null;
        });
      }
    } catch (cause) {
      if (mounted.current) setError(cause);
    } finally {
      if (mounted.current) changePending(false);
    }
  }
  function closeConfirmation() {
    if (busy.current) return;
    setConfirmation(null);
    heading.current?.focus();
  }
  async function mutate(operation: 'default' | 'deactivate', before: HSEChecklistAssignment) {
    if (!canManage || locked || busy.current) return;
    changePending(true);
    setError(null);
    try {
      const fresh = await refresh();
      if (!mounted.current) return;
      if (!allowed.current) throw new HSEError('FORBIDDEN');
      const current = fresh.assignments.find(
        (row) => row.id === before.id && row.equipment_type_id === equipmentType.id,
      );
      if (
        !current ||
        !current.is_active ||
        current.updated_at !== before.updated_at ||
        current.is_default !== before.is_default
      )
        throw new HSEError('INVALID_STATE');
      if (operation === 'default') {
        if (
          !fresh.equipment.is_active ||
          !fresh.choices.some(
            (choice) =>
              choice.assignment_id === current.id &&
              choice.checklist_template_id === current.checklist_template_id,
          )
        )
          throw new HSEError('INVALID_STATE');
        await actions.setDefault.mutateAsync({ assignment_id: current.id });
      } else await actions.deactivate.mutateAsync({ assignment_id: current.id });
      const confirmed = await refresh();
      const record = confirmed.assignments.find((row) => row.id === before.id);
      if (
        !record ||
        (operation === 'default'
          ? !record.is_active ||
            !record.is_default ||
            confirmed.choices.filter((row) => row.is_default).length !== 1 ||
            !confirmed.choices.some((row) => row.assignment_id === record.id && row.is_default)
          : record.is_active || record.is_default)
      )
        throw new HSEError('INVALID_STATE');
      if (!mounted.current) return;
      setConfirmation(null);
      toast.show(
        t(
          operation === 'default'
            ? 'checklistAssignments.defaultUpdated'
            : 'checklistAssignments.deactivated',
        ),
      );
      heading.current?.focus();
    } catch (cause) {
      if (!mounted.current) return;
      setError(cause);
      setNeedsRefresh(true);
      // A lost response may follow a committed mutation. Re-read; never resubmit automatically.
      try {
        await refresh();
      } catch {
        /* Keep the original action error and require an explicit refresh. */
      }
    } finally {
      if (mounted.current) changePending(false);
    }
  }

  return (
    <section
      className="equipment-type-assignments"
      aria-labelledby="assignment-title"
      aria-busy={pending}
    >
      <div className="equipment-assignment-heading">
        <h3 id="assignment-title" tabIndex={-1} ref={heading}>
          {t('checklistAssignments.title')}
        </h3>
        {canManage ? (
          <button
            type="button"
            ref={assignButton}
            className="checklist-primary"
            disabled={locked || confirmation !== null || !equipmentType.is_active || !ready}
            onClick={onAssign}
          >
            {t('checklistAssignmentCreate.title')}
          </button>
        ) : (
          <p className="checklist-library-hint">{t('checklistAssignments.readOnly')}</p>
        )}
      </div>
      <p className="checklist-library-hint">{t('checklistAssignments.policy')}</p>
      {!equipmentType.is_active && <p role="status">{t('checklistAssignments.inactiveType')}</p>}
      {pending && <p role="status">{t('common.saving')}</p>}
      {error !== null && <ErrorMessage error={assignmentError(error, t)} />}
      {(needsRefresh || error !== null) && (
        <button type="button" disabled={pending} onClick={() => void retry()}>
          {t('checklistAssignments.refresh')}
        </button>
      )}
      {list.isError ? (
        <ErrorMessage
          error={assignmentError(list.error, t)}
          retry={pending ? undefined : () => void retry()}
        />
      ) : list.isPending ? (
        <p role="status">{t('checklistAssignments.loading')}</p>
      ) : (
        <>
          {eligible.isError && (
            <ErrorMessage
              error={assignmentError(eligible.error, t)}
              retry={pending ? undefined : () => void retry()}
            />
          )}
          {!displayRows.length && (
            <p role="status">
              {t('checklistAssignments.empty')}{' '}
              {canManage && equipmentType.is_active && t('checklistAssignments.emptyHint')}
            </p>
          )}
          {createdTemplateId && created.isError && (
            <ErrorMessage
              error={assignmentError(created.error, t)}
              retry={() => void created.refetch()}
            />
          )}
          {createdRow && !rows.some((row) => row.id === createdRow.id) && (
            <p>{t('checklistAssignmentCreate.shownFirst')}</p>
          )}
          <div className="equipment-assignment-list">
            {displayRows.map((row) => (
              <AssignmentRow
                key={row.id}
                assignment={row}
                eligible={
                  eligible.isError
                    ? undefined
                    : eligible.data?.find(
                        (choice) =>
                          choice.assignment_id === row.id &&
                          choice.equipment_type_id === equipmentType.id &&
                          choice.checklist_template_id === row.checklist_template_id,
                      )
                }
                canManage={canManage}
                disabled={locked || confirmation !== null || denied}
                canDefault={equipmentType.is_active && !eligible.isError && !type.isError}
                onDefault={() => void mutate('default', row)}
                onDeactivate={(name) => {
                  setError(null);
                  setConfirmation({ assignment: row, name });
                }}
              />
            ))}
          </div>
          {(page > 0 || rows.length === pageSize) && (
            <nav className="equipment-type-actions" aria-label={t('checklistAssignments.pages')}>
              <button
                type="button"
                disabled={pending || confirmation !== null || page === 0}
                onClick={() => {
                  setPage((value) => value - 1);
                  setError(null);
                }}
              >
                {t('checklistLibrary.previous')}
              </button>
              <button
                type="button"
                disabled={pending || confirmation !== null || rows.length < pageSize}
                onClick={() => {
                  setPage((value) => value + 1);
                  setError(null);
                }}
              >
                {t('checklistLibrary.next')}
              </button>
            </nav>
          )}
        </>
      )}
      {confirmation && canManage && (
        <div
          className="equipment-assignment-confirm"
          role="group"
          aria-labelledby="assignment-confirm-title"
        >
          <h4 id="assignment-confirm-title" ref={confirmationHeading} tabIndex={-1}>
            {t('checklistAssignments.confirmTitle')}
          </h4>
          <p dir="auto">
            <strong>{confirmation.name}</strong> ·{' '}
            {checklistText(equipmentType.name_en, equipmentType.name_ar, i18n.language)} (
            {equipmentType.code})
          </p>
          <p>{t('checklistAssignments.deactivateWarning')}</p>
          {confirmation.assignment.is_default && <p>{t('checklistAssignments.defaultWarning')}</p>}
          <div className="checklist-dialog-actions">
            <button type="button" disabled={pending} onClick={closeConfirmation}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="checklist-danger"
              disabled={locked}
              onClick={() => void mutate('deactivate', confirmation.assignment)}
            >
              {t('checklistAssignments.confirmDeactivate')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function AssignmentRow({
  assignment,
  eligible,
  canManage,
  disabled,
  canDefault,
  onDefault,
  onDeactivate,
}: {
  assignment: HSEChecklistAssignment;
  eligible?: HSEEligibleChecklist;
  canManage: boolean;
  disabled: boolean;
  canDefault: boolean;
  onDefault(): void;
  onDeactivate(name: string): void;
}) {
  const { t, i18n } = useTranslation();
  const template = useHSEChecklistTemplate(assignment.checklist_template_id);
  const validId = isUUID(assignment.checklist_template_id);
  const record =
    validId && !template.isError && template.data?.id === assignment.checklist_template_id
      ? template.data
      : null;
  const name = record
    ? checklistText(record.name_en, record.name_ar, i18n.language) || record.code
    : eligible
      ? checklistText(eligible.checklist_name_en, eligible.checklist_name_ar, i18n.language) ||
        eligible.checklist_code
      : t('checklistAssignments.unavailable');
  return (
    <article
      className="equipment-assignment"
      data-default={assignment.is_default || undefined}
      aria-label={name}
    >
      <h4 dir="auto">
        {record && !disabled && !template.isFetching ? (
          <Link className="equipment-assignment-link" to={`/hse/checklist/${record.id}`}>
            {name}
          </Link>
        ) : (
          name
        )}
      </h4>
      {record && (
        <p className="checklist-card-code" dir="ltr">
          {record.code}
        </p>
      )}
      {validId && template.isPending && (
        <p role="status">{t('checklistAssignments.loadingName')}</p>
      )}
      {template.isError && (
        <ErrorMessage
          error={assignmentError(template.error, t)}
          retry={disabled ? undefined : () => void template.refetch()}
        />
      )}
      <div className="checklist-card-versions">
        <span
          className={`checklist-badge checklist-badge-${assignment.is_active ? 'published' : 'archived'}`}
        >
          {t(
            assignment.is_active ? 'checklistAssignments.active' : 'checklistAssignments.inactive',
          )}
        </span>
        {assignment.is_default && (
          <span className="checklist-badge equipment-default">
            {t('checklistAssignments.default')}
          </span>
        )}
      </div>
      <div className="equipment-template-status">
        {record && (
          <span className="checklist-library-hint">
            {t(
              record.is_active
                ? 'checklistAssignments.templateActive'
                : 'checklistAssignments.templateInactive',
            )}
          </span>
        )}
        {eligible && (
          <span>
            {t('checklistAssignments.currentPublished', { version: eligible.version_number })}
          </span>
        )}
      </div>
      {canManage && validId && !isHSEAccessError(template.error) && (
        <div className="equipment-type-actions">
          {assignment.is_active && !assignment.is_default && eligible && canDefault && (
            <button type="button" disabled={disabled} onClick={onDefault}>
              {t('checklistAssignments.setDefault')}
            </button>
          )}
          {assignment.is_active && (
            <button
              type="button"
              disabled={disabled}
              className="equipment-type-deactivate"
              onClick={() => onDeactivate(name)}
            >
              {t('checklistAssignments.deactivate')}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
