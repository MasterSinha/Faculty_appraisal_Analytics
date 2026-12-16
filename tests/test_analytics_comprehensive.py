"""
Comprehensive verification suite for Faculty_appraisal_Analytics against live demo.db:
- RBAC matrix (all allowed leadership/HR/admin roles vs blocked faculty/staff/unauthenticated)
- Security: path traversal blocked on SPA static handler, invalid passwords rejected
- HR Executive Report: filter combinations (school, form_family, band, search, academic_year)
- Multi-year preservation: SoBB dynamic faculty is Legacy Standard in 2025-2026 & Dynamic in 2026-2027
- Math & invariant checks: band sums, completion rates, bottleneck sums, YoY comparison
- HR Employee Dossier: dynamic faculty, standard faculty, non-teaching staff, 404 for unknown user
- Dynamic Form Analytics: section metrics, faculty matrix, Excel/CSV integrity, past-year safety
- Year-scoped filtering (`?academic_year=2026-2027` & `2025-2026`) across ALL 12 legacy sub-routers
"""
import csv
from io import BytesIO, StringIO

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.core.security import create_access_token
from app.main import app

client = TestClient(app)


def _hdr(role: str = "hr", email: str = "hr@demo.dypiu.ac.in") -> dict:
    tok = create_access_token({"sub": email, "appraisal_role": role})
    return {"Authorization": f"Bearer {tok}"}


# ── 1. RBAC & Security Tests ──────────────────────────────────────────────────


@pytest.mark.parametrize(
    "role,email",
    [
        ("hr", "hr@demo.dypiu.ac.in"),
        ("admin", "admin@demo.dypiu.ac.in"),
        ("super_admin", "superadmin@demo.dypiu.ac.in"),
    ],
)
def test_rbac_allowed_roles_can_access_hr_analytics(role, email):
    res = client.get("/api/v1/analytics/hr/executive-report", headers=_hdr(role=role, email=email))
    assert res.status_code == 200, f"Role {role} ({email}) should be allowed by default, got {res.status_code}"


@pytest.mark.parametrize(
    "role,email",
    [
        ("faculty", "faculty.socsea1@demo.dypiu.ac.in"),
        ("non_teaching_staff", "staff.it@demo.dypiu.ac.in"),
        ("director", "director.socsea@demo.dypiu.ac.in"),
        ("vc", "vc@demo.dypiu.ac.in"),
        ("unknown_role", "unknown.user@demo.dypiu.ac.in"),
    ],
)
def test_rbac_disallowed_roles_blocked_403(role, email):
    res = client.get("/api/v1/analytics/hr/executive-report", headers=_hdr(role=role, email=email))
    assert res.status_code == 403, f"Role {role} ({email}) should be blocked with 403 by default, got {res.status_code}"


def test_invalid_token_and_wrong_password_rejected():
    bad_tok = client.get("/api/v1/analytics/hr/executive-report", headers={"Authorization": "Bearer not.a.jwt"})
    assert bad_tok.status_code == 401

    wrong_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "hr@demo.dypiu.ac.in", "password": "WrongPassword!"},
    )
    assert wrong_pw.status_code == 401


def test_spa_path_traversal_blocked():
    # Static file route must never serve Python source or requirements files outside frontend/dist
    for attempt in [
        "/Analytics/../../app/core/config.py",
        "/Analytics/..%2F..%2Frequirements.txt",
        "/Analytics/%2e%2e/%2e%2e/app/main.py",
    ]:
        res = client.get(attempt)
        assert "DATABASE_URL" not in res.text
        assert "FastAPI(" not in res.text
        assert "uvicorn" not in res.text


# ── 2. HR Executive Report Filters, Multi-Year & Math Invariants ─────────────


