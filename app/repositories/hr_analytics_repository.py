import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.schema_reflector import SchemaReflector

TEACHING_ROLES = {"faculty", "hod", "director", "dean", "center_head"}
NON_TEACHING_ROLES = {"non_teaching_staff", "staff", "reporting_officer", "registrar"}
FINALIZED_STATUSES = {"reviewed", "vc approved", "vc reviewed", "completed"}


def _safe_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def _parse_json(val: Any) -> Any:
    if isinstance(val, (dict, list)):
        return val
    if isinstance(val, str):
        s = val.strip()
        if s.startswith("{") or s.startswith("["):
            try:
                return json.loads(s)
            except Exception:
                return None
    return None


def _parse_dt(val: Any) -> Optional[datetime]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=timezone.utc)
    if isinstance(val, str):
        try:
            dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except Exception:
            return None
    return None


def _days_since(dt: Optional[datetime]) -> int:
    if not dt:
        return 0
    now = datetime.now(timezone.utc)
    delta = now - dt
    return max(0, delta.days)


def _performance_band(pct: Optional[float], status: str) -> str:
    st = (status or "").strip().lower()
    if not st or st in ("pending", "draft", "not submitted"):
        return "Pending"
    if pct is None or pct <= 0:
        return "Pending"
    if pct >= 85.0:
        return "Outstanding"
    if pct >= 70.0:
        return "Exceeds Expectations"
    if pct >= 55.0:
        return "Meets Expectations"
    return "Needs Improvement"


