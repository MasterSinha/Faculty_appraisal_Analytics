import csv
from io import BytesIO, StringIO
from typing import Any, Dict, Iterable, Mapping

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill


def rows_to_csv(rows: Iterable[Mapping[str, object]]) -> bytes:
    rows = list(rows)
    output = StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["message"]
    writer = csv.DictWriter(output, fieldnames=fieldnames)
    writer.writeheader()
    if rows:
        writer.writerows(rows)
    else:
        writer.writerow({"message": "No records found"})
    return output.getvalue().encode("utf-8")


def rows_to_xlsx(rows: Iterable[Mapping[str, object]]) -> bytes:
    rows = list(rows)
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Research Analytics"
    fieldnames = list(rows[0].keys()) if rows else ["message"]
    sheet.append(fieldnames)
    if rows:
        for row in rows:
            sheet.append([row.get(field) for field in fieldnames])
    else:
        sheet.append(["No records found"])

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def _style_sheet(ws, header_row_idx: int = 1):
    header_fill = PatternFill(start_color="0F2942", end_color="0F2942", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=10)
    for cell in ws[header_row_idx]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.freeze_panes = ws.cell(row=header_row_idx + 1, column=1)
    for col in ws.columns:
        max_len = 0
        col_letter = col[0].column_letter
        for cell in col:
            val = "" if cell.value is None else str(cell.value)
            if len(val) > max_len:
                max_len = len(val)
        ws.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 46)


