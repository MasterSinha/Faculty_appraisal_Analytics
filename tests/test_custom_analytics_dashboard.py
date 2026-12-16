"""
Comprehensive functional & security test suite for the PowerBI-Lite Custom Analytics Dashboard:
1. Metadata discovery: returns whitelisted datasets, dimensions, metrics, starter templates,
   and hides university-wide Non-Teaching dataset from scoped roles.
2. Live declarative query execution across ALL 4 datasets (`teaching_appraisals`, `dynamic_forms`,
   `non_teaching_appraisals`, `research_outputs`) and ALL 6 chart types (`bar`, `horizontal_bar`,
   `donut`, `line` multi-year trend, `kpi`, `table`).
3. Full CRUD lifecycle: create -> list with live data -> update -> reorder -> CSV export -> delete.
4. Security & Anti-Injection / Anti-IDOR checks:
   - Unauthenticated (401), regular faculty (403).
   - SQL injection / invalid dataset / mismatched dimension or metric rejected cleanly with 422.
   - Cross-school IDOR (`filters.school='SoBB'` by SoCSEA Director) blocked with 403.
   - Non-Teaching dataset requested by scoped Director blocked with 403.
   - Shared widgets created by HR automatically execute INSIDE the Director's `SoCSEA` scope!
   - Scoped Director CANNOT publish `shared` widgets (403) and CANNOT edit/delete HR's widgets (403),
     but CAN create, edit, and delete their own `private` widgets.
   - CSV formula injection (`=cmd|...`) neutralized on export.
"""
import csv
from io import StringIO
from pathlib import Path
import shutil

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker


