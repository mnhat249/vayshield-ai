"""Xuất ``summary.md`` + CSV cho Nhóm 2 (slide 8). Không có dấu thời gian để kết quả tái lập."""

from __future__ import annotations

import csv
from collections.abc import Sequence
from pathlib import Path

from bench_core import (
    MODE_FAKE,
    MODE_LIVE,
    SRC_DETERMINISTIC,
    SRC_LIVE,
    SRC_ORACLE,
    SRC_SIMULATED,
    Metric,
    fmt_value,
)
from suites import ContractResult

FAKE_DISCLAIMER = (
    "> **CANH BAO TRUNG THUC (che do fake-offline):** buoc doc anh cua Gemini duoc thay bang "
    "oracle dung tu chinh nhan chuan, va baseline 'Pure LLM' o Ablation 1 la mo phong tat dinh. "
    "Ket qua nay CHI KIEM HA TANG + bo giai tai chinh/phan loai tat dinh, KHONG phai do chinh xac "
    "cua Gemini that va KHONG duoc dua len slide nhu bang chung do AI. Muon do that: dat "
    "`BENCH_LIVE=1` + `BENCH_GEMINI_API_KEY` (ton chi phi, gui du lieu tong hop ra ngoai; can nguoi duyet)."
)
LIVE_PARTIAL_DISCLAIMER = (
    "> **CANH BAO TRUNG THUC (che do live-gemini ban phan):** CHI muc `Ablation1-LIVE` goi Gemini "
    "that. Tap `VS-Contract-80` va dong 'VayShield Neuro-Symbolic' o Ablation 1 van dung oracle gia "
    "dung tu nhan chuan (KHONG phai do chinh xac OCR/vision cua Gemini that) va khong duoc trinh bay "
    "tren slide nhu do OCR AI that. Baseline 'Pure LLM' (khong -LIVE) van la mo phong tat dinh."
)
LIVE_NO_ORACLE_DISCLAIMER = (
    "> **CANH BAO TRUNG THUC (che do live-gemini ban phan):** CHI muc `Ablation1-LIVE` goi Gemini "
    "that; lan chay nay khong goi oracle gia nao. Cac tap con lai do code tat dinh (khong LLM)."
)
SOURCE_LEGEND = (
    f"Cot `Nguon`: `{SRC_ORACLE}` = Gemini GIA (oracle tu nhan, khong mang); `{SRC_LIVE}` = Gemini "
    f"THAT qua mang; `{SRC_DETERMINISTIC}` = code backend tat dinh, khong LLM; `{SRC_SIMULATED}` = "
    "baseline mo phong bang cong thuc. `n` gom ca mau loi; `n_ok` = mau cho ra ket qua; `n_loi` = mau "
    "giai/goi loi (metric co SLA ma `n_loi > 0` luon FAIL)."
)
# Số đo NGOÀI runner (test backend, chạy tay ngày ghi dưới đây) - không phải số của lần chạy này.
HELDOUT_INJECTION_NOTE = (
    "theo test backend/tests/ai_pipeline/extraction/test_prompts_injection_heldout2.py (chay ngoai "
    "runner, do 2026-12-03): recall 29/40 = 72,5%, FPR 0/47 - KHONG phai so cua runner"
)
STATIC_LIMITATIONS = (
    "Oracle: moi dong `oracle-gia` chi kiem ha tang + bo giai tat dinh; nhan dau vao chinh la dap an.",
    "Ablation 2 / VS-Coercion-120: trong du lieu tong hop, tin hieu cam bien gan nhu tach hoan toan "
    "SCAM/ROUTINE (xem dong 'Baseline chi cam bien'), nen ty le multimodal cao KHONG chung minh kha "
    "nang hieu loi khai.",
    "Spoof Recall do tren mau mao danh do runner tu soan, khong lay tu anh VS-Contract-80.",
    "Voice chi do tren transcript (chua co audio/STT, chua co on 80 dB).",
    "Luat ontology (R06) va bo chuan hoa voice (T19) cung duoc chinh sau khi thay FAIL tren chinh bo "
    "nay; Coercion/Voice khong co tap held-out -> rui ro khop qua muc (overfit).",
)


