import uuid
import pytest
from app.db.session import async_session_factory
from app.services.crud import (
    user_crud,
    dataset_crud,
    document_crud,
    analysis_crud,
    chat_crud,
    forecast_crud,
    report_crud,
)
from app.schemas.dataset import DatasetCreate
from app.schemas.document import DocumentCreate
from app.schemas.analysis import AnalysisJobCreate
from app.schemas.chat import ChatMessageCreate, ChatSessionCreate
from app.schemas.forecast import ForecastCreate
from app.schemas.report import ReportCreate


@pytest.mark.asyncio
async def test_full_database_lifecycle_and_user_isolation():
    """
    Comprehensive Database Integration Test:
    1. Creates/syncs user by Firebase UID.
    2. Creates and queries dataset under user ownership.
    3. Creates document under user ownership.
    4. Creates analysis job linked to dataset and user.
    5. Creates chat session and message with session ownership check.
    6. Creates forecast with JSONB metrics and predictions.
    7. Creates report under user ownership.
    8. Enforces user isolation: another user cannot access records.
    """
    test_firebase_uid = f"integ-test-{uuid.uuid4().hex[:10]}"
    test_email = f"{test_firebase_uid}@insightflow-1109.firebaseapp.com"

    async with async_session_factory() as db:
        # 1. Sync User
        user = await user_crud.sync_firebase_user(
            db,
            firebase_uid=test_firebase_uid,
            email=test_email,
            display_name="Integration Tester",
        )
        assert user.id is not None
        assert user.firebase_uid == test_firebase_uid

        # 2. Create Dataset
        dataset_in = DatasetCreate(
            filename="sales_data_q4.csv",
            storage_path=f"datasets/{user.id}/sales_data_q4.csv",
            file_type="csv",
            file_size=1048576,
            row_count=50000,
            column_count=12,
            status="ready",
        )
        dataset = await dataset_crud.create_for_user(db, obj_in=dataset_in, user_id=user.id)
        assert dataset.id is not None
        assert dataset.user_id == user.id

        # Query Datasets by User
        user_datasets = await dataset_crud.get_multi_for_user(db, user_id=user.id)
        assert len(user_datasets) >= 1
        assert any(d.id == dataset.id for d in user_datasets)

        # 3. Create Document
        doc_in = DocumentCreate(
            filename="market_research.pdf",
            storage_path=f"documents/{user.id}/market_research.pdf",
            file_type="pdf",
            indexing_status="indexed",
        )
        doc = await document_crud.create_for_user(db, obj_in=doc_in, user_id=user.id)
        assert doc.id is not None
        assert doc.user_id == user.id

        # 4. Create Analysis Job (JSONB result)
        job_in = AnalysisJobCreate(
            dataset_id=dataset.id,
            analysis_type="exploratory",
            result={"summary_statistics": {"mean": 42.5, "std": 1.2}, "outliers_detected": 0},
            status="completed",
        )
        job = await analysis_crud.create_for_user(db, obj_in=job_in, user_id=user.id)
        assert job.id is not None
        assert job.result["summary_statistics"]["mean"] == 42.5

        # 5. Create Chat Session & Message
        session_in = ChatSessionCreate(title="Q4 Revenue Analysis")
        session = await chat_crud.create_session_for_user(db, obj_in=session_in, user_id=user.id)
        assert session.id is not None
        assert session.user_id == user.id

        msg_in = ChatMessageCreate(role="user", content="What was the top selling product in Q4?")
        message = await chat_crud.add_message_to_session(
            db, session_id=session.id, user_id=user.id, obj_in=msg_in
        )
        assert message is not None
        assert message.id is not None
        assert message.session_id == session.id

        # 6. Create Forecast (JSONB metrics & predictions)
        forecast_in = ForecastCreate(
            dataset_id=dataset.id,
            model_name="Prophet",
            metrics={"mape": 0.042, "rmse": 12.8},
            predictions={"dates": ["2026-11-01", "2026-11-02"], "values": [10500, 10800]},
        )
        forecast = await forecast_crud.create_for_user(db, obj_in=forecast_in, user_id=user.id)
        assert forecast.id is not None
        assert forecast.metrics["mape"] == 0.042

        # 7. Create Report
        report_in = ReportCreate(
            filename="q4_financial_overview.pdf",
            storage_path=f"reports/{user.id}/q4_financial_overview.pdf",
            status="completed",
        )
        report = await report_crud.create_for_user(db, obj_in=report_in, user_id=user.id)
        assert report.id is not None
        assert report.user_id == user.id

        # 8. Enforce User Isolation
        other_user_id = uuid.uuid4()
        other_datasets = await dataset_crud.get_multi_for_user(db, user_id=other_user_id)
        assert len(other_datasets) == 0  # Blocked: cannot see user's datasets

        isolated_dataset = await dataset_crud.get_by_id_for_user(db, id=dataset.id, user_id=other_user_id)
        assert isolated_dataset is None  # Blocked across tenant boundary

        # Cannot add message to another user's chat session
        forbidden_msg = await chat_crud.add_message_to_session(
            db, session_id=session.id, user_id=other_user_id, obj_in=msg_in
        )
        assert forbidden_msg is None

        # Clean up / Commit
        await db.commit()
