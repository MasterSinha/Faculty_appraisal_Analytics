import re
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import require_analytics_role
from app.database import get_db
from app.repositories.custom_analytics_repository import CustomAnalyticsRepository
from app.schemas.custom_analytics import (
    CustomChartExportRequest,
    CustomChartSpec,
    CustomWidgetCreate,
    CustomWidgetReorderRequest,
    CustomWidgetUpdate,
)
from app.utils.export_utils import rows_to_csv

router = APIRouter(prefix="/api/v1/analytics/custom", tags=["Custom Analytics Dashboard"])


def _safe_csv_cell(value: object) -> object:
    """Neutralize spreadsheet formula injection (=, +, -, @) in exported CSV cells."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


@router.get("/metadata")
def get_custom_analytics_metadata(
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Return allowed datasets, dimensions, metrics, chart types, scoped filter options & starter templates."""
    repo = CustomAnalyticsRepository(db)
    return repo.get_metadata(user)


@router.post("/preview")
def preview_custom_chart(
    spec: CustomChartSpec,
    academic_year: Optional[str] = Query(None, description="Optional global academic year override"),
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Execute a validated declarative chart spec in real time without saving."""
    repo = CustomAnalyticsRepository(db)
    return repo.execute_spec(spec, user, override_academic_year=academic_year)


@router.get("/widgets")
def list_custom_widgets(
    include_data: bool = Query(True),
    academic_year: Optional[str] = Query(None, description="Optional global academic year override"),
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Return all shared + personal custom widgets visible to the authenticated user (strictly scoped)."""
    repo = CustomAnalyticsRepository(db)
    widgets = repo.list_widgets(
        user,
        include_data=include_data,
        override_academic_year=academic_year,
    )
    return {
        "widgets": widgets,
        "count": len(widgets),
        "access_scope": {
            "scope": str(user.get("scope") or "all").lower(),
            "scope_label": str(user.get("scope_label") or "All University"),
        },
    }


@router.post("/widgets")
def create_custom_widget(
    payload: CustomWidgetCreate,
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Save a new custom graph widget to the dashboard."""
    repo = CustomAnalyticsRepository(db)
    return repo.create_widget(payload, user)


@router.put("/widgets/reorder")
def reorder_custom_widgets(
    payload: CustomWidgetReorderRequest,
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Persist custom dashboard widget display order."""
    repo = CustomAnalyticsRepository(db)
    return repo.reorder_widgets(payload.ordered_ids, user)


@router.put("/widgets/{widget_id}")
def update_custom_widget(
    widget_id: str,
    payload: CustomWidgetUpdate,
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Update a saved custom graph widget (creator or Admin/Super Admin only)."""
    repo = CustomAnalyticsRepository(db)
    return repo.update_widget(widget_id, payload, user)


@router.delete("/widgets/{widget_id}")
def delete_custom_widget(
    widget_id: str,
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Delete a saved custom graph widget (creator or Admin/Super Admin only)."""
    repo = CustomAnalyticsRepository(db)
    return repo.delete_widget(widget_id, user)


@router.post("/export-csv")
def export_custom_chart_csv(
    payload: CustomChartExportRequest,
    academic_year: Optional[str] = Query(None),
    user: dict = Depends(require_analytics_role),
    db: Session = Depends(get_db),
):
    """Export any custom chart's aggregated series to CSV (formula-injection protected & scoped)."""
    repo = CustomAnalyticsRepository(db)
    result = repo.execute_spec(payload.spec, user, override_academic_year=academic_year)

    metric_col = result.get("metric_label") or payload.spec.metric
    csv_rows = [
        {
            payload.spec.group_by: _safe_csv_cell(row["label"]),
            metric_col: row["value"],
            "records": row["count"],
            "unit": result.get("unit") or "count",
            "academic_year": result.get("academic_year") or "",
        }
        for row in (result.get("series") or [])
    ]
    slug = re.sub(r"[^A-Za-z0-9_-]+", "_", payload.title or "custom_chart").strip("_") or "custom_chart"
    return Response(
        content=rows_to_csv(csv_rows),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=PBAS_{slug[:60]}.csv"},
    )
