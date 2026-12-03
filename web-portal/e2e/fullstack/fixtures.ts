/**
 * Fixture dùng chung cho smoke full-stack THẬT (T05): KHÔNG có `page.route` giả lập backend.
 *
 * `monitor` gắn listener vào MỌI trang của context và thu:
 *   console error/warning · pageerror · response >= 400 · request failed · cảnh báo hydration ·
 *   tràn ngang (scrollWidth > viewport) · lệch contract (request/response JSON tới backend).
 * Cuối mỗi test: ghi `monitor.json` vào outputDir + đính kèm report; nếu đặt `FULLSTACK_EVIDENCE_DIR`
 * thì ghi thêm bản tóm tắt `.log` (≤ 15 KB) vào thư mục đó để làm bằng chứng cho BUGS.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test as base, expect, type BrowserContext, type Page, type Request, type Response } from "@playwright/test";
import { errorsOnly, validateJsonRequest, validateJsonResponse, type Json } from "./contract";

export const API_BASE = process.env.FULLSTACK_API_BASE_URL ?? `http://127.0.0.1:${process.env.FULLSTACK_API_PORT ?? "8001"}`;
export const SAMPLES_DIR = path.resolve(__dirname, "../../public/sandbox-samples");

export type IssueKind =
  | "console-error"
  | "console-warning"
  | "pageerror"
  | "http"
  | "requestfailed"
  | "hydration"
  | "overflow"
  | "contract"
  | "timing";

export interface Issue {
  kind: IssueKind;
  detail: string;
  at: number; // ms kể từ lúc bắt đầu test
}

const HYDRATION_RE = /hydrat|did not match|server rendered html|minified react error #(418|423|425)/i;

function shortUrl(u: string): string {
  try {
    const url = new URL(u);
    return `${url.host}${url.pathname}${url.search ? "?…" : ""}`;
  } catch {
    return u.slice(0, 120);
  }
}

export class Monitor {
  readonly issues: Issue[] = [];
  readonly apiCalls: { method: string; path: string; status: number; ms: number }[] = [];
  readonly notes: string[] = [];
  private readonly t0 = Date.now();
  private readonly pending: Promise<void>[] = [];
  private readonly reqStart = new Map<Request, number>();

  private readonly onPage = (p: Page) => this.attach(p);

  constructor(private readonly context: BrowserContext) {
    for (const p of context.pages()) this.attach(p);
    context.on("page", this.onPage);
  }

  /** Gỡ listener khỏi context (context dùng chung giữa các test trong 1 worker). */
  dispose(): void {
    this.context.off("page", this.onPage);
  }

  private now(): number {
    return Date.now() - this.t0;
  }

  add(kind: IssueKind, detail: string): void {
    this.issues.push({ kind, detail: detail.slice(0, 600), at: this.now() });
  }

  note(line: string): void {
    this.notes.push(`[+${this.now()}ms] ${line}`);
  }

  attach(page: Page): void {
    page.on("console", (msg) => {
      const type = msg.type();
      if (type !== "error" && type !== "warning") return;
      const text = msg.text();
      if (HYDRATION_RE.test(text)) this.add("hydration", text);
      this.add(type === "error" ? "console-error" : "console-warning", `${text} @ ${shortUrl(msg.location().url)}`);
    });
    page.on("pageerror", (e) => {
      if (HYDRATION_RE.test(e.message)) this.add("hydration", e.message);
      this.add("pageerror", `${e.name}: ${e.message}`);
    });
    page.on("request", (r) => {
      this.reqStart.set(r, Date.now());
      if (!r.url().startsWith(API_BASE) || r.method() === "OPTIONS") return;
      const ct = r.headers()["content-type"] ?? "";
      if (!ct.includes("application/json")) return;
      const raw = r.postData();
      if (!raw) return;
      try {
        const body = JSON.parse(raw) as Json;
        const pathname = new URL(r.url()).pathname;
        for (const p of errorsOnly(validateJsonRequest(r.method(), pathname, body))) {
          this.add("contract", `REQUEST ${r.method()} ${pathname}: ${p.path} ${p.message}`);
        }
      } catch (e) {
        this.add("contract", `REQUEST ${r.method()} ${shortUrl(r.url())}: body không phải JSON (${String(e)})`);
      }
    });
    page.on("requestfailed", (r) => {
      this.add("requestfailed", `${r.method()} ${shortUrl(r.url())} → ${r.failure()?.errorText ?? "?"}`);
    });
    page.on("response", (res) => {
      this.pending.push(this.onResponse(res));
    });
  }

  private async onResponse(res: Response): Promise<void> {
    const req = res.request();
    const url = res.url();
    const status = res.status();
    if (status >= 400) this.add("http", `${status} ${req.method()} ${shortUrl(url)}`);
    if (!url.startsWith(API_BASE) || req.method() === "OPTIONS") return;
    const pathname = new URL(url).pathname;
    const started = this.reqStart.get(req) ?? Date.now();
    this.apiCalls.push({ method: req.method(), path: pathname, status, ms: Date.now() - started });
    const ct = res.headers()["content-type"] ?? "";
    if (!ct.includes("application/json")) return;
    try {
      const body = (await res.json()) as Json;
      for (const p of errorsOnly(validateJsonResponse(req.method(), pathname, status, body))) {
        this.add("contract", `RESPONSE ${status} ${req.method()} ${pathname}: ${p.path} ${p.message}`);
      }
    } catch {
      // body đã bị huỷ (điều hướng) — bỏ qua
    }
  }

  /** Đo tràn ngang so với viewport cấu hình (mobile emulation tự nới layout viewport nên không dùng innerWidth). */
  async checkOverflow(page: Page, label: string): Promise<number> {
    const vw = page.viewportSize()?.width ?? 0;
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > vw) this.add("overflow", `${label}: scrollWidth ${sw}px > viewport ${vw}px`);
    return sw - vw;
  }

  async settle(): Promise<void> {
    await Promise.allSettled(this.pending.splice(0));
  }

  of(...kinds: IssueKind[]): Issue[] {
    return this.issues.filter((i) => kinds.includes(i.kind));
  }

  summary(): string {
    const lines = [
      ...this.notes,
      ...this.issues.map((i) => `[+${i.at}ms] ${i.kind.toUpperCase()} ${i.detail}`),
      ...this.apiCalls.map((c) => `API ${c.status} ${c.method} ${c.path} (${c.ms}ms)`),
    ];
    return lines.join("\n");
  }
}

