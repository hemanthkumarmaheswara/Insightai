# Insight AI — AI-Powered Data Analytics Assistant

Insight AI is a full-stack, multi-agent data analytics, document intelligence, time-series forecasting, and executive reporting platform built with **React 19 + TypeScript + Vite** on the frontend and **FastAPI + Python 3.12 + Google ADK + Gemini + ChromaDB** on the backend.

---

## Key Capabilities

### 1. Public Homepage & Authentication
- **Public SaaS Landing Page (`/`)**: Interactive module showcase, staggered scroll-reveal sections, light/dark theme toggle, and auth-aware navigation.
- **Firebase Authentication (`/login`, `/signup`, `/forgot-password`)**: Email/password registration and login, Google OAuth sign-in, password reset emails, and verified Firebase Bearer token enforcement on protected routes.
- **Per-User Isolation**: Datasets, documents, analytics profiles, forecasts, chat threads, and generated reports are scoped to each authenticated user's UID.

### 2. File Upload & Preview Hub (`/upload`)
- Supports **CSV**, **XLSX**, **PDF**, **DOCX**, and **TXT** uploads up to **20 MB** in the UI (`50 MB` configurable backend ceiling).
- Automatic **Pandas** schema inference (`object`, `int64`, `float64`, datetime) and tabular row previews prior to analysis.
- Private file storage backed by **Supabase Storage** (`user-uploads` and `generated-reports` buckets) with local storage fallback for offline development.

### 3. Data Analytics & Profiling (`/analytics`)
- **Statistical Diagnostics**: Row/column counts, missingness metrics, skewness, kurtosis, variance, outlier detection, and Pearson correlation matrices powered by **Pandas**, **NumPy**, **SciPy**, and **Scikit-learn**.
- **Rule-Based Data Cleaning**: Handle missing values and numeric outliers with before/after quality telemetry.
- **9 Interactive Visualizations**: Bar, Line, Area Time-Series, Pie/Donut, Scatter, Histogram, Pareto Distribution (**Recharts**), Box Plot & Correlation Heatmap (**Plotly**), plus PNG/CSV chart export and saved chart configurations.

### 4. AI Assistant — Google ADK Multi-Agent (`/assistant`)
- Conversational analytics copilot orchestrated via **Google Agent Development Kit (ADK)** (`agents.py`, `orchestrator.py`, `tools.py`) and **Google Gemini** (`gemini.py`).
- Answers natural-language analytical questions grounded in your active dataset schema and statistical diagnostics, with persistent thread history.

### 5. Document Intelligence — ChromaDB RAG (`/documents`)
- Automatically chunks and embeds uploaded **PDF**, **DOCX**, and **TXT** files into **ChromaDB**.
- Semantic vector retrieval for natural-language Q&A with inline source chunk citations.

### 6. Predictive Time-Series Forecasting (`/forecasting`)
- Trains baseline and regression models using chronological train/validation splits to prevent future data leakage.
- Compares candidate models on a leaderboard (`MAE`, `RMSE`, `MAPE`), plots historical actuals + validation fit + horizon projections (`90%` & `95%` confidence intervals), and exports forecast CSVs.

### 7. Executive PDF Reports (`/reports`)
- Compiles **11-section executive PDF reports** using **ReportLab** combining dataset health, statistical highlights, anomaly notes, forecast projections, and business context.
- Stores compiled PDFs securely with one-click archive download and management.

### 8. Workspace Telemetry & Personalization (`/dashboard`, `/settings`)
- Workspace overview cards, quick-search palette (`TopNavbar`), live backend health monitoring, theme switching (Light / Dark mode), and CSS animations with `prefers-reduced-motion` support.

---

## System Architecture

