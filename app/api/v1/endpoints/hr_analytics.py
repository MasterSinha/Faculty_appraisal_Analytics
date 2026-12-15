from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import require_analytics_role
from app.database import get_db
from app.repositories.hr_analytics_repository import HrAnalyticsRepository
from app.utils.export_utils import build_dynamic_form_excel_workbook, build_hr_excel_workbook, rows_to_csv

router = APIRouter(prefix="/api/v1/analytics/hr", tags=["HR Executive Analytics"])


@router.get("/executive-report")
def get_hr_executive_report(
    academic_year: Optional[str] = Query(None),
    school: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    form_family: Optional[str] = Query(None),
    band: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    _: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """
    Comprehensive HR Executive Report combining Teaching Faculty (Standard, Creative & Dynamic Forms),
    Non-Teaching Staff, Multi-Tier Reviewer Scoreboards, Variance Flags, YoY Progression, and SLA Bottlenecks.
    """
    repo = HrAnalyticsRepository(db)
    return repo.get_executive_report({
        "academic_year": academic_year,
        "school": school,
        "department": department,
        "form_family": form_family,
        "band": band,
        "search": search,
    })


@router.get("/export")
def export_hr_executive_report(
    format: Literal["xlsx", "csv"] = Query("xlsx"),
    academic_year: Optional[str] = Query(None),
    school: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    form_family: Optional[str] = Query(None),
    band: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    _: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Export HR Executive Report as a 4-sheet styled Excel workbook (.xlsx) or flat CSV."""
    repo = HrAnalyticsRepository(db)
    report = repo.get_executive_report({
        "academic_year": academic_year,
        "school": school,
        "department": department,
        "form_family": form_family,
        "band": band,
        "search": search,
    })
    yr_slug = (report.get("academic_year") or "all").replace("/", "-")
    if format == "xlsx":
        content = build_hr_excel_workbook(report)
        return Response(
            content=content,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename=PBAS_HR_Executive_Report_{yr_slug}.xlsx"},
        )

    csv_rows = [
        {
            "employee_id": r["employee_id"],
            "full_name": r["full_name"],
            "email": r["email"],
            "school": r["school"],
            "department": r["department"],
            "designation": r["designation"],
            "form_type": "Dynamic" if r["is_dynamic_form"] else "Built-in",
            "form_label": r["form_label"],
            "status": r["status"],
            "self_score": r["self_score"],
            "self_max": r["self_max"],
            "hod_score": r["hod_score"],
            "director_score": r["director_score"],
            "dean_score": r["dean_score"],
            "registrar_score": r["registrar_score"],
            "vc_score": r["vc_score"],
            "final_score": r["final_score"],
            "final_pct": r["final_pct"],
            "performance_band": r["band"],
            "variance": r["variance"],
            "prev_year_score": r["prev_year_score"],
            "yoy_delta": r["yoy_delta"],
            "days_pending": r["days_pending"],
        }
        for r in report.get("teaching_scoreboard", [])
    ]
    return Response(
        content=rows_to_csv(csv_rows),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=PBAS_HR_Scoreboard_{yr_slug}.csv"},
    )


@router.get("/dossier")
def get_employee_hr_dossier(
    email: str = Query(..., description="Faculty or non-teaching staff email"),
    academic_year: Optional[str] = Query(None),
    _: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Individual HR appraisal dossier with Part/Dynamic Section breakdown, reviewer remarks & YoY history."""
    repo = HrAnalyticsRepository(db)
    dossier = repo.get_employee_dossier(email=email, academic_year=academic_year)
    if not dossier:
        raise HTTPException(status_code=404, detail="Employee appraisal profile not found.")
    return dossier


@router.get("/dynamic-forms")
def get_dynamic_forms_analytics(
    academic_year: Optional[str] = Query(None),
    form_family: Optional[str] = Query(None),
    _: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Dedicated Dynamic Form Builder analytics: section-by-section scores, completion rates & faculty matrix."""
    repo = HrAnalyticsRepository(db)
    return repo.get_dynamic_forms_report(academic_year=academic_year, form_family=form_family)


@router.get("/dynamic-forms/export")
def export_dynamic_forms_analytics(
    format: Literal["xlsx", "csv"] = Query("xlsx"),
    academic_year: Optional[str] = Query(None),
    form_family: Optional[str] = Query(None),
    _: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Export Dynamic Form section analytics & faculty score matrix as Excel (.xlsx) or CSV."""
    repo = HrAnalyticsRepository(db)
    report = repo.get_dynamic_forms_report(academic_year=academic_year, form_family=form_family)
    sel = report.get("selected_form") or {}
    slug = (sel.get("form_family") or "dynamic_form").replace("/", "-")
    yr = (report.get("academic_year") or "all").replace("/", "-")
    if format == "xlsx":
        content = build_dynamic_form_excel_workbook(report)
        return Response(
            content=content,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename=PBAS_DynamicForm_{slug}_{yr}.xlsx"},
        )
    sections = report.get("sections_summary") or []
    csv_rows = []
    for r in report.get("faculty_matrix") or []:
        row = {
            "employee_id": r["employee_id"],
            "full_name": r["full_name"],
            "email": r["email"],
            "school": r["school"],
            "department": r["department"],
            "status": r["status"],
        }
        sc_map = r.get("section_scores") or {}
        for s in sections:
            row[s["code"]] = sc_map.get(s["code"], 0)
        row["total_entries"] = r["total_rows"]
        row["proof_count"] = r["proof_count"]
        row["self_score"] = r["self_score"]
        row["self_max"] = r["self_max"]
        row["final_score"] = r["final_score"]
        row["final_pct"] = r["final_pct"]
        csv_rows.append(row)
    return Response(
        content=rows_to_csv(csv_rows),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=PBAS_DynamicForm_{slug}_{yr}.csv"},
    )