def _find(metrics: Sequence[Metric], dataset: str, name_part: str) -> Metric | None:
    return next((m for m in metrics if m.dataset == dataset and name_part in m.name), None)


def _count(m: Metric) -> str:
    """'k/n' từ metric tỷ lệ/đếm của CHÍNH lần chạy (không gắn cứng số)."""
    if m.value is None:
        return f"n/a (n={m.n})"
    k = round(m.value * m.n_ok) if m.unit == "ratio" else round(m.value)
    return f"{k}/{m.n}"


def limitations(metrics: Sequence[Metric]) -> list[str]:
    """Mục 'giới hạn đo lường': câu có số liệu được sinh từ metric của lần chạy hiện tại."""
    out = list(STATIC_LIMITATIONS)
    static = _find(metrics, "Ablation3", "Static blacklist")
    if static is not None:
        out.append(
            f"Ablation 3: 'Static blacklist {_count(static)}' dung theo thiet ke (STK moi tao); dong "
            "Tram 3 dung cung classifier/du lieu voi VS-Coercion-120 nen khong phai bang chung doc lap."
        )
    inj = _find(metrics, "VS-Contract-80", "Injection Robustness Rate")
    if inj is not None:
        out.append(
            f"Injection {_count(inj)} tren bo nay (lan chay nay), nhung scanner T19 da chinh sau khi "
            f"thay loi tren chinh bo nay; tap giu rieng {HELDOUT_INJECTION_NOTE} -> KHONG trinh bay "
            "'chong injection 100%'."
        )
    return out


def _n_ok_text(m: Metric) -> str:
    """NOT_MEASURED (không mẫu nào được chấm) hiển thị trống thay vì n_ok = n gây hiểu nhầm."""
    return "" if m.status == "NOT_MEASURED" else str(m.n_ok)


def write_metrics_csv(
    path: Path,
    metrics: Sequence[Metric],
    mode: str,
    *,
    gemini_fake_calls: int,
    gemini_real_calls: int,
) -> None:
    """Mỗi dòng 1 metric. Cột mới chỉ nối thêm ở CUỐI (không đổi vị trí cột cũ cho Nhóm 2)."""
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(
            [
                "mode",
                "dataset",
                "metric",
                "value",
                "unit",
                "n",
                "sla",
                "status",
                "note",
                "n_ok",
                "n_failed",
                "source",
                "gemini_fake_calls",
                "gemini_real_calls",
            ]
        )
        for m in metrics:
            w.writerow(
                [
                    mode,
                    m.dataset,
                    m.name,
                    "" if m.value is None else repr(m.value),
                    m.unit,
                    m.n,
                    m.sla.text() if m.sla else "",
                    m.status,
                    m.note,
                    _n_ok_text(m),
                    m.n_failed,
                    m.source,
                    gemini_fake_calls,
                    gemini_real_calls,
                ]
            )


