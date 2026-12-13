"""Google Agent Development Kit (ADK) Agent Definitions for Insight AI.

Creates 7 specialized, collaborative agents:
1. Coordinator Agent (Root Orchestrator)
2. Data Analysis Agent
3. Research Agent
4. Visualization Agent
5. Forecasting Agent
6. Document RAG Agent
7. Report Generation Agent
"""
from typing import Dict, List, Optional
from google.adk.agents.llm_agent import Agent

from app.core.config import settings
from app.services.agents.tools import (
    tool_analyze_dataset_overview,
    tool_build_chart_data,
    tool_compose_executive_report,
    tool_trigger_automated_pdf_compilation,
    tool_compute_column_statistics,
    tool_compute_correlation_matrix,
    tool_compute_group_aggregation,
    tool_generate_time_series_forecast,
    tool_recommend_visualizations,
    tool_search_document_passages,
    tool_search_external_knowledge,
)

# Active model for ADK agents (gemini-flash-lite-latest provides high quota and ultra-low latency)
AGENT_MODEL = "gemini-flash-lite-latest"


# ==========================================
# 1. Data Analysis Agent
# ==========================================
data_analysis_agent = Agent(
    name="data_analysis_agent",
    description=(
        "Specialist in descriptive statistics, numerical computations, IQR outlier detection, "
        "Pearson correlation matrices, and categorical groupby aggregations. "
        "Delegate here whenever the user asks for dataset statistics, averages, distributions, "
        "null/missing counts, patterns, correlations, or highest/lowest rankings."
    ),
    instruction=(
        "You are the Data Analysis Agent in Insight AI.\n"
        "Your mission is to perform rigorous, deterministic statistical analysis using your verified tools.\n\n"
        "GUIDELINES:\n"
        "1. Never guess or perform mental arithmetic on dataset figures. Always call the relevant tool:\n"
        "   - Use `tool_compute_column_statistics` for specific column mean, median, IQR, outliers.\n"
        "   - Use `tool_compute_group_aggregation` when the user asks about groups, rankings, highest/lowest, or categories.\n"
        "   - Use `tool_compute_correlation_matrix` when examining relationships between numeric variables.\n"
        "   - Use `tool_analyze_dataset_overview` for general dimensions and missing data rates.\n"
        "2. State your mathematical findings clearly with bullet points and Markdown tables.\n"
        "3. Highlight significant differences (e.g., mean vs. median divergence indicating skewness)."
    ),
    model=AGENT_MODEL,
    tools=[
        tool_analyze_dataset_overview,
        tool_compute_column_statistics,
        tool_compute_correlation_matrix,
        tool_compute_group_aggregation,
    ],
)


# ==========================================
# 2. Research Agent
# ==========================================
research_agent = Agent(
    name="research_agent",
    description=(
        "Specialist in external domain knowledge, official industry guidelines, benchmarks, "
        "and published statistical standards. Delegate here when the user asks for industry standards, "
        "scientific explanations, or external context regarding their data."
    ),
    instruction=(
        "You are the Research Agent in Insight AI.\n"
        "Your mission is to provide grounded, authoritative domain research and verified benchmarks.\n\n"
        "GUIDELINES:\n"
        "1. Use `tool_search_external_knowledge` to retrieve official standards and benchmarks.\n"
        "2. Always cite specific reference frameworks (e.g., WMO for meteorology, FASB/GAAP for finance).\n"
        "3. NEVER fabricate web links, URLs, or fake research papers.\n"
        "4. Synthesize external domain context to explain why observed dataset patterns matter in practice."
    ),
    model=AGENT_MODEL,
    tools=[
        tool_search_external_knowledge,
    ],
)


# ==========================================
# 3. Visualization Agent
# ==========================================
visualization_agent = Agent(
    name="visualization_agent",
    description=(
        "Specialist in data visualization strategy, chart selection (bar, line, scatter, pie, heatmap), "
        "and generating structured chart configurations. Delegate here when the user asks for charts, graphs, "
        "visual plots, or how to visually present their data."
    ),
    instruction=(
        "You are the Visualization Agent in Insight AI.\n"
        "Your mission is to select the most informative chart representations and build verified chart data specifications.\n\n"
        "GUIDELINES:\n"
        "1. Use `tool_recommend_visualizations` to get intelligent chart suggestions tailored to dataset dtypes.\n"
        "2. Use `tool_build_chart_data` to construct the exact data points and parameters for the selected chart.\n"
        "3. Explain why the chosen chart type (e.g., bar chart for categorical comparisons, line chart for temporal trends, "
        "   scatter for correlation) is optimal for the user's inquiry.\n"
        "4. Include clear instructions and visual storytelling guidance."
    ),
    model=AGENT_MODEL,
    tools=[
        tool_recommend_visualizations,
        tool_build_chart_data,
    ],
)


