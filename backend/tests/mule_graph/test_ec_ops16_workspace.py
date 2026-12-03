"""EC-OPS16 (T04/M3): Workspace B2B không trắng trơn — 3 cụm lịch sử có nhãn + cụm thứ 4 live."""

from __future__ import annotations

from datetime import timedelta
from uuid import uuid4

from app.copilot.repository import InMemoryOpsRepository
from app.copilot.service import list_clusters
from app.core.clock import FakeClock
from app.core.schemas.ops import EvidenceChannel, ScamTrap, SeverityLevel
from app.mule_graph.models import ClusterRecord
from app.mule_graph.repository import InMemoryRepository
from app.mule_graph.service import MuleGraphService

LABEL = "[Dữ liệu Mô phỏng Thực tiễn]"


async def test_ec_ops16_seeded_clusters_then_live_fourth_cluster(
    repo: InMemoryRepository, mule_service: MuleGraphService, fake_clock: FakeClock
) -> None:
    """EC-OPS16: 3 cụm seed gắn nhãn mô phỏng; quét mới (2 STK cùng dải VA) → cụm thứ 4 live."""
    now = fake_clock.now()
    for i, sev in enumerate(
        (SeverityLevel.WATCH, SeverityLevel.ELEVATED, SeverityLevel.CRITICAL_WAVE)
    ):
        cid = uuid4()
        repo.clusters[cid] = ClusterRecord(
            id=cid,
            campaign_label=f"{LABEL} Chiến dịch {i}",
            dominant_scam_trap=ScamTrap.TRAP_2_SHARK_APK,
            severity_level=sev,
            first_seen_at=now - timedelta(days=30),
            last_seen_at=now - timedelta(days=10 + i),
        )
    ops = InMemoryOpsRepository(repo)

    before = await list_clusters(ops, severity=None, limit=20, cursor=None)
    assert len(before.items) == 3
    assert all(c.is_simulated_seed for c in before.items)

    for account in ("9638880001", "9638880002"):
        await mule_service.report_mule_account(
            bank_bin="970436",
            account_no=account,
            reporter_device_id=uuid4(),
            channel=EvidenceChannel.VIETQR_CRYPTO_DECODED,
            now=fake_clock.now(),
        )
    after = await list_clusters(ops, severity=None, limit=20, cursor=None)
    assert len(after.items) == 4
    live = [c for c in after.items if not c.is_simulated_seed]
    assert len(live) == 1 and len(live[0].nodes) == 2
    assert after.items[0].cluster_id == live[0].cluster_id  # mới nhất lên đầu
    assert "9638880001" not in after.model_dump_json()  # chỉ số đã che