```mermaid
graph TD
    Client["React 19 + TypeScript + Vite + Tailwind CSS v4"]
    API["FastAPI REST Gateway (app/main.py)"]
    Auth["Firebase Auth (Bearer Token Verification)"]
    AgentCore["Google ADK Multi-Agent Orchestrator + Gemini"]
    Analytics["Analytics & ML Engine (Pandas, NumPy, SciPy, Scikit-learn)"]
    DB[("Supabase PostgreSQL / SQLite Dev Fallback (SQLAlchemy + Alembic)")]
    Storage[("Supabase Private Storage / Local Storage")]
    VectorDB[("ChromaDB Vector Store")]
    Reporting["ReportLab 11-Section PDF Generator"]

    Client -->|HTTPS REST + Bearer JWT| API
    Client -->|Sign In / OAuth| Auth
    API -->|Verify ID Token| Auth
    API -->|Multi-Agent Reasoning| AgentCore
    AgentCore -->|Stats & Diagnostics| Analytics
    AgentCore -->|Vector Retrieval| VectorDB
    API -->|User & Asset Metadata| DB
    API -->|Datasets & PDFs| Storage
    API -->|Compile Reports| Reporting
```

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 6, Vite 8, Tailwind CSS v4, React Router v7, Axios, Lucide React |
| **Charts & Visuals** | Recharts 3, Plotly.js (`react-plotly.js`) |
| **Backend API** | Python 3.12+, FastAPI, Uvicorn, Pydantic v2, Pydantic-Settings |
| **Database & Migrations** | Supabase PostgreSQL (`psycopg` 3 Async), SQLAlchemy 2.0, Alembic (with SQLite dev fallback) |
| **Auth & Storage** | Firebase Authentication (`firebase-admin` / Client SDK), Supabase Storage |
| **AI & Vector RAG** | Google Gemini API, Google Agent Development Kit (ADK), ChromaDB |
| **Data Science & PDF** | Pandas, NumPy, SciPy, Scikit-learn, ReportLab |
| **Testing & Linting** | Pytest (Backend), Vitest & Oxlint (Frontend) |

---

## Project Structure

```text
Insightflow/
├── backend/
│   ├── alembic/                      # Database migration environment & versions
│   ├── app/
│   │   ├── api/v1/
│   │   │   ├── endpoints/            # analytics, chat, datasets, documents, forecasts, health, reports, storage, users
│   │   │   └── router.py             # Centralized /api/v1 router & /me endpoint
│   │   ├── core/                     # config.py, exceptions.py, logging.py, security.py
│   │   ├── db/                       # Async SQLAlchemy session & SQLite schema init
│   │   ├── models/                   # ORM models (User, Dataset, Document, Analysis, Forecast, Report, Chat)
│   │   ├── schemas/                  # Pydantic v2 request/response contracts
│   │   ├── services/
│   │   │   ├── agents/               # Google ADK agents, orchestrator, and tools
│   │   │   ├── crud/                 # Database CRUD repositories
│   │   │   ├── analytics.py          # Profiling, stats, correlations, cleaning
│   │   │   ├── forecasting.py        # Chronological split time-series forecasting
│   │   │   ├── gemini.py             # Gemini API integration
│   │   │   ├── parser.py             # CSV, XLSX, PDF, DOCX, TXT ingestion & dtype inference
│   │   │   ├── rag.py                # ChromaDB chunking, embeddings & semantic retrieval
│   │   │   ├── reports.py            # ReportLab 11-section executive PDF builder
│   │   │   ├── storage.py            # Supabase Storage & local storage adapter
│   │   │   └── visualization.py      # Chart aggregation & data shaping
│   │   └── main.py                   # FastAPI app factory, CORS & lifespan hooks
│   ├── tests/                        # Pytest suites (auth, upload, analytics, RAG, ADK, forecasting, reports, CRUD)
│   ├── .env.example                  # Backend environment variable template
│   ├── alembic.ini
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   └── run.py                        # Windows-safe Uvicorn launcher (SelectorEventLoop + port 8000)
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/               # Button, Card, Input, Modal, Table, Skeleton, StatusBadge, ProtectedRoute, MarkdownRenderer
│   │   │   ├── dashboard/            # ArchitectureOverview, HealthStatusCard
│   │   │   ├── layout/               # AppLayout, AuthLayout, Sidebar, TopNavbar, Header
│   │   │   ├── upload/               # FilePreviewModal
│   │   │   └── visualization/        # VisualizerStudio, ChartCanvas, ChartControlsPanel, Recharts & Plotly components
│   │   ├── context/                  # AuthContext, ThemeContext, ToastContext
│   │   ├── pages/
│   │   │   ├── home/                 # HomePage (/)
│   │   │   ├── auth/                 # LoginPage, SignUpPage, ForgotPasswordPage
│   │   │   ├── dashboard/            # DashboardPage (/dashboard)
│   │   │   ├── upload/               # UploadDataPage (/upload)
│   │   │   ├── analytics/            # DataAnalyticsPage (/analytics)
│   │   │   ├── assistant/            # AIAssistantPage (/assistant)
│   │   │   ├── documents/            # DocumentIntelligencePage (/documents)
│   │   │   ├── forecasting/          # ForecastingPage (/forecasting)
│   │   │   ├── reports/              # ReportsPage (/reports)
│   │   │   └── settings/             # SettingsPage (/settings)
│   │   ├── services/                 # api.ts, firebase.ts, api.test.ts
│   │   └── types/                    # TypeScript API and UI types
│   ├── .env.example                  # Frontend environment variable template
│   ├── package.json
│   └── vite.config.ts                # Vite dev server (port 5173)
├── docs/                             # ARCHITECTURE.md, API.md, data_visualization.md
├── tests/                            # Monorepo integration test documentation
├── .env.example                      # Root reference env template
└── README.md
```

