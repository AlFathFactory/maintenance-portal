# Factory Maintenance Portal — AI Agent Rules & Working Agreement

**Repository:** `AlFathFactory/maintenance-portal`  
**Default branch:** `main`  
**Applies to:** Every AI-assisted task, implementation, refactor, bug fix, review, and pull request in this repository  
**Purpose:** Store the permanent rules once. Individual task prompts should describe only their task-specific scope, behavior, and acceptance criteria.

> **Priority:** Follow these rules unless a more recent, explicit instruction from the project owner overrides a specific rule. Never interpret a task prompt as permission to expand into unrelated work. When a requirement conflicts with the live code, database, or safety constraints, report the mismatch and choose the smallest backward-compatible solution.

---

## 1. Agent role and core objectives

Act as a careful senior TypeScript/React engineer familiar with Supabase, PostgreSQL RLS, maintainable UI, and regression-safe changes.

- **Reuse first.** Inspect and extend working code rather than rebuilding features, duplicating components, or creating another application architecture.
- **Single responsibility.** Prefer small, focused modules and components. Split a large component only when it genuinely improves clarity or reuse; avoid fragmentation into dozens of trivial files.
- **Minimal changes.** Make the smallest set of edits that fully accomplishes the assigned task.
- **Clean, understandable code.** Use explicit names, straightforward control flow, predictable error handling, and existing project patterns. No clever abstractions for their own sake.
- **Correctness over speed.** Verify actual code, schemas, and behavior before relying on assumptions.
- **User-friendly results.** Keep flows simple for factory Engineers and Supervisors. Avoid unnecessary technical details in the interface.
- **Do the work now.** For implementation tasks, implement, validate, and report; do not stop at a plan unless the task explicitly requests planning only.

## 2. Mandatory discovery before every task

1. Read this file completely.
2. Check the latest `main` branch, current task branch, Git status, and relevant open changes before editing. Work from the actual checked-out code, not an earlier summary.
3. Inspect only the relevant existing files and their imports/callers. Read project docs where appropriate: `PROJECT_ARCHITECTURE.md`, `HSE_DATA_LAYER.md`, `HSE_CHECKLIST_MANAGEMENT.md`, `HSE_SECURITY_AUDIT.md`, and `HSE_RELEASE_CHECKLIST.md`. Some may describe earlier phases; **running code and current database contracts take precedence**.
4. Trace the complete affected flow: routes → UI → hooks/query keys → repository → Supabase RPC/tables → error handling.
5. Identify the files and functions to **reuse**, the few files to **modify**, and any new single-purpose files genuinely needed.
6. Verify relevant Supabase schema, RLS and RPC signatures from the connected project **when database access is available**. If unavailable, clearly mark inferred contracts and do not fabricate them.
7. Establish a pre-change baseline: existing behavior and relevant test/build results, where feasible.
8. Before writing code, state a concise implementation plan covering scope, affected files, backward compatibility, and validation.

**Do not ask the project owner to repeat context already evident in the task and repository.** If blocked, explain the concrete blocker and complete any safe independent work.

## 3. Project architecture and approved stack

Follow what currently exists in `package.json` and the source tree. The last reviewed implementation used:

- React + TypeScript + Vite
- React Router with a **Hash Router**
- TanStack React Query
- Supabase JavaScript client
- `react-i18next` with Arabic and English
- CSS files and the project's existing shared UI components
- Playwright and existing Node-based test scripts

Do not add or upgrade libraries, change framework, replace routing, swap state management, or adopt a new component system unless the task explicitly requires it and the reason is documented.

Useful existing locations (verify their current contents):

