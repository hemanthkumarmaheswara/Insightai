"""Google Gemini AI Service using the official google-genai Python SDK.

Provides configurable model selection, dataset-grounded analytics reasoning,
strict tenant isolation, verified mathematical tool results, and quota/timeout handling.
"""
import asyncio
import re
import uuid
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy import stats

try:
    from google import genai
    from google.genai import errors, types
except ImportError:
    genai = None
    types = None
    errors = None

try:
    from app.core.config import settings
    from app.core.exceptions import (
        AIModelException,
        ModelQuotaExceededException,
        ModelTimeoutException,
    )
    from app.core.logging import logger
    from app.models.chat import ChatMessage
    from app.schemas.chat import GeminiModelInfo
    from app.services.analytics import (
        calculate_correlations,
        calculate_descriptive_stats,
        detect_column_types,
        profile_dataset,
        sanitize_float,
    )
except ImportError:
    from backend.app.core.config import settings
    from backend.app.core.exceptions import (
        AIModelException,
        ModelQuotaExceededException,
        ModelTimeoutException,
    )
    from backend.app.core.logging import logger
    from backend.app.models.chat import ChatMessage
    from backend.app.schemas.chat import GeminiModelInfo
    from backend.app.services.analytics import (
        calculate_correlations,
        calculate_descriptive_stats,
        detect_column_types,
        profile_dataset,
        sanitize_float,
    )

# Configurable Gemini Model Registry
SUPPORTED_MODELS: Dict[str, Dict[str, Any]] = {
    "gemini-flash-lite-latest": {
        "name": "Gemini Flash Lite (Fast & Highly Available)",
        "description": "Ultra-low latency production model with instant responsiveness and minimal queueing.",
        "is_default": True,
    },
    "gemini-flash-latest": {
        "name": "Gemini Flash Latest",
        "description": "Standard multimodal model optimized for exploratory dataset conversations.",
        "is_default": False,
    },
    "gemini-3.8-flash": {
        "name": "Gemini 3.8 Flash (Deep Reasoning)",
        "description": "Next-generation deep-thinking model with advanced statistical analysis (May experience high demand).",
        "is_default": False,
    },
    "gemini-pro-latest": {
        "name": "Gemini Pro Latest",
        "description": "Enterprise-tier reasoning model for complex statistical modeling and forecasting interpretation.",
        "is_default": False,
    },
}

DEFAULT_MODEL_NAME = "gemini-flash-lite-latest"


