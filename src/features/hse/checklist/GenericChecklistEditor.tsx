import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type {
  HSEChecklistSectionDetails,
  HSEChecklistItemDetails,
  HSEChecklistVersionDetails,
} from '../../../domain/hseChecklist';
import { HSEError } from '../../../services/hse/errors';
import {
  validateGenericSectionCreate,
  validateGenericSectionUpdate,
  validateGenericItemCreate,
  validateGenericItemUpdate,
  assertChecklistReorderIds,
  assertUUID,
} from '../../../services/hse/validation';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useToast } from '../../../shared/ui/ToastProvider';
import { hseKeys } from '../queryKeys';
import { useHSEChecklistSectionActions, useHSEChecklistItemActions } from './checklistQueries';
import {
  assertUniqueSectionKey,
  checklistText,
  nextSortOrder,
  moveChecklistId,
  sameChecklistOrder,
  hasChecklistOrderGaps,
  checklistOrderError,
  type ChecklistMoveDirection,
} from './checklistModel';
import { ChecklistContent } from './ChecklistContent';
import { SectionForm } from './SectionDialog';
import { CheckpointForm } from './CheckpointDialog';
import { DeleteChecklistConfirmation } from './DeleteChecklistDialog';

type EditorTarget =
  | { kind: 'section'; section?: HSEChecklistSectionDetails }
  | { kind: 'item'; section: HSEChecklistSectionDetails; item?: HSEChecklistItemDetails }
  | { kind: 'deleteSection'; section: HSEChecklistSectionDetails }
  | { kind: 'deleteItem'; section: HSEChecklistSectionDetails; item: HSEChecklistItemDetails };

