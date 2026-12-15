"""
End-to-end verification of the upgraded HR & Executive Analytics Portal against PBAS demo.db:
1. HR role (`hr@demo.dypiu.ac.in`) authenticates via POST /api/v1/auth/login and receives a valid JWT.
2. Regular faculty (`faculty.socsea1@demo.dypiu.ac.in`) is rejected with 403 Forbidden.
3. Unauthenticated access to /api/v1/analytics/hr/executive-report returns 401.
4. Executive Report accurately returns Teaching (Standard, Creative & Dynamic `custom_sobb_2026`),
   Non-Teaching Staff, YoY progression (2025-2026 vs 2026-2027), Reviewer Bottlenecks, and Non-Submitters.
5. Multi-sheet Excel export (.xlsx) generates a valid 4-sheet workbook readable by openpyxl.
"""
from io import BytesIO
from fastapi.testclient import TestClient
from openpyxl import load_workbook


def test_hr_executive_analytics_end_to_end():
    from app.main import app

    client = TestClient(app)

    # 1. Unauthenticated request blocked with 401
    unauth = client.get("/api/v1/analytics/hr/executive-report")
    assert unauth.status_code == 401

    # 2. Regular faculty rejected with 403
    fac_login = client.post(
        "/api/v1/auth/login",
        json={"email": "faculty.socsea1@demo.dypiu.ac.in", "password": "Demo@1234"},
    )
    assert fac_login.status_code == 403

    # 3. HR user signs in cleanly with email & password
    hr_login = client.post(
        "/api/v1/auth/login",
        json={"email": "hr@demo.dypiu.ac.in", "password": "Demo@1234"},
    )
    assert hr_login.status_code == 200, hr_login.text
    token = hr_login.json()["token"]
    assert hr_login.json()["profile"]["appraisal_role"] == "hr"
    hdr = {"Authorization": f"Bearer {token}"}

    # 4. /auth/me confirms HR session
    me_res = client.get("/api/v1/auth/me", headers=hdr)
    assert me_res.status_code == 200
    assert me_res.json()["appraisal_role"] == "hr"

    # 5. HR Executive Report returns Teaching + Dynamic Forms + Non-Teaching + Bottlenecks + YoY
    rep_res = client.get("/api/v1/analytics/hr/executive-report?academic_year=2026-2027", headers=hdr)
    assert rep_res.status_code == 200, rep_res.text
    rep = rep_res.json()

    assert rep["academic_year"] == "2026-2027"
    assert rep["previous_year"] == "2025-2026"
    assert rep["kpis"]["total_teaching"] >= 13
    assert rep["kpis"]["dynamic_form_count"] >= 2
    assert rep["kpis"]["total_non_teaching"] >= 2
    assert rep["kpis"]["total_bottlenecks"] >= 5
    assert rep["kpis"]["total_non_submitters"] >= 3

    # Verify Dynamic Form (`custom_sobb_2026`) is properly scored with true max=170 & dynamic_parts
    dyn_sub = next(r for r in rep["teaching_scoreboard"] if r["email"] == "faculty.dynamic.sub@demo.dypiu.ac.in")
    assert dyn_sub["is_dynamic_form"] is True
    assert dyn_sub["form_family"] == "custom_sobb_2026"
    assert dyn_sub["self_max"] == 170.0
    assert dyn_sub["self_score"] == 139.0
    assert len(dyn_sub["dynamic_parts"]) == 3
    assert dyn_sub["prev_year_score"] is not None
    assert dyn_sub["yoy_delta"] is not None

    # Verify Non-Teaching staff included
    nt_emails = {r["email"] for r in rep["non_teaching_scoreboard"]}
    assert "staff.it@demo.dypiu.ac.in" in nt_emails
    assert "staff.lib@demo.dypiu.ac.in" in nt_emails

    # 6. Multi-sheet Excel (.xlsx) export produces valid 4-sheet workbook
    xlsx_res = client.get("/api/v1/analytics/hr/export?format=xlsx&academic_year=2026-2027", headers=hdr)
    assert xlsx_res.status_code == 200
    assert "spreadsheetml" in xlsx_res.headers.get("content-type", "")
    wb = load_workbook(BytesIO(xlsx_res.content))
    assert wb.sheetnames == [
        "Executive Summary",
        "Teaching Scoreboard",
        "Non-Teaching Scoreboard",
        "Bottlenecks & Pending",
    ]
    assert wb["Teaching Scoreboard"].max_row >= 14
    assert wb["Non-Teaching Scoreboard"].max_row >= 3

    # 7. CSV export works cleanly
    csv_res = client.get("/api/v1/analytics/hr/export?format=csv&academic_year=2026-2027", headers=hdr)
    assert csv_res.status_code == 200
    assert "faculty.dynamic.sub@demo.dypiu.ac.in" in csv_res.text

    # 8. YoY comparison rollup present
    assert "yoy_comparison" in rep
    assert rep["yoy_comparison"]["comparable_count"] >= 1

    # 9. Individual HR Employee Dossier (Dynamic Faculty, Standard Faculty, and Non-Teaching Staff)
    dyn_dos = client.get(
        "/api/v1/analytics/hr/dossier?email=faculty.dynamic.sub@demo.dypiu.ac.in&academic_year=2026-2027",
        headers=hdr,
    )
    assert dyn_dos.status_code == 200, dyn_dos.text
    dd = dyn_dos.json()
    assert dd["is_dynamic_form"] is True
    assert dd["form_family"] == "custom_sobb_2026"
    assert len(dd["dynamic_sections"]) == 4
    assert len(dd["year_history"]) >= 2

    std_dos = client.get(
        "/api/v1/analytics/hr/dossier?email=faculty.socsea5@demo.dypiu.ac.in&academic_year=2026-2027",
        headers=hdr,
    )
    assert std_dos.status_code == 200, std_dos.text
    sd = std_dos.json()
    assert sd["is_dynamic_form"] is False
    assert len(sd["reviews"]) >= 1

    nt_dos = client.get(
        "/api/v1/analytics/hr/dossier?email=staff.it@demo.dypiu.ac.in&academic_year=2026-2027",
        headers=hdr,
    )
    assert nt_dos.status_code == 200, nt_dos.text
    assert nt_dos.json()["profile"]["staff_type"] == "Non-Teaching"

    # 10. Dedicated Dynamic Form Analytics endpoint & 2-sheet Excel + CSV export
    df_res = client.get(
        "/api/v1/analytics/hr/dynamic-forms?academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert df_res.status_code == 200, df_res.text
    df = df_res.json()
    assert df["selected_form"]["form_family"] == "custom_sobb_2026"
    assert df["kpis"]["section_count"] == 4
    assert df["kpis"]["total_max_marks"] == 170.0
    assert len(df["faculty_matrix"]) >= 2

    df_xlsx = client.get(
        "/api/v1/analytics/hr/dynamic-forms/export?format=xlsx&academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert df_xlsx.status_code == 200
    df_wb = load_workbook(BytesIO(df_xlsx.content))
    assert df_wb.sheetnames == ["Section Analytics", "Faculty Score Matrix"]

    df_csv = client.get(
        "/api/v1/analytics/hr/dynamic-forms/export?format=csv&academic_year=2026-2027&form_family=custom_sobb_2026",
        headers=hdr,
    )
    assert df_csv.status_code == 200
    assert "faculty.dynamic.sub@demo.dypiu.ac.in" in df_csv.text

    # 11. All legacy research/performance/completion endpoints pass on SQLite demo.db
    legacy_endpoints = [
        "/api/v1/analytics/research/dashboard",
        "/api/v1/analytics/research/overview",
        "/api/v1/analytics/research/faculty",
        "/api/v1/analytics/research/trends",
        "/api/v1/analytics/research/funding",
        "/api/v1/analytics/research/filters",
        "/api/v1/analytics/research/departments",
        "/api/v1/analytics/research/insights",
        "/api/v1/analytics/research/data-quality",
        "/api/v1/analytics/research/books",
        "/api/v1/analytics/research/publications",
        "/api/v1/analytics/research/patents",
        "/api/v1/analytics/research/projects",
        "/api/v1/analytics/research/guidance",
        "/api/v1/analytics/research/conferences-awards",
        "/api/v1/analytics/research/innovation-pipeline",
        "/api/v1/analytics/research/faculty-performance",
        "/api/v1/analytics/research/department-performance",
        "/api/v1/analytics/research/school-performance?academic_year=2026-2027",
        "/api/v1/analytics/research/teaching-research-balance",
        "/api/v1/analytics/research/appraisal-completion?academic_year=2026-2027",
        "/api/v1/analytics/research/export?format=csv",
        "/api/v1/analytics/research/export?format=xlsx",
    ]
    for ep in legacy_endpoints:
        r = client.get(ep, headers=hdr)
        assert r.status_code == 200, f"{ep} failed with {r.status_code}: {r.text[:200]}"

    # Verify SoBB (Dynamic Form school) has non-zero activity in School Performance for 2026-2027
    sp = client.get("/api/v1/analytics/research/school-performance?academic_year=2026-2027", headers=hdr).json()
    sobb_row = next((s for s in sp.get("items", []) if s.get("school") == "SoBB"), None)
    assert sobb_row is not None
    assert sobb_row["total_output"] > 0
    assert sobb_row["dynamic_entries"] > 0