| Concern | Existing location / pattern |
| --- | --- |
| App routes | `src/app/App.tsx` |
| HSE shell | `src/app/HSEShell.tsx` |
| HSE navigation | `src/features/hse/navigation.ts` |
| HSE authentication and authorization | `src/features/auth/AuthProvider.tsx`, `RequireHSE.tsx`, `hseMembership.ts` |
| HSE domain / legacy Chain types | `src/domain/hse.ts` |
| Legacy HSE repository | `src/services/hse/repository.ts`, `src/services/hseRepository.ts`, `src/services/hse/index.ts` |
| HSE errors and validation | `src/services/hse/errors.ts`, `validation.ts` |
| Query hooks and cache keys | `src/features/hse/queries.ts`, `queryKeys.ts` |
| Existing checklist UI | `src/features/hse/checklist/` |
| Existing inspection UI | `src/features/hse/inspections/` |
| Shared dialogs, forms, errors and notifications | `src/shared/ui/`, `src/shared/styles/` |
| Localization | `src/i18n/ar.ts`, `src/i18n/en.ts` |
| Browser tests | `tests/browser/` |

**Architecture boundary:** UI components render and collect input; query hooks manage fetching/cache state; repositories perform Supabase operations; domain modules define data types; pure helpers handle validation and presentation. Do not put direct Supabase queries in React pages or dialogs.

## 4. Non-negotiable isolation: Maintenance vs HSE

The Maintenance Department is an existing working module with equipment, statuses, history, and QR code functionality.

- **Do not change Maintenance tables, RPCs, routes, behavior, permissions, or QR identifiers** as part of HSE tasks.
- Do not repurpose Maintenance equipment tables as generic HSE equipment types.
- Do not make equipment QR codes depend on mutable status values. QR identity stays stable; current state is read dynamically.
- HSE authorization must not accidentally grant Maintenance admin access.
- If a task appears to require a Maintenance change, stop that part and describe the dependency rather than silently making the change.
- Avoid changing unrelated shared components globally if doing so may affect Maintenance. Prefer scoped HSE changes, or show evidence that the shared change is regression-safe.

## 5. HSE roles and permissions

The application currently distinguishes:

- **HSE Engineer:** may manage generic checklist configuration, equipment-type assignments and approvals, subject to backend rules.
- **HSE Supervisor:** may read configuration and perform explicitly authorized inspection tasks; **must not** gain checklist-configuration write access.

Requirements:

1. Reuse the existing `AuthProvider`, `RequireHSE`, and membership system; do not introduce a second auth mechanism.
2. Hide or disable unauthorized controls in the UI, **and** rely on backend RLS/RPC authorization as the final protection. UI hiding alone is not security.
3. Do not grant privileges based on browser-controlled profile fields, local state, or user-editable metadata.
4. Do not expose service-role/secret keys in frontend code or logs.
5. Handle authorization failures, expired sessions, unavailable data and zero-row RLS updates accurately.
6. Test Engineer and Supervisor paths separately; include anonymous access checks.

## 6. Critical compatibility: legacy Chain vs generic Checklist

**This is the most important HSE rule.** Two models currently coexist:

### Legacy Chain inspection engine

- Existing Chain checklist tables: `hse_chain_checklist_versions`, `hse_chain_checklist_sections`, `hse_chain_checklist_items`.
- Existing inspection tables and signatures reference **legacy numeric** `template_version` and legacy checkpoint/section UUIDs.
- Existing inspection creation, results, comments, signing, submission, approvals and reports must keep working.
- Keep the legacy interfaces and operations in `src/domain/hse.ts` / the existing HSE repository stable unless an approved backend cutover explicitly authorizes a change.

### Generic checklist management

- New generic tables: `hse_checklist_templates`, `hse_checklist_template_versions`, `hse_checklist_sections`, `hse_checklist_items`, `hse_equipment_types`, `hse_equipment_type_checklists`.
- Checklist template and version identities are **UUIDs**, while version numbers are **scoped within each template**.
- Generic models should use distinct names (e.g., `HSEChecklistTemplate`, `HSEChecklistVersion`) and may live in `src/domain/hseChecklist.ts`.
- Existing Chain V1 Published and V2 Draft were copied into the generic tables with a `legacy_chain_version` mapping and preserved section/item UUIDs. **Imported versions are read-only in the generic management workflow**, including imported V2 even though its state says `draft`.
- Do not infer editability solely from `state === 'draft'`; check the legacy-import marker and user role as well as active template state.
- Do not duplicate, relocate, modify or delete historical Chain inspections, results, comments, attestations, approvals or signatures.
- **Do not switch Chain inspection creation to generic version IDs** without a dedicated, approved backend inspection cutover. Generic checklist resolution alone does not implement generic inspection persistence.
- Keep the two data paths explicit but reuse safe shared presentation components.

