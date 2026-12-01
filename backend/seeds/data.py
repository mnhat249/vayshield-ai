"""Dữ liệu seed đã đối chiếu nguồn chính thức (NHNN, Công báo/Cổng TTĐT Chính phủ, ngân hàng).

Quy ước mã căn cứ pháp lý: KHÔNG có tiền tố ``LUAT_`` (khớp ``app/core/mocks.py`` và T09);
File 3 §5.1 viết ``LUAT_TCTD_2024_D100`` -> ở đây là ``TCTD_2024_D100``.
Chứng chỉ ký APK (``signingCertSha256``): chỉ điền sau khi trích xuất thực tế từ APK phát hành;
KHÔNG bao giờ bịa chuỗi SHA-256 (``None`` khi chưa trích xuất).
"""

from __future__ import annotations

import hashlib
import unicodedata
import uuid
from dataclasses import dataclass
from typing import Final

SANDBOX_NAMESPACE: Final = "sandbox_seed"
SIMULATED_LABEL: Final = "[Dữ liệu Mô phỏng Thực tiễn]"  # EC-OPS16
P2P_SANDBOX_CAP_VND: Final = 100_000_000  # NĐ 94/2025 & QĐ 2866/QĐ-NHNN, trần 100 triệu


def normalize_name(name: str) -> str:
    """Chữ thường, bỏ dấu tiếng Việt, gộp khoảng trắng (để so khớp trigram)."""
    decomposed = unicodedata.normalize("NFD", name.replace("đ", "d").replace("Đ", "D"))
    stripped = "".join(c for c in decomposed if unicodedata.category(c) != "Mn")
    return " ".join(stripped.lower().split())


@dataclass(frozen=True)
class Lender:
    entity_code: str
    legal_category: str
    short_name: str
    aliases: tuple[str, ...] = ()
    hotlines: tuple[str, ...] = ()
    domains: tuple[str, ...] = ()
    # mỗi phần tử: {"packageName": str, "signingCertSha256": str | None}
    android_packages: tuple[dict[str, str | None], ...] = ()
    sandbox_cap_vnd: int | None = None
    verified: bool = True
    official_legal_name: str = ""

    @property
    def normalized(self) -> str:
        return normalize_name(self.short_name)


def _pkg(*package_names: str) -> tuple[dict[str, str | None], ...]:
    """Khai báo packageName Google Play chính thức (signingCertSha256=None đến khi trích APK)."""
    return tuple({"packageName": p, "signingCertSha256": None} for p in package_names)


# 10 Ngân hàng thương mại lớn tại Việt Nam (đối chiếu website chính thức & Google Play).
_BANKS: Final[
    list[
        tuple[
            str,
            str,
            str,
            tuple[str, ...],
            tuple[str, ...],
            tuple[str, ...],
            tuple[dict[str, str | None], ...],
        ]
    ]
] = [
    (
        "VIETCOMBANK",
        "Vietcombank",
        "Ngân hàng TMCP Ngoại thương Việt Nam",
        (),
        ("1900 54 54 13",),
        ("vietcombank.com.vn",),
        _pkg("com.VCB"),
    ),
    (
        "VIETINBANK",
        "VietinBank",
        "Ngân hàng TMCP Công Thương Việt Nam",
        (),
        ("1900 55 88 68",),
        ("vietinbank.vn",),
        _pkg("com.vietinbank.ipay"),
    ),
    (
        "BIDV",
        "BIDV",
        "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam",
        (),
        ("1900 92 47",),
        ("bidv.com.vn",),
        _pkg("com.vnpay.bidv"),
    ),
    (
        "AGRIBANK",
        "Agribank",
        "Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam",
        (),
        ("1900 55 88 18",),
        ("agribank.com.vn",),
        _pkg("com.vnpay.Agribank3g"),
    ),
    (
        "TECHCOMBANK",
        "Techcombank",
        "Ngân hàng TMCP Kỹ thương Việt Nam",
        (),
        ("1800 588 822",),
        ("techcombank.com", "techcombank.com.vn"),
        _pkg("vn.com.techcombank.bb.app"),
    ),
    (
        "MBBANK",
        "MB Bank",
        "Ngân hàng TMCP Quân đội",
        (),
        ("1900 54 54 26",),
        ("mbbank.com.vn",),
        _pkg("com.mbmobile"),
    ),
    (
        "ACB",
        "ACB",
        "Ngân hàng TMCP Á Châu",
        (),
        ("1900 54 54 86",),
        ("acb.com.vn",),
        _pkg("com.acb.mb.online"),
    ),
    (
        "VPBANK",
        "VPBank",
        "Ngân hàng TMCP Việt Nam Thịnh Vượng",
        (),
        ("1900 54 54 15",),
        ("vpbank.com.vn",),
        _pkg("com.vpbank.online"),
    ),
    (
        "SACOMBANK",
        "Sacombank",
        "Ngân hàng TMCP Sài Gòn Thương Tín",
        (),
        ("1900 55 55 88",),
        ("sacombank.com.vn",),
        _pkg("com.sacombank.scom"),
    ),
    (
        "TPBANK",
        "TPBank",
        "Ngân hàng TMCP Tiên Phong",
        (),
        ("1900 58 58 85",),
        ("tpb.vn",),
        _pkg("tpb.mb.gprsandroid"),
    ),
]

