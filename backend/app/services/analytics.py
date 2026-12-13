import io
import math
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple, Union

import numpy as np
import pandas as pd
from scipy import stats

try:
    from app.core.exceptions import ValidationException
    from app.core.logging import logger
    from app.schemas.analytics import (
        CategoryFrequency,
        CategoricalColumnStats,
        CleaningChangesSummary,
        CleaningRecommendation,
        ColumnMissingDetail,
        CorrelationPair,
        CorrelationResponse,
        DataCleaningRequest,
        DataQualityScore,
        DescriptiveStatisticsResponse,
        DatasetProfileResponse,
        DuplicateSummary,
        MissingSummary,
        NumericColumnStats,
    )
except ImportError:
    from backend.app.core.exceptions import ValidationException
    from backend.app.core.logging import logger
    from backend.app.schemas.analytics import (
        CategoryFrequency,
        CategoricalColumnStats,
        CleaningChangesSummary,
        CleaningRecommendation,
        ColumnMissingDetail,
        CorrelationPair,
        CorrelationResponse,
        DataCleaningRequest,
        DataQualityScore,
        DescriptiveStatisticsResponse,
        DatasetProfileResponse,
        DuplicateSummary,
        MissingSummary,
        NumericColumnStats,
    )


def sanitize_float(val: Any) -> Optional[float]:
    """Ensures numeric values are JSON-compliant (NaN/Inf converted to None)."""
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, 4)
    except (ValueError, TypeError):
        return None


def load_dataframe_from_bytes(file_bytes: bytes, filename: str) -> pd.DataFrame:
    """Reads CSV or Excel bytes into a Pandas DataFrame with safe encodings."""
    if len(file_bytes) == 0:
        raise ValidationException("The dataset file is empty (0 bytes).", details={"filename": filename})

    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext == "csv":
        encodings = ["utf-8", "utf-8-sig", "latin-1", "cp1252"]
        df = None
        for enc in encodings:
            try:
                df = pd.read_csv(io.BytesIO(file_bytes), encoding=enc, sep=None, engine="python")
                break
            except Exception:
                try:
                    df = pd.read_csv(io.BytesIO(file_bytes), encoding=enc)
                    break
                except Exception:
                    continue

        if df is None:
            raise ValidationException(
                message="Unable to parse CSV file. Ensure it is a valid delimiter-separated table.",
                details={"filename": filename},
            )
        return df

    elif ext in ("xlsx", "xls"):
        try:
            return pd.read_excel(io.BytesIO(file_bytes), engine="openpyxl")
        except Exception as e:
            raise ValidationException(
                message=f"Unable to read Excel workbook: {str(e)}",
                details={"filename": filename},
            )
    else:
        raise ValidationException(
            message=f"Unsupported format for tabular analytics: '.{ext}'. Supported: CSV, XLSX.",
            details={"filename": filename},
        )


def detect_column_types(df: pd.DataFrame) -> Tuple[Dict[str, str], Dict[str, str]]:
    """
    Infers high-level and raw data types for each column in the DataFrame.
    Returns: (column_types, raw_dtypes)
    """
    column_types: Dict[str, str] = {}
    raw_dtypes: Dict[str, str] = {}

    for col in df.columns:
        s = df[col]
        raw_dtypes[col] = str(s.dtype)

        if pd.api.types.is_bool_dtype(s):
            column_types[col] = "boolean"
        elif pd.api.types.is_numeric_dtype(s):
            column_types[col] = "numeric"
        elif pd.api.types.is_datetime64_any_dtype(s):
            column_types[col] = "datetime"
        else:
            # Check if strings can be parsed as dates
            non_null = s.dropna()
            if len(non_null) > 0 and len(non_null) <= 500:
                try:
                    pd.to_datetime(non_null.head(50), format="mixed")
                    column_types[col] = "datetime"
                    continue
                except Exception:
                    pass

            # Distinguish categorical (low cardinality) vs free text (high cardinality)
            unique_ratio = s.nunique(dropna=True) / max(len(non_null), 1)
            if unique_ratio < 0.2 or s.nunique(dropna=True) <= 20:
                column_types[col] = "categorical"
            else:
                column_types[col] = "text"

    return column_types, raw_dtypes


