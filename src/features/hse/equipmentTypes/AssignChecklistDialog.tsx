import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { HSEChecklistLibraryItem, HSEEquipmentType } from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import { isUUID } from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useAuth } from '../../auth/AuthProvider';
import { hseKeys } from '../queryKeys';
import { checklistError, checklistText } from '../checklist/checklistModel';
import {
  useHSEChecklistAssignments,
  useHSEChecklistAssignmentActions,
  useHSEChecklistTemplate,
  useHSEChecklistTemplates,
  useHSEEligibleChecklists,
  useHSEEquipmentType,
  useHSEGenericChecklistVersions,
} from '../checklist/checklistQueries';

const pageSize = 12;
// Inspection eligibility requires an existing assignment. Creation instead uses the
// library's active/Published summary and fresh template/version reads before the RPC.
// The unique type/template pair includes inactive rows; the RPC upserts/reactivates,
// so this creation form deliberately disables every existing pair.
const pairFilter = (typeId: string, templateId: string) => ({
  equipment_type_id: typeId,
  checklist_template_id: templateId,
  active: null,
  limit: 1,
});

/** Form content hosted by EquipmentTypeDialog's existing ChecklistDialog, never a nested modal. */
export function AssignChecklistDialog({
  equipmentType,
  onClose,
  onCreated,
  onPendingChange,
}: {
  equipmentType: HSEEquipmentType;
  onClose(): void;
  onCreated(templateId: string): void;
  onPendingChange(pending: boolean): void;
}) {
  const { t, i18n } = useTranslation();
  const { user, hseRole, loading } = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter] = useState({ search: '', page: 0 });
  const [selected, setSelected] = useState<HSEChecklistLibraryItem | null>(null);
  const [setDefault, setSetDefault] = useState(false);
  const [working, setWorking] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const library = useHSEChecklistTemplates({
    search: filter.search || null,
    active: true,
    limit: pageSize,
    offset: filter.page * pageSize,
  });
  const type = useHSEEquipmentType(equipmentType.id);
  const template = useHSEChecklistTemplate(selected?.template_id);
  const versions = useHSEGenericChecklistVersions(selected?.template_id);
  const pair = useHSEChecklistAssignments(
    pairFilter(equipmentType.id, selected?.template_id ?? ''),
    selected !== null,
  );
  const eligible = useHSEEligibleChecklists(equipmentType.id);
  const { assign } = useHSEChecklistAssignmentActions();
  const denied = [
    error,
    library.error,
    type.error,
    template.error,
    versions.error,
    pair.error,
  ].some(
    (cause) => cause instanceof HSEError && ['FORBIDDEN', 'UNAUTHORIZED'].includes(cause.code),
  );
  const allowed = Boolean(user && !loading && hseRole === 'hse_engineer' && !denied);
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;
  const searching = searchInput.trim() !== filter.search;
  const existing = !pair.isError
    ? pair.data?.find(
        (row) =>
          row.equipment_type_id === equipmentType.id &&
          row.checklist_template_id === selected?.template_id,
      )
    : undefined;
  const pending = working || assign.isPending;
  const choices =
    !library.isError && !searching
      ? (library.data?.filter((row) => row.is_active && row.published_version !== null) ?? [])
      : [];
  const more =
    library.data?.[0]?.total_count !== undefined &&
    (filter.page + 1) * pageSize < library.data[0].total_count;
  const selectionError = type.error ?? template.error ?? versions.error;
  const selectionReady =
    selected !== null &&
    !selectionError &&
    type.data?.is_active === true &&
    template.data?.id === selected.template_id &&
    template.data.is_active &&
    versions.data?.some(
      (version) => version.template_id === selected.template_id && version.state === 'published',
    ) &&
    choices.some((candidate) => candidate.template_id === selected.template_id);
  const canSubmit =
    allowed &&
    !pending &&
    !needsRefresh &&
    !searching &&
    !library.isFetching &&
    selectionReady &&
    !pair.isPending &&
    !pair.isError &&
    !existing;
  const selectionIneligible =
    selected !== null &&
    !selectionReady &&
    !selectionError &&
    !library.isError &&
    !searching &&
    !pending &&
    !type.isFetching &&
    !template.isFetching &&
    !versions.isFetching &&
    !library.isFetching;

  useEffect(() => {
    mounted.current = true;
    searchRef.current?.focus();
    return () => {
      mounted.current = false;
      onPendingChange(false);
    };
  }, [onPendingChange]);
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setFilter((current) =>
          current.search === searchInput.trim() ? current : { search: searchInput.trim(), page: 0 },
        ),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  useEffect(() => {
    if (!library.isError && !library.isFetching && library.data?.length === 0 && filter.page > 0)
      setFilter((current) => ({ ...current, page: 0 }));
  }, [library.isError, library.isFetching, library.data, filter.page]);

  function changePending(value: boolean) {
    busy.current = value;
    setWorking(value);
    onPendingChange(value);
  }
  function errorMessage(cause: unknown) {
    if (cause instanceof HSEError) {
      if (cause.code === 'DUPLICATE_RECORD') return t('checklistAssignmentCreate.duplicate');
      if (cause.code === 'INVALID_INPUT' && cause.cause === 'SELECTION_REQUIRED')
        return t('checklistAssignmentCreate.required');
      if (['INVALID_STATE', 'INVALID_INPUT', 'NOT_FOUND', 'IMMUTABLE_RECORD'].includes(cause.code))
        return t('checklistAssignmentCreate.ineligible');
      if (cause.code !== 'UNKNOWN_ERROR') return checklistError(cause, t);
    }
    return t('checklistAssignmentCreate.failed');
  }
  async function reconcile() {
    await Promise.all([
      client.invalidateQueries({
        queryKey: hseKeys.genericAssignments,
        predicate: (query) => {
          const scope = query.queryKey[2];
          return Boolean(
            scope &&
            typeof scope === 'object' &&
            'equipment_type_id' in scope &&
            scope.equipment_type_id === equipmentType.id,
          );
        },
      }),
      client.invalidateQueries({ queryKey: hseKeys.genericEquipmentTypeLists }),
      eligible.refetch({ throwOnError: true }),
      library.refetch({ throwOnError: true }),
    ]);
  }
  async function refreshCandidates() {
    if (busy.current) return;
    changePending(true);
    try {
      await reconcile();
      await type.refetch({ throwOnError: true });
      if (selected)
        await Promise.all([
          pair.refetch({ throwOnError: true }),
          template.refetch({ throwOnError: true }),
          versions.refetch({ throwOnError: true }),
        ]);
      if (mounted.current) {
        setNeedsRefresh(false);
        setError(null);
      }
    } catch (cause) {
      if (mounted.current) setError(cause);
    } finally {
      if (mounted.current) changePending(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || pending || !allowed || needsRefresh) return;
    if (!selected) {
      setError(new HSEError('INVALID_INPUT', { cause: 'SELECTION_REQUIRED' }));
      return;
    }
    if (!canSubmit) return;
    changePending(true);
    setError(null);
    try {
      const [equipment, checklist, published, association] = await Promise.all([
        type.refetch({ throwOnError: true }),
        template.refetch({ throwOnError: true }),
        versions.refetch({ throwOnError: true }),
        pair.refetch({ throwOnError: true }),
      ]);
      if (!mounted.current) return;
      if (!allowedRef.current) throw new HSEError('FORBIDDEN');
      if (
        equipment.data?.id !== equipmentType.id ||
        !equipment.data.is_active ||
        checklist.data?.id !== selected.template_id ||
        !checklist.data.is_active ||
        !published.data?.some(
          (version) =>
            version.template_id === selected.template_id && version.state === 'published',
        )
      )
        throw new HSEError('INVALID_STATE');
      if (!association.data || association.data.length > 0) throw new HSEError('DUPLICATE_RECORD');
      const id = await assign.mutateAsync({
        equipment_type_id: equipmentType.id,
        checklist_template_id: selected.template_id,
        set_default: setDefault,
      });
      const [saved, resolved] = await Promise.all([
        pair.refetch({ throwOnError: true }),
        eligible.refetch({ throwOnError: true }),
      ]);
      const record = saved.data?.find(
        (row) =>
          row.id === id &&
          row.equipment_type_id === equipmentType.id &&
          row.checklist_template_id === selected.template_id,
      );
      if (
        !isUUID(id) ||
        !record?.is_active ||
        (setDefault && !record.is_default) ||
        !resolved.data?.some(
          (row) =>
            row.assignment_id === id &&
            row.equipment_type_id === equipmentType.id &&
            row.checklist_template_id === selected.template_id &&
            (!setDefault || row.is_default),
        )
      )
        throw new HSEError('INVALID_STATE');
      if (!mounted.current) return;
      toast.show(t('checklistAssignmentCreate.created'));
      onCreated(selected.template_id);
    } catch (cause) {
      if (!mounted.current) return;
      setError(cause);
      setNeedsRefresh(true);
      // Reconcile uncertain completion without replaying a possibly committed write.
      await Promise.allSettled([reconcile(), pair.refetch({ throwOnError: true })]);
    } finally {
      if (mounted.current) changePending(false);
    }
  }

  return (
    <form
      className="checklist-form assignment-create-form"
      noValidate
      aria-busy={pending}
      onSubmit={(event) => void submit(event)}
    >
      <p dir="auto">
        <strong>
          {checklistText(equipmentType.name_en, equipmentType.name_ar, i18n.language)}
        </strong>{' '}
        ({equipmentType.code})
      </p>
      <p className="checklist-library-hint">{t('checklistAssignmentCreate.hint')}</p>
      <label htmlFor="assignment-search">{t('checklistAssignmentCreate.search')}</label>
      <input
        id="assignment-search"
        ref={searchRef}
        type="search"
        dir="auto"
        value={searchInput}
        disabled={pending || needsRefresh || !allowed}
        onChange={(event) => {
          setSearchInput(event.target.value);
          setSelected(null);
          setError(null);
        }}
      />
      {library.isError ? (
        <ErrorMessage error={errorMessage(library.error)} />
      ) : library.isPending || searching ? (
        <p role="status">{t('checklistAssignmentCreate.loading')}</p>
      ) : (
        <>
          {!choices.length && (
            <p>
              {t(
                library.data?.length || filter.page > 0
                  ? 'checklistAssignmentCreate.emptyPage'
                  : 'checklistAssignmentCreate.empty',
              )}
            </p>
          )}
          <fieldset
            className="assignment-candidates"
            disabled={pending || needsRefresh || !allowed || library.isFetching}
          >
            <legend>{t('checklistAssignmentCreate.select')}</legend>
            {choices.map((candidate) => (
              <CandidateOption
                key={candidate.template_id}
                candidate={candidate}
                typeId={equipmentType.id}
                selectedId={selected?.template_id}
                onSelect={() => {
                  setSelected(candidate);
                  setError(null);
                }}
              />
            ))}
          </fieldset>
          {(filter.page > 0 || more) && (
            <nav
              className="equipment-type-actions"
              aria-label={t('checklistAssignmentCreate.pages')}
            >
              <button
                type="button"
                disabled={pending || needsRefresh || library.isFetching || filter.page === 0}
                onClick={() => {
                  setSelected(null);
                  setFilter((current) => ({ ...current, page: current.page - 1 }));
                }}
              >
                {t('checklistLibrary.previous')}
              </button>
              <span>{t('checklistAssignmentCreate.page', { page: filter.page + 1 })}</span>
              <button
                type="button"
                disabled={
                  pending ||
                  needsRefresh ||
                  library.isFetching ||
                  !more ||
                  (filter.page + 1) * pageSize > 1_000_000
                }
                onClick={() => {
                  setSelected(null);
                  setFilter((current) => ({ ...current, page: current.page + 1 }));
                }}
              >
                {t('checklistLibrary.next')}
              </button>
            </nav>
          )}
        </>
      )}
      {selected && (
        <p dir="auto">
          {t('checklistAssignmentCreate.selected', {
            name: checklistText(selected.name_en, selected.name_ar, i18n.language),
          })}
        </p>
      )}
      {pair.isError && <ErrorMessage error={errorMessage(pair.error)} />}
      {selectionError && <ErrorMessage error={errorMessage(selectionError)} />}
      {selectionIneligible && <ErrorMessage error={t('checklistAssignmentCreate.ineligible')} />}
      {existing && (
        <p role="alert">
          {t(
            existing.is_active
              ? 'checklistAssignmentCreate.duplicate'
              : 'checklistAssignmentCreate.previousAssignment',
          )}
        </p>
      )}
      <label className="assignment-default">
        <input
          type="checkbox"
          checked={setDefault}
          disabled={pending || needsRefresh || !allowed}
          onChange={(event) => setSetDefault(event.target.checked)}
        />
        {t('checklistAssignmentCreate.setDefault')}
      </label>
      {pending && <p role="status">{t('common.saving')}</p>}
      {error !== null && <ErrorMessage error={errorMessage(error)} />}
      {(error !== null ||
        library.isError ||
        pair.isError ||
        selectionError ||
        selectionIneligible ||
        needsRefresh) && (
        <button type="button" disabled={pending} onClick={() => void refreshCandidates()}>
          {t('checklistAssignmentCreate.refresh')}
        </button>
      )}
      {existing && !pending && (
        <button type="button" onClick={() => onCreated(existing.checklist_template_id)}>
          {t('checklistAssignmentCreate.viewExisting')}
        </button>
      )}
      <div className="checklist-dialog-actions">
        <button type="button" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="checklist-primary" disabled={!canSubmit}>
          {t('checklistAssignmentCreate.confirm')}
        </button>
      </div>
    </form>
  );
}

