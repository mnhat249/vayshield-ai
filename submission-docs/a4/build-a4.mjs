// Xuất tờ A4 hướng dẫn sử dụng (PDF 1 trang) từ huong-dan-su-dung.html.
//
//   cd web-portal && npm ci          # 1 lần: cần qrcode + playwright có sẵn trong web-portal
//   node submission-docs/a4/build-a4.mjs \
//     --web https://vayshield.vercel.app \
//     --api https://vayshield-api.onrender.com \
//     --code ABCD-EFGH-JKLM-NPQR \
//     --vip <giá trị SANDBOX_VIP_CODE trên Render> \
//     --team "Đội ..." --contact "email/sđt" \
//     [--out submission-docs/a4/VayShield-Huong-dan-su-dung.pdf]
//
// --vip: in "VIP link" {web}/demo?vip=<mã> (làn JUDGE_VIP) và QR trỏ tới link đó. Web đọc mã rồi xoá khỏi URL.
// Thiếu tham số => giữ chỗ trống dạng [ ... ] để thấy rõ còn phải điền.
// Script tự kiểm: PDF phải đúng 1 trang (yêu cầu "tối đa 1 trang A4"), quá 1 trang => exit 1.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const requireWeb = createRequire(resolve(root, "web-portal/package.json"));
const QRCode = requireWeb("qrcode");
const { chromium } = requireWeb("playwright");

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key?.startsWith("--") || argv[i + 1] === undefined) {
      throw new Error(`Tham số sai gần "${key}". Xem đầu file build-a4.mjs.`);
    }
    out[key.slice(2)] = argv[i + 1];
  }
  return out;
}

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const trimSlash = (s) => s.replace(/\/+$/g, "");

const a = args(process.argv.slice(2));
const web = a.web ? trimSlash(a.web) : null;
const api = a.api ? trimSlash(a.api) : null;
for (const [name, url] of [["--web", web], ["--api", api]]) {
  if (url && !/^https:\/\/[^\s]+$/.test(url)) throw new Error(`${name} phải là link https://`);
}

const vip = a.vip?.trim() || null;
if (vip && (vip.length > 64 || !/^[A-Za-z0-9._~-]+$/.test(vip))) {
  // maxLength 64 theo contracts/openapi.yaml; chỉ ký tự an toàn URL để in/gõ tay không sai
  throw new Error("--vip tối đa 64 ký tự, chỉ chữ/số và . _ ~ - (gợi ý: openssl rand -hex 8)");
}
const demoUrl = web ? `${web}/demo` : null;
const vipUrl = demoUrl && vip ? `${demoUrl}?vip=${vip}` : null;

const values = {
  WEB_URL: web ?? "[ link web — điền sau khi deploy ]",
  API_URL: api ?? "[ link backend ]",
  JUDGE_CODE: a.code ?? "[ mã giám khảo ]",
  VIP_URL: vipUrl ?? `${demoUrl ?? "[ link web — điền sau khi deploy ]/demo"}?vip=${vip ?? "[ mã VIP ]"}`,
  TEAM: a.team ?? "[ Tên đội ]",
  CONTACT: a.contact ?? "[ email / số điện thoại của đội ]",
};

let qrBlock = "";
if (web) {
  const dataUrl = await QRCode.toDataURL(vipUrl ?? demoUrl, { margin: 1, width: 360, errorCorrectionLevel: "M" });
  qrBlock = `<div class="qr"><img src="${dataUrl}" alt="QR tới trang kịch bản chấm">Quét để mở trên điện thoại</div>`;
}

let html = readFileSync(resolve(here, "huong-dan-su-dung.html"), "utf8");
for (const [key, value] of Object.entries(values)) {
  html = html.replaceAll(`{{${key}}}`, escapeHtml(value));
}
html = html.replace("{{QR_BLOCK}}", qrBlock);
if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error("Còn ô {{...}} chưa điền trong mẫu");

const out = resolve(root, a.out ?? "submission-docs/a4/VayShield-Huong-dan-su-dung.pdf");
const filledHtml = out.replace(/\.pdf$/i, ".html");
writeFileSync(filledHtml, html);

// CHROMIUM_PATH (tuỳ chọn): dùng Chrome/Chromium có sẵn thay vì bản Playwright tải về.
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
);
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(filledHtml).href, { waitUntil: "load" });
  const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  writeFileSync(out, pdf);
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  console.log(`Đã ghi ${out} (${pages} trang)`);
  if (pages !== 1) {
    console.error("LỖI: tờ hướng dẫn phải đúng 1 trang A4 — rút gọn nội dung.");
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