def compute_data_quality_score(
    df: pd.DataFrame,
    missing_pct: float,
    dup_pct: float,
    outlier_pct: float,
) -> DataQualityScore:
    """
    Computes a composite data quality score (0 - 100) based on documented methodology:
    - Completeness (40% weight): 100 - missing_percentage
    - Uniqueness (30% weight): 100 - duplicate_rows_percentage
    - Validity / Outlier Impact (20% weight): 100 - outlier_percentage
    - Consistency (10% weight): Penalizes empty columns or uniform zero-variance columns.
    """
    completeness = max(0.0, min(100.0, 100.0 - missing_pct))
    uniqueness = max(0.0, min(100.0, 100.0 - dup_pct))
    validity = max(0.0, min(100.0, 100.0 - (outlier_pct * 1.5)))

    # Consistency penalty: columns with 100% missing or constant values
    consistency_penalty = 0.0
    for col in df.columns:
        if df[col].isnull().all():
            consistency_penalty += 25.0
        elif df[col].nunique(dropna=True) <= 1 and len(df) > 1:
            consistency_penalty += 10.0
    consistency = max(0.0, 100.0 - min(consistency_penalty, 100.0))

    overall = round(
        (completeness * 0.40) + (uniqueness * 0.30) + (validity * 0.20) + (consistency * 0.10),
        2,
    )
    overall = max(0.0, min(100.0, overall))

    if overall >= 90.0:
        grade = "A"
    elif overall >= 80.0:
        grade = "B"
    elif overall >= 70.0:
        grade = "C"
    elif overall >= 60.0:
        grade = "D"
    else:
        grade = "F"

    methodology = (
        "Insight AI Composite Data Quality Index (0-100) = (0.40 × Completeness) + "
        "(0.30 × Uniqueness) + (0.20 × Validity) + (0.10 × Consistency). "
        f"Completeness ({completeness:.2f}%) measures missing cell ratio; Uniqueness ({uniqueness:.2f}%) "
        f"measures duplicate row absence; Validity ({validity:.2f}%) evaluates 1.5×IQR boundary conformity; "
        f"Consistency ({consistency:.2f}%) assesses non-trivial column variance."
    )

    return DataQualityScore(
        overall_score=overall,
        grade=grade,
        completeness_score=round(completeness, 2),
        uniqueness_score=round(uniqueness, 2),
        validity_score=round(validity, 2),
        consistency_score=round(consistency, 2),
        methodology=methodology,
    )


