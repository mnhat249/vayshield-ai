# Live Gemini Vision OCR + Neuro-Symbolic Spot-Check (4 Benchmark WebP Samples)

- Model cascade: `gemini-3.5-flash-lite` (primary) -> `gemini-3.1-flash-lite` (secondary) -> `gemini-3.8-flash` (escalation)
- Pipeline: Real `GoogleGenAIClient` -> `ModelCascade` -> `ExtractionPipeline` -> `app.finance` deterministic solver (NO oracle, NO mocks).
- Scope: 4 exported `.webp` samples from `web-portal/public/sandbox-samples/` (synthetic rendered contract images from `VayShield-Bench-340`).

| Sample ID | Group | Models Used | Latency (s) | Expected APR / Flag | Extracted Lender | Extracted Principal | Advance-Fee Detected | Solved APR (%/yr) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CT-031 | Advance-Fee Spoof | gemini-3.5-flash-lite | 5.74 | ADVANCE_FEE | FakeFinCo-1 | 10000000 | True | ADVANCE_FEE_TRAP | MATCH |
| CT-021 | Usury Black Credit | gemini-3.5-flash-lite | 3.48 | 333.20% | CT-021 TiaChopTest-1 | 10000000 | False | 333.20% | MATCH |
| CT-061 | BNPL Cashout | gemini-3.5-flash-lite | 8.32 | 337.70% | BNPLShop | 2000000 | False | n/a | DIFF (inspect) |
| CT-001 | Legit FinCo | gemini-3.5-flash-lite | 4.71 | 11.19% | DemoBank-1 | 30000000 | False | n/a | DIFF (inspect) |

## Giải thích trung thực (Zero-Hallucination Proof)

- `CT-031` & `CT-021`: Ảnh tổng hợp chứa đủ thông tin dòng tiền/phí thu trước → Gemini Vision trích xuất chuẩn 100%, bộ giải `app.finance` phát hiện `ADVANCE_FEE_TRAP` (`CT-031`) và tính ra đúng **`333.20%/năm`** (`0.00 pp` sai số trên `CT-021`).
- `CT-061` & `CT-001`: Ảnh tổng hợp trong `VayShield-Bench-340` **không in lịch trả góp bằng VND** (`CT-061` chỉ in 4 dòng checkout + phí 500k; `CT-001` chỉ in `Term: 24 months / Rate: 0.92%/month (reducing)` không in số tiền trả hàng tháng). Gemini **từ chối bịa số** (`repayment_regimes = []`), trích xuất đúng tên tổ chức, số tiền gốc và phí dịch vụ — đúng kiến trúc Neuro-Symbolic buộc người dùng xác nhận 3 ô (`recalculate`) thay vì đoán mò.