def build_hr_excel_workbook(report: Dict[str, Any]) -> bytes:
    """
    Build a polished 4-sheet HR Executive Appraisal Excel Workbook:
      1. Executive Summary (KPIs, Schools Rollup, Dynamic Form Usage, Bands)
      2. Teaching Scoreboard (Self -> HOD -> Director -> Dean -> Registrar -> VC, %, Band, Variance, YoY, Dynamic Parts)
      3. Non-Teaching Scoreboard (Self -> RO -> Registrar -> VC, Status, YoY)
      4. Bottlenecks & Pending (Waiting queues + Non-Submitters)
    """
    wb = Workbook()
    yr = report.get("academic_year") or "All"
    prev_yr = report.get("previous_year") or "N/A"
    kpis = report.get("kpis") or {}

    # ── Sheet 1: Executive Summary ──
    ws1 = wb.active
    ws1.title = "Executive Summary"
    ws1.append([f"PBAS HR Executive Appraisal Report — Academic Year {yr} (Comparison Year: {prev_yr})"])
    ws1["A1"].font = Font(bold=True, size=13, color="0F2942")
    ws1.append([])
    ws1.append(["Metric", "Value"])
    for label, val in [
        ("Total Teaching Faculty", kpis.get("total_teaching", 0)),
        ("Teaching Submitted", kpis.get("teaching_submitted", 0)),
        ("Teaching Finalized (VC Approved)", kpis.get("teaching_finalized", 0)),
        ("Teaching Completion Rate (%)", kpis.get("teaching_completion_pct", 0)),
        ("Average Teaching Final Score (%)", kpis.get("avg_teaching_pct", 0)),
        ("Dynamic Form Appraisals (Submitted / Total)", f"{kpis.get('dynamic_form_submitted', 0)} / {kpis.get('dynamic_form_count', 0)}"),
        ("High Score Variance Flags (>=15% gap)", kpis.get("variance_alerts", 0)),
        ("Total Non-Teaching Staff", kpis.get("total_non_teaching", 0)),
        ("Non-Teaching Submitted", kpis.get("non_teaching_submitted", 0)),
        ("Non-Teaching Finalized", kpis.get("non_teaching_finalized", 0)),
        ("Pending Reviewer Bottlenecks", kpis.get("total_bottlenecks", 0)),
        ("Not Yet Submitted (Teaching + NT)", kpis.get("total_non_submitters", 0)),
    ]:
        ws1.append([label, val])
    _style_sheet(ws1, header_row_idx=3)

    ws1.append([])
    ws1.append(["School", "Assigned Form", "Dynamic?", "Total Faculty", "Submitted", "Finalized", "Completion %", "Avg Self", "Avg Final", "Avg %"])
    sch_hdr_row = ws1.max_row
    for s in report.get("schools_summary", []):
        ws1.append([
            s["school"], s["form_label"], "Yes" if s["is_dynamic_form"] else "No",
            s["total_faculty"], s["submitted"], s["finalized"],
            s["completion_rate"], s["avg_self_score"], s["avg_final_score"], s["avg_final_pct"],
        ])
    _style_sheet(ws1, header_row_idx=sch_hdr_row)

    # ── Sheet 2: Teaching Scoreboard ──
    ws2 = wb.create_sheet("Teaching Scoreboard")
    ws2.append([
        "Employee ID", "Faculty Name", "Email", "School", "Department", "Designation",
        "Form Type", "Form Family", "Status", "Part D Status",
        "Self Score", "Max Marks", "Self %",
        "HOD", "Center Head", "Director", "Dean", "Registrar (Part D)", "VC",
        "Final Score", "Final %", "Performance Band", "Self-vs-Reviewer Variance", "Variance Alert",
        f"Prev Year ({prev_yr})", "YoY Delta", "Days Pending", "Dynamic Parts Breakdown",
    ])
    for r in report.get("teaching_scoreboard", []):
        dyn_str = " | ".join(
            f"{p.get('part')}: {p.get('score', 0)}/{p.get('max', 0)}"
            for p in (r.get("dynamic_parts") or [])
        )
        ws2.append([
            r["employee_id"], r["full_name"], r["email"], r["school"], r["department"], r["designation"],
            "Dynamic" if r["is_dynamic_form"] else "Built-in", r["form_label"], r["status"], r["part_d_status"],
            r["self_score"], r["self_max"], r["self_pct"],
            r["hod_score"], r["center_head_score"], r["director_score"], r["dean_score"], r["registrar_score"], r["vc_score"],
            r["final_score"], r["final_pct"], r["band"], r["variance"], "YES" if r["variance_flag"] else "No",
            r["prev_year_score"], r["yoy_delta"], r["days_pending"], dyn_str,
        ])
    _style_sheet(ws2, header_row_idx=1)

    # ── Sheet 3: Non-Teaching Scoreboard ──
    ws3 = wb.create_sheet("Non-Teaching Scoreboard")
    ws3.append([
        "Employee ID", "Staff Name", "Email", "Department", "Designation", "Role", "Status",
        "Self Score", "RO Score", "Registrar Score", "VC Score", "Final Score",
        f"Prev Year ({prev_yr})", "YoY Delta", "Days Pending",
    ])
    for r in report.get("non_teaching_scoreboard", []):
        ws3.append([
            r["employee_id"], r["full_name"], r["email"], r["department"], r["designation"], r["role"], r["status"],
            r["self_total"], r["ro_total"], r["registrar_total"], r["vc_total"], r["final_score"],
            r["prev_year_score"], r["yoy_delta"], r["days_pending"],
        ])
    _style_sheet(ws3, header_row_idx=1)

    # ── Sheet 4: Bottlenecks & Non-Submitters ──
    ws4 = wb.create_sheet("Bottlenecks & Pending")
    ws4.append(["Pending Stage", "School / Group", "Pending Count", "Avg Days Waiting", "Max Days Waiting", "Oldest Pending Member"])
    for b in report.get("bottlenecks", []):
        ws4.append([b["stage"], b["school"], b["pending_count"], b["avg_days_waiting"], b["max_days_waiting"], b["oldest_member"]])
    _style_sheet(ws4, header_row_idx=1)

    ws4.append([])
    ws4.append(["Non-Submitter Name", "Email", "School / Track", "Department", "Role", "Current Status", "Form"])
    ns_hdr = ws4.max_row
    for ns in report.get("non_submitters", []):
        ws4.append([ns["full_name"], ns["email"], ns["school"], ns["department"], ns["role"], ns["status"], ns["form_label"]])
    _style_sheet(ws4, header_row_idx=ns_hdr)

    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def build_dynamic_form_excel_workbook(report: Dict[str, Any]) -> bytes:
    """Build a 2-sheet Excel pack for Dynamic Form Builder analytics."""
    wb = Workbook()
    sel = report.get("selected_form") or {}
    yr = report.get("academic_year") or "All"
    sections = report.get("sections_summary") or []
    matrix = report.get("faculty_matrix") or []

    ws1 = wb.active
    ws1.title = "Section Analytics"
    ws1.append([f"Dynamic Form Analytics — {sel.get('label', 'N/A')} (AY {yr})"])
    ws1["A1"].font = Font(bold=True, size=13, color="0F2942")
    ws1.append([])
    ws1.append([
        "Part", "Section Code", "Section Title", "Field Type", "Registrar Only",
        "Max Marks", "Faculty Filled", "Completion %", "Total Entries", "Avg Score", "Max Score Seen", "Avg %",
    ])
    for s in sections:
        ws1.append([
            s["part"], s["code"], s["title"], s["field_type"], "Yes" if s["registrar_part"] else "No",
            s["max_marks"], s["faculty_filled"], s["completion_pct"], s["total_rows"],
            s["avg_score"], s["max_score_seen"], s["avg_pct"],
        ])
    _style_sheet(ws1, header_row_idx=3)

    ws2 = wb.create_sheet("Faculty Score Matrix")
    sec_headers = [f"{s['title']} (/{s['max_marks']})" for s in sections]
    ws2.append([
        "Employee ID", "Faculty Name", "Email", "School", "Department", "Status",
        *sec_headers,
        "Total Entries", "Proof Files", "Self Score", "Max Marks", "Final Score", "Final %",
    ])
    for r in matrix:
        sc_map = r.get("section_scores") or {}
        ws2.append([
            r["employee_id"], r["full_name"], r["email"], r["school"], r["department"], r["status"],
            *[sc_map.get(s["code"], 0) for s in sections],
            r["total_rows"], r["proof_count"], r["self_score"], r["self_max"], r["final_score"], r["final_pct"],
        ])
    _style_sheet(ws2, header_row_idx=1)

    out = BytesIO()
    wb.save(out)
    return out.getvalue()