def generate_recommendations(
    df: pd.DataFrame,
    missing_summary: MissingSummary,
    duplicate_summary: DuplicateSummary,
    column_types: Dict[str, str],
    numeric_stats: Dict[str, NumericColumnStats],
) -> List[CleaningRecommendation]:
    """Generates rule-based data cleaning recommendations grounded in dataset profile."""
    recs: List[CleaningRecommendation] = []

    # 1. Duplicates
    if duplicate_summary.duplicate_rows_count > 0:
        recs.append(
            CleaningRecommendation(
                id="rec_duplicates",
                type="duplicates",
                severity="high" if duplicate_summary.duplicate_percentage > 5 else "medium",
                column=None,
                title="Remove Duplicate Rows",
                message=(
                    f"Detected {duplicate_summary.duplicate_rows_count:,} duplicate rows "
                    f"({duplicate_summary.duplicate_percentage:.1f}% of total). Removing duplicates "
                    "prevents bias in statistical aggregates and model training."
                ),
                suggested_action="drop_duplicates",
            )
        )

    # 2. Missing Values
    for item in missing_summary.columns_with_missing:
        col = item.column
        pct = item.missing_percentage
        ctype = column_types.get(col, "numeric")

        if pct >= 50.0:
            recs.append(
                CleaningRecommendation(
                    id=f"rec_missing_drop_{col}",
                    type="missing_values",
                    severity="high",
                    column=col,
                    title=f"Consider Dropping Column '{col}'",
                    message=(
                        f"Column '{col}' has {item.missing_count:,} missing values ({pct:.1f}%). "
                        "Because over half the data is missing, imputation may introduce artificial noise."
                    ),
                    suggested_action=f"drop_column:{col}",
                )
            )
        elif pct > 0:
            action = "impute_median" if ctype == "numeric" else "impute_mode"
            recs.append(
                CleaningRecommendation(
                    id=f"rec_missing_impute_{col}",
                    type="missing_values",
                    severity="medium" if pct > 15 else "low",
                    column=col,
                    title=f"Impute Missing Values in '{col}'",
                    message=(
                        f"Column '{col}' has {item.missing_count:,} missing cells ({pct:.1f}%). "
                        f"Recommended strategy: {action.replace('_', ' ').capitalize()}."
                    ),
                    suggested_action=f"{action}:{col}",
                )
            )

    # 3. Outliers in numeric columns
    for col, stat in numeric_stats.items():
        if stat.iqr_outliers_count > 0 and stat.iqr_outliers_percentage > 3.0:
            recs.append(
                CleaningRecommendation(
                    id=f"rec_outliers_{col}",
                    type="outliers",
                    severity="medium",
                    column=col,
                    title=f"Review Outliers in '{col}'",
                    message=(
                        f"Found {stat.iqr_outliers_count:,} outliers ({stat.iqr_outliers_percentage:.1f}%) "
                        f"outside bounds [{stat.iqr_lower_bound:.2f}, {stat.iqr_upper_bound:.2f}]. "
                        f"Also found {stat.z_score_anomalies_count:,} points with |Z-Score| > 3."
                    ),
                    suggested_action=f"clip_outliers:{col}",
                )
            )

    # 4. Zero-variance / constant columns
    for col in df.columns:
        if df[col].nunique(dropna=True) <= 1 and len(df) > 1:
            recs.append(
                CleaningRecommendation(
                    id=f"rec_constant_{col}",
                    type="constant_column",
                    severity="low",
                    column=col,
                    title=f"Drop Constant Column '{col}'",
                    message=f"Column '{col}' has zero variance (all values are identical). It carries no predictive signal.",
                    suggested_action=f"drop_column:{col}",
                )
            )

    return recs


