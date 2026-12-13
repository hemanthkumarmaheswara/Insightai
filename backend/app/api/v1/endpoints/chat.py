from datetime import datetime
import uuid
from typing import Any, Dict, List, Optional, cast
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.core.exceptions import (
        AIModelException,
        ResourceNotFoundException,
        ValidationException,
    )
    from app.core.logging import logger
    from app.core.security import get_current_user
    from app.db.session import get_db_session
    from app.models.chat import ChatMessage, ChatSession
    from app.models.user import User
    from app.schemas.chat import (
        AgentInfoResponse,
        ChatMessageCreate,
        ChatMessageResponse,
        ChatPromptRequest,
        ChatPromptResponse,
        ChatSessionCreate,
        ChatSessionResponse,
        GeminiModelInfo,
    )
    from app.services.analytics import load_dataframe_from_bytes
    from app.services.agents import adk_agent_service
    from app.services.crud import chat_crud, dataset_crud
    from app.services.gemini import gemini_service
    from app.services.storage import BUCKET_USER_UPLOADS, storage_service
except ImportError:
    from backend.app.core.exceptions import (
        AIModelException,
        ResourceNotFoundException,
        ValidationException,
    )
    from backend.app.core.logging import logger
    from backend.app.core.security import get_current_user
    from backend.app.db.session import get_db_session
    from backend.app.models.chat import ChatMessage, ChatSession
    from backend.app.models.user import User
    from backend.app.schemas.chat import (
        AgentInfoResponse,
        ChatMessageCreate,
        ChatMessageResponse,
        ChatPromptRequest,
        ChatPromptResponse,
        ChatSessionCreate,
        ChatSessionResponse,
        GeminiModelInfo,
    )
    from backend.app.services.analytics import load_dataframe_from_bytes
    from backend.app.services.agents import adk_agent_service
    from backend.app.services.crud import chat_crud, dataset_crud
    from backend.app.services.gemini import gemini_service
    from backend.app.services.storage import BUCKET_USER_UPLOADS, storage_service

router = APIRouter(prefix="/chat", tags=["AI Assistant"])


@router.get(
    "/models",
    response_model=List[GeminiModelInfo],
    summary="List Supported Gemini Models",
    description="Returns available configurable Gemini models for AI assistant chat.",
)
async def list_models(
    current_user: User = Depends(get_current_user),
) -> List[GeminiModelInfo]:
    """Returns available Gemini models for client-side selection."""
    return gemini_service.get_supported_models()


@router.get(
    "/agents",
    response_model=List[AgentInfoResponse],
    summary="List Supported Google ADK Agents",
    description="Returns available specialized autonomous agents in the Google ADK hierarchy.",
)
async def list_agents(
    current_user: User = Depends(get_current_user),
) -> List[AgentInfoResponse]:
    """Returns the 7 specialized Google ADK agents and their capabilities."""
    agents_data = adk_agent_service.get_available_agents()
    return [AgentInfoResponse(**a) for a in agents_data]


