import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import type { HSEChecklistVersion } from '../../../domain/hseChecklist';
import { checklistDate } from './checklistModel';

export function ChecklistVersionPanel({
  versions,
  selectedId,
  onSelect,
  disabled = false,
  selectRef,
}: {
  versions: HSEChecklistVersion[];
  selectedId: string | null;
  onSelect(id: string): void;
  disabled?: boolean;
  selectRef?: Ref<HTMLSelectElement>;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="checklist-version-panel checklist-details-versions">
      <label className="checklist-version-select">
        {t('checklistUI.selectVersion')}
        <select
          ref={selectRef}
          disabled={disabled}
          value={selectedId ?? ''}
          onChange={(event) => onSelect(event.target.value)}
        >
          <option value="" disabled>
            {t('checklistUI.selectVersion')}
          </option>
          {versions.map((version) => (
            <option key={version.id} value={version.id}>
              {t('checklistUI.version')} {version.version_number} —{' '}
              {t(`checklistUI.${version.state}`)}
            </option>
          ))}
        </select>
      </label>
      <div
        className="checklist-version-links"
        role="group"
        aria-label={t('checklistDetails.versions')}
      >
        {versions.map((version) => (
          <button
            key={version.id}
            type="button"
            disabled={disabled}
            className={selectedId === version.id ? 'selected' : ''}
            aria-pressed={selectedId === version.id}
            onClick={() => onSelect(version.id)}
          >
            <strong>
              {t('checklistUI.version')} {version.version_number}
            </strong>
            <span className={`checklist-badge checklist-badge-${version.state}`}>
              {t(`checklistUI.${version.state}`)}
            </span>
            <span>
              {t('checklistUI.created')}: {checklistDate(version.created_at, i18n.language, t)}
            </span>
            {version.published_at && (
              <span>
                {t('checklistUI.publishedOn')}:{' '}
                {checklistDate(version.published_at, i18n.language, t)}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
