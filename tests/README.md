# Insight AI Tests

This directory houses cross-cutting tests, integration tests, and performance benchmarks.

## Structure
- `backend/tests/`: Unit and API router tests executed via `pytest`.
- `frontend/tests/`: Component and client tests.
- `tests/`: End-to-end integration and smoke test scripts.

## Running Tests
### Backend
```powershell
cd d:\Insightflow\backend
.\.venv\Scripts\pytest
```

### Frontend
```powershell
cd d:\Insightflow\frontend
npm run test # or npm test
```
