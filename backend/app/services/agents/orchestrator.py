"""Google Agent Development Kit (ADK) Multi-Agent Orchestrator Service.

Coordinates the 7 specialized analytical agents:
- Coordinator Agent
- Data Analysis Agent
- Research Agent
- Visualization Agent
- Forecasting Agent
- Document RAG Agent
- Report Generation Agent

Enforces Firebase authentication, dataset ownership, safe tool execution,
and structured multi-agent outputs.
"""
import asyncio
import os
import re
import uuid
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from google.adk.runners import InMemoryRunner
from google.genai import types

from app.core.config import settings
from app.core.exceptions import (
    AIModelException,
    ModelQuotaExceededException,
    ModelTimeoutException,
    ResourceNotFoundException,
)
from app.core.logging import logger
from app.models.chat import ChatMessage
from app.services.agents.agents import ALL_AGENTS, coordinator_agent
from app.services.agents.tools import (
    AgentExecutionContext,
    get_agent_execution_context,
    set_agent_execution_context,
)

# Ensure Google ADK has access to GEMINI_API_KEY from environment
if settings.GEMINI_API_KEY and "GEMINI_API_KEY" not in os.environ:
    os.environ["GEMINI_API_KEY"] = settings.GEMINI_API_KEY


# Human-friendly agent titles
AGENT_DISPLAY_NAMES: Dict[str, str] = {
    "coordinator_agent": "Coordinator Agent",
    "data_analysis_agent": "Data Analysis Agent",
    "research_agent": "Research Agent",
    "visualization_agent": "Visualization Agent",
    "forecasting_agent": "Forecasting Agent",
    "document_rag_agent": "Document RAG Agent",
    "report_generation_agent": "Report Generation Agent",
}