# Đủ 16 Công ty Tài chính được Ngân hàng Nhà nước Việt Nam (NHNN) cấp phép (sbv.gov.vn / VNBA).
_FINCOS: Final[
    list[
        tuple[
            str,
            str,
            str,
            tuple[str, ...],
            tuple[str, ...],
            tuple[str, ...],
            tuple[dict[str, str | None], ...],
        ]
    ]
] = [
    (
        "FE_CREDIT",
        "FE Credit",
        "Công ty Tài chính TNHH Ngân hàng Việt Nam Thịnh Vượng SMBC",
        ("FECredit",),
        ("1900 6535", "1900 6939"),
        ("fecredit.com.vn",),
        _pkg("vn.com.fecredit.online"),
    ),
    (
        "HOME_CREDIT",
        "Home Credit",
        "Công ty Tài chính TNHH MTV Home Credit Việt Nam",
        ("HomeCredit",),
        ("1900 633 633", "1900 633 999", "1800 6860"),
        ("homecredit.vn",),
        _pkg("com.homecredit.vn.mscore"),
    ),
    (
        "HD_SAISON",
        "HD Saison",
        "Công ty Tài chính TNHH HD SAISON",
        ("HDSaison",),
        ("028 5413 7483",),
        ("hdsaison.com.vn",),
        (),
    ),
    (
        "MCREDIT",
        "Mcredit",
        "Công ty Tài chính TNHH MB Shinsei",
        (),
        ("1900 636 769", "024 7108 6888"),
        ("mcredit.com.vn",),
        (),
    ),
    (
        "SHINHAN_FINANCE",
        "Shinhan Finance",
        "Công ty Tài chính TNHH MTV Shinhan Việt Nam",
        (),
        ("1900 545 449",),
        ("shinhanfinance.com.vn",),
        (),
    ),
    (
        "LOTTE_FINANCE",
        "Lotte Finance",
        "Công ty Tài chính TNHH MTV Lotte Việt Nam",
        (),
        ("1900 6866",),
        ("lottefinance.vn",),
        (),
    ),
    (
        "MIRAE_ASSET_FINANCE",
        "Mirae Asset Finance",
        "Công ty Tài chính TNHH MTV Mirae Asset (Việt Nam)",
        ("Mirae Asset",),
        ("1800 6277",),
        ("mafc.com.vn",),
        (),
    ),
    (
        "TOYOTA_FINANCE",
        "Toyota Finance",
        "Công ty Tài chính TNHH MTV Toyota Việt Nam",
        ("TFSVN",),
        ("028 7309 0998", "024 7309 0998"),
        ("tfsvn.com.vn",),
        (),
    ),
    (
        "VIETCREDIT",
        "Vietcredit",
        "Công ty Tài chính Cổ phần Tín Việt",
        (),
        ("1900 6515",),
        ("vietcredit.com.vn",),
        (),
    ),
    (
        "JACCS",
        "JACCS",
        "Công ty Tài chính TNHH MTV Quốc tế Việt Nam JACCS",
        ("JIVF",),
        ("028 7108 6999",),
        ("jaccs.com.vn",),
        (),
    ),
    (
        "SHB_FINANCE",
        "SHB Finance",
        "Công ty Tài chính TNHH MTV Ngân hàng TMCP Sài Gòn - Hà Nội",
        ("SHBFinance",),
        ("1900 2198",),
        ("shbfinance.com.vn",),
        (),
    ),
    (
        "EASY_CREDIT",
        "Easy Credit",
        "Công ty Tài chính Tổng hợp Cổ phần Điện lực",
        ("EasyCredit", "EVN Finance", "EVNFinance"),
        ("024 2222 9999",),
        ("evnfc.vn", "easycredit.vn"),
        (),
    ),
    (
        "AEON_FINANCE",
        "AEON Finance",
        "Công ty Tài chính Tín dụng tiêu dùng TNHH MTV AEON",
        ("AEON Financial", "PTF"),
        ("1900 2323 56",),
        ("aeonfinance.vn", "ptf.com.vn"),
        (),
    ),
    (
        "TNEX_FINANCE",
        "TNEX Finance",
        "Công ty Tài chính TNHH MTV TNEX",
        ("TNEX", "FCCOM"),
        ("1900 6954",),
        ("tnexfinance.com.vn",),
        (),
    ),
    (
        "HANDICO_FINANCE",
        "Handico Finance",
        "Công ty Tài chính Cổ phần Handico",
        ("HAFIC",),
        ("024 3562 4055",),
        ("hafic.com.vn",),
        (),
    ),
    (
        "VFC_SBIC",
        "SBIC Finance",
        "Công ty Tài chính TNHH MTV Công nghiệp Tàu thủy",
        ("VFC SBIC",),
        (),
        (),
        (),
    ),
]


