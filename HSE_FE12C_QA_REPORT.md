# FE-12C — Authenticated Staging QA Report

> **CANCELLED by the project owner on 2026-12-12 (Africa/Cairo).** FE-12C and FE-12D are closed. FE-12A/B are accepted as functionally complete based on existing automated tests; additional staging accounts and authenticated staging QA are no longer required by the current roadmap. The original **BLOCKED** findings below are retained as historical evidence, not an active prerequisite for FE-13. See [cancellation and cleanup](HSE_FE12_CANCELLATION_REPORT.md).

**Date:** 2026-12-07 (Africa/Cairo)

**Audited implementation:** `e4af092` (FE-12B), including `4931bb4` (FE-12A)

**QA branch:** `qa/hse-fe12c-staging-verification`

**Structured evidence:** [fe12c-2026-12-07.json](tests/evidence/fe12c-2026-12-07.json)

## 1. Status

**BLOCKED — release gate not satisfied.** Safe read-only verification and the existing mocked regression suite completed. No authenticated staging mutation scenario ran. Mocked tests and catalog inspection are not substitutes for real Engineer/Supervisor authorization, persistence, expiry, or concurrency evidence.

No application, schema, RPC, dependency, or ordinary test-runner configuration changed. This delivery adds this report and sanitized structured evidence only. FE-13 was not started.

## 2. Environment verification

| Check                         | Observed result                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| Local development target      | `.env.local` resolves to `dkdzhndvnzgrsvwgdihp`                                                     |
| Production target             | `.env.production` resolves to the same project                                                      |
| Connected project identity    | `factory-maintenance`, active, project `dkdzhndvnzgrsvwgdihp`                                       |
| Classification                | Production, as established by `HSE_RELEASE_CHECKLIST.md`; not inferred merely from filenames        |
| Connected project inventory   | Both available Supabase accounts inspected; no approved HSE staging target identified               |
| Development branches          | None returned for the factory project                                                               |
| Dedicated staging credentials | No credential location supplied; no staging variables found in available config/process environment |
| Mutation permission           | **Not permitted**: isolated staging and disposable-account gate failed                              |

Only variable names, project references, and credential-presence checks were inspected for reporting. Passwords, keys, tokens, employee records, and raw environment values were not exported. No staging project was created, no production data was cloned, and no production login was attempted.

The freshly built JavaScript contains only Supabase project reference `dkdzhndvnzgrsvwgdihp`. No process-level `VITE_SUPABASE_URL` override is present. This confirms the effective build target in addition to checking configuration files and connected project identity.

## 3. Authentication

Real Engineer and Supervisor authentication: **BLOCKED / not attempted**. Dedicated disposable staging accounts were unavailable. No service-role client, forged JWT, SQL role impersonation, or injected frontend role was used as live authentication evidence.

The existing repository calls `auth.getUser()` and reads the caller's active `hse_members` row before management operations. `AuthProvider` resolves HSE membership separately from Maintenance admin authorization. Membership RLS permits callers to read their own row; no `anon`/`authenticated` membership write grants were found.

The seven auth tests passed, but these test authorization-state handling with mocks. The assignment browser fixture replaces both `AuthProvider` and the repository; its Engineer/Supervisor results are also mocked.

## 4. Assignment creation

Real persistence, browser reload, and correct-pair verification: **BLOCKED** (C03).

Read-only inspection confirmed the deployed creation RPC accepts Equipment Type and Template UUIDs plus optional `p_set_default`, returns an assignment UUID, locks the equipment type row, and upserts the unique type/template pair. The activation guard requires an active type, an active template, and a Published version.

The UI rechecks current type/template/version/pair data and verifies the returned association plus eligible projection before reporting success. Mocked tests cover parameter identity, no-op responses, uncertain completion, post-refresh visibility, and records outside the current list page. These checks do not prove real persistence.

## 5. Default and deactivation

Authenticated initial-default, default-change, and deactivation scenarios: **BLOCKED** (C04–C07).

Verified deployed contract:

- Creation supports `p_set_default boolean DEFAULT false`; default replacement occurs inside the same RPC.
- Default changes lock the equipment type, require an eligible active association, and update defaults atomically.
- A partial unique index permits at most one active default per equipment type. Zero defaults are allowed.
- Deactivation sets `is_active=false` and `is_default=false`; it does not choose a replacement.
- The assignment trigger rejects deletion and protects identity/creation metadata. Foreign keys use `ON DELETE RESTRICT`.

These are observed definitions and constraints, not results from executing the operations as real users.

## 6. Eligibility

Authenticated candidate and direct-backend cases: **BLOCKED** (C08–C13).

Creation discovery uses the existing searchable/paged library projection, restricted to active templates with a Published summary. Exact type/template assignment reads identify relationships across all assignment pages. Fresh version reads precede submission. Inspection eligibility/selection-validation functions require an existing active assignment and are not creation-candidate validation APIs.

The backend has one Published version per template and one assignment row per type/template pair, including inactive rows. Its upsert can reactivate an inactive pair. The creation UI deliberately disables both active and historical inactive pairs; it exposes no Reactivate action. Staging QA must verify this documented distinction rather than expecting the backend to reject all repeated calls.

## 7. Authorization

Real Supervisor token-based mutation denials: **BLOCKED** (C14–C16).

Read-only catalog checks found:

- All three assignment mutation RPCs are **SECURITY INVOKER**, use an empty `search_path`, and explicitly require active `hse_engineer` membership using `auth.uid()`.
- `authenticated` has RPC execution permission; `anon` does not.
- Assignment SELECT policies permit active Engineers and Supervisors. INSERT and UPDATE policies require an active Engineer; INSERT also checks `created_by=auth.uid()`.
- RLS is enabled on assignments, equipment types, templates, versions, and memberships.

Two actual **anonymous read-only GET** checks used the configured browser-public key without creating a user session:

| Scenario              | Target                                     | Expected              | Actual                 | Status                  | Data changed |
| --------------------- | ------------------------------------------ | --------------------- | ---------------------- | ----------------------- | ------------ |
| ANON_READ_ASSIGNMENTS | Assignment table, `select=id&limit=1`      | Anonymous read denied | HTTP 401, code `42501` | PASS (read-only denial) | No           |
| ANON_READ_ELIGIBILITY | Eligibility read RPC, non-record test UUID | Anonymous read denied | HTTP 401, code `42501` | PASS (read-only denial) | No           |

No creation/default/deactivation RPC was called against production, including negative authorization attempts. Anonymous read denials do not establish Supervisor mutation denial.

## 8. Concurrency

Real two-session creation/default/deactivation races: **BLOCKED** (C18–C20).

Unique indexes and equipment-type row locks implement the intended serialization model. Existing mocks simulate duplicate creation, stale state, default transitions, and lost responses. No controlled PostgreSQL race, response ordering, transaction rollback, deadlock behavior, or load result was measured. Record actual staging responses; do not assume every competing request must succeed.

## 9. Historical integrity

Two read-only aggregate samples returned identical row counts and sorted-content MD5 checksums for all 15 sampled collections. Only counts and aggregate digests were exported; no row contents, QR tokens, signatures, or employee information were printed.

| Collection                                   | Rows in both samples | Result                |
| -------------------------------------------- | -------------------: | --------------------- |
| Maintenance equipment                        |                   39 | Unchanged             |
| Equipment translations                       |                   57 | Unchanged             |
| Maintenance records                          |                    2 | Unchanged             |
| HSE chains                                   |                    1 | Unchanged             |
| Chain inspections                            |                    2 | Unchanged             |
| Chain inspection results                     |                    0 | Empty in both samples |
| Chain inspection comments                    |                    0 | Empty in both samples |
| Inspection signatures                        |                    0 | Empty in both samples |
| Legacy checklist versions / sections / items |          2 / 12 / 58 | Unchanged             |
| Imported generic versions / sections / items |          2 / 12 / 58 | Unchanged             |
| Generic assignments                          |                    0 | Empty in both samples |

**Limits:** The samples cover a limited observation window after initial checks, not a whole-run audit or an immutability test under mutations. Exact sample timestamps were not recorded. MD5 here is a change-detection checksum, not cryptographic integrity proof. Empty results/comments/signatures do not provide representative signed-history coverage. No real valid-token QR flow or legacy inspection creation was executed. Staging history comparisons remain BLOCKED (C22).

