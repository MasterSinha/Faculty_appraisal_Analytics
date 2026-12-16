# AI Agent & Developer Instructions (`Faculty_appraisal_Analytics`)

Read this file BEFORE making any changes to `Faculty_appraisal_Analytics`. This repo is part of the 4-repository **PBAS** ecosystem (`Faculty_appraisal`, `pbas_admin`, `Appraisal-form-2.0`, `Faculty_appraisal_Analytics`).

---

## 1. Non-Negotiable Security & Confidentiality Invariants

1. **Authoritative DB RBAC Always Wins Over JWT Claims (`app/core/security.py`):**
   - Never trust `appraisal_role` or `realm_access.roles` inside a JWT when `faculty_profiles` exists in the DB.
   - Every authenticated request MUST look up the user in `faculty_profiles` (`keycloak_sub` → `email` → `id`), reject inactive accounts (`is_active == False`), and enforce the live `analytics_access_policies` table.
   - `faculty`, `non_teaching_staff`, `staff`, and `reporting_officer` are **permanently blocked** (`PERMANENTLY_BLOCKED_ROLES`). Never allow them access.
   - `super_admin` is **permanently locked ON** so admins can never lock themselves out.
   - *Unit-test compatibility note:* `tests/conftest.py` builds a minimal in-memory SQLite DB with table `faculty` (no `faculty_profiles`). Keep the fallback path in `authorize_analytics_user()` ONLY when `faculty_profiles` does not exist in the DB.

2. **Confidentiality Data Scoping (Anti-IDOR):**
   - `scope == "all"` → University-wide (Teaching + Non-Teaching + Research).
   - `scope == "division"` → Restricted to schools in user's Engineering or Non-Engineering division (checked via `schools.track` + `ENGINEERING_SCHOOLS` / `NON_ENGINEERING_SCHOOLS`).
   - `scope == "school"` → Restricted strictly to user's assigned school (`allowed_schools = [user.school]`).
   - `scope == "department"` → Restricted strictly to user's assigned school + department.
   - **Rule:** Any cross-school filter (`?school=OtherSchool`), cross-school dossier lookup (`/hr/dossier?email=...`), Non-Teaching access by a non-`"all"` user, or cross-school Custom Dashboard preview MUST return **`403 Forbidden`**.
   - **Shared Custom Widgets:** A shared widget created by HR/Admin MUST execute inside the **viewer's** scope at read time, never the creator's scope!

3. **Zero Raw SQL in Custom Dashboard or LLM Endpoints:**
   - Custom Dashboard charts MUST use strictly whitelisted Pydantic models (`app/schemas/custom_analytics.py`: `DATASET_CATALOG`, `CustomChartSpec`).
   - Never execute LLM-generated SQL or dynamically interpolate user-controlled column/table names.
   - CSV exports MUST neutralize spreadsheet formula injection (`=`, `+`, `-`, `@` prefix).

4. **Zero Faculty PII Sent to Local LLM VM:**
   - `/api/v1/analytics/custom/ai-draft-chart` MUST ONLY send `DATASET_CATALOG` metadata, valid school codes, academic years, and the user's prompt to `app/core/llm_client.py` — **NEVER** faculty names, emails, remarks, or individual scores.

5. **Safer Token Handoff (`#token=`):**
   - Always prefer URL hash fragment `#token=<jwt>` (stripped immediately via `window.history.replaceState`) over `?token=<jwt>` so tokens never leak into Nginx/proxy logs.

6. **SPA Path Traversal Protection (`app/main.py`):**
   - Keep `requested_file.is_relative_to(dist_root)` on `/Analytics/{full_path:path}` so static serving can never leak files outside `frontend/dist`.

---

## 2. Database Portability Gotchas (PostgreSQL + SQLite)

We test locally on SQLite (`demo.db`) and deploy on PostgreSQL. Follow these rules to avoid breaking either engine:
- **SQLite UUID Reflection:** `app/models/schema_reflector.py` coerces SQLite `UUID`/`NUMERIC` ID columns to `String()`. Do not remove this coercion.
- **SQLAlchemy 2.x String Casting:** Always use `cast(col, String)` / ANSI `CAST(col AS VARCHAR)` — never PostgreSQL-only `::text` or `DISTINCT ON`.
- **Year Scoping:** Always pass and respect `academic_year` across queries so past-year appraisals (e.g., `2025-2026` built-in forms vs `2026-2027` dynamic forms) never bleed into each other.
- **No Unauthenticated Exports:** Every `.xlsx` and `.csv` export must require `require_analytics_role` and be downloaded via `fetch(..., { headers: Authorization })` + `Blob` in the frontend (never `<a href="/api/...">` without auth headers!).

---

## 3. UI & Frontend Gotchas

- **Modals Must Use React Portals:** The left sidebar is fixed at `z-index: 100`. Any modal (like `ChartBuilderModal.jsx`) MUST render via `createPortal(..., document.body)` with `zIndex >= 1200` so the sidebar never overlaps or clips controls.
- **Keep `frontend/dist` Rebuilt Before Local Uvicorn Tests:** FastAPI serves the compiled bundle from `frontend/dist/` at `/Analytics`. After editing React code, run `npm run build` (`npm.cmd run build` on Windows PowerShell) inside `frontend/`.

---

## 4. Mandatory Pre-Commit Verification Checklist

Before committing or pushing ANY change:
1. Run the **full pytest suite** (116+ tests) with `DATABASE_URL` pointing to `demo.db` and `JWT_SECRET_KEY` set:
   ```powershell
   $env:DATABASE_URL="sqlite:///c:/Users/HEllo/PBAS/Faculty_appraisal/scripts/local_demo/demo.db"
   $env:JWT_SECRET_KEY="local-demo-jwt-secret-key-not-for-production-2026"
   python -m pytest -q
   ```
2. Build the frontend cleanly: `cd frontend; npm.cmd run build`.
3. Never commit `.env`, database files, credentials, or production VM IPs.
