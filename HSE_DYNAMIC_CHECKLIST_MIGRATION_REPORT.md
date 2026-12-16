# HSE Dynamic Checklist — Migration, QA & Release Readiness Report

**Project:** factory-maintenance (`dkdzhndvnzgrsvwgdihp`)  
**Assessment date:** 2026-12-02  
**Scope:** BE-18 through BE-20; also verifies BE-14–17 compatibility.

## BE-18 delivered

Applied Supabase migration:

- `20261202103840_hse_be18_checklist_library_read_apis_and_indexes`

Added read RPCs:

- `hse_list_checklist_templates(text,boolean,integer,integer)`
- `hse_get_checklist_version_details(uuid)`
- `hse_list_equipment_types(boolean)`

Added indexes:

- `hse_checklist_templates_name_search_idx`
- `hse_checklist_templates_name_ar_idx`
- `hse_generic_checklist_item_order_read_idx`
- `hse_generic_checklist_section_order_read_idx`
- `hse_generic_assignment_type_active_idx`

Authorization: RLS + active HSE membership, `SECURITY INVOKER`, authenticated-only EXECUTE. No new cross-module grants.

## BE-19 verification evidence

All test writes occurred inside a PostgreSQL transaction ending in `ROLLBACK`, and the final record counts were checked again.

| Area | Validation | Result |
|---|---|---|
| Read | List accessible Checklist templates | PASS |
| Read | Exact legacy V1 details (6 sections, 29 items) | PASS |
| Read | Equipment type list returns 3 registered types | PASS |
| Read | Search and page-size validation | PASS |
| Read | Pagination and deterministic nested ordering | PASS |
| Create | Engineer creates template with V1 Draft | PASS |
| Workflow | Publish valid Draft | PASS |
| Workflow | Clone version (new UUIDs) | PASS |
| Workflow | Duplicate independent template | PASS |
| Order | Atomic section and item reordering | PASS |
| Assignment | Only assigned Published version resolves as eligible | PASS |
| Validation | Cross-version item FK rejected | PASS |
| Validation | Duplicate checkpoint sort order rejected | PASS |
| Validation | Duplicate reorder IDs rejected | PASS |
| Validation | Single Draft constraint enforced | PASS |
| History | Imported legacy version cannot be re-published or edited | PASS |
| Security | Direct version deletion denied | PASS |
| Security | Supervisor list is accessible | PASS |
| Security | Supervisor cannot create template or set default | PASS |
| Security | Absent auth.uid cannot list equipment types | PASS |
| Security | Published content update affects zero rows under RLS | PASS |

Tests used transactional SQL role/JWT-context simulation (`SET LOCAL ROLE authenticated` + `request.jwt.claim.sub`). These are *database-level simulations*, not independent real login/browser E2E tests. No real concurrent sessions/load test or performance benchmark at production scale was run.

## Baseline after QA

| Item | Rows |
|---|---:|
| Generic Checklist templates | 1 |
| Generic versions | 2 |
| Generic sections | 12 |
| Generic items | 58 |
| Active/inactive assignments | 0 |
| Existing Chain inspections | 1 |
| Existing Chain signatures | 0 |

The generic data is a read-only compatibility copy of legacy Chain V1/V2, not independent newly created operational checklists. The original Chain FK identities remain preserved. Existing Maintenance data was not modified.

## Query plan observations

EXPLAIN currently chose sequential scans for small tables; with only 1 template and 12 generic sections, this is unsurprising. The presence of added indexes is verified but performance gains under operational data volume are **not** established. Benchmark with a representative staging dataset.

## Current Security Advisor / project warnings

- 10 authenticated-executable SECURITY DEFINER functions (includes pre-existing and checklist RPCs). Review authorizations, ownership, secure search_path, and grants individually: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
- 1 anonymous-executable SECURITY DEFINER function used by the existing Maintenance QR flow. Requires separate review; not changed here: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
- Leaked password protection disabled: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
- 1 multiple permissive RLS policy warning on `public.maintenance_staff_contacts` (Maintenance, outside HSE scope): https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies

These are warnings, not evidence of exploitability. No security settings for Maintenance or auth were changed.

## Deployment / rollback considerations

- BE-18 migration is additive (new RPCs and indexes); use a verified schema migration history and staging rehearsal before production deployment.
- SQL migration down/rollback was not executed on the connected database. To undo BE-18 alone, drop the three new RPC signatures and the five added indexes in a controlled migration, after checking that no frontend uses them.
- Do not roll back BE-14 imported snapshot mapping by deleting historical Chain data. Reversal of older migrations requires a separate assessed plan and backups.
- Existing legacy Chain V1 Published/V2 Draft remains authoritative; generic imported snapshot is not the current inspection writer.
- No GitHub branch, PR, migration file or CI workflow was created in this execution. The applied migration is recorded in Supabase migration history; synchronize the schema/migration into the repository before release.

## GO / NO-GO

**BE-18 database read APIs:** GO for controlled development and staging integration.

**BE-19 database integration scenarios:** PASS for the transactional scenarios listed above; concurrency, real authentication, load and browser workflows remain not verified.

**Complete dynamic HSE inspection rollout:** **NO-GO** until frontend integration, proper staging/real-user E2E tests, security review, controlled Chain checklist cutover, and release approval.