## 10. Frontend QA

The existing mocked suite passed Arabic/English checks at 375, 768, and 1366px, keyboard selection, focus restoration/trapping, pending locks, error announcements, long-name wrapping, and horizontal-overflow checks. It also covers scoped lists, pagination/search, candidate refresh, default indicators, uncertain responses, and switching equipment types. The regenerated mobile Arabic and desktop English long-name screenshots were visually inspected; these contain mock data only.

Authenticated cache persistence after browser reload and real-role UI behavior remain BLOCKED (C21/C23). Public smoke tests cover protected anonymous routes and malformed QR handling; they do not exercise a real Maintenance admin session or valid QR token.

## 11. Validation

| Command                    | This run                  | FE-12B baseline           | Comparison                                                |
| -------------------------- | ------------------------- | ------------------------- | --------------------------------------------------------- |
| `npm.cmd run typecheck`    | PASS                      | PASS                      | Unchanged                                                 |
| `npm.cmd run build`        | PASS                      | PASS                      | Unchanged; existing third-party module directive warnings |
| `npm.cmd run test:hse`     | 83 passed                 | 83 passed                 | Unchanged; unit/mocked repository                         |
| `npm.cmd run test:auth`    | 7 passed                  | 7 passed                  | Unchanged; unit/mocked auth state                         |
| `npm.cmd run test:browser` | 258 passed                | 258 passed                | Unchanged; existing mocked/browser suite                  |
| `npm.cmd run format:check` | 40 existing file failures | 40 existing file failures | Unchanged; unrelated files not reformatted                |

The new report and JSON evidence are formatted and checked individually. No live staging test was counted as a pass or an automatic skip. All 23 planned authenticated scenarios below are BLOCKED.

## 12. Test evidence

The versioned [structured evidence](tests/evidence/fe12c-2026-12-07.json) records environment classification, contract observations, sanitized anonymous response codes, both aggregate samples, validation counts, and per-scenario expected/actual/status/data/cleanup fields.

All C01–C23 scenarios share these actual fields: **no authenticated role tested; no approved staging target; not executed; persistent data changed by test = false; cleanup = not applicable**. The roles below are intended staging roles, not roles successfully authenticated in this run.

| ID  | Intended role              | Scenario / expected result                                                           | Status  |
| --- | -------------------------- | ------------------------------------------------------------------------------------ | ------- |
| C01 | Engineer                   | Real login, active membership, Engineer navigation/actions                           | BLOCKED |
| C02 | Supervisor                 | Real login, active membership, read-only configuration                               | BLOCKED |
| C03 | Engineer                   | Create, reload, verify exactly one correct persisted pair                            | BLOCKED |
| C04 | Engineer                   | Create with default in one operation; verify sole default                            | BLOCKED |
| C05 | Engineer                   | Change default; verify persisted single-default invariant                            | BLOCKED |
| C06 | Engineer                   | Deactivate non-default; preserve row/history                                         | BLOCKED |
| C07 | Engineer                   | Deactivate default; no automatic replacement                                         | BLOCKED |
| C08 | Engineer                   | Active Published unassigned candidate is selectable                                  | BLOCKED |
| C09 | Engineer                   | Draft-only candidate unavailable; direct backend rejects                             | BLOCKED |
| C10 | Engineer                   | Inactive template unavailable; direct backend rejects                                | BLOCKED |
| C11 | Engineer                   | Inactive type prevents assignment in UI/backend                                      | BLOCKED |
| C12 | Engineer                   | Repeated active-pair request leaves exactly one association                          | BLOCKED |
| C13 | Engineer                   | Inactive pair disabled in UI; explicit staging RPC follows verified upsert semantics | BLOCKED |
| C14 | Supervisor                 | Creation RPC denies; before/after state identical                                    | BLOCKED |
| C15 | Supervisor                 | Default RPC denies; before/after state identical                                     | BLOCKED |
| C16 | Supervisor                 | Deactivation RPC denies; before/after state identical                                | BLOCKED |
| C17 | Expired/signed-out session | All three actions reject; no false success/data exposure                             | BLOCKED |
| C18 | Two Engineer sessions      | Same-pair creation race leaves one association                                       | BLOCKED |
| C19 | Two Engineer sessions      | Competing default requests leave at most one active default                          | BLOCKED |
| C20 | Two Engineer sessions      | Repeated deactivation preserves inactive row/history                                 | BLOCKED |
| C21 | Engineer/Supervisor        | Lists, summaries, candidates, type switching and reload match persisted state        | BLOCKED |
| C22 | Engineer/Supervisor        | Representative staging legacy/history snapshots unchanged                            | BLOCKED |
| C23 | Engineer/Supervisor        | Real authenticated EN/AR responsive/accessibility matrix                             | BLOCKED |

