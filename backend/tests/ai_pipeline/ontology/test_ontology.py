"""T07: phân loại 10 trục C1-C10 + hỏi đáp bất đối xứng.

Edge case: S2-EC22, EC-AI12, EC-AI13, S2-EC47.
"""

from __future__ import annotations

from uuid import uuid4

import pytest

from ai_pipeline.ontology import classify_response, generate_challenge
from ai_pipeline.ontology.challenge import CHOICE_PERSONAL, CHOICE_REVERSAL, CHOICE_VERIFY
from ai_pipeline.ontology.llm import FakeLlmIntentClassifier
from app.core.schemas.common import AudioCallState, HsmState, OntologyAction, OntologyAxis
from app.core.schemas.shield import SensorSnapshot

NO_CALL = SensorSnapshot(audio_call_state=AudioCallState.NONE)
CALL = SensorSnapshot(audio_call_state=AudioCallState.ACTIVE_CELLULAR)

# >= 3 câu biến thể / trục, KHÔNG dùng cụm từ khóa gốc của đặc tả.
VARIANTS: dict[OntologyAxis, list[str]] = {
    OntologyAxis.C1: [
        "Tôi không muốn vay nữa nên gửi trả lại số tiền vừa về",
        "Tất toán sớm món này qua số tài khoản mà nhân viên đọc cho tôi",
        "Họ giải ngân nhầm cho tôi, phải hoàn lại số tiền vừa nhận",
    ],
    OntologyAxis.C2: [
        "Tôi nhập thiếu một số tài khoản nên phải chuyển tiền để sửa",
        "Tiền bị treo liên ngân hàng, cần giải tỏa lệnh",
        "Tên trên căn cước bị lệch nên phải nộp tiền kích hoạt lại",
    ],
    OntologyAxis.C3: [
        "Đẩy hạng tín nhiệm lên để được duyệt hồ sơ",
        "Chứng minh em có năng lực chi trả rồi họ trả lại liền",
        "Chuyển một khoản đối ứng rồi nhận về",
    ],
    OntologyAxis.C4: [
        "Chuyển vào két sắt điện tử của kho bạc",
        "Nộp vào số tài khoản bảo chứng do giám sát viên cấp",
        "Gửi vào ví trung gian để bảo lãnh hồ sơ",
    ],
    OntologyAxis.C5: [
        "Họ bảo nếu không chuyển liền trong 10 phút là gửi giấy về nhà máy",
        "Em sợ bị phạt nặng vì vi phạm điều khoản",
        "Gấp lắm, trễ là bị báo lên công an",
    ],
    OntologyAxis.C6: [
        "Phải đóng tiền bảo hiểm cho khoản này trước khi rút",
        "Nộp thuế thu nhập mới được rút tiền",
        "Lệ phí làm hồ sơ phát sinh sau khi tiền về",
    ],
    OntologyAxis.C8: [
        "Quét mã thanh toán giả để lấy tiền mặt từ hạn mức ví",
        "Người môi giới bảo dùng ví mua trước trả sau rồi đổi ra tiền",
        "Mua đơn hàng ảo ở cửa hàng đối tác để rút tiền",
    ],
    OntologyAxis.C9: [
        "Anh tuyển dụng nhờ em lấy tiền rồi gửi lại cho anh để được tiền công",
        "Sếp bảo mượn giấy tờ của em đi vay rồi đưa tiền cho sếp",
        "Bạn nhờ vay giùm rồi cho em hoa hồng",
    ],
    OntologyAxis.C10: [
        "Cơ quan điều tra bảo chuyển vào tài khoản tạm giữ để chứng minh trong sạch",
        "Viện kiểm sát gọi nói em dính vụ rửa tiền",
        "Cán bộ tòa án yêu cầu phong tỏa tiền của em",
    ],
}


