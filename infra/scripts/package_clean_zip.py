"""Đóng gói tệp .zip mã nguồn sạch nộp bài (< 25 MB, 0 secret, loại node_modules/.venv/build).

Chạy:
    uv run --project backend python infra/scripts/package_clean_zip.py --out ../vayshield-clean.zip
"""

from __future__ import annotations

import argparse
import subprocess  # nosec B404
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAX_ZIP_BYTES = 25 * 1024 * 1024


def tracked_files(root: Path) -> list[str]:
    out = subprocess.run(  # nosec B603
        ["git", "ls-files", "-z"],  # noqa: S607
        cwd=root,
        capture_output=True,
        check=True,
    ).stdout.decode("utf-8", "replace")
    return [p for p in out.split("\0") if p]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="../vayshield-ai-clean.zip")
    args = parser.parse_args(argv)

    # 1. Cổng bắt buộc: chạy secret_scan.py trước khi nén.
    scan = subprocess.run(  # nosec B603
        [sys.executable, str(ROOT / "infra/scripts/secret_scan.py"), "--root", str(ROOT)],
        check=False,
    )
    if scan.returncode != 0:
        print("ABORT: secret_scan phát hiện bí mật — không đóng gói .zip.", file=sys.stderr)
        return 1

    out_path = Path(args.out)
    if not out_path.is_absolute():
        out_path = (ROOT / out_path).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    files = tracked_files(ROOT)
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in files:
            full = ROOT / rel
            if full.is_file():
                zf.write(full, arcname=f"vayshield-ai/{rel}")

    size = out_path.stat().st_size
    size_mb = size / (1024 * 1024)
    print(f"Packed {len(files)} tracked files -> {out_path} ({size_mb:.2f} MB)")
    if size > MAX_ZIP_BYTES:
        print(f"WARNING: vượt ngưỡng {MAX_ZIP_BYTES // (1024 * 1024)} MB!", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
