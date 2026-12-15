from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator, model_validator

DatasetType = Literal[
    "teaching_appraisals",
    "dynamic_forms",
    "non_teaching_appraisals",
    "research_outputs",
]

ChartType = Literal[
    "bar",
    "horizontal_bar",
    "donut",
    "line",
    "kpi",
    "table",
]

SortByType = Literal[
    "value_desc",
    "value_asc",
    "label_asc",
    "label_desc",
]

VisibilityType = Literal["shared", "private"]
LayoutWidthType = Literal["half", "full"]

# Strictly whitelisted dimensions & metrics per dataset (zero raw SQL!)
DATASET_CATALOG: Dict[str, dict] = {
    "teaching_appraisals": {
        "label": "Teaching Faculty Appraisals",
        "description": "All teaching faculty across Built-in (Standard/Creative) and Dynamic Forms with reviewer scores & bands.",
        "requires_all_scope": False,
        "dimensions": {
            "school": "School",
            "department": "Department",
            "designation": "Designation",
            "form_label": "Assigned Form",
            "form_type": "Form Type (Built-in vs Dynamic)",
            "band": "Performance Band",
            "status": "Appraisal Status",
            "academic_year": "Academic Year (Trend)",
        },
        "metrics": {
            "count": {"label": "Total Faculty", "unit": "count"},
            "submitted_count": {"label": "Submitted Forms", "unit": "count"},
            "finalized_count": {"label": "Finalized (VC Approved)", "unit": "count"},
            "completion_rate": {"label": "Completion Rate (%)", "unit": "%"},
            "avg_self_score": {"label": "Avg Self Score", "unit": "score"},
            "avg_final_score": {"label": "Avg Final Score", "unit": "score"},
            "avg_final_pct": {"label": "Avg Final Percentage (%)", "unit": "%"},
            "variance_count": {"label": "Variance Alerts (>15%)", "unit": "count"},
            "avg_days_pending": {"label": "Avg Days Pending", "unit": "days"},
        },
    },
    "dynamic_forms": {
        "label": "Dynamic Form Appraisals",
        "description": "Custom admin-configured appraisal forms with section entries, proof uploads, and dynamic max-marks scoring.",
        "requires_all_scope": False,
        "dimensions": {
            "form_label": "Dynamic Form",
            "school": "School",
            "department": "Department",
            "status": "Appraisal Status",
            "band": "Performance Band",
            "academic_year": "Academic Year (Trend)",
        },
        "metrics": {
            "count": {"label": "Assigned Faculty", "unit": "count"},
            "submitted_count": {"label": "Submitted Forms", "unit": "count"},
            "completion_rate": {"label": "Completion Rate (%)", "unit": "%"},
            "avg_self_score": {"label": "Avg Self Score", "unit": "score"},
            "avg_final_pct": {"label": "Avg Final Percentage (%)", "unit": "%"},
            "total_entries": {"label": "Total Section Entries", "unit": "count"},
            "proof_count": {"label": "Uploaded Proofs", "unit": "count"},
        },
    },
    "non_teaching_appraisals": {
        "label": "Non-Teaching Staff Appraisals",
        "description": "Non-teaching staff across RO -> Registrar -> VC workflow (requires university-wide scope).",
        "requires_all_scope": True,
        "dimensions": {
            "department": "Department",
            "designation": "Designation",
            "status": "Appraisal Status",
            "academic_year": "Academic Year (Trend)",
        },
        "metrics": {
            "count": {"label": "Total Staff", "unit": "count"},
            "submitted_count": {"label": "Submitted Forms", "unit": "count"},
            "finalized_count": {"label": "Finalized (VC Approved)", "unit": "count"},
            "completion_rate": {"label": "Completion Rate (%)", "unit": "%"},
            "avg_self_score": {"label": "Avg Self Score", "unit": "score"},
            "avg_final_score": {"label": "Avg Final Score", "unit": "score"},
            "avg_days_pending": {"label": "Avg Days Pending", "unit": "days"},
        },
    },
    "research_outputs": {
        "label": "Research Outputs & Funding",
        "description": "Journal publications, books, patents, funded projects, conferences, and awards.",
        "requires_all_scope": False,
        "dimensions": {
            "category": "Research Category",
            "school": "School",
            "department": "Department",
            "designation": "Designation",
            "academic_year": "Academic Year (Trend)",
        },
        "metrics": {
            "total_outputs": {"label": "Total Research Outputs", "unit": "count"},
            "journal_count": {"label": "Journal Publications", "unit": "count"},
            "book_count": {"label": "Book Publications", "unit": "count"},
            "patent_count": {"label": "Patents & IPR", "unit": "count"},
            "project_count": {"label": "Research Projects", "unit": "count"},
            "conference_count": {"label": "Conferences", "unit": "count"},
            "award_count": {"label": "Awards & Honors", "unit": "count"},
            "funding_total": {"label": "Total Sanctioned Funding (INR)", "unit": "currency"},
        },
    },
}


