# FE-16 — Final QA & Production Readiness Report

**Overall status — Completed**  
**Assessment date — 15 December 2026**  
**Release decision — Conditional. Production deployment remains unverified and unauthorized.**

## 1. Executive summary

The corrected frontend passed TypeScript, the production build and 374 automated checks. Two reproducible frontend defects were resolved. One exposed backend diagnostics in the HSE shell. The other left a confirmation dialog blocking recovery after a failed Engineer review check. No critical frontend blocker remains in the assessed scope.

The evidence supports code readiness and functional verification with limitations. Read-only inspection confirmed the expected project and database protections in its catalog. Effective permissions and successful writes under live identities remain untested. Security advisor warnings and 28 pre-existing formatting failures remain open.

**Method.** Reviewed the actual FE-15 changes and report, routes, authorization, query hooks, repositories, validation, fixtures and build. Exercised local Node tests and Playwright in Chromium with mocked data. Inspected only Supabase catalog metadata, function and policy definitions, grants, triggers, indexes and security advisor results. No production business records were read for QA, no production RPC was invoked, and no staging, deployment or database write was performed.

## 2. Dependency verification

- FE-15 was complete at `e8c62326ad2f63f946dd23d5c6bdcb2f0b4ca7f0`. Its implementation report, logs and Git history confirmed 83 HSE tests, 7 authentication tests and 278 browser tests, totaling 368. The starting tree had no tracked edits. Three untracked project documents were preserved.
- The parent contains all prior local branches for FE-01–08, FE-10–11, FE-12A/B and FE-13–15. Their domain types, repositories, keys, configuration screens, role guards, navigation and refinements remain present. The staging cancellation is in history. FE-12C/D stayed cancelled.
- FE-09 remains skipped. No duplication route or user action is available. A pre-existing typed repository method, mutation hook, backend function and contract tests remain. Version cloning within a template is a distinct supported operation.

## 3. Functional regression matrix

| Area | Evidence and observed result | Scope |
| --- | --- | --- |
| Library and creation | Search debounce, backend filters, pagination, empty-page recovery, return state and Engineer creation passed. Required fields, duplicate codes, loading, retry and error cases passed. | Mocked UI and repository |
| Details | Template and version UUID matching, direct selection, default selection, history, invalid and foreign IDs, missing records and missing dates passed. | Mocked UI and model |
| Editor | Section and point creation, editing, deletion and contextual controls passed. Atomic ordering retained identities, expanded state and confirmed server order. Failed writes preserved confirmed state. | Mocked UI and model |
| Lifecycle | Publish and clone confirmations, concurrent changes, disabled pending controls, refresh and failure recovery passed. No editing of inactive, imported, published or archived content. | Mocked UI and model |
| Equipment Types | Category listing, search, status, creation, editing, activation, deactivation, reload, concurrent edits and role restrictions passed. No individual assets or generic inspection execution added. | Mocked UI |
| Assignments | Candidate discovery checks an active category, active template and published version. Duplicate and historical pairs, changed eligibility, default changes, deactivation, failed confirmations, template links and Back restoration passed. | Mocked UI and query hooks |
| Chain inventory | List and detail navigation passed. Creation, active-only edits, scrapping, replacement paths, archived identity and cycle rejection passed at repository level. | Browser reads and mocked repository writes |
| Inspections | Numeric version, results, comments, date restrictions, sign, submit, Engineer sign and approval, failure recovery and historical reread passed. | Mocked application and repository |
| Dashboard and reports | Dashboard navigation and page heading, reporting periods, filters, counts, percentages, pagination and CSV behavior passed. Empty, failed and limited reports suppress misleading exports. | Mocked browser and pure model |
| Maintenance and QR | Anonymous protected navigation, membership separation and invalid public QR behavior passed. Production Maintenance operations and valid physical QR scans were outside this review. | Smoke tests and source comparison |