function CandidateOption({
  candidate,
  typeId,
  selectedId,
  onSelect,
}: {
  candidate: HSEChecklistLibraryItem;
  typeId: string;
  selectedId?: string;
  onSelect(): void;
}) {
  const { t, i18n } = useTranslation();
  const pair = useHSEChecklistAssignments(pairFilter(typeId, candidate.template_id));
  const existing = pair.data?.[0];
  return (
    <div className="assignment-candidate">
      <label>
        <input
          type="radio"
          name="checklist-template"
          value={candidate.template_id}
          checked={selectedId === candidate.template_id}
          disabled={pair.isPending || pair.isFetching || pair.isError || existing !== undefined}
          onChange={onSelect}
        />
        <span dir="auto">
          {checklistText(candidate.name_en, candidate.name_ar, i18n.language) || candidate.code}
        </span>
        <small dir="ltr">{candidate.code}</small>
        <small>
          {t('checklistLibrary.publishedVersion', { version: candidate.published_version })}
        </small>
        {existing && (
          <small>
            {t(
              existing.is_active
                ? 'checklistAssignmentCreate.alreadyAssigned'
                : 'checklistAssignmentCreate.previousAssignment',
            )}
          </small>
        )}
        {pair.isPending && <small role="status">{t('checklistAssignmentCreate.checking')}</small>}
      </label>
      {pair.isError && (
        <ErrorMessage error={checklistError(pair.error, t)} retry={() => void pair.refetch()} />
      )}
    </div>
  );
}
