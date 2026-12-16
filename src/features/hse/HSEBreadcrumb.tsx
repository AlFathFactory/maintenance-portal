import { createContext, useContext, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import type { ChainInspection } from '../../domain/hse';
import { formatDate } from '../../shared/date';
import { isUUID } from '../../services/hse/validation';
import type { HSEPageDefinition } from './navigation';

// Detail pages already own the authorized query. Only share its display label.
export const HSERecordLabel = createContext<(label: string | null) => void>(() => {});

export function useHSERecordLabel(label?: string | null) {
  const setLabel = useContext(HSERecordLabel);
  useLayoutEffect(() => {
    setLabel(label && !isUUID(label.trim()) ? label : null);
    return () => setLabel(null);
  }, [label, setLabel]);
}

export function useInspectionLabel(record?: ChainInspection, action?: string) {
  const tag = record?.chain_tag_snapshot;
  useHSERecordLabel(
    record
      ? [action, tag && !isUUID(tag) ? tag : null, formatDate(record.inspection_date)]
          .filter(Boolean)
          .join(' · ')
      : null,
  );
}

export function HSEBreadcrumb({
  page,
  current,
  onBack,
  disabled = false,
  home = false,
}: {
  page?: HSEPageDefinition;
  current: string;
  onBack?(): void;
  disabled?: boolean;
  home?: boolean;
}) {
  const { t } = useTranslation();
  const { state } = useLocation();
  return (
    <nav className="hse-breadcrumb" aria-label={t('hse.breadcrumb')}>
      {!home && !disabled ? (
        <Link to="/hse">{t('hse.shortName')}</Link>
      ) : (
        <span>{t('hse.shortName')}</span>
      )}
      <span aria-hidden="true">/</span>
      {page && (
        <>
          {onBack ? (
            <button type="button" disabled={disabled} onClick={onBack}>
              {t(page.labelKey)}
            </button>
          ) : (
            <Link to={page.to} state={page.id === 'checklist' ? state : null}>
              {t(page.labelKey)}
            </Link>
          )}
          <span aria-hidden="true">/</span>
        </>
      )}
      <bdi aria-current="page" title={current}>
        {current}
      </bdi>
    </nav>
  );
}
