"""Adapter ``GoogleGenAIClient``: ánh xạ lỗi mạng (review major) — KHÔNG gọi mạng thật."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from ai_pipeline.extraction import genai_client
from ai_pipeline.extraction.gemini_client import (
    GeminiAuthError,
    GeminiBadRequestError,
    GeminiQuotaError,
    GeminiTransientError,
    GenerationRequest,
)
from ai_pipeline.extraction.schemas import MultiImageLoanExtraction

REQ = GenerationRequest(
    model="flash", system_instruction="x", parts=(), response_schema=MultiImageLoanExtraction
)


def _install(monkeypatch: pytest.MonkeyPatch, exc: BaseException) -> None:
    class _Models:
        async def generate_content(self, **_: Any) -> Any:
            raise exc

    class _Aio:
        models = _Models()

    class _Client:
        def __init__(self, **_: Any) -> None:
            self.aio = _Aio()

    monkeypatch.setattr(genai_client, "genai", SimpleNamespace(Client=_Client))


@pytest.mark.parametrize(
    "exc",
    [
        httpx.ConnectError("đứt cáp"),
        httpx.ReadTimeout("chậm"),
        httpx.RemoteProtocolError("ngắt"),
        TimeoutError(),
        ConnectionResetError(),
    ],
)
async def test_s2_ec46_network_errors_become_transient(
    monkeypatch: pytest.MonkeyPatch, exc: BaseException
) -> None:
    """S2-EC46: httpx.ConnectError/ReadTimeout không phải OSError — vẫn phải thành lỗi tạm thời
    để cascade xoay key / chuyển model thay vì lọt ra ngoài."""
    _install(monkeypatch, exc)
    with pytest.raises(GeminiTransientError):
        await genai_client.GoogleGenAIClient().generate(REQ, api_key=SecretStr("k"))


@pytest.mark.parametrize(
    ("code", "err"),
    [
        (429, GeminiQuotaError),
        (401, GeminiAuthError),
        (403, GeminiAuthError),
        (400, GeminiBadRequestError),
        (503, GeminiTransientError),
        (None, GeminiTransientError),
    ],
)
def test_map_api_error(code: int | None, err: type[Exception]) -> None:
    assert isinstance(genai_client.map_api_error(code), err)


async def test_pydantic_schema_uses_response_json_schema(monkeypatch: pytest.MonkeyPatch) -> None:
    """Pydantic schema có gt/ge phải đi qua response_json_schema (tránh extra_forbidden)."""
    captured: list[Any] = []

    class _Models:
        async def generate_content(self, **kwargs: Any) -> Any:
            captured.append(kwargs["config"])
            return SimpleNamespace(text='{"ok": true}', candidates=[])

    class _Client:
        def __init__(self, **_: Any) -> None:
            self.aio = SimpleNamespace(models=_Models())

    monkeypatch.setattr(genai_client, "genai", SimpleNamespace(Client=_Client))
    res = await genai_client.GoogleGenAIClient().generate(REQ, api_key=SecretStr("k"))
    assert res.text == '{"ok": true}'
    assert captured[0].response_json_schema is not None
    assert captured[0].response_schema is None


async def test_logprobs_400_retries_without_logprobs(monkeypatch: pytest.MonkeyPatch) -> None:
    """Model không hỗ trợ logprobs (400 INVALID_ARGUMENT) → tự động thử lại không logprobs."""
    from google.genai import errors as genai_errors

    seen_logprobs: list[bool | None] = []

    class _Models:
        async def generate_content(self, **kwargs: Any) -> Any:
            cfg = kwargs["config"]
            seen_logprobs.append(cfg.response_logprobs)
            if cfg.response_logprobs:
                raise genai_errors.ClientError(
                    400, {"error": {"message": "Logprobs is not enabled for this model"}}
                )
            return SimpleNamespace(text='{"ok": true}', candidates=[])

    class _Client:
        def __init__(self, **_: Any) -> None:
            self.aio = SimpleNamespace(models=_Models())

    monkeypatch.setattr(genai_client, "genai", SimpleNamespace(Client=_Client))
    res = await genai_client.GoogleGenAIClient().generate(REQ, api_key=SecretStr("k"))
    assert res.text == '{"ok": true}'
    assert seen_logprobs == [True, False]
