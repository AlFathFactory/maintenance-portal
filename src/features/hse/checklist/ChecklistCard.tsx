import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { HSEChecklistLibraryItem } from '../../../domain/hseChecklist';

export function ChecklistCard({ checklist }: { checklist: HSEChecklistLibraryItem }) {
  const { t, i18n } = useTranslation();
  const arabic = i18n.resolvedLanguage === 'ar';
  const name =
    (arabic ? checklist.name_ar.trim() : checklist.name_en.trim()) ||
    (arabic ? checklist.name_en.trim() : checklist.name_ar.trim()) ||
    checklist.code;
  const description =
    (arabic ? checklist.description_ar?.trim() : checklist.description_en?.trim()) ||
    (arabic ? checklist.description_en?.trim() : checklist.description_ar?.trim());

  return (
    <article className="checklist-card" aria-labelledby={`checklist-${checklist.template_id}`}>
      <div className="checklist-card-heading">
        <span className="checklist-card-code" dir="auto">
          {checklist.code}
        </span>
        <span
          className={`checklist-badge checklist-badge-${checklist.is_active ? 'published' : 'archived'}`}
        >
          {t(checklist.is_active ? 'checklistLibrary.active' : 'checklistLibrary.inactive')}
        </span>
      </div>
      <h2 id={`checklist-${checklist.template_id}`} dir="auto">
        {name}
      </h2>
      {description && (
        <p className="checklist-card-description" dir="auto">
          {description}
        </p>
      )}
      <div className="checklist-card-versions">
        {checklist.published_version !== null ? (
          <span className="checklist-badge checklist-badge-published">
            {t('checklistLibrary.publishedVersion', { version: checklist.published_version })}
          </span>
        ) : (
          <span className="checklist-library-hint">{t('checklistLibrary.noPublished')}</span>
        )}
        {checklist.draft_version !== null && (
          <span className="checklist-badge checklist-badge-draft">
            {t('checklistLibrary.draftVersion', { version: checklist.draft_version })}
          </span>
        )}
        {checklist.latest_version !== null && (
          <span className="checklist-library-hint">
            {t('checklistLibrary.latestVersion', { version: checklist.latest_version })}
          </span>
        )}
      </div>
      <dl className="checklist-card-counts">
        <div>
          <dt>{t('checklistLibrary.sections')}</dt>
          <dd>{checklist.section_count}</dd>
        </div>
        <div>
          <dt>{t('checklistLibrary.points')}</dt>
          <dd>{checklist.point_count}</dd>
        </div>
      </dl>
      <small className="checklist-library-hint">
        {checklist.published_version !== null
          ? t('checklistLibrary.publishedCounts')
          : checklist.draft_version !== null
            ? t('checklistLibrary.draftCounts')
            : null}
      </small>
      <Link className="checklist-view-link" to={`/hse/checklist/${checklist.template_id}`}>
        {t('checklistDetails.view')}
      </Link>
    </article>
  );
}
