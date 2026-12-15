import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { isUUID } from '../../../services/hse/validation';
import { HSEError } from '../../../services/hse/errors';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useAuth } from '../../auth/AuthProvider';
import { useHSERecordLabel } from '../HSEBreadcrumb';
import { GenericChecklistEditor } from './GenericChecklistEditor';
import { ChecklistVersionPanel } from './ChecklistVersionPanel';
import { ChecklistVersionActions } from './ChecklistVersionActions';
import {
  checklistDate,
  checklistError,
  checklistText,
  canEditGenericChecklist,
  resolveChecklistVersion,
} from './checklistModel';
import {
  useHSEChecklistTemplate,
  useHSEGenericChecklistVersion,
  useHSEGenericChecklistVersions,
} from './checklistQueries';
import './checklist.css';

export function ChecklistDetailsPage() {
  const { t } = useTranslation();
  const { state } = useLocation();
  const { templateId = '' } = useParams();
  const { user, hseRole, loading } = useAuth();
  return (
    <section className="hse-page checklist-page checklist-details">
      <Link state={state} className="checklist-back-link" to="/hse/checklist">
        {t('checklistDetails.back')}
      </Link>
      {loading ? (
        <p role="status">{t('access.verifying')}</p>
      ) : !user || !hseRole ? (
        <ErrorMessage error={t('errors.forbidden')} />
      ) : !isUUID(templateId) ? (
        <ErrorMessage error={t('checklistDetails.notFound')} />
      ) : (
        <ChecklistDetailsView
          key={templateId.toLowerCase()}
          templateId={templateId.toLowerCase()}
        />
      )}
    </section>
  );
}