function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70)
    .toLowerCase();
}

/**
 * Context DÙNG CHUNG trong 1 worker (mỗi project 1 worker): giữ nguyên danh tính thiết bị trong
 * IndexedDB để không đăng ký thiết bị mới ở MỖI test — web hiện luôn đăng ký không kèm PoW (xem B14)
 * nên backend chỉ cho 10 thiết bị mới/giờ/IP. Mỗi test vẫn mở trang mới và xoá localStorage /
 * sessionStorage (trạng thái Khiên, ghép đôi, onboarding) trước khi chạy.
 */
export const test = base.extend<{ monitor: Monitor }, { sharedContext: BrowserContext }>({
  sharedContext: [
    async ({ browser }, provide, workerInfo) => {
      const u = workerInfo.project.use;
      const ctx = await browser.newContext({
        viewport: u.viewport,
        isMobile: u.isMobile,
        hasTouch: u.hasTouch,
        baseURL: u.baseURL,
        acceptDownloads: true,
      });
      await provide(ctx);
      await ctx.close();
    },
    { scope: "worker" },
  ],
  context: async ({ sharedContext }, provide) => {
    await provide(sharedContext);
  },
  page: async ({ context }, provide) => {
    for (const old of context.pages()) await old.close();
    const page = await context.newPage();
    await page.goto("/favicon.ico");
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await provide(page);
    await page.close();
  },
  monitor: async ({ context, page }, provide, testInfo) => {
    void page;
    const monitor = new Monitor(context);
    await provide(monitor);
    await monitor.settle();
    monitor.dispose();
    const json = JSON.stringify({ issues: monitor.issues, apiCalls: monitor.apiCalls, notes: monitor.notes }, null, 2);
    writeFileSync(testInfo.outputPath("monitor.json"), json);
    await testInfo.attach("monitor.json", { body: json, contentType: "application/json" });
    const dir = process.env.FULLSTACK_EVIDENCE_DIR;
    // Test bị skip (vd. B14 burst chỉ chạy khi bật riêng) không ghi đè bằng chứng của lượt chạy trước.
    if (dir && testInfo.status !== "skipped") {
      mkdirSync(dir, { recursive: true });
      const text = `# ${testInfo.titlePath.join(" › ")}\n# status=${testInfo.status} project=${testInfo.project.name}\n${monitor.summary()}`;
      writeFileSync(path.join(dir, `${testInfo.project.name}--${slug(testInfo.title)}.log`), text.slice(0, 15_000));
    }
  },
});

/**
 * Chờ response API; nếu hết giờ mà backend đã trả 429 cho /devices/register (giới hạn 10 thiết bị
 * mới/giờ/IP khi không có PoW — EC-DB25, đếm trong bộ nhớ backend local; web luôn rơi vào nhánh này
 * vì B14) thì SKIP kèm lý do thay vì báo lỗi khác. Khắc phục: khởi động lại backend local.
 */
export async function waitApi(
  page: Page,
  monitor: Monitor,
  predicate: (r: Response) => boolean,
  timeout = 20_000,
): Promise<Response> {
  try {
    return await page.waitForResponse(predicate, { timeout });
  } catch (e) {
    await monitor.settle();
    const throttled = monitor.of("http").some((i) => i.detail.startsWith("429") && i.detail.includes("/devices/register"));
    test.skip(throttled, "ENV: backend local đã chạm giới hạn đăng ký thiết bị/giờ/IP (EC-DB25) — khởi động lại backend");
    throw e;
  }
}

/** Ảnh bằng chứng (JPEG, chỉ viewport) — chỉ ghi khi đặt FULLSTACK_EVIDENCE_DIR để giữ < 300 KB/file. */
export async function evidenceShot(page: Page, name: string, fullPage = false): Promise<void> {
  const dir = process.env.FULLSTACK_EVIDENCE_DIR;
  const info = test.info();
  const file = dir ? path.join(dir, `${info.project.name}--${slug(name)}.jpg`) : info.outputPath(`${slug(name)}.jpg`);
  if (dir) mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: file, type: "jpeg", quality: 55, fullPage });
}

export function isMobileProject(): boolean {
  return test.info().project.name.startsWith("mobile");
}

export { expect };
