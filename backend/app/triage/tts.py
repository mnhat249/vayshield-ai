"""TTS tiếng Việt (EC-AI26, R05): chuẩn hóa văn bản + tổng hợp giọng nói neural phía server.

- ``EdgeTtsSynthesizer`` tổng hợp giọng đọc tiếng Việt tự nhiên (``vi-VN-HoaiMyNeural`` /
  ``vi-VN-NamMinhNeural``) trả ``audio/mpeg`` khi ``TTS_PROVIDER=edge``.
- Mặc định ``TTS_PROVIDER=none`` (local offline / test) → ``get_tts_synthesizer()`` trả ``None``.
- Không có synthesizer, hoặc synthesizer lỗi/quá chậm/trả âm thanh vượt ``MAX_AUDIO_BYTES`` →
  ``CLIENT_FALLBACK`` (client dùng Web Speech API với ``normalized_text_vi``). Không log văn bản.
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import AsyncIterator, Callable, Mapping
from dataclasses import dataclass
from typing import Any, Final, Protocol

from app.core.config import get_settings
from app.core.schemas.triage import TtsRequest, TtsResponse, TtsVoice
from app.triage.verbalizer import normalize_vi

MAX_AUDIO_BYTES: Final = 2_000_000
SYNTH_TIMEOUT_S: Final = 5.0

EDGE_VOICE_MAP: Final[dict[str, str]] = {
    TtsVoice.VI_FEMALE_SOUTH.value: "vi-VN-HoaiMyNeural",
    TtsVoice.VI_FEMALE_NORTH.value: "vi-VN-HoaiMyNeural",
    TtsVoice.VI_MALE_NORTH.value: "vi-VN-NamMinhNeural",
}


@dataclass(frozen=True, slots=True)
class TtsAudio:
    mime: str
    data: bytes


class TtsSynthesizer(Protocol):
    async def synthesize(self, text_vi: str, voice: str, speaking_rate: float) -> TtsAudio: ...


def format_edge_rate(speaking_rate: float) -> str:
    """Đổi hệ số tốc độ ``0.5..1.5`` sang chuỗi phần trăm Edge TTS (vd ``-10%``, ``+0%``)."""
    clamped = max(0.5, min(1.5, speaking_rate))
    delta = round((clamped - 1.0) * 100)
    return f"{delta:+d}%"


StreamFactory = Callable[[str, str, str], AsyncIterator[Mapping[str, Any]]]


def _default_edge_stream(
    text_vi: str, voice_id: str, rate_str: str
) -> AsyncIterator[Mapping[str, Any]]:
    import edge_tts

    return edge_tts.Communicate(text=text_vi, voice=voice_id, rate=rate_str).stream()


class EdgeTtsSynthesizer:
    """Tổng hợp giọng nói tiếng Việt qua Microsoft Edge Neural TTS (``audio/mpeg``)."""

    def __init__(self, *, stream_factory: StreamFactory | None = None) -> None:
        self._stream_factory: StreamFactory = stream_factory or _default_edge_stream

    async def synthesize(self, text_vi: str, voice: str, speaking_rate: float) -> TtsAudio:
        voice_id = EDGE_VOICE_MAP.get(voice, EDGE_VOICE_MAP[TtsVoice.VI_FEMALE_SOUTH.value])
        rate_str = format_edge_rate(speaking_rate)
        buf = bytearray()
        async for chunk in self._stream_factory(text_vi, voice_id, rate_str):
            if chunk.get("type") != "audio":
                continue
            piece = chunk.get("data")
            if isinstance(piece, (bytes, bytearray)):
                buf.extend(piece)
                if len(buf) > MAX_AUDIO_BYTES:
                    raise ValueError("TTS audio exceeded MAX_AUDIO_BYTES")
        if not buf:
            raise RuntimeError("TTS provider returned empty audio")
        return TtsAudio(mime="audio/mpeg", data=bytes(buf))


def get_tts_synthesizer() -> TtsSynthesizer | None:
    """Dependency: trả ``EdgeTtsSynthesizer`` khi ``TTS_PROVIDER=edge``, ngược lại ``None``."""
    if get_settings().tts_provider.strip().lower() == "edge":
        return EdgeTtsSynthesizer()
    return None


async def synthesize_vi(body: TtsRequest, synth: TtsSynthesizer | None) -> TtsResponse:
    normalized = normalize_vi(body.text_vi)
    if synth is not None and normalized:
        audio: TtsAudio | None
        try:
            audio = await asyncio.wait_for(
                synth.synthesize(normalized, body.voice.value, body.speaking_rate), SYNTH_TIMEOUT_S
            )
        except Exception:  # fail-soft: không để lỗi TTS chặn cảnh báo an toàn
            audio = None
        if audio is not None and 0 < len(audio.data) <= MAX_AUDIO_BYTES:
            return TtsResponse(
                normalized_text_vi=normalized,
                engine="SERVER_TTS",
                audio_mime=audio.mime,
                audio_base64=base64.b64encode(audio.data).decode("ascii"),
            )
    return TtsResponse(normalized_text_vi=normalized, engine="CLIENT_FALLBACK")
