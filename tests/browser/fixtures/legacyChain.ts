import type { Page } from '@playwright/test';
import type { Chain, ChainInspection, InspectionSignature } from '../../../src/domain/hse';

export const api = 'https://fe13.invalid';
export const inspector = '11111111-1111-4111-8111-111111111111';
export const engineer = '22222222-2222-4222-8222-222222222222';
export const inspectionId = '33333333-3333-4333-8333-333333333333';
export const chainId = '44444444-4444-4444-8444-444444444444';
export const sectionId = '55555555-5555-4555-8555-555555555555';
export const itemId = '66666666-6666-4666-8666-666666666666';
export const templateId = '77777777-7777-4777-8777-777777777777';
export const versionId = '88888888-8888-4888-8888-888888888888';

const time = '2026-12-01T12:00:00Z';
const chain: Chain = {
  id: chainId,
  tag_no: 'CHAIN-007',
  status: 'active',
  number_of_legs: 2,
  working_load_limit_tons: 4,
  length_m: 3,
  start_working_date: '2024-01-01',
  created_at: time,
  updated_at: time,
  replaces_chain_id: null,
  scrapping_date: null,
  scrapping_reason: null,
};
const section = {
  id: sectionId,
  template_version: 1,
  section_key: 'links',
  sort_order: 1,
  name_en: 'Links',
  name_ar: 'الحلقات',
};
const item = {
  id: itemId,
  section_id: sectionId,
  template_version: 1,
  check_text_en: 'Legacy link condition',
  sort_order: 1,
};

export function chainFixture() {
  const record: ChainInspection = {
    id: inspectionId,
    chain_id: chainId,
    inspector_id: inspector,
    template_version: 1,
    inspection_date: '2026-12-01',
    status: 'draft',
    created_at: time,
    updated_at: time,
    chain_tag_snapshot: chain.tag_no,
    chain_legs_snapshot: 2,
    chain_wll_tons_snapshot: 4,
    chain_length_m_snapshot: 3,
    chain_start_working_date_snapshot: chain.start_working_date,
    submitted_at: null,
    approved_by: null,
    approved_at: null,
  };
  const signatures: InspectionSignature[] = [];
  const results: unknown[] = [];
  const comments: unknown[] = [];
  const writes: [string, unknown][] = [];
  const reads: string[] = [];
  const unexpected: string[] = [];
  let created = false;
  const legacyVersion = { version: 1, state: 'published' };
  const template = {
    id: templateId,
    code: 'native',
    name_en: 'Independent checklist',
    name_ar: 'فحص',
    is_active: true,
  };
  const version = {
    id: versionId,
    template_id: templateId,
    version_number: 1,
    state: 'draft',
    legacy_chain_version: null,
    created_at: time,
    published_at: null as string | null,
  };

  async function attach(page: Page) {
    await page.route(`${api}/rest/v1/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const name = url.pathname.slice('/rest/v1/'.length);
      const params = url.searchParams;
      const send = (json: unknown) => route.fulfill({ json });
      if (name === 'hse_members' || name === 'maintenance_admins') return route.fallback();
      if (request.method() === 'HEAD' && name === 'hse_chains') {
        const count = params.get('status') === 'eq.scrapped' ? 0 : 1;
        return route.fulfill({
          headers: {
            'content-range': `*/${count}`,
            'access-control-expose-headers': 'content-range',
          },
        });
      }
      if (request.method() === 'GET') {
        reads.push(name);
        switch (name) {
          case 'hse_chains':
            return send(params.has('replaces_chain_id') ? [] : [chain]);
          case 'hse_chain_inspections':
            return send(created ? [record] : []);
          case 'hse_chain_checklist_versions':
            if (params.get('state') === 'eq.published')
              return send(legacyVersion.state === 'published' ? [legacyVersion] : []);
            if (params.get('version') === 'eq.1') return send([legacyVersion]);
            break;
          case 'hse_chain_checklist_sections':
            if (params.get('template_version') === 'eq.1' || params.get('id') === `eq.${sectionId}`)
              return send([section]);
            break;
          case 'hse_chain_checklist_items':
            if (params.get('template_version') === 'eq.1' || params.get('id') === `eq.${itemId}`)
              return send([item]);
            break;
          case 'hse_chain_inspection_results':
            return send(results);
          case 'hse_chain_inspection_comments':
            return send(comments);
          case 'hse_inspection_signatures':
            return send(signatures);
          case 'hse_checklist_templates':
            return send([template]);
          case 'hse_checklist_template_versions':
            return send([version]);
        }
      }
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        if (name === 'rpc/hse_inspection_actor_emails') {
          reads.push(name);
          return send(
            [inspector, engineer].map((user_id) => ({ user_id, email: `${user_id}@example.test` })),
          );
        }
        if (name === 'rpc/hse_get_checklist_version_details' && body.p_version_id === versionId) {
          reads.push(name);
          return send({
            ...version,
            version_id: versionId,
            template_code: template.code,
            is_active: true,
            sections: [
              {
                id: '99999999-9999-4999-8999-999999999999',
                section_key: 'independent',
                name_en: 'Native section',
                name_ar: 'قسم',
                sort_order: 1,
                items: [
                  {
                    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                    sort_order: 1,
                    check_text_en: 'Generic checkpoint',
                  },
                ],
              },
            ],
          });
        }
        writes.push([name, body]);
        switch (name) {
          case 'hse_chain_inspections':
            created = true;
            record.inspection_date = body.inspection_date;
            return send(record);
          case 'hse_chain_inspection_results':
            results.push(body);
            return send(body);
          case 'hse_chain_inspection_comments':
            comments.push(body);
            return send(body);
          case 'hse_inspection_signatures': {
            const signature = {
              ...body,
              signed_at: time,
              signature_method: 'authenticated_account',
              attestation_text: `Stored ${body.signer_role} attestation`,
            };
            signatures.push(signature);
            return send(signature);
          }
          case 'rpc/hse_submit_chain_inspection':
            record.status = 'pending_approval';
            record.submitted_at = time;
            return send(record);
          case 'rpc/hse_approve_chain_inspection':
            record.status = 'approved';
            record.approved_by = engineer;
            record.approved_at = time;
            return send(record);
          case 'rpc/hse_publish_checklist_version':
            version.state = 'published';
            version.published_at = time;
            return send(version);
        }
      }
      unexpected.push(`${request.method()} ${name}${url.search}`);
      return route.abort();
    });
  }
  return { attach, writes, reads, unexpected, legacyVersion };
}
