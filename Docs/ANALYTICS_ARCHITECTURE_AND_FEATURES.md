# PBAS Analytics Architecture, Security & Features Guide

This guide explains how `Faculty_appraisal_Analytics` works end-to-end so future maintainers and student developers can extend, debug, or deploy it safely.

---

## 1. High-Level Architecture

`Faculty_appraisal_Analytics` is a **read-heavy analytics microservice** paired with a **single-page React app** served at `/Analytics`:

```
pbas_admin (/panel/) ──[#token=<jwt>]──▶ Faculty_appraisal_Analytics (/Analytics)
                                                │
Keycloak OIDC SSO ────[PKCE / RS256]────────────┤
                                                ▼
                                     FastAPI API (/api/v1/*)
                                       ├── app/core/security.py      (JWKS + HS256 + DB RBAC + Scope)
                                       ├── app/core/llm_client.py    (Pluggable Local LLM VM adapter)
                                       ├── hr_analytics.py           (HR Executive, Dossiers, Dynamic Forms)
                                       ├── custom_analytics.py       (PowerBI-lite Studio & AI Chart Prompt)
                                       └── research routers (12+)    (Publications, Patents, Projects, etc.)
                                                │
                                                ▼
                                    Shared PBAS Database
                          (PostgreSQL in prod / demo.db locally)
                          - faculty_profiles, schools, declarations
                          - appraisal_reviews, appraisal_snapshots
                          - form_section_definitions, custom_section_rows
                          - non_teaching_appraisals
                          - analytics_access_policies  (Migration 044)
                          - custom_analytics_widgets   (Migration 045)
```

---

## 2. Authentication, Dynamic Policy & Data Scoping

### 2.1 Dual Token Support (Local JWT + Keycloak OIDC SSO)
Implemented in `app/core/security.py` (`decode_access_token`):
1. Inspects unverified JWT header `alg`:
   - If asymmetric (`RS256/384/512`, `ES256/384/512`) and `KEYCLOAK_ISSUER_URL` / `KEYCLOAK_JWKS_URI` is configured → verifies signature against cached `PyJWKClient` keys (`auth_provider = "keycloak"`).
   - Otherwise → verifies `HS256` against `JWT_SECRET_KEY` (`auth_provider = "local"`).
2. Frontend (`frontend/src/App.jsx` & `frontend/src/services/ssoService.js`):
   - Checks `#token=` hash fragment first (preferred from `pbas_admin` so tokens never hit Nginx logs), falling back to `?token=`, and immediately cleans the address bar via `history.replaceState`.
   - When `VITE_KEYCLOAK_URL` and `VITE_KEYCLOAK_CLIENT_ID` are configured, displays **"Sign in with DYPIU SSO (Keycloak)"** using OAuth2 Authorization Code + **PKCE (`S256`)**.

### 2.2 Live Super Admin Access Control (`analytics_access_policies`)
- Controlled from `pbas_admin` → **Developer → Security → Analytics Portal Access Control**.
- Enforced on **every** Analytics API call (`app/api/deps.py` → `require_analytics_role`) with zero server restart:
  - **Always ON:** `super_admin` (`scope: all`)
  - **Default ON:** `admin`, `hr` (`scope: all`)
  - **Toggleable (Default OFF):** `vc` (`all`), `registrar` (`all`), `dean` (`division`), `director` (`school`), `hod` (`department`)
  - **Permanently Blocked:** `faculty`, `non_teaching_staff`, `staff`, `reporting_officer`

### 2.3 Confidentiality Scoping Rules
| Scope | Teaching / Research Visibility | Non-Teaching Visibility | Cross-Scope Requests |
|---|---|---|---|
| `all` | All schools & departments | Full access | N/A |
| `division` | Schools matching user's `engineering` or `non_engineering` track | Blocked (`403`) | Blocked (`403`) |
| `school` | Strictly user's assigned `school` | Blocked (`403`) | Blocked (`403`) |
| `department` | Strictly user's assigned `school` + `department` | Blocked (`403`) | Blocked (`403`) |

---

## 3. HR Executive Report & Dynamic Form Analytics

Implemented in `app/repositories/hr_analytics_repository.py` and `app/api/v1/endpoints/hr_analytics.py`:

- **`GET /api/v1/analytics/hr/executive-report`**:
  - Combines Built-in Teaching Forms (Standard/Creative), **Dynamic Forms** (computing true max marks dynamically from `form_section_definitions` and per-part scores from `custom_section_rows` / `appraisal_snapshots`), and **Non-Teaching Staff**.
  - Resolves historical forms accurately by year (e.g., if a school switched to a Dynamic Form in `2026-2027`, its `2025-2026` records remain scored under their historical built-in schema).
  - Computes multi-tier reviewer scores (`HOD`, `Director`, `Dean`, `Registrar`, `VC`), >15% self-vs-reviewer variance alerts, YoY score deltas, SLA pending days, and non-submitters.