class HrAnalyticsRepository:
    """
    Unified HR & Executive Appraisal Analytics repository supporting:
    - Built-in Standard & Creative appraisals
    - Dynamic Form Builder (`form_section_definitions` + `custom_section_rows` + `appraisal_snapshots`)
    - Non-Teaching Staff (`non_teaching_appraisals` + `nt_workflow_instances`)
    - Multi-tier Reviewer Scoreboards, Variance Flags, Performance Bands, YoY Progression, and SLA Bottlenecks
    Works cleanly on BOTH PostgreSQL and SQLite.
    """

    def __init__(self, db: Session):
        self.db = db
        self.reflector = SchemaReflector(db)

    def _table(self, *candidates: str) -> Optional[str]:
        return self.reflector.resolve_table_name(list(candidates))

    def _rows(self, table_name: Optional[str]) -> List[Dict[str, Any]]:
        if not table_name:
            return []
        return [dict(r) for r in self.db.execute(text(f'SELECT * FROM "{table_name}"')).mappings().all()]

    def get_executive_report(self, filters: Dict[str, Any]) -> Dict[str, Any]:
        t_users = self._table("faculty_profiles", "users")
        t_schools = self._table("schools")
        t_configs = self._table("appraisal_config", "appraisal_configs")
        t_decls = self._table("declarations")
        t_revs = self._table("appraisal_reviews")
        t_snaps = self._table("appraisal_snapshots")
        t_fsd = self._table("form_section_definitions")
        t_csr = self._table("custom_section_rows")
        t_nt = self._table("non_teaching_appraisals")

        users_raw = self._rows(t_users)
        schools_raw = self._rows(t_schools)
        configs_raw = self._rows(t_configs)
        decls_raw = self._rows(t_decls)
        revs_raw = self._rows(t_revs)
        snaps_raw = self._rows(t_snaps)
        fsd_raw = self._rows(t_fsd)
        csr_raw = self._rows(t_csr)
        nt_raw = self._rows(t_nt)

        # 1. Resolve available academic years & selected year / previous year
        year_set = set()
        open_year = None
        for c in configs_raw:
            yr = c.get("academic_year")
            if yr:
                year_set.add(str(yr))
                if c.get("is_open"):
                    open_year = str(yr)
        for d in decls_raw:
            if d.get("academic_year"):
                year_set.add(str(d["academic_year"]))
        for n in nt_raw:
            if n.get("academic_year"):
                year_set.add(str(n["academic_year"]))

        available_years = sorted(year_set, reverse=True)
        requested_year = (filters.get("academic_year") or "").strip()
        if requested_year and requested_year.lower() != "all" and requested_year in year_set:
            selected_year = requested_year
        elif open_year:
            selected_year = open_year
        elif available_years:
            selected_year = available_years[0]
        else:
            selected_year = ""

        # Identify previous year for Year-over-Year (YoY) comparison
        prev_year = None
        if selected_year in available_years:
            idx = available_years.index(selected_year)
            if idx + 1 < len(available_years):
                prev_year = available_years[idx + 1]

        # 2. Index Schools & Dynamic Form Section Definitions
        schools_by_code: Dict[str, Dict[str, Any]] = {}
        for s in schools_raw:
            code = str(s.get("code") or "").strip()
            if code:
                schools_by_code[code.lower()] = s

        fsd_by_family: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        family_labels: Dict[str, str] = {}
        for sec in fsd_raw:
            if sec.get("active") is False:
                continue
            fam = str(sec.get("form_family") or "").strip()
            if not fam:
                continue
            fsd_by_family[fam].append(sec)
            if sec.get("family_label") and fam not in family_labels:
                family_labels[fam] = str(sec["family_label"])

        # Index snapshots, declarations, reviews, custom rows by (email, year)
        decl_map: Dict[tuple[str, str], Dict[str, Any]] = {}
        for d in decls_raw:
            em = str(d.get("faculty_email") or "").strip().lower()
            yr = str(d.get("academic_year") or "").strip()
            if em and yr:
                decl_map[(em, yr)] = d

        snap_map: Dict[tuple[str, str], Dict[str, Any]] = {}
        for sn in snaps_raw:
            em = str(sn.get("faculty_email") or "").strip().lower()
            yr = str(sn.get("academic_year") or "").strip()
            if em and yr:
                snap_map[(em, yr)] = _parse_json(sn.get("payload")) or {}

        rev_map: Dict[tuple[str, str], Dict[str, Dict[str, Any]]] = defaultdict(dict)
        for rv in revs_raw:
            em = str(rv.get("faculty_email") or "").strip().lower()
            yr = str(rv.get("academic_year") or "").strip()
            role = str(rv.get("reviewer_role") or "").strip().lower()
            if em and yr and role:
                rev_map[(em, yr)][role] = rv

        csr_map: Dict[tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
        for cr in csr_raw:
            em = str(cr.get("faculty_email") or "").strip().lower()
            yr = str(cr.get("academic_year") or "").strip()
            if em and yr:
                csr_map[(em, yr)].append(cr)

        nt_map: Dict[tuple[str, str], Dict[str, Any]] = {}
        for n in nt_raw:
            em = str(n.get("staff_email") or "").strip().lower()
            yr = str(n.get("academic_year") or "").strip()
            if em and yr:
                nt_map[(em, yr)] = n

        # Filter criteria
        f_school = (filters.get("school") or "").strip().lower()
        f_dept = (filters.get("department") or "").strip().lower()
        f_form = (filters.get("form_family") or "").strip().lower()
        f_band = (filters.get("band") or "").strip().lower()
        f_search = (filters.get("search") or "").strip().lower()

        def _compute_faculty_final_score(email: str, yr: str) -> Optional[float]:
            revs = rev_map.get((email, yr), {})
            for r_role in ("vc", "dean", "director", "center_head", "hod"):
                if r_role in revs and revs[r_role].get("total_score") is not None:
                    sc = _safe_float(revs[r_role].get("total_score"))
                    if sc > 0:
                        return round(sc, 2)
            decl = decl_map.get((email, yr))
            if decl and decl.get("grand_total") is not None:
                sc = _safe_float(decl.get("grand_total"))
                if sc > 0:
                    return round(sc, 2)
            return None

        # 3. Build Teaching Master Scoreboard & Non-Teaching Scoreboard
        teaching_rows: List[Dict[str, Any]] = []
        non_teaching_rows: List[Dict[str, Any]] = []
        non_submitters: List[Dict[str, Any]] = []
        bottleneck_groups: Dict[tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
        school_rollup: Dict[str, Dict[str, Any]] = {}
        form_rollup: Dict[str, Dict[str, Any]] = {}
        band_counts = {
            "Outstanding": 0,
            "Exceeds Expectations": 0,
            "Meets Expectations": 0,
            "Needs Improvement": 0,
            "Pending": 0,
        }

        all_schools_opts = sorted({str(u.get("school") or "").strip() for u in users_raw if u.get("school") and str(u.get("school")).lower() not in ("administration", "engineering", "non_engineering")})
        all_depts_opts = sorted({str(u.get("department") or "").strip() for u in users_raw if u.get("department")})

        for u in users_raw:
            if u.get("is_active") is False:
                continue
            email = str(u.get("email") or "").strip().lower()
            if not email:
                continue
            role = str(u.get("appraisal_role") or "").strip().lower()
            full_name = str(u.get("full_name") or email)
            emp_id = str(u.get("employee_id") or "")
            school = str(u.get("school") or "")
            dept = str(u.get("department") or "")
            desig = str(u.get("designation") or "")

            # Skip pure admin/vc/hr accounts from appraisee scoreboards
            if role in ("admin", "super_admin", "hr", "vc"):
                continue

            # Apply common school/dept/search filters
            if f_school and f_school != "all" and school.lower() != f_school:
                continue
            if f_dept and f_dept != "all" and dept.lower() != f_dept:
                continue
            if f_search and f_search not in f"{full_name} {email} {emp_id} {school} {dept} {desig}".lower():
                continue

            # ── NON-TEACHING STAFF ──
            if role in NON_TEACHING_ROLES:
                nt_cur = nt_map.get((email, selected_year))
                nt_prev = nt_map.get((email, prev_year)) if prev_year else None
                nt_status = str(nt_cur.get("status") or "Not Submitted") if nt_cur else "Not Submitted"
                self_t = _safe_float(nt_cur.get("self_total")) if nt_cur else 0.0
                ro_t = _safe_float(nt_cur.get("ro_total")) if nt_cur else 0.0
                reg_t = _safe_float(nt_cur.get("registrar_total")) if nt_cur else 0.0
                vc_t = _safe_float(nt_cur.get("vc_total")) if nt_cur else 0.0
                final_nt = vc_t or reg_t or ro_t or self_t
                prev_nt = None
                if nt_prev:
                    prev_nt = _safe_float(nt_prev.get("vc_total")) or _safe_float(nt_prev.get("registrar_total")) or _safe_float(nt_prev.get("self_total")) or None
                yoy_nt = round(final_nt - prev_nt, 2) if (prev_nt is not None and final_nt > 0) else None
                sub_dt = _parse_dt(nt_cur.get("submitted_at")) if nt_cur else None
                wait_days = _days_since(sub_dt) if (nt_cur and nt_status.lower() not in FINALIZED_STATUSES and nt_status.lower() != "draft") else 0

                nt_row = {
                    "email": email,
                    "full_name": full_name,
                    "employee_id": emp_id,
                    "role": role,
                    "designation": desig,
                    "department": dept or "Administration",
                    "status": nt_status,
                    "self_total": round(self_t, 2),
                    "ro_total": round(ro_t, 2),
                    "registrar_total": round(reg_t, 2),
                    "vc_total": round(vc_t, 2),
                    "final_score": round(final_nt, 2),
                    "prev_year_score": round(prev_nt, 2) if prev_nt is not None else None,
                    "yoy_delta": yoy_nt,
                    "submitted_at": sub_dt.isoformat() if sub_dt else None,
                    "days_pending": wait_days,
                }
                non_teaching_rows.append(nt_row)

                if nt_status.lower() in ("not submitted", "draft"):
                    non_submitters.append({
                        "email": email, "full_name": full_name, "school": "Non-Teaching",
                        "department": dept or "Administration", "role": role,
                        "status": nt_status, "form_label": "Non-Teaching Appraisal",
                    })
                elif nt_status.lower() not in FINALIZED_STATUSES:
                    bottleneck_groups[(nt_status, "Non-Teaching")].append({
                        "email": email, "full_name": full_name, "days_waiting": wait_days, "staff_type": "Non-Teaching",
                    })
                continue

            # ── TEACHING FACULTY / HOD / DIRECTOR / DEAN / CENTER HEAD ──
            if role != "faculty":
                # Leadership accounts (hod/director/dean/center_head) are included in scoreboard ONLY if they have a declaration/snapshot for this year
                if (email, selected_year) not in decl_map and (email, selected_year) not in snap_map:
                    continue

            sch_obj = schools_by_code.get(school.lower())
            decl = decl_map.get((email, selected_year))
            snap = snap_map.get((email, selected_year), {})
            snap_form = snap.get("form") if isinstance(snap.get("form"), dict) else {}
            snap_totals = snap.get("totals") if isinstance(snap.get("totals"), dict) else {}
            revs = rev_map.get((email, selected_year), {})
            crows = csr_map.get((email, selected_year), [])

            # Resolve effective form family (respects legacy 2025-2026 preservation!)
            snap_fam = snap.get("form_family") or snap_form.get("form_family") or snap_totals.get("form_family")
            if snap_fam:
                form_family = str(snap_fam).strip()
            elif selected_year == "2025-2026":
                form_family = "creative" if (sch_obj and sch_obj.get("default_form") == "creative") else "standard"
            elif sch_obj and sch_obj.get("default_form"):
                form_family = str(sch_obj["default_form"]).strip()
            else:
                form_family = "standard"

            dyn_secs = [s for s in fsd_by_family.get(form_family, []) if not s.get("storage_table")]
            is_dynamic = bool(form_family not in ("standard", "creative") and (form_family.startswith("custom_") or dyn_secs))
            form_label = (
                family_labels.get(form_family)
                or (sch_obj.get("form_label") if (sch_obj and sch_obj.get("default_form") == form_family and sch_obj.get("form_label")) else None)
                or ("Creative Appraisal" if form_family == "creative" else ("Standard Appraisal" if form_family == "standard" else form_family))
            )

            if f_form and f_form != "all" and form_family.lower() != f_form:
                continue

            # Dynamic parts & true max score
            dynamic_parts: List[Dict[str, Any]] = []
            if is_dynamic:
                if isinstance(snap_totals.get("partTotals"), list) and snap_totals["partTotals"]:
                    dynamic_parts = snap_totals["partTotals"]
                elif dyn_secs:
                    p_agg: Dict[str, Dict[str, Any]] = {}
                    sec_part_map = {str(s.get("code")): str(s.get("part") or "Part A") for s in dyn_secs}
                    for s in dyn_secs:
                        pname = str(s.get("part") or "Part A")
                        if pname not in p_agg:
                            p_agg[pname] = {"part": pname, "score": 0.0, "max": 0.0, "registrar_part": bool(s.get("registrar_part"))}
                        p_agg[pname]["max"] += _safe_float(s.get("max_marks"))
                    for cr in crows:
                        pname = sec_part_map.get(str(cr.get("section_code")), "Custom")
                        if pname in p_agg:
                            p_agg[pname]["score"] = round(p_agg[pname]["score"] + _safe_float(cr.get("score")), 2)
                    dynamic_parts = list(p_agg.values())

                self_max = _safe_float(snap_totals.get("grandMax")) or sum(_safe_float(p.get("max")) for p in dynamic_parts) or 100.0
            elif form_family == "creative":
                self_max = 500.0
            else:
                # Standard appraisal practical self max (Part A 180 + Part B 150 + Part C 20 + Part D 20 -> normalize cleanly against 370 or 575 if grand_total > 370)
                self_max = 370.0

            status = str(decl.get("status")) if decl and decl.get("status") else ("Draft" if snap else "Not Submitted")
            part_d_status = str(decl.get("part_d_status") or "pending") if decl else "pending"

            self_score = _safe_float(decl.get("grand_total")) if decl else _safe_float(snap_totals.get("grandTotal"))
            if self_score > self_max and not is_dynamic:
                self_max = 575.0

            hod_score = _safe_float(revs["hod"].get("total_score")) if "hod" in revs else None
            ctr_score = _safe_float(revs["center_head"].get("total_score")) if "center_head" in revs else None
            dir_score = _safe_float(revs["director"].get("total_score")) if "director" in revs else None
            dean_score = _safe_float(revs["dean"].get("total_score")) if "dean" in revs else None
            reg_score = _safe_float(revs["registrar"].get("part_d_score") or revs["registrar"].get("total_score")) if "registrar" in revs else None
            vc_score = _safe_float(revs["vc"].get("total_score")) if "vc" in revs else None

            latest_rev = next((v for v in (vc_score, dean_score, dir_score, ctr_score, hod_score) if v is not None and v > 0), None)
            final_score = latest_rev if latest_rev is not None else self_score
            self_pct = round(min(100.0, (self_score / self_max) * 100.0), 1) if (self_max > 0 and self_score > 0) else 0.0
            final_pct = round(min(100.0, (final_score / self_max) * 100.0), 1) if (self_max > 0 and final_score > 0) else 0.0

            variance = round(self_score - latest_rev, 2) if (latest_rev is not None and self_score > 0) else None
            variance_flag = bool(variance is not None and abs(self_pct - final_pct) >= 15.0)

            band = _performance_band(final_pct, status)
            if f_band and f_band != "all" and band.lower() != f_band:
                continue

            prev_score = _compute_faculty_final_score(email, prev_year) if prev_year else None
            yoy_delta = round(final_score - prev_score, 2) if (prev_score is not None and final_score > 0) else None

            sub_dt = _parse_dt(decl.get("submitted_at")) if decl else None
            wait_days = _days_since(sub_dt) if (decl and status.lower() not in FINALIZED_STATUSES and status.lower() != "draft") else 0

            row = {
                "email": email,
                "full_name": full_name,
                "employee_id": emp_id,
                "school": school or "Unassigned",
                "department": dept or "—",
                "designation": desig or "Faculty",
                "role": role,
                "form_family": form_family,
                "form_label": form_label,
                "is_dynamic_form": is_dynamic,
                "dynamic_parts": dynamic_parts,
                "status": status,
                "part_d_status": part_d_status,
                "self_score": round(self_score, 2),
                "self_max": round(self_max, 1),
                "self_pct": self_pct,
                "hod_score": round(hod_score, 2) if hod_score is not None else None,
                "center_head_score": round(ctr_score, 2) if ctr_score is not None else None,
                "director_score": round(dir_score, 2) if dir_score is not None else None,
                "dean_score": round(dean_score, 2) if dean_score is not None else None,
                "registrar_score": round(reg_score, 2) if reg_score is not None else None,
                "vc_score": round(vc_score, 2) if vc_score is not None else None,
                "final_score": round(final_score, 2),
                "final_pct": final_pct,
                "variance": variance,
                "variance_flag": variance_flag,
                "band": band,
                "prev_year_score": prev_score,
                "yoy_delta": yoy_delta,
                "submitted_at": sub_dt.isoformat() if sub_dt else None,
                "days_pending": wait_days,
            }
            teaching_rows.append(row)
            band_counts[band] = band_counts.get(band, 0) + 1

            # School rollup
            sc_key = school or "Unassigned"
            if sc_key not in school_rollup:
                school_rollup[sc_key] = {
                    "school": sc_key,
                    "form_label": form_label,
                    "is_dynamic_form": is_dynamic,
                    "total_faculty": 0,
                    "submitted": 0,
                    "finalized": 0,
                    "_self_sum": 0.0, "_self_n": 0,
                    "_final_sum": 0.0, "_final_n": 0,
                    "_pct_sum": 0.0, "_pct_n": 0,
                }
            sr = school_rollup[sc_key]
            sr["total_faculty"] += 1
            if decl:
                sr["submitted"] += 1
                if status.lower() in FINALIZED_STATUSES:
                    sr["finalized"] += 1
                if self_score > 0:
                    sr["_self_sum"] += self_score
                    sr["_self_n"] += 1
                if final_score > 0:
                    sr["_final_sum"] += final_score
                    sr["_final_n"] += 1
                if final_pct > 0:
                    sr["_pct_sum"] += final_pct
                    sr["_pct_n"] += 1

            # Form family rollup
            if form_family not in form_rollup:
                form_rollup[form_family] = {
                    "form_family": form_family,
                    "label": form_label,
                    "is_custom": is_dynamic,
                    "schools": set(),
                    "total_faculty": 0,
                    "submitted": 0,
                    "finalized": 0,
                    "_score_sum": 0.0, "_score_n": 0,
                    "_pct_sum": 0.0, "_pct_n": 0,
                }
            fr = form_rollup[form_family]
            if school:
                fr["schools"].add(school)
            fr["total_faculty"] += 1
            if decl:
                fr["submitted"] += 1
                if status.lower() in FINALIZED_STATUSES:
                    fr["finalized"] += 1
                if final_score > 0:
                    fr["_score_sum"] += final_score
                    fr["_score_n"] += 1
                if final_pct > 0:
                    fr["_pct_sum"] += final_pct
                    fr["_pct_n"] += 1

            # Non-submitters & reviewer bottlenecks
            if not decl:
                non_submitters.append({
                    "email": email, "full_name": full_name, "school": sc_key,
                    "department": dept or "—", "role": role,
                    "status": status, "form_label": form_label,
                })
            elif status.lower() not in FINALIZED_STATUSES:
                bottleneck_groups[(status, sc_key)].append({
                    "email": email, "full_name": full_name, "days_waiting": wait_days, "staff_type": "Teaching",
                })

        # Finalize school & form rollups
        schools_summary = []
        for sr in school_rollup.values():
            sn = sr.pop("_self_n"); ss = sr.pop("_self_sum")
            fn = sr.pop("_final_n"); fs = sr.pop("_final_sum")
            pn = sr.pop("_pct_n"); ps = sr.pop("_pct_sum")
            sr["completion_rate"] = round((sr["submitted"] / sr["total_faculty"]) * 100.0, 1) if sr["total_faculty"] else 0.0
            sr["avg_self_score"] = round(ss / sn, 1) if sn else 0.0
            sr["avg_final_score"] = round(fs / fn, 1) if fn else 0.0
            sr["avg_final_pct"] = round(ps / pn, 1) if pn else 0.0
            schools_summary.append(sr)
        schools_summary.sort(key=lambda x: (-x["completion_rate"], x["school"]))

        forms_summary = []
        for fr in form_rollup.values():
            sn = fr.pop("_score_n"); ss = fr.pop("_score_sum")
            pn = fr.pop("_pct_n"); ps = fr.pop("_pct_sum")
            fr["schools"] = sorted(fr["schools"])
            fr["avg_score"] = round(ss / sn, 1) if sn else 0.0
            fr["avg_pct"] = round(ps / pn, 1) if pn else 0.0
            forms_summary.append(fr)
        forms_summary.sort(key=lambda x: (0 if x["is_custom"] else 1, -x["submitted"], x["label"]))

        bottlenecks = []
        for (stage, sch), people in bottleneck_groups.items():
            waits = [p["days_waiting"] for p in people]
            oldest = max(people, key=lambda p: p["days_waiting"])
            bottlenecks.append({
                "stage": stage,
                "school": sch,
                "pending_count": len(people),
                "avg_days_waiting": round(sum(waits) / len(waits), 1) if waits else 0.0,
                "max_days_waiting": max(waits) if waits else 0,
                "oldest_member": oldest["full_name"],
                "members": people,
            })
        bottlenecks.sort(key=lambda b: (-b["pending_count"], -b["max_days_waiting"]))

        teaching_rows.sort(key=lambda r: (-r["final_pct"], -r["final_score"], r["full_name"]))
        non_teaching_rows.sort(key=lambda r: (-r["final_score"], r["full_name"]))

        t_submitted = sum(1 for r in teaching_rows if r["status"].lower() not in ("not submitted", "draft"))
        t_finalized = sum(1 for r in teaching_rows if r["status"].lower() in FINALIZED_STATUSES)
        t_pcts = [r["final_pct"] for r in teaching_rows if r["final_pct"] > 0]
        nt_submitted = sum(1 for r in non_teaching_rows if r["status"].lower() not in ("not submitted", "draft"))
        nt_finalized = sum(1 for r in non_teaching_rows if r["status"].lower() in FINALIZED_STATUSES)

        kpis = {
            "total_teaching": len(teaching_rows),
            "teaching_submitted": t_submitted,
            "teaching_finalized": t_finalized,
            "teaching_completion_pct": round((t_submitted / len(teaching_rows)) * 100.0, 1) if teaching_rows else 0.0,
            "avg_teaching_pct": round(sum(t_pcts) / len(t_pcts), 1) if t_pcts else 0.0,
            "dynamic_form_count": sum(1 for r in teaching_rows if r["is_dynamic_form"]),
            "dynamic_form_submitted": sum(1 for r in teaching_rows if r["is_dynamic_form"] and r["status"].lower() not in ("not submitted", "draft")),
            "variance_alerts": sum(1 for r in teaching_rows if r["variance_flag"]),
            "total_non_teaching": len(non_teaching_rows),
            "non_teaching_submitted": nt_submitted,
            "non_teaching_finalized": nt_finalized,
            "total_bottlenecks": sum(b["pending_count"] for b in bottlenecks),
            "total_non_submitters": len(non_submitters),
        }

        return {
            "academic_year": selected_year,
            "previous_year": prev_year,
            "available_years": available_years,
            "filter_options": {
                "schools": all_schools_opts,
                "departments": all_depts_opts,
                "form_families": [{"value": f["form_family"], "label": f["label"], "is_custom": f["is_custom"]} for f in forms_summary],
                "bands": list(band_counts.keys()),
            },
            "kpis": kpis,
            "band_distribution": band_counts,
            "schools_summary": schools_summary,
            "forms_summary": forms_summary,
            "teaching_scoreboard": teaching_rows,
            "non_teaching_scoreboard": non_teaching_rows,
            "bottlenecks": bottlenecks,
            "non_submitters": non_submitters,
        }
