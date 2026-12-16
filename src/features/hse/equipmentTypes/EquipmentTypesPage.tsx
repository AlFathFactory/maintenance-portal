import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthProvider';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { HSEError } from '../../../services/hse/errors';
import { useHSEEquipmentTypes, useHSEEquipmentTypeActions } from '../checklist/checklistQueries';
import { checklistText } from '../checklist/checklistModel';
import { EquipmentTypeDialog, type EquipmentTypeTarget } from './EquipmentTypeDialog';
import { equipmentTypeError, filterEquipmentTypes } from './equipmentTypeModel';
import '../checklist/checklist.css';
import './equipmentTypes.css';

export function EquipmentTypesPage() {
  const { t } = useTranslation();
  const { user, hseRole, loading } = useAuth();
  if (loading) return <p role="status">{t('access.verifying')}</p>;
  if (!user || !hseRole) return <ErrorMessage error={t('errors.forbidden')} />;
  return <EquipmentTypesView />;
}

function EquipmentTypesView() {
  const { t, i18n } = useTranslation();
  const { hseRole } = useAuth();
  const toast = useToast();
  const { state, pathname, search: query } = useLocation();
  const navigate = useNavigate();
  const view = state?.equipmentView;
  const [search, setSearch] = useState<string>(typeof view?.search === 'string' ? view.search : '');
  const [status, setStatus] = useState<string>(
    view?.status === 'active' || view?.status === 'inactive' ? view.status : 'all',
  );
  const restoreId = useRef<string | null>(typeof view?.id === 'string' ? view.id : null);
  const [target, setTarget] = useState<EquipmentTypeTarget | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useHSEEquipmentTypes(status === 'all' ? null : status === 'active');
  const denied =
    list.isError &&
    list.error instanceof HSEError &&
    ['FORBIDDEN', 'UNAUTHORIZED'].includes(list.error.code);
  const canManage = hseRole === 'hse_engineer' && !denied;
  const { update } = useHSEEquipmentTypeActions();
  const changePending = useCallback((value: boolean) => {
    busy.current = value;
    setPending(value);
  }, []);
  const blocker = useBlocker(() => busy.current);
  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (denied) setTarget(null);
    else if (!canManage) setTarget((current) => (current?.mode === 'view' ? current : null));
  }, [canManage, denied]);
  const ready = !list.isError && list.data !== undefined;
  const rows = ready ? filterEquipmentTypes(list.data, search) : [];
  // Validate the history entry once. Later list changes must leave an open
  // dialog mounted so its own query can explain stale or missing records.
  useEffect(() => {
    if (!restoreId.current || !ready) return;
    const record = list.data.find((row) => row.type_id === restoreId.current);
    restoreId.current = null;
    if (record) setTarget({ mode: 'view', id: record.type_id });
  }, [list.data, ready]);

  function showDetails(id?: string) {
    setTarget(id ? { mode: 'view', id } : null);
    void navigate(
      { pathname, search: query },
      { replace: true, state: id ? { equipmentView: { id, search, status } } : null },
    );
  }

  function clearFilters() {
    setSearch('');
    setStatus('all');
  }

  async function activate(id: string) {
    if (!canManage || busy.current) return;
    changePending(true);
    setError(null);
    try {
      const record = await update.mutateAsync({ id, input: { is_active: true } });
      if (record.id.toLowerCase() !== id.toLowerCase() || record.is_active !== true)
        throw new HSEError('INVALID_STATE');
      if (mounted.current) toast.show(t('equipmentTypes.activated'));
    } catch (cause) {
      if (mounted.current) setError(cause);
      if (
        cause instanceof HSEError &&
        ['NOT_FOUND', 'FORBIDDEN', 'UNAUTHORIZED'].includes(cause.code)
      )
        await list.refetch();
    } finally {
      if (mounted.current) {
        changePending(false);
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) heading.current?.focus();
        });
      }
    }
  }

  return (
    <section
      className="hse-page checklist-page checklist-library equipment-types-page"
      aria-labelledby="equipment-types-title"
    >
      <div className="checklist-library-heading">
        <div className="hse-page-heading">
          <span className="hse-page-kicker">{t('hse.title')}</span>
          <h1 id="equipment-types-title" ref={heading} tabIndex={-1}>
            {t('equipmentTypes.title')}
          </h1>
          <p>{t('equipmentTypes.intro')}</p>
        </div>
        {canManage && (
          <button
            type="button"
            className="checklist-primary"
            disabled={pending}
            onClick={() => setTarget({ mode: 'create' })}
          >
            {t('equipmentTypes.add')}
          </button>
        )}
      </div>
      <div className="checklist-library-filters">
        <label>
          {t('equipmentTypes.search')}
          <input
            type="search"
            dir="auto"
            value={search}
            disabled={pending}
            placeholder={t('equipmentTypes.searchHint')}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label>
          {t('equipmentTypes.status')}
          <select
            value={status}
            disabled={pending}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">{t('equipmentTypes.all')}</option>
            <option value="active">{t('checklistLibrary.active')}</option>
            <option value="inactive">{t('checklistLibrary.inactive')}</option>
          </select>
        </label>
        {!(ready && rows.length === 0 && (search || status !== 'all')) && (
          <button
            type="button"
            disabled={pending || (!search && status === 'all')}
            onClick={clearFilters}
          >
            {t('checklistLibrary.clearFilters')}
          </button>
        )}
      </div>
      {error !== null && (
        <ErrorMessage
          error={equipmentTypeError(error, t)}
          retry={() => {
            setError(null);
            void list.refetch();
          }}
        />
      )}
      {list.isError ? (
        <ErrorMessage error={equipmentTypeError(list.error, t)} retry={() => void list.refetch()} />
      ) : list.isPending ? (
        <p className="checklist-state" role="status">
          {t('equipmentTypes.loading')}
        </p>
      ) : (
        <>
          {list.isFetching && (
            <p className="checklist-refresh" role="status">
              {t('equipmentTypes.refreshing')}
            </p>
          )}
          {rows.length === 0 ? (
            <div className="checklist-empty" role="status">
              <p>
                {t(
                  search.trim() || status !== 'all'
                    ? 'equipmentTypes.noResults'
                    : 'equipmentTypes.empty',
                )}
              </p>
              {(search.trim() || status !== 'all') && (
                <p className="checklist-library-hint">{t('checklistLibrary.searchHelp')}</p>
              )}
              {(search || status !== 'all') && (
                <button type="button" onClick={clearFilters}>
                  {t('checklistLibrary.clearFilters')}
                </button>
              )}
            </div>
          ) : (
            <div className="checklist-library-grid">
              {rows.map((row) => {
                const name = checklistText(row.name_en, row.name_ar, i18n.language) || row.code;
                const otherName = i18n.language === 'ar' ? row.name_en : row.name_ar;
                return (
                  <article
                    key={row.type_id}
                    className="checklist-card"
                    aria-labelledby={`equipment-type-${row.type_id}`}
                  >
                    <div className="checklist-card-heading">
                      <h2 id={`equipment-type-${row.type_id}`} dir="auto">
                        {name}
                      </h2>
                      <span
                        className={`checklist-badge checklist-badge-${row.is_active ? 'published' : 'archived'}`}
                      >
                        {t(row.is_active ? 'checklistLibrary.active' : 'checklistLibrary.inactive')}
                      </span>
                    </div>
                    {name !== row.code && (
                      <span className="checklist-card-code" dir="ltr">
                        {row.code}
                      </span>
                    )}
                    {otherName && otherName !== name && (
                      <p className="equipment-type-secondary-name" dir="auto">
                        {otherName}
                      </p>
                    )}
                    <div className="equipment-type-actions">
                      <button
                        type="button"
                        disabled={pending}
                        className="equipment-view"
                        onClick={() => showDetails(row.type_id)}
                      >
                        {t('equipmentTypes.view')}
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            disabled={pending || list.isFetching}
                            onClick={() => setTarget({ mode: 'edit', id: row.type_id })}
                          >
                            {t('equipmentTypes.edit')}
                          </button>
                          <button
                            type="button"
                            className={row.is_active ? 'equipment-type-deactivate' : ''}
                            disabled={pending || list.isFetching}
                            onClick={() =>
                              row.is_active
                                ? setTarget({ mode: 'deactivate', id: row.type_id })
                                : void activate(row.type_id)
                            }
                          >
                            {t(
                              row.is_active
                                ? 'equipmentTypes.deactivate'
                                : 'equipmentTypes.activate',
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
      {!denied && target && (target.mode === 'view' || canManage) && (
        <EquipmentTypeDialog
          key={target.mode === 'create' ? 'create' : `${target.mode}-${target.id}`}
          target={target}
          onClose={() => {
            if (busy.current) return;
            if (target.mode === 'view') showDetails();
            else setTarget(null);
          }}
          onPendingChange={changePending}
          fallbackFocusRef={heading}
          onSaved={(_record, created) => {
            setTarget(null);
            if (created) clearFilters();
          }}
        />
      )}
    </section>
  );
}
