"""Danh bạ tổng đài phong tỏa theo mã BIN ngân hàng (NAPAS).

Danh bạ mặc định gồm 18 ngân hàng lớn tại Việt Nam đã đối chiếu mã BIN NAPAS 9704xx và tổng đài
hỗ trợ / khóa thẻ khẩn cấp 24/7 chính thức. BIN chưa có trong danh bạ -> trả ``None`` để tầng
``golden_hour`` phát bản ghi dự phòng ``verified=False`` (hotline rỗng, nhắc gọi số in sau thẻ).
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Final, Protocol


@dataclass(frozen=True, slots=True)
class BankHotline:
    bank_bin: str
    short_name: str
    hotline: str
    verified: bool = False


# 18 ngân hàng lớn tại VN: mã BIN NAPAS (9704xx) + tổng đài CSKH/khóa thẻ 24/7 chính thức.
DEFAULT_VERIFIED_BANK_HOTLINES: Final[tuple[BankHotline, ...]] = (
    BankHotline("970436", "Vietcombank", "1900 54 54 13", verified=True),
    BankHotline("970415", "VietinBank", "1900 55 88 68", verified=True),
    BankHotline("970418", "BIDV", "1900 92 47", verified=True),
    BankHotline("970405", "Agribank", "1900 55 88 18", verified=True),
    BankHotline("970407", "Techcombank", "1800 588 822", verified=True),
    BankHotline("970422", "MB Bank", "1900 54 54 26", verified=True),
    BankHotline("970416", "ACB", "1900 54 54 86", verified=True),
    BankHotline("970432", "VPBank", "1900 54 54 15", verified=True),
    BankHotline("970403", "Sacombank", "1900 55 55 88", verified=True),
    BankHotline("970423", "TPBank", "1900 58 58 85", verified=True),
    BankHotline("970437", "HDBank", "1900 6060", verified=True),
    BankHotline("970441", "VIB", "1800 8180", verified=True),
    BankHotline("970443", "SHB", "1800 588 856", verified=True),
    BankHotline("970448", "OCB", "1800 6678", verified=True),
    BankHotline("970426", "MSB", "1900 6083", verified=True),
    BankHotline("970440", "SeABank", "1900 555 587", verified=True),
    BankHotline("970449", "LPBank", "1800 577 758", verified=True),
    BankHotline("970431", "Eximbank", "1800 1199", verified=True),
)


class BankHotlineRegistry(Protocol):
    def lookup(self, bank_bin: str) -> BankHotline | None: ...


class InMemoryBankHotlineRegistry:
    """Danh bạ trong bộ nhớ (nạp từ nguồn đã kiểm chứng hoặc fixture test)."""

    def __init__(self, entries: Iterable[BankHotline] = ()) -> None:
        self._by_bin = {e.bank_bin: e for e in entries}

    def lookup(self, bank_bin: str) -> BankHotline | None:
        return self._by_bin.get(bank_bin)


_DEFAULT_REGISTRY: Final = InMemoryBankHotlineRegistry(DEFAULT_VERIFIED_BANK_HOTLINES)


def get_bank_hotline_registry() -> BankHotlineRegistry:
    """Dependency mặc định: trả danh bạ 18 ngân hàng NAPAS đã đối chiếu tổng đài 24/7."""
    return _DEFAULT_REGISTRY
