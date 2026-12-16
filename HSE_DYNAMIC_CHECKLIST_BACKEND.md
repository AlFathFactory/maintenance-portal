# HSE Dynamic Checklist — Backend Contract (BE-01–BE-18)

**Project:** factory-maintenance (`dkdzhndvnzgrsvwgdihp`)

**Updated:** 2026-12-02

## Architecture and source of truth

- New generic tables: `public.hse_checklist_templates`, `public.hse_checklist_template_versions`, `public.hse_checklist_sections`, `public.hse_checklist_items`, `public.hse_equipment_types`, and `public.hse_equipment_type_checklists`.
- Existing Chain Sling source tables remain authoritative for legacy inspections: `hse_chain_checklist_versions`, `hse_chain_checklist_sections`, `hse_chain_checklist_items`, `hse_chain_inspections`, `hse_chain_inspection_results`, `hse_chain_inspection_comments`, `hse_inspection_signatures`.
- `hse_checklist_template_versions.legacy_chain_version` maps imported Chain V1 and V2; imported content retains original legacy section and item UUIDs and is read-only even for imported V2 Draft.
- Physical equipment inventory for Steel Wire and Webbing Slings is **not** implemented. Registered types are configuration only.
- No automatic cutover to generic inspection creation is implemented. Existing Chain inspection creation and approval must not be replaced without separate integration and regression testing.

## Configuration data model

| Table | Key and relationships | Role |
|---|---|---|
| `hse_checklist_templates` | `id`, unique case-insensitive `code` | checklist identity and active state |
| `hse_checklist_template_versions` | `id`, `template_id`, unique `(template_id, version_number)`; `legacy_chain_version` | independent Draft/Published/Archived versions |
| `hse_checklist_sections` | `id`, `version_id`; unique `(version_id, sort_order)` | bilingual versioned sections |
| `hse_checklist_items` | `id`, `(version_id, section_id)` FK; unique `(section_id, sort_order)` | checkpoints and optional Arabic text |
| `hse_equipment_types` | `id`, unique stable `code` | type definitions |
| `hse_equipment_type_checklists` | `(equipment_type_id, checklist_template_id)` unique; partial unique active default per type | many-to-many assignment and default |

## Current frontend-facing read API (BE-18)

All three new read functions are `SECURITY INVOKER`, callable by `authenticated` only, and also check active HSE Engineer/Supervisor membership. They rely on table RLS for row filtering.

### `hse_list_checklist_templates`

`public.hse_list_checklist_templates(p_search text DEFAULT NULL, p_active boolean DEFAULT NULL, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)`

- Output columns: `template_id`, `code`, `name_en`, `name_ar`, `description_en`, `description_ar`, `is_active`, `latest_version`, `published_version`, `draft_version`, `section_count`, `point_count`, `total_count`.
- Sorted deterministically by English name, then UUID.
- Case-insensitive substring search across code, Arabic and English names.
- Page-size limit 1–100, offset 0–1,000,000; invalid inputs raise SQLSTATE `22023`.
- Counts reflect currently Published version where present, otherwise current Draft. They are not lifetime totals.
- `total_count` is supplied with every returned row; for an empty/out-of-range page, there is no row to carry this value. The frontend should handle this separately, e.g. by resetting pagination or adding an independent count query later.

### `hse_get_checklist_version_details`

`public.hse_get_checklist_version_details(p_version_id uuid) RETURNS jsonb`

JSON object fields: `template_id`, `template_code`, `name_en`, `name_ar`, `version_id`, `version_number`, `state`, `is_active`, `legacy_chain_version`, `sections`. `sections` is ordered by `sort_order,id`; nested `items` are also ordered. Missing version raises `P0002`.

### `hse_list_equipment_types`

`public.hse_list_equipment_types(p_active boolean DEFAULT NULL)`

Output: `type_id`, `code`, `name_en`, `name_ar`, `is_active`, `active_checklist_count`, `default_checklist_template_id`. Counts include only active checklist assignments with active templates and a Published version.

## Existing RPC contracts available to frontend

| RPC | Signature | Usage |
|---|---|---|
| `hse_create_checklist_template` | `(p_code text, p_name_en text, p_name_ar text, p_description_en text DEFAULT NULL, p_description_ar text DEFAULT NULL)` | creates template and V1 Draft atomically |
| `hse_create_checklist_version` | `(p_template_id uuid, p_source_version_id uuid)` | clone version as Draft |
| `hse_duplicate_checklist` | `(p_source_version_id uuid, p_new_name_en text, p_new_name_ar text, p_new_code text)` | independent copy as V1 Draft |
| `hse_publish_checklist_version` | `(p_version_id uuid)` | publish and archive previous version |
| `hse_reorder_checklist_sections` | `(p_version_id uuid, p_ordered_section_ids uuid[])` | atomic exact-set Draft ordering |
| `hse_reorder_checklist_items` | `(p_section_id uuid, p_ordered_item_ids uuid[])` | atomic exact-set checkpoint ordering |
| `hse_assign_checklist_to_equipment_type` | `(p_equipment_type_id uuid, p_checklist_template_id uuid, p_set_default boolean DEFAULT false)` | assign/reactivate |
| `hse_set_default_checklist_assignment` | `(p_assignment_id uuid)` | one default per type |
| `hse_deactivate_checklist_assignment` | `(p_assignment_id uuid)` | soft-deactivate |
| `hse_get_eligible_checklists` | `(p_equipment_type_id uuid)` | active assigned Published versions |
| `hse_validate_checklist_selection` | `(p_equipment_type_id uuid, p_checklist_template_id uuid, p_version_id uuid)` | verify exact selection |

## Authorization and lifecycle

- RLS enabled on all exposed generic tables. Engineer can manage Draft configuration; Supervisor is read-only. Reads require active HSE membership.
- Direct `INSERT`, `UPDATE`, `DELETE` on generic version table are not available to `authenticated`; version lifecycle uses guarded RPCs.
- Privileged mutation RPCs use `SECURITY DEFINER` with explicit server-side HSE Engineer checks. Security Advisor reports these as review-required. Do not treat a membership check alone as a substitute for a full security audit.
- Imported legacy copies cannot be edited or republished. Physical historical data stays in the original Chain tables.
- Retiring templates or types automatically disables linked active assignments. It does not delete historical inspections.

## Error contract

- `42501` — caller lacks membership/permissions.
- `22023` — invalid arguments/pagination/reordering IDs.
- `23505` — violated uniqueness (codes, versions, one active default, ordering).
- `23514` — invalid state, incomplete checklist, protected content.
- `P0002` — missing requested version/assignment where defined.
- PostgreSQL foreign-key error `23503` for cross-version or missing relational references.
- A protected row may be invisible to UPDATE due to RLS, resulting in **zero affected rows**, not necessarily an exception; frontend must verify row count/returned row.

## Pending frontend and integration work

1. Integrate Read RPCs with the Checklist Library and Editor; provide query-cache keys scoped by template and version UUID.
2. Add UI for create, duplicate, version clone, publish, reorder, active state, and equipment assignment.
3. Establish generic inspection creation with a persisted exact Published version UUID and immutable checklist snapshot, after reviewing Chain cutover.
4. End-to-end authenticated browser QA and concurrency/large-volume performance tests.
5. Security review of `SECURITY DEFINER` functions, plus existing Maintenance QR policy findings; do **not** change Maintenance behavior in this checklist feature.

**Release status for complete dynamic HSE inspection workflow:** NO-GO pending E2E, frontend integration, cutover and security review.
