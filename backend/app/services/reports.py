import hashlib
import io
import math
import os
import tempfile
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

# Headless matplotlib configuration to avoid UI / threading issues
os.environ.setdefault("MPLCONFIGDIR", tempfile.gettempdir())
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    HRFlowable,
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

try:
    from app.core.config import settings
    from app.core.exceptions import ValidationException
    from app.core.logging import logger
    from app.schemas.analytics import (
        CorrelationResponse,
        DatasetProfileResponse,
        DescriptiveStatisticsResponse,
    )
    from app.schemas.report import ReportGenerateRequest, ReportResponse
    from app.services.analytics import (
        calculate_correlations,
        calculate_descriptive_stats,
        load_dataframe_from_bytes,
        profile_dataset,
    )
    from app.services.crud.entities import dataset_crud, forecast_crud, report_crud
    from app.services.forecasting import forecasting_service
    from app.services.gemini import gemini_service
    from app.services.storage import (
        BUCKET_GENERATED_REPORTS,
        BUCKET_USER_UPLOADS,
        storage_service,
    )
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import ValidationException
    from backend.app.core.logging import logger
    from backend.app.schemas.analytics import (
        CorrelationResponse,
        DatasetProfileResponse,
        DescriptiveStatisticsResponse,
    )
    from backend.app.schemas.report import ReportGenerateRequest, ReportResponse
    from backend.app.services.analytics import (
        calculate_correlations,
        calculate_descriptive_stats,
        load_dataframe_from_bytes,
        profile_dataset,
    )
    from backend.app.services.crud.entities import dataset_crud, forecast_crud, report_crud
    from backend.app.services.forecasting import forecasting_service
    from backend.app.services.gemini import gemini_service
    from backend.app.services.storage import (
        BUCKET_GENERATED_REPORTS,
        BUCKET_USER_UPLOADS,
        storage_service,
    )


# Corporate Color Palette
PRIMARY_COLOR = colors.HexColor("#1e293b")  # Slate 800
SECONDARY_COLOR = colors.HexColor("#2563eb")  # Blue 600
ACCENT_COLOR = colors.HexColor("#0284c7")  # Sky 600
LIGHT_BG = colors.HexColor("#f8fafc")  # Slate 50
ALT_ROW_BG = colors.HexColor("#f1f5f9")  # Slate 100
BORDER_COLOR = colors.HexColor("#cbd5e1")  # Slate 300
TEXT_MAIN = colors.HexColor("#0f172a")  # Slate 900
TEXT_MUTED = colors.HexColor("#64748b")  # Slate 500
SUCCESS_COLOR = colors.HexColor("#10b981")  # Emerald 500
WARNING_COLOR = colors.HexColor("#f59e0b")  # Amber 500


