import type {
  Chain,
  ChainListFilter,
  HSEPeriod,
  InspectionListFilter,
  InspectionListItem,
} from '../../../src/domain/hse';
import { cairoToday } from '../../../src/features/hse/analytics/dateRanges';

const inspector = '11111111-1111-4111-8111-111111111111';
const uuid = (index: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, '0')}`;
const today = cairoToday();
const mode = new URLSearchParams(location.search).get('mode');
const inspections: InspectionListItem[] = Array.from({ length: 23 }, (_, index) => ({
  id: uuid(index + 100),
  chain_id: uuid(index + 1),
  chain_tag_snapshot: `CHAIN-${String(index + 1).padStart(3, '0')}`,
  inspection_date: today,
  inspector_id: inspector,
  template_version: 1,
  status: (['draft', 'pending_approval', 'approved'] as const)[index % 3],
  submitted_at: null,
  approved_by: null,
  approved_at: null,
}));
const chains: Chain[] = inspections.map((row, index) => ({
  id: row.chain_id,
  tag_no: row.chain_tag_snapshot,
  number_of_legs: 4,
  working_load_limit_tons: 5,
  length_m: 3,
  start_working_date: today,
  status: index % 2 ? 'scrapped' : 'active',
  scrapping_date: index % 2 ? today : null,
  scrapping_reason:
    index % 2 ? 'Wear on load-bearing links; removed from service for replacement.' : null,
  replaces_chain_id: index > 1 ? uuid(index - 1) : null,
  created_at: today,
  updated_at: today,
}));

export function useAuth() {
  return {
    user: { id: inspector, email: 'reports@example.test' },
    hseRole: 'hse_engineer',
    isAdmin: false,
    loading: false,
    error: null,
    signOut: async () => {},
  };
}

function filteredInspections(filter: InspectionListFilter) {
  return inspections.filter(
    (row) =>
      (!filter.status || row.status === filter.status) &&
      (!filter.inspectorId || row.inspector_id === filter.inspectorId) &&
      (!filter.search ||
        row.chain_tag_snapshot.toLowerCase().includes(filter.search.toLowerCase()) ||
        row.id === filter.search ||
        row.chain_id === filter.search) &&
      (!filter.dateFrom || row.inspection_date >= filter.dateFrom) &&
      (!filter.dateTo || row.inspection_date <= filter.dateTo),
  );
}
function filteredChains(filter: ChainListFilter) {
  return chains.filter(
    (row) =>
      (!filter.status || row.status === filter.status) &&
      (!filter.replacedOnly || row.replaces_chain_id) &&
      (!filter.chainId || row.id === filter.chainId) &&
      (!filter.tagNo || row.tag_no.toLowerCase().includes(filter.tagNo.toLowerCase())) &&
      (!filter.scrappedFrom || (row.scrapping_date && row.scrapping_date >= filter.scrappedFrom)) &&
      (!filter.scrappedTo || (row.scrapping_date && row.scrapping_date <= filter.scrappedTo)),
  );
}
async function response<T>(data: T): Promise<T> {
  if (mode === 'loading') await new Promise((resolve) => setTimeout(resolve, 800));
  if (mode === 'error') throw new Error('Report fixture network failure');
  return data;
}
export const hseRepository = {
  listInspections: (filter: InspectionListFilter) =>
    response(
      mode === 'empty'
        ? []
        : filteredInspections(filter).slice(
            filter.offset ?? 0,
            (filter.offset ?? 0) + (filter.limit ?? 20),
          ),
    ),
  countInspections: (filter: InspectionListFilter) =>
    response(mode === 'empty' ? 0 : filteredInspections(filter).length),
  listChains: (filter: ChainListFilter) =>
    response(
      filteredChains(filter).slice(filter.offset ?? 0, (filter.offset ?? 0) + (filter.limit ?? 20)),
    ),
  countChains: (filter: ChainListFilter) => response(filteredChains(filter).length),
  countInspectionsByChain: (ids: string[]) =>
    response(Object.fromEntries(ids.map((id) => [id, 3]))),
  getInspectionReportingData: (period: HSEPeriod) => {
    const rows =
      mode === 'empty' ? [] : filteredInspections({ dateFrom: period.from, dateTo: period.to });
    return response({
      total: mode === 'limit' ? 501 : rows.length,
      inspectionLimit: 500,
      inspections: mode === 'limit' ? null : rows,
      results:
        mode === 'limit'
          ? null
          : rows.flatMap((row) =>
              ['OK', 'Faulty', 'N/A'].map((result, index) => ({
                inspection_id: row.id,
                item_id: uuid(index + 200),
                result,
              })),
            ),
      checklistItemCounts: { 1: 4 },
    });
  },
};
