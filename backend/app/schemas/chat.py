import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class ChatMessageCreate(BaseModel):
    role: str = Field(default="user", max_length=32)
    content: str = Field(..., min_length=1)


class ChatMessageResponse(BaseModel):
    id: uuid.UUID
    session_id: uuid.UUID
    role: str
    content: str
    created_at: datetime
    tool_calls: Optional[List[str]] = None
    suggested_actions: Optional[List[str]] = None

    model_config = ConfigDict(from_attributes=True)


class ChatSessionCreate(BaseModel):
    title: str = Field(default="New Analytics Chat", max_length=255)


class ChatSessionResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    created_at: datetime
    messages: Optional[List[ChatMessageResponse]] = None

    model_config = ConfigDict(from_attributes=True)


class ChatPromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=5000, description="User prompt or analytical inquiry")
    session_id: Optional[uuid.UUID] = Field(None, description="Active chat session ID. Creates new session if omitted.")
    dataset_id: Optional[uuid.UUID] = Field(None, description="Optional dataset ID to ground the analysis.")
    model: Optional[str] = Field(None, description="Gemini model override (e.g., gemini-3.5-flash, gemini-flash-latest)")
    agent: Optional[str] = Field(None, description="Target Google ADK agent (e.g. coordinator_agent, data_analysis_agent, etc.)")
    use_multi_agent: bool = Field(True, description="Whether to route through Google ADK Multi-Agent architecture.")


class ChatPromptResponse(BaseModel):
    session_id: uuid.UUID
    message_id: uuid.UUID
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
    tool_calls: List[str] = Field(default_factory=list)
    suggested_actions: List[str] = Field(default_factory=list)
    model_used: str
    agent_used: Optional[str] = Field(None, description="Name of the ADK agent that answered the inquiry.")
    structured_output: Optional[Dict[str, Any]] = Field(None, description="Structured outputs (KPIs, chart data, citations).")


class AgentInfoResponse(BaseModel):
    id: str
    name: str
    description: str
    tools_count: int
    sub_agents_count: int
    is_coordinator: bool


class GeminiModelInfo(BaseModel):
    id: str
    name: str
    description: str
    is_default: bool = False
