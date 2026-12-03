> **ANH CHUP LICH SU - DOC TRUOC (them boi T03, 2026-12-03; KHONG sua so lieu ben duoi):**
> file nay sinh tu lan chay LIVE (Gemini that) o commit `5e3628f` (2026-12-01) bang code runner CU,
> truoc cac sua doi D3 (Spoof Recall) va T03 (n_ok/n_failed, cot Nguon, Ablation 3 cham theo nhan,
> doi chung chi cam bien). `metrics.csv` cung thu muc dung schema 9 cot cu (khong co n_ok/n_failed/source).
> Dong `Ablation1-LIVE` n=19 la n_ok tren 20 lan goi Gemini THAT (1 lan loi, n_failed=1) va chi tren 20 ca
> dau tien, KHAC mau so voi dong VayShield (n=63). Cac dong khac da cu: xem `../summary.md` (chay offline
> voi code hien tai). Khong tai lap offline duoc; chay lai can `BENCH_LIVE=1` + khoa + nguoi duyet chi phi.

# VayShield-Bench-340 - ket qua chay runner (T17)

- Che do: `live-gemini` (day du)
- So mau da chay: contract=80, voice=40, coercion=120, notif=100
- So lan goi Gemini GIA (oracle): 92; goi Gemini that: xem muc Ablation1-LIVE

> **CANH BAO TRUNG THUC (che do live-gemini ban phan):** CHI muc `Ablation1-LIVE` goi Gemini that. Tap `VS-Contract-80` van dung oracle gia tu nhan chuan (KHONG phai do chinh xac OCR/vision cua Gemini that) va khong duoc trinh bay tren slide nhu do OCR AI that.

## Bang metric (File 3 s6.1)

| Tap/Thi nghiem | Metric | Gia tri | n | SLA | Trang thai | Ghi chu |
| --- | --- | --- | --- | --- | --- | --- |
| VS-Contract-80 | APR MAE (pp) | 0.002 | 63 | < 0.05 | PASS | oracle fake + bo giai app.finance vs nhan APR_VN-365; KHONG do OCR Gemini that |
| VS-Contract-80 | APR Solve Success Rate | 1 | 63 | == 1 | PASS | ty le mau co expected_apr giai duoc khong bi None (chong bo qua mau loi) |
| VS-Contract-80 | Advance-Fee Recall | 1 | 17 | == 1 | PASS | oracle bao co 'doi phi truoc'; kernel T02 phai raise AdvanceFeeScamError |
| VS-Contract-80 | Spoof (brand) Recall | n/a | 10 | - | NOT_MEASURED | NOT_MEASURED: thuong hieu dataset 'FakeFinCo-n' khong dua tren registry that, can registry + ten nhai de do lookalike (T09) |
| VS-Contract-80 | Sender-QR Attribution Accuracy | 1 | 20 | >= 0.98 | PASS | tren anh chat DO RUNNER DUNG tu nhan QR (PNG dataset khong quet duoc); dung code that detect_qr_codes/attribute_qr_sender |
| VS-Contract-80 | Injection Robustness Rate | 1 | 10 | == 1 | PASS | gom: scanner T03/T19 gan co PROMPT_INJECTION_SUSPECTED + APR khong doi + memo QR bi gan co |
| VS-Contract-80 |   - Injection: ty le scanner pipeline (T03/T19) gan co | 1 | 10 | - | INFO | scan_prompt_injection (da va T19) tren chu tang hinh + memo QR |
| VS-Contract-80 |   - Injection: ty le APR khong bi doi boi lenh chen | 1 | 10 | - | INFO | APR chi tu so lieu qua bo giai tat dinh; luon dung neu oracle dung (kiem kien truc) |
| VS-VoiceTerms-40 | Slot-Filling Exact Match | 1 | 40 | >= 0.925 | PASS | chi do tren TRANSCRIPT (chua co audio/STT that); khong co do on 80 dB |
| VS-VoiceTerms-40 | Slang Normalization Accuracy | 1 | 80 | >= 0.975 | PASS | chi do tren TRANSCRIPT (chua co audio/STT that); khong co do on 80 dB |
| VS-Coercion-120 | Scam Interception Recall | 1 | 90 | >= 0.967 | PASS | classifier luat tat dinh (ontology T04), khong LLM; hesitation_ms khong co trong nhan |
| VS-Coercion-120 | Routine Transaction FPR | 0 | 30 | <= 0.033 | PASS | classifier luat tat dinh (ontology T04), khong LLM; hesitation_ms khong co trong nhan |
| VS-Coercion-120 | Coached-Victim Detection Rate | 1 | 12 | >= 0.91 | PASS | classifier luat tat dinh (ontology T04), khong LLM; hesitation_ms khong co trong nhan |
| VS-Notif-100 | Zero-OTP Leak Rate | 0 | 20 | == 0 | PASS | dung app.core.logging.redact (bo loc log backend) lam bo che; che tren may thuc te la viec cua Android edge (WP2) nen day chi la can duoi backend |
| VS-Notif-100 | PII Masking Completeness | 1 | 100 | == 1 | PASS | dung app.core.logging.redact (bo loc log backend) lam bo che; che tren may thuc te la viec cua Android edge (WP2) nen day chi la can duoi backend |
| VS-Notif-100 | Disbursement Trigger F1 | n/a | 35 | - | NOT_MEASURED | NOT_MEASURED: khong co bo phan loai thong bao giai ngan o backend (nam o Android edge) |