Mocked screenshot artifacts are regenerated under `test-results/` (ignored by Git), including `assign-create-375-AR.png`, `assign-create-768-EN.png`, and `assign-create-1366-EN.png`. They depict fixture data and are not authenticated staging evidence. Command logs from this run are local `fe12c-*.log` files in the system temporary directory; the portable sanitized results are in the JSON evidence.

## 13. Cleanup

Persistent QA records/accounts created, modified, deactivated, or deleted: **0**. Production mutation RPC calls: **0**. Cleanup SQL: **none**. Mocked data lived only in isolated browser memory and was discarded with test contexts. Local screenshots/build/log outputs remain ordinary ignored test artifacts.

No staging fixture IDs exist to clean up. No production cleanup or rollback is needed.

## 14. Git

The audited code is `e4af092`, with FE-12A `4931bb4` present. The QA branch is `qa/hse-fe12c-staging-verification`; its report/evidence commit is recorded in Git history. No push, PR, deployment, or production migration was performed. The pre-existing untracked rules/backend documents were preserved.

## 15. Outstanding issues

- **Release blocker:** approved isolated staging project, dedicated test-account access, and authorized fixture/cleanup plan are unavailable. All 23 authenticated scenarios remain blocked.
- No real session-expiry, Supervisor token denial, persistence, or multi-session concurrency evidence exists.
- Signed/completed representative history is absent from the sampled empty result/comment/signature tables; staging must account for this coverage gap.
- The same 40 repository formatting failures remain outside scope.
- No reproducible FE-12 application defect was found in the executed static/read-only/mocked scope. This does not establish the absence of defects in unexecuted paths.
- No runnable live-mutation test suite was added without a verified safe target. The execution plan below defines the required isolation gates before automation is introduced.

## 16. FE-13 readiness

**NO-GO.** FE-12C cannot pass until approved staging is available and authenticated scenarios, cleanup accounting, and required release criteria have actual evidence. FE-13 and production rollout remain separate authorized work.

## Staging setup and execution checklist

This is a plan, not a record of executed setup or permission to mutate production.

### A. Establish the safety gate

1. Obtain owner approval for an isolated Supabase project/branch and record its project reference. Reject `dkdzhndvnzgrsvwgdihp` explicitly. Do not reuse unrelated connected projects merely because their reference differs.
2. Verify the target through the connected project inventory, database identity, and actual browser request host. A file named “staging” is not sufficient. Keep approved target identity separate from the URL supplied to the runner.
3. Reconcile the **actual deployed generic/legacy schema, RLS, triggers, and RPC contracts** in staging. Do not assume the single checked-in migration contains the full live backend. Do not clone production rows automatically.
4. Have the authorized staging owner provision disposable Engineer and Supervisor accounts, plus two independent Engineer sessions for races. Membership must be backend-controlled; never use browser role injection or service-role credentials as the tested actor.
5. Keep passwords/tokens in an approved secret store or short-lived process environment outside tracked files. Do not place credentials in this report, screenshots, logs, or committed `.env` files. Revalidate the browser target before signing in.
6. Approve fixture ownership, retained-artifact policy, test window, and cleanup. Record a run ID, e.g. `QA_FE12C_<date>_<unique-id>`.

### B. Prepare disposable fixtures with supported operations

Use the QA prefix in English/Arabic display names. Stable codes must satisfy the actual lowercase code constraint, e.g. `qa_fe12c_<lowercase-run-id>_type_a`, within the 80-character maximum; do not use the uppercase display prefix as a code.

