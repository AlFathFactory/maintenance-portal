import { useEffect, useRef, useState, type RefObject } from 'react';
import { useBlocker } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type {
  HSEChecklistTemplate,
  HSEChecklistVersion,
  HSEChecklistVersionDetails,
} from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import { isUUID } from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useAuth } from '../../auth/AuthProvider';
import { ChecklistDialog } from './ChecklistDialog';
import { useHSEChecklistVersionActions } from './checklistQueries';
import {
  canPublishGenericChecklist,
  canCreateGenericChecklistVersion,
  checklistText,
  checklistVersionError,
} from './checklistModel';

export function ChecklistVersionActions({
  template,
  version,
  details,
  versions,
  ready,
  onSelect,
  onPendingChange,
  onReconcile,
  fallbackFocusRef,
  editorPending = false,
}: {
  template: HSEChecklistTemplate;
  version: HSEChecklistVersion;
  details: HSEChecklistVersionDetails;
  versions: HSEChecklistVersion[];
  ready: boolean;
  onSelect(id: string): void;
  onPendingChange(pending: boolean): void;
  onReconcile(): Promise<void>;
  fallbackFocusRef: RefObject<HTMLElement | null>;
  editorPending?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { user, hseRole, loading } = useAuth();
  const toast = useToast();
  const actions = useHSEChecklistVersionActions();
  const [dialog, setDialog] = useState<'publish' | 'create' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [working, setWorking] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(true);
  // Keep the selected source stable during the request, including browser Back/Forward.
  const blocker = useBlocker(() => submitting.current || editorPending);
  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      submitting.current = false;
      onPendingChange(false);
    };
  }, [onPendingChange]);

  const role = user && !loading && !blocked ? hseRole : null;
  const publishable = canPublishGenericChecklist(role, template, version, details);
  const creatable = canCreateGenericChecklistVersion(role, template, version, details, versions);
  const draft = versions.find(
    (entry) =>
      entry.template_id.toLowerCase() === template.id.toLowerCase() && entry.state === 'draft',
  );
  const showDraft =
    role === 'hse_engineer' &&
    template.is_active &&
    details.is_active &&
    draft &&
    draft.id !== version.id;
  const pending = working || actions.publish.isPending || actions.create.isPending || editorPending;
  const eligible = ready && (dialog === 'publish' ? publishable : creatable);
  const name = checklistText(template.name_en, template.name_ar, i18n.language) || template.code;

  function open(action: 'publish' | 'create') {
    setError(null);
    setDialog(action);
  }
  function close() {
    if (!submitting.current) {
      setDialog(null);
      setError(null);
    }
  }
  async function confirm() {
    if (!dialog || !eligible || submitting.current || pending) return;
    submitting.current = true;
    setWorking(true);
    onPendingChange(true);
    setError(null);
    try {
      let id: string;
      if (dialog === 'publish') {
        const result = await actions.publish.mutateAsync(version.id);
        if (
          result.id.toLowerCase() !== version.id.toLowerCase() ||
          result.template_id.toLowerCase() !== template.id.toLowerCase() ||
          result.state !== 'published' ||
          result.legacy_chain_version !== null
        )
          throw new HSEError('UNKNOWN_ERROR');
        id = result.id;
      } else {
        id = await actions.create.mutateAsync({
          template_id: template.id,
          source_version_id: version.id,
        });
        if (!isUUID(id)) throw new HSEError('UNKNOWN_ERROR');
      }
      if (!mounted.current) return;
      // The hooks await their existing success invalidations; navigation can now use the returned UUID.
      submitting.current = false;
      onPendingChange(false);
      setDialog(null);
      onSelect(id);
      toast.show(
        t(dialog === 'publish' ? 'checklistLifecycle.published' : 'checklistLifecycle.created'),
      );
    } catch (cause) {
      if (!mounted.current) return;
      setError(cause);
      if (
        cause instanceof HSEError &&
        ['FORBIDDEN', 'UNAUTHORIZED', 'NOT_FOUND', 'IMMUTABLE_RECORD'].includes(cause.code)
      )
        setBlocked(true);
      // Failures can reveal concurrent publication, a new Draft, retirement or an uncertain network result.
      await onReconcile();
    } finally {
      submitting.current = false;
      if (mounted.current) {
        setWorking(false);
        onPendingChange(false);
      }
    }
  }

  return (
    <>
      {(publishable || creatable || showDraft) && (
        <div
          className="checklist-toolbar checklist-lifecycle-actions"
          role="group"
          aria-label={t('checklistLifecycle.actions')}
        >
          {publishable && (
            <button
              type="button"
              className="checklist-primary"
              disabled={!ready || pending}
              onClick={() => open('publish')}
            >
              {t('checklistLifecycle.publish')}
            </button>
          )}
          {creatable && (
            <button type="button" disabled={!ready || pending} onClick={() => open('create')}>
              {t('checklistLifecycle.create')}
            </button>
          )}
          {showDraft && (
            <>
              <p>
                {t(
                  draft.legacy_chain_version !== null
                    ? 'checklistLifecycle.importedDraft'
                    : 'checklistLifecycle.existingDraft',
                )}
              </p>
              <button type="button" disabled={!ready || pending} onClick={() => onSelect(draft.id)}>
                {t('checklistLifecycle.openDraft', { version: draft.version_number })}
              </button>
            </>
          )}
        </div>
      )}
      {dialog && (
        <ChecklistDialog
          title={t(
            dialog === 'publish' ? 'checklistLifecycle.publish' : 'checklistLifecycle.create',
          )}
          onClose={close}
          fallbackFocusRef={fallbackFocusRef}
        >
          <div className="checklist-lifecycle-dialog" aria-busy={pending}>
            <p dir="auto">
              <strong>{name}</strong>
            </p>
            <p>
              {t('checklistUI.version')} {version.version_number} ·{' '}
              {t(`checklistUI.${details.state}`)}
            </p>
            <p>
              {t(
                dialog === 'publish'
                  ? 'checklistLifecycle.publishWarning'
                  : 'checklistLifecycle.createWarning',
              )}
            </p>
            {dialog === 'publish' && (
              <p>
                {t('checklistLifecycle.counts', {
                  sections: details.sections.length,
                  points: details.sections.reduce((sum, entry) => sum + entry.items.length, 0),
                })}
              </p>
            )}
            {!pending && !eligible && <p role="status">{t('checklistLifecycle.stateChanged')}</p>}
            {pending && <p role="status">{t('checklistLifecycle.pending')}</p>}
            {error !== null && <ErrorMessage error={checklistVersionError(error, dialog, t)} />}
            <div className="checklist-dialog-actions">
              <button type="button" disabled={pending} onClick={close}>
                {t('checklistUI.cancel')}
              </button>
              <button
                type="button"
                className="checklist-primary"
                disabled={pending || !eligible}
                onClick={() => void confirm()}
              >
                {t(
                  dialog === 'publish'
                    ? 'checklistLifecycle.confirmPublish'
                    : 'checklistLifecycle.confirmCreate',
                )}
              </button>
            </div>
          </div>
        </ChecklistDialog>
      )}
    </>
  );
}
