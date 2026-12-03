/**
 * Bộ kiểm hợp đồng tối giản cho smoke full-stack (T05).
 *
 * - Đọc thẳng `contracts/openapi.yaml` và `contracts/sse-events.schema.json` (nguồn sự thật, KHÔNG đọc
 *   bản `/openapi.json` do backend tự sinh — tránh kiểm vòng tròn).
 * - Validator JSON Schema thu gọn: `$ref`, `type` (kể cả mảng type), `anyOf`/`oneOf`/`allOf`, `enum`,
 *   `const`, `required`, `properties`, `additionalProperties`, `items`, `minimum`/`maximum`,
 *   `minLength`/`maxLength`, `maxItems`/`minItems`, `pattern`, `format: uuid`.
 * - Response không khai `additionalProperties: false` → field lạ chỉ ghi nhận dạng `info`, không tính lỗi.
 *
 * Phụ thuộc `yaml` (đi kèm @scalar/api-reference-react — dependency trực tiếp của web-portal).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Schema = { [k: string]: Json };

export interface SchemaProblem {
  path: string;
  message: string;
  severity: "error" | "info";
}

const CONTRACTS_DIR = path.resolve(__dirname, "../../../contracts");

let openapiCache: Schema | null = null;
let sseCache: Schema | null = null;

export function loadOpenApi(): Schema {
  if (!openapiCache) {
    openapiCache = parseYaml(readFileSync(path.join(CONTRACTS_DIR, "openapi.yaml"), "utf8")) as Schema;
  }
  return openapiCache;
}

export function loadSseSchema(): Schema {
  if (!sseCache) {
    sseCache = JSON.parse(readFileSync(path.join(CONTRACTS_DIR, "sse-events.schema.json"), "utf8")) as Schema;
  }
  return sseCache;
}

function isObject(v: Json | undefined): v is { [k: string]: Json } {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function resolveRef(root: Schema, ref: string): Schema {
  if (!ref.startsWith("#/")) throw new Error(`Không hỗ trợ $ref ngoài tài liệu: ${ref}`);
  let cur: Json = root;
  for (const raw of ref.slice(2).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isObject(cur)) throw new Error(`$ref hỏng: ${ref}`);
    cur = cur[key];
  }
  if (!isObject(cur)) throw new Error(`$ref không trỏ tới schema: ${ref}`);
  return cur;
}

function typeOf(v: Json): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function typeMatches(expected: string, v: Json): boolean {
  const actual = typeOf(v);
  if (expected === "number") return actual === "number" || actual === "integer";
  return expected === actual;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Trả về danh sách vấn đề; rỗng (không tính `info`) = hợp lệ. */