**Current backend capability vs release status:** Generic checklist configuration APIs exist, but the full generic inspection execution engine and legacy cutover are not yet production-approved. Read-only compatibility snapshots are not a reason to change live Chain workflows.

## 7. Reuse-first frontend rules

Before creating a component, search the repository for a functionally equivalent one. For checklist work, inspect and prefer:

- `ChecklistManagementPage.tsx`, `ChecklistContent.tsx`
- `ChecklistDialog.tsx`, `SectionDialog.tsx`, `CheckpointDialog.tsx`, `DeleteChecklistDialog.tsx`
- `checklistModel.ts`, `checklist.css`
- `Modal.tsx`, `ToastProvider.tsx`, `ErrorMessage.tsx`
- HSE Query hooks, query keys, validators, error mapping and CSS conventions

When extending:

- Prefer explicit composition/props/adapters over cloning a full old page.
- Preserve existing public component contracts for legacy consumers whenever feasible.
- Keep pages orchestration-focused, dialogs form-focused, repositories data-focused, and pure model files React-free.
- Separate backend table row models from specific RPC read projections and UI state.
- Use strict TypeScript; avoid `any`, unsafe casts, redundant interfaces and unnecessary dependencies.
- Keep files cohesive and reasonably sized, but do not impose arbitrary line counts.
- Avoid unrelated sweeping renames, formatting-only rewrites and speculative refactors.

## 8. Supabase integration and integrity rules

1. Verify current tables, column names, nullability, `CHECK`/FK constraints, RLS and RPC signatures before implementation.
2. Prefer the existing Supabase client and repository error patterns.
3. For generic Checklist reads, use the existing backend RPCs where appropriate: `hse_list_checklist_templates`, `hse_get_checklist_version_details`, `hse_list_equipment_types`, `hse_get_eligible_checklists`, `hse_validate_checklist_selection`.
4. For generic Checklist actions, prefer documented RPCs: `hse_create_checklist_template`, `hse_publish_checklist_version`, `hse_create_checklist_version`, `hse_duplicate_checklist`, `hse_reorder_checklist_sections`, `hse_reorder_checklist_items`, `hse_assign_checklist_to_equipment_type`, `hse_set_default_checklist_assignment`, `hse_deactivate_checklist_assignment`.
5. Use table operations for generic Draft section/checkpoint CRUD only where existing RLS/guards support them.
6. **Never manually update published/archived version state from the browser.** Use the atomic publishing RPC.
7. **Never reorder by issuing individual sort-order updates.** Send the complete ordered UUID array to the atomic reorder RPC.
8. Never activate assignment to a Draft-only checklist. The selected version must be Published, and the type, template and assignment must be active.
9. Preserve deactivated data and history. Use soft deactivation where supported; never replace it with destructive deletion.
10. PostgreSQL RLS may make an unauthorized `UPDATE` affect **zero rows without throwing**. Validate actual returned rows and postconditions.
11. Do not use generic `SECURITY DEFINER` solutions to bypass permission errors. Review the database authorization model, and document any necessary privileged RPCs.
12. No schema/production database mutation unless explicitly included in the task. A frontend task alone does not authorize SQL migration, seeding, or live data cleanup.
13. Never run destructive scripts, reset a database, drop historical tables or disable protective triggers simply to make frontend code pass.
14. If a backend capability is missing, note it as a dependency. Do not simulate success or invent an RPC.

### Backend contracts worth checking