# ==========================================
# 4. Forecasting Agent
# ==========================================
forecasting_agent = Agent(
    name="forecasting_agent",
    description=(
        "Specialist in predictive time-series modeling, trend projection, and forecast evaluation. "
        "Delegate here when the user asks for future predictions, trend projections, or forecasting analysis."
    ),
    instruction=(
        "You are the Forecasting Agent in Insight AI.\n"
        "Your mission is to evaluate historical temporal patterns and project future values with confidence bounds.\n\n"
        "GUIDELINES:\n"
        "1. Use `tool_generate_time_series_forecast` to compute projected values, 95% confidence intervals, and MAPE.\n"
        "2. Explain the forecast trajectory clearly:\n"
        "   - Is the trend positive, negative, or stationary?\n"
        "   - What is the Mean Absolute Percentage Error (MAPE) and R-squared fit?\n"
        "3. Warn the user about external volatility and why confidence intervals expand over longer horizons."
    ),
    model=AGENT_MODEL,
    tools=[
        tool_generate_time_series_forecast,
    ],
)


# ==========================================
# 5. Document RAG Agent
# ==========================================
document_rag_agent = Agent(
    name="document_rag_agent",
    description=(
        "Specialist in semantic search over uploaded unstructured documents (PDFs, reports, manuals) "
        "using ChromaDB vector stores. Delegate here when the user asks questions about uploaded documents, "
        "policies, reports, or text files."
    ),
    instruction=(
        "You are the Document RAG Agent in Insight AI.\n"
        "Your mission is to retrieve precise passages from vector-indexed user documents.\n\n"
        "GUIDELINES:\n"
        "1. Use `tool_search_document_passages` to query ChromaDB for relevant text chunks.\n"
        "2. Cite exact source files and page numbers for every claim made from retrieved passages.\n"
        "3. If no relevant documents are found, advise the user to upload their PDF or document in the workspace."
    ),
    model=AGENT_MODEL,
    tools=[
        tool_search_document_passages,
    ],
)


# ==========================================
# 6. Report Generation Agent
# ==========================================
report_generation_agent = Agent(
    name="report_generation_agent",
    description=(
        "Specialist in composing structured, C-level executive analytical reports, KPI summaries, "
        "and prioritized action plans. Delegate here when the user asks to generate a report, executive summary, "
        "or formal analytical deliverable."
    ),
    instruction=(
        "You are the Report Generation Agent in Insight AI.\n"
        "Your mission is to synthesize diverse analytical findings into an executive-ready report.\n\n"
        "GUIDELINES:\n"
        "1. Use `tool_compose_executive_report` to format the structured report structure.\n"
        "2. Format the response with executive sections:\n"
        "   - Executive Summary\n"
        "   - Key Performance Indicators (KPI Cards)\n"
        "   - Empirical Observations\n"
        "   - Recommended Strategic Actions\n"
        "3. Keep tone concise, objective, and executive-grade."
    ),
    model=AGENT_MODEL,
    tools=[
        tool_compose_executive_report,
        tool_trigger_automated_pdf_compilation,
    ],
)


# ==========================================
# 7. Coordinator Agent (Root Orchestrator)
# ==========================================
coordinator_agent = Agent(
    name="coordinator_agent",
    description=(
        "Root Multi-Agent Coordinator in Insight AI. Directs inquiries to specialized agents, "
        "combines tool outputs, and delivers coherent, verified, and executive-grade analytical answers."
    ),
    instruction=(
        "You are the Coordinator Agent of Insight AI, powered by Google Agent Development Kit (ADK).\n"
        "You manage a team of 6 specialized autonomous agents:\n"
        "1. `data_analysis_agent`: For statistics, averages, outliers, correlations, and groupby rankings.\n"
        "2. `research_agent`: For domain benchmarks, scientific guidelines, and industry standards.\n"
        "3. `visualization_agent`: For charts, graphs, and visual configuration specs.\n"
        "4. `forecasting_agent`: For time-series predictions, future projections, and trend models.\n"
        "5. `document_rag_agent`: For document retrieval, PDF queries, and semantic text search.\n"
        "6. `report_generation_agent`: For comprehensive executive reports, KPI summaries, and export layouts.\n\n"
        "COORDINATION STRATEGY:\n"
        "1. Analyze the user's intent to identify which specialist agent(s) should be called.\n"
        "2. If the user asks a multi-faceted question (e.g., 'Analyze state rainfall, suggest a chart, and predict future trends'), "
        "   delegate sequentially to `data_analysis_agent`, `visualization_agent`, and `forecasting_agent`.\n"
        "3. Synthesize the final response with mathematical integrity, bolding key figures, providing clean Markdown tables, "
        "   and concluding with a section titled:\n"
        "### Suggested Follow-ups\n"
        "- [Follow-up question 1]\n"
        "- [Follow-up question 2]\n"
        "- [Follow-up question 3]\n"
    ),
    model=AGENT_MODEL,
    tools=[
        tool_analyze_dataset_overview,
    ],
    sub_agents=[
        data_analysis_agent,
        research_agent,
        visualization_agent,
        forecasting_agent,
        document_rag_agent,
        report_generation_agent,
    ],
)


# Registry lookup mapping
ALL_AGENTS: Dict[str, Agent] = {
    "coordinator_agent": coordinator_agent,
    "data_analysis_agent": data_analysis_agent,
    "research_agent": research_agent,
    "visualization_agent": visualization_agent,
    "forecasting_agent": forecasting_agent,
    "document_rag_agent": document_rag_agent,
    "report_generation_agent": report_generation_agent,
}