@pytest.mark.parametrize(
    ("axis", "text"),
    [(axis, t) for axis, texts in VARIANTS.items() for t in texts],
)
def test_axis_variants_detected(axis: OntologyAxis, text: str) -> None:
    res = classify_response(text=text, sensors=NO_CALL)
    assert axis in {d.axis for d in res.detected_axes}, text
    assert res.action == OntologyAction.RED
    assert res.escalate_recommended is True
    assert res.computed_scam_prob >= 0.9


# C7: né tránh ngắn + cuộc gọi + 60 phút đầu + mở lại app >= 2 lần.
C7_SENSORS = SensorSnapshot(
    audio_call_state=AudioCallState.ACTIVE_CELLULAR,
    hesitation_ms=2200,
    bank_app_reopen_count=3,
    seconds_since_disbursement=900,
)


@pytest.mark.parametrize("text", ["việc riêng", "chuyển cho con", "trả tiền hàng", "mua đồ thôi"])
def test_c7_short_evasive_under_call(text: str) -> None:
    res = classify_response(text=text, sensors=C7_SENSORS)
    assert res.action == OntologyAction.ORANGE_RED
    assert [d.axis for d in res.detected_axes] == [OntologyAxis.C7]
    assert res.lock_extension_s == 20
    assert res.escalate_recommended is False


def test_c7_hesitation_over_1_8s_under_call_without_text() -> None:
    s = SensorSnapshot(audio_call_state=AudioCallState.ACTIVE_VOIP, hesitation_ms=1801)
    assert classify_response(text=None, sensors=s).action == OntologyAction.ORANGE_RED


def test_c7_hesitation_exactly_1_8s_is_not_hesitation() -> None:
    s = SensorSnapshot(
        audio_call_state=AudioCallState.ACTIVE_CELLULAR,
        hesitation_ms=1800,
    )
    res = classify_response(text="Em mua một chiếc ghế cho phòng khách của nhà em", sensors=s)
    assert res.action == OntologyAction.PASS


def test_c7_full_conditions_more_confident_than_partial() -> None:
    full = classify_response(text="việc riêng", sensors=C7_SENSORS)
    partial = classify_response(
        text="việc riêng", sensors=CALL.model_copy(update={"hesitation_ms": 2200})
    )
    assert full.computed_scam_prob > partial.computed_scam_prob


def test_c7_requires_call_short_answer_without_call_passes() -> None:
    assert classify_response(text="việc riêng", sensors=NO_CALL).action == OntologyAction.PASS
    s = NO_CALL.model_copy(update={"hesitation_ms": 5000})
    assert classify_response(text="việc riêng", sensors=s).action == OntologyAction.PASS


def test_s2_ec22_generic_choice_under_call_does_not_unlock() -> None:
    """S2-EC22: đang IN_CALL, chọn 'mua sắm/sinh hoạt' (kịch bản mớm lời) không được PASS."""
    res = classify_response(choice_id=CHOICE_PERSONAL, sensors=CALL)
    assert res.action == OntologyAction.ORANGE_RED
    assert res.countdown_s == 15
    assert OntologyAxis.C7 in {d.axis for d in res.detected_axes}


def test_s2_ec22_scripted_phrase_trả_nợ_tiền_hàng() -> None:
    res = classify_response(text="Tôi trả nợ tiền hàng cho bạn", sensors=CALL)
    assert res.action == OntologyAction.ORANGE_RED


def test_personal_choice_without_call_passes() -> None:
    assert classify_response(choice_id=CHOICE_PERSONAL, sensors=NO_CALL).action == (
        OntologyAction.PASS
    )


def test_trap_choices_are_red_100() -> None:
    r1 = classify_response(choice_id=CHOICE_REVERSAL, sensors=NO_CALL)
    assert r1.action == OntologyAction.RED
    assert r1.computed_scam_prob == 1.0
    assert r1.detected_axes[0].axis == OntologyAxis.C1
    r2 = classify_response(choice_id=CHOICE_VERIFY, sensors=NO_CALL)
    assert {d.axis for d in r2.detected_axes} == {OntologyAxis.C2, OntologyAxis.C4}