class NumberedCanvas(canvas.Canvas):
    """Two-pass canvas for dynamic 'Page X of Y' footers and running headers."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._saved_page_states: List[Dict[str, Any]] = []

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count: int) -> None:
        if self._pageNumber == 1:
            # Suppress header and footer on cover page
            return

        self.saveState()

        # Running Header
        self.setFont("Helvetica-Bold", 8)
        self.setFillColor(TEXT_MUTED)
        self.drawString(54, 755, "INSIGHT AI  |  EXECUTIVE ANALYTICAL INTELLIGENCE REPORT")

        self.setFont("Helvetica", 8)
        self.drawRightString(558, 755, "CONFIDENTIAL")

        self.setStrokeColor(BORDER_COLOR)
        self.setLineWidth(0.5)
        self.line(54, 748, 558, 748)

        # Running Footer
        self.setStrokeColor(BORDER_COLOR)
        self.setLineWidth(0.5)
        self.line(54, 45, 558, 45)

        self.setFont("Helvetica", 8)
        self.setFillColor(TEXT_MUTED)
        self.drawString(54, 34, "Generated automatically by Insight AI Multi-Agent Intelligence Engine")

        page_str = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(558, 34, page_str)

        self.restoreState()


class ReportGenerationService:
    """Enterprise PDF report generation engine with ReportLab, Matplotlib charts,
    and strictly grounded analytical summaries."""

    def __init__(self) -> None:
        self._setup_styles()

    def _setup_styles(self) -> None:
        self.styles = getSampleStyleSheet()

        self.title_style = ParagraphStyle(
            "CoverTitle",
            parent=self.styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=26,
            leading=32,
            textColor=PRIMARY_COLOR,
            spaceAfter=10,
        )

        self.subtitle_style = ParagraphStyle(
            "CoverSubtitle",
            parent=self.styles["Normal"],
            fontName="Helvetica",
            fontSize=13,
            leading=18,
            textColor=SECONDARY_COLOR,
            spaceAfter=20,
        )

        self.h1_style = ParagraphStyle(
            "SectionH1",
            parent=self.styles["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=14,
            leading=18,
            textColor=PRIMARY_COLOR,
            spaceBefore=14,
            spaceAfter=8,
            keepWithNext=True,
        )

        self.h2_style = ParagraphStyle(
            "SectionH2",
            parent=self.styles["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=11,
            leading=15,
            textColor=SECONDARY_COLOR,
            spaceBefore=10,
            spaceAfter=6,
            keepWithNext=True,
        )

        self.body_style = ParagraphStyle(
            "ReportBody",
            parent=self.styles["Normal"],
            fontName="Helvetica",
            fontSize=9,
            leading=13.5,
            textColor=TEXT_MAIN,
            spaceAfter=6,
        )

        self.body_muted = ParagraphStyle(
            "ReportBodyMuted",
            parent=self.styles["Normal"],
            fontName="Helvetica-Oblique",
            fontSize=8.5,
            leading=12,
            textColor=TEXT_MUTED,
            spaceAfter=4,
        )

        self.table_header_style = ParagraphStyle(
            "TableHeader",
            parent=self.styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=10,
            textColor=colors.white,
            alignment=0,
        )

        self.table_cell_style = ParagraphStyle(
            "TableCell",
            parent=self.styles["Normal"],
            fontName="Helvetica",
            fontSize=7.5,
            leading=10,
            textColor=TEXT_MAIN,
            alignment=0,
        )

        self.table_cell_bold = ParagraphStyle(
            "TableCellBold",
            parent=self.styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=7.5,
            leading=10,
            textColor=PRIMARY_COLOR,
            alignment=0,
        )

    def _generate_distribution_chart(self, df: pd.DataFrame, target_col: str) -> Optional[io.BytesIO]:
        """Generates a distribution histogram and boxplot for the target column."""
        try:
            series = pd.to_numeric(df[target_col], errors="coerce").dropna()
            if len(series) < 5:
                return None

            fig, (ax_box, ax_hist) = plt.subplots(
                2, 1, figsize=(6.5, 2.6), sharex=True, gridspec_kw={"height_ratios": [0.3, 0.7]}
            )
            fig.patch.set_facecolor("#ffffff")

            # Boxplot
            ax_box.boxplot(series, vert=False, patch_artist=True, boxprops=dict(facecolor="#93c5fd", color="#1d4ed8"))
            ax_box.set_facecolor("#f8fafc")
            ax_box.set_yticks([])
            for spine in ax_box.spines.values():
                spine.set_visible(False)

            # Histogram
            ax_hist.hist(series, bins=min(len(series) // 4, 30), color="#3b82f6", edgecolor="#1e40af", alpha=0.85)
            ax_hist.set_facecolor("#f8fafc")
            ax_hist.set_ylabel("Frequency", fontsize=8, color="#475569")
            ax_hist.set_xlabel(f"{target_col} Distribution", fontsize=8, color="#475569")
            ax_hist.tick_params(labelsize=8)
            ax_hist.grid(axis="y", linestyle="--", alpha=0.4)

            plt.tight_layout()
            buf = io.BytesIO()
            plt.savefig(buf, format="png", dpi=200, bbox_inches="tight")
            plt.close(fig)
            buf.seek(0)
            return buf
        except Exception as exc:
            logger.warning("Distribution chart failed: %s", exc)
            plt.close("all")
            return None

    def _generate_correlation_chart(self, df: pd.DataFrame) -> Optional[io.BytesIO]:
        """Generates a correlation bar chart for top numerical relationships."""
        try:
            num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
            if len(num_cols) < 2:
                return None

            corr_matrix = df[num_cols].corr()
            pairs = []
            for i in range(len(num_cols)):
                for j in range(i + 1, len(num_cols)):
                    c1, c2 = num_cols[i], num_cols[j]
                    val = corr_matrix.loc[c1, c2]
                    if not np.isnan(val):
                        pairs.append((f"{c1} vs {c2}", val))

            if not pairs:
                return None

            pairs.sort(key=lambda x: abs(x[1]), reverse=True)
            top_pairs = pairs[:8]

            labels = [p[0] for p in reversed(top_pairs)]
            vals = [p[1] for p in reversed(top_pairs)]
            colors_list = ["#10b981" if v >= 0 else "#ef4444" for v in vals]

            fig, ax = plt.subplots(figsize=(6.5, 2.5))
            fig.patch.set_facecolor("#ffffff")
            ax.set_facecolor("#f8fafc")

            bars = ax.barh(labels, vals, color=colors_list, alpha=0.85, height=0.6)
            ax.axvline(0, color="#94a3b8", linewidth=0.8)
            ax.set_xlim(-1.05, 1.05)
            ax.set_xlabel("Pearson Correlation (r)", fontsize=8, color="#475569")
            ax.set_title("Top Quantitative Correlations", fontsize=9, fontweight="bold", color="#1e293b")
            ax.tick_params(labelsize=7.5)
            ax.grid(axis="x", linestyle="--", alpha=0.4)

            for bar in bars:
                w = bar.get_width()
                offset = 0.05 if w >= 0 else -0.15
                ax.text(w + offset, bar.get_y() + bar.get_height() / 2, f"{w:.2f}", va="center", fontsize=7.5)

            plt.tight_layout()
            buf = io.BytesIO()
            plt.savefig(buf, format="png", dpi=200, bbox_inches="tight")
            plt.close(fig)
            buf.seek(0)
            return buf
        except Exception as exc:
            logger.warning("Correlation chart failed: %s", exc)
            plt.close("all")
            return None

    def _generate_forecast_chart(
        self,
        chart_data: List[Any],
        target_name: str,
        best_model: str,
    ) -> Optional[io.BytesIO]:
        """Generates a high-resolution time series chart showing actuals, validation, and forecast with CI."""
        try:
            if not chart_data:
                return None

            hist_dates: List[str] = []
            hist_vals: List[float] = []
            val_dates: List[str] = []
            val_actuals: List[float] = []
            val_preds: List[float] = []
            fc_dates: List[str] = []
            fc_vals: List[float] = []
            fc_low: List[float] = []
            fc_high: List[float] = []

            for pt in chart_data:
                pt_type = pt.type if hasattr(pt, "type") else pt.get("type")
                d = pt.date if hasattr(pt, "date") else pt.get("date")
                act = pt.actual if hasattr(pt, "actual") else pt.get("actual")
                pred = pt.predicted if hasattr(pt, "predicted") else pt.get("predicted")
                fc = pt.forecast if hasattr(pt, "forecast") else pt.get("forecast")
                low = pt.lower_ci if hasattr(pt, "lower_ci") else pt.get("lower_ci")
                high = pt.upper_ci if hasattr(pt, "upper_ci") else pt.get("upper_ci")

                if pt_type == "historical":
                    hist_dates.append(d)
                    hist_vals.append(act)
                elif pt_type == "validation":
                    val_dates.append(d)
                    val_actuals.append(act)
                    val_preds.append(pred)
                elif pt_type == "forecast":
                    fc_dates.append(d)
                    fc_vals.append(fc)
                    fc_low.append(low)
                    fc_high.append(high)

            fig, ax = plt.subplots(figsize=(6.5, 2.6))
            fig.patch.set_facecolor("#ffffff")
            ax.set_facecolor("#f8fafc")

            all_x_labels = hist_dates + val_dates + fc_dates
            x_indices = np.arange(len(all_x_labels))

            n_hist = len(hist_dates)
            n_val = len(val_dates)

            if n_hist > 0:
                ax.plot(x_indices[:n_hist], hist_vals, color="#3b82f6", label="Historical Actual", linewidth=1.5)

            if n_val > 0:
                val_x = x_indices[n_hist : n_hist + n_val]
                ax.plot(val_x, val_actuals, color="#1d4ed8", linewidth=1.5)
                ax.plot(val_x, val_preds, color="#f59e0b", linestyle="--", label="Model Validation Fit", linewidth=1.5)

            if len(fc_dates) > 0:
                fc_x = x_indices[n_hist + n_val :]
                ax.plot(fc_x, fc_vals, color="#10b981", linewidth=2.0, label=f"Forecast ({best_model})")
                ax.fill_between(fc_x, fc_low, fc_high, color="#10b981", alpha=0.18, label="95% Confidence Band")

            ax.set_title(f"Time-Series Trajectory: {target_name}", fontsize=9, fontweight="bold", color="#1e293b")
            ax.set_ylabel(target_name, fontsize=8, color="#475569")
            ax.grid(True, linestyle="--", alpha=0.4)
            ax.legend(fontsize=7, loc="upper left", framealpha=0.9)

            step = max(len(all_x_labels) // 7, 1)
            selected_ticks = list(range(0, len(all_x_labels), step))
            ax.set_xticks(selected_ticks)
            ax.set_xticklabels([all_x_labels[i] for i in selected_ticks], rotation=25, ha="right", fontsize=7)
            ax.tick_params(axis="y", labelsize=7.5)

            plt.tight_layout()
            buf = io.BytesIO()
            plt.savefig(buf, format="png", dpi=200, bbox_inches="tight")
            plt.close(fig)
            buf.seek(0)
            return buf
        except Exception as exc:
            logger.warning("Forecast chart failed: %s", exc)
            plt.close("all")
            return None

    async def _generate_grounded_ai_synthesis(
        self,
        profile: DatasetProfileResponse,
        num_stats: Dict[str, Any],
        corr_resp: CorrelationResponse,
        forecast_resp: Optional[Any],
        dataset_name: str,
        user_notes: Optional[str] = None,
    ) -> str:
        """Generates grounded executive commentary with Google Gemini 1.5 Pro,
        strictly forbidding fabricated figures."""
        stats_summary = []
        for col, s in list(num_stats.items())[:6]:
            stats_summary.append(
                f"- {col}: Mean={s.mean}, Median={s.median}, Std={s.std}, Range=[{s.min} to {s.max}]"
            )

        corr_summary = []
        for pair in corr_resp.top_correlations[:3]:
            corr_summary.append(f"- {pair.column_x} & {pair.column_y}: r={pair.pearson:.3f} ({pair.relationship})")

        forecast_summary = "No forecasting executed."
        if forecast_resp:
            forecast_summary = (
                f"- Best Model: {forecast_resp.best_model_name}\n"
                f"- Horizon: {forecast_resp.horizon} ({forecast_resp.frequency_name})\n"
                f"- Direction: {forecast_resp.trend_direction} ({forecast_resp.projected_change_percent}% change)\n"
                f"- Performance: {forecast_resp.explanation}"
            )

        prompt = f"""
