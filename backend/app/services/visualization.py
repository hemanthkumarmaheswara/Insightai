import math
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

from app.core.logging import logger
from app.schemas.analytics import (
    ChartDataRequest,
    ChartDataResponse,
    ChartFilter,
    ChartSuggestion,
)
from app.services.analytics import detect_column_types, sanitize_float


def apply_filters(df: pd.DataFrame, filters: List[ChartFilter]) -> Tuple[pd.DataFrame, List[str]]:
    """Applies column-based filtering safely to a DataFrame."""
    filtered_df = df.copy()
    warnings: List[str] = []

    if not filters:
        return filtered_df, warnings

    for f in filters:
        col = f.column
        if col not in filtered_df.columns:
            warnings.append(f"Filter column '{col}' does not exist in dataset. Filter skipped.")
            continue

        op = f.operator.lower()
        val = f.value

        try:
            series = filtered_df[col]
            # Convert filter value to match series dtype if numeric
            if pd.api.types.is_numeric_dtype(series):
                try:
                    num_val = float(val) if val is not None else None
                except (ValueError, TypeError):
                    num_val = None

                if num_val is None and op not in ("in", "contains"):
                    warnings.append(f"Invalid numeric filter value '{val}' for column '{col}'.")
                    continue

                if op == "eq":
                    filtered_df = filtered_df[series == num_val]
                elif op == "neq":
                    filtered_df = filtered_df[series != num_val]
                elif op == "gt":
                    filtered_df = filtered_df[series > num_val]
                elif op == "gte":
                    filtered_df = filtered_df[series >= num_val]
                elif op == "lt":
                    filtered_df = filtered_df[series < num_val]
                elif op == "lte":
                    filtered_df = filtered_df[series <= num_val]
                elif op == "in" and isinstance(val, list):
                    filtered_df = filtered_df[series.isin([float(x) for x in val if x is not None])]
            else:
                # String / Categorical comparisons
                str_val = str(val).lower() if val is not None else ""
                str_series = series.astype(str).str.lower()

                if op == "eq":
                    filtered_df = filtered_df[str_series == str_val]
                elif op == "neq":
                    filtered_df = filtered_df[str_series != str_val]
                elif op == "contains":
                    filtered_df = filtered_df[str_series.str.contains(str_val, na=False)]
                elif op == "in" and isinstance(val, list):
                    val_list = [str(x).lower() for x in val]
                    filtered_df = filtered_df[str_series.isin(val_list)]
                elif op == "gt":
                    filtered_df = filtered_df[str_series > str_val]
                elif op == "lt":
                    filtered_df = filtered_df[str_series < str_val]
        except Exception as e:
            logger.warning(f"Error applying filter on '{col}': {e}")
            warnings.append(f"Failed to apply filter '{op}' on '{col}': {str(e)}")

    return filtered_df, warnings