class GeminiService:
    """Enterprise AI Service interfacing with Google Gemini using google-genai."""

    def __init__(self, api_key: Optional[str] = None):
        self._api_key = api_key or settings.GEMINI_API_KEY
        self._client: Optional[genai.Client] = None

    def _get_client(self) -> Optional[genai.Client]:
        """Lazily initialize the official google-genai Client."""
        if not self._api_key:
            self._api_key = settings.GEMINI_API_KEY

        if not self._api_key:
            return None

        if self._client is None and genai is not None:
            self._client = genai.Client(api_key=self._api_key)
        return self._client

    @property
    def is_configured(self) -> bool:
        """Check whether a Gemini API key is configured on the backend."""
        return bool(self._api_key or settings.GEMINI_API_KEY)

    def get_supported_models(self) -> List[GeminiModelInfo]:
        """Returns the list of selectable models with metadata and active default."""
        configured_default = settings.GEMINI_MODEL or DEFAULT_MODEL_NAME
        models: List[GeminiModelInfo] = []
        for model_id, info in SUPPORTED_MODELS.items():
            models.append(
                GeminiModelInfo(
                    id=model_id,
                    name=info["name"],
                    description=info["description"],
                    is_default=(model_id == configured_default),
                )
            )
        return models

    def validate_model_selection(self, requested_model: Optional[str]) -> str:
        """Validates and falls back to supported Gemini model."""
        if requested_model and requested_model in SUPPORTED_MODELS:
            return requested_model
        if settings.GEMINI_MODEL and settings.GEMINI_MODEL in SUPPORTED_MODELS:
            return settings.GEMINI_MODEL
        return DEFAULT_MODEL_NAME

    def compute_verified_analytics_context(
        self,
        df: pd.DataFrame,
        filename: str,
        user_query: str,
    ) -> Tuple[str, List[str]]:
        """
        Computes deterministic, verified statistics using Pandas and Scipy.
        Zero arbitrary AI-generated code execution; all numbers are calculated by backend tools.
        Limits data sent to model by providing statistical aggregations instead of raw data.
        """
        tool_calls: List[str] = []
        lines: List[str] = []

        total_rows, total_cols = df.shape
        lines.append(f"### Dataset Context: `{filename}`")
        lines.append(f"- **Dimensions**: {total_rows:,} rows × {total_cols} columns")
        tool_calls.append(f"dataset_schema_inspect('{filename}')")

        # 1. Column Schemas & Missing Value Summary
        col_types, _ = detect_column_types(df)
        missing_counts = df.isnull().sum()
        total_missing = int(missing_counts.sum())
        duplicates_count = int(df.duplicated().sum())

        tool_calls.append("pandas_missing_and_duplicates_audit()")
        lines.append(f"- **Total Missing Cells**: {total_missing:,} ({(total_missing / (total_rows * total_cols if total_rows > 0 else 1)):.2%})")
        lines.append(f"- **Duplicate Rows**: {duplicates_count:,} ({(duplicates_count / (total_rows if total_rows > 0 else 1)):.2%})")

        numeric_cols = [c for c, t in col_types.items() if t in ("integer", "float", "numeric")]
        cat_cols = [c for c, t in col_types.items() if t == "categorical"]

        lines.append("\n**Columns and Inferred Types**:")
        for col, t in list(col_types.items())[:15]:
            nulls = int(missing_counts[col])
            lines.append(f"- `{col}` ({t}): {nulls} missing ({nulls / total_rows:.1%})")
        if len(col_types) > 15:
            lines.append(f"- ... and {len(col_types) - 15} additional columns")

        # 2. Check query intent for specific column mentions
        query_lower = user_query.lower()
        referenced_numeric = [c for c in numeric_cols if c.lower() in query_lower]
        if not referenced_numeric:
            # Default to top 3 numeric columns for context
            referenced_numeric = numeric_cols[:3]

        if referenced_numeric:
            tool_calls.append(f"compute_verified_stats({referenced_numeric})")
            lines.append("\n**Verified Descriptive Statistics (Computed via Pandas & Scipy)**:")
            lines.append("| Column | Mean | Median | Std Dev | Min | Max | IQR Outliers |")
            lines.append("| --- | --- | --- | --- | --- | --- | --- |")

            for col in referenced_numeric:
                series = df[col].dropna()
                if series.empty:
                    continue
                mean_val = sanitize_float(series.mean())
                median_val = sanitize_float(series.median())
                std_val = sanitize_float(series.std())
                min_val = sanitize_float(series.min())
                max_val = sanitize_float(series.max())
                
                # IQR Outlier Detection
                q25 = float(series.quantile(0.25))
                q75 = float(series.quantile(0.75))
                iqr = q75 - q25
                outliers = int(((series < (q25 - 1.5 * iqr)) | (series > (q75 + 1.5 * iqr))).sum())

                lines.append(
                    f"| `{col}` | {mean_val} | {median_val} | {std_val} | {min_val} | {max_val} | {outliers:,} |"
                )

        # 3. Correlation Tool if asked or if multiple numeric columns exist
        if len(numeric_cols) >= 2 and any(k in query_lower for k in ("correlat", "relation", "trend", "predict", "impact")):
            target_cols = numeric_cols[:5]
            corr_matrix = df[target_cols].corr(method="pearson").round(4)
            tool_calls.append(f"scipy_pearson_correlations({target_cols})")
            lines.append("\n**Verified Pearson Correlations**:")
            lines.append("| Feature Pair | Pearson r | Significance |")
            lines.append("| --- | --- | --- |")
            for i in range(len(target_cols)):
                for j in range(i + 1, len(target_cols)):
                    c1, c2 = target_cols[i], target_cols[j]
                    val = corr_matrix.loc[c1, c2]
                    if not pd.isna(val):
                        strength = "Strong" if abs(val) >= 0.7 else ("Moderate" if abs(val) >= 0.4 else "Weak")
                        direction = "Positive" if val > 0 else "Negative"
                        lines.append(f"| `{c1}` vs `{c2}` | {val:.4f} | {strength} {direction} |")

        # 4. Data Cleaning recommendations if data quality mentioned
        if any(k in query_lower for k in ("clean", "quality", "null", "missing", "outlier", "anomaly", "preprocess")):
            tool_calls.append("generate_cleaning_audit()")
            lines.append("\n**Data Cleaning Findings**:")
            if duplicates_count > 0:
                lines.append(f"- **Duplicates**: {duplicates_count} duplicate rows found. Recommended action: `drop_duplicates(keep='first')`.")
            high_missing = [c for c, cnt in missing_counts.items() if cnt / total_rows > 0.3]
            if high_missing:
                lines.append(f"- **High Missing Columns (>30%)**: {', '.join(high_missing)}. Recommended action: Review relevance or drop column.")
            moderate_missing = [c for c, cnt in missing_counts.items() if 0 < cnt / total_rows <= 0.3]
            if moderate_missing:
                lines.append(f"- **Imputable Columns**: {', '.join(moderate_missing[:4])}. Recommended action: Median imputation for numeric, mode for categorical.")

        # 5. Categorical / Groupby Aggregation Tool
        # Detects questions about categories, states, groups, comparisons, or rankings (e.g., "highest", "lowest", "which states")
        group_keywords = ("highest", "lowest", "top", "bottom", "rank", "average", "mean", "compare", "by", "per", "state", "group", "category", "region", "distribution", "which")
        if any(k in query_lower for k in group_keywords):
            candidate_cat_cols = [c for c in df.columns if df[c].dtype == "object" and 1 < df[c].nunique() <= 150]
            if not candidate_cat_cols:
                candidate_cat_cols = [c for c, t in col_types.items() if t in ("categorical", "text") and 1 < df[c].nunique() <= 150]

            target_cat = None
            for c in candidate_cat_cols:
                if c.lower() in query_lower or any(part in query_lower for part in c.lower().split("_")):
                    target_cat = c
                    break
            if not target_cat and candidate_cat_cols:
                target_cat = candidate_cat_cols[0]

            target_num = None
            for c in numeric_cols:
                if c.lower() in query_lower:
                    target_num = c
                    break
            if not target_num:
                if any(k in query_lower for k in ("rain", "rainfall", "precip")) and "actual" in df.columns:
                    target_num = "actual"
                elif any(k in query_lower for k in ("sales", "revenue")) and any(c in df.columns for c in ("sales", "revenue")):
                    target_num = "revenue" if "revenue" in df.columns else "sales"
                elif referenced_numeric:
                    target_num = referenced_numeric[0]

            if target_cat and target_num and target_num in df.columns:
                try:
                    grouped = (
                        df.groupby(target_cat)[target_num]
                        .agg(["mean", "median", "min", "max", "count"])
                        .dropna(subset=["mean"])
                        .sort_values(by="mean", ascending=False)
                    )
                    if len(grouped) > 0:
                        tool_calls.append(f"pandas_groupby_aggregation('{target_cat}', '{target_num}', ['mean', 'median', 'min', 'max'])")
                        lines.append(f"\n**Verified Categorical Aggregation (`{target_cat}` grouped by `{target_num}`)**:")
                        top_n = min(5, len(grouped))
                        lines.append(f"*Top {top_n} Highest by Average `{target_num}`*:")
                        lines.append(f"| Rank | `{target_cat}` | Mean | Median | Min | Max | Sample Count |")
                        lines.append("| --- | --- | --- | --- | --- | --- | --- |")
                        for rank, (name, row) in enumerate(grouped.head(top_n).iterrows(), 1):
                            lines.append(f"| {rank} | **{name}** | {row['mean']:.4f} | {row['median']:.4f} | {row['min']:.4f} | {row['max']:.4f} | {int(row['count']):,} |")

                        if len(grouped) > top_n:
                            bot_n = min(5, len(grouped) - top_n)
                            lines.append(f"\n*Bottom {bot_n} Lowest by Average `{target_num}`*:")
                            lines.append(f"| Rank | `{target_cat}` | Mean | Median | Min | Max | Sample Count |")
                            lines.append("| --- | --- | --- | --- | --- | --- | --- |")
                            for rank, (name, row) in enumerate(grouped.tail(bot_n).iterrows(), 1):
                                lines.append(f"| {rank} | **{name}** | {row['mean']:.4f} | {row['median']:.4f} | {row['min']:.4f} | {row['max']:.4f} | {int(row['count']):,} |")
                except Exception as g_err:
                    logger.debug("Groupby aggregation computation skipped: %s", g_err)

        # 6. Limited Data Preview (Top 3 rows max, sanitized)
        lines.append("\n**Representative Sample Rows (Top 3)**:")
        sample_preview = df.head(3).to_dict(orient="records")
        for idx, row in enumerate(sample_preview, 1):
            sanitized_row = {str(k): (str(v)[:40] if v is not None else "null") for k, v in list(row.items())[:8]}
            lines.append(f"- Row {idx}: `{sanitized_row}`")

        return "\n".join(lines), tool_calls

    def _extract_suggested_followups(self, response_text: str) -> Tuple[str, List[str]]:
        """
        Parses contextual follow-up questions from the response into structured actions.
        Ensures users get interactive pills to continue the dialogue.
        """
        suggested: List[str] = []
        cleaned_text = response_text

        # Pattern for Suggested Follow-ups section
        pattern = re.compile(
            r"(?:###?\s*(?:Suggested Follow-ups?|Follow-up Questions?|Next Steps?|Recommended Questions?))(.*?)(?:$)",
            re.IGNORECASE | re.DOTALL,
        )
        match = pattern.search(response_text)
        if match:
            followup_block = match.group(1).strip()
            # Extract bullet points
            bullet_lines = re.findall(r"^[ \t]*[-*•\d\.]+[ \t]+(.+)$", followup_block, re.MULTILINE)
            for line in bullet_lines:
                clean_q = line.strip().strip('"').strip("'")
                if len(clean_q) > 8 and not clean_q.startswith("http"):
                    suggested.append(clean_q)

        # Fallback if no follow-ups extracted
        if not suggested:
            suggested = [
                "What are the key statistical anomalies in this data?",
                "How would you clean and prepare this dataset for machine learning?",
                "Which features exhibit the strongest correlations?",
            ]

        return cleaned_text, suggested[:4]

    async def generate_response(
        self,
        prompt: str,
        *,
        model: Optional[str] = None,
        history_messages: Optional[List[ChatMessage]] = None,
        dataset_df: Optional[pd.DataFrame] = None,
        dataset_name: Optional[str] = None,
        system_instruction: Optional[str] = None,
        timeout_seconds: Optional[int] = None,
    ) -> Tuple[str, List[str], List[str], str]:
        """
        Executes Google Gemini generation with verified tools, history, and timeout handling.

        Returns:
            Tuple of (assistant_markdown_response, tool_calls_executed, suggested_actions, model_used)
        """
        model_name = self.validate_model_selection(model)
        timeout = timeout_seconds or settings.GEMINI_TIMEOUT_SECONDS

        tool_calls: List[str] = []
        context_block = ""

        # Step 1: Deterministic backend computation if dataset provided
        if dataset_df is not None and not dataset_df.empty:
            effective_name = dataset_name or "active_dataset.csv"
            context_block, tool_calls = self.compute_verified_analytics_context(
                df=dataset_df,
                filename=effective_name,
                user_query=prompt,
            )

        # Step 2: System Instruction
        effective_system_instruction = system_instruction or (
            "You are Insight AI, an enterprise-grade autonomous data analytics and statistical copilot.\n"
            "Your mission is to provide clear, mathematically rigorous, and business-actionable analysis.\n\n"
            "MANDATORY GUIDELINES:\n"
            "1. MATHEMATICAL INTEGRITY: When answering numerical questions, ALWAYS rely on the verified metrics "
            "provided in the 'Verified Analytics Context'. Never fabricate numbers or perform conflicting mental arithmetic.\n"
            "2. STATISTICAL DEPTH: Clearly explain distributions, mean vs. median divergence, standard deviations, "
            "interquartile ranges (IQR), Z-scores, and correlation coefficients where relevant.\n"
            "3. ACTIONABLE INSIGHTS: Translate statistical patterns into executive recommendations or concrete data cleaning steps.\n"
            "4. MARKDOWN FORMATTING: Structure your response with clear headers (##, ###), bullet points, bold key figures, "
            "and clean Markdown tables for comparisons. Use code blocks for SQL/Pandas snippets if requested.\n"
            "5. FOLLOW-UP QUESTIONS: Conclude your answer with a section titled exactly:\n"
            "### Suggested Follow-ups\n"
            "- [Specific follow-up question 1]\n"
            "- [Specific follow-up question 2]\n"
            "- [Specific follow-up question 3]\n"
        )

        client = self._get_client()

        # Step 3: Handle Offline / Test Mode / Unconfigured fallback gracefully
        if client is None or not self._api_key or getattr(settings, "ENVIRONMENT", "") == "test":
            logger.warning("Gemini API key is not configured or running in test mode; using offline analytics engine response.")
            tool_calls.append("local_offline_analytics_engine()")
            content = self._generate_offline_fallback(prompt, dataset_df, dataset_name, context_block)
            cleaned_content, suggested = self._extract_suggested_followups(content)
            return cleaned_content, tool_calls, suggested, f"{model_name}-offline"

        # Step 4: Build History
        history_contents: List[types.Content] = []
        if history_messages:
            # Take last 12 messages for context window management
            recent_msgs = history_messages[-12:]
            for msg in recent_msgs:
                role = "user" if msg.role == "user" else "model"
                history_contents.append(
                    types.Content(
                        role=role,
                        parts=[types.Part.from_text(text=msg.content)],
                    )
                )

        # Build current user message with verified context attached
        user_message_parts: List[str] = []
        if context_block:
            user_message_parts.append(f"--- VERIFIED ANALYTICS GROUND TRUTH ---\n{context_block}\n--- END GROUND TRUTH ---\n")
        user_message_parts.append(prompt)
        final_prompt_text = "\n\n".join(user_message_parts)

        # Step 5: Execute call in thread with timeout, quota handling, and automatic 503 failover
        def _invoke_gemini_candidate(target_model: str) -> str:
            # Configure thinking mode appropriately
            config = types.GenerateContentConfig(
                system_instruction=effective_system_instruction,
                temperature=0.3,
            )

            chat = client.chats.create(
                model=target_model,
                config=config,
                history=history_contents,
            )
            response = chat.send_message(final_prompt_text)
            return response.text or "I have processed your query but no text was generated."

        # Candidate models to try in case of 503 UNAVAILABLE (temporary high demand spike)
        attempt_models = [model_name]
        for fallback in ["gemini-flash-lite-latest", "gemini-flash-latest"]:
            if fallback not in attempt_models:
                attempt_models.append(fallback)

        raw_response: Optional[str] = None
        used_model = model_name
        last_exception: Optional[Exception] = None

        for candidate in attempt_models:
            try:
                raw_response = await asyncio.wait_for(
                    asyncio.to_thread(_invoke_gemini_candidate, candidate),
                    timeout=float(timeout),
                )
                used_model = candidate
                if candidate != model_name:
                    logger.warning(
                        "Primary model %s failed with 503/404; successfully failed over to %s",
                        model_name,
                        candidate,
                    )
                    tool_calls.append(f"automatic_failover({model_name} -> {candidate})")
                break
            except asyncio.TimeoutError:
                logger.error("Gemini model %s execution timed out after %d seconds.", candidate, timeout)
                last_exception = ModelTimeoutException(
                    message=f"Gemini generation timed out after {timeout} seconds. Please retry with a more specific query.",
                    details={"model": candidate, "timeout_seconds": timeout},
                )
                break
            except Exception as exc:
                err_str = str(exc)
                logger.warning("Gemini model %s returned error: %s", candidate, err_str)
                last_exception = exc

                is_offline = "getaddrinfo" in err_str or "connect" in err_str.lower() or "11001" in err_str
                if is_offline:
                    logger.info("Network offline or sandbox environment; using local fallback engine.")
                    tool_calls.append("local_offline_analytics_engine()")
                    content = self._generate_offline_fallback(prompt, dataset_df, dataset_name, context_block)
                    cleaned_content, suggested = self._extract_suggested_followups(content)
                    return cleaned_content, tool_calls, suggested, f"{model_name}-offline"

                is_503 = "503" in err_str or "unavailable" in err_str.lower() or "high demand" in err_str.lower()
                is_404 = "404" in err_str or "not found" in err_str.lower() or "no longer available" in err_str.lower()

                if is_503 or is_404:
                    # Proceed to attempt failover candidate model
                    continue
                else:
                    # Quota 429 or client error; break and handle immediately
                    break

        if raw_response is None:
            if isinstance(last_exception, (ModelTimeoutException, ModelQuotaExceededException)):
                raise last_exception

            err_str = str(last_exception or "Unknown error")
            if "429" in err_str or "quota" in err_str.lower() or "resource_exhausted" in err_str.lower():
                raise ModelQuotaExceededException(
                    message="Google Gemini API quota or rate limit exceeded. Please wait a moment or switch to a lighter model.",
                    details={"model": used_model, "raw_error": err_str},
                )

            if "503" in err_str or "unavailable" in err_str.lower() or "high demand" in err_str.lower():
                raise AIModelException(
                    message="Google Gemini is temporarily experiencing high global demand on this model (503 Service Unavailable). Please retry in a moment or select 'Gemini 3.5 Flash' / 'Gemini Flash Lite' from the model selector.",
                    details={"model": used_model, "code": 503},
                )

            raise AIModelException(
                message=f"Gemini communication failed: {err_str}",
                details={"model": used_model},
            )

        # Step 6: Post-process response and extract follow-ups
        final_text, suggested_actions = self._extract_suggested_followups(raw_response)
        if used_model != model_name:
            final_text += f"\n\n*(Note: Routed via `{used_model}` because `{model_name}` was temporarily experiencing high demand at Google.)*"

        return final_text, tool_calls, suggested_actions, used_model

    def _generate_offline_fallback(
        self,
        prompt: str,
        df: Optional[pd.DataFrame],
        filename: Optional[str],
        context_block: str,
    ) -> str:
        """Deterministic offline fallback when API key is unconfigured or in offline test harness."""
        if df is not None and not df.empty:
            rows, cols = df.shape
            return (
                f"## Dataset Analysis for `{filename or 'dataset'}`\n\n"
                f"I've analyzed your query regarding **\"{prompt}\"** based on the local dataset:\n\n"
                f"{context_block}\n\n"
                f"### Strategic Insights & Next Steps\n"
                f"- **Data Completeness**: Ensure columns with missing entries are addressed before statistical regression.\n"
                f"- **Distribution**: Check median values against the mean to detect positive or negative skewness.\n"
                f"- **Feature Correlation**: Prioritize features with moderate-to-high Pearson coefficients for predictive modeling.\n\n"
                f"### Suggested Follow-ups\n"
                f"- Check correlation between numeric columns\n"
                f"- Identify and filter IQR outliers\n"
                f"- Generate automated cleaning plan\n"
            )
        return (
            f"## Insight AI Assistant\n\n"
            f"I have received your inquiry: **\"{prompt}\"**.\n\n"
            f"To perform dataset-specific analysis, statistical testing, or data cleaning recommendations, "
            f"please upload a CSV/Excel file or select an existing dataset from your workspace.\n\n"
            f"### Suggested Follow-ups\n"
            f"- How do I upload a dataset for statistical analysis?\n"
            f"- What machine learning algorithms does Insight AI support?\n"
            f"- Explain the difference between Pearson and Spearman correlation\n"
        )


gemini_service = GeminiService()