- **`GET /api/v1/analytics/hr/dossier?email=...`**: Returns full per-part / per-dynamic-section breakdown, reviewer remarks, uploaded document counts, and multi-year history (strictly anti-IDOR scoped).
- **`GET /api/v1/analytics/hr/export?format=xlsx|csv`**: Generates a styled 4-sheet Excel workbook (`Executive Summary`, `Teaching Scoreboard`, `Non-Teaching Staff`, `Bottlenecks & Non-Submitters`).
- **`GET /api/v1/analytics/hr/dynamic-forms` & `/dynamic-forms/export`**: Dedicated Dynamic Form analytics with section averages, completion rates, proof counts, and Faculty × Section score matrix (2-sheet Excel & CSV).

---

## 4. PowerBI-Lite Custom Analytics Dashboard

Implemented across:
- Schema & Whitelists: `app/schemas/custom_analytics.py`
- Query Engine & CRUD: `app/repositories/custom_analytics_repository.py`
- API Endpoints: `app/api/v1/endpoints/custom_analytics.py`
- UI: `frontend/src/pages/CustomDashboardPage.jsx`, `ChartBuilderModal.jsx`, `CustomWidgetRenderer.jsx`

### 4.1 Declarative JSON Chart Spec
Every saved or AI-generated chart is stored and validated as a declarative JSON object (never raw SQL):

```json
{
  "dataset": "teaching_appraisals",
  "chart_type": "horizontal_bar",
  "group_by": "school",
  "metric": "avg_final_pct",
  "filters": {
    "academic_year": "2026-2027",
    "school": null,
    "department": null,
    "form_family": null,
    "band": null,
    "status": null
  },
  "sort_by": "value_desc",
  "limit": 12
}
```

### 4.2 Datasets, Chart Types & Permissions
- **Datasets:** `teaching_appraisals`, `dynamic_forms`, `non_teaching_appraisals` (`scope == "all"` only), `research_outputs`.
- **Chart Types:** `bar`, `horizontal_bar`, `donut`, `line` (chronological multi-year trends), `kpi`, `table`.
- **Ownership Rules:**
  - `super_admin`, `admin`, `hr`: Can publish `shared` widgets (visible to all authorized Analytics users, automatically scoped to each viewer) and `private` widgets.
  - Other enabled leadership roles (`director`, `dean`, `vc`, `registrar`, `hod`): Can view `shared` widgets (scoped to their own school/division) and create/edit/delete their own `private` widgets, but cannot publish `shared` widgets or edit others' widgets (`403`).

### 4.3 Endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/analytics/custom/metadata` | Scoped datasets, dimensions, metrics, filter options, and 6 Starter Templates |
| `POST` | `/api/v1/analytics/custom/preview` | Live execution of a `CustomChartSpec` without saving |
| `GET` | `/api/v1/analytics/custom/widgets` | List visible widgets with live scoped data (`?academic_year=` optional override) |
| `POST` | `/api/v1/analytics/custom/widgets` | Create & pin a new widget |
| `PUT` | `/api/v1/analytics/custom/widgets/{id}` | Edit widget title, spec, width, or visibility |
| `PUT` | `/api/v1/analytics/custom/widgets/reorder` | Persist card display order |
| `DELETE` | `/api/v1/analytics/custom/widgets/{id}` | Delete a widget |
| `POST` | `/api/v1/analytics/custom/export-csv` | Formula-injection-safe CSV export of any chart |
| `GET` | `/api/v1/analytics/custom/llm-status` | Secret-free Local LLM VM configuration status |
| `POST` | `/api/v1/analytics/custom/ai-draft-chart` | Natural-language prompt → validated `CustomChartSpec` + live scoped preview |

---

## 5. Connecting a Local LLM VM ("Ask AI to Build a Chart")

See the complete server setup guide in `Faculty_appraisal/Docs/LOCAL_LLM_AND_AI_INTEGRATION_GUIDE.md`.

In short: set `LLM_ENABLED=true`, `LLM_PROVIDER` (`openai_compatible`, `ollama`, or `custom_http`), `LLM_BASE_URL`, `LLM_MODEL`, and optional `LLM_API_KEY` in `.env` and restart the container. When `LLM_ENABLED=false`, the prompt bar continues working cleanly in **Smart Local Prompt Mode** using the built-in deterministic parser.