def calculate_descriptive_stats(
    df: pd.DataFrame,
    column_types: Dict[str, str],
) -> Tuple[Dict[str, NumericColumnStats], Dict[str, CategoricalColumnStats], float]:
    """
    Computes rigorous descriptive statistics:
    - Mean, median, mode, min, max, std, variance, skewness, kurtosis
    - Q1, Q3, IQR, bounds, IQR outliers count/percentage
    - Z-Score anomaly count/percentage (|z| > 3)
    - Categorical frequencies and cardinality ratios
    """
    numeric_stats: Dict[str, NumericColumnStats] = {}
    categorical_stats: Dict[str, CategoricalColumnStats] = {}
    total_outliers_count = 0
    total_numeric_points = 0

    # 1. Numeric statistics
    numeric_cols = [c for c, t in column_types.items() if t == "numeric"]
    for col in numeric_cols:
        series = pd.to_numeric(df[col], errors="coerce")
        clean_s = series.dropna()
        n = len(clean_s)
        missing_count = int(series.isnull().sum())

        if n == 0:
            numeric_stats[col] = NumericColumnStats(
                column=col,
                count=0,
                missing_count=missing_count,
            )
            continue

        mean_val = sanitize_float(clean_s.mean())
        median_val = sanitize_float(clean_s.median())
        mode_s = clean_s.mode()
        mode_val = sanitize_float(mode_s.iloc[0]) if not mode_s.empty else None
        min_val = sanitize_float(clean_s.min())
        max_val = sanitize_float(clean_s.max())
        std_val = sanitize_float(clean_s.std(ddof=1)) if n > 1 else 0.0
        var_val = sanitize_float(clean_s.var(ddof=1)) if n > 1 else 0.0

        # Skewness and Kurtosis via Scipy
        skew_val = sanitize_float(stats.skew(clean_s, bias=False)) if n > 2 else 0.0
        kurt_val = sanitize_float(stats.kurtosis(clean_s, bias=False)) if n > 3 else 0.0

        # Quantiles & IQR Outliers
        q1 = float(clean_s.quantile(0.25))
        q3 = float(clean_s.quantile(0.75))
        iqr = q3 - q1
        lower_bound = q1 - (1.5 * iqr)
        upper_bound = q3 + (1.5 * iqr)

        iqr_mask = (clean_s < lower_bound) | (clean_s > upper_bound)
        iqr_outliers_cnt = int(iqr_mask.sum())
        iqr_outliers_pct = round((iqr_outliers_cnt / n) * 100.0, 2)

        # Z-Score Anomaly Detection (|z| > 3)
        z_anomalies_cnt = 0
        if n > 3 and std_val and std_val > 0:
            try:
                z_scores = np.abs(stats.zscore(clean_s, nan_policy="omit"))
                z_anomalies_cnt = int(np.sum(z_scores > 3.0))
            except Exception:
                z_anomalies_cnt = 0
        z_anomalies_pct = round((z_anomalies_cnt / n) * 100.0, 2)

        total_outliers_count += iqr_outliers_cnt
        total_numeric_points += n

        numeric_stats[col] = NumericColumnStats(
            column=col,
            count=n,
            missing_count=missing_count,
            mean=mean_val,
            median=median_val,
            mode=mode_val,
            min=min_val,
            max=max_val,
            std=std_val,
            variance=var_val,
            skewness=skew_val,
            kurtosis=kurt_val,
            q1=sanitize_float(q1),
            q3=sanitize_float(q3),
            iqr=sanitize_float(iqr),
            iqr_lower_bound=sanitize_float(lower_bound),
            iqr_upper_bound=sanitize_float(upper_bound),
            iqr_outliers_count=iqr_outliers_cnt,
            iqr_outliers_percentage=iqr_outliers_pct,
            z_score_anomalies_count=z_anomalies_cnt,
            z_score_anomalies_percentage=z_anomalies_pct,
        )

    # 2. Categorical statistics
    cat_cols = [c for c, t in column_types.items() if t in ("categorical", "boolean", "text")]
    for col in cat_cols:
        s = df[col]
        total_cnt = len(s)
        missing_cnt = int(s.isnull().sum())
        clean_s = s.dropna().astype(str)
        n = len(clean_s)

        if n == 0:
            categorical_stats[col] = CategoricalColumnStats(
                column=col,
                total_count=total_cnt,
                missing_count=missing_cnt,
                unique_count=0,
                cardinality_ratio=0.0,
                mode=None,
                top_frequencies=[],
            )
            continue

        unique_cnt = int(clean_s.nunique())
        card_ratio = round(unique_cnt / max(total_cnt, 1), 4)
        mode_val = clean_s.mode().iloc[0] if not clean_s.empty else None

        val_counts = clean_s.value_counts().head(10)
        freq_list: List[CategoryFrequency] = []
        for val, count in val_counts.items():
            freq_list.append(
                CategoryFrequency(
                    value=str(val),
                    count=int(count),
                    percentage=round((count / n) * 100.0, 2),
                )
            )

        categorical_stats[col] = CategoricalColumnStats(
            column=col,
            total_count=total_cnt,
            missing_count=missing_cnt,
            unique_count=unique_cnt,
            cardinality_ratio=card_ratio,
            mode=mode_val,
            top_frequencies=freq_list,
        )

    outlier_pct = round((total_outliers_count / max(total_numeric_points, 1)) * 100.0, 2)
    return numeric_stats, categorical_stats, outlier_pct


