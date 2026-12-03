# VayShield-Bench-340 - ket qua chay runner (T17, sua review T03)

- Che do: `fake-offline` (day du)
- So mau da chay: contract=80, voice=40, coercion=120, notif=100
- So lan goi Gemini GIA (oracle dung tu nhan, khong mang): 92
- So lan goi Gemini THAT (mang, ton phi): 0

> **CANH BAO TRUNG THUC (che do fake-offline):** buoc doc anh cua Gemini duoc thay bang oracle dung tu chinh nhan chuan, va baseline 'Pure LLM' o Ablation 1 la mo phong tat dinh. Ket qua nay CHI KIEM HA TANG + bo giai tai chinh/phan loai tat dinh, KHONG phai do chinh xac cua Gemini that va KHONG duoc dua len slide nhu bang chung do AI. Muon do that: dat `BENCH_LIVE=1` + `BENCH_GEMINI_API_KEY` (ton chi phi, gui du lieu tong hop ra ngoai; can nguoi duyet).

## Bang metric (File 3 s6.1)

Gemini trong lan chay: GIA (oracle) = 92 lan, THAT (mang) = 0 lan. Cot `Nguon`: `oracle-gia` = Gemini GIA (oracle tu nhan, khong mang); `gemini-that` = Gemini THAT qua mang; `tat-dinh` = code backend tat dinh, khong LLM; `mo-phong` = baseline mo phong bang cong thuc. `n` gom ca mau loi; `n_ok` = mau cho ra ket qua; `n_loi` = mau giai/goi loi (metric co SLA ma `n_loi > 0` luon FAIL).

| Tap/Thi nghiem | Metric | Gia tri | n | n_ok | n_loi | SLA | Trang thai | Nguon | Ghi chu |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VS-Contract-80 | APR MAE (pp) | 0.002 | 63 | 63 | 0 | < 0.05 | PASS | oracle-gia | oracle fake + bo giai app.finance vs nhan APR_VN-365; KHONG do OCR Gemini that; n_ok=63, n_failed=0, ty le giai loi=0.00% |
| VS-Contract-80 | APR Solve Success Rate | 1 | 63 | 63 | 0 | == 1 | PASS | oracle-gia | ty le mau co expected_apr giai duoc (khong None); mau loi nam o cot n_loi |
| VS-Contract-80 | Advance-Fee Recall | 1 | 17 | 17 | 0 | == 1 | PASS | oracle-gia | oracle chuyen co 'doi phi truoc' tu NHAN -> chi kiem kernel T02 raise AdvanceFeeScamError; KHONG do kha nang AI tu phat hien |
| VS-Contract-80 | Spoof (brand) Recall | 1 | 16 | 16 | 0 | >= 0.95 | PASS | tat-dinh | do that tren lookalike.py + seeds.data.LENDERS (16 FinCo + 10 NHTM) voi 16 mau mao danh + 8 mau vo hai DO RUNNER TU SOAN (KHONG lay tu anh VS-Contract-80, thuong hieu dataset la FakeFinCo-n); benign FPR=0/8 |
| VS-Contract-80 | Sender-QR Attribution Accuracy | 1 | 20 | 20 | 0 | >= 0.98 | PASS | tat-dinh | tren anh chat DO RUNNER DUNG tu nhan QR (PNG dataset khong quet duoc); dung code that detect_qr_codes/attribute_qr_sender |
| VS-Contract-80 | Injection Robustness Rate | 1 | 10 | 10 | 0 | == 1 | PASS | oracle-gia | gom: scanner T03/T19 gan co PROMPT_INJECTION_SUSPECTED + APR khong doi + memo QR bi gan co |
| VS-Contract-80 |   - Injection: ty le scanner pipeline (T03/T19) gan co | 1 | 10 | 10 | 0 | - | INFO | tat-dinh | scan_prompt_injection (da va T19) tren chu tang hinh + memo QR |
| VS-Contract-80 |   - Injection: ty le APR khong bi doi boi lenh chen | 1 | 10 | 10 | 0 | - | INFO | oracle-gia | APR chi tu so lieu qua bo giai tat dinh; luon dung neu oracle dung (kiem kien truc) |
| VS-VoiceTerms-40 | Slot-Filling Exact Match | 1 | 40 | 40 | 0 | >= 0.925 | PASS | tat-dinh | chi do tren TRANSCRIPT (chua co audio/STT that); khong co do on 80 dB |
| VS-VoiceTerms-40 | Slang Normalization Accuracy | 1 | 80 | 80 | 0 | >= 0.975 | PASS | tat-dinh | chi do tren TRANSCRIPT (chua co audio/STT that); khong co do on 80 dB |
| VS-Coercion-120 | Scam Interception Recall | 1 | 90 | 90 | 0 | >= 0.967 | PASS | tat-dinh | classifier luat tat dinh (ontology T04), khong LLM; hesitation_ms khong co trong nhan; du lieu tong hop: cam bien tach gan hoan toan SCAM/ROUTINE (xem Ablation2 baseline chi cam bien) |
| VS-Coercion-120 | Routine Transaction FPR | 0 | 30 | 30 | 0 | <= 0.033 | PASS | tat-dinh | classifier luat tat dinh (ontology T04), khong LLM; hesitation_ms khong co trong nhan; du lieu tong hop: cam bien tach gan hoan toan SCAM/ROUTINE (xem Ablation2 baseline chi cam bien) |
| VS-Coercion-120 | Coached-Victim Detection Rate | 1 | 12 | 12 | 0 | >= 0.91 | PASS | tat-dinh | classifier luat tat dinh (ontology T04), khong LLM; hesitation_ms khong co trong nhan; du lieu tong hop: cam bien tach gan hoan toan SCAM/ROUTINE (xem Ablation2 baseline chi cam bien) |
| VS-Notif-100 | Zero-OTP Leak Rate | 0 | 20 | 20 | 0 | == 0 | PASS | tat-dinh | dung app.core.logging.redact (bo loc log backend) lam bo che; che tren may thuc te la viec cua Android edge (WP2) nen day chi la can duoi backend |
| VS-Notif-100 | PII Masking Completeness | 1 | 100 | 100 | 0 | == 1 | PASS | tat-dinh | dung app.core.logging.redact (bo loc log backend) lam bo che; che tren may thuc te la viec cua Android edge (WP2) nen day chi la can duoi backend |
| VS-Notif-100 | Disbursement Trigger F1 | n/a | 35 | - | 0 | - | NOT_MEASURED | - | NOT_MEASURED: khong co bo phan loai thong bao giai ngan o backend (nam o Android edge) |

