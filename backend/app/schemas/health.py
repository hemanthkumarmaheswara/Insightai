from datetime import datetime
from typing import Dict, Optional
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """System health response model."""

    status: str = Field(default="healthy", description="Service health status ('healthy' | 'degraded')")
    app_name: str = Field(description="Name of the application")
    version: str = Field(description="Semver application version")
    environment: str = Field(description="Deployment environment (development, staging, production)")
    timestamp: datetime = Field(description="Current server UTC timestamp")
    uptime_seconds: float = Field(description="Server uptime in seconds")
    services: Optional[Dict[str, str]] = Field(
        default=None,
        description="Subsystem status (database, storage, ai)",
    )