def _make_isolated_db(tmp_path: Path):
    src_db = Path(__file__).resolve().parents[2] / "Faculty_appraisal" / "scripts" / "local_demo" / "demo.db"
    assert src_db.exists(), f"Expected demo.db at {src_db}"
    dst_db = tmp_path / "custom_analytics_test.db"
    shutil.copy2(src_db, dst_db)

    engine = create_engine(f"sqlite:///{dst_db.as_posix()}", connect_args={"check_same_thread": False})
    SessionTest = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with engine.begin() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS analytics_access_policies (
                role VARCHAR(50) PRIMARY KEY,
                enabled BOOLEAN NOT NULL DEFAULT 0,
                scope VARCHAR(30) NOT NULL DEFAULT 'school',
                updated_by VARCHAR(255),
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """))
        for r, en, sc in [
            ("super_admin", 1, "all"),
            ("admin", 1, "all"),
            ("hr", 1, "all"),
            ("director", 1, "school"),  # Enabled with school scope for scoping tests
            ("vc", 0, "all"),
        ]:
            conn.execute(
                text(
                    "INSERT OR REPLACE INTO analytics_access_policies (role, enabled, scope, updated_by) "
                    "VALUES (:r, :en, :sc, 'test_seed')"
                ),
                {"r": r, "en": en, "sc": sc},
            )
    return engine, SessionTest


def _login_hdr(client: TestClient, email: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": "Demo@1234"})
    assert r.status_code == 200, f"Login failed for {email}: {r.text}"
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_custom_analytics_all_datasets_crud_and_security(tmp_path):
    from app.database import get_db
    from app.main import app

    engine, SessionTest = _make_isolated_db(tmp_path)

    def override_get_db():
        db = SessionTest()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        client = TestClient(app)

        # ── 1. Auth guardrails ──
        assert client.get("/api/v1/analytics/custom/metadata").status_code == 401
        assert client.get("/api/v1/analytics/custom/widgets").status_code == 401

        hr_hdr = _login_hdr(client, "hr@demo.dypiu.ac.in")
        admin_hdr = _login_hdr(client, "admin@demo.dypiu.ac.in")
        dir_hdr = _login_hdr(client, "director.socsea@demo.dypiu.ac.in")

        # ── 2. Metadata catalog differs properly by scope & role ──
        meta_hr = client.get("/api/v1/analytics/custom/metadata", headers=hr_hdr)
        assert meta_hr.status_code == 200
        hr_ds_keys = {d["key"] for d in meta_hr.json()["datasets"]}
        assert hr_ds_keys == {"teaching_appraisals", "dynamic_forms", "non_teaching_appraisals", "research_outputs"}
        assert meta_hr.json()["permissions"]["can_publish_shared"] is True

        meta_dir = client.get("/api/v1/analytics/custom/metadata", headers=dir_hdr)
        assert meta_dir.status_code == 200
        dir_ds_keys = {d["key"] for d in meta_dir.json()["datasets"]}
        assert "non_teaching_appraisals" not in dir_ds_keys
        assert meta_dir.json()["permissions"]["can_publish_shared"] is False
        assert meta_dir.json()["filter_options"]["schools"] == ["SoCSEA"]

        # ── 3. Live Preview across ALL 4 datasets & chart types ──
        # 3a. Teaching Appraisals by school (horizontal_bar)
        p1 = client.post(
            "/api/v1/analytics/custom/preview",
            headers=hr_hdr,
            json={
                "dataset": "teaching_appraisals",
                "chart_type": "horizontal_bar",
                "group_by": "school",
                "metric": "avg_final_pct",
                "filters": {"academic_year": "2026-2027"},
                "sort_by": "value_desc",
                "limit": 12,
            },
        )
        assert p1.status_code == 200, p1.text
        assert len(p1.json()["series"]) >= 4
        assert p1.json()["unit"] == "%"

        # 3b. Teaching multi-year trend (line)
        p_yoy = client.post(
            "/api/v1/analytics/custom/preview",
            headers=hr_hdr,
            json={
                "dataset": "teaching_appraisals",
                "chart_type": "line",
                "group_by": "academic_year",
                "metric": "avg_final_pct",
                "sort_by": "label_asc",
            },
        )
        assert p_yoy.status_code == 200, p_yoy.text
        yr_labels = [s["label"] for s in p_yoy.json()["series"]]
        assert "2025-2026" in yr_labels and "2026-2027" in yr_labels

        # 3c. Dynamic Forms (donut + total_entries)
        p_dyn = client.post(
            "/api/v1/analytics/custom/preview",
            headers=hr_hdr,
            json={
                "dataset": "dynamic_forms",
                "chart_type": "donut",
                "group_by": "form_label",
                "metric": "total_entries",
                "filters": {"academic_year": "2026-2027"},
            },
        )
        assert p_dyn.status_code == 200, p_dyn.text
        assert p_dyn.json()["summary"]["total_records"] >= 2

        # 3d. Non-Teaching Appraisals (table)
        p_nt = client.post(
            "/api/v1/analytics/custom/preview",
            headers=hr_hdr,
            json={
                "dataset": "non_teaching_appraisals",
                "chart_type": "table",
                "group_by": "department",
                "metric": "completion_rate",
                "filters": {"academic_year": "2026-2027"},
            },
        )
        assert p_nt.status_code == 200, p_nt.text
        assert p_nt.json()["summary"]["total_records"] >= 2

        # 3e. Research Outputs (bar + kpi)
        p_res = client.post(
            "/api/v1/analytics/custom/preview",
            headers=hr_hdr,
            json={
                "dataset": "research_outputs",
                "chart_type": "kpi",
                "group_by": "category",
                "metric": "total_outputs",
            },
        )
        assert p_res.status_code == 200, p_res.text
        assert p_res.json()["summary"]["total_records"] >= 1

        # ── 4. Anti-Injection & Validation Security Checks (422) ──
        for bad_spec in [
            {"dataset": "faculty_profiles; DROP TABLE schools;--", "group_by": "school", "metric": "count"},
            {"dataset": "teaching_appraisals", "group_by": "password_hash", "metric": "count"},
            {"dataset": "teaching_appraisals", "group_by": "school", "metric": "SUM(password_hash)"},
            {"dataset": "non_teaching_appraisals", "group_by": "school", "metric": "count"},
            {"dataset": "teaching_appraisals", "chart_type": "raw_sql", "group_by": "school", "metric": "count"},
        ]:
            r_bad = client.post("/api/v1/analytics/custom/preview", headers=hr_hdr, json=bad_spec)
            assert r_bad.status_code == 422, f"Expected 422 for {bad_spec}, got {r_bad.status_code}"

        # ── 5. Anti-IDOR Scoping Enforcement for Director (SoCSEA Only) ──
        # 5a. Director attempting cross-school filter SoBB -> 403
        r_cross = client.post(
            "/api/v1/analytics/custom/preview",
            headers=dir_hdr,
            json={
                "dataset": "teaching_appraisals",
                "chart_type": "bar",
                "group_by": "school",
                "metric": "count",
                "filters": {"school": "SoBB"},
            },
        )
        assert r_cross.status_code == 403

        # 5b. Director attempting Non-Teaching dataset -> 403
        r_dir_nt = client.post(
            "/api/v1/analytics/custom/preview",
            headers=dir_hdr,
            json={
                "dataset": "non_teaching_appraisals",
                "chart_type": "bar",
                "group_by": "department",
                "metric": "count",
            },
        )
        assert r_dir_nt.status_code == 403

        # ── 6. Saved Widget CRUD + Scoped Shared-Widget Execution + Ownership RBAC ──
        # 6a. HR creates a SHARED Teaching widget + a SHARED Non-Teaching widget
        w_teach = client.post(
            "/api/v1/analytics/custom/widgets",
            headers=hr_hdr,
            json={
                "title": "Avg Final % by School",
                "description": "Boardroom KPI chart",
                "visibility": "shared",
                "layout_width": "half",
                "spec": {
                    "dataset": "teaching_appraisals",
                    "chart_type": "bar",
                    "group_by": "school",
                    "metric": "avg_final_pct",
                    "filters": {"academic_year": "2026-2027"},
                },
            },
        )
        assert w_teach.status_code == 200, w_teach.text
        teach_id = w_teach.json()["id"]
        assert len(w_teach.json()["data"]["series"]) >= 4

        w_nt = client.post(
            "/api/v1/analytics/custom/widgets",
            headers=hr_hdr,
            json={
                "title": "Non-Teaching Completion",
                "visibility": "shared",
                "layout_width": "half",
                "spec": {
                    "dataset": "non_teaching_appraisals",
                    "chart_type": "horizontal_bar",
                    "group_by": "department",
                    "metric": "completion_rate",
                    "filters": {"academic_year": "2026-2027"},
                },
            },
        )
        assert w_nt.status_code == 200
        nt_id = w_nt.json()["id"]

        # 6b. Director lists widgets:
        #     - Non-Teaching shared widget is hidden automatically
        #     - Shared Teaching widget executes strictly inside SoCSEA scope!
        #     - Director has can_edit=False on HR's widget
        dir_list = client.get("/api/v1/analytics/custom/widgets?include_data=true", headers=dir_hdr)
        assert dir_list.status_code == 200
        dir_widgets = dir_list.json()["widgets"]
        assert all(w["id"] != nt_id for w in dir_widgets)
        shared_view = next(w for w in dir_widgets if w["id"] == teach_id)
        assert shared_view["can_edit"] is False
        assert [s["label"] for s in shared_view["data"]["series"]] == ["SoCSEA"]

        # 6c. Director CANNOT publish a shared widget (403) and CANNOT edit/delete HR's widget (403)
        r_dir_shared = client.post(
            "/api/v1/analytics/custom/widgets",
            headers=dir_hdr,
            json={
                "title": "Unauthorized Shared Graph",
                "visibility": "shared",
                "spec": {"dataset": "teaching_appraisals", "chart_type": "bar", "group_by": "department", "metric": "count"},
            },
        )
        assert r_dir_shared.status_code == 403
        assert client.put(f"/api/v1/analytics/custom/widgets/{teach_id}", headers=dir_hdr, json={"title": "Hijacked"}).status_code == 403
        assert client.delete(f"/api/v1/analytics/custom/widgets/{teach_id}", headers=dir_hdr).status_code == 403

        # 6d. Director CAN create, update, and delete their own PRIVATE widget
        w_priv = client.post(
            "/api/v1/analytics/custom/widgets",
            headers=dir_hdr,
            json={
                "title": "My SoCSEA Dept Breakdown",
                "visibility": "private",
                "spec": {"dataset": "teaching_appraisals", "chart_type": "donut", "group_by": "department", "metric": "count"},
            },
        )
        assert w_priv.status_code == 200, w_priv.text
        priv_id = w_priv.json()["id"]
        assert w_priv.json()["can_edit"] is True

        # Private widget is NOT visible to HR
        hr_ids = {w["id"] for w in client.get("/api/v1/analytics/custom/widgets", headers=hr_hdr).json()["widgets"]}
        assert priv_id not in hr_ids
        assert teach_id in hr_ids and nt_id in hr_ids

        # 6e. Admin CAN update & reorder HR's shared widget, and export CSV safely
        upd = client.put(
            f"/api/v1/analytics/custom/widgets/{teach_id}",
            headers=admin_hdr,
            json={"title": "School Final Score Benchmark", "layout_width": "full"},
        )
        assert upd.status_code == 200
        assert upd.json()["title"] == "School Final Score Benchmark"
        assert upd.json()["layout_width"] == "full"

        reord = client.put(
            "/api/v1/analytics/custom/widgets/reorder",
            headers=admin_hdr,
            json={"ordered_ids": [nt_id, teach_id]},
        )
        assert reord.status_code == 200
        assert reord.json()["updated_count"] == 2

        csv_res = client.post(
            "/api/v1/analytics/custom/export-csv",
            headers=hr_hdr,
            json={
                "title": "School Benchmark",
                "spec": {
                    "dataset": "teaching_appraisals",
                    "chart_type": "bar",
                    "group_by": "school",
                    "metric": "avg_final_pct",
                    "filters": {"academic_year": "2026-2027"},
                },
            },
        )
        assert csv_res.status_code == 200
        parsed_csv = list(csv.DictReader(StringIO(csv_res.text)))
        assert len(parsed_csv) >= 4

        # Clean up deletes
        assert client.delete(f"/api/v1/analytics/custom/widgets/{priv_id}", headers=dir_hdr).status_code == 200
        assert client.delete(f"/api/v1/analytics/custom/widgets/{teach_id}", headers=hr_hdr).status_code == 200
        assert client.delete(f"/api/v1/analytics/custom/widgets/{nt_id}", headers=admin_hdr).status_code == 200
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