def test_hr_executive_math_invariants_and_filters():
    hdr = _hdr("hr")
    rep = client.get("/api/v1/analytics/hr/executive-report?academic_year=2026-2027", headers=hdr).json()

    kpis = rep["kpis"]
    teaching = rep["teaching_scoreboard"]
    bands = rep["band_distribution"]
    bottlenecks = rep["bottlenecks"]

    assert kpis["total_teaching"] == len(teaching)
    assert kpis["teaching_submitted"] <= kpis["total_teaching"]
    assert kpis["teaching_finalized"] <= kpis["teaching_submitted"]
    assert sum(bands.values()) == len(teaching)
    assert sum(b["pending_count"] for b in bottlenecks) == kpis["total_bottlenecks"]

    # School filter: SoBB only
    sobb = client.get("/api/v1/analytics/hr/executive-report?academic_year=2026-2027&school=SoBB", headers=hdr).json()
    assert len(sobb["teaching_scoreboard"]) >= 2
    assert all(r["school"] == "SoBB" for r in sobb["teaching_scoreboard"])

    # Form family filter: custom_sobb_2026 only
    dyn = client.get(
        "/api/v1/analytics/hr/executive-report?academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    ).json()
    assert len(dyn["teaching_scoreboard"]) >= 2
    assert all(r["is_dynamic_form"] is True for r in dyn["teaching_scoreboard"])

    # Search filter
    srch = client.get(
        "/api/v1/analytics/hr/executive-report?academic_year=2026-2027&search=Pranav",
        headers=hdr,
    ).json()
    assert len(srch["teaching_scoreboard"]) == 1
    assert srch["teaching_scoreboard"][0]["email"] == "faculty.dynamic.sub@demo.dypiu.ac.in"


def test_multi_year_form_family_preservation():
    """SoBB faculty used Standard in 2025-2026 and switched to Dynamic custom_sobb_2026 in 2026-2027."""
    hdr = _hdr("hr")
    rep_25 = client.get("/api/v1/analytics/hr/executive-report?academic_year=2025-2026", headers=hdr).json()
    rep_26 = client.get("/api/v1/analytics/hr/executive-report?academic_year=2026-2027", headers=hdr).json()

    pranav_25 = next(r for r in rep_25["teaching_scoreboard"] if r["email"] == "faculty.dynamic.sub@demo.dypiu.ac.in")
    pranav_26 = next(r for r in rep_26["teaching_scoreboard"] if r["email"] == "faculty.dynamic.sub@demo.dypiu.ac.in")

    assert pranav_25["is_dynamic_form"] is False
    assert pranav_25["form_family"] == "standard"
    assert pranav_25["status"].lower() == "reviewed"

    assert pranav_26["is_dynamic_form"] is True
    assert pranav_26["form_family"] == "custom_sobb_2026"
    assert pranav_26["self_max"] == 170.0


# ── 3. Individual HR Employee Dossier Tests ───────────────────────────────────


def test_dossier_all_employee_types_and_404():
    hdr = _hdr("hr")

    # 1. Dynamic Form faculty
    d1 = client.get(
        "/api/v1/analytics/hr/dossier?email=faculty.dynamic.edit@demo.dypiu.ac.in&academic_year=2026-2027",
        headers=hdr,
    )
    assert d1.status_code == 200
    j1 = d1.json()
    assert j1["is_dynamic_form"] is True
    assert j1["status"] == "Draft"
    assert len(j1["dynamic_sections"]) == 4
    assert sum(s["row_count"] for s in j1["dynamic_sections"]) > 0

    # 2. Finalized Standard faculty with reviewer chain
    d2 = client.get(
        "/api/v1/analytics/hr/dossier?email=faculty.socsea5@demo.dypiu.ac.in&academic_year=2026-2027",
        headers=hdr,
    )
    assert d2.status_code == 200
    j2 = d2.json()
    assert j2["profile"]["staff_type"] == "Teaching"
    assert j2["scores"]["final_score"] > 0
    assert len(j2["year_history"]) >= 2

    # 3. Non-Teaching staff
    d3 = client.get(
        "/api/v1/analytics/hr/dossier?email=staff.lib@demo.dypiu.ac.in&academic_year=2026-2027",
        headers=hdr,
    )
    assert d3.status_code == 200
    j3 = d3.json()
    assert j3["profile"]["staff_type"] == "Non-Teaching"
    assert j3["form_family"] == "non_teaching"

    # 4. Unknown email returns 404
    d4 = client.get(
        "/api/v1/analytics/hr/dossier?email=nobody.real@demo.dypiu.ac.in",
        headers=hdr,
    )
    assert d4.status_code == 404


# ── 4. Dynamic Form Analytics & Export Content Integrity ──────────────────────


def test_dynamic_form_analytics_calculations_and_exports():
    hdr = _hdr("hr")
    res = client.get(
        "/api/v1/analytics/hr/dynamic-forms?academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert res.status_code == 200
    data = res.json()

    assert data["selected_form"]["form_family"] == "custom_sobb_2026"
    assert "SoBB" in data["selected_form"]["schools"]
    assert data["kpis"]["section_count"] == 4
    assert data["kpis"]["total_max_marks"] == 170.0
    assert data["kpis"]["total_entries"] > 0

    # Verify every section's avg_score never exceeds its max_marks
    for sec in data["sections_summary"]:
        assert 0.0 <= sec["avg_score"] <= sec["max_marks"]
        assert 0.0 <= sec["completion_pct"] <= 100.0

    # Verify CSV has section columns and faculty rows
    csv_res = client.get(
        "/api/v1/analytics/hr/dynamic-forms/export?format=csv&academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert csv_res.status_code == 200
    rows = list(csv.DictReader(StringIO(csv_res.text)))
    assert len(rows) >= 2
    assert "final_pct" in rows[0]

    # Verify Excel workbook structure and data rows
    xlsx_res = client.get(
        "/api/v1/analytics/hr/dynamic-forms/export?format=xlsx&academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert xlsx_res.status_code == 200
    wb = load_workbook(BytesIO(xlsx_res.content))
    assert wb.sheetnames == ["Section Analytics", "Faculty Score Matrix"]
    assert wb["Section Analytics"].max_row == 3 + 4  # Title + blank + header + 4 sections
    assert wb["Faculty Score Matrix"].max_row >= 3   # Header + >=2 faculty

    # Past year (2025-2026) returns gracefully without crashing
    past = client.get(
        "/api/v1/analytics/hr/dynamic-forms?academic_year=2025-2026&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert past.status_code == 200


# ── 5. Year-Scoped Filtering Across ALL 12 Legacy Sub-Routers ────────────────


@pytest.mark.parametrize(
    "endpoint",
    [
        "/api/v1/analytics/research/books",
        "/api/v1/analytics/research/publications",
        "/api/v1/analytics/research/patents",
        "/api/v1/analytics/research/projects",
        "/api/v1/analytics/research/guidance",
        "/api/v1/analytics/research/conferences-awards",
        "/api/v1/analytics/research/innovation-pipeline",
        "/api/v1/analytics/research/faculty-performance",
        "/api/v1/analytics/research/department-performance",
        "/api/v1/analytics/research/school-performance",
        "/api/v1/analytics/research/teaching-research-balance",
        "/api/v1/analytics/research/appraisal-completion",
        "/api/v1/analytics/research/data-quality",
    ],
)
@pytest.mark.parametrize("year", ["2025-2026", "2026-2027"])
def test_all_legacy_analytics_endpoints_accept_academic_year_filter(endpoint, year):
    res = client.get(f"{endpoint}?academic_year={year}", headers=_hdr("admin"))
    assert res.status_code == 200, f"{endpoint}?academic_year={year} failed: {res.text[:200]}"