class CustomChartFilters(BaseModel):
    academic_year: Optional[str] = Field(default=None, max_length=32)
    school: Optional[str] = Field(default=None, max_length=80)
    department: Optional[str] = Field(default=None, max_length=120)
    form_family: Optional[str] = Field(default=None, max_length=80)
    band: Optional[str] = Field(default=None, max_length=60)
    status: Optional[str] = Field(default=None, max_length=80)

    @field_validator("*", mode="before")
    @classmethod
    def _clean_opt_str(cls, v):
        if v is None:
            return None
        s = str(v).strip()
        if not s or s.lower() in ("all", "none", "null"):
            return None
        return s


class CustomChartSpec(BaseModel):
    dataset: DatasetType
    chart_type: ChartType = "bar"
    group_by: str = Field(..., min_length=1, max_length=40)
    metric: str = Field(..., min_length=1, max_length=40)
    filters: CustomChartFilters = Field(default_factory=CustomChartFilters)
    sort_by: SortByType = "value_desc"
    limit: int = Field(default=12, ge=1, le=50)

    @model_validator(mode="after")
    def _validate_against_catalog(self):
        cfg = DATASET_CATALOG.get(self.dataset)
        if not cfg:
            raise ValueError(f"Unsupported dataset: {self.dataset}")
        if self.group_by not in cfg["dimensions"]:
            allowed = ", ".join(cfg["dimensions"].keys())
            raise ValueError(
                f"Dimension '{self.group_by}' is not allowed for dataset '{self.dataset}'. Allowed: {allowed}"
            )
        if self.metric not in cfg["metrics"]:
            allowed = ", ".join(cfg["metrics"].keys())
            raise ValueError(
                f"Metric '{self.metric}' is not allowed for dataset '{self.dataset}'. Allowed: {allowed}"
            )
        return self


class CustomWidgetCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    description: Optional[str] = Field(default="", max_length=400)
    spec: CustomChartSpec
    visibility: VisibilityType = "shared"
    layout_width: LayoutWidthType = "half"
    is_pinned: bool = True

    @field_validator("title")
    @classmethod
    def _clean_title(cls, v: str) -> str:
        clean = " ".join((v or "").split()).strip()
        if len(clean) < 2:
            raise ValueError("Title must be at least 2 characters.")
        return clean

    @field_validator("description")
    @classmethod
    def _clean_desc(cls, v: Optional[str]) -> str:
        return " ".join((v or "").split()).strip()


class CustomWidgetUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=400)
    spec: Optional[CustomChartSpec] = None
    visibility: Optional[VisibilityType] = None
    layout_width: Optional[LayoutWidthType] = None
    is_pinned: Optional[bool] = None
    sort_order: Optional[int] = Field(default=None, ge=0, le=10000)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = " ".join(v.split()).strip()
        if len(clean) < 2:
            raise ValueError("Title must be at least 2 characters.")
        return clean

    @field_validator("description")
    @classmethod
    def _clean_desc(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return " ".join(v.split()).strip()


class CustomWidgetReorderRequest(BaseModel):
    ordered_ids: List[str] = Field(..., min_length=1, max_length=200)


class CustomChartExportRequest(BaseModel):
    title: str = Field(default="Custom_Analytics_Chart", max_length=160)
    spec: CustomChartSpec


class AiChartPromptRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=600)

    @field_validator("prompt")
    @classmethod
    def _clean_prompt(cls, v: str) -> str:
        clean = " ".join((v or "").split()).strip()
        if len(clean) < 3:
            raise ValueError("Please enter a prompt of at least 3 characters.")
        return clean


class AiChartDraftOutput(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    description: str = Field(default="", max_length=400)
    layout_width: LayoutWidthType = "half"
    spec: CustomChartSpec