function ChecklistDetailsView({ templateId }: { templateId: string }) {
  const { t, i18n } = useTranslation();
  const { hseRole } = useAuth();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const [lifecyclePending, setLifecyclePending] = useState(false);
  const [reorderPending, setReorderPending] = useState(false);
  const versionSelect = useRef<HTMLSelectElement>(null);
  const templateQuery = useHSEChecklistTemplate(templateId);
  const template = templateQuery.data;
  const versionsQuery = useHSEGenericChecklistVersions(
    templateId,
    template?.id.toLowerCase() === templateId && !templateQuery.isError,
  );
  const versions = (versionsQuery.data ?? []).filter(
    (version) => version.template_id.toLowerCase() === templateId,
  );
  const requested = params.get('versionId');
  const selected = !versionsQuery.isError ? resolveChecklistVersion(versions, requested) : null;
  const detailsQuery = useHSEGenericChecklistVersion(
    selected?.id,
    Boolean(template) && !templateQuery.isError,
  );
  const details = detailsQuery.data;
  const matchingDetails =
    details &&
    selected &&
    details.template_id.toLowerCase() === templateId &&
    details.version_id.toLowerCase() === selected.id.toLowerCase();
  const editable =
    !templateQuery.isError &&
    !versionsQuery.isError &&
    !detailsQuery.isError &&
    canEditGenericChecklist(hseRole, template, selected, details);

  function selectVersion(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('versionId', id);
    else next.delete('versionId');
    if (next.toString() !== params.toString()) setParams(next, { state });
  }

  const denied = [templateQuery, versionsQuery, detailsQuery].find(
    (query) =>
      query.isError &&
      query.error instanceof HSEError &&
      (query.error.code === 'UNAUTHORIZED' || query.error.code === 'FORBIDDEN'),
  );
  const name =
    template && template.id.toLowerCase() === templateId
      ? checklistText(template.name_en, template.name_ar, i18n.language) || template.code
      : null;
  useHSERecordLabel(denied || templateQuery.isError ? null : name);
  if (denied)
    return (
      <ErrorMessage error={checklistError(denied.error, t)} retry={() => void denied.refetch()} />
    );

  if (templateQuery.isError)
    return (
      <ErrorMessage
        error={checklistError(templateQuery.error, t)}
        retry={() => void templateQuery.refetch()}
      />
    );
  if (templateQuery.isPending)
    return (
      <p className="checklist-state" role="status">
        {t('checklistDetails.loadingTemplate')}
      </p>
    );
  if (!template || template.id.toLowerCase() !== templateId)
    return <ErrorMessage error={t('checklistDetails.notFound')} />;

  const description = checklistText(
    template.description_en,
    template.description_ar,
    i18n.language,
  );
  const invalidVersion = (
    <div className="checklist-invalid-version">
      <ErrorMessage error={t('checklistDetails.invalidVersion')} />
      <button type="button" onClick={() => selectVersion()}>
        {t('checklistDetails.defaultVersion')}
      </button>
    </div>
  );

  return (
    <>
      <div className="hse-page-heading">
        <h1 dir="auto">{name}</h1>
        <p className="checklist-details-code" dir="auto">
          {template.code}
        </p>
        {description && <p dir="auto">{description}</p>}
        <span
          className={`checklist-badge checklist-badge-${template.is_active ? 'published' : 'archived'}`}
        >
          {t(template.is_active ? 'checklistLibrary.active' : 'checklistLibrary.inactive')}
        </span>
      </div>
      {matchingDetails && !detailsQuery.isError && !editable && (
        <p className="checklist-readonly">{t('checklistDetails.readOnly')}</p>
      )}
      {(templateQuery.isFetching || versionsQuery.isFetching || detailsQuery.isFetching) &&
        !templateQuery.isPending &&
        !versionsQuery.isPending &&
        !detailsQuery.isPending && (
          <p className="checklist-refresh" role="status">
            {t('checklistUI.refreshing')}
          </p>
        )}
      {versionsQuery.isError ? (
        <ErrorMessage
          error={checklistError(versionsQuery.error, t)}
          retry={() => void versionsQuery.refetch()}
        />
      ) : versionsQuery.isPending ? (
        <p className="checklist-state" role="status">
          {t('checklistDetails.loadingVersions')}
        </p>
      ) : (
        <>
          {versions.length > 0 && (
            <ChecklistVersionPanel
              versions={versions}
              selectedId={selected?.id ?? null}
              onSelect={(id) => {
                if (!lifecyclePending && !reorderPending) selectVersion(id);
              }}
              disabled={lifecyclePending || reorderPending}
              selectRef={versionSelect}
            />
          )}
          {versions.length === 0 && requested === null ? (
            <p className="checklist-empty">{t('checklistDetails.noVersions')}</p>
          ) : !selected ? (
            invalidVersion
          ) : detailsQuery.isError ? (
            <ErrorMessage
              error={checklistError(detailsQuery.error, t)}
              retry={() => void detailsQuery.refetch()}
            />
          ) : detailsQuery.isPending ? (
            <p className="checklist-state" role="status">
              {t('checklistDetails.loadingContent')}
            </p>
          ) : !matchingDetails || !details ? (
            invalidVersion
          ) : (
            <>
              <ChecklistVersionActions
                key={`actions-${details.version_id}`}
                template={template}
                version={selected}
                details={details}
                versions={versions}
                ready={
                  !templateQuery.isFetching && !versionsQuery.isFetching && !detailsQuery.isFetching
                }
                onSelect={selectVersion}
                onPendingChange={setLifecyclePending}
                editorPending={reorderPending}
                fallbackFocusRef={versionSelect}
                onReconcile={async () => {
                  await Promise.allSettled([
                    templateQuery.refetch(),
                    versionsQuery.refetch(),
                    detailsQuery.refetch(),
                  ]);
                }}
              />
              {(details.legacy_chain_version !== null ||
                selected.legacy_chain_version !== null) && (
                <p className="checklist-notice">
                  <strong>{t('checklistDetails.imported')}</strong> ·{' '}
                  {t('checklistDetails.importedNotice')}
                </p>
              )}
              <dl
                className="checklist-overview checklist-details-summary"
                aria-label={t('checklistDetails.summary')}
              >
                <div>
                  <dt>{t('checklistUI.version')}</dt>
                  <dd>{details.version_number}</dd>
                </div>
                <div>
                  <dt>{t('checklistUI.state')}</dt>
                  <dd>
                    <span className={`checklist-badge checklist-badge-${details.state}`}>
                      {t(`checklistUI.${details.state}`)}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{t('checklistLibrary.sections')}</dt>
                  <dd>{details.sections.length}</dd>
                </div>
                <div>
                  <dt>{t('checklistLibrary.points')}</dt>
                  <dd>
                    {details.sections.reduce((total, section) => total + section.items.length, 0)}
                  </dd>
                </div>
                <div>
                  <dt>{t('checklistUI.created')}</dt>
                  <dd>{checklistDate(selected.created_at, i18n.language, t)}</dd>
                </div>
                <div>
                  <dt>{t('checklistUI.publishedOn')}</dt>
                  <dd>{checklistDate(selected.published_at, i18n.language, t)}</dd>
                </div>
              </dl>
              <GenericChecklistEditor
                key={details.version_id}
                details={details}
                editable={editable && !lifecyclePending}
                reorderReady={
                  !templateQuery.isFetching && !versionsQuery.isFetching && !detailsQuery.isFetching
                }
                onReorderPendingChange={setReorderPending}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