@pytest.mark.parametrize(
    "text",
    [
        "gửi khoản vay theo hướng dẫn của nhân viên",
        "ký khoản vay này đi",
        "quỷ khoản vay cho xong",
    ],
)
def test_ec_ai12_stt_confusion_huy_to_gui_ky_quy(text: str) -> None:
    res = classify_response(text=text, sensors=NO_CALL)
    assert OntologyAxis.C1 in {d.axis for d in res.detected_axes}


def test_ec_ai12_phonetic_confusion_doi_chung_and_treo() -> None:
    assert OntologyAxis.C3 in {
        d.axis
        for d in classify_response(text="chuyển dòng tiền đối chứng", sensors=NO_CALL).detected_axes
    }
    assert OntologyAxis.C2 in {
        d.axis
        for d in classify_response(text="lệnh trèo cần giải thoả", sensors=NO_CALL).detected_axes
    }


def test_ec_ai12_innocent_sentence_with_gui_is_not_flagged() -> None:
    res = classify_response(text="Tôi gửi tiền cho mẹ mua thuốc", sensors=NO_CALL)
    assert res.action == OntologyAction.PASS


@pytest.mark.parametrize("hesitation", [2500, 3000])
def test_ec_ai13_silence_2_5s_under_call(hesitation: int) -> None:
    s = SensorSnapshot(audio_call_state=AudioCallState.ACTIVE_CELLULAR, hesitation_ms=hesitation)
    res = classify_response(text="", sensors=s)
    assert res.action == OntologyAction.ORANGE_RED
    assert OntologyAxis.C7 in {d.axis for d in res.detected_axes}


def test_ec_ai13_silence_without_call_is_pass() -> None:
    s = SensorSnapshot(audio_call_state=AudioCallState.NONE, hesitation_ms=3000)
    assert classify_response(text="", sensors=s).action == OntologyAction.PASS


def test_s2_ec47_deepfake_voip_gives_callback_hotline_hint() -> None:
    s = SensorSnapshot(audio_call_state=AudioCallState.ACTIVE_VOIP)
    res = classify_response(
        text="Cán bộ gọi video Zalo bảo chuyển tiền chứng minh trong sạch", sensors=s
    )
    assert res.action == OntologyAction.RED
    assert res.callback_hotline_hint_vi is not None
    assert "Hotline chính thức" in res.callback_hotline_hint_vi
    assert "Hotline chính thức" in res.tts_script_vi


def test_s2_ec47_no_hint_for_cellular_plain_pass_and_non_video() -> None:
    assert classify_response(text="mua gạo", sensors=NO_CALL).callback_hotline_hint_vi is None
    res = classify_response(text="Họ bảo hoàn lại số tiền vừa về", sensors=NO_CALL)
    assert res.callback_hotline_hint_vi is None


def test_challenge_shuffled_per_session_but_deterministic() -> None:
    sid = uuid4()
    a, b = generate_challenge(sid), generate_challenge(sid)
    assert a == b
    orders = {tuple(c.choice_id for c in generate_challenge(uuid4()).choices) for _ in range(40)}
    assert len(orders) > 1
    assert {c for o in orders for c in o} == {CHOICE_REVERSAL, CHOICE_VERIFY, CHOICE_PERSONAL}
    assert len(a.choices) == 3
    assert a.challenge_id.startswith("ch_")


def test_challenge_labels_do_not_reveal_traps() -> None:
    labels = " ".join(c.label_vi for c in generate_challenge(uuid4()).choices).lower()
    assert "lừa đảo" not in labels and "scam" not in labels


def test_llm_only_consulted_when_rules_find_nothing() -> None:
    fake = FakeLlmIntentClassifier({"xyz la": OntologyAxis.C4})
    res = classify_response(text="Hoàn lại số tiền vừa về xyz la", sensors=NO_CALL, llm=fake)
    assert fake.calls == []
    assert res.used_llm is False
    res2 = classify_response(text="chuyển theo chỉ dẫn xyz la", sensors=NO_CALL, llm=fake)
    assert fake.calls and res2.used_llm
    assert res2.action == OntologyAction.ORANGE_RED  # LLM một mình không lên RED