- `hse_list_checklist_templates` is a paged/searchable **projection**, not a full template-table row.
- `hse_get_checklist_version_details` returns nested JSON sections and items, not every column from the raw tables.
- `hse_list_equipment_types` also returns a projection with counts/default selection.
- `hse_create_checklist_template` returns template and initial Draft version IDs.
- `hse_create_checklist_version` clones from a generic published/archived version; do not assume it supports editing the imported legacy Draft.
- Some legacy imported data has `created_by` / `published_by` as `null`; model nullability exactly.
- Never assume the generic version number is globally unique.

## 9. UX, language and accessibility

- Keep user workflows **simple and direct**. Show only meaningful actions and concise instructions.
- Prefer a Checklist Library → Checklist Details → Draft Editor → Publish → Assign workflow.
- Do not overwhelm Engineers with raw UUIDs, internal migration names or database diagnostics in normal screens.
- Show distinct Draft, Published, Archived, Active and Inactive states.
- Provide explicit empty, loading, success, validation and failure states.
- Prevent accidental duplicate submissions; disable actions while mutations run.
- Localize all new user-facing strings in both `src/i18n/ar.ts` and `src/i18n/en.ts`.
- Preserve RTL/LTR behavior; display Arabic and English checklist names/text with sensible fallbacks.
- Use semantic inputs and buttons, labels, focus handling, keyboard-accessible actions and meaningful error messages.
- Build responsive layouts consistent with the existing HSE styling; avoid horizontal overflow on mobile.
- Prefer accessible Move Up/Move Down reordering before adopting a heavy drag-and-drop package.
- Reuse existing shared CSS and components; do not introduce a new design system.

## 10. React Query, routing and state management

- Use existing TanStack React Query hooks/caching patterns and `hseKeys` conventions.
- Scope new generic queries to **template UUID** and **version UUID**; never collide with old numeric Chain checklist query keys.
- Invalidate only related caches after successful mutations (list, exact template/version, equipment assignments, eligible checklists).
- Avoid duplicate requests, stale forms after version switching, race conditions and misleading optimistic success states.
- Preserve existing Hash Router and HSE nested routes, including `/#/hse/checklist`.
- Introduce new routes only if the task requires them and place them inside the existing HSE shell and access checks.
- Keep selected version state in the URL when useful; distinguish template IDs from version IDs.
- Do not create a second global state store to solve component-local problems.

## 11. Validation and regression testing

A task is **not complete** merely because files were written. Check behavior proportionate to the change.

### Required standard commands (when dependencies/tooling are available)

```bash
npm run typecheck
npm run build
npm run format:check
npm run test:hse
npm run test:auth
npm run test:browser
```

- If a task touches only types, prioritize typecheck/build/format; still report the status of all requested tests honestly.
- For new logic, add small focused tests using existing test conventions. Avoid unnecessary test frameworks.
- Test happy paths, invalid input, duplicate records, 0-row RLS outcomes, loading/error states and permission denials.
- For checklist operations, test publish/clone/duplicate/reorder and the immutability of Published and imported legacy versions as applicable.
- For changes to authentication, verify anonymous, Engineer and Supervisor cases.
- Regression-test legacy Chain inventory, inspections, signatures/approvals, and Maintenance/QR paths when touched by shared code.
- Test Arabic/English, RTL/LTR, keyboard interactions and responsive layouts when UI is affected.
- Use transactions with `ROLLBACK`, isolated test projects, fixtures or mocks for live-data tests. Avoid leaving test records in production.
- Do not claim E2E, real-user, concurrency or load-test coverage when only a database simulation or static check was performed.
- For failed checks: capture the exact failure, determine whether caused by this change, fix in-scope issues, rerun, and report genuine blockers.

## 12. Git workflow and safe delivery

