import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type {
  ChainListFilter,
  HSEPeriod,
  InspectionListFilter,
  InspectionStatus,
} from '../../../domain/hse';
import { formatDate } from '../../../shared/date';
import { ErrorMessage } from '../../../shared/ui/ErrorMessage';
import { isUUID } from '../../../services/hse/validation';
import { chainPath } from '../chains/chainPresentation';
import { cairoToday, reportingTimeZone, resolvePeriod } from '../analytics/dateRanges';
import { ReportingPeriodControl } from '../analytics/ReportingPeriodControl';
import { buildReportingView } from '../analytics/reportingModel';
import {
  useHSEChainCount,
  useHSEChainInspectionCounts,
  useHSEChains,
  useHSEInspectionCount,
  useHSEInspectionReportingData,
  useHSEInspections,
} from '../queries';
import {
  inspectionError,
  inspectionPath,
  inspectionStatus,
} from '../inspections/inspectionPresentation';
import { downloadCsv } from './exportCsv';
import { HSEIcon } from '../HSEIcon';
import type { HSEPageId } from '../navigation';
import '../dashboard/dashboard.css';
import './reports.css';

type ReportType = 'inspections' | 'active' | 'scrapped' | 'replacements' | 'findings';
const reportTypes: { value: ReportType; icon: HSEPageId }[] = [
  { value: 'inspections', icon: 'inspections' },
  { value: 'active', icon: 'chains' },
  { value: 'scrapped', icon: 'scrapped' },
  { value: 'replacements', icon: 'chains' },
  { value: 'findings', icon: 'reports' },
];