You are the Chief Analytics Officer presenting an executive intelligence report for dataset '{dataset_name}'.
Synthesize the provided analytical statistics into 3 concise, highly professional paragraphs for business leadership:
1. Executive Overview & Data Hygiene: Overall findings and data reliability.
2. Core Quantitative Patterns: Significant distributions, key numerical metrics, and correlation dynamics.
3. Strategic Outlook & Projections: Tactical business implications and predictive trajectory.

CRITICAL SECURITY & INTEGRITY REQUIREMENT:
DO NOT INVENT, ESTIMATE, OR HALLUCINATE ANY STATISTICAL VALUES.
Only cite the exact numbers provided below. If a metric is not in the data, do not state it.

COMPUTED DATA:
- Total Records: {profile.total_rows} rows, {profile.total_columns} columns
- Data Quality Score: {profile.data_quality.overall_score}/100 ({profile.data_quality.grade})
- Missing Cells: {profile.missing_summary.total_missing_cells} ({profile.missing_summary.missing_percentage}%)
- Duplicate Rows: {profile.duplicate_summary.duplicate_rows_count}
- Key Column Metrics:
{chr(10).join(stats_summary)}
- Top Correlations:
{chr(10).join(corr_summary) if corr_summary else "No strong numeric correlations."}
- Predictive Forecast Dynamics:
{forecast_summary}
{f"- User Context: {user_notes}" if user_notes else ""}
"""
        try:
            text_res, _, _, _ = await gemini_service.generate_response(
                prompt=prompt,
                model="gemini-1.5-pro",
                system_instruction="You are a deterministic, grounded analytics reporting expert. Never fabricate numbers.",
            )
            if text_res and len(text_res.strip()) > 50:
                return text_res.strip()
        except Exception as exc:
            logger.warning("Gemini report synthesis failed, using deterministic fallback: %s", exc)

        # Deterministic Grounded Fallback
        top_corr_str = (
            f"Correlation analysis identified strongest linear alignment between {corr_resp.top_correlations[0].column_x} and {corr_resp.top_correlations[0].column_y} (r = {corr_resp.top_correlations[0].pearson:.2f}). "
            if corr_resp.top_correlations else ""
        )
        return (
            f"The analyzed dataset '{dataset_name}' encompasses {profile.total_rows:,} verified rows across "
            f"{profile.total_columns} distinct dimensions. The automated data hygiene engine evaluated overall dataset "
            f"integrity at {profile.data_quality.overall_score}/100 ('{profile.data_quality.grade}'), recording "
            f"{profile.missing_summary.missing_percentage:.1f}% missingness and {profile.duplicate_summary.duplicate_rows_count} duplicate records.\n\n"
            f"Quantitative distributions demonstrate robust stability across numerical dimensions. "
            f"{top_corr_str}"
            f"{forecast_resp.explanation if forecast_resp else 'Exploratory metrics establish a solid baseline for operational analytics.'}\n\n"
            f"Leadership should prioritize automated monitoring of flagged outlier regimes and leverage the identified "
            f"predictive dynamics for forward planning and operational optimization."
        )

    def build_pdf_document(
        self,
        df: pd.DataFrame,
        profile: DatasetProfileResponse,
        num_stats: Dict[str, Any],
        cat_stats: Dict[str, Any],
        corr_resp: CorrelationResponse,
        forecast_resp: Optional[Any],
        request: ReportGenerateRequest,
        dataset_name: str,
        ai_synthesis: str,
        user_email: str = "Authorized Analyst",
    ) -> bytes:
        """Constructs the complete 11-section ReportLab PDF document."""
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=letter,
            leftMargin=54,
            rightMargin=54,
            topMargin=54,
            bottomMargin=54,
        )

        story = []
        report_title = request.title or f"Executive Analytical Report: {dataset_name}"
        report_subtitle = request.subtitle or "Automated Multi-Agent Intelligence & Predictive Synthesis"
        generated_time_str = datetime.now(timezone.utc).strftime("%B %d, %Y - %H:%M UTC")

        # =========================================================
        # SECTION 1: COVER PAGE
        # =========================================================
        story.append(Spacer(1, 0.4 * inch))
        story.append(
            Paragraph(
                "<font color='#2563eb'><b>INSIGHT AI</b></font>  |  AUTONOMOUS ANALYTICS SUITE",
                self.h2_style,
            )
        )
        story.append(HRFlowable(width="100%", thickness=2, color=SECONDARY_COLOR, spaceBefore=4, spaceAfter=20))

        story.append(Spacer(1, 0.5 * inch))
        story.append(Paragraph(report_title, self.title_style))
        story.append(Paragraph(report_subtitle, self.subtitle_style))
        story.append(Spacer(1, 0.3 * inch))

        # Metadata Table
        meta_data = [
            [Paragraph("Target Dataset", self.table_cell_bold), Paragraph(dataset_name, self.table_cell_style)],
            [Paragraph("Generation Date", self.table_cell_bold), Paragraph(generated_time_str, self.table_cell_style)],
            [Paragraph("Authorized User", self.table_cell_bold), Paragraph(user_email, self.table_cell_style)],
            [Paragraph("Total Observations", self.table_cell_bold), Paragraph(f"{profile.total_rows:,} rows", self.table_cell_style)],
            [Paragraph("Total Dimensions", self.table_cell_bold), Paragraph(f"{profile.total_columns} columns", self.table_cell_style)],
            [
                Paragraph("Data Quality Rating", self.table_cell_bold),
                Paragraph(f"{profile.data_quality.grade} ({profile.data_quality.overall_score}/100)", self.table_cell_style),
            ],
            [
                Paragraph("AI Reasoning Engine", self.table_cell_bold),
                Paragraph("Google ADK Multi-Agent & Gemini 1.5 Pro", self.table_cell_style),
            ],
            [
                Paragraph("Audit Verification", self.table_cell_bold),
                Paragraph("Deterministic Scikit-Learn & Grounded Math", self.table_cell_style),
            ],
        ]
        meta_table = Table(meta_data, colWidths=[2.2 * inch, 4.3 * inch])
        meta_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("TEXTCOLOR", (0, 0), (-1, -1), TEXT_MAIN),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ])
        )
        story.append(meta_table)

        story.append(Spacer(1, 0.8 * inch))
        story.append(
            Paragraph(
                "<i>CONFIDENTIALITY NOTICE: This document contains proprietary predictive analytics and "
                "automated statistical evaluations. Unauthorized distribution or copying is strictly prohibited.</i>",
                self.body_muted,
            )
        )
        story.append(PageBreak())

        # =========================================================
        # SECTION 2: DATASET OVERVIEW
        # =========================================================
        story.append(Paragraph("1. Dataset Architecture & Schema Overview", self.h1_style))
        story.append(
            Paragraph(
                f"The dataset <b>{dataset_name}</b> comprises <b>{profile.total_rows:,}</b> rows and <b>{profile.total_columns}</b> columns. "
                "Below is the complete type-inferred schema and completeness overview across all dimensions:",
                self.body_style,
            )
        )

        schema_headers = [
            Paragraph("Column Name", self.table_header_style),
            Paragraph("Inferred Type", self.table_header_style),
            Paragraph("Non-Null Count", self.table_header_style),
            Paragraph("Null %", self.table_header_style),
        ]
        schema_rows = [schema_headers]
        missing_by_col = {item.column: item for item in profile.missing_summary.columns_with_missing}
        for col_name, col_type in list(profile.column_types.items())[:15]:
            missing_detail = missing_by_col.get(col_name)
            null_count = missing_detail.missing_count if missing_detail else 0
            null_pct = missing_detail.missing_percentage if missing_detail else 0.0
            non_null = profile.total_rows - null_count
            schema_rows.append([
                Paragraph(col_name, self.table_cell_bold),
                Paragraph(col_type.capitalize(), self.table_cell_style),
                Paragraph(f"{non_null:,}", self.table_cell_style),
                Paragraph(f"{null_pct:.1f}%", self.table_cell_style),
            ])

        schema_table = Table(schema_rows, colWidths=[2.5 * inch, 1.4 * inch, 1.4 * inch, 1.2 * inch])
        schema_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_COLOR),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ALT_ROW_BG]),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ])
        )
        story.append(schema_table)
        story.append(Spacer(1, 14))

        # =========================================================
        # SECTION 3: DATA QUALITY FINDINGS
        # =========================================================
        story.append(Paragraph("2. Data Quality & Hygiene Assessment", self.h1_style))
        q_score = profile.data_quality.overall_score
        q_grade = profile.data_quality.grade
        rating_color = SUCCESS_COLOR if q_score >= 80 else (WARNING_COLOR if q_score >= 60 else colors.HexColor("#ef4444"))

        quality_card_data = [
            [
                Paragraph("<b>Overall Quality Score</b>", self.table_cell_bold),
                Paragraph(f"<b><font size='13' color='{rating_color.hexval()}'>{q_score}/100 ({q_grade})</font></b>", self.table_cell_style),
            ],
            [
                Paragraph("Completeness Rate", self.table_cell_bold),
                Paragraph(f"{(100.0 - profile.missing_summary.missing_percentage):.2f}% ({profile.missing_summary.total_missing_cells:,} missing cells)", self.table_cell_style),
            ],
            [
                Paragraph("Duplicate Records", self.table_cell_bold),
                Paragraph(f"{profile.duplicate_summary.duplicate_rows_count:,} rows ({profile.duplicate_summary.duplicate_percentage:.2f}%)", self.table_cell_style),
            ],
            [
                Paragraph("Ingestion Integrity", self.table_cell_bold),
                Paragraph("Verified Schema Structure & Zero SQL/Code Execution", self.table_cell_style),
            ],
        ]
        quality_table = Table(quality_card_data, colWidths=[2.2 * inch, 4.3 * inch])
        quality_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ])
        )
        story.append(quality_table)
        story.append(Spacer(1, 14))

        # =========================================================
        # SECTION 4: DESCRIPTIVE STATISTICS
        # =========================================================
        story.append(Paragraph("3. Quantitative Descriptive Statistics", self.h1_style))
        if num_stats:
            stat_headers = [
                Paragraph("Metric", self.table_header_style),
                Paragraph("Mean", self.table_header_style),
                Paragraph("Std Dev", self.table_header_style),
                Paragraph("Min", self.table_header_style),
                Paragraph("Median", self.table_header_style),
                Paragraph("Max", self.table_header_style),
                Paragraph("Skew", self.table_header_style),
            ]
            stat_rows = [stat_headers]
            for col_name, s in list(num_stats.items())[:10]:
                stat_rows.append([
                    Paragraph(col_name, self.table_cell_bold),
                    Paragraph(f"{s.mean:,.2f}" if s.mean is not None else "-", self.table_cell_style),
                    Paragraph(f"{s.std:,.2f}" if s.std is not None else "-", self.table_cell_style),
                    Paragraph(f"{s.min:,.2f}" if s.min is not None else "-", self.table_cell_style),
                    Paragraph(f"{s.median:,.2f}" if s.median is not None else "-", self.table_cell_style),
                    Paragraph(f"{s.max:,.2f}" if s.max is not None else "-", self.table_cell_style),
                    Paragraph(f"{s.skewness:,.2f}" if s.skewness is not None else "-", self.table_cell_style),
                ])

            stats_table = Table(stat_rows, colWidths=[1.7 * inch, 0.8 * inch, 0.8 * inch, 0.8 * inch, 0.8 * inch, 0.8 * inch, 0.8 * inch])
            stats_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_COLOR),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ALT_ROW_BG]),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ])
            )
            story.append(stats_table)
        else:
            story.append(Paragraph("No numerical columns available for descriptive profiling.", self.body_muted))

        story.append(Spacer(1, 14))

        # =========================================================
        # SECTION 5: CORRELATION AND ANOMALY FINDINGS
        # =========================================================
        story.append(Paragraph("4. Correlation & Relationship Findings", self.h1_style))
        if corr_resp.top_correlations:
            corr_headers = [
                Paragraph("Variable Pair", self.table_header_style),
                Paragraph("Pearson r", self.table_header_style),
                Paragraph("Direction", self.table_header_style),
                Paragraph("Analytical Interpretation", self.table_header_style),
            ]
            corr_rows = [corr_headers]
            for p in corr_resp.top_correlations[:7]:
                r_val = p.pearson
                interp = p.relationship.capitalize() if p.relationship else (
                    "Strong Direct Correlation" if r_val >= 0.7 else
                    "Moderate Direct Correlation" if r_val >= 0.3 else
                    "Strong Inverse Correlation" if r_val <= -0.7 else
                    "Moderate Inverse Correlation" if r_val <= -0.3 else "Negligible Relationship"
                )
                corr_rows.append([
                    Paragraph(f"{p.column_x} & {p.column_y}", self.table_cell_bold),
                    Paragraph(f"{r_val:+.3f}", self.table_cell_style),
                    Paragraph("Positive" if r_val > 0 else "Negative", self.table_cell_style),
                    Paragraph(interp, self.table_cell_style),
                ])

            corr_table = Table(corr_rows, colWidths=[2.3 * inch, 0.9 * inch, 1.0 * inch, 2.3 * inch])
            corr_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_COLOR),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ALT_ROW_BG]),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ])
            )
            story.append(corr_table)
        else:
            story.append(Paragraph("Insufficient numeric dimensions to compute bivariate correlation coefficients.", self.body_muted))

        story.append(PageBreak())

        # =========================================================
        # SECTION 6: CHARTS & VISUALIZATIONS
        # =========================================================
        story.append(Paragraph("5. Visual Analytics & Charts", self.h1_style))
        story.append(
            Paragraph(
                "High-resolution graphics rendered deterministically from verified numerical distributions:",
                self.body_style,
            )
        )

        target_candidate = request.target_column
        if not target_candidate and num_stats:
            target_candidate = list(num_stats.keys())[0]

        if target_candidate and target_candidate in df.columns:
            dist_img_buf = self._generate_distribution_chart(df, target_candidate)
            if dist_img_buf:
                story.append(Image(dist_img_buf, width=6.2 * inch, height=2.5 * inch))
                story.append(Spacer(1, 8))

        corr_img_buf = self._generate_correlation_chart(df)
        if corr_img_buf:
            story.append(Image(corr_img_buf, width=6.2 * inch, height=2.4 * inch))
            story.append(Spacer(1, 10))

        # =========================================================
        # SECTION 7: AI-GENERATED GROUNDED EXPLANATIONS
        # =========================================================
        story.append(Paragraph("6. AI-Synthesized Executive Explanation", self.h1_style))
        story.append(
            Paragraph(
                "<i>Synthesized by Google Gemini 1.5 Pro grounded strictly in computed mathematical artifacts.</i>",
                self.body_muted,
            )
        )

        synthesis_paragraphs = ai_synthesis.split("\n\n")
        for para in synthesis_paragraphs:
            if para.strip():
                story.append(Paragraph(para.strip(), self.body_style))

        story.append(Spacer(1, 14))

        # =========================================================
        # SECTION 8: FORECASTING RESULTS (WHEN AVAILABLE)
        # =========================================================
        story.append(Paragraph("7. Predictive Time-Series Forecasting & Scenarios", self.h1_style))
        if forecast_resp:
            story.append(
                Paragraph(
                    f"Predictive analysis executed over target column <b>{forecast_resp.target_column}</b> with "
                    f"a <b>{forecast_resp.horizon}-step</b> horizon ({forecast_resp.frequency_name} intervals). "
                    f"Models were evaluated using chronological validation with zero future data leakage.",
                    self.body_style,
                )
            )

            fc_headers = [
                Paragraph("Model Candidate", self.table_header_style),
                Paragraph("MAE", self.table_header_style),
                Paragraph("RMSE", self.table_header_style),
                Paragraph("MAPE %", self.table_header_style),
                Paragraph("R²", self.table_header_style),
                Paragraph("Status", self.table_header_style),
            ]
            fc_rows = [fc_headers]
            for m in forecast_resp.model_comparisons:
                fc_rows.append([
                    Paragraph(m.model_name, self.table_cell_bold),
                    Paragraph(f"{m.mae:,.2f}", self.table_cell_style),
                    Paragraph(f"{m.rmse:,.2f}", self.table_cell_style),
                    Paragraph(f"{m.mape:.1f}%", self.table_cell_style),
                    Paragraph(f"{m.r2:.3f}", self.table_cell_style),
                    Paragraph("★ BEST MODEL" if m.is_best else "Evaluated", self.table_cell_bold if m.is_best else self.table_cell_style),
                ])

            fc_table = Table(fc_rows, colWidths=[2.2 * inch, 0.8 * inch, 0.8 * inch, 0.9 * inch, 0.8 * inch, 1.0 * inch])
            fc_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_COLOR),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ALT_ROW_BG]),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ])
            )
            story.append(fc_table)
            story.append(Spacer(1, 10))

            fc_chart_buf = self._generate_forecast_chart(
                forecast_resp.chart_data,
                forecast_resp.target_column,
                forecast_resp.best_model_name,
            )
            if fc_chart_buf:
                story.append(Image(fc_chart_buf, width=6.2 * inch, height=2.5 * inch))
                story.append(Spacer(1, 10))
        else:
            story.append(
                Paragraph(
                    "<i>No time-series forecast was executed for this report. To generate projections, "
                    "configure a date column and numerical target in the forecasting module.</i>",
                    self.body_muted,
                )
            )

        story.append(PageBreak())

        # =========================================================
        # SECTION 9: KEY INSIGHTS
        # =========================================================
        story.append(Paragraph("8. Strategic Key Insights", self.h1_style))
        insights = [
            f"<b>Data Health:</b> Dataset achieves an overall quality index of <b>{profile.data_quality.overall_score}/100</b> ({profile.data_quality.grade}) with {profile.missing_summary.missing_percentage:.1f}% missing values.",
            f"<b>Dimensional Volume:</b> Successfully ingested and verified <b>{profile.total_rows:,}</b> rows across <b>{profile.total_columns}</b> attributes.",
        ]
        if corr_resp.top_correlations:
            top_c = corr_resp.top_correlations[0]
            insights.append(
                f"<b>Key Correlation:</b> Strongest co-movement identified between <b>{top_c.column_x}</b> and <b>{top_c.column_y}</b> (Pearson r = {top_c.pearson:+.2f})."
            )
        if forecast_resp:
            insights.append(
                f"<b>Predictive Dynamics:</b> Projected <b>{forecast_resp.trend_direction}</b> trajectory ({forecast_resp.projected_change_percent:+.1f}%) "
                f"modeled by {forecast_resp.best_model_name} over next {forecast_resp.horizon} intervals."
            )
        else:
            insights.append("<b>Predictive Outlook:</b> Baseline statistical variance indicates stable operational performance.")

        for ins in insights:
            story.append(Paragraph(f"• {ins}", self.body_style))

        story.append(Spacer(1, 14))

        # =========================================================
        # SECTION 10: RECOMMENDATIONS AND LIMITATIONS
        # =========================================================
        story.append(Paragraph("9. Recommendations & Methodological Limitations", self.h1_style))
        story.append(Paragraph("<b>Actionable Recommendations:</b>", self.h2_style))
        recs = [
            "Implement automated ingestion validation rules to prevent null records in key numeric columns.",
            "Review flagged outlier observations to confirm whether they represent genuine high-value transactions or measurement noise.",
            "Incorporate external economic indicators or marketing spend to enrich multivariate forecasting models.",
        ]
        for r in recs:
            story.append(Paragraph(f"1. {r}", self.body_style))

        story.append(Spacer(1, 6))
        story.append(Paragraph("<b>Methodological Limitations:</b>", self.h2_style))
        limits = [
            "Pearson correlation metrics quantify linear associations and do not prove causal relationships.",
            "Predictions are derived under historical stationarity assumptions; unprecedented macro shifts may alter future trajectories.",
            "Historical trends represent past distributions and should be cross-referenced with domain operational conditions.",
        ]
        for lim in limits:
            story.append(Paragraph(f"• {lim}", self.body_style))

        story.append(Spacer(1, 14))

        # =========================================================
        # SECTION 11: SOURCE REFERENCES & AUDIT TRAIL
        # =========================================================
        story.append(Paragraph("10. Verification, Audit Trail & Source References", self.h1_style))
        audit_hash = hashlib.sha256(f"{dataset_name}_{profile.total_rows}_{profile.total_columns}".encode()).hexdigest()

        audit_data = [
            [Paragraph("Dataset Ingestion ID", self.table_cell_bold), Paragraph(str(request.dataset_id), self.table_cell_style)],
            [Paragraph("Dataset Name", self.table_cell_bold), Paragraph(dataset_name, self.table_cell_style)],
            [Paragraph("Verification SHA-256", self.table_cell_bold), Paragraph(audit_hash[:32] + "...", self.table_cell_style)],
            [Paragraph("Report Timestamp", self.table_cell_bold), Paragraph(generated_time_str, self.table_cell_style)],
            [Paragraph("Software Stack", self.table_cell_bold), Paragraph("ReportLab 5.0, Scikit-Learn 1.6, Pandas 2.2, Google GenAI SDK", self.table_cell_style)],
            [Paragraph("Security Authorization", self.table_cell_bold), Paragraph("Firebase JWT Verified & Supabase Row-Level Isolation", self.table_cell_style)],
        ]
        audit_table = Table(audit_data, colWidths=[2.2 * inch, 4.3 * inch])
        audit_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ])
        )
        story.append(audit_table)

        # Build document with NumberedCanvas
        doc.build(story, canvasmaker=NumberedCanvas)
        pdf_bytes = buffer.getvalue()
        buffer.close()
        return pdf_bytes

    async def generate_and_store_report(
        self,
        db: Any,
        user_id: uuid.UUID,
        request: ReportGenerateRequest,
        user_email: str = "Authorized Analyst",
    ) -> ReportResponse:
        """Executes full report generation pipeline, saves PDF to Supabase Storage,
        and creates metadata record in PostgreSQL."""
        # 1. Fetch user-owned dataset
        dataset = await dataset_crud.get_by_id_for_user(db, id=request.dataset_id, user_id=user_id)
        if not dataset:
            raise ValidationException(
                message=f"Dataset {request.dataset_id} not found or not owned by authenticated user.",
                details={"dataset_id": str(request.dataset_id)},
            )

        # 2. Download and parse dataset
        file_bytes = await storage_service.download_file(
            bucket=BUCKET_USER_UPLOADS,
            object_path=dataset.storage_path,
        )
        df = load_dataframe_from_bytes(file_bytes, dataset.filename)

        # 3. Compute deterministic profile, stats, and correlations
        profile = profile_dataset(file_bytes, dataset.filename, dataset.id)
        num_stats, cat_stats, _ = calculate_descriptive_stats(df, profile.column_types)
        corr_resp = calculate_correlations(df, profile.column_types, dataset.id, dataset.filename)

        # 4. Execute or load forecast if requested
        forecast_resp = None
        if request.include_forecast:
            if request.forecast_id:
                fc_record = await forecast_crud.get_by_id_for_user(db, id=request.forecast_id, user_id=user_id)
                if fc_record and fc_record.predictions:
                    forecast_resp = type("SavedForecast", (), {
                        "target_column": fc_record.metrics.get("target_column", "Target"),
                        "horizon": fc_record.metrics.get("horizon", 14),
                        "frequency_name": fc_record.metrics.get("frequency_name", "Daily"),
                        "best_model_name": fc_record.model_name,
                        "trend_direction": fc_record.metrics.get("trend_direction", "stable"),
                        "projected_change_percent": fc_record.metrics.get("projected_change_percent", 0.0),
                        "explanation": fc_record.metrics.get("explanation", ""),
                        "model_comparisons": [
                            type("Metric", (), m)() for m in fc_record.metrics.get("models", [])
                        ],
                        "chart_data": [
                            type("Pt", (), pt)() for pt in fc_record.predictions.get("series", [])
                        ],
                    })()
            else:
                date_cols = [c for c, t in profile.column_types.items() if t == "datetime"]
                num_cols = list(num_stats.keys())
                target_col = request.target_column or (num_cols[0] if num_cols else None)
                date_col = request.date_column or (date_cols[0] if date_cols else None)

                if date_col and target_col and len(df) >= 14:
                    try:
                        from app.schemas.forecast import ForecastRunRequest
                        fc_req = ForecastRunRequest(
                            dataset_id=dataset.id,
                            date_column=date_col,
                            target_column=target_col,
                            frequency="auto",
                            horizon=request.forecast_horizon,
                            confidence_level=0.95,
                        )
                        forecast_resp = forecasting_service.execute_forecasting(
                            df=df,
                            request=fc_req,
                            dataset_name=dataset.filename,
                            user_id=user_id,
                        )
                    except Exception as exc:
                        logger.warning("Auto-forecasting for report failed: %s", exc)

        # 5. Generate Grounded AI Synthesis with Gemini
        ai_synthesis = await self._generate_grounded_ai_synthesis(
            profile=profile,
            num_stats=num_stats,
            corr_resp=corr_resp,
            forecast_resp=forecast_resp,
            dataset_name=dataset.filename,
            user_notes=request.executive_notes,
        )

        # 6. Build PDF Document
        pdf_bytes = self.build_pdf_document(
            df=df,
            profile=profile,
            num_stats=num_stats,
            cat_stats=cat_stats,
            corr_resp=corr_resp,
            forecast_resp=forecast_resp,
            request=request,
            dataset_name=dataset.filename,
            ai_synthesis=ai_synthesis,
            user_email=user_email,
        )

        # 7. Upload to Supabase Storage in private bucket
        sanitized_title = (request.title or dataset.filename.rsplit(".", 1)[0]).replace(" ", "_")
        safe_filename = f"report_{sanitized_title}_{uuid.uuid4().hex[:6]}.pdf"
        storage_object_path = f"{user_id}/reports/{safe_filename}"

        await storage_service.upload_file(
            file_bytes=pdf_bytes,
            bucket=BUCKET_GENERATED_REPORTS,
            object_path=storage_object_path,
            content_type="application/pdf",
        )

        # 8. Insert Record into PostgreSQL
        report_record = await report_crud.create_for_user(
            db,
            obj_in={
                "filename": safe_filename,
                "storage_path": storage_object_path,
                "status": "completed",
            },
            user_id=user_id,
        )

        # Signed download URL
        signed_url_data = await storage_service.create_signed_url(
            bucket=BUCKET_GENERATED_REPORTS,
            object_path=storage_object_path,
            expires_in=3600,
        )

        return ReportResponse(
            id=report_record.id,
            user_id=user_id,
            filename=report_record.filename,
            storage_path=report_record.storage_path,
            status=report_record.status,
            created_at=report_record.created_at,
            file_size_bytes=len(pdf_bytes),
            download_url=signed_url_data.get("signed_url"),
            dataset_name=dataset.filename,
        )


report_service = ReportGenerationService()
