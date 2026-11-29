import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { HSETrendGrouping } from '../../../domain/hse';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { useAuth } from '../../auth/AuthProvider';
import { inspectionError, inspectionStatus } from '../inspections/inspectionPresentation';
import {
  useHSEChainCount,
  useHSEInspectionCount,
  useHSEInspectionReportingData,
  hseKeys,
} from '../queries';
import { cairoToday, resolvePeriod } from '../analytics/dateRanges';
import { buildReportingView } from '../analytics/reportingModel';
import { TrendChart } from '../analytics/TrendChart';
import './dashboard.css';

function Metric({
  label,
  value,
  description,
  to,
  tone = 'default',
}: {
  label: string;
  value: number | undefined;
  description: string;
  to?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}) {
  const content = (
    <>
      <span className="hse-metric-label">{label}</span>
      <strong className="hse-metric-value">{value ?? '—'}</strong>
      <small className="hse-metric-description">{description}</small>
      {to && (
        <span className="hse-metric-arrow" aria-hidden="true">
          ↗
        </span>
      )}
    </>
  );
  return to ? (
    <Link className={`hse-metric hse-metric-${tone}`} to={to}>
      {content}
    </Link>
  ) : (
    <div className={`hse-metric hse-metric-${tone}`}>{content}</div>
  );
}