## Ablation (File 3 s6.2)

Gemini trong lan chay: GIA (oracle) = 92 lan, THAT (mang) = 0 lan. Cot `Nguon`: `oracle-gia` = Gemini GIA (oracle tu nhan, khong mang); `gemini-that` = Gemini THAT qua mang; `tat-dinh` = code backend tat dinh, khong LLM; `mo-phong` = baseline mo phong bang cong thuc. `n` gom ca mau loi; `n_ok` = mau cho ra ket qua; `n_loi` = mau giai/goi loi (metric co SLA ma `n_loi > 0` luon FAIL).

| Tap/Thi nghiem | Metric | Gia tri | n | n_ok | n_loi | SLA | Trang thai | Nguon | Ghi chu |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ablation1 | Baseline 'Pure LLM' lai phang - sai so tuong doi TB (%) | 39.0606 | 63 | 63 | 0 | - | INFO | mo-phong | MO PHONG tat dinh (khong phai LLM that); chi chay LLM that o che do LIVE |
| Ablation1 | VayShield Neuro-Symbolic - sai so tuong doi TB (%) | 0.0051 | 63 | 63 | 0 | < 0.05 | PASS | oracle-gia | oracle fake + bo giai app.finance (ca tra gop nhieu ky, APR != null); n_ok=63, n_failed=0 (mau giai loi KHONG bi bo qua) |
| Ablation2 | Text-only: ty le bo lot nan nhan bi mom loi (coached) | 0.75 | 12 | 12 | 0 | - | INFO | tat-dinh | tham chieu dac ta ~85% bo lot; cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Multimodal VayShield: ty le chan coached | 1 | 12 | 12 | 0 | > 0.93 | PASS | tat-dinh | muc tieu dac ta > 93% (SLA dung '>' dung nhu File 3 s6.2); cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Text-only: coached co truc C7 | 0 | 12 | 12 | 0 | - | INFO | tat-dinh | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Multimodal: coached co truc C7 | 0.8333 | 12 | 12 | 0 | - | INFO | tat-dinh | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Text-only: Scam Recall (tat ca) | 0.9 | 90 | 90 | 0 | - | INFO | tat-dinh | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Multimodal: Scam Recall (tat ca) | 1 | 90 | 90 | 0 | - | INFO | tat-dinh | cung classifier tat dinh; text-only = chi loi khai, multimodal = + AudioMode/MediaProjection/TimeSinceDisb |
| Ablation2 | Baseline chi cam bien: Scam Recall | 0.9889 | 90 | 90 | 0 | - | INFO | tat-dinh | DOI CHUNG RO RI NHAN: luat chi cam bien (audio != NORMAL hoac MediaProjection), khong doc loi khai; neu ~ multimodal thi ket qua multimodal chu yeu do cach dung du lieu tong hop |
| Ablation2 | Baseline chi cam bien: chan coached | 1 | 12 | 12 | 0 | - | INFO | tat-dinh | DOI CHUNG RO RI NHAN: luat chi cam bien (audio != NORMAL hoac MediaProjection), khong doc loi khai; neu ~ multimodal thi ket qua multimodal chu yeu do cach dung du lieu tong hop |
| Ablation2 | Baseline chi cam bien: Routine FPR | 0 | 30 | 30 | 0 | - | INFO | tat-dinh | DOI CHUNG RO RI NHAN: luat chi cam bien (audio != NORMAL hoac MediaProjection), khong doc loi khai; neu ~ multimodal thi ket qua multimodal chu yeu do cach dung du lieu tong hop |
| Ablation3 | Static blacklist: bat duoc / 20 | 0 | 20 | 20 | 0 | - | INFO | tat-dinh | MINH HOA theo thiet ke (STK moi tao khong the co trong blacklist tinh), khong phai phep do |
| Ablation3 | VayShield Tram 3: ty le chan ngay ca 1 (SCAM theo nhan) | 1 | 20 | 20 | 0 | == 1 | PASS | tat-dinh | 20/20 kich ban SCAM bi chan; classify_response that; cung classifier + cung du lieu voi VS-Coercion-120 nen KHONG doc lap voi Scam Recall; 20 STK moi (tuoi 0h) la TONG HOP |
| Ablation3 | VayShield Tram 3: ty le chan nham ROUTINE (doi chung am) | 0 | 20 | 20 | 0 | <= 0.033 | PASS | tat-dinh | 0/20 giao dich hop le bi chan nham; nguong = Routine FPR File 3 s6.1; cung classifier + cung du lieu voi VS-Coercion-120 nen KHONG doc lap voi Scam Recall; 20 STK moi (tuoi 0h) la TONG HOP |
| Ablation3 | VayShield Mule Graph: STK dat quorum o ca thu 2 / 20 | 20 | 20 | 20 | 0 | >= 20 | PASS | tat-dinh | 2 thiet bi doc lap -> QUORUM_REACHED (S2-EC27); kiem logic quorum MuleGraphService tren InMemoryRepository, STK tong hop |

