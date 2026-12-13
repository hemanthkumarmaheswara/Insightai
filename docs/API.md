# Insight AI - API Reference

## Base URL
- Development: `http://localhost:8000`
- API Version 1 Prefix: `/api/v1`

## System Endpoints

### 1. Root Health Check
- **Path**: `GET /health`
- **Description**: Returns quick server liveness and system health.
- **Response**:
```json
{
  "status": "healthy",
  "app_name": "Insight AI API",
  "version": "0.1.0",
  "environment": "development",
  "timestamp": "2026-10-26T15:05:00.000000Z",
  "uptime_seconds": 12.34
}
```

### 2. API v1 Status Check
- **Path**: `GET /api/v1/health`
- **Description**: Detailed API v1 status including service dependency indicators.
- **Response**:
```json
{
  "status": "healthy",
  "app_name": "Insight AI API",
  "version": "0.1.0",
  "environment": "development",
  "timestamp": "2026-10-26T15:05:00.000000Z",
  "uptime_seconds": 12.34,
  "services": {
    "database": "unconfigured",
    "storage": "unconfigured",
    "gemini": "unconfigured"
  }
}
```

## Interactive Documentation
- OpenAPI Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