def calculate_correlations(
    df: pd.DataFrame,
    column_types: Dict[str, str],
    dataset_id: uuid.UUID,
    filename: str,
) -> CorrelationResponse:
    """Computes Pearson and Spearman correlation matrices across numeric features."""
    numeric_cols = [c for c, t in column_types.items() if t == "numeric"]
    num_df = df[numeric_cols].apply(pd.to_numeric, errors="coerce")

    # Drop columns that have zero variance or all nulls
    valid_cols = [c for c in numeric_cols if num_df[c].nunique(dropna=True) > 1]

    pearson_matrix: Dict[str, Dict[str, Optional[float]]] = {}
    spearman_matrix: Dict[str, Dict[str, Optional[float]]] = {}
    top_pairs: List[CorrelationPair] = []

    if len(valid_cols) >= 2:
        clean_num_df = num_df[valid_cols]
        p_corr = clean_num_df.corr(method="pearson")
        s_corr = clean_num_df.corr(method="spearman")

        for c1 in valid_cols:
            pearson_matrix[c1] = {}
            spearman_matrix[c1] = {}
            for c2 in valid_cols:
                p_val = sanitize_float(p_corr.loc[c1, c2])
                s_val = sanitize_float(s_corr.loc[c1, c2])
                pearson_matrix[c1][c2] = p_val
                spearman_matrix[c1][c2] = s_val

        # Find top unique correlation pairs (excluding self-correlation)
        seen_pairs = set()
        for i, c1 in enumerate(valid_cols):
            for c2 in valid_cols[i + 1 :]:
                pair_key = tuple(sorted([c1, c2]))
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)

                p = pearson_matrix[c1].get(c2)
                s = spearman_matrix[c1].get(c2)
                if p is not None and s is not None:
                    abs_p = abs(p)
                    if abs_p >= 0.7:
                        rel = "strong_positive" if p > 0 else "strong_negative"
                    elif abs_p >= 0.4:
                        rel = "moderate_positive" if p > 0 else "moderate_negative"
                    else:
                        rel = "weak"

                    top_pairs.append(
                        CorrelationPair(
                            column_x=c1,
                            column_y=c2,
                            pearson=p,
                            spearman=s,
                            relationship=rel,
                        )
                    )

        top_pairs.sort(key=lambda x: abs(x.pearson), reverse=True)

    return CorrelationResponse(
        success=True,
        dataset_id=dataset_id,
        filename=filename,
        columns=valid_cols,
        pearson_matrix=pearson_matrix,
        spearman_matrix=spearman_matrix,
        top_correlations=top_pairs[:20],
    )


def profile_dataset(
    file_bytes: bytes,
    filename: str,
    dataset_id: uuid.UUID,
) -> DatasetProfileResponse:
    """Executes end-to-end automated profiling on the tabular dataset."""
    df = load_dataframe_from_bytes(file_bytes, filename)
    # Clean column headers
    df.columns = [str(c).strip() if str(c).strip() else f"Unnamed_{i}" for i, c in enumerate(df.columns)]

    total_rows = int(len(df))
    total_cols = int(len(df.columns))
    file_size_bytes = len(file_bytes)

    column_types, raw_dtypes = detect_column_types(df)

    # Missing analysis
    total_cells = max(total_rows * total_cols, 1)
    missing_counts = df.isnull().sum()
    total_missing = int(missing_counts.sum())
    missing_pct = round((total_missing / total_cells) * 100.0, 2)
    rows_with_missing = int((df.isnull().any(axis=1)).sum())

    missing_cols_detail: List[ColumnMissingDetail] = []
    for col in df.columns:
        cnt = int(missing_counts[col])
        if cnt > 0:
            missing_cols_detail.append(
                ColumnMissingDetail(
                    column=col,
                    missing_count=cnt,
                    missing_percentage=round((cnt / max(total_rows, 1)) * 100.0, 2),
                )
            )
    missing_cols_detail.sort(key=lambda x: x.missing_percentage, reverse=True)

    missing_summary = MissingSummary(
        total_missing_cells=total_missing,
        total_cells=total_cells,
        missing_percentage=missing_pct,
        rows_with_any_missing=rows_with_missing,
        columns_with_missing=missing_cols_detail,
    )

    # Duplicate analysis
    dup_cnt = int(df.duplicated().sum())
    dup_pct = round((dup_cnt / max(total_rows, 1)) * 100.0, 2)
    dup_summary = DuplicateSummary(
        duplicate_rows_count=dup_cnt,
        duplicate_percentage=dup_pct,
    )

    # Compute descriptive stats and outlier rates for quality index
    numeric_stats, categorical_stats, outlier_pct = calculate_descriptive_stats(df, column_types)

    # Quality score
    quality = compute_data_quality_score(df, missing_pct, dup_pct, outlier_pct)

    # Cleaning recommendations
    recommendations = generate_recommendations(df, missing_summary, dup_summary, column_types, numeric_stats)

    # First 20 rows sanitized
    preview_df = df.head(20).copy()
    preview_df = preview_df.replace({np.nan: None})
    preview_df = preview_df.map(
        lambda val: None if (isinstance(val, float) and (np.isnan(val) or np.isinf(val))) else val
    )
    preview_rows = preview_df.to_dict(orient="records")

    return DatasetProfileResponse(
        success=True,
        dataset_id=dataset_id,
        filename=filename,
        total_rows=total_rows,
        total_columns=total_cols,
        file_size_bytes=file_size_bytes,
        column_names=list(df.columns),
        column_types=column_types,
        raw_dtypes=raw_dtypes,
        missing_summary=missing_summary,
        duplicate_summary=dup_summary,
        data_quality=quality,
        recommendations=recommendations,
        preview_rows=preview_rows,
        profiled_at=datetime.now(timezone.utc),
    )