export function validate(root: Schema, schema: Schema, value: Json, at = "$"): SchemaProblem[] {
  const out: SchemaProblem[] = [];
  const err = (message: string) => out.push({ path: at, message, severity: "error" });

  if (typeof schema.$ref === "string") {
    return validate(root, resolveRef(root, schema.$ref), value, at);
  }
  if (Array.isArray(schema.allOf)) {
    for (const s of schema.allOf) if (isObject(s)) out.push(...validate(root, s, value, at));
  }
  for (const key of ["anyOf", "oneOf"] as const) {
    const branches = schema[key];
    if (Array.isArray(branches)) {
      const results = branches.filter(isObject).map((s) => validate(root, s, value, at));
      const passing = results.filter((r) => r.every((p) => p.severity !== "error"));
      if (passing.length === 0) {
        const best = results.sort((a, b) => a.length - b.length)[0] ?? [];
        err(`không khớp nhánh nào của ${key} (gần nhất: ${best.map((p) => `${p.path} ${p.message}`).join("; ")})`);
      } else if (key === "oneOf" && passing.length > 1 && !branches.some((b) => isObject(b) && "const" in b)) {
        // oneOf nhiều nhánh khớp chỉ là cảnh báo nhẹ (schema sinh từ Pydantic hay chồng lấp kiểu number)
        out.push({ path: at, message: `oneOf khớp ${passing.length} nhánh`, severity: "info" });
      } else {
        out.push(...passing[0].filter((p) => p.severity === "info"));
      }
    }
  }
  if ("const" in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) {
    err(`phải bằng ${JSON.stringify(schema.const)}, nhận ${JSON.stringify(value)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    err(`giá trị ${JSON.stringify(value)} không thuộc enum [${schema.enum.join(", ")}]`);
  }
  const t = schema.type;
  if (typeof t === "string" || Array.isArray(t)) {
    const types = (Array.isArray(t) ? t : [t]).map(String);
    if (!types.some((x) => typeMatches(x, value))) {
      err(`kiểu ${typeOf(value)} ≠ ${types.join("|")}`);
      return out;
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) err(`${value} < minimum ${schema.minimum}`);
    if (typeof schema.maximum === "number" && value > schema.maximum) err(`${value} > maximum ${schema.maximum}`);
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) err(`độ dài < ${schema.minLength}`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) err(`độ dài > ${schema.maxLength}`);
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) {
      err(`không khớp pattern ${schema.pattern}`);
    }
    if (schema.format === "uuid" && !UUID_RE.test(value)) err("không phải uuid");
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) err(`ít hơn ${schema.minItems} phần tử`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) err(`nhiều hơn ${schema.maxItems} phần tử`);
    if (isObject(schema.items)) {
      const items = schema.items;
      value.forEach((v, i) => out.push(...validate(root, items, v, `${at}[${i}]`)));
    }
  }
  if (isObject(value)) {
    const props = isObject(schema.properties) ? schema.properties : {};
    if (Array.isArray(schema.required)) {
      for (const r of schema.required) {
        if (typeof r === "string" && !(r in value)) err(`thiếu field bắt buộc "${r}"`);
      }
    }
    for (const [k, v] of Object.entries(value)) {
      const sub = props[k];
      if (isObject(sub)) {
        out.push(...validate(root, sub, v, `${at}.${k}`));
      } else if (schema.additionalProperties === false) {
        err(`field lạ "${k}" (additionalProperties: false)`);
      } else if (isObject(schema.additionalProperties)) {
        out.push(...validate(root, schema.additionalProperties, v, `${at}.${k}`));
      } else if (isObject(schema.properties)) {
        out.push({ path: `${at}.${k}`, message: "field không khai trong contract", severity: "info" });
      }
    }
  }
  return out;
}

export interface OperationMatch {
  template: string;
  method: string;
  operation: Schema;
}

/** Ghép URL thật (vd `/api/v1/audits/<uuid>/recalculate`) với path template trong contract. */
export function findOperation(method: string, pathname: string): OperationMatch | null {
  const api = loadOpenApi();
  const paths = isObject(api.paths) ? api.paths : {};
  for (const [template, item] of Object.entries(paths)) {
    const re = new RegExp(`^${template.replace(/\{[^}]+\}/g, "[^/]+")}$`);
    if (!re.test(pathname) || !isObject(item)) continue;
    const op = item[method.toLowerCase()];
    if (isObject(op)) return { template, method: method.toUpperCase(), operation: op };
  }
  return null;
}

function contentSchema(content: Json | undefined, mime: string): Schema | null {
  if (!isObject(content)) return null;
  const entry = content[mime];
  if (!isObject(entry) || !isObject(entry.schema)) return null;
  return entry.schema;
}

/** Kiểm body JSON của response theo status đã khai; status không khai = lỗi hợp đồng. */
export function validateJsonResponse(
  method: string,
  pathname: string,
  status: number,
  body: Json,
): SchemaProblem[] {
  const match = findOperation(method, pathname);
  if (!match) return [{ path: "$", message: `${method} ${pathname} không có trong contract`, severity: "error" }];
  const responses = isObject(match.operation.responses) ? match.operation.responses : {};
  const resp = responses[String(status)];
  if (!isObject(resp)) {
    return [
      {
        path: "$",
        message: `status ${status} không được khai trong contract cho ${match.method} ${match.template} (có: ${Object.keys(responses).join(",")})`,
        severity: "error",
      },
    ];
  }
  const schema = contentSchema(resp.content, "application/json");
  if (!schema) return [];
  return validate(loadOpenApi(), schema, body);
}

/** Kiểm body JSON của request (client → backend) — nơi contract khai `additionalProperties: false`. */
export function validateJsonRequest(method: string, pathname: string, body: Json): SchemaProblem[] {
  const match = findOperation(method, pathname);
  if (!match) return [{ path: "$", message: `${method} ${pathname} không có trong contract`, severity: "error" }];
  const rb = match.operation.requestBody;
  const schema = isObject(rb) ? contentSchema(rb.content, "application/json") : null;
  if (!schema) return [];
  return validate(loadOpenApi(), schema, body);
}

export interface SseFrame {
  event: string;
  data: Json;
}

/** Tách khung SSE (`event:` + `data:`), bỏ dòng comment `:`. */
export function parseSse(text: string): SseFrame[] {
  const frames: SseFrame[] = [];
  for (const block of text.replace(/\r\n/g, "\n").split("\n\n")) {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) continue;
    frames.push({ event, data: JSON.parse(dataLines.join("\n")) as Json });
  }
  return frames;
}

/** Kiểm từng khung theo `ContractAuditStream` + thứ tự `x-phase-order` + `audit.error` là event cuối. */
export function validateAuditStream(frames: SseFrame[]): SchemaProblem[] {
  const root = loadSseSchema();
  const defs = isObject(root.$defs) ? root.$defs : {};
  const streamSchema = defs.ContractAuditStream;
  const order = (Array.isArray(root["x-phase-order"]) ? root["x-phase-order"] : []).map(String);
  const out: SchemaProblem[] = [];
  if (!isObject(streamSchema)) return [{ path: "$", message: "thiếu $defs.ContractAuditStream", severity: "error" }];
  frames.forEach((f, i) => {
    out.push(...validate(root, streamSchema, { event: f.event, data: f.data }, `frame[${i}](${f.event})`));
  });
  const phases = frames.map((f) => f.event).filter((e) => e !== "ping");
  const errIdx = phases.indexOf("audit.error");
  if (errIdx >= 0 && errIdx !== phases.length - 1) {
    out.push({ path: "$", message: "audit.error không phải event cuối", severity: "error" });
  }
  const main = phases.filter((e) => e !== "audit.error");
  main.forEach((e, i) => {
    if (order[i] !== e) out.push({ path: "$", message: `pha #${i + 1} là ${e}, kỳ vọng ${order[i]}`, severity: "error" });
  });
  const last = phases[phases.length - 1];
  if (last !== "audit.error" && last !== order[order.length - 1]) {
    out.push({ path: "$", message: `luồng không kết thúc bằng pha cuối/audit.error (cuối: ${last ?? "rỗng"})`, severity: "error" });
  }
  return out;
}

export function sseTransport(): { headers: Record<string, string>; firstEventMs: number; fullStreamMs: number; pingS: number } {
  const t = loadSseSchema()["x-transport"];
  const obj = isObject(t) ? t : {};
  const headers = isObject(obj.required_headers) ? obj.required_headers : {};
  return {
    headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, String(v)])),
    firstEventMs: Number(obj.first_event_sla_ms ?? 200),
    fullStreamMs: Number(obj.full_stream_sla_ms ?? 3500),
    pingS: Number(obj.keepalive_interval_s ?? 2.5),
  };
}

export function errorsOnly(problems: SchemaProblem[]): SchemaProblem[] {
  return problems.filter((p) => p.severity === "error");
}

export type { Json };