---

## Environment Configuration

Copy the environment templates before running locally and fill in your credentials (`.env` files are excluded via `.gitignore`):

```powershell
# From project root
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

### Backend (`backend/.env`)
- **Server**: `ENVIRONMENT`, `PORT=8000`, `HOST=0.0.0.0`, `CORS_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173"]`
- **Database**: `DATABASE_URL` (Supabase PostgreSQL `postgresql+psycopg://...`; falls back cleanly to local SQLite in dev if unset/unreachable)
- **Supabase Storage**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_UPLOADS`, `STORAGE_BUCKET_REPORTS`
- **Firebase Admin**: `FIREBASE_PROJECT_ID`, `FIREBASE_CREDENTIALS_PATH` or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`
- **AI & Vector DB**: `GEMINI_API_KEY`, `GEMINI_MODEL`, `CHROMA_PERSIST_DIRECTORY`

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL=http://localhost:8000`
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`

---

## Setup & Running Locally (Windows PowerShell)

### Prerequisites
- **Python**: `3.12+`
- **Node.js**: `v20+` or `v22+` with `npm`

### 1. Install Dependencies

```powershell
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Frontend
cd ..\frontend
npm install
```

### 2. Start the Backend Server (`http://localhost:8000`)

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python run.py
```

*(On Windows, `run.py` sets `WindowsSelectorEventLoopPolicy` for `psycopg` 3 async compatibility and launches Uvicorn on `0.0.0.0:8000`.)*

- Swagger Docs: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- Health Probe: `http://localhost:8000/health`

### 3. Start the Frontend Dev Server (`http://localhost:5173`)

Open a second PowerShell terminal:

```powershell
cd frontend
npm run dev
```

---

## Testing, Linting & Production Build

```powershell
# Backend test suite (from backend/)
.\.venv\Scripts\pytest -v

# Frontend unit tests, lint & production build (from frontend/)
npm test
npm run lint
npm run build
```

---

## API Overview (`/api/v1`)

| Module | Router Prefix / Endpoints | Purpose |
| :--- | :--- | :--- |
| **Health** | `/health`, `/api/v1/health` | Service uptime and dependency status (`database`, `storage`, `gemini`, `firebase`) |
| **Users / Auth** | `/api/v1/me`, `/api/v1/users` | Firebase token verification and PostgreSQL user profile sync |
| **Storage & Upload** | `/api/v1/storage/*` | Multi-format upload, row preview, file listing, signed download & deletion |
| **Datasets** | `/api/v1/datasets/*` | Dataset catalog CRUD and active dataset metadata |
| **Analytics & Charts** | `/api/v1/analytics/*` | Schema profiling, summary stats, correlations, cleaning, chart data & saved configs |
| **AI Chat (ADK)** | `/api/v1/chat/*` | Multi-agent ADK + Gemini dataset conversation threads |
| **Document RAG** | `/api/v1/documents/*` | Document ingestion, ChromaDB indexing, and cited semantic Q&A |
| **Forecasting** | `/api/v1/forecasts/*` | Chronological split forecasting, model comparison & history |
| **Reports** | `/api/v1/reports/*` | 11-section ReportLab PDF compilation and archive download |

---

## Additional Documentation
- [Architecture Overview](docs/ARCHITECTURE.md)
- [API Contracts](docs/API.md)
- [Data Visualization Guide](docs/data_visualization.md)