def _build_lenders() -> list[Lender]:
    out: list[Lender] = [
        Lender(
            entity_code=f"BANK_{code}",
            legal_category="COMMERCIAL_BANK",
            short_name=short,
            aliases=aliases,
            hotlines=hotlines,
            domains=domains,
            android_packages=pkgs,
            verified=True,
            official_legal_name=legal,
        )
        for code, short, legal, aliases, hotlines, domains, pkgs in _BANKS
    ]
    for code, short, legal, aliases, hotlines, domains, pkgs in _FINCOS:
        out.append(
            Lender(
                entity_code=f"FINCO_{code}",
                legal_category="LICENSED_FINCO",
                short_name=short,
                aliases=aliases,
                hotlines=hotlines,
                domains=domains,
                android_packages=pkgs,
                verified=True,
                official_legal_name=legal,
            )
        )
    return out


LENDERS: Final[list[Lender]] = _build_lenders()


# Ngày sentinel trung tính (chỉ còn dùng trong unit test mô phỏng bản ghi chưa xác minh).
UNKNOWN_DATE: Final = "1970-01-01"


@dataclass(frozen=True)
class Provision:
    clause_code: str
    doc_type: str
    doc_number: str
    effective_date: str  # ISO YYYY-MM-DD đã đối chiếu văn bản pháp luật chính thức
    title_vi: str
    verbatim_content: str
    plain_summary_vi: str
    applicable_verdicts: tuple[str, ...]
    verified: bool = True