def execute_data_cleaning(
    file_bytes: bytes,
    filename: str,
    request: DataCleaningRequest,
) -> Tuple[pd.DataFrame, bytes, CleaningChangesSummary]:
    """
    Executes a deterministic cleaning pipeline on the dataset:
    - Does not modify the original dataset.
    - Applies duplicate removal, missing value handling, outlier clipping, and type conversions.
    - Returns: (cleaned_df, cleaned_file_bytes, changes_summary)
    """
    original_df = load_dataframe_from_bytes(file_bytes, filename)
    df = original_df.copy()

    rows_before = len(df)
    cols_before = len(df.columns)
    missing_before = int(df.isnull().sum().sum())
    dup_before = int(df.duplicated().sum())

    col_types, _ = detect_column_types(df)
    _, _, outlier_pct_before = calculate_descriptive_stats(df, col_types)
    quality_before = compute_data_quality_score(
        df,
        missing_pct=(missing_before / max(rows_before * cols_before, 1)) * 100.0,
        dup_pct=(dup_before / max(rows_before, 1)) * 100.0,
        outlier_pct=outlier_pct_before,
    )

    applied_transforms: List[str] = []

    # 1. Duplicate Removal
    if request.drop_duplicates and dup_before > 0:
        keep = "first" if request.drop_duplicate_keep == "first" else "last"
        df = df.drop_duplicates(keep=keep)
        applied_transforms.append(f"Dropped {dup_before} duplicate rows (kept {keep})")

    # 2. Type Conversions
    if request.type_conversions:
        for col, target_t in request.type_conversions.items():
            if col in df.columns:
                try:
                    if target_t == "numeric":
                        df[col] = pd.to_numeric(df[col], errors="coerce")
                        applied_transforms.append(f"Converted '{col}' to numeric")
                    elif target_t == "integer":
                        df[col] = pd.to_numeric(df[col], errors="coerce").round().astype("Int64")
                        applied_transforms.append(f"Converted '{col}' to nullable integer")
                    elif target_t == "datetime":
                        df[col] = pd.to_datetime(df[col], errors="coerce")
                        applied_transforms.append(f"Converted '{col}' to datetime")
                    elif target_t == "string":
                        df[col] = df[col].astype(str)
                        applied_transforms.append(f"Converted '{col}' to string")
                    elif target_t == "boolean":
                        df[col] = df[col].astype(bool)
                        applied_transforms.append(f"Converted '{col}' to boolean")
                except Exception as e:
                    logger.warning("Type conversion failed for %s to %s: %s", col, target_t, e)

    # 3. Missing Value Handling
    # 3A. Column-specific strategies first
    if request.column_missing_strategies:
        for col, strat in request.column_missing_strategies.items():
            if col not in df.columns:
                continue

            if strat == "drop_column":
                df = df.drop(columns=[col])
                applied_transforms.append(f"Dropped column '{col}'")
            elif strat == "impute_mean":
                if pd.api.types.is_numeric_dtype(df[col]):
                    m = df[col].mean()
                    df[col] = df[col].fillna(m)
                    applied_transforms.append(f"Imputed missing in '{col}' with mean ({m:.2f})")
            elif strat == "impute_median":
                if pd.api.types.is_numeric_dtype(df[col]):
                    med = df[col].median()
                    df[col] = df[col].fillna(med)
                    applied_transforms.append(f"Imputed missing in '{col}' with median ({med:.2f})")
            elif strat == "impute_mode":
                mode_s = df[col].mode()
                if not mode_s.empty:
                    df[col] = df[col].fillna(mode_s.iloc[0])
                    applied_transforms.append(f"Imputed missing in '{col}' with mode ({mode_s.iloc[0]})")
            elif strat == "impute_zero":
                df[col] = df[col].fillna(0)
                applied_transforms.append(f"Imputed missing in '{col}' with 0")
            elif strat == "impute_unknown":
                df[col] = df[col].fillna("Unknown")
                applied_transforms.append(f"Imputed missing in '{col}' with 'Unknown'")

    # 3B. Global strategy for remaining columns
    if request.global_missing_strategy:
        strat = request.global_missing_strategy
        if strat == "drop_rows":
            before_drop = len(df)
            df = df.dropna()
            applied_transforms.append(f"Dropped {before_drop - len(df)} rows with missing values")
        elif strat == "drop_columns":
            thresh_pct = request.drop_columns_threshold_pct
            for col in list(df.columns):
                null_pct = (df[col].isnull().sum() / max(len(df), 1)) * 100.0
                if null_pct > thresh_pct:
                    df = df.drop(columns=[col])
                    applied_transforms.append(f"Dropped column '{col}' ({null_pct:.1f}% missing > {thresh_pct}%)")
        elif strat == "impute_mean":
            for col in df.select_dtypes(include=[np.number]).columns:
                if df[col].isnull().any():
                    df[col] = df[col].fillna(df[col].mean())
            applied_transforms.append("Imputed remaining numeric missing values with column means")
        elif strat == "impute_median":
            for col in df.select_dtypes(include=[np.number]).columns:
                if df[col].isnull().any():
                    df[col] = df[col].fillna(df[col].median())
            applied_transforms.append("Imputed remaining numeric missing values with column medians")
        elif strat == "impute_mode":
            for col in df.columns:
                if df[col].isnull().any():
                    mode_s = df[col].mode()
                    if not mode_s.empty:
                        df[col] = df[col].fillna(mode_s.iloc[0])
            applied_transforms.append("Imputed remaining missing values with column modes")

    # 4. Outlier Handling (IQR Clipping or Dropping)
    if request.outlier_handling:
        for col, action in request.outlier_handling.items():
            if col in df.columns and pd.api.types.is_numeric_dtype(df[col]):
                q1 = df[col].quantile(0.25)
                q3 = df[col].quantile(0.75)
                iqr = q3 - q1
                lower = q1 - (1.5 * iqr)
                upper = q3 + (1.5 * iqr)

                if action == "clip":
                    df[col] = df[col].clip(lower=lower, upper=upper)
                    applied_transforms.append(f"Capped outliers in '{col}' to IQR range [{lower:.2f}, {upper:.2f}]")
                elif action == "drop":
                    before_out = len(df)
                    df = df[(df[col] >= lower) & (df[col] <= upper)]
                    applied_transforms.append(f"Dropped {before_out - len(df)} outlier rows from '{col}'")

    rows_after = len(df)
    cols_after = len(df.columns)
    missing_after = int(df.isnull().sum().sum())
    dup_after = int(df.duplicated().sum())

    # Compute quality score after cleaning
    new_types, _ = detect_column_types(df)
    _, _, outlier_pct_after = calculate_descriptive_stats(df, new_types)
    quality_after = compute_data_quality_score(
        df,
        missing_pct=(missing_after / max(rows_after * cols_after, 1)) * 100.0,
        dup_pct=(dup_after / max(rows_after, 1)) * 100.0,
        outlier_pct=outlier_pct_after,
    )

    changes = CleaningChangesSummary(
        rows_before=rows_before,
        rows_after=rows_after,
        rows_removed=rows_before - rows_after,
        cols_before=cols_before,
        cols_after=cols_after,
        cols_removed=cols_before - cols_after,
        missing_before=missing_before,
        missing_after=missing_after,
        missing_resolved=missing_before - missing_after,
        duplicates_before=dup_before,
        duplicates_after=dup_after,
        duplicates_removed=dup_before - dup_after,
        quality_score_before=quality_before.overall_score,
        quality_score_after=quality_after.overall_score,
        transformations_applied=applied_transforms,
    )

    # Serialize cleaned dataframe to bytes
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "csv"
    if ext in ("xlsx", "xls"):
        buf = io.BytesIO()
        df.to_excel(buf, index=False, engine="openpyxl")
        cleaned_bytes = buf.getvalue()
    else:
        buf = io.StringIO()
        df.to_csv(buf, index=False)
        cleaned_bytes = buf.getvalue().encode("utf-8")

    return df, cleaned_bytes, changes