export function HSEDashboardPage() {
  const { t } = useTranslation();
  const { isHSEEngineer } = useAuth();
  const client = useQueryClient();
  const [period] = useState(() => resolvePeriod('last30', {}, cairoToday())!);
  const [grouping, setGrouping] = useState<HSETrendGrouping>('week');
  const inspectionFilter = { dateFrom: period.from, dateTo: period.to };
  const chains = useHSEChainCount({});
  const active = useHSEChainCount({ status: 'active' });
  const scrapped = useHSEChainCount({ status: 'scrapped' });
  const drafts = useHSEInspectionCount({ ...inspectionFilter, status: 'draft' });
  const pending = useHSEInspectionCount({ ...inspectionFilter, status: 'pending_approval' });
  const approved = useHSEInspectionCount({ ...inspectionFilter, status: 'approved' });
  const analytics = useHSEInspectionReportingData(period);
  const view = analytics.data ? buildReportingView(analytics.data, grouping) : null;
  const statusRows = [
    ['draft', drafts.data],
    ['pending_approval', pending.data],
    ['approved', approved.data],
  ] as const;
  const statusTotal = Math.max(
    1,
    statusRows.reduce((sum, [, value]) => sum + (value ?? 0), 0),
  );
  const errors = [chains, active, scrapped, drafts, pending, approved, analytics].filter(
    (query) => query.isError,
  );
  return (
    <section className="hse-page hse-dashboard" aria-labelledby="hse-page-title">
      <div className="hse-dashboard-heading">
        <div className="hse-page-heading">
          <span className="hse-page-kicker">{t('hse.title')}</span>
          <h1 id="hse-page-title">{t('reportUI.dashboard')}</h1>
          <p>{t('reportUI.dashboardIntro')}</p>
        </div>
        <button
          type="button"
          className="inspection-button hse-dashboard-refresh"
          onClick={() => void client.invalidateQueries({ queryKey: hseKeys.all })}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 7v5h-5M4 17v-5h5" />
            <path d="M5.8 9A7 7 0 0 1 18 6.5L20 12M4 12l2 5.5A7 7 0 0 0 18.2 15" />
          </svg>
          {t('approvalUI.refresh')}
        </button>
      </div>
      {errors.map((query, index) => (
        <ErrorMessage
          key={index}
          error={inspectionError(query.error, t)}
          retry={() => void query.refetch()}
        />
      ))}
      <section className="hse-dashboard-overview" aria-label={t('reportUI.inventorySnapshot')}>
        <div className="hse-dashboard-section-title">
          <div>
            <span className="hse-dashboard-eyebrow">{t('reportUI.snapshot')}</span>
            <h2>{t('reportUI.inventorySnapshot')}</h2>
          </div>
        </div>
        <div className="hse-dashboard-kpis">
          <Metric
            label={t('reportUI.totalChains')}
            value={chains.data}
            description={t('reportUI.snapshot')}
            to="/hse/chains"
          />
          <Metric
            label={t('reportUI.activeChains')}
            value={active.data}
            description={t('reportUI.snapshot')}
            to="/hse/chains"
            tone="success"
          />
          <Metric
            label={t('reportUI.scrappedChains')}
            value={scrapped.data}
            description={t('reportUI.snapshot')}
            to="/hse/scrapped"
            tone="danger"
          />
        </div>
      </section>
      <section className="hse-dashboard-overview" aria-label={t('reportUI.activity')}>
        <div className="hse-dashboard-section-title">
          <h2>{t('reportUI.activity')}</h2>
          <span className="hse-dashboard-period">{t('reportUI.last30')}</span>
        </div>
        <div className="hse-dashboard-kpis">
          <Metric
            label={t('inspectionUI.pendingCount')}
            value={pending.data}
            description={t('reportUI.last30')}
            to={isHSEEngineer ? '/hse/approvals' : undefined}
            tone="warning"
          />
          <Metric
            label={t('inspectionUI.approvedCount')}
            value={approved.data}
            description={t('reportUI.last30')}
            to="/hse/inspections"
            tone="success"
          />
          <Metric
            label={t('reportUI.faultyInspections')}
            value={view?.findings?.faultyInspections}
            description={view?.findings ? t('reportUI.last30') : t('reportUI.unavailable')}
            to={view?.findings ? '/hse/inspections' : undefined}
            tone="danger"
          />
        </div>
      </section>
      <div className="hse-dashboard-grid">
        <section className="inspection-panel hse-dashboard-panel">
          <div className="hse-section-head">
            <div>
              <h2>{t('reportUI.activity')}</h2>
              <small>{t('reportUI.last30')}</small>
            </div>
            <label className="hse-group-control">
              <span>{t('reportUI.groupBy')}</span>
              <span className="hse-group-select">
                <select
                  value={grouping}
                  onChange={(event) => setGrouping(event.target.value as HSETrendGrouping)}
                >
                  <option value="day">{t('reportUI.daily')}</option>
                  <option value="week">{t('reportUI.weekly')}</option>
                  <option value="month">{t('reportUI.monthly')}</option>
                </select>
              </span>
            </label>
          </div>
          {analytics.isError ? (
            <p>{t('reportUI.unavailable')}</p>
          ) : analytics.isPending ? (
            <p role="status">{t('inspectionUI.loading')}</p>
          ) : view?.trend ? (
            <TrendChart
              points={view.trend}
              metric="inspections"
              title={t('reportUI.inspectionsTrend')}
            />
          ) : (
            <p>{t('reportUI.limitNotice', { limit: view?.limit ?? 500 })}</p>
          )}
        </section>
        <section className="inspection-panel hse-dashboard-panel">
          <div className="hse-section-head">
            <div>
              <h2>{t('reportUI.statusDistribution')}</h2>
              <small>{t('reportUI.last30')}</small>
            </div>
          </div>
          <div className="hse-distribution">
            {statusRows.map(([status, value]) => (
              <div className={`hse-distribution-row hse-distribution-${status}`} key={status}>
                <div className="hse-distribution-label">
                  <span>{inspectionStatus(status, t)}</span>
                  <strong>{value ?? '—'}</strong>
                </div>
                <div
                  className="hse-distribution-track"
                  role="progressbar"
                  aria-label={inspectionStatus(status, t)}
                  aria-valuenow={value ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={statusTotal}
                >
                  <div style={{ width: `${((value ?? 0) / statusTotal) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="hse-dashboard-footer">
        <p className="hse-report-note">{t('approvalUI.administrativeNote')}</p>
        <Link to="/hse/reports" className="inspection-button inspection-primary">
          {t('reportUI.openReports')}
          <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </section>
  );
}
