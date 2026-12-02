/**
 * Design guard: fails when banned patterns from web-portal/DESIGN.md come back.
 *
 * Scope (relative to web-portal/):
 *   src/app/**\/*.tsx, src/features/**\/*.tsx,
 *   src/components/craft/{comparison-bars,number-ticker,bank-command-picker,otp-code-boxes,file-dropzone-pro,journey-rail}.tsx
 *   src/components/v0-blocks/{voice-terms-drawer,shield-interception-modal,onboarding-sheet,
 *     campaign-clusters-table,mule-network-flow,simo-copilot-sheet,scalar-openapi-viewer}.tsx
 *
 * Colour-like hex rule (avoids false positives such as href="#family" or "#1"):
 *   - `[#`                              arbitrary Tailwind value, e.g. bg-[#0B4F4A]
 *   - quoted literal "#abc" / '#abcd' / `#abcdef` / "#abcdef12" (exactly 3, 4, 6 or 8 hex digits)
 *   - any `#` followed by exactly 6 or 8 hex digits and a word boundary (className / style strings)
 * Allow-list: lines containing `themeColor:`; any `var(--token)` text is stripped before matching.
 */
import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walk(full, out);
    } else if (entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx")) {
      out.push(full);
    }
  }
  return out;
}

const CRAFT = [
  "comparison-bars",
  "number-ticker",
  "bank-command-picker",
  "otp-code-boxes",
  "file-dropzone-pro",
  "journey-rail",
];
const V0 = [
  "voice-terms-drawer",
  "shield-interception-modal",
  "onboarding-sheet",
  "campaign-clusters-table",
  "mule-network-flow",
  "simo-copilot-sheet",
  "scalar-openapi-viewer",
];

const FILES: string[] = [
  ...walk(path.join(ROOT, "src/app")),
  ...walk(path.join(ROOT, "src/features")),
  ...CRAFT.map((n) => path.join(ROOT, "src/components/craft", `${n}.tsx`)),
  ...V0.map((n) => path.join(ROOT, "src/components/v0-blocks", `${n}.tsx`)),
].filter((f) => fs.existsSync(f));

const PALETTES =
  "slate|zinc|gray|neutral|stone|emerald|red|rose|amber|orange|yellow|green|teal|cyan|sky|blue|indigo|violet|purple";
const UTILS = "bg|text|border|ring|from|to|via|fill|stroke|divide|outline|accent";

function scan(rules: RegExp[]): string[] {
  const hits: string[] = [];
  for (const file of FILES) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((raw, i) => {
      if (raw.includes("themeColor:")) return;
      const line = raw.replace(/var\(--[A-Za-z0-9-]+(?:\s*,[^)]*)?\)/g, "");
      for (const re of rules) {
        if (re.test(line)) hits.push(`${rel}:${i + 1}: ${re.source}`);
      }
    });
  }
  return hits;
}

function expectNone(hits: string[]) {
  expect(hits, `\n${hits.join("\n")}\n`).toEqual([]);
}

describe("design guard (web-portal/DESIGN.md)", () => {
  it("scans a non-empty file set", () => {
    expect(FILES.length).toBeGreaterThan(10);
  });

  it("DESIGN.md §2 tokens only", () => {
    expectNone(
      scan([
        /\[#/,
        /(["'`])#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\1/,
        /#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/,
        /rgba?\(/,
        new RegExp(`\\b(${UTILS})-(${PALETTES})-[0-9]{2,3}`),
      ]),
    );
  });

  it("DESIGN.md §3 weights", () => {
    // `text-display|title|heading|figure` were renamed to `type-*`: `cn` treats unknown `text-*` as a
    // colour and silently drops it when merged with `text-danger` etc. (V01 finding F0).
    expectNone(
      scan([
        /font-(bold|extrabold|black)/,
        /text-\[1[01]px\]/,
        /uppercase tracking/,
        /\btext-(display|title|heading|figure)\b/,
      ])
    );
  });

  it("DESIGN.md §4 radius", () => {
    expectNone(scan([/rounded-(2xl|3xl)/, /rounded-\[/, /surface-paper/]));
  });

  it("DESIGN.md §5 icons", () => {
    expectNone(
      scan([
        /weight="duotone"/,
        /tabler/,
        /from\s+["']@tabler\/icons-react["']/,
        /from\s+["']lucide-react["']/,
      ]),
    );
  });

  it("DESIGN.md §8 motion", () => {
    expectNone(scan([/whileHover/, /whileTap/]));
  });
});

describe("WCAG 1.4.11 non-text contrast", () => {
  const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
  const lum = (hex: string) => {
    const c = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const token = (block: RegExp, name: string) => {
    const m = css.match(block);
    const v = m?.[0].match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`));
    if (!v) throw new Error(`missing --${name}`);
    return v[1];
  };

  it("WCAG 1.4.11: viền input (light) >= 3:1 so với nền card", () => {
    const b = /:root \{[\s\S]*?\n\}/;
    expect(ratio(token(b, "input"), token(b, "card"))).toBeGreaterThanOrEqual(3);
  });
  it("WCAG 1.4.11: viền input (.ops-dark) >= 3:1 so với nền card", () => {
    const b = /\.ops-dark,\s*\.dark \{[\s\S]*?\n\}/;
    expect(ratio(token(b, "input"), token(b, "card"))).toBeGreaterThanOrEqual(3);
  });
});