/** Orchestrates generic persistence around the existing renderer and dialog forms. */
export function GenericChecklistEditor({
  details,
  editable,
  reorderReady,
  onReorderPendingChange,
}: {
  details: HSEChecklistVersionDetails;
  editable: boolean;
  reorderReady: boolean;
  onReorderPendingChange(pending: boolean): void;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const toast = useToast();
  const sections = useHSEChecklistSectionActions();
  const items = useHSEChecklistItemActions();
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [orderWorking, setOrderWorking] = useState(false);
  const [orderError, setOrderError] = useState<unknown>(null);
  const reordering = useRef(false);
  const mounted = useRef(true);
  const pending =
    sections.create.isPending ||
    sections.update.isPending ||
    sections.delete.isPending ||
    items.create.isPending ||
    items.update.isPending ||
    items.delete.isPending ||
    sections.reorder.isPending ||
    items.reorder.isPending ||
    orderWorking;
  const allowed = editable && !blocked;
  const latestAllowed = useRef(allowed);
  latestAllowed.current = allowed;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reordering.current = false;
      onReorderPendingChange(false);
    };
  }, [onReorderPendingChange]);
  const currentSection =
    target?.section && details.sections.find((entry) => entry.id === target.section?.id);
  const currentItem =
    target &&
    'item' in target &&
    target.item &&
    currentSection?.items.find((entry) => entry.id === target.item?.id);
  const missing =
    Boolean(target?.section && !currentSection) ||
    Boolean(target && 'item' in target && target.item && !currentItem);
  const readOnly = !allowed || missing;
  const close = () => setTarget(null);

  async function refreshOrder() {
    if (reordering.current || pending) return;
    reordering.current = true;
    setOrderWorking(true);
    onReorderPendingChange(true);
    try {
      await client.refetchQueries(
        { queryKey: hseKeys.genericChecklistVersion(details.version_id), exact: true },
        { throwOnError: true },
      );
      if (mounted.current) setOrderError(null);
    } catch (cause) {
      if (mounted.current) setOrderError(cause);
    } finally {
      reordering.current = false;
      if (mounted.current) {
        setOrderWorking(false);
        onReorderPendingChange(false);
      }
    }
  }

  async function reorder(
    sectionId?: string,
    movingId?: string,
    direction?: ChecklistMoveDirection,
  ) {
    if (!allowed || !reorderReady || pending || target || reordering.current) return;
    const versionId = details.version_id;
    const key = hseKeys.genericChecklistVersion(versionId);
    const before = sectionId
      ? details.sections.find((entry) => entry.id === sectionId)?.items
      : details.sections;
    let orderedIds: string[] | null;
    try {
      if (!before) throw new HSEError('NOT_FOUND');
      if (direction !== undefined && !movingId) throw new HSEError('INVALID_INPUT');
      orderedIds =
        direction !== undefined && movingId
          ? moveChecklistId(before, movingId, direction)
          : before.map((entry) => entry.id);
    } catch (cause) {
      setOrderError(cause);
      return;
    }
    if (!before) return;
    if (!orderedIds || (direction === undefined && !hasChecklistOrderGaps(before))) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    reordering.current = true;
    setOrderWorking(true);
    setOrderError(null);
    onReorderPendingChange(true);
    let mutationStarted = false;
    try {
      assertUUID(versionId);
      if (sectionId) assertUUID(sectionId);
      assertChecklistReorderIds(orderedIds);
      // Compare the visible collection with a fresh read before submitting a complete UUID set.
      await client.refetchQueries({ queryKey: key, exact: true }, { throwOnError: true });
      if (!mounted.current) return;
      const fresh = client.getQueryData<HSEChecklistVersionDetails | null>(key);
      if (
        !latestAllowed.current ||
        !fresh ||
        fresh.version_id !== versionId ||
        fresh.template_id !== details.template_id ||
        fresh.state !== 'draft' ||
        fresh.legacy_chain_version !== null ||
        fresh.is_active !== true
      )
        throw new HSEError('IMMUTABLE_RECORD');
      const collection = sectionId
        ? fresh.sections.find((entry) => entry.id === sectionId)?.items
        : fresh.sections;
      if (!collection || !sameChecklistOrder(before, collection))
        throw new HSEError('INVALID_INPUT');
      mutationStarted = true;
      await persist(() =>
        sectionId
          ? items.reorder.mutateAsync({ section_id: sectionId, ordered_item_ids: orderedIds })
          : sections.reorder.mutateAsync({
              version_id: versionId,
              ordered_section_ids: orderedIds,
            }),
      );
      if (!mounted.current) return;
      const state = client.getQueryState<HSEChecklistVersionDetails | null>(key);
      const confirmed = state?.data;
      const confirmedCollection = sectionId
        ? confirmed?.sections.find((entry) => entry.id === sectionId)?.items
        : confirmed?.sections;
      if (
        state?.status !== 'success' ||
        state.isInvalidated ||
        !confirmedCollection ||
        hasChecklistOrderGaps(confirmedCollection) ||
        confirmedCollection.length !== orderedIds.length ||
        !confirmedCollection.every(
          (entry, index) => entry.id.toLowerCase() === orderedIds[index].toLowerCase(),
        )
      )
        throw new HSEError('INVALID_INPUT');
      toast.show(t('checklistOrder.updated'));
    } catch (cause) {
      if (!mounted.current) return;
      setOrderError(cause);
      if (
        cause instanceof HSEError &&
        ['IMMUTABLE_RECORD', 'INVALID_STATE', 'FORBIDDEN', 'UNAUTHORIZED'].includes(cause.code)
      ) {
        setBlocked(true);
        if (!mutationStarted)
          await Promise.allSettled([
            client.invalidateQueries({
              queryKey: hseKeys.genericChecklistTemplate(details.template_id),
            }),
            client.invalidateQueries({
              queryKey: hseKeys.genericChecklistVersions(details.template_id),
            }),
          ]);
      } else if (mutationStarted && cause instanceof HSEError && cause.code === 'INVALID_INPUT') {
        await client.invalidateQueries({ queryKey: key, exact: true });
      }
    } finally {
      reordering.current = false;
      if (mounted.current) {
        setOrderWorking(false);
        onReorderPendingChange(false);
        requestAnimationFrame(() => {
          if (
            !previousFocus?.isConnected ||
            (document.activeElement !== document.body && document.activeElement !== previousFocus)
          )
            return;
          const nextFocus = previousFocus.matches(':disabled')
            ? previousFocus
                .closest('.checklist-order-controls')
                ?.querySelector<HTMLElement>('button:not(:disabled)')
            : previousFocus;
          nextFocus?.focus();
        });
      }
    }
  }

  async function persist(action: () => Promise<unknown>) {
    if (readOnly) throw new HSEError('IMMUTABLE_RECORD');
    try {
      await action();
    } catch (cause) {
      if (cause instanceof HSEError) {
        const lifecycle = [
          'IMMUTABLE_RECORD',
          'INVALID_STATE',
          'FORBIDDEN',
          'UNAUTHORIZED',
        ].includes(cause.code);
        if (lifecycle) setBlocked(true);
        if (lifecycle || cause.code === 'NOT_FOUND' || cause.code === 'DUPLICATE_RECORD') {
          await Promise.allSettled([
            client.invalidateQueries({
              queryKey: hseKeys.genericChecklistVersion(details.version_id),
            }),
            ...(lifecycle
              ? [
                  client.invalidateQueries({
                    queryKey: hseKeys.genericChecklistTemplate(details.template_id),
                  }),
                  client.invalidateQueries({
                    queryKey: hseKeys.genericChecklistVersions(details.template_id),
                  }),
                ]
              : []),
          ]);
        }
      }
      throw cause;
    }
  }

  function itemTarget(item: HSEChecklistItemDetails, kind: 'item' | 'deleteItem') {
    const section = details.sections.find((entry) =>
      entry.items.some((point) => point.id === item.id),
    );
    if (section) setTarget({ kind, section, item });
  }

  return (
    <>
      {allowed && (
        <div className="checklist-toolbar">
          <p>{t('checklistEditor.intro')}</p>
          <button
            type="button"
            className="checklist-primary"
            disabled={pending}
            onClick={() => setTarget({ kind: 'section' })}
          >
            {t('checklistUI.addSection')}
          </button>
          {hasChecklistOrderGaps(details.sections) && (
            <button
              type="button"
              disabled={pending || !reorderReady}
              onClick={() => void reorder()}
            >
              {t('checklistOrder.normalizeSections')}
            </button>
          )}
        </div>
      )}
      {blocked && (
        <p className="checklist-readonly" role="status">
          {t('checklistEditor.noLongerEditable')}
        </p>
      )}
      {orderWorking && (
        <p className="checklist-refresh" role="status">
          {t('checklistOrder.saving')}
        </p>
      )}
      {orderError !== null && (
        <div className="checklist-order-feedback">
          <ErrorMessage error={checklistOrderError(orderError, t)} />
          <button type="button" disabled={pending} onClick={() => void refreshOrder()}>
            {t('checklistOrder.refresh')}
          </button>
        </div>
      )}
      {details.sections.length === 0 ? (
        <p className="checklist-empty">{t('checklistDetails.emptyVersion')}</p>
      ) : (
        <ChecklistContent
          sections={details.sections}
          editable={allowed}
          actionsDisabled={pending}
          ordering={
            allowed
              ? {
                  disabled: pending || !reorderReady || target !== null,
                  itemGapIds: details.sections
                    .filter((entry) => hasChecklistOrderGaps(entry.items))
                    .map((entry) => entry.id),
                  onMoveSection: (section, direction) =>
                    void reorder(undefined, section.id, direction),
                  onMoveItem: (section, item, direction) =>
                    void reorder(section.id, item.id, direction),
                  onNormalizeItems: (section) => void reorder(section.id),
                }
              : undefined
          }
          onAddItem={(section) => setTarget({ kind: 'item', section })}
          onEditSection={(section) => setTarget({ kind: 'section', section })}
          onDeleteSection={(section) => setTarget({ kind: 'deleteSection', section })}
          onEditItem={(item) => itemTarget(item, 'item')}
          onDeleteItem={(item) => itemTarget(item, 'deleteItem')}
        />
      )}
      {target?.kind === 'section' && (
        <SectionForm
          generic
          section={target.section}
          pending={pending}
          readOnly={readOnly}
          onClose={close}
          onSave={async (fields) => {
            assertUniqueSectionKey(details.sections, fields.section_key, target.section?.id);
            if (target.section) {
              const id = target.section.id;
              validateGenericSectionUpdate(fields);
              await persist(() => sections.update.mutateAsync({ id, input: fields }));
            } else {
              const input = {
                ...fields,
                version_id: details.version_id,
                sort_order: nextSortOrder(details.sections.map((entry) => entry.sort_order)),
              };
              validateGenericSectionCreate(input);
              await persist(() => sections.create.mutateAsync(input));
            }
          }}
        />
      )}
      {target?.kind === 'item' && (
        <CheckpointForm
          generic
          item={target.item}
          sectionName={checklistText(target.section.name_en, target.section.name_ar, i18n.language)}
          pending={pending}
          readOnly={readOnly}
          onClose={close}
          onSave={async (fields) => {
            if (target.item) {
              const id = target.item.id;
              validateGenericItemUpdate(fields);
              await persist(() => items.update.mutateAsync({ id, input: fields }));
            } else {
              const input = {
                ...fields,
                section_id: target.section.id,
                version_id: details.version_id,
                sort_order: nextSortOrder(
                  (currentSection?.items ?? []).map((entry) => entry.sort_order),
                ),
              };
              validateGenericItemCreate(input);
              await persist(() => items.create.mutateAsync(input));
            }
          }}
        />
      )}
      {(target?.kind === 'deleteSection' || target?.kind === 'deleteItem') && (
        <DeleteChecklistConfirmation
          name={
            target.kind === 'deleteSection'
              ? checklistText(target.section.name_en, target.section.name_ar, i18n.language)
              : checklistText(target.item.check_text_en, target.item.check_text_ar, i18n.language)
          }
          checkpointCount={
            target.kind === 'deleteSection'
              ? (currentSection?.items.length ?? target.section.items.length)
              : undefined
          }
          pending={pending}
          readOnly={readOnly}
          onClose={close}
          onDelete={() =>
            persist(() =>
              target.kind === 'deleteSection'
                ? sections.delete.mutateAsync(target.section.id)
                : items.delete.mutateAsync(target.item.id),
            )
          }
        />
      )}
    </>
  );
}
