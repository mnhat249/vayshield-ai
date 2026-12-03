"""gen_secrets.py: khoá sinh ra phải qua preflight VÀ guard production của backend.

Chạy:  cd backend && uv run pytest -c pyproject.toml ../infra/tests -q -p no:cacheprovider
"""

from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path
from typing import Any

import pytest

INFRA = Path(__file__).resolve().parents[1]
ROOT = INFRA.parent


def _load(name: str) -> Any:
    spec = importlib.util.spec_from_file_location(name, INFRA / f"scripts/{name}.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def _env(secrets: dict[str, str]) -> dict[str, str]:
    env = {k: v for k, v in secrets.items() if k != "DB_APP_PASSWORD"}
    env.update(
        {
            "APP_ENV": "production",
            "PUBLIC_DOMAIN": "vayshield.vercel.app",
            "CORS_ORIGINS": "https://vayshield.vercel.app",
            "DB_ADMIN_PASSWORD": secrets["DB_APP_PASSWORD"][::-1],
            "DB_PASSWORD": secrets["DB_APP_PASSWORD"],
            "REDIS_PASSWORD": "abcXYZ123pqr789",
            "FORWARDED_ALLOW_IPS": "172.28.10.2",
        }
    )
    return env


@pytest.mark.parametrize("_round", range(5))
def test_ec_ops01_generated_secrets_pass_preflight(_round: int) -> None:
    """EC-OPS01: bộ khoá sinh ngẫu nhiên không bị preflight coi là mẫu/sai định dạng."""
    gen = _load("gen_secrets")
    preflight = _load("preflight")
    assert preflight.check(_env(gen.generate())) == []


def test_generated_secrets_accepted_by_backend_production_guard(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    gen = _load("gen_secrets")
    from app.core.config import Settings

    secrets = gen.generate()
    for key, value in _env(secrets).items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv(
        "DATABASE_URL",
        f"postgresql+asyncpg://vayshield_app:{secrets['DB_APP_PASSWORD']}@db.example/neondb?ssl=require",
    )
    monkeypatch.setenv("REDIS_URL", "rediss://default:pw@redis.example:6379")
    settings = Settings()
    assert settings.judge_ops_quick_login_code is not None
    assert len(settings.judge_ops_quick_login_code.get_secret_value()) >= 16


def test_judge_code_readable_and_unique() -> None:
    gen = _load("gen_secrets")
    codes = {gen.readable_code() for _ in range(50)}
    assert len(codes) == 50
    for code in codes:
        assert re.fullmatch(r"[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}", code)


def test_db_app_password_is_url_safe() -> None:
    gen = _load("gen_secrets")
    assert re.fullmatch(r"[A-Za-z0-9]{32}", gen.generate()["DB_APP_PASSWORD"])


def test_render_blueprint_matches_backend_settings() -> None:
    """render.yaml: không chứa secret, mọi biến bắt buộc ở production đều được khai báo."""
    import yaml

    blueprint = yaml.safe_load((ROOT / "render.yaml").read_text(encoding="utf-8"))
    (svc,) = blueprint["services"]
    assert svc["plan"] == "free"
    assert svc["healthCheckPath"] == "/healthz"
    env = {e["key"]: e for e in svc["envVars"]}
    for key in (
        "DATABASE_URL",
        "REDIS_URL",
        "PEPPER_B2B_PHONE",
        "PEPPER_MULE_ACCOUNT",
        "KMS_MASTER_KEK",
        "ED25519_POLICY_PRIVATE_KEY",
        "JWT_OPS_SECRET",
        "CORS_ORIGINS",
    ):
        assert env[key].get("sync") is False, f"{key} phải nhập tay trên Render, không ghi giá trị"
        assert "value" not in env[key]
    assert env["APP_ENV"]["value"] == "production"
