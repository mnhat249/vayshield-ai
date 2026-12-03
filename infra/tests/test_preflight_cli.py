"""Nit T04 (T06c): CLI ``infra/scripts/preflight.py`` không bao giờ in traceback.

``--help``/``-h`` → in usage, exit 0. File không tồn tại / là thư mục / không đọc được UTF-8 →
1 dòng thông báo, exit 2. Không in giá trị bí mật trong mọi nhánh.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "infra" / "scripts" / "preflight.py"


def _run(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603 - đối số do test tự dựng
        [sys.executable, "-I", str(SCRIPT), *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


@pytest.mark.parametrize("flag", ["--help", "-h"])
def test_preflight_help_exit_0(flag: str) -> None:
    res = _run(flag)
    assert res.returncode == 0, res.stderr
    assert "usage:" in res.stdout
    assert "Traceback" not in res.stdout + res.stderr


def test_preflight_missing_file_exit_2_one_line(tmp_path: Path) -> None:
    missing = tmp_path / "khong-ton-tai.env"
    res = _run(str(missing))
    assert res.returncode == 2
    out = (res.stdout + res.stderr).strip()
    assert "Traceback" not in out
    assert len(out.splitlines()) == 1
    assert "khong-ton-tai.env" in out


def test_preflight_directory_exit_2(tmp_path: Path) -> None:
    res = _run(str(tmp_path))
    assert res.returncode == 2
    out = (res.stdout + res.stderr).strip()
    assert "Traceback" not in out
    assert len(out.splitlines()) == 1


def test_preflight_non_utf8_file_exit_2_without_echoing_content(tmp_path: Path) -> None:
    bad = tmp_path / "bad.env"
    bad.write_bytes(b"JWT_OPS_SECRET=\xff\xfeSUPERSECRETVALUE\n")
    res = _run(str(bad))
    assert res.returncode == 2
    out = res.stdout + res.stderr
    assert "Traceback" not in out
    assert "SUPERSECRETVALUE" not in out


def test_preflight_no_args_and_too_many_args_exit_2() -> None:
    for args in ((), ("a.env", "b.env")):
        res = _run(*args)
        assert res.returncode == 2
        assert "usage:" in res.stdout
        assert "Traceback" not in res.stdout + res.stderr


def test_preflight_real_file_still_checked_and_values_not_printed(
    tmp_path: Path,
) -> None:
    env = tmp_path / "prod.env"
    env.write_text("JWT_OPS_SECRET=short-secret-value-xyz\n", encoding="utf-8")
    res = _run(str(env))
    assert res.returncode == 1
    assert "JWT_OPS_SECRET: phải >= 32 byte" in res.stdout
    assert "short-secret-value-xyz" not in res.stdout + res.stderr