class ADKMultiAgentService:
    """Enterprise multi-agent orchestrator integrating Google ADK into Insight AI."""

    def __init__(self) -> None:
        self._runners: Dict[str, InMemoryRunner] = {}
        # Ensure GEMINI_API_KEY is available in os.environ
        if settings.GEMINI_API_KEY:
            os.environ["GEMINI_API_KEY"] = settings.GEMINI_API_KEY

    def _get_runner_for_agent(self, agent_name: str) -> InMemoryRunner:
        """Retrieves or creates a cached InMemoryRunner for a specific ADK agent."""
        if agent_name not in self._runners:
            agent = ALL_AGENTS.get(agent_name, coordinator_agent)
            runner = InMemoryRunner(agent=agent, app_name=f"InsightAI_{agent_name}")
            runner.auto_create_session = True
            self._runners[agent_name] = runner
        return self._runners[agent_name]

    def get_available_agents(self) -> List[Dict[str, Any]]:
        """Returns metadata for all available ADK agents."""
        return [
            {
                "id": name,
                "name": AGENT_DISPLAY_NAMES.get(name, name),
                "description": agent.description,
                "tools_count": len(agent.tools or []),
                "sub_agents_count": len(agent.sub_agents or []),
                "is_coordinator": (name == "coordinator_agent"),
            }
            for name, agent in ALL_AGENTS.items()
        ]

    async def execute_query(
        self,
        prompt: str,
        user_id: uuid.UUID,
        session_id: uuid.UUID,
        dataset_df: Optional[pd.DataFrame] = None,
        dataset_name: Optional[str] = None,
        dataset_id: Optional[uuid.UUID] = None,
        target_agent: Optional[str] = None,
        history_messages: Optional[List[ChatMessage]] = None,
        timeout_seconds: Optional[int] = None,
    ) -> Tuple[str, str, List[str], List[str], Dict[str, Any]]:
        """
        Executes a user request through the Google ADK Multi-Agent architecture.

        Returns:
            Tuple of:
            (
                assistant_markdown_text,
                responding_agent_name,
                tool_calls_executed,
                suggested_followups,
                structured_metadata
            )
        """
        timeout = float(timeout_seconds or settings.GEMINI_TIMEOUT_SECONDS)

        # 1. Establish thread-safe execution context for tool authorization
        context = AgentExecutionContext(
            user_id=user_id,
            dataset_id=dataset_id,
            dataset_df=dataset_df,
            dataset_name=dataset_name,
        )
        set_agent_execution_context(context)

        # 2. Select target root agent
        agent_key = (target_agent or "coordinator_agent").strip().lower()
        if agent_key not in ALL_AGENTS:
            # Map shorthand names (e.g. "data_analysis" -> "data_analysis_agent")
            for k in ALL_AGENTS.keys():
                if agent_key in k:
                    agent_key = k
                    break
            else:
                agent_key = "coordinator_agent"

        runner = self._get_runner_for_agent(agent_key)

        # 3. Format message Content for Google GenAI SDK
        user_content = types.Content(
            role="user",
            parts=[types.Part.from_text(text=prompt)],
        )

        user_id_str = str(user_id)
        session_id_str = str(session_id)

        accumulated_text_parts: List[str] = []
        executed_tools: List[str] = []
        active_author = agent_key

        async def _run_stream() -> None:
            nonlocal active_author
            async for event in runner.run_async(
                user_id=user_id_str,
                session_id=session_id_str,
                new_message=user_content,
            ):
                # Track author changes (multi-agent transfers)
                if getattr(event, "author", None):
                    active_author = event.author

                # Check for tool call actions
                actions = getattr(event, "actions", None)
                if actions:
                    route = getattr(actions, "route", None)
                    if route:
                        executed_tools.append(f"delegate_to_agent({route})")
                    transfer = getattr(actions, "transfer_to_agent", None)
                    if transfer:
                        executed_tools.append(f"transfer_to_agent({transfer})")

                # Collect textual content
                content = getattr(event, "content", None)
                if content and content.parts:
                    for part in content.parts:
                        if getattr(part, "function_call", None):
                            fn_call = part.function_call
                            executed_tools.append(f"{fn_call.name}()")
                        if getattr(part, "text", None):
                            accumulated_text_parts.append(part.text)

        try:
            await asyncio.wait_for(_run_stream(), timeout=timeout)
        except asyncio.TimeoutError:
            logger.error("ADK agent execution timed out after %d seconds.", timeout)
            raise ModelTimeoutException(
                message=f"ADK Agent execution timed out after {timeout} seconds.",
                details={"agent": agent_key, "timeout_seconds": timeout},
            )
        except Exception as exc:
            err_str = str(exc)
            logger.error("ADK multi-agent execution failed: %s", exc)

            if "429" in err_str or "quota" in err_str.lower() or "resource_exhausted" in err_str.lower():
                raise ModelQuotaExceededException(
                    message="Google Gemini API quota exceeded while executing multi-agent reasoning.",
                    details={"agent": agent_key, "raw_error": err_str},
                )

            if "503" in err_str or "unavailable" in err_str.lower() or "high demand" in err_str.lower():
                raise AIModelException(
                    message="Google Gemini is currently experiencing temporary high demand (503 Service Unavailable). Please retry in a few moments.",
                    details={"agent": agent_key, "code": 503},
                )

            raise AIModelException(
                message=f"Agent execution encountered an error: {err_str}",
                details={"agent": agent_key},
            )

        full_response = "\n".join(accumulated_text_parts).strip()
        if not full_response:
            full_response = "The requested agent processed the query, but no textual output was returned."

        # Extract follow-ups
        cleaned_text, followups = self._extract_followups(full_response)

        # Build structured metadata
        author_display = AGENT_DISPLAY_NAMES.get(active_author, active_author.replace("_", " ").title())
        structured_metadata: Dict[str, Any] = {
            "agent_id": active_author,
            "agent_display_name": author_display,
            "tools_invoked": list(dict.fromkeys(executed_tools)),
            "framework": "Google Agent Development Kit (ADK)",
        }

        return cleaned_text, author_display, list(dict.fromkeys(executed_tools)), followups, structured_metadata

    def _extract_followups(self, text: str) -> Tuple[str, List[str]]:
        """Parses follow-up action pills from response markdown."""
        suggested: List[str] = []
        cleaned_text = text

        pattern = re.compile(
            r"(?:###?\s*(?:Suggested Follow-ups?|Follow-up Questions?|Next Steps?|Recommended Questions?))(.*?)(?:$)",
            re.IGNORECASE | re.DOTALL,
        )
        match = pattern.search(text)
        if match:
            followup_block = match.group(1).strip()
            bullet_lines = re.findall(r"^[ \t]*[-*•\d\.]+[ \t]+(.+)$", followup_block, re.MULTILINE)
            for line in bullet_lines:
                clean_q = line.strip().strip('"').strip("'")
                if len(clean_q) > 8 and not clean_q.startswith("http"):
                    suggested.append(clean_q)

        if not suggested:
            suggested = [
                "Would you like a chart visualizing these metrics?",
                "Should we test for statistical outliers with IQR?",
                "Generate an executive summary report for these findings",
            ]

        return cleaned_text, suggested


adk_agent_service = ADKMultiAgentService()