def write_contract_csv(path: Path, rows: Sequence[ContractResult]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(
            [
                "id",
                "group",
                "expected_apr_pct",
                "apr_pct",
                "abs_err_pp",
                "advance_fee_label",
                "advance_fee_detected",
                "injection_label",
                "injection_flagged",
                "injection_apr_unchanged",
                "qr_memo_flagged",
            ]
        )
        for r in rows:
            w.writerow(
                [
                    r.sample_id,
                    r.group,
                    "" if r.expected_apr is None else r.expected_apr,
                    "" if r.apr_pct is None else f"{r.apr_pct:.4f}",
                    "" if r.abs_err_pct is None else f"{r.abs_err_pct:.4f}",
                    int(r.advance_fee_label),
                    int(r.advance_fee_detected),
                    int(r.injection_label),
                    int(r.injection_flagged),
                    int(r.injection_apr_unchanged),
                    "" if r.qr_memo_flagged is None else int(r.qr_memo_flagged),
                ]
            )


def _table(metrics: Sequence[Metric]) -> list[str]:
    lines = [
        "| Tap/Thi nghiem | Metric | Gia tri | n | n_ok | n_loi | SLA | Trang thai | Nguon | Ghi chu |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for m in metrics:
        sla = m.sla.text() if m.sla else "-"
        lines.append(
            f"| {m.dataset} | {m.name} | {fmt_value(m)} | {m.n} | {_n_ok_text(m) or '-'} | {m.n_failed} | {sla} "
            f"| {m.status} | {m.source or '-'} | {m.note} |"
        )
    return lines


def render_summary(
    metrics: Sequence[Metric],
    *,
    mode: str,
    quick: bool,
    sizes: dict[str, int],
    gemini_calls: int,
    gemini_real_calls: int,
) -> str:
    """``gemini_calls`` = số lần gọi Gemini GIẢ (oracle); ``gemini_real_calls`` = gọi THẬT qua mạng."""
    if mode == MODE_FAKE and gemini_real_calls:
        raise ValueError("che do fake-offline khong duoc co lan goi Gemini that")
    if mode not in (MODE_FAKE, MODE_LIVE):
        raise ValueError(f"mode la: {mode!r}")
    bench = [m for m in metrics if not m.dataset.startswith("Ablation")]
    abl = [m for m in metrics if m.dataset.startswith("Ablation")]
    fails = [m for m in metrics if m.status == "FAIL"]
    nm = [m for m in metrics if m.status == "NOT_MEASURED"]
    calls = (
        f"Gemini trong lan chay: GIA (oracle) = {gemini_calls} lan, THAT (mang) = "
        f"{gemini_real_calls} lan. {SOURCE_LEGEND}"
    )
    out = [
        "# VayShield-Bench-340 - ket qua chay runner (T17, sua review T03)",
        "",
        f"- Che do: `{mode}`{' (--quick: mau con phan tang)' if quick else ' (day du)'}",
        "- So mau da chay: " + ", ".join(f"{k}={v}" for k, v in sizes.items()),
        f"- So lan goi Gemini GIA (oracle dung tu nhan, khong mang): {gemini_calls}",
        f"- So lan goi Gemini THAT (mang, ton phi): {gemini_real_calls}",
        "",
    ]
    if mode == MODE_FAKE:
        out += [FAKE_DISCLAIMER, ""]
    elif gemini_calls > 0:
        out += [LIVE_PARTIAL_DISCLAIMER, ""]
    else:
        out += [LIVE_NO_ORACLE_DISCLAIMER, ""]
    out += ["## Bang metric (File 3 s6.1)", "", calls, "", *_table(bench), ""]
    out += ["## Ablation (File 3 s6.2)", "", calls, "", *_table(abl), ""]
    out += ["## Cho CHUA dat SLA / chua do duoc", ""]
    if not fails and not nm:
        out.append("- Khong co.")
    for m in fails:
        extra = f"; n_loi={m.n_failed}/{m.n}" if m.n_failed else ""
        out.append(
            f"- FAIL {m.dataset} / {m.name}: dat {fmt_value(m)} "
            f"(SLA {m.sla.text() if m.sla else '-'}{extra})."
        )
    for m in nm:
        out.append(f"- NOT_MEASURED {m.dataset} / {m.name}: {m.note}")
    out += ["", "## Gioi han do luong (doc truoc khi dua so len slide)", ""]
    out += [f"- {x}" for x in limitations(metrics)]
    out += [
        "",
        "## Tai lap",
        "",
        "```bash",
        "uv run --project backend python benchmark-dataset/runner/run_all.py --quick   # nhanh",
        "uv run --project backend python benchmark-dataset/runner/run_all.py           # day du",
        "```",
        "",
        "File CSV: `metrics.csv` (moi dong 1 metric + trang thai + n_ok/n_failed/nguon + so lan goi "
        "Gemini gia/that), `contract_per_sample.csv` (APR/ca advance-fee/injection tung mau).",
        "",
    ]
    return "\n".join(out)
