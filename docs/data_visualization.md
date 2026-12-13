# Insight AI – Interactive Data Visualization Module

## Overview
The **Interactive Data Visualization Module** provides an interactive, professional charting studio for Insight AI. Built with a dual-engine architecture:
- **Recharts**: For lightweight, responsive, hardware-accelerated SVG standard business charts (Bar, Line, Pie, Scatter, Histogram, Area Time-Series, and Pareto Category Distribution).
- **Plotly**: For advanced scientific and distribution graphics requiring statistical whiskers, interquartile ranges, and multi-variable matrices (Box & Whisker Plots and Correlation Heatmaps).

---

## Supported Chart Types (9 Types)

| Chart Type | Engine | Primary Use Case | Required Axes |
| :--- | :--- | :--- | :--- |
| **Bar Chart** | Recharts | Comparing discrete quantities across categories or grouped breakdowns | X-Axis (Category), Y-Axis (Metric) |
| **Line Chart** | Recharts | Continuous trends and ordered variations | X-Axis (Ordered/Date), Y-Axis (Metric) |
| **Pie Chart** | Recharts | Proportional composition and percentage share breakdown | X-Axis (Category), Optional Y-Axis |
| **Scatter Plot** | Recharts | Bi-variate numeric correlation and cluster inspection | X-Axis (Numeric), Y-Axis (Numeric) |
| **Histogram** | Recharts | Frequency density, skewness, and normal distribution spreads | X-Axis (Numeric) |
| **Box Plot** | Plotly | Five-number summary (Min, Q1, Median, Q3, Max, IQR) & Outliers | Y-Axis (Numeric), Optional Group X-Axis |
| **Correlation Heatmap** | Plotly | Pairwise Pearson correlation matrix with interactive color scale | None (Auto-computes across all numeric features) |
| **Time-Series Chart** | Recharts | Temporal metrics over time with soft gradient area shading | X-Axis (Datetime), Y-Axis (Metric) |
| **Category Distribution** | Recharts | Pareto ranking showing frequency and cumulative percentage | X-Axis (Category) |

---

## Key Features

1. **Dataset Selection**: Seamlessly switches between any uploaded dataset in Supabase Storage.
2. **Smart Chart Suggestions**: Recommends appropriate charts based on schema column types (Categorical, Numeric, Datetime) with badges (`Recommended`, `Trend`, `Distribution`, `Correlation`, `Outliers`).
3. **Flexible Axes & Grouping**: Dynamically filters available column choices and displays column data types (`numeric`, `categorical`, `datetime`).
4. **Dynamic Data Filtering**: Supports multi-condition filtering with operators:
   - `=` (equals)
   - `!=` (not equals)
   - `>` (greater than)
   - `>=` (greater than or equal)
   - `<` (less than)
   - `<=` (less than or equal)
   - `contains` (case-insensitive substring)
5. **Value Aggregations**: Supports `none`, `sum`, `mean`, `median`, `count`, `min`, and `max`.
6. **Tooltips & Legends**: Customized dark-slate tooltips with formatted numbers (`$`, `k`, `M`, `B`) and interactive legend series toggling.
7. **Missing-Value & Incompatible Column Protection**: Gracefully converts non-numeric columns, removes NaNs for scatter/box plots, and presents non-blocking alert banners.
8. **Export Engine**:
   - High-Resolution PNG export (`canvas.toDataURL`).
   - Scalable Vector Graphic (SVG) export.
   - Raw JSON dataset export.
   - 1-click clipboard copy.
9. **Saved Configurations**: Persists customized visualizer configurations (chart type, axes, aggregation, and active filters) in `localStorage`. Allows loading, applying, or deleting presets.

---

## Backend API Endpoints

### 1. Compute Chart Data
- **Route**: `POST /api/v1/analytics/chart-data/{dataset_id}`
- **Authentication**: Bearer Firebase ID Token
- **Request Body**:
  ```json
  {
    "chart_type": "bar",
    "x_column": "customer_id",
    "y_column": "revenue",
    "group_by_column": null,
    "aggregation": "sum",
    "filters": [
      {
        "column": "revenue",
        "operator": "gte",
        "value": 100
      }
    ]
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "chart_type": "bar",
    "title": "Sum of revenue by customer_id",
    "x_column": "customer_id",
    "y_column": "revenue",
    "data": [
      { "customer_id": "C-101", "revenue": 1450.5 },
      { "customer_id": "C-102", "revenue": 890.2 }
    ],
    "series_keys": ["revenue"],
    "metadata": {
      "total_source_rows": 25,
      "filtered_rows": 22,
      "aggregation": "sum"
    },
    "plotly_spec": null,
    "warnings": []
  }
  ```

### 2. Smart Chart Suggestions
- **Route**: `GET /api/v1/analytics/chart-suggestions/{dataset_id}`
- **Authentication**: Bearer Firebase ID Token
- **Response**:
  ```json
  {
    "success": true,
    "dataset_id": "e3d80a5e-edb8-412a-b3f8-442c2ad26145",
    "filename": "sample_sales.csv",
    "suggestions": [
      {
        "chart_type": "bar",
        "title": "Total revenue by customer_id",
        "description": "Aggregated sum comparing revenue across categories.",
        "x_column": "customer_id",
        "y_column": "revenue",
        "aggregation": "sum",
        "badge": "Recommended"
      },
      {
        "chart_type": "heatmap",
        "title": "Multivariate Correlation Heatmap",
        "description": "Pairwise Pearson correlation matrix showing linear dependencies.",
        "badge": "Correlation"
      }
    ]
  }
  ```

---

## Verification & Testing Summary

- **Backend Unit & Integration Tests**: `backend/tests/test_visualization.py`
  - 11 passing tests covering all 9 chart computations, Pareto distributions, 5-number summaries, filtering operators, suggestions, and API route execution.
- **Existing Analytics Tests**: `backend/tests/test_analytics.py`
  - 5 passing tests confirming zero regression across profiling, statistics, and cleaning.
- **Frontend Production Build**: `npm run build`
  - Clean TypeScript compilation (`tsc -b`) and Vite production bundle generation in 7.07s.
- **Live Endpoint Verification**: Tested live on `http://127.0.0.1:8000` against Supabase Storage dataset `cleaned_sample_sales.csv`.