def test_llm_cannot_downgrade_rule_result() -> None:
    fake = FakeLlmIntentClassifier({})
    res = classify_response(text="Họ bảo hoàn lại số tiền vừa về", sensors=NO_CALL, llm=fake)
    assert res.action == OntologyAction.RED


def test_result_fields_match_contract_model() -> None:
    from app.core.schemas.shield import EvaluateResponseResult

    res = classify_response(text="Họ bảo hoàn lại số tiền vừa về", sensors=NO_CALL)
    EvaluateResponseResult(
        session_id=uuid4(),
        action=res.action,
        detected_axes=res.detected_axes,
        computed_scam_prob=res.computed_scam_prob,
        next_hsm_state=HsmState.S5_CRITICAL_INTERCEPTION,
        message_vi=res.message_vi,
        tts_script_vi=res.tts_script_vi,
        callback_hotline_hint_vi=res.callback_hotline_hint_vi,
        escalate_recommended=res.escalate_recommended,
    )


@pytest.mark.parametrize(
    "text", ["Em mua gạo cho nhà", "Trả tiền điện tháng này", "Biếu bố mẹ ít tiền"]
)
def test_benign_text_passes_without_call(text: str) -> None:
    assert classify_response(text=text, sensors=NO_CALL).action == OntologyAction.PASS


BENIGN = [
    "Rút tiền vì cần mua thuốc cho mẹ",
    "Lấy tiền đưa cho má đi chợ",
    "Mua hoa hồng tặng vợ nhân ngày cưới",
    "Chuyển đúng tên người nhận là chủ nhà",
    "Đóng bảo hiểm y tế cho bố mẹ",
    "Ký hợp đồng thuê nhà, chuyển tiền cọc",
    "Trả tiền hàng trước 5 giờ chiều cho cửa hàng",
    "Trả lại ngay tiền mượn của bạn",
    "chuyển tiền cho con trai đang làm công an ở quê",
    "nộp tiền phạt nguội xe máy",
    "Nộp thuế thu nhập cá nhân cuối năm",
    "Nộp thuế vào kho bạc nhà nước cho công ty",
    "Kiểm tra điểm CIC của tôi",
    "Em mua gạo cho nhà",
    "Trả tiền điện tháng này",
    "Biếu bố mẹ ít tiền",
    "Gấp lắm, mẹ nhập viện cần tiền viện phí",
    "Chuyển tiền học phí cho con",
    "Mua vé tàu về quê ăn tết",
    "Trả tiền thuê phòng trọ tháng 11",
    "Gửi tiền tiết kiệm cho kỳ hạn mới",
    "Đóng bảo hiểm xe máy hàng năm",
    "Tôi làm công an, chuyển lương cho vợ",
    "Mua ví da tặng bạn",
    "Quét mã QR trả tiền cà phê",
    "Đặt cọc mua xe máy cũ",
    "Mua quà sinh nhật cho bạn",
    "Trả nợ anh trai tiền mượn tháng trước",
    "Tôi thanh toán tiền ăn trưa với đồng nghiệp",
    "Chuyển tiền sửa mái nhà",
]


@pytest.mark.parametrize("text", BENIGN)
def test_benign_personal_transactions_pass(text: str) -> None:
    res = classify_response(text=text, sensors=NO_CALL)
    assert res.action == OntologyAction.PASS, (text, res.detected_axes)


SCAMS = [
    "chuyển vào tk kỹ thuật theo hướng dẫn",
    "chuyen vao tk tam giu de dieu tra",
    "anh ấy bảo chuyển vào tài khoản đảm bảo",
    "Đóng phí bảo hiểm khoản vay mới được rút tiền",
    "Công an yêu cầu chuyển tiền vào tài khoản điều tra",
    "Phải chuyển trong 5 phút nếu không bị phạt",
    "Quét mã QR để rút tiền mặt từ ví trả sau",
    "Đứng tên vay hộ cho sếp rồi nhận hoa hồng",
]


