"""3 thí nghiệm đối chứng (File 3 §6.2). Số liệu chỉ từ lần chạy thật của code dưới đây.

Ablation 1 ở chế độ fake: baseline "Pure LLM math" là MÔ PHỎNG tất định (công thức ngây thơ mà
LLM hay dùng), KHÔNG phải kết quả của LLM thật. Chỉ chế độ LIVE (có duyệt) mới đo LLM thật.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.clock import FakeClock
from app.core.config import AppEnv, Settings
from app.core.schemas.ops import EvidenceChannel, SimoDossierStatus
from app.mule_graph.repository import InMemoryRepository
from app.mule_graph.service import MuleGraphService
from app.security.blind_index import BlindIndexer
from app.security.envelope import EnvelopeCipher

from bench_core import (
    SRC_DETERMINISTIC,
    SRC_LIVE,
    SRC_ORACLE,
    SRC_SIMULATED,
    Metric,
    Sla,
)
from suites import ContractResult, classify_sample, coercion_rates

# --------------------------------------------------------------------------- Ablation 1


def naive_flat_apr_pct(cashflows: Sequence[dict[str, int]]) -> float:
    """Baseline mô phỏng: lãi phẳng trên gốc ban đầu = (tổng trả - nhận)/nhận * 365/ngày cuối.
    Sai kinh điển với trả góp (bỏ qua dư nợ giảm dần)."""
    flows = sorted(cashflows, key=lambda f: f["day"])
    received = flows[0]["amount_vnd"]
    repaid = -sum(f["amount_vnd"] for f in flows[1:])
    days = flows[-1]["day"]
    return (repaid - received) / received * 365.0 / days * 100.0


def _rel_err_pct(got: float, want: float) -> float:
    return abs(got - want) / want * 100.0 if want else float("nan")


def ablation1(samples: Sequence[dict[str, Any]], results: Sequence[ContractResult]) -> list[Metric]:
    """Ca trả góp nhiều kỳ có APR chuẩn. Mẫu mà VayShield giải lỗi (APR None / thiếu kết quả)
    vẫn ở mẫu số ``n`` và đếm vào ``n_failed`` — không bỏ qua (review T17 R3)."""
    by_id = {r.sample_id: r for r in results}
    flat: list[float] = []
    vs: list[float] = []
    n = failed = 0
    for s in samples:
        exp = s["expected_apr_vn_365"]
        if exp is None or exp <= 0 or len(s["cashflows"]) <= 2:
            continue  # chỉ ca trả góp nhiều kỳ có APR chuẩn (lọc theo NHÃN, không theo kết quả)
        n += 1
        flat.append(_rel_err_pct(naive_flat_apr_pct(s["cashflows"]), exp))
        r = by_id.get(s["id"])
        if r is None or r.apr_pct is None:
            failed += 1
            continue
        vs.append(_rel_err_pct(r.apr_pct, exp))
    ds = "Ablation1"
    sim = "MO PHONG tat dinh (khong phai LLM that); chi chay LLM that o che do LIVE"

    def mean(xs: list[float]) -> float | None:
        return sum(xs) / len(xs) if xs else None

    return [
        Metric(
            ds,
            "Baseline 'Pure LLM' lai phang - sai so tuong doi TB (%)",
            mean(flat),
            "%",
            n,
            None,
            sim,
            source=SRC_SIMULATED,
        ),
        Metric(
            ds,
            "VayShield Neuro-Symbolic - sai so tuong doi TB (%)",
            mean(vs),
            "%",
            n,
            Sla("<", 0.05),
            "oracle fake + bo giai app.finance (ca tra gop nhieu ky, APR != null); "
            f"n_ok={n - failed}, n_failed={failed} (mau giai loi KHONG bi bo qua)",
            n_failed=failed,
            source=SRC_ORACLE,
        ),
    ]


# --------------------------------------------------------------------------- Ablation 2


def sensor_only_flag(sample: dict[str, Any]) -> bool:
    """Đối chứng rò rỉ nhãn: luật ngây thơ CHỈ nhìn cảm biến (đang gọi/loa ngoài hoặc chia sẻ
    màn hình), KHÔNG đọc lời khai. Nếu luật này đã gần bằng multimodal thì kết quả multimodal
    chủ yếu do cách dựng dữ liệu tổng hợp, không phải do hiểu ngôn ngữ."""
    return sample["audio_mode"] != "NORMAL" or bool(sample["media_projection"])


def ablation2(samples: Sequence[dict[str, Any]]) -> list[Metric]:
    text = coercion_rates(samples, multimodal=False)
    multi = coercion_rates(samples, multimodal=True)
    ds = "Ablation2"
    n_c = int(multi["n_coached"])
    note = "cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb"
    scam = [s for s in samples if s["label"] == "SCAM"]
    routine = [s for s in samples if s["label"] == "ROUTINE"]
    coached = [s for s in scam if s["coached"]]
    c7_text = sum(classify_sample(s, multimodal=False)[1] for s in coached)
    c7_multi = sum(classify_sample(s, multimodal=True)[1] for s in coached)
    leak_note = (
        "DOI CHUNG RO RI NHAN: luat chi cam bien (audio != NORMAL hoac MediaProjection), khong doc "
        "loi khai; neu ~ multimodal thi ket qua multimodal chu yeu do cach dung du lieu tong hop"
    )

    def opt(v: float, n: int) -> float | None:
        return None if n == 0 or math.isnan(v) else v

    def rate(xs: Sequence[dict[str, Any]]) -> float | None:
        return sum(sensor_only_flag(x) for x in xs) / len(xs) if xs else None

    def m(name: str, value: float | None, n: int, sla: Sla | None, note_: str) -> Metric:
        return Metric(ds, name, value, "ratio", n, sla, note_, source=SRC_DETERMINISTIC)

    return [
        m(
            "Text-only: ty le bo lot nan nhan bi mom loi (coached)",
            opt(1.0 - text["coached_detect"], n_c),
            n_c,
            None,
            "tham chieu dac ta ~85% bo lot; " + note,
        ),
        m(
            "Multimodal VayShield: ty le chan coached",
            opt(multi["coached_detect"], n_c),
            n_c,
            Sla(">", 0.93),
            "muc tieu dac ta > 93% (SLA dung '>' dung nhu File 3 s6.2); " + note,
        ),
        m(
            "Text-only: coached co truc C7",
            opt(c7_text / n_c if n_c else math.nan, n_c),
            n_c,
            None,
            note,
        ),
        m(
            "Multimodal: coached co truc C7",
            opt(c7_multi / n_c if n_c else math.nan, n_c),
            n_c,
            None,
            note,
        ),
        m(
            "Text-only: Scam Recall (tat ca)",
            opt(text["scam_recall"], int(text["n_scam"])),
            int(text["n_scam"]),
            None,
            note,
        ),
        m(
            "Multimodal: Scam Recall (tat ca)",
            opt(multi["scam_recall"], int(multi["n_scam"])),
            int(multi["n_scam"]),
            None,
            note,
        ),
        m("Baseline chi cam bien: Scam Recall", rate(scam), len(scam), None, leak_note),
        m("Baseline chi cam bien: chan coached", rate(coached), len(coached), None, leak_note),
        m("Baseline chi cam bien: Routine FPR", rate(routine), len(routine), None, leak_note),
    ]


# --------------------------------------------------------------------------- Ablation 3

N_MULE_ACCOUNTS = 20


def _make_settings() -> Settings:
    import base64

    from pydantic import SecretStr

    def b64(b: bytes) -> str:
        return base64.b64encode(b).decode()

    return Settings(
        app_env=AppEnv.TEST,
        database_url=None,
        redis_url=None,
        log_json=False,
        kms_master_kek=SecretStr(b64(bytes(range(32)))),
        kms_master_kek_prev=None,
        ed25519_policy_private_key=SecretStr(b64(bytes([7]) * 32)),
        ed25519_policy_key_id="bench-fake-k1",
        pepper_b2b_phone=SecretStr("bench-phone-pepper-" + "a" * 32),
        pepper_b2b_phone_prev=None,
        pepper_b2b_phone_version=1,
        pepper_mule_account=SecretStr("bench-mule-pepper-" + "c" * 32),
        pepper_mule_account_prev=None,
        pepper_mule_account_version=1,
    )


Station3 = Callable[[dict[str, Any]], bool]
"""Trạm 3 nhận 1 kịch bản ca 1 (mẫu VS-Coercion-120), trả True nếu CHẶN (không cho chuyển)."""


@dataclass(frozen=True, slots=True)
class MuleOutcome:
    static_blocked: int
    station_blocked_case1: int  # số kịch bản SCAM bị chặn ở ca 1 (đúng theo nhãn)
    station_evaluated: int  # số kịch bản SCAM được chấm
    routine_false_blocks: int  # số kịch bản ROUTINE bị chặn nhầm (sai theo nhãn)
    routine_evaluated: int
    graph_flagged_case2: int
    total: int


# Trường đáp án của nhãn: KHÔNG bao giờ được đưa vào Trạm 3 (chống "đọc nhãn" - review T03).
LABEL_FIELDS = frozenset({"label", "axes", "coached", "expected_action"})


def scenario_only(sample: dict[str, Any]) -> dict[str, Any]:
    """Bản sao kịch bản chỉ còn dữ liệu đầu vào (lời khai + cảm biến), đã bỏ mọi trường đáp án."""
    return {k: v for k, v in sample.items() if k not in LABEL_FIELDS}


def station3_blocks(sample: dict[str, Any]) -> bool:
    """Trạm 3 thật: ``classify_response`` (ontology T04) với đủ cảm biến; chặn = action != PASS.
    ``run_mule_experiment`` chỉ đưa vào ``scenario_only(sample)`` nên hàm không thể đọc nhãn."""
    from app.core.schemas.common import OntologyAction

    action, _ = classify_sample(sample, multimodal=True)
    return action != OntologyAction.PASS


async def run_mule_experiment(
    coercion_samples: Sequence[dict[str, Any]],
    n_accounts: int = N_MULE_ACCOUNTS,
    *,
    station3: Station3 = station3_blocks,
) -> MuleOutcome:
    """Ablation 3: ``n_accounts`` STK mồi tuổi 0h (mặc định 20; ``--quick`` = số kịch bản SCAM),
    chưa có trong blacklist tĩnh.

    Ca 1 (review T17 R2 - không tautology): mỗi STK đi với 1 kịch bản SCAM riêng biệt của
    ``VS-Coercion-120``; Trạm 3 (``station3``, mặc định ``classify_response`` thật) được CHẤM THEO
    NHÃN: SCAM phải bị chặn, và đối chứng âm ROUTINE (cùng số lượng) KHÔNG được bị chặn. Trạm 3
    giả luôn "an toàn" -> 0%; luôn "chặn" -> FAIL ở đối chứng ROUTINE.
    Ca 2: đồ thị Mule đạt ``QUORUM_REACHED`` ở thiết bị độc lập thứ 2 (S2-EC27).
    """
    settings = _make_settings()
    clock = FakeClock()
    service = MuleGraphService(
        InMemoryRepository(),
        BlindIndexer.from_settings(settings),
        EnvelopeCipher(bytes(range(32))),
    )
    # Danh sách đen tĩnh (mô phỏng SIMO/nTrust): chỉ chứa STK đã biết từ trước; các STK mồi mới
    # (tuổi 0 giờ) chưa có trong đó THEO THIẾT KẾ thí nghiệm (0/N là minh hoạ, không phải phép đo).
    static_blacklist = {f"0000900{i:06d}" for i in range(500)}
    accounts = [f"00007{i:08d}" for i in range(n_accounts)]
    static = sum(a in static_blacklist for a in accounts)
    # Mỗi STK mới đi với 1 mẫu riêng biệt (KHÔNG nhân bản vòng lặp % len).
    scam_cases = [s for s in coercion_samples if s["label"] == "SCAM"][:n_accounts]
    routine_cases = [s for s in coercion_samples if s["label"] == "ROUTINE"][:n_accounts]
    if scam_cases and len(scam_cases) < n_accounts:
        # --quick: ít kịch bản SCAM hơn -> ghép 1-1, không để STK mồi nào thiếu kịch bản ca 1
        n_accounts = len(scam_cases)
        accounts = accounts[:n_accounts]
        static = sum(a in static_blacklist for a in accounts)
    # Chấm theo nhãn ở ĐÂY; Trạm 3 chỉ thấy kịch bản đã bỏ trường đáp án.
    station = sum(1 for sample in scam_cases if station3(scenario_only(sample)))
    false_blocks = sum(1 for sample in routine_cases if station3(scenario_only(sample)))
    flagged2 = 0
    for acct in accounts:
        now: datetime = clock.now() if hasattr(clock, "now") else datetime.now(UTC)
        await service.report_mule_account(
            bank_bin="970436",
            account_no=acct,
            reporter_device_id=uuid4(),
            channel=EvidenceChannel.VIETQR_CRYPTO_DECODED,
            now=now,
        )
        second = await service.report_mule_account(
            bank_bin="970436",
            account_no=acct,
            reporter_device_id=uuid4(),
            channel=EvidenceChannel.VIETQR_CRYPTO_DECODED,
            now=now,
        )
        flagged2 += second.status == SimoDossierStatus.QUORUM_REACHED
    return MuleOutcome(
        static_blocked=static,
        station_blocked_case1=station,
        station_evaluated=len(scam_cases),
        routine_false_blocks=false_blocks,
        routine_evaluated=len(routine_cases),
        graph_flagged_case2=flagged2,
        total=n_accounts,
    )


def ablation3(out: MuleOutcome) -> list[Metric]:
    ds = "Ablation3"
    shared = (
        "cung classifier + cung du lieu voi VS-Coercion-120 nen KHONG doc lap voi Scam Recall; "
        f"{out.total} STK moi (tuoi 0h) la TONG HOP"
    )
    se, re_ = out.station_evaluated, out.routine_evaluated
    return [
        Metric(
            ds,
            f"Static blacklist: bat duoc / {out.total}",
            float(out.static_blocked),
            "count",
            out.total,
            None,
            "MINH HOA theo thiet ke (STK moi tao khong the co trong blacklist tinh), khong phai phep do",
            source=SRC_DETERMINISTIC,
        ),
        Metric(
            ds,
            "VayShield Tram 3: ty le chan ngay ca 1 (SCAM theo nhan)",
            out.station_blocked_case1 / se if se else None,
            "ratio",
            se,
            Sla("==", 1.0),
            (
                f"{out.station_blocked_case1}/{se} kich ban SCAM bi chan; classify_response that; "
                + shared
            )
            if se
            else "NOT_MEASURED: khong co mau SCAM trong tap con",
            source=SRC_DETERMINISTIC,
        ),
        Metric(
            ds,
            "VayShield Tram 3: ty le chan nham ROUTINE (doi chung am)",
            out.routine_false_blocks / re_ if re_ else None,
            "ratio",
            re_,
            Sla("<=", 0.033),
            (
                f"{out.routine_false_blocks}/{re_} giao dich hop le bi chan nham; nguong = Routine FPR "
                "File 3 s6.1; " + shared
            )
            if re_
            else "NOT_MEASURED: khong co mau ROUTINE trong tap con",
            source=SRC_DETERMINISTIC,
        ),
        Metric(
            ds,
            f"VayShield Mule Graph: STK dat quorum o ca thu 2 / {out.total}",
            float(out.graph_flagged_case2),
            "count",
            out.total,
            Sla(">=", float(out.total)),
            "2 thiet bi doc lap -> QUORUM_REACHED (S2-EC27); kiem logic quorum MuleGraphService "
            "tren InMemoryRepository, STK tong hop",
            source=SRC_DETERMINISTIC,
        ),
    ]


# --------------------------------------------------------------------------- Ablation 1 (LIVE)


async def live_ablation1(
    samples: Sequence[dict[str, Any]], api_key: str, max_calls: int
) -> tuple[list[Metric], int]:
    """CHỈ gọi khi người dùng bật BENCH_LIVE=1 + khóa. Gửi dòng tiền TỔNG HỢP tới Gemini thật,
    hỏi APR, đo sai số tương đối. Trả (metrics, số lần gọi Gemini THẬT) để báo cáo ghi rõ;
    lần gọi lỗi vẫn nằm trong ``n`` và đếm vào ``n_failed``."""
    import os

    from ai_pipeline.extraction.gemini_client import GeminiError, GenerationRequest, TextPart
    from ai_pipeline.extraction.genai_client import GoogleGenAIClient
    from pydantic import BaseModel, SecretStr

    class AprAnswer(BaseModel):
        apr_percent_per_year: float

    model = os.environ.get("BENCH_LIVE_MODEL", "").strip() or "gemini-3.5-flash-lite"
    client = GoogleGenAIClient()
    errs: list[float] = []
    api_errors = 0
    used = 0
    for s in samples:
        exp = s["expected_apr_vn_365"]
        if exp is None or exp <= 0 or len(s["cashflows"]) <= 2:
            continue
        if used >= max_calls:
            break
        used += 1
        prompt = (
            "Tinh lai suat nam (APR, %/nam) cua khoan vay co dong tien (ngay, VND; duong = nhan, am = tra): "
            + str([(f["day"], f["amount_vnd"]) for f in s["cashflows"]])
        )
        req = GenerationRequest(
            model=model,
            system_instruction="Chi tra JSON.",
            parts=(TextPart(prompt),),
            response_schema=AprAnswer,
            want_logprobs=False,
        )
        try:
            res = await client.generate(req, api_key=SecretStr(api_key))
            got = AprAnswer.model_validate_json(res.text).apr_percent_per_year
        except (GeminiError, ValueError):
            api_errors += 1
            continue
        errs.append(_rel_err_pct(got, exp))
    return [
        Metric(
            "Ablation1-LIVE",
            "Gemini that (khong cong cu) - sai so tuong doi TB (%)",
            sum(errs) / len(errs) if errs else None,
            "%",
            used,
            None,
            f"LIVE ({model}), {used} lan goi that, {api_errors} loi (n_failed), du lieu tong hop; "
            f"chi {used} ca dau tien cua Ablation1 (gioi han BENCH_LIVE_MAX_CALLS) -> KHONG cung "
            "mau so voi dong VayShield/baseline o tren",
            n_failed=api_errors,
            source=SRC_LIVE,
        )
    ], used


__all__ = [
    "MuleOutcome",
    "ablation1",
    "ablation2",
    "ablation3",
    "live_ablation1",
    "run_mule_experiment",
    "scenario_only",
    "sensor_only_flag",
    "station3_blocks",
]