function ReportState({ message, loading = false }: { message: string; loading?: boolean }) {
  return (
    <div className={`hse-report-state${loading ? ' hse-report-loading' : ''}`} role="status">
      <span className="hse-report-state-icon">
        <HSEIcon name="reports" />
      </span>
      <p>{message}</p>
      {loading && (
        <div className="hse-report-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      )}
    </div>
  );
}

export function HSEReportsPage() {
  const { t } = useTranslation();
  const [report, setReport] = useState<ReportType>('inspections');
  const [period, setPeriod] = useState<HSEPeriod>(() => resolvePeriod('last30', {}, cairoToday())!);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<InspectionStatus | ''>('');
  const [inspectorInput, setInspectorInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [filtersExpanded, setFiltersExpanded] = useState(
    () => !window.matchMedia('(max-width: 700px)').matches,
  );
  const isInspection = report === 'inspections';
  const isFindings = report === 'findings';
  const isChain = !isInspection && !isFindings;
  const isSnapshot = report === 'active' || report === 'replacements';
  const validInspector = !inspectorInput.trim() || isUUID(inspectorInput.trim());
  const chainFilter: ChainListFilter = {
    status: report === 'active' ? 'active' : report === 'scrapped' ? 'scrapped' : undefined,
    replacedOnly: report === 'replacements',
    chainId: isChain && isUUID(search.trim()) ? search.trim() : undefined,
    tagNo: isChain && !isUUID(search.trim()) ? search.trim() || undefined : undefined,
    scrappedFrom: report === 'scrapped' ? period.from : undefined,
    scrappedTo: report === 'scrapped' ? period.to : undefined,
    sortBy: report === 'scrapped' ? 'scrapping_date' : 'tag_no',
    ascending: report !== 'scrapped',
    offset: (page - 1) * pageSize,
    limit: pageSize,
  };
  const inspectionFilter: InspectionListFilter = {
    search: isInspection ? search.trim() || undefined : undefined,
    status: status || undefined,
    dateFrom: period.from,
    dateTo: period.to,
    inspectorId: isUUID(inspectorInput.trim()) ? inspectorInput.trim() : undefined,
    sortBy: 'inspection_date',
    ascending: false,
    offset: (page - 1) * pageSize,
    limit: pageSize,
  };
  const chainList = useHSEChains(chainFilter, isChain);
  const chainCount = useHSEChainCount(chainFilter, isChain);
  const inspectionList = useHSEInspections(inspectionFilter, isInspection && validInspector);
  const inspectionCount = useHSEInspectionCount(inspectionFilter, isInspection && validInspector);
  const findingsData = useHSEInspectionReportingData(period, isFindings);
  const chainIds = isChain ? (chainList.data ?? []).map((row) => row.id) : [];
  const chainInspections = useHSEChainInspectionCounts(chainIds);
  const findings = findingsData.data
    ? buildReportingView(findingsData.data, 'month').findings
    : null;
  const total = isInspection
    ? validInspector
      ? inspectionCount.data
      : undefined
    : isChain
      ? chainCount.data
      : findingsData.data?.total;
  const pages = Math.max(1, Math.ceil((total ?? 0) / pageSize));
  useEffect(() => {
    if (total !== undefined && page > pages) setPage(pages);
  }, [total, page, pages]);
  function changeReport(value: ReportType) {
    if (value === report) return;
    setReport(value);
    setPage(1);
    setSearch('');
    setStatus('');
    setInspectorInput('');
  }
  function clearFilters() {
    setSearch('');
    setStatus('');
    setInspectorInput('');
    setPage(1);
  }
  function exportPage() {
    if (isInspection && validInspector && inspectionList.data) {
      downloadCsv(
        'hse-inspections-visible-page.csv',
        [
          'Inspection UUID',
          'Physical Chain UUID',
          'Chain tag at inspection',
          'Inspection date',
          'Inspector UUID',
          'Checklist version',
          'Status',
          'Submitted at',
          'Approved by UUID',
          'Approved at',
        ],
        inspectionList.data.map((row) => [
          row.id,
          row.chain_id,
          row.chain_tag_snapshot,
          row.inspection_date,
          row.inspector_id,
          row.template_version,
          row.status,
          row.submitted_at,
          row.approved_by,
          row.approved_at,
        ]),
      );
    } else if (isChain && chainList.data) {
      downloadCsv(
        `hse-${report}-chains-visible-page.csv`,
        [
          'Physical Chain UUID',
          'Tag number',
          'Legs',
          'Working load limit (tons)',
          'Length (m)',
          'Start working date',
          'Current status',
          'Scrapping date',
          'Scrapping reason',
          'Replaces physical chain UUID',
          'All-time inspection count',
        ],
        chainList.data.map((row) => [
          row.id,
          row.tag_no,
          row.number_of_legs,
          row.working_load_limit_tons,
          row.length_m,
          row.start_working_date,
          row.status,
          row.scrapping_date,
          row.scrapping_reason,
          row.replaces_chain_id,
          chainInspections.data?.[row.id] ?? 'Unavailable',
        ]),
      );
    } else if (isFindings && findings) {
      downloadCsv(
        'hse-findings-period-summary.csv',
        ['Metric', 'Count', 'Period start', 'Period end', 'Time zone'],
        [
          ['OK checkpoints', findings.OK, period.from ?? '', period.to ?? '', reportingTimeZone],
          [
            'Faulty checkpoints',
            findings.Faulty,
            period.from ?? '',
            period.to ?? '',
            reportingTimeZone,
          ],
          [
            'N/A checkpoints',
            findings['N/A'],
            period.from ?? '',
            period.to ?? '',
            reportingTimeZone,
          ],
          [
            'Unanswered checkpoints',
            findings.unanswered,
            period.from ?? '',
            period.to ?? '',
            reportingTimeZone,
          ],
          [
            'Distinct inspections with Faulty findings',
            findings.faultyInspections,
            period.from ?? '',
            period.to ?? '',
            reportingTimeZone,
          ],
        ],
      );
    }
  }
  const activeQueries = [
    ...(isChain ? [chainList, chainCount, chainInspections] : []),
    ...(isInspection && validInspector ? [inspectionList, inspectionCount] : []),
    ...(isFindings ? [findingsData] : []),
  ];
  const errors = activeQueries.filter((query) => query.isError);
  const refreshing = activeQueries.some((query) => query.isFetching);
  const visibleCount = isInspection
    ? validInspector && !inspectionList.isError
      ? inspectionList.data?.length
      : undefined
    : !chainList.isError
      ? chainList.data?.length
      : undefined;
  const countFailed = isInspection
    ? inspectionCount.isError
    : isChain
      ? chainCount.isError
      : findingsData.isError;
  const displayTotal = countFailed ? undefined : total;
  const filterCount =
    Number(Boolean(search.trim())) +
    Number(Boolean(status)) +
    Number(Boolean(inspectorInput.trim()));
  const canExport = isFindings
    ? Boolean(findings) && !findingsData.isError && !findingsData.isFetching
    : isInspection
      ? validInspector &&
        Boolean(inspectionList.data?.length) &&
        !inspectionList.isError &&
        !inspectionList.isFetching
      : Boolean(chainList.data?.length) &&
        !chainList.isError &&
        !chainList.isFetching &&
        !chainInspections.isFetching;
  const checkpointTotal = findings
    ? findings.OK + findings.Faulty + findings['N/A'] + findings.unanswered
    : 0;
  const findingMetrics = findings
    ? [
        { key: 'ok', label: t('reportUI.resultOK'), count: findings.OK },
        { key: 'faulty', label: t('reportUI.resultFaulty'), count: findings.Faulty },
        { key: 'na', label: t('reportUI.resultNA'), count: findings['N/A'] },
        { key: 'unanswered', label: t('inspectionUI.unanswered'), count: findings.unanswered },
      ]
    : [];
  return (
    <section className="hse-page hse-reports" aria-labelledby="hse-page-title">
      <header className="hse-report-hero">
        <div className="hse-page-heading">
          <span className="hse-page-kicker">{t('hse.title')}</span>
          <h1 id="hse-page-title">{t('reportUI.reports')}</h1>
          <p>{t('reportUI.reportsIntro')}</p>
        </div>
        <button
          className="inspection-button hse-report-refresh"
          type="button"
          disabled={refreshing || (isInspection && !validInspector)}
          onClick={() =>
            activeQueries.forEach((query) => {
              if (query === chainInspections && !chainIds.length) return;
              void query.refetch();
            })
          }
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M20 7v5h-5M4 17v-5h5" />
            <path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1" />
          </svg>
          {refreshing ? t('inspectionUI.refreshing') : t('approvalUI.refresh')}
        </button>
      </header>
      <fieldset className="hse-report-picker">
        <legend>{t('reportUI.reportType')}</legend>
        <div className="hse-report-options">
          {reportTypes.map(({ value, icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={report === value}
              className="hse-report-option"
              onClick={() => changeReport(value)}
            >
              <span className="hse-report-option-icon">
                <HSEIcon name={icon} />
              </span>
              <span>{t(`reportUI.type_${value}`)}</span>
              <span className="hse-report-option-dot" aria-hidden="true" />
            </button>
          ))}
        </div>
      </fieldset>
      <details
        className="inspection-panel hse-report-controls"
        open={filtersExpanded}
        onToggle={(event) => setFiltersExpanded(event.currentTarget.open)}
      >
        <summary className="hse-report-controls-heading">
          <div>
            <h2>{t('reportUI.filters')}</h2>
            <p>{t(`reportUI.description_${report}`)}</p>
          </div>
          <span className="hse-report-filter-toggle">
            {filterCount > 0 && <span className="hse-report-filter-count">{filterCount}</span>}
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </summary>
        <div className="hse-report-controls-body">
          {filterCount > 0 && (
            <button type="button" className="hse-report-reset" onClick={clearFilters}>
              {t('reportUI.clearFilters')} <span>{filterCount}</span>
            </button>
          )}
          <div hidden={isSnapshot}>
            <ReportingPeriodControl
              period={period}
              onChange={(value) => {
                setPeriod(value);
                setPage(1);
              }}
            />
          </div>
          <p className="hse-report-scope-note">
            <span aria-hidden="true">ⓘ</span>
            {isSnapshot ? t('reportUI.snapshotIgnoresPeriod') : t('reportUI.periodMetric')}{' '}
            <span className="hse-report-timezone">
              {t('reportUI.timezone', { zone: reportingTimeZone })}
            </span>
          </p>
          {!isFindings && (
            <div className="hse-report-filters">
              <label>
                {t('inspectionUI.search')}
                <input
                  type="search"
                  placeholder={t(
                    isInspection ? 'reportUI.searchInspections' : 'reportUI.searchChains',
                  )}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </label>
              {isInspection && (
                <>
                  <label>
                    {t('inspectionUI.status')}
                    <select
                      value={status}
                      onChange={(event) => {
                        setStatus(event.target.value as InspectionStatus | '');
                        setPage(1);
                      }}
                    >
                      <option value="">{t('inspectionUI.allStatuses')}</option>
                      {(['draft', 'pending_approval', 'approved'] as const).map((value) => (
                        <option key={value} value={value}>
                          {inspectionStatus(value, t)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('approvalUI.inspectorFilter')}
                    <input
                      type="text"
                      placeholder={t('reportUI.inspectorPlaceholder')}
                      aria-invalid={!validInspector}
                      aria-describedby={!validInspector ? 'report-inspector-error' : undefined}
                      value={inspectorInput}
                      onChange={(event) => {
                        setInspectorInput(event.target.value);
                        setPage(1);
                      }}
                      dir="ltr"
                    />
                  </label>
                  {inspectorInput.trim() && !isUUID(inspectorInput.trim()) && (
                    <p id="report-inspector-error" className="hse-report-validation" role="alert">
                      {t('approvalUI.invalidInspector')}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </details>
      {errors.map((query, index) => (
        <ErrorMessage
          key={index}
          error={inspectionError(query.error, t)}
          retry={() => void query.refetch()}
        />
      ))}
      <div className="hse-report-overview" aria-label={t('reportUI.reportOverview')}>
        <div className="hse-report-stat">
          <span>{t('reportUI.matchingRecords')}</span>
          <strong>{displayTotal ?? '—'}</strong>
          <small>{t(`reportUI.type_${report}`)}</small>
        </div>
        <div className="hse-report-stat">
          <span>{t(isFindings ? 'reportUI.checkpoints' : 'reportUI.visibleRecords')}</span>
          <strong>
            {isFindings
              ? findings && !findingsData.isError
                ? checkpointTotal
                : '—'
              : (visibleCount ?? '—')}
          </strong>
          <small>{t(isFindings ? 'reportUI.inSelectedPeriod' : 'reportUI.visiblePageOnly')}</small>
        </div>
        <div className="hse-report-stat hse-report-stat-scope">
          <span>{t('reportUI.reportScope')}</span>
          <strong>{t(isSnapshot ? 'reportUI.currentSnapshot' : 'reportUI.period')}</strong>
          <small>
            {isSnapshot ? (
              t('reportUI.allLifecycleRecords')
            ) : period.from && period.to ? (
              <bdi>
                {formatDate(period.from)} – {formatDate(period.to)}
              </bdi>
            ) : (
              t('reportUI.all')
            )}
          </small>
        </div>
      </div>
      <section
        className="inspection-panel hse-report-results"
        aria-labelledby="report-results-title"
      >
        <div className="hse-section-head hse-report-results-heading">
          <div>
            <h2 id="report-results-title">{t(`reportUI.type_${report}`)}</h2>
            <p aria-live="polite">
              {displayTotal !== undefined
                ? t('inspectionUI.records', { count: displayTotal })
                : '—'}
              {refreshing && ` · ${t('inspectionUI.refreshing')}`}
            </p>
          </div>
          <button
            className="inspection-button inspection-primary hse-report-export"
            type="button"
            disabled={!canExport}
            onClick={exportPage}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
            </svg>
            {isFindings ? t('reportUI.exportSummary') : t('reportUI.exportPage')}
          </button>
        </div>
        {isInspection &&
          !inspectionList.isError &&
          (validInspector ? (
            inspectionList.isPending ? (
              <ReportState message={t('inspectionUI.loading')} loading />
            ) : inspectionList.data?.length ? (
              <div className="inspection-table-wrap">
                <table className="inspection-table" aria-label={t(`reportUI.type_${report}`)}>
                  <thead>
                    <tr>
                      <th>{t('inspectionUI.chainTag')}</th>
                      <th>{t('inspectionUI.chainId')}</th>
                      <th>{t('inspectionUI.date')}</th>
                      <th>{t('inspectionUI.status')}</th>
                      <th>{t('approvalUI.findings')}</th>
                      <th>{t('chainUI.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspectionList.data.map((row) => (
                      <tr key={row.id}>
                        <td data-label={t('inspectionUI.chainTag')}>
                          <Link className="hse-report-tag" to={inspectionPath(row.id)} dir="auto">
                            {row.chain_tag_snapshot}
                          </Link>
                        </td>
                        <td data-label={t('inspectionUI.chainId')}>
                          <span className="hse-report-id" dir="ltr" title={row.chain_id}>
                            {row.chain_id.slice(0, 8)}
                          </span>
                        </td>
                        <td data-label={t('inspectionUI.date')}>
                          {formatDate(row.inspection_date)}
                        </td>
                        <td data-label={t('inspectionUI.status')}>
                          <span className={`inspection-badge inspection-badge-${row.status}`}>
                            {inspectionStatus(row.status, t)}
                          </span>
                        </td>
                        <td data-label={t('approvalUI.findings')}>
                          <Link className="hse-report-findings-link" to={inspectionPath(row.id)}>
                            {t('reportUI.openForFindings')}
                          </Link>
                        </td>
                        <td data-label={t('chainUI.actions')}>
                          <div className="hse-report-row-actions">
                            <Link to={inspectionPath(row.id)}>{t('chainUI.view')}</Link>
                            <Link to={chainPath(row.chain_id)}>{t('inspectionUI.chain')}</Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <ReportState message={t('reportUI.emptyHint')} />
            )
          ) : (
            <ReportState message={t('reportUI.fixFilters')} />
          ))}
        {isChain &&
          !chainList.isError &&
          (chainList.isPending ? (
            <ReportState message={t('inspectionUI.loading')} loading />
          ) : chainList.data?.length ? (
            <div className="inspection-table-wrap">
              <table className="inspection-table" aria-label={t(`reportUI.type_${report}`)}>
                <thead>
                  <tr>
                    <th>{t('inspectionUI.chainTag')}</th>
                    <th>{t('inspectionUI.chainId')}</th>
                    <th>{t('chainUI.legs')}</th>
                    <th>{t('chainUI.wll')}</th>
                    <th>{t('chainUI.length')}</th>
                    <th>{t('chainUI.startDate')}</th>
                    <th>{t('chainUI.status')}</th>
                    {report !== 'active' && <th>{t('chainUI.scrapDate')}</th>}
                    {report !== 'active' && <th>{t('chainUI.scrapReason')}</th>}
                    {report === 'replacements' && <th>{t('reportUI.predecessor')}</th>}
                    <th>{t('reportUI.inspectionCount')}</th>
                    <th>{t('chainUI.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {chainList.data.map((row) => (
                    <tr key={row.id}>
                      <td data-label={t('inspectionUI.chainTag')}>
                        <Link className="hse-report-tag" to={chainPath(row.id)} dir="auto">
                          {row.tag_no}
                        </Link>
                      </td>
                      <td data-label={t('inspectionUI.chainId')}>
                        <span className="hse-report-id" dir="ltr" title={row.id}>
                          {row.id.slice(0, 8)}
                        </span>
                      </td>
                      <td data-label={t('chainUI.legs')}>{row.number_of_legs}</td>
                      <td data-label={t('chainUI.wll')}>{row.working_load_limit_tons}</td>
                      <td data-label={t('chainUI.length')}>{row.length_m}</td>
                      <td data-label={t('chainUI.startDate')}>
                        {formatDate(row.start_working_date)}
                      </td>
                      <td data-label={t('chainUI.status')}>
                        <span className={`hse-report-chain-status hse-report-chain-${row.status}`}>
                          {t(row.status === 'active' ? 'chainUI.active' : 'chainUI.scrapped')}
                        </span>
                      </td>
                      {report !== 'active' && (
                        <td data-label={t('chainUI.scrapDate')}>
                          {row.scrapping_date ? formatDate(row.scrapping_date) : '—'}
                        </td>
                      )}
                      {report !== 'active' && (
                        <td data-label={t('chainUI.scrapReason')}>{row.scrapping_reason || '—'}</td>
                      )}
                      {report === 'replacements' && (
                        <td data-label={t('reportUI.predecessor')}>
                          {row.replaces_chain_id ? (
                            <Link to={chainPath(row.replaces_chain_id)} dir="ltr">
                              {row.replaces_chain_id.slice(0, 8)}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      <td data-label={t('reportUI.inspectionCount')}>
                        {chainInspections.data?.[row.id] ?? '—'}
                      </td>
                      <td data-label={t('chainUI.actions')}>
                        <div className="hse-report-row-actions">
                          <Link to={chainPath(row.id)}>{t('chainUI.view')}</Link>
                          {row.replaces_chain_id && (
                            <Link to={chainPath(row.replaces_chain_id)}>
                              {t('reportUI.predecessor')}
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ReportState message={t('reportUI.emptyHint')} />
          ))}
        {isFindings &&
          !findingsData.isError &&
          (findingsData.isPending ? (
            <ReportState message={t('inspectionUI.loading')} loading />
          ) : findingsData.data?.total === 0 ? (
            <ReportState message={t('reportUI.noActivity')} />
          ) : findings ? (
            <div className="hse-report-findings">
              <p>{t('reportUI.findingsPopulation', { count: findingsData.data?.total ?? 0 })}</p>
              <h3>{t('reportUI.findingsDistribution')}</h3>
              <div className="hse-report-distribution" aria-hidden="true">
                {findingMetrics.map((metric) => (
                  <span
                    key={metric.key}
                    className={`hse-finding-${metric.key}`}
                    style={{
                      width: `${checkpointTotal ? (metric.count / checkpointTotal) * 100 : 0}%`,
                    }}
                  />
                ))}
              </div>
              <div className="hse-findings-grid">
                {findingMetrics.map((metric) => (
                  <div key={metric.key} className={`hse-finding-card hse-finding-${metric.key}`}>
                    <span>{metric.label}</span>
                    <strong>{metric.count}</strong>
                    <small>
                      {t('reportUI.shareOfCheckpoints', {
                        percent: checkpointTotal
                          ? Math.round((metric.count / checkpointTotal) * 100)
                          : 0,
                      })}
                    </small>
                  </div>
                ))}
              </div>
              <div className="hse-report-findings-footer">
                <p>{t('reportUI.faultyDistinct', { count: findings.faultyInspections })}</p>
                <Link className="inspection-button" to="/hse/inspections">
                  {t('reportUI.openHistory')}
                </Link>
              </div>
            </div>
          ) : (
            <ReportState
              message={t('reportUI.findingsUnavailable', {
                limit: findingsData.data?.inspectionLimit ?? 500,
              })}
            />
          ))}
        {!isFindings && displayTotal !== undefined && visibleCount !== undefined && (
          <div className="hse-report-pagination">
            <p>
              {t('reportUI.showingRecords', {
                from: displayTotal && visibleCount ? (page - 1) * pageSize + 1 : 0,
                to: Math.min((page - 1) * pageSize + (visibleCount ?? 0), displayTotal),
                total: displayTotal,
              })}
            </p>
            <label>
              {t('reportUI.rowsPerPage')}
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                {[10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <nav className="inspection-pagination" aria-label={t('reportUI.pagination')}>
              <button
                type="button"
                disabled={page <= 1 || refreshing}
                onClick={() => setPage(page - 1)}
              >
                {t('inspectionUI.previous')}
              </button>
              <span>{t('inspectionUI.page', { page, pages })}</span>
              <button
                type="button"
                disabled={page >= pages || refreshing}
                onClick={() => setPage(page + 1)}
              >
                {t('inspectionUI.next')}
              </button>
            </nav>
          </div>
        )}
      </section>
      <p className="hse-report-note hse-report-footnote">
        {t('reportUI.exportScope')} {t('approvalUI.administrativeNote')}
      </p>
    </section>
  );
}