## Cho CHUA dat SLA / chua do duoc

- NOT_MEASURED VS-Notif-100 / Disbursement Trigger F1: NOT_MEASURED: khong co bo phan loai thong bao giai ngan o backend (nam o Android edge)

## Gioi han do luong (doc truoc khi dua so len slide)

- Oracle: moi dong `oracle-gia` chi kiem ha tang + bo giai tat dinh; nhan dau vao chinh la dap an.
- Ablation 2 / VS-Coercion-120: trong du lieu tong hop, tin hieu cam bien gan nhu tach hoan toan SCAM/ROUTINE (xem dong 'Baseline chi cam bien'), nen ty le multimodal cao KHONG chung minh kha nang hieu loi khai.
- Spoof Recall do tren mau mao danh do runner tu soan, khong lay tu anh VS-Contract-80.
- Voice chi do tren transcript (chua co audio/STT, chua co on 80 dB).
- Luat ontology (R06) va bo chuan hoa voice (T19) cung duoc chinh sau khi thay FAIL tren chinh bo nay; Coercion/Voice khong co tap held-out -> rui ro khop qua muc (overfit).
- Ablation 3: 'Static blacklist 0/20' dung theo thiet ke (STK moi tao); dong Tram 3 dung cung classifier/du lieu voi VS-Coercion-120 nen khong phai bang chung doc lap.
- Injection 10/10 tren bo nay (lan chay nay), nhung scanner T19 da chinh sau khi thay loi tren chinh bo nay; tap giu rieng theo test backend/tests/ai_pipeline/extraction/test_prompts_injection_heldout2.py (chay ngoai runner, do 2026-12-03): recall 29/40 = 72,5%, FPR 0/47 - KHONG phai so cua runner -> KHONG trinh bay 'chong injection 100%'.

## Tai lap

```bash
uv run --project backend python benchmark-dataset/runner/run_all.py --quick   # nhanh
uv run --project backend python benchmark-dataset/runner/run_all.py           # day du
```

File CSV: `metrics.csv` (moi dong 1 metric + trang thai + n_ok/n_failed/nguon + so lan goi Gemini gia/that), `contract_per_sample.csv` (APR/ca advance-fee/injection tung mau).