PROVISIONS: Final[list[Provision]] = [
    Provision(
        "BLDS_2015_D468",
        "LAW",
        "91/2015/QH13",
        "2017-01-01",
        "Điều 468 Bộ luật Dân sự 2015 - Lãi suất",
        "1. Lãi suất vay do các bên thỏa thuận. Trường hợp các bên có thỏa thuận về lãi suất thì "
        "lãi suất theo thỏa thuận không được vượt quá 20%/năm của khoản tiền vay, trừ trường hợp "
        "luật khác có liên quan quy định khác. Trường hợp lãi suất theo thỏa thuận vượt quá lãi "
        "suất giới hạn được quy định tại khoản này thì mức lãi suất vượt quá không có hiệu lực.",
        "Trần lãi suất vay dân sự là 20%/năm (trừ tổ chức tín dụng được luật chuyên ngành quy "
        "định riêng); phần thỏa thuận vượt quá 20%/năm không có hiệu lực.",
        ("V_ORANGE_CIVIL_CAP_EXCEEDED", "V_RED_CRIMINAL_USURY", "V_YELLOW_HIGH_COST_LICENSED"),
        verified=True,
    ),
    Provision(
        "BLHS_2015_D201",
        "LAW",
        "100/2015/QH13",
        "2018-01-01",
        "Điều 201 BLHS 2015 (sửa đổi 2017) - Tội cho vay lãi nặng trong giao dịch dân sự",
        "1. Người nào trong giao dịch dân sự mà cho vay với lãi suất gấp 05 lần mức lãi suất cao "
        "nhất quy định trong Bộ luật dân sự, thu lợi bất chính từ 30.000.000 đồng đến dưới "
        "100.000.000 đồng hoặc đã bị xử phạt vi phạm hành chính về hành vi này hoặc đã bị kết án "
        "về tội này, chưa được xóa án tích mà còn vi phạm, thì bị phạt tiền từ 50.000.000 đồng "
        "đến 200.000.000 đồng hoặc phạt cải tạo không giam giữ đến 03 năm.",
        "Cho vay trong giao dịch dân sự từ 100%/năm trở lên (gấp 05 lần trần 20%/năm) kèm thu lợi "
        "bất chính đủ định lượng có dấu hiệu Tội cho vay lãi nặng theo Điều 201 Bộ luật Hình sự.",
        ("V_RED_CRIMINAL_USURY",),
        verified=True,
    ),
    Provision(
        "BLHS_2015_D174",
        "LAW",
        "100/2015/QH13",
        "2018-01-01",
        "Điều 174 Bộ luật Hình sự 2015 (sửa đổi 2017) - Tội lừa đảo chiếm đoạt tài sản",
        "1. Người nào bằng thủ đoạn gian dối chiếm đoạt tài sản của người khác trị giá từ "
        "2.000.000 đồng đến dưới 50.000.000 đồng hoặc dưới 2.000.000 đồng nhưng thuộc một trong "
        "các trường hợp luật định, thì bị phạt cải tạo không giam giữ đến 03 năm hoặc phạt tù từ "
        "06 tháng đến 03 năm.",
        "Dùng thủ đoạn gian dối như thu phí trước giải ngân, mạo danh tổ chức tín dụng hoặc dụ "
        "quét mã rút tiền ví trả sau để chiếm đoạt tài sản là hành vi lừa đảo theo Điều 174 BLHS.",
        ("V_RED_ADVANCE_FEE", "V_RED_BRAND_SPOOF", "V_RED_BNPL_OR_STRAW_SCAM"),
        verified=True,
    ),
    Provision(
        "NQ_01_2021_HDTP",
        "RESOLUTION",
        "01/2021/NQ-HĐTP",
        "2021-12-24",
        "Nghị quyết 01/2021/NQ-HĐTP - Hướng dẫn áp dụng Điều 201 Bộ luật Hình sự",
        "1. Cho vay lãi nặng là trường hợp bên cho vay cho bên vay vay tiền với mức lãi suất gấp "
        "05 lần trở lên mức lãi suất cao nhất quy định tại khoản 1 Điều 468 của Bộ luật Dân sự. "
        "Trường hợp cho vay bằng tài sản khác thì khi giải quyết phải quy đổi giá trị tài sản đó "
        "thành tiền tại thời điểm chuyển giao tài sản vay.",
        "Nghị quyết 01/2021/NQ-HĐTP xác định mốc cho vay lãi nặng hình sự là từ 100%/năm trở lên "
        "(gấp 05 lần mức trần 20%/năm tại khoản 1 Điều 468 Bộ luật Dân sự).",
        ("V_RED_CRIMINAL_USURY",),
        verified=True,
    ),
    Provision(
        "TCTD_2024_D15",
        "LAW",
        "32/2024/QH15",
        "2024-07-01",
        "Điều 15 Luật Các tổ chức tín dụng 2024 - Hành vi bị nghiêm cấm (bảo hiểm kèm vay)",
        "Tổ chức tín dụng, chi nhánh ngân hàng nước ngoài, người quản lý, người điều hành, nhân "
        "viên của tổ chức tín dụng, chi nhánh ngân hàng nước ngoài bị nghiêm cấm gắn việc bán sản "
        "phẩm bảo hiểm không bắt buộc với việc cung ứng sản phẩm, dịch vụ ngân hàng dưới mọi hình "
        "thức.",
        "Điều 15 Luật Các TCTD 2024 nghiêm cấm ép mua bảo hiểm không bắt buộc đi kèm khoản vay; "
        "người vay có quyền từ chối khoản phí bảo hiểm tự nguyện.",
        ("V_YELLOW_HIGH_COST_LICENSED",),
        verified=True,
    ),
    Provision(
        "TCTD_2024_D100",
        "LAW",
        "32/2024/QH15",
        "2024-07-01",
        "Điều 100 Luật Các tổ chức tín dụng 2024 - Lãi suất, phí trong hoạt động kinh doanh",
        "1. Tổ chức tín dụng được quyền ấn định và phải niêm yết công khai mức lãi suất huy động "
        "vốn, mức phí cung ứng dịch vụ trong hoạt động kinh doanh của tổ chức tín dụng. 2. Tổ chức "
        "tín dụng và khách hàng có quyền thỏa thuận về lãi suất, phí cấp tín dụng trong hoạt động "
        "ngân hàng của tổ chức tín dụng theo quy định của pháp luật về các tổ chức tín dụng.",
        "Tổ chức tín dụng được cấp phép và khách hàng được thỏa thuận lãi suất, phí cấp tín dụng "
        "theo luật chuyên ngành (ngoại lệ trần 20%/năm dân sự) nhưng phải niêm yết công khai.",
        ("V_YELLOW_HIGH_COST_LICENSED", "V_GREEN_TRANSPARENT"),
        verified=True,
    ),
    Provision(
        "TT_43_2016_NHNN",
        "CIRCULAR",
        "43/2016/TT-NHNN",
        "2017-03-15",
        "Điều 9 Thông tư 43/2016/TT-NHNN - Lãi suất cho vay tiêu dùng của công ty tài chính",
        "1. Lãi suất cho vay tiêu dùng của công ty tài chính thực hiện theo quy định của Ngân hàng "
        "Nhà nước về hoạt động cho vay của tổ chức tín dụng đối với khách hàng. 2. Công ty tài "
        "chính ban hành quy định về khung lãi suất cho vay tiêu dùng áp dụng thống nhất toàn hệ "
        "thống từng thời kỳ, gồm mức lãi suất cao nhất và thấp nhất đối với từng sản phẩm.",
        "Công ty tài chính tiêu dùng được NHNN cấp phép phải ban hành, báo cáo khung lãi suất minh "
        "bạch theo Thông tư 43/2016/TT-NHNN.",
        ("V_YELLOW_HIGH_COST_LICENSED", "V_GREEN_TRANSPARENT", "V_AMBER_INCOMPLETE_DOC"),
        verified=True,
    ),
    Provision(
        "TT_18_2019_NHNN",
        "CIRCULAR",
        "18/2019/TT-NHNN",
        "2020-01-01",
        "Thông tư 18/2019/TT-NHNN - Sửa đổi, bổ sung Thông tư 43/2016/TT-NHNN",
        "Thông tư 18/2019/TT-NHNN sửa đổi, bổ sung một số điều của Thông tư 43/2016/TT-NHNN quy "
        "định về hoạt động cho vay tiêu dùng của công ty tài chính, bao gồm giới hạn giải ngân "
        "trực tiếp bằng tiền mặt và chuẩn mực đôn đốc, thu hồi nợ bảo vệ người vay.",
        "Thông tư 18/2019/TT-NHNN siết chặt quy chuẩn cho vay tiêu dùng, hạn chế giải ngân tiền "
        "mặt rủi ro và cấm đe dọa, quấy rối khi thu hồi nợ.",
        ("V_YELLOW_HIGH_COST_LICENSED",),
        verified=True,
    ),
    Provision(
        "ND_94_2025",
        "DECREE",
        "94/2025/NĐ-CP",
        "2025-07-01",
        "Nghị định 94/2025/NĐ-CP & Quyết định 2866/QĐ-NHNN - Cơ chế thử nghiệm P2P Lending",
        "Nghị định 94/2025/NĐ-CP quy định Cơ chế thử nghiệm có kiểm soát trong lĩnh vực ngân hàng "
        "(bao gồm giải pháp cho vay ngang hàng P2P Lending). Theo Quyết định 2866/QĐ-NHNN hướng "
        "dẫn thực hiện, dư nợ tối đa của một khách hàng vay là 100.000.000 đồng tại một nền tảng "
        "và không quá 400.000.000 đồng tại toàn bộ các nền tảng tham gia cơ chế thử nghiệm.",
        "Khung thử nghiệm P2P Lending theo Nghị định 94/2025/NĐ-CP và Quyết định 2866/QĐ-NHNN giới "
        "hạn dư nợ tối đa 100 triệu đồng/khách/nền tảng và 400 triệu đồng toàn hệ thống.",
        ("V_GREEN_TRANSPARENT", "V_YELLOW_HIGH_COST_LICENSED", "V_ORANGE_CIVIL_CAP_EXCEEDED"),
        verified=True,
    ),
]