Key evidence is in `scripts/test-hse.mjs`, `scripts/test-hse-checklist.mjs`, `scripts/test-auth.mjs` and `tests/browser/`. No explicit skipped, focused-only or fixme cases were identified. Repeated cases exercise different roles, widths, lifecycle states or failures. The lightweight list fixtures and simplified write responses do not simulate database transactions, real concurrent users, RLS filtering or full trigger behavior.

## 4. Security and authorization

### Frontend

AuthProvider resolves active HSE membership independently of Maintenance admin status. RequireHSE waits for authorization, then checks the role before rendering protected routes. Engineer-only approval and creation links remain guarded. Supervisor configuration is read-only. Authentication tests cover account changes, sign-out, stale responses, focus revalidation, token refresh and revocation. Error and loading tests verify that cached controls do not grant access.

Editing requires an active template, a native draft, an Engineer and matching template, version and detail identities. Assignment creation rechecks the active type, template, published version, exact pair and current role before submitting. Browser state can restore a view but cannot grant membership. No new bypass, debug branch or duplicated authorization mechanism was identified.

### Read-only Supabase findings

The connected project URL matched `dkdzhndvnzgrsvwgdihp`. Catalog results at review time were as follows.

| Check | Observed evidence |
| --- | --- |
| Tables | RLS enabled on all 15 public HSE tables. No anonymous SELECT, INSERT, UPDATE or DELETE grants found on those tables. |
| Policies | 46 policies scoped to authenticated users. Reviewed own-membership selection, active membership, Engineer-only writes and draft conditions. |
| RPCs | 18 public HSE functions reviewed. All grant authenticated execution, none grant anonymous execution. Seven use SECURITY DEFINER. Reviewed current arguments and membership, owner, lifecycle and signature checks. |
| Triggers | 21 enabled user triggers. Generic content and version guards check legacy imports. Chain guards cover signed draft protection, signature completeness and lifecycle. |
| Indexes | Verified template-scoped version identity, single draft and published versions, unique equipment type/template pairs and one active default per type. |

The frontend still uses `hse_list_checklist_templates`, `hse_get_checklist_version_details`, `hse_list_equipment_types` and the existing template, version, section, item, equipment type and assignment relations. Version publication, cloning, reordering and assignment writes retain their existing RPC contracts. No new backend calls were introduced.

