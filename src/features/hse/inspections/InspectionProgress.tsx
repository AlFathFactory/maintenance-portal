import { useTranslation } from 'react-i18next';
import type { inspectionProgress } from './inspectionModel';

type Progress = ReturnType<typeof inspectionProgress>;

export function InspectionProgress({
  progress,
  unsaved,
}: {
  progress: Progress;
  unsaved: boolean;
}) {
  const { t } = useTranslation();
  return (
    <section className="inspection-progress" aria-label={t('inspectionUI.progress')}>
      <div className="inspection-progress-head">
        <strong>{t('inspectionUI.progress')}</strong>
        <span>
          <bdi dir="ltr">
            {progress.completed} / {progress.total}
          </bdi>{' '}
          {t('inspectionUI.completed')}
        </span>
      </div>
      <progress
        aria-label={t('inspectionUI.progress')}
        max={progress.total || 1}
        value={progress.completed}
      >
        {progress.completed} / {progress.total}
      </progress>
      <div className="inspection-progress-grid">
        <span>
          {t('inspectionUI.unanswered')}: <strong>{progress.unanswered}</strong>
        </span>
        <span>
          {t('inspectionUI.ok')}: <strong>{progress.OK}</strong>
        </span>
        <span className={progress.Faulty > 0 ? 'inspection-faulty-count' : ''}>
          {t('inspectionUI.faulty')}: <strong>{progress.Faulty}</strong>
        </span>
        <span>
          {t('inspectionUI.notApplicable')}: <strong>{progress['N/A']}</strong>
        </span>
      </div>
      {unsaved && (
        <p className="inspection-unsaved" role="status">
          {t('inspectionUI.unsaved')}
        </p>
      )}
    </section>
  );
}