- Create active type T1 and inactive type T0 using supported equipment-type creation/update operations. These are configuration categories, not factory assets.
- Create native templates A and B with valid sections/checkpoints; publish through the supported lifecycle RPC/UI. Leave Draft-only template C unpublished.
- Create template D, publish it, then deactivate it through the supported metadata operation to obtain an inactive Published template.
- Assign A to T1 as the initial default. Keep B unassigned for the creation happy path.
- Use an additional native Published template H to create and deactivate an assignment to T1, leaving a separate historical inactive pair. Do not consume B for this fixture.
- Record only the QA run's type/template/version/assignment UUIDs in a local fixture ledger. Do not edit imported legacy snapshots or real equipment.
- Prepare representative non-sensitive historical fixtures through an approved separate process if already available. Do not create legacy inspections as part of FE-12C; otherwise mark unsupported historical cases explicitly.

### C. Execute and record actual results

1. Capture baseline counts/content checksums for the approved staging fixture IDs and represented historical data. Record the actual target and actor role without exporting tokens.
2. Run C01–C13 through the real app and supported RPCs. After each operation, read the exact type/template pair and reload the browser; a success toast alone is insufficient. Read all QA assignments before asserting `active defaults <= 1`.
3. Run C14–C16 using the **real Supervisor session token** against the mutation RPCs and disposable staging IDs. Require permission denial and identical before/after records. Record response codes and absence of side effects. Do not call these production endpoints, even as negative tests.
4. For C17, use approved expiry/session revocation on the disposable staging account, not a forged JWT or a live-user role change. Test create/default/deactivate separately and verify logout clears protected UI/cache.
5. For C18–C20, use two authenticated Engineer contexts and a controlled barrier with two requests per case. Record both sanitized responses, final pair count, active-default count, and inactive/default flags. This is a bounded race test, not a load test.
6. Run C21/C23 in both languages and at 375/768/1366px with real sessions. Check read-only Supervisor behavior, network target, reload persistence, focus, errors, and pending protections.
7. Compare represented historical snapshots for C22. Record empty or unrepresented datasets as gaps rather than passes.
8. For each scenario, store ID, actual authenticated role, approved environment reference, expected/actual result, PASS/FAIL/BLOCKED, sanitized evidence paths, persistent changes, and cleanup outcome. Never convert blocked/skipped cases into passes.

### D. Keep future live automation separate

- Put authenticated tests outside `tests/browser` and use a dedicated Playwright configuration/explicit command. No live test command is delivered or claimed to have run here.
- Keep live execution disabled by default. Require explicit owner-approved project identity, an opt-in flag, staging-only credentials, and fixture/cleanup approval before any login or mutation.
- Fail closed on missing/mismatched identity, the production denylist, absent credentials, or failed role verification. Verify identity before fixture setup; never fall back to `.env.local` or production.
- Do not import the mocked `AuthProvider`/repository into authenticated tests. Verify real membership and actual API host in each context. Never expose service-role access to the tested UI.
- Disable/redact network traces and authentication screenshots that could contain secrets. Keep evidence restricted to sanitized response codes, QA IDs, aggregate state, and safe screenshots.
- Leave ordinary `npm.cmd run test:browser` unchanged and safe. Blocked/skipped live scenarios must be reported separately.

### E. Cleanup and release decision

1. Read the fixture ledger; restrict cleanup to that approved staging run. Deactivate QA assignments with the supported RPC and verify `is_active=false` / `is_default=false`.
2. Retire QA templates/types through supported metadata updates. Do not hard-delete assignments, Published versions, imported snapshots, historical signatures, or other protected rows.
3. Account for retained inactive QA templates/versions and UUIDs in the ledger. Destroying an entire disposable environment requires separate owner authorization; never assume it is cleanup permission.
4. Sign out disposable sessions and remove local secret material through the approved credential process. Do not change production users or rotate production keys.
5. Repeat historical comparisons, review every failed/blocked case, and retain sanitized evidence. Return PASS only when the complete FE-12C gate is satisfied; otherwise return FAIL/BLOCKED/CONDITIONAL with the specific remaining evidence gap.
