import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChecklistItem, ChecklistSectionWithItems } from '../../../domain/hse';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { ChecklistDialog } from './ChecklistDialog';
import { useToast } from '../../../shared/ui/ToastProvider';
import { useHSEChecklistActions } from '../queries';
import { checklistError } from './checklistModel';

export type DeleteTarget =
  { kind: 'section'; section: ChecklistSectionWithItems } | { kind: 'item'; item: ChecklistItem };

export function DeleteChecklistDialog({
  target,
  onClose,
}: {
  target: DeleteTarget;
  onClose(): void;
}) {
  const { deleteSection, deleteItem } = useHSEChecklistActions();
  return (
    <DeleteChecklistConfirmation
      name={target.kind === 'section' ? target.section.name_en : target.item.check_text_en}
      checkpointCount={target.kind === 'section' ? target.section.items.length : undefined}
      pending={deleteSection.isPending || deleteItem.isPending}
      onClose={onClose}
      onDelete={async () => {
        if (target.kind === 'section') await deleteSection.mutateAsync(target.section.id);
        else await deleteItem.mutateAsync(target.item.id);
      }}
    />
  );
}

export function DeleteChecklistConfirmation({
  name,
  checkpointCount,
  pending,
  readOnly = false,
  onDelete,
  onClose,
}: {
  name: string;
  checkpointCount?: number;
  pending: boolean;
  readOnly?: boolean;
  onDelete(): Promise<void>;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [error, setError] = useState<unknown>(null);
  const submitting = useRef(false);
  async function remove() {
    if (pending || readOnly || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      await onDelete();
      toast.show(t('checklistUI.deleted'));
      onClose();
    } catch (cause) {
      setError(cause);
    } finally {
      submitting.current = false;
    }
  }
  return (
    <ChecklistDialog
      title={t('checklistUI.confirmDelete')}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <div className="checklist-delete" aria-busy={pending}>
        <p dir="auto">
          <strong>{name}</strong>
        </p>
        <p>
          {checkpointCount !== undefined
            ? t('checklistUI.deleteSectionWarning', { count: checkpointCount })
            : t('checklistUI.deleteCheckpointWarning')}
        </p>
        {readOnly && <p role="status">{t('checklistEditor.noLongerEditable')}</p>}
        {error !== null && <ErrorMessage error={checklistError(error, t)} />}
        <div className="checklist-dialog-actions">
          <button type="button" disabled={pending} onClick={onClose}>
            {t('checklistUI.cancel')}
          </button>
          <button
            type="button"
            className="checklist-danger"
            disabled={pending || readOnly}
            onClick={() => void remove()}
          >
            {t('checklistUI.confirmDelete')}
          </button>
        </div>
      </div>
    </ChecklistDialog>
  );
}