The distinction between grants, row policies and privileged functions follows the [Supabase Data API guidance](https://supabase.com/docs/guides/api/securing-your-api) and [RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security). Catalog inspection alone cannot establish runtime authorization.

### Security advisor follow-up

| Warning | Review required before release |
| --- | --- |
| [Anonymous execution of a privileged function](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) | One finding for the existing public QR lookup. Confirm intended public scope and returned fields with the Maintenance owner. Preserve QR behavior. |
| [Authenticated execution of privileged functions](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) | Ten findings, comprising seven HSE and three QR functions. Review least privilege, role checks and the retained duplication RPC separately. These warnings alone do not establish an authorization bypass. |
| [Leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) | The advisor reports this control disabled. The Auth owner should assess and document the mitigation or accepted risk. |

No grant, policy, Auth setting or function was modified.

## 5. Legacy compatibility

Generic configuration uses UUIDs. The Chain workflow still uses numeric `template_version`, the legacy Chain checklist relations, `hse_chain_inspections`, `hse_chain_inspection_results`, `hse_chain_inspection_comments` and `hse_inspection_signatures`. Inspector and Engineer signature requirements remain in force for `hse_submit_chain_inspection` and `hse_approve_chain_inspection`.

The integration fixture approved a Chain inspection, independently published generic V1 and reopened the same historical record. The original item, result, comment, attestations and approval remained intact in the mock. The replacement checks use physical IDs across reused tags. No production history was migrated or modified.

## 6. Localization and accessibility

The Arabic and English files have matching sets of 604 HSE keys. All 476 direct references checked across 52 files resolved. Arabic uses words for the singular inspection point where English interpolates a count. Dynamic labels were sampled through browser flows.

Verified sidebar order, parent highlighting, record breadcrumbs, template links, version query state, history, filter restoration and mobile menu focus. The FE-15 controls retained keyboard ordering, accessible section help, localized inspection choices, first-unanswered focus without selecting a result, and modal focus restoration. Loading, alert and status semantics were exercised. Formal accessibility certification was outside scope.

## 7. Responsive QA

English and Arabic flows ran at 375, 768 and 1366 px. Coverage includes checklist details and editing, reordering, equipment dialogs, assignment selection, inspection progress and public access screens. Report-specific tests additionally use 320 and 390 px as phone widths. No overflow assertion failed. The 48 screenshots and the local `screenshots.html` gallery are retained separately under `%USERPROFILE%/.codex/artifacts/maintenance-portal-fe16/` with mock records only.

## 8. Issues fixed and resilience

| Finding | Reproduction and correction | Verification |
| --- | --- | --- |
| Account diagnostics displayed in the HSE shell | A mocked permission error on the parallel admin lookup exposed the server message beside the translated warning. The shell now uses localized messages for verification and logout failures. | Regression failed before the change and passed after it. Membership and Maintenance routing remained unchanged. |
| Confirmation blocked recovery after a failed Engineer read | A refresh failure before an approval retry left the checked modal covering disabled actions. Both signing and approval now dismiss and reset that confirmation. A successful read clears the stale refresh warning. | Regression verified zero extra approval calls during failed refresh, explicit reconfirmation, two total signatures and approved history after recovery. |
| Gaps in Chain success-path coverage | Added focused tests for active creation and editing, successful immediate replacement, historical lineage and cycle handling, and unsigned draft date ownership. | Four additional repository tests passed. |

Network failures, expired JWTs, access denial, missing records, invalid or foreign UUIDs, duplicate assignment attempts, pending locks, failed publishing and failed reordering have mocked regression coverage. The new integration case also rejects submission and approval before testing deliberate retries. Existing destructive and lifecycle confirmations remain. No mutation retry policy changed.

## 9. Validation and production configuration

| Command or evidence | FE-15 | FE-16 |
| --- | --- | --- |
| `npm.cmd run typecheck` | Passed | Passed |
| `npm.cmd run build` | Passed | Passed |
| `npm.cmd run test:hse` | 83 passed | 87 passed |
| `npm.cmd run test:auth` | 7 passed | 7 passed |
| `npm.cmd run test:browser` | 278 passed | 280 passed |
| **Automated total** | **368** | **374** |
| `npm.cmd run format:check` | 28 files flagged | 28 identical paths flagged |
| Read-only backend | — | Catalog and security advisor reviewed |
| Authenticated live tests | Cancelled | Not executed |

FE-14 had 363 passing tests and 31 formatting failures. FE-15 is the release comparison baseline. No live or metadata check is counted in the automated total.

- Node 22.17.0 and npm 10.9.2. `npm.cmd ls --depth=0` resolved the pinned direct dependencies. Manifest and lockfile sections matched, including React 19.3.1, React Router DOM 7.18.5, Supabase JS 2.118.0, TanStack Query 5.105.1, TypeScript 7.0.2 and Vite 8.3.5. Neither package file changed from origin/main. No new dependency was introduced.
- `npm.cmd audit --ignore-scripts --json --registry=https://registry.npmjs.org` reported zero known vulnerabilities at review time. No package changes or automatic fixes ran.
- Production configuration, Vite's effective environment and the generated bundle matched the requested Supabase project. The build contains the intended public client key. Scanned 193 tracked files, three project documents and 58 generated text assets for common secret patterns. No service-role JWT, elevated client key reference, unexpected Supabase project, staging marker, test fixture marker or source map was detected in the reviewed output. Selected credential patterns were also checked across the 18 commits after origin/main. Pattern scans cannot rule out every possible secret. No credential contents are reproduced.
- The production build resolved imports. Existing dependency directive warnings and the router warning during manual hash changes remain. Links, normal history and unsaved navigation checks passed.
- Changed files passed individual Prettier checks and `git diff --cached --check`. The repository-wide command exited 1. The following list matched the FE-15 log exactly. No unrelated files were reformatted.

<details>
<summary>28 unchanged formatting failures</summary>

- `src/app/AppShell.tsx`
- `src/domain/hse.ts`
- `src/features/auth/AccessDeniedPage.tsx`
- `src/features/auth/AuthProvider.tsx`
- `src/features/auth/authSession.ts`
- `src/features/auth/hseMembership.ts`
- `src/features/auth/RequireHSE.tsx`
- `src/features/hse/analytics/dateRanges.ts`
- `src/features/hse/analytics/reportingModel.ts`
- `src/features/hse/analytics/TrendChart.tsx`
- `src/features/hse/approvals/approvalModel.ts`
- `src/features/hse/approvals/approvals.css`
- `src/features/hse/chains/ChainFields.tsx`
- `src/features/hse/chains/ScrapChainDialog.tsx`
- `src/features/hse/dashboard/dashboard.css`
- `src/features/hse/dashboard/HSEDashboardPage.tsx`
- `src/features/hse/HSEPlaceholderPage.tsx`
- `src/features/hse/inspections/inspectionModel.ts`
- `src/features/hse/inspections/useUnsavedWarning.ts`
- `src/features/hse/queries.ts`
- `src/features/hse/reports/exportCsv.ts`
- `src/main.tsx`
- `src/services/hse/repository.ts`
- `src/services/hseRepository.ts`
- `playwright.config.ts`
- `tests/browser/fixtures/navigation.html`
- `tests/browser/fixtures/navigation.tsx`
- `scripts/test-auth.mjs`

</details>

## 10. Files changed

| Path | Responsibility |
| --- | --- |
| `src/app/HSEShell.tsx` | Sanitize HSE authorization and logout messages. |
| `src/features/hse/approvals/EngineerReviewPage.tsx` | Reset stale confirmation state and permit safe refresh recovery. |
| `scripts/test-hse.mjs` | Add four repository regressions and filtered lineage mock reads. |
| `tests/browser/legacyCompatibility.spec.ts` | Verify safe account messages, failed submission, approval and explicit recovery. |
| `HSE_FE16_FINAL_QA_REPORT.md` | Record evidence, limitations and release decision. |

## 11. Git delivery

Branch `qa/hse-fe16-final-readiness` was created from the verified FE-15 head. The reviewed base was 18 commits ahead of `origin/main` at `e65017e`, with no missing main commits. The remote head listing did not show the local FE feature branches. The fixes and tests are committed as `3fde49c1fe7b646ec246430822016b78dece3905`. This report is a separate documentation commit on the same branch. No push, PR, merge or deployment occurred.

Rollback would revert the FE-16 code commit through the normal review process. No data rollback is required.

## 12. Known risks and limitations

Live authenticated reads, RLS decisions, write and rollback behavior, production concurrency and deployment configuration outside the local build remain unverified. Mocked conflict handling cannot establish database transaction integrity. Physical-device and screen-reader testing, representative load and hosted operational checks were outside the executed QA. Existing formatting debt and the advisor warnings remain open.

## 13. Release classification

| Decision | Result |
| --- | --- |
| Code readiness | **PASS** |
| Functional verification | **PASS WITH LIMITATIONS** |
| Production deployment readiness | **CONDITIONAL / NOT FULLY VERIFIED** |
| Deployment performed | **NO** |

## 14. Final recommendations

1. Obtain owner-reviewed evidence for live role enforcement, signed inspection protections, write failures, lifecycle and assignment integrity through an independently authorized verification process. Cancelled staging QA remains closed.
2. Have the security owners review the advisor findings and record mitigations or risk decisions. Preserve existing QR consumers and historical records.
3. Confirm the eventual hosting environment, monitoring, recovery plan and release approval before rollout. Keep formatting cleanup in a separate change.