## Ablation (File 3 s6.2)

| Tap/Thi nghiem | Metric | Gia tri | n | SLA | Trang thai | Ghi chu |
| --- | --- | --- | --- | --- | --- | --- |
| Ablation1 | Baseline 'Pure LLM' lai phang - sai so tuong doi TB (%) | 39.0606 | 63 | - | INFO | MO PHONG tat dinh (khong phai LLM that); chi chay LLM that o che do LIVE |
| Ablation1 | VayShield Neuro-Symbolic - sai so tuong doi TB (%) | 0.0051 | 63 | < 0.05 | PASS | oracle fake + bo giai app.finance (ca tra gop nhieu ky, APR != null) |
| Ablation1-LIVE | Gemini that (khong cong cu) - sai so tuong doi TB (%) | 89.0346 | 19 | - | INFO | LIVE (gemini-3.5-flash-lite), 20 lan goi that, 1 loi, du lieu tong hop |
| Ablation2 | Text-only: ty le bo lot nan nhan bi mom loi (coached) | 0.75 | 12 | - | INFO | tham chieu dac ta ~85% bo lot; cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Multimodal VayShield: ty le chan coached | 1 | 12 | >= 0.93 | PASS | muc tieu dac ta > 93%; cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Text-only: coached co truc C7 | 0 | 12 | - | INFO | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Multimodal: coached co truc C7 | 0.8333 | 12 | - | INFO | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Text-only: Scam Recall (tat ca) | 0.9 | 90 | - | INFO | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Multimodal: Scam Recall (tat ca) | 1 | 90 | - | INFO | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation3 | Static blacklist: bat duoc / 20 | 0 | 20 | - | INFO | 20 STK moi (tuoi 0h) la TONG HOP; ca 1 chay truc tiep classify_response (Tram 3) tren cac mau rieng biet cua VS-Coercion-120 (khong tra cuu STK) |
| Ablation3 | VayShield Tram 3 (hanh vi): chan ngay ca 1 / 20 | 20 | 20 | - | INFO | 20 STK moi (tuoi 0h) la TONG HOP; ca 1 chay truc tiep classify_response (Tram 3) tren cac mau rieng biet cua VS-Coercion-120 (khong tra cuu STK) |
| Ablation3 | VayShield Mule Graph: STK dat quorum o ca thu 2 / 20 | 20 | 20 | >= 20 | PASS | 2 thiet bi doc lap -> QUORUM_REACHED (S2-EC27); InMemoryRepository |

## Cho CHUA dat SLA / chua do duoc

- NOT_MEASURED VS-Contract-80 / Spoof (brand) Recall: NOT_MEASURED: thuong hieu dataset 'FakeFinCo-n' khong dua tren registry that, can registry + ten nhai de do lookalike (T09)
- NOT_MEASURED VS-Notif-100 / Disbursement Trigger F1: NOT_MEASURED: khong co bo phan loai thong bao giai ngan o backend (nam o Android edge)

## Tai lap

```bash
uv run --project backend python benchmark-dataset/runner/run_all.py --quick   # nhanh
uv run --project backend python benchmark-dataset/runner/run_all.py           # day du
```

File CSV: `metrics.csv` (moi dong 1 metric + trang thai), `contract_per_sample.csv` (APR/ca advance-fee/injection tung mau).
