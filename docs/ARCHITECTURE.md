# Architecture Overview: Insight AI

Insight AI is an AI-powered conversational and interactive data analytics assistant.

```mermaid
graph TD
    Client["React + TypeScript + Vite (Tailwind CSS)"]
    API["FastAPI REST & WebSocket Gateway"]
    Auth["Firebase Authentication (Bearer Tokens)"]
    AgentCore["Google Agent Development Kit (ADK) + Gemini"]
    Analytics["Analytics Engine (Pandas, SciPy, Scikit-Learn)"]
    DB[("Supabase PostgreSQL (SQLAlchemy + Alembic)")]
    Storage[("Supabase Storage")]
    VectorDB[("ChromaDB Vector Store")]
    Reporting["ReportLab PDF Generator & Plotly Exporter"]

    Client -->|HTTPS / WSS| API
    Client -->|Auth Tokens| Auth
    API -->|Validate Token| Auth
    API -->|Prompt & Reasoning| AgentCore
    AgentCore -->|Code Execution & Stats| Analytics
    AgentCore -->|Embeddings / Retrieval| VectorDB
    API -->|Metadata & History| DB
    API -->|Datasets & Reports| Storage
    API -->|Rendered Documents| Reporting
```

## Directory Structure
- `frontend/`: React TypeScript Single Page Application with Tailwind CSS, Recharts & Plotly integration, Axios client.
- `backend/`: FastAPI application structured into `core/`, `api/v1/`, `models/`, `schemas/`, `services/`, and `db/`.
- `tests/`: End-to-end integration and smoke tests.
- `docs/`: System blueprints, API specifications, and architectural decision records (ADRs).
