import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { HSEError } from '../../../services/hse/errors';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import type {
  HSEChecklistCreateInput,
  HSEChecklistCreateResult,
} from '../../../domain/hseChecklist';
import { ChecklistCard } from './ChecklistCard';
import { CreateChecklistDialog } from './CreateChecklistDialog';
import { useHSEChecklistTemplates } from './checklistQueries';
import { checklistError } from './checklistModel';
import './checklist.css';

const pageSize = 12;
const maxPage = Math.floor(1_000_000 / pageSize) + 1;

export function ChecklistManagementPage() {
  const { t, i18n } = useTranslation();
  const { hseRole } = useAuth();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{
    result: HSEChecklistCreateResult;
    input: HSEChecklistCreateInput;
  } | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [selection, setSelection] = useState({ search: '', active: '', page: 1 });
  const { search, active, page } = selection;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextSearch = searchInput.trim();
      setSelection((current) =>
        current.search === nextSearch ? current : { ...current, search: nextSearch, page: 1 },
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filter = useMemo(
    () => ({
      search: search || null,
      active: active === '' ? null : active === 'active',
      limit: pageSize,
      offset: (page - 1) * pageSize,
    }),
    [search, active, page],
  );
  const list = useHSEChecklistTemplates(filter);
  const denied =
    list.isError &&
    list.error instanceof HSEError &&
    ['FORBIDDEN', 'UNAUTHORIZED'].includes(list.error.code);
  const canCreate = hseRole === 'hse_engineer' && !denied;
  const searching = searchInput.trim() !== search;
  const recovering = !list.isError && list.data?.length === 0 && page > 1;

  // Empty later pages carry no total_count. Re-query page one before showing totals.
  useEffect(() => {
    if (recovering && !list.isFetching) {
      setSelection((current) => ({ ...current, page: 1 }));
    }
  }, [recovering, list.isFetching]);

  const ready = !searching && !recovering && !list.isError && list.data !== undefined;
  const total = list.data?.[0]?.total_count ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const filtered = Boolean(searchInput.trim() || active);

  function clearFilters() {
    setSearchInput('');
    setSelection({ search: '', active: '', page: 1 });
  }

  return (
    <section className="hse-page checklist-page checklist-library" aria-labelledby="hse-page-title">
      <div className="checklist-library-heading">
        <div className="hse-page-heading">
          <span className="hse-page-kicker">{t('hse.title')}</span>
          <h1 id="hse-page-title">{t('checklistLibrary.title')}</h1>
          <p>{t('checklistLibrary.intro')}</p>
        </div>
        {canCreate && (
          <button type="button" className="checklist-primary" onClick={() => setCreating(true)}>
            {t('checklistCreate.open')}
          </button>
        )}
      </div>
      {created && !denied && (
        <div className="checklist-created-summary" role="status">
          <strong>{t('checklistCreate.createdSummary')}</strong>
          <span dir="auto">
            {i18n.resolvedLanguage === 'ar' ? created.input.name_ar : created.input.name_en}
          </span>
          <span dir="ltr">{created.input.code}</span>
          <small>{t('checklistCreate.createdDraft')}</small>
          <Link
            className="checklist-view-link"
            to={`/hse/checklist/${created.result.template_id}?versionId=${created.result.version_id}`}
          >
            {t('checklistDetails.view')}
          </Link>
        </div>
      )}
      <div className="checklist-library-filters">
        <label>
          {t('checklistLibrary.search')}
          <input
            type="search"
            dir="auto"
            value={searchInput}
            placeholder={t('checklistLibrary.searchHint')}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>
        <label>
          {t('checklistLibrary.status')}
          <select
            value={active}
            onChange={(event) =>
              setSelection({ search: searchInput.trim(), active: event.target.value, page: 1 })
            }
          >
            <option value="">{t('checklistLibrary.all')}</option>
            <option value="active">{t('checklistLibrary.active')}</option>
            <option value="inactive">{t('checklistLibrary.inactive')}</option>
          </select>
        </label>
        <button type="button" disabled={!searchInput && !active} onClick={clearFilters}>
          {t('checklistLibrary.clearFilters')}
        </button>
      </div>
      <div aria-busy={list.isFetching || searching || recovering}>
        {(list.isPending || searching || recovering) && (
          <p className="checklist-state" role="status">
            {t('checklistLibrary.loading')}
          </p>
        )}
        {!searching && list.isError && (
          <ErrorMessage
            error={checklistError(list.error, t)}
            retry={list.isFetching ? undefined : () => void list.refetch()}
          />
        )}
        {ready && (
          <>
            <div className="checklist-library-summary" role="status">
              <span>{t('checklistLibrary.total', { total })}</span>
              {list.isFetching && <span>{t('checklistLibrary.refreshing')}</span>}
            </div>
            {list.data.length === 0 ? (
              <div className="checklist-empty">
                <p>{t(filtered ? 'checklistLibrary.noResults' : 'checklistLibrary.empty')}</p>
                {filtered && (
                  <button type="button" onClick={clearFilters}>
                    {t('checklistLibrary.clearFilters')}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="checklist-library-grid">
                  {list.data.map((checklist) => (
                    <ChecklistCard key={checklist.template_id} checklist={checklist} />
                  ))}
                </div>
              </>
            )}
            <nav
              className="checklist-library-pagination"
              aria-label={t('checklistLibrary.pagination')}
            >
              <span>{t('checklistLibrary.page', { page, pages })}</span>
              <button
                type="button"
                disabled={page <= 1 || list.isFetching}
                onClick={() => setSelection((current) => ({ ...current, page: current.page - 1 }))}
              >
                {t('checklistLibrary.previous')}
              </button>
              <button
                type="button"
                disabled={page >= pages || page >= maxPage || list.isFetching}
                onClick={() => setSelection((current) => ({ ...current, page: current.page + 1 }))}
              >
                {t('checklistLibrary.next')}
              </button>
            </nav>
          </>
        )}
      </div>
      {creating && canCreate && (
        <CreateChecklistDialog
          onClose={() => setCreating(false)}
          onCreated={(result, input) => {
            setCreated({ result, input });
            setCreating(false);
            clearFilters();
          }}
        />
      )}
    </section>
  );
}