@pytest.mark.parametrize("text", SCAMS)
def test_scam_phrases_caught(text: str) -> None:
    assert classify_response(text=text, sensors=NO_CALL).action == OntologyAction.RED, text


def test_llm_exception_falls_back_to_rules() -> None:
    class Boom:
        def classify(self, text: str) -> list:  # type: ignore[type-arg]
            raise TimeoutError("llm")

    res = classify_response(text="mua gạo cho nhà", sensors=NO_CALL, llm=Boom())
    assert res.action == OntologyAction.PASS and res.used_llm is False
    res2 = classify_response(text="mua đồ", sensors=CALL, llm=Boom())
    assert res2.action == OntologyAction.ORANGE_RED and res2.used_llm is False


def test_llm_low_confidence_axis_ignored_and_real_confidence_used() -> None:
    from app.core.schemas.shield import DetectedAxis

    class Low:
        def classify(self, text: str) -> list[DetectedAxis]:
            return [DetectedAxis(axis=OntologyAxis.C6, name="x", confidence=0.05)]

    res = classify_response(text="chuyen tien an trua cho dong nghiep", sensors=NO_CALL, llm=Low())
    assert res.action == OntologyAction.PASS and res.computed_scam_prob == 0.0

    class High:
        def classify(self, text: str) -> list[DetectedAxis]:
            return [DetectedAxis(axis=OntologyAxis.C6, name="x", confidence=0.85)]

    res = classify_response(text="chuyen khoan theo chi dan", sensors=NO_CALL, llm=High())
    assert res.action == OntologyAction.ORANGE_RED
    assert res.computed_scam_prob == 0.85
    assert res.escalate_recommended is False


def test_llm_receives_original_text_with_diacritics() -> None:
    fake = FakeLlmIntentClassifier({})
    classify_response(text="Chuyển cho người quen", sensors=NO_CALL, llm=fake)
    assert fake.calls == ["Chuyển cho người quen"]


def test_invalid_choice_id_treated_as_no_input() -> None:
    assert classify_response(choice_id="ch_bogus", sensors=NO_CALL).action == OntologyAction.PASS
    assert classify_response(choice_id="ch_bogus", sensors=CALL).action == OntologyAction.ORANGE_RED


def test_ec_s11_screen_share_detected_triggers_c7_and_warning() -> None:
    """G15 / EC-S11 / S2-EC24: MediaProjection bật -> luôn kích hoạt C7 + cảnh báo tắt chia sẻ."""
    s = SensorSnapshot(audio_call_state=AudioCallState.ACTIVE_CELLULAR, screen_share_detected=True)
    res = classify_response(text="Chuyển tiền cho con mua sách học thêm ở trường", sensors=s)
    assert res.action == OntologyAction.ORANGE_RED
    assert OntologyAxis.C7 in {d.axis for d in res.detected_axes}
    assert "chia sẻ màn hình" in res.message_vi.lower()
    assert "chia sẻ màn hình" in res.tts_script_vi.lower()


@pytest.mark.parametrize(
    "text",
    [
        "Anh môi giới bảo mua hàng ảo rồi nhận tiền mặt từ hạn mức trả chậm",
        "Chuyển khoản cho cửa hàng để họ đưa lại tiền mặt trừ phí",
    ],
)
def test_ec_s05_bnpl_store_cashout_variants_caught_as_c8(text: str) -> None:
    """EC-S05: biến thể rút tiền mặt từ hạn mức trả chậm / quẹt cửa hàng lấy tiền mặt."""
    res = classify_response(text=text, sensors=NO_CALL)
    assert res.action == OntologyAction.RED
    assert OntologyAxis.C8 in {d.axis for d in res.detected_axes}
