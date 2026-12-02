"""Kết nối Redis 7 async (redis-py) + bộ nhớ cục bộ tự động cho môi trường local.

Production / Staging luôn fail-closed nếu thiếu ``REDIS_URL``. Ở môi trường ``APP_ENV=local``
không cấu hình Redis, hệ thống tự kích hoạt ``FakeAsyncRedis`` trong tiến trình (hỗ trợ đầy đủ
TTL, Lua HSM, Pub/Sub WebSocket) để người dùng trải nghiệm Khiên 24h & Ghép Người thân mà không
bao giờ gặp lỗi hạ tầng 503. Test vẫn có thể thay client bằng ``set_redis_client``.
"""

from __future__ import annotations

import asyncio
from typing import Literal, cast

from redis.asyncio import Redis

from app.core.config import AppEnv, Settings, get_settings
from app.core.errors import AppError, ErrorCode
from app.core.logging import get_logger

logger = get_logger("vayshield.redis")

_client: Redis | None = None
_storage_mode: StorageMode = "unconfigured"

HealthStatus = Literal["ok", "down", "skipped"]
StorageMode = Literal["redis", "local_memory", "unconfigured"]


def storage_mode() -> StorageMode:
    """Chế độ lưu trữ trạng thái hiện hành: ``redis`` | ``local_memory`` | ``unconfigured``."""
    return _storage_mode


def _build_local_memory_redis() -> Redis | None:
    try:
        import fakeredis
    except ImportError:
        logger.warning("local_memory_redis_unavailable_missing_fakeredis")
        return None
    logger.info("redis_local_memory_fallback_enabled")
    return cast(Redis, fakeredis.FakeAsyncRedis(decode_responses=True))


def init_redis(settings: Settings | None = None) -> Redis | None:
    """Tạo client nếu có ``REDIS_URL``; ở ``APP_ENV=local`` tự bật bộ nhớ trong tiến trình."""
    global _client, _storage_mode
    if _client is not None:
        return _client
    cfg = settings or get_settings()
    if cfg.redis_url is not None:
        timeout = cfg.redis_socket_timeout_ms / 1000
        _client = Redis.from_url(
            cfg.redis_url.get_secret_value(),
            decode_responses=True,
            socket_timeout=timeout,
            socket_connect_timeout=max(timeout, 0.5),
            health_check_interval=30,
        )
        _storage_mode = "redis"
        return _client
    if cfg.app_env is AppEnv.LOCAL:
        local_client = _build_local_memory_redis()
        if local_client is not None:
            _client = local_client
            _storage_mode = "local_memory"
            return _client
    _storage_mode = "unconfigured"
    return None


def set_redis_client(client: Redis | None) -> None:
    """Gắn client có sẵn (vd fakeredis trong test)."""
    global _client, _storage_mode
    _client = client
    if client is None:
        _storage_mode = "unconfigured"
    elif type(client).__module__.startswith("fakeredis"):
        _storage_mode = "local_memory"
    else:
        _storage_mode = "redis"


def get_redis() -> Redis:
    """FastAPI dependency / helper. 503 nếu Redis chưa cấu hình ở môi trường strict."""
    client = init_redis()
    if client is None:
        raise AppError(
            ErrorCode.SERVICE_DEGRADED,
            503,
            "Dịch vụ bảo vệ trực tuyến tạm gián đoạn. Vui lòng thử lại sau ít giây.",
        )
    return client


async def close_redis() -> None:
    global _client, _storage_mode
    if _client is not None:
        await _client.aclose()
    _client = None
    _storage_mode = "unconfigured"


async def check_redis(timeout_s: float = 0.5) -> HealthStatus:
    client = init_redis()
    if client is None:
        return "skipped"
    try:
        async with asyncio.timeout(timeout_s):
            await client.ping()
    except Exception:
        return "down"
    return "ok"
