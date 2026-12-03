/**
 * Smoke full-stack THẬT (T05 — plan phase2-sessions): web `next start` nối backend FastAPI zero-infra
 * (APP_ENV=local: không Postgres/Redis/Gemini). KHÔNG giả lập backend bằng `page.route`.
 *
 * Chạy lại bằng 1 lệnh (từ web-portal/):
 *   npx playwright test -c playwright.fullstack.config.ts --trace off
 *
 * - Tự khởi động backend MỚI (cổng FULLSTACK_API_PORT, mặc định 8001; cổng phải trống, hoặc đặt
 *   FULLSTACK_REUSE_BACKEND=1 để dùng bản đang chạy) và web (build + start, cổng FULLSTACK_WEB_PORT,
 *   mặc định 3100; đang chạy sẵn thì dùng lại).
 *   Lưu ý: web dùng lại phải được build với NEXT_PUBLIC_API_BASE_URL trỏ đúng backend.
 * - Bí mật local (pepper/KEK/JWT/seed Ed25519/mã giám khảo) được SINH NGẪU NHIÊN mỗi lần chạy nếu
 *   chưa đặt biến môi trường — không hard-code. Muốn test đăng nhập Ops trên backend chạy sẵn: đặt
 *   FULLSTACK_JUDGE_CODE trùng JUDGE_OPS_QUICK_LOGIN_CODE của backend đó.
 * - Bằng chứng cho BUGS.md: thêm FULLSTACK_EVIDENCE_DIR=../.claude/plans/phase2-sessions/evidence
 */
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

const WEB_PORT = process.env.FULLSTACK_WEB_PORT ?? "3100";
const API_PORT = process.env.FULLSTACK_API_PORT ?? "8001";
const WEB_BASE = `http://127.0.0.1:${WEB_PORT}`;
const API_BASE = `http://127.0.0.1:${API_PORT}`;

// Sinh một lần ở tiến trình chính; worker kế thừa process.env nên dùng cùng giá trị.
process.env.FULLSTACK_API_BASE_URL ??= API_BASE;
process.env.FULLSTACK_WEB_BASE_URL ??= WEB_BASE;
const JUDGE_CODE = (process.env.FULLSTACK_JUDGE_CODE ??= `e2e-judge-${randomBytes(6).toString("hex")}`);
const b64 = (n: number) => randomBytes(n).toString("base64");
const hex = (n: number) => randomBytes(n).toString("hex");

function inheritedEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (typeof v === "string") env[k] = v;
  return { ...env, ...extra };
}

const backendEnv = inheritedEnv({
  APP_ENV: "local",
  LOG_JSON: "false",
  CORS_ORIGINS: `${WEB_BASE},http://localhost:${WEB_PORT}`,
  SMS_PROVIDER: "fake",
  EMAIL_PROVIDER: "fake",
  SANDBOX_ENABLED: "true",
  JUDGE_OPS_QUICK_LOGIN_CODE: JUDGE_CODE,
  KMS_MASTER_KEK: process.env.KMS_MASTER_KEK ?? b64(32),
  ED25519_POLICY_PRIVATE_KEY: process.env.ED25519_POLICY_PRIVATE_KEY ?? b64(32),
  PEPPER_B2B_PHONE: process.env.PEPPER_B2B_PHONE ?? hex(24),
  PEPPER_MULE_ACCOUNT: process.env.PEPPER_MULE_ACCOUNT ?? hex(24),
  JWT_OPS_SECRET: process.env.JWT_OPS_SECRET ?? hex(32),
});

// Chromium cài sẵn trên máy dev (không chạy `playwright install`).
const LOCAL_CHROMIUM = "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";
const executablePath =
  process.env.FULLSTACK_CHROMIUM ?? (existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined);

export default defineConfig({
  testDir: "./e2e/fullstack",
  outputDir: "./test-results/fullstack",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: WEB_BASE,
    trace: "off",
    screenshot: "off",
    video: "off",
    acceptDownloads: true,
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: "api",
      testMatch: /backend-contract\.spec\.ts/,
      use: { baseURL: API_BASE },
    },
    {
      name: "desktop-1440x900",
      testIgnore: /backend-contract\.spec\.ts/,
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile-390x844",
      testIgnore: /backend-contract\.spec\.ts/,
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: `uv run uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: "../backend",
      url: `${API_BASE}/healthz`,
      env: backendEnv,
      // Backend local đếm giới hạn đăng ký thiết bị trong bộ nhớ (120/giờ/IP) → mặc định khởi động bản
      // mới mỗi lần chạy; FULLSTACK_REUSE_BACKEND=1 để dùng backend đang chạy sẵn.
      reuseExistingServer: process.env.FULLSTACK_REUSE_BACKEND === "1",
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: `npm run build && npx next start -H 127.0.0.1 -p ${WEB_PORT}`,
      url: WEB_BASE,
      env: inheritedEnv({ NEXT_PUBLIC_API_BASE_URL: API_BASE, NEXT_TELEMETRY_DISABLED: "1" }),
      reuseExistingServer: true,
      timeout: 420_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