# (source, target, relation_type) - relation_type theo CHECK của migration 0001.
EDGES: Final[list[tuple[str, str, str]]] = [
    ("TCTD_2024_D100", "BLDS_2015_D468", "EXEMPTS_FOR_CREDIT_INST"),  # File 3 §5.1
    ("BLHS_2015_D201", "BLDS_2015_D468", "CRIMINALIZES_EXCESS_OF"),
    ("NQ_01_2021_HDTP", "BLHS_2015_D201", "GUIDES_IMPLEMENTATION"),
    ("TT_18_2019_NHNN", "TT_43_2016_NHNN", "AMENDS"),
]


@dataclass(frozen=True)
class MuleAccount:
    node_id: uuid.UUID
    masked_display: str
    confidence: float
    quorum: int
    hmac: str


@dataclass(frozen=True)
class Cluster:
    cluster_id: uuid.UUID
    label: str
    trap: str
    severity: str
    incidents_24h: int
    impersonated_entity: str | None
    accounts: tuple[MuleAccount, ...]


_NS = uuid.uuid5(uuid.NAMESPACE_URL, "vayshield:sandbox_seed")


def _acct(cluster: str, n: int, conf: float, quorum: int) -> MuleAccount:
    # Tài khoản giả hoàn toàn: HMAC của chuỗi nhãn, không phải STK thật.
    digest = hashlib.sha256(f"{SANDBOX_NAMESPACE}:{cluster}:{n}".encode()).hexdigest()
    return MuleAccount(uuid.uuid5(_NS, f"{cluster}:{n}"), f"****{n:04d}", conf, quorum, digest)