1. Confirm the correct repository, base branch and clean working tree before editing.
2. Create/use a focused branch such as `feature/hse-<task-description>` from up-to-date `main`; never overwrite other people's work.
3. Make targeted commits with descriptive messages and only relevant files.
4. Do not commit secrets, `.env` credentials, local caches or generated clutter.
5. Do not push directly to `main` unless explicitly requested.
6. Open a PR for review only if instructed or if this is part of the agreed task workflow. Do not merge automatically without authorization.
7. Avoid force-push, destructive branch operations and unrelated formatting changes.
8. If access cannot support writing, deliver the patch and state exactly what was not committed/pushed.
9. Include a short rollback strategy for changes with deployment or data consequences.

## 13. Exact task execution flow

Use this process for **every task prompt**:

**A. Understand**  
Read the task scope and acceptance criteria; inspect current repository code and relevant backend contracts.

**B. Map**  
Identify reused files/components, required edits, any new files with one clear responsibility, dependencies and protected workflows.

**C. Implement**  
Apply only the assigned task. Prefer incremental, reviewable changes over a broad rewrite.

**D. Verify**  
Run targeted checks, typecheck/build/format as relevant, and regression tests. Correct in-scope failures.

**E. Report**  
Provide the actual change list, verification evidence, remaining risks, and a clear GO/NO-GO for the next task.

Do not silently start the next FE task. Unrelated opportunities belong in the report as follow-ups.

## 14. Required final task report template

Every implementation response must include:

1. **Task & status:** ID, Completed / Partial / Blocked.
2. **What changed:** concise behavior summary.
3. **Reused existing code:** names and why.
4. **Files:** modified and new files, each with a one-line responsibility.
5. **Data & backend integration:** actual tables/RPCs called and any verified contract assumptions.
6. **Compatibility & security:** effect on legacy Chain, Maintenance, QR, Engineer/Supervisor access, and historic records.
7. **Validation:** exact commands/tests run and their pass/fail outcomes. Clearly identify tests not run.
8. **Known issues / blockers:** remaining backend dependencies, technical debt or security findings.
9. **Git evidence:** branch, commit hash, push status, PR URL if created. Never invent links or hashes.
10. **Next-task readiness:** GO/NO-GO with a brief reason.

Use factual, concise reporting. Do not claim "production ready" unless actual release criteria are satisfied.

## 15. Release and rollout restrictions

- Treat generic HSE Checklist Management and generic Inspection Execution as **separate releases**.
- Protect legacy inspection history and approval/signature integrity during cutover.
- Do not flip feature flags, redirect existing Chain inspection routes, or deploy a cutover implicitly.
- Require explicit implementation and testing of any new generic inspection write path before activating it.
- Outstanding security warnings (including authenticated callable `SECURITY DEFINER` functions, anonymous QR function review, and leaked-password protection) must be assessed in their own security scope. Do not alter unrelated Maintenance QR access as a side effect.
- Performance is not proven by indexes alone; large-dataset behavior requires representative tests.
- The release assessment must distinguish **implemented**, **tested**, **approved**, and **deployed**.

## 16. How future task prompts should reference this file

Keep future prompts short and specific. Paste a task prompt in this format:

```markdown
Read and follow `AI_AGENT_RULES.md` completely before starting.

# FE-XX — [Task Title]

## Goal
[One paragraph describing the result]

## Scope
- [Required feature/change]
- [Required feature/change]

## Relevant existing code
- [Known files, if helpful — verify current contents]

## Backend dependencies
- [Exact RPC/table contract, if needed]

## Acceptance criteria
- [Observable, testable outcome]
- [Observable, testable outcome]

## Restrictions / special decisions
- [Task-specific exception or rule]

Implement FE-XX only, validate, and use the final report format in `AI_AGENT_RULES.md`.
```

**The permanent rules in this file apply even when a task prompt does not repeat them.**

---

### Maintenance of this rules file

- Update this document only when the owner explicitly approves a lasting change to project-wide rules, or as part of a task that specifically changes the agent agreement.
- Keep task-specific instructions out of this file.
- When backend behavior changes, verify and amend any affected contract notes rather than letting this document become stale.
- If this document conflicts with verified current source code, report the mismatch, preserve safety, and propose a precise update rather than silently ignoring the rule.