@router.get(
    "/sessions",
    response_model=List[ChatSessionResponse],
    summary="List User Chat Sessions",
    description="Fetches recent chat sessions belonging to the authenticated user.",
)
async def list_sessions(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> List[ChatSessionResponse]:
    user_id = cast(uuid.UUID, current_user.id)
    sessions = await chat_crud.get_sessions_for_user(
        db, user_id=user_id, skip=skip, limit=limit
    )
    return [
        ChatSessionResponse(
            id=cast(uuid.UUID, s.id),
            user_id=cast(uuid.UUID, s.user_id),
            title=str(s.title),
            created_at=cast(datetime, s.created_at),
            messages=None,
        )
        for s in sessions
    ]


@router.post(
    "/sessions",
    response_model=ChatSessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create New Chat Session",
    description="Creates a new conversation session for the user.",
)
async def create_session(
    body: Optional[ChatSessionCreate] = None,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> ChatSessionResponse:
    user_id = cast(uuid.UUID, current_user.id)
    title = body.title if body and body.title else "New Analytics Chat"
    session = await chat_crud.create_session_for_user(
        db, obj_in=ChatSessionCreate(title=title), user_id=user_id
    )
    return ChatSessionResponse(
        id=cast(uuid.UUID, session.id),
        user_id=cast(uuid.UUID, session.user_id),
        title=str(session.title),
        created_at=cast(datetime, session.created_at),
        messages=[],
    )


@router.get(
    "/sessions/{session_id}",
    response_model=ChatSessionResponse,
    summary="Get Chat Session with History",
    description="Retrieves a specific chat session with its full message history.",
)
async def get_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> ChatSessionResponse:
    user_id = cast(uuid.UUID, current_user.id)
    session = await chat_crud.get_session_by_id_for_user(
        db, session_id=session_id, user_id=user_id
    )
    if not session:
        raise ResourceNotFoundException(
            message="Chat session not found.",
            details={"session_id": str(session_id)},
        )
    return ChatSessionResponse(
        id=cast(uuid.UUID, session.id),
        user_id=cast(uuid.UUID, session.user_id),
        title=str(session.title),
        created_at=cast(datetime, session.created_at),
        messages=[ChatMessageResponse.model_validate(m) for m in session.messages] if session.messages else [],
    )


@router.delete(
    "/sessions/{session_id}",
    summary="Delete Chat Session",
    description="Permanently deletes a chat session and all cascading messages.",
)
async def delete_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    user_id = cast(uuid.UUID, current_user.id)
    deleted = await chat_crud.delete_session_for_user(
        db, session_id=session_id, user_id=user_id
    )
    if not deleted:
        raise ResourceNotFoundException(
            message="Chat session not found or access denied.",
            details={"session_id": str(session_id)},
        )
    return {"success": True, "message": "Chat session deleted successfully."}


@router.post(
    "/message",
    response_model=ChatPromptResponse,
    summary="Send Message to Gemini Assistant",
    description=(
        "Sends a user question to Google Gemini with dataset-grounded analytical reasoning, "
        "verified numerical computations, history persistence, and follow-up generation."
    ),
)
async def send_chat_message(
    request: ChatPromptRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> ChatPromptResponse:
    user_id = cast(uuid.UUID, current_user.id)
    session_id_val: uuid.UUID

    # 1. Resolve or create chat session
    if request.session_id:
        session = await chat_crud.get_session_by_id_for_user(
            db, session_id=request.session_id, user_id=user_id
        )
        if not session:
            raise ResourceNotFoundException(
                message="Chat session not found.",
                details={"session_id": str(request.session_id)},
            )
        session_id_val = request.session_id
    else:
        # Create new session with intelligent title based on prompt
        title_snippet = request.prompt.strip().replace("\n", " ")
        if len(title_snippet) > 40:
            title_snippet = title_snippet[:37] + "..."
        session = await chat_crud.create_session_for_user(
            db, obj_in=ChatSessionCreate(title=title_snippet), user_id=user_id
        )
        session_id_val = cast(uuid.UUID, session.id)

    # 2. Resolve dataset if specified (Enforce user tenant isolation)
    dataset = None
    dataset_df = None
    dataset_filename = None
    if request.dataset_id:
        dataset = await dataset_crud.get_by_id_for_user(
            db, id=request.dataset_id, user_id=user_id
        )
        if not dataset:
            raise ResourceNotFoundException(
                message="Specified dataset was not found or access denied.",
                details={"dataset_id": str(request.dataset_id)},
            )
        try:
            file_bytes = await storage_service.download_file(
                bucket=BUCKET_USER_UPLOADS, object_path=dataset.storage_path
            )
            dataset_df = load_dataframe_from_bytes(file_bytes, dataset.filename)
            dataset_filename = dataset.filename
        except Exception as exc:
            logger.warning("Could not load dataset bytes for chat grounding: %s", exc)

    # 3. Retrieve recent session history for conversational context
    history_session = await chat_crud.get_session_by_id_for_user(
        db, session_id=session_id_val, user_id=user_id
    )
    existing_messages: Optional[List[ChatMessage]] = (
        cast(List[ChatMessage], history_session.messages)
        if (history_session and history_session.messages is not None)
        else None
    )

    # 4. Save User message to Supabase PostgreSQL
    user_msg_record = await chat_crud.add_message_to_session(
        db,
        session_id=session_id_val,
        user_id=user_id,
        obj_in=ChatMessageCreate(role="user", content=request.prompt),
    )
    if not user_msg_record:
        raise AIModelException(message="Failed to persist user chat message.")

    # 5. Invoke Google ADK Multi-Agent Service or Gemini Service
    agent_used: Optional[str] = None
    structured_output: Optional[Dict[str, Any]] = None

    if request.use_multi_agent:
        try:
            assistant_text, agent_display, tool_calls, suggested_actions, structured_output = (
                await adk_agent_service.execute_query(
                    prompt=request.prompt,
                    user_id=user_id,
                    session_id=session_id_val,
                    dataset_df=dataset_df,
                    dataset_name=dataset_filename,
                    dataset_id=dataset.id if dataset else None,
                    target_agent=request.agent,
                    history_messages=existing_messages,
                )
            )
            agent_used = agent_display
            model_used = f"Google ADK ({request.model or 'gemini-flash-lite-latest'})"
        except Exception as adk_exc:
            logger.warning("ADK multi-agent execution fallback: %s", adk_exc)
            # Seamless fallback to direct Gemini service
            assistant_text, tool_calls, suggested_actions, model_used = (
                await gemini_service.generate_response(
                    prompt=request.prompt,
                    model=request.model,
                    history_messages=existing_messages,
                    dataset_df=dataset_df,
                    dataset_name=dataset_filename,
                )
            )
            agent_used = "Gemini Direct Copilot"
    else:
        assistant_text, tool_calls, suggested_actions, model_used = (
            await gemini_service.generate_response(
                prompt=request.prompt,
                model=request.model,
                history_messages=existing_messages,
                dataset_df=dataset_df,
                dataset_name=dataset_filename,
            )
        )
        agent_used = "Gemini Direct Copilot"

    # 6. Save Assistant response to Supabase PostgreSQL
    assistant_msg_record = await chat_crud.add_message_to_session(
        db,
        session_id=session_id_val,
        user_id=user_id,
        obj_in=ChatMessageCreate(role="assistant", content=assistant_text),
    )
    if not assistant_msg_record:
        raise AIModelException(message="Failed to persist assistant chat response.")

    # Construct response
    user_msg_resp = ChatMessageResponse.model_validate(user_msg_record)
    assistant_msg_resp = ChatMessageResponse(
        id=cast(uuid.UUID, assistant_msg_record.id),
        session_id=cast(uuid.UUID, assistant_msg_record.session_id),
        role=str(assistant_msg_record.role),
        content=str(assistant_msg_record.content),
        created_at=cast(datetime, assistant_msg_record.created_at),
        tool_calls=tool_calls,
        suggested_actions=suggested_actions,
    )

    return ChatPromptResponse(
        session_id=session_id_val,
        message_id=cast(uuid.UUID, assistant_msg_record.id),
        user_message=user_msg_resp,
        assistant_message=assistant_msg_resp,
        tool_calls=tool_calls,
        suggested_actions=suggested_actions,
        model_used=model_used,
        agent_used=agent_used,
        structured_output=structured_output,
    )