CLUSTERS: Final[list[Cluster]] = [
    Cluster(
        uuid.uuid5(_NS, "cluster:advance_fee"),
        f"{SIMULATED_LABEL} Mạo danh FinCo thu phí mở băng",
        "TRAP_1_ADVANCE_FEE",
        "CRITICAL_WAVE",
        14,
        "FINCO_HOME_CREDIT",
        (_acct("advance_fee", 1, 0.92, 5), _acct("advance_fee", 2, 0.81, 4)),
    ),
    Cluster(
        uuid.uuid5(_NS, "cluster:shark_apk"),
        f"{SIMULATED_LABEL} App vay APK ngoài luồng đòi quyền danh bạ",
        "TRAP_2_SHARK_APK",
        "ELEVATED",
        6,
        None,
        (_acct("shark_apk", 1, 0.66, 3), _acct("shark_apk", 2, 0.58, 3)),
    ),
    Cluster(
        uuid.uuid5(_NS, "cluster:loan_recall"),
        f"{SIMULATED_LABEL} Giả cán bộ thu hồi khoản vay",
        "TRAP_3_LOAN_RECALL",
        "WATCH",
        2,
        None,
        (_acct("loan_recall", 1, 0.40, 1),),
    ),
]


def dossier_status(quorum: int) -> str:
    """File 4: >= 2 thiết bị độc lập -> QUORUM_REACHED, ngược lại OBSERVING."""
    return "QUORUM_REACHED" if quorum >= 2 else "OBSERVING"


def device_id(n: int) -> uuid.UUID:
    """Thiết bị mẫu thứ n (1-based) trong namespace sandbox_seed."""
    return uuid.uuid5(_NS, f"device:{n}")


MAX_QUORUM: Final = max(a.quorum for c in CLUSTERS for a in c.accounts)
