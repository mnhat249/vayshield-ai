"""Schema BFF điều phối hành trình người dùng mới (/api/v1/journey/*)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

StorageMode = Literal["redis", "local_memory", "unconfigured"]
VisionMode = Literal["gemini", "deterministic_local"]
SampleTone = Literal["red", "orange", "green"]


class QuickSampleCard(BaseModel):
    """Một kịch bản hợp đồng thực tế cho phép người mới trải nghiệm 1 chạm."""

    sample_id: str
    badge_vi: str
    tone: SampleTone
    title_vi: str
    subtitle_vi: str
    highlight_metric_vi: str
    claimed_lender: str


class ActiveShieldSnapshot(BaseModel):
    """Trạng thái Khiên 24h hiện hành của thiết bị."""

    armed: bool = False
    hsm_state: str = "S0_IDLE"
    fiber_key: str | None = None
    expires_at: datetime | None = None


class LinkedGuardianSnapshot(BaseModel):
    """Trạng thái ghép đôi Người thân (Zero-Amount)."""

    linked: bool = False
    guardian_alias: str | None = None
    link_id: UUID | None = None


class JourneyBootstrapResponse(BaseModel):
    """Phản hồi khởi động 1 chạm giúp màn hình chính hiển thị tức thì không có ngõ cụt."""

    storage_mode: StorageMode
    vision_mode: VisionMode
    server_ready: bool
    quick_samples: list[QuickSampleCard]


class JourneyStateResponse(BaseModel):
    """Đồng bộ lại mạch bảo vệ khi người dùng tải lại trang hoặc quay lại ứng dụng."""

    device_id: UUID
    storage_mode: StorageMode
    active_shield: ActiveShieldSnapshot
    linked_guardian: LinkedGuardianSnapshot


class TrySampleRequest(BaseModel):
    """Tham số nhẹ khi người dùng bấm thử 1 mẫu hợp đồng thực tế."""

    daily_wage_vnd: int = Field(default=350_000, ge=50_000, le=50_000_000)


class QuickCalculateRequest(BaseModel):
    """Tính nhanh lãi thật 0-LLM cho người mới chưa có ảnh hợp đồng hoặc muốn sửa 3 ô trực tiếp."""

    nominal_principal_vnd: int = Field(ge=100_000, le=10_000_000_000)
    net_disbursed_vnd: int = Field(ge=100_000, le=10_000_000_000)
    total_repayment_vnd: int = Field(ge=100_000, le=20_000_000_000)
    tenure_days: int = Field(ge=1, le=3650)
    daily_wage_vnd: int = Field(default=350_000, ge=50_000, le=50_000_000)
    claimed_lender_name: str | None = Field(default=None, max_length=120)
    upfront_fee_demanded: bool = False
    upfront_fee_amount_vnd: int | None = Field(default=None, ge=0, le=1_000_000_000)