def compute_chart_data(df: pd.DataFrame, req: ChartDataRequest) -> ChartDataResponse:
    """
    Computes structured, aggregated, and sanitized chart data for Recharts and Plotly.
    Handles missing values and incompatible types gracefully.
    """
    total_source_rows = len(df)
    filtered_df, warnings = apply_filters(df, req.filters or [])
    filtered_rows = len(filtered_df)

    col_types, _ = detect_column_types(df)
    chart_type = req.chart_type.lower()

    # Default titles
    x_col = req.x_column
    y_col = req.y_column
    group_col = req.group_by_column
    agg = req.aggregation.lower() if req.aggregation else "none"

    title = f"{chart_type.capitalize()} Chart"
    if x_col and y_col:
        title = f"{y_col} by {x_col}" if agg == "none" else f"{agg.capitalize()} of {y_col} by {x_col}"
    elif x_col:
        title = f"Distribution of {x_col}"

    data_points: List[Dict[str, Any]] = []
    series_keys: List[str] = []
    plotly_spec: Optional[Dict[str, Any]] = None
    metadata: Dict[str, Any] = {
        "total_source_rows": total_source_rows,
        "filtered_rows": filtered_rows,
        "aggregation": agg,
        "x_dtype": col_types.get(x_col, "unknown") if x_col else None,
        "y_dtype": col_types.get(y_col, "unknown") if y_col else None,
    }

    if filtered_rows == 0:
        return ChartDataResponse(
            chart_type=chart_type,
            title=title,
            x_column=x_col,
            y_column=y_col,
            x_label=x_col,
            y_label=y_col,
            data=[],
            series_keys=[],
            metadata=metadata,
            warnings=warnings + ["No data points remain after applying filters."],
        )

    # -------------------------------------------------------------
    # 1. BAR CHART
    # -------------------------------------------------------------
    if chart_type == "bar":
        if not x_col or x_col not in filtered_df.columns:
            # Fallback to first categorical or first column
            cats = [c for c, t in col_types.items() if t in ("categorical", "text")]
            x_col = cats[0] if cats else filtered_df.columns[0]
            warnings.append(f"X column was not specified. Defaulted to '{x_col}'.")

        work_df = filtered_df.dropna(subset=[x_col]).copy()

        if y_col and y_col in work_df.columns:
            # Coerce Y to numeric
            work_df[y_col] = pd.to_numeric(work_df[y_col], errors="coerce")
            work_df = work_df.dropna(subset=[y_col])

            if group_col and group_col in work_df.columns and group_col != x_col:
                # Grouped/Pivoted Bar Chart
                pivot_agg = "sum" if agg in ("none", "sum") else agg
                pivot = work_df.pivot_table(
                    index=x_col,
                    columns=group_col,
                    values=y_col,
                    aggfunc=pivot_agg,
                    fill_value=0,
                )
                series_keys = [str(c) for c in pivot.columns]
                # Limit categories if too large
                if len(pivot) > (req.top_n or 15):
                    pivot = pivot.head(req.top_n or 15)

                for idx, row in pivot.iterrows():
                    entry: Dict[str, Any] = {x_col: str(idx)}
                    for col_name in series_keys:
                        entry[col_name] = sanitize_float(row[col_name])
                    data_points.append(entry)
            else:
                # Single Series Aggregated Bar Chart
                agg_func = "sum" if agg in ("none", "sum") else agg
                grouped = work_df.groupby(x_col)[y_col].agg(agg_func).reset_index()

                # Sorting
                if req.sort_by == "value" or req.sort_order:
                    ascending = req.sort_order != "desc"
                    grouped = grouped.sort_values(by=y_col, ascending=ascending)

                if len(grouped) > (req.top_n or 15):
                    grouped = grouped.head(req.top_n or 15)

                series_keys = [y_col]
                for _, row in grouped.iterrows():
                    data_points.append({
                        x_col: str(row[x_col]),
                        y_col: sanitize_float(row[y_col]),
                    })
        else:
            # Frequency count bar chart of X
            val_counts = work_df[x_col].value_counts().head(req.top_n or 15).reset_index()
            val_counts.columns = [x_col, "count"]
            series_keys = ["count"]
            for _, row in val_counts.iterrows():
                data_points.append({
                    x_col: str(row[x_col]),
                    "count": int(row["count"]),
                })

    # -------------------------------------------------------------
    # 2. LINE CHART
    # -------------------------------------------------------------
    elif chart_type == "line":
        if not x_col or x_col not in filtered_df.columns:
            nums_or_dates = [c for c, t in col_types.items() if t in ("datetime", "numeric")]
            x_col = nums_or_dates[0] if nums_or_dates else filtered_df.columns[0]
            warnings.append(f"X column was not specified. Defaulted to '{x_col}'.")

        if not y_col or y_col not in filtered_df.columns:
            nums = [c for c, t in col_types.items() if t == "numeric" and c != x_col]
            y_col = nums[0] if nums else filtered_df.columns[1]
            warnings.append(f"Y column was not specified. Defaulted to '{y_col}'.")

        work_df = filtered_df.dropna(subset=[x_col, y_col]).copy()
        work_df[y_col] = pd.to_numeric(work_df[y_col], errors="coerce")
        work_df = work_df.dropna(subset=[y_col])

        # If X is numeric or date, sort it
        is_date = col_types.get(x_col) == "datetime"
        if is_date:
            work_df["_parsed_x"] = pd.to_datetime(work_df[x_col], errors="coerce")
            work_df = work_df.dropna(subset=["_parsed_x"]).sort_values(by="_parsed_x")
            work_df[x_col] = work_df["_parsed_x"].dt.strftime("%Y-%m-%d")
        elif pd.api.types.is_numeric_dtype(work_df[x_col]):
            work_df = work_df.sort_values(by=x_col)

        if group_col and group_col in work_df.columns and group_col != x_col:
            pivot_agg = "mean" if agg in ("none", "mean") else agg
            pivot = work_df.pivot_table(
                index=x_col,
                columns=group_col,
                values=y_col,
                aggfunc=pivot_agg,
            )
            series_keys = [str(c) for c in pivot.columns]
            for idx, row in pivot.iterrows():
                entry = {x_col: str(idx)}
                for col_name in series_keys:
                    entry[col_name] = sanitize_float(row[col_name])
                data_points.append(entry)
        else:
            if work_df[x_col].duplicated().any() and agg != "none":
                grouped = work_df.groupby(x_col)[y_col].agg(agg).reset_index()
                work_df = grouped

            series_keys = [y_col]
            max_p = req.max_points or 500
            if len(work_df) > max_p:
                step = max(1, len(work_df) // max_p)
                work_df = work_df.iloc[::step]

            for _, row in work_df.iterrows():
                data_points.append({
                    x_col: str(row[x_col]),
                    y_col: sanitize_float(row[y_col]),
                })

    # -------------------------------------------------------------
    # 3. PIE CHART
    # -------------------------------------------------------------
    elif chart_type == "pie":
        if not x_col or x_col not in filtered_df.columns:
            cats = [c for c, t in col_types.items() if t in ("categorical", "text")]
            x_col = cats[0] if cats else filtered_df.columns[0]
            warnings.append(f"Category column not specified. Defaulted to '{x_col}'.")

        work_df = filtered_df.dropna(subset=[x_col]).copy()
        top_limit = req.top_n or 8

        if y_col and y_col in work_df.columns:
            work_df[y_col] = pd.to_numeric(work_df[y_col], errors="coerce").fillna(0)
            grouped = work_df.groupby(x_col)[y_col].sum().sort_values(ascending=False)
        else:
            grouped = work_df[x_col].value_counts()

        total_sum = float(grouped.sum()) if grouped.sum() != 0 else 1.0
        top_slice = grouped.head(top_limit)
        other_slice = grouped.iloc[top_limit:]

        for cat, val in top_slice.items():
            f_val = float(val)
            pct = round((f_val / total_sum) * 100, 2)
            entry = {
                "name": str(cat),
                "value": round(f_val, 2),
                "percentage": pct,
            }
            if x_col:
                entry[str(x_col)] = str(cat)
            if y_col:
                entry[str(y_col)] = round(f_val, 2)
            data_points.append(entry)

        if len(other_slice) > 0:
            other_sum = float(other_slice.sum())
            other_entry = {
                "name": "Other",
                "value": round(other_sum, 2),
                "percentage": round((other_sum / total_sum) * 100, 2),
            }
            if x_col:
                other_entry[str(x_col)] = "Other"
            if y_col:
                other_entry[str(y_col)] = round(other_sum, 2)
            data_points.append(other_entry)
        series_keys = [y_col] if y_col else ["value"]

    # -------------------------------------------------------------
    # 4. SCATTER PLOT
    # -------------------------------------------------------------
    elif chart_type == "scatter":
        num_cols = [c for c, t in col_types.items() if t == "numeric"]
        if not x_col or x_col not in filtered_df.columns:
            x_col = num_cols[0] if len(num_cols) > 0 else filtered_df.columns[0]
        if not y_col or y_col not in filtered_df.columns:
            y_col = num_cols[1] if len(num_cols) > 1 else filtered_df.columns[1]

        work_df = filtered_df.dropna(subset=[x_col, y_col]).copy()
        work_df[x_col] = pd.to_numeric(work_df[x_col], errors="coerce")
        work_df[y_col] = pd.to_numeric(work_df[y_col], errors="coerce")
        work_df = work_df.dropna(subset=[x_col, y_col])

        max_p = req.max_points or 400
        if len(work_df) > max_p:
            work_df = work_df.sample(n=max_p, random_state=42)

        series_keys = [y_col]
        for _, row in work_df.iterrows():
            pt: Dict[str, Any] = {
                x_col: sanitize_float(row[x_col]),
                y_col: sanitize_float(row[y_col]),
            }
            if group_col and group_col in work_df.columns:
                pt["group"] = str(row[group_col])
            data_points.append(pt)

        # Plotly trace spec for scatter
        plotly_spec = {
            "data": [
                {
                    "x": [p[x_col] for p in data_points],
                    "y": [p[y_col] for p in data_points],
                    "mode": "markers",
                    "type": "scatter",
                    "marker": {"size": 8, "opacity": 0.7, "color": "#2563eb"},
                    "name": f"{y_col} vs {x_col}",
                }
            ],
            "layout": {
                "title": title,
                "xaxis": {"title": x_col},
                "yaxis": {"title": y_col},
                "template": "plotly_white",
            },
        }

    # -------------------------------------------------------------
    # 5. HISTOGRAM
    # -------------------------------------------------------------
    elif chart_type == "histogram":
        target_col = x_col or y_col
        num_cols = [c for c, t in col_types.items() if t == "numeric"]
        if not target_col or target_col not in filtered_df.columns:
            target_col = num_cols[0] if num_cols else filtered_df.columns[0]

        series = pd.to_numeric(filtered_df[target_col], errors="coerce").dropna()
        if len(series) == 0:
            warnings.append(f"No numeric values available in column '{target_col}' for histogram.")
        else:
            bin_count = max(3, min(req.bins or 10, 50))
            counts, bin_edges = np.histogram(series, bins=bin_count)
            total_n = len(series)

            for i in range(len(counts)):
                start = float(bin_edges[i])
                end = float(bin_edges[i + 1])
                c = int(counts[i])
                pct = round((c / total_n) * 100, 2)
                data_points.append({
                    "bin_start": round(start, 2),
                    "bin_end": round(end, 2),
                    "bin_label": f"{start:.1f} - {end:.1f}",
                    "count": c,
                    "percentage": pct,
                })

            series_keys = ["count"]
            x_col = target_col
            metadata.update({
                "mean": sanitize_float(series.mean()),
                "std": sanitize_float(series.std()),
                "min": sanitize_float(series.min()),
                "max": sanitize_float(series.max()),
            })

    # -------------------------------------------------------------
    # 6. BOX PLOT
    # -------------------------------------------------------------
    elif chart_type == "box":
        target_num = y_col or x_col
        num_cols = [c for c, t in col_types.items() if t == "numeric"]
        if not target_num or target_num not in filtered_df.columns:
            target_num = num_cols[0] if num_cols else filtered_df.columns[0]

        work_df = filtered_df.copy()
        work_df[target_num] = pd.to_numeric(work_df[target_num], errors="coerce")
        work_df = work_df.dropna(subset=[target_num])

        group_by = x_col if x_col and x_col != target_num else group_col

        plotly_traces = []
        if group_by and group_by in work_df.columns:
            # Grouped box plot
            grouped = work_df.groupby(group_by)
            for grp_name, sub_df in grouped:
                vals = sub_df[target_num].tolist()
                if not vals:
                    continue
                q1 = float(np.percentile(vals, 25))
                median = float(np.median(vals))
                q3 = float(np.percentile(vals, 75))
                iqr = q3 - q1
                lower = q1 - 1.5 * iqr
                upper = q3 + 1.5 * iqr
                outliers = [float(v) for v in vals if v < lower or v > upper]

                data_points.append({
                    "group": str(grp_name),
                    "min": sanitize_float(min(vals)),
                    "q1": sanitize_float(q1),
                    "median": sanitize_float(median),
                    "q3": sanitize_float(q3),
                    "max": sanitize_float(max(vals)),
                    "iqr": sanitize_float(iqr),
                    "mean": sanitize_float(np.mean(vals)),
                    "outliers_count": len(outliers),
                })
                plotly_traces.append({
                    "type": "box",
                    "name": str(grp_name),
                    "y": [sanitize_float(v) for v in vals[:500]],
                    "boxpoints": "outliers",
                })
        else:
            # Single box plot
            vals = work_df[target_num].tolist()
            if vals:
                q1 = float(np.percentile(vals, 25))
                median = float(np.median(vals))
                q3 = float(np.percentile(vals, 75))
                iqr = q3 - q1
                data_points.append({
                    "group": target_num,
                    "min": sanitize_float(min(vals)),
                    "q1": sanitize_float(q1),
                    "median": sanitize_float(median),
                    "q3": sanitize_float(q3),
                    "max": sanitize_float(max(vals)),
                    "iqr": sanitize_float(iqr),
                    "mean": sanitize_float(np.mean(vals)),
                })
                plotly_traces.append({
                    "type": "box",
                    "name": target_num,
                    "y": [sanitize_float(v) for v in vals[:500]],
                    "boxpoints": "outliers",
                })

        series_keys = ["min", "q1", "median", "q3", "max"]
        plotly_spec = {
            "data": plotly_traces,
            "layout": {
                "title": f"Box Plot of {target_num}",
                "yaxis": {"title": target_num},
                "template": "plotly_white",
            },
        }

    # -------------------------------------------------------------
    # 7. CORRELATION HEATMAP
    # -------------------------------------------------------------
    elif chart_type == "heatmap":
        num_cols = [c for c, t in col_types.items() if t == "numeric"]
        if len(num_cols) < 2:
            warnings.append("At least 2 numeric columns required for correlation heatmap.")
        else:
            corr_df = filtered_df[num_cols].apply(pd.to_numeric, errors="coerce").corr()
            cols_list = corr_df.columns.tolist()
            metadata["columns"] = cols_list

            matrix_rows = []
            for r_col in cols_list:
                row_vals = []
                for c_col in cols_list:
                    val = sanitize_float(corr_df.loc[r_col, c_col])
                    row_vals.append(val if val is not None else 0.0)
                    data_points.append({
                        "x": c_col,
                        "y": r_col,
                        "correlation": val,
                    })
                matrix_rows.append(row_vals)

            series_keys = ["correlation"]
            plotly_spec = {
                "data": [
                    {
                        "type": "heatmap",
                        "z": matrix_rows,
                        "x": cols_list,
                        "y": cols_list,
                        "colorscale": "RdBu",
                        "reversescale": True,
                        "zmin": -1.0,
                        "zmax": 1.0,
                    }
                ],
                "layout": {
                    "title": "Pearson Correlation Heatmap",
                    "template": "plotly_white",
                },
            }

    # -------------------------------------------------------------
    # 8. TIME-SERIES CHART
    # -------------------------------------------------------------
    elif chart_type == "timeseries":
        date_cols = [c for c, t in col_types.items() if t == "datetime"]
        num_cols = [c for c, t in col_types.items() if t == "numeric"]

        if not x_col or x_col not in filtered_df.columns:
            x_col = date_cols[0] if date_cols else filtered_df.columns[0]
        if not y_col or y_col not in filtered_df.columns:
            y_col = num_cols[0] if num_cols else filtered_df.columns[1]

        work_df = filtered_df.dropna(subset=[x_col, y_col]).copy()
        work_df["_dt"] = pd.to_datetime(work_df[x_col], errors="coerce")
        work_df = work_df.dropna(subset=["_dt"]).sort_values(by="_dt")
        work_df[y_col] = pd.to_numeric(work_df[y_col], errors="coerce")
        work_df = work_df.dropna(subset=[y_col])

        # Date formatting
        work_df["date_str"] = work_df["_dt"].dt.strftime("%Y-%m-%d")

        if work_df["date_str"].duplicated().any():
            agg_f = "mean" if agg in ("none", "mean") else agg
            work_df = work_df.groupby("date_str")[y_col].agg(agg_f).reset_index()

        series_keys = [y_col]
        max_p = req.max_points or 500
        if len(work_df) > max_p:
            step = max(1, len(work_df) // max_p)
            work_df = work_df.iloc[::step]

        for _, row in work_df.iterrows():
            data_points.append({
                "date": str(row["date_str"] if "date_str" in row else row[x_col]),
                y_col: sanitize_float(row[y_col]),
            })

    # -------------------------------------------------------------
    # 9. CATEGORY DISTRIBUTION (PARETO / FREQUENCY)
    # -------------------------------------------------------------
    elif chart_type == "distribution":
        if not x_col or x_col not in filtered_df.columns:
            cats = [c for c, t in col_types.items() if t in ("categorical", "text")]
            x_col = cats[0] if cats else filtered_df.columns[0]

        counts = filtered_df[x_col].value_counts().head(req.top_n or 15)
        total_valid = counts.sum() if counts.sum() > 0 else 1
        cum_pct = 0.0

        for cat, cnt in counts.items():
            pct = round((cnt / total_valid) * 100, 2)
            cum_pct += pct
            data_points.append({
                "category": str(cat),
                "count": int(cnt),
                "percentage": pct,
                "cumulative_percentage": round(min(100.0, cum_pct), 2),
            })
        series_keys = ["count", "cumulative_percentage"]

    return ChartDataResponse(
        chart_type=chart_type,
        title=title,
        x_column=x_col,
        y_column=y_col,
        x_label=x_col,
        y_label=y_col,
        data=data_points,
        series_keys=series_keys,
        metadata=metadata,
        plotly_spec=plotly_spec,
        warnings=warnings,
    )


def generate_chart_suggestions(df: pd.DataFrame, col_types: Any) -> List[ChartSuggestion]:
    """Generates intelligent, schema-grounded chart recommendations based on column types and cardinality."""
    suggestions: List[ChartSuggestion] = []

    if isinstance(col_types, tuple):
        col_types = col_types[0]

    num_cols = [c for c, t in col_types.items() if t == "numeric"]
    cat_cols = [c for c, t in col_types.items() if t in ("categorical", "text")]
    date_cols = [c for c, t in col_types.items() if t == "datetime"]

    # 1. Time-series trend (if date + numeric exist)
    if date_cols and num_cols:
        d_col = date_cols[0]
        n_col = num_cols[0]
        suggestions.append(
            ChartSuggestion(
                chart_type="timeseries",
                title=f"{n_col} Trend Over Time",
                description=f"Tracks progression of {n_col} chronologically along {d_col}.",
                x_column=d_col,
                y_column=n_col,
                aggregation="mean",
                badge="Trend",
            )
        )

    # 2. Categorical Aggregation Bar Chart
    if cat_cols and num_cols:
        c_col = cat_cols[0]
        n_col = num_cols[0]
        suggestions.append(
            ChartSuggestion(
                chart_type="bar",
                title=f"Total {n_col} by {c_col}",
                description=f"Aggregates total {n_col} across distinct {c_col} categories.",
                x_column=c_col,
                y_column=n_col,
                aggregation="sum",
                badge="Recommended",
            )
        )

    # 3. Correlation Heatmap (if >= 2 numeric columns)
    if len(num_cols) >= 2:
        suggestions.append(
            ChartSuggestion(
                chart_type="heatmap",
                title="Multivariate Correlation Heatmap",
                description="Visualizes pairwise Pearson correlation coefficients across all numerical attributes.",
                badge="Correlation",
            )
        )

    # 4. Scatter Plot (Top 2 numeric columns)
    if len(num_cols) >= 2:
        suggestions.append(
            ChartSuggestion(
                chart_type="scatter",
                title=f"{num_cols[1]} vs {num_cols[0]} Relationship",
                description=f"Inspects bivariate correlation and dispersion between {num_cols[0]} and {num_cols[1]}.",
                x_column=num_cols[0],
                y_column=num_cols[1],
                badge="Recommended",
            )
        )

    # 5. Histogram for continuous numeric column
    if num_cols:
        n_col = num_cols[0]
        suggestions.append(
            ChartSuggestion(
                chart_type="histogram",
                title=f"Distribution of {n_col}",
                description=f"Binned frequency density showing skewness and normal spread of {n_col}.",
                x_column=n_col,
                badge="Distribution",
            )
        )

    # 6. Box Plot (Spread of numeric across category or overall)
    if cat_cols and num_cols:
        suggestions.append(
            ChartSuggestion(
                chart_type="box",
                title=f"{num_cols[0]} Outliers & Spread Across {cat_cols[0]}",
                description=f"Five-number summary (median, IQR, outliers) for {num_cols[0]} grouped by {cat_cols[0]}.",
                x_column=cat_cols[0],
                y_column=num_cols[0],
                badge="Outliers",
            )
        )
    elif num_cols:
        suggestions.append(
            ChartSuggestion(
                chart_type="box",
                title=f"Box Plot of {num_cols[0]}",
                description=f"Interquartile ranges and outlier whiskers for {num_cols[0]}.",
                y_column=num_cols[0],
                badge="Outliers",
            )
        )

    # 7. Category Share Pie Chart
    if cat_cols:
        c_col = cat_cols[0]
        n_col = num_cols[0] if num_cols else None
        suggestions.append(
            ChartSuggestion(
                chart_type="pie",
                title=f"{c_col} Share Breakdown",
                description=f"Proportional composition and percentage share of {c_col}.",
                x_column=c_col,
                y_column=n_col,
                aggregation="sum" if n_col else "count",
                badge="Distribution",
            )
        )

    # 8. Category Distribution (Pareto)
    if cat_cols:
        suggestions.append(
            ChartSuggestion(
                chart_type="distribution",
                title=f"{cat_cols[0]} Frequency & Cumulative %",
                description=f"Pareto analysis showing frequency ranking and cumulative percentage of {cat_cols[0]}.",
                x_column=cat_cols[0],
                badge="Distribution",
            )
        )

    return suggestions
