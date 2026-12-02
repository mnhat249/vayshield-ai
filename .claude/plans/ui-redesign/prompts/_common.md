<context>
Repo: VayShield AI monorepo. Worktree root: C:/Users/ACER/Downloads/momo/.claude/worktrees/ui-design-improvement-892cdc
Web app: web-portal/ (Next.js 15, React 19, Tailwind v4, shadcn-on-base-ui primitives in src/components/ui, Phosphor icons).
Problem: the UI looks AI-generated ("AI slop"): hard-coded hex colours, two clashing palettes, extrabold everywhere,
rounded-2xl/3xl soft cards nested in cards, tinted icon tiles, duotone icons, numbered marketing cards, Title Case copy.
The tech lead (Opus) wrote the new design system in web-portal/DESIGN.md ("Calm Ledger"). You implement ONE task of it.
Other Sonnet agents are editing OTHER files in the same worktree at the same time.
</context>

<hard_rules>
1. First read CLAUDE.md (root) and web-portal/DESIGN.md completely. DESIGN.md wins over old code comments.
2. Edit ONLY files listed in <owns>. Need something outside? Stop and list it under "Cần quyết định" in your report.
3. Do NOT switch branch, commit, push, run `next build`, run `npm install`, or start a dev server.
4. ZERO behaviour change: keep every prop, exported name, handler, hook call, store selector, API call, route,
   data-testid, role and aria-label. Only markup/classes/copy-presentation change. Strings coming from the backend
   (`*_vi` fields) are rendered as-is.
5. Do not edit src/components/v0-blocks/__tests__/b2c-flows.test.tsx. If tests query a visible string you want to
   shorten, keep that string (tests are listed in the file; grep them before changing copy).
6. Import `cn` from "@/lib/utils". Use primitives from "@/components/ui/*" (Button, buttonVariants, Badge, Alert,
   Input, Label, Tabs, Card, Separator, Table, Sheet, Drawer, Switch, Select, Skeleton) instead of hand-rolled markup.
7. Delete stale design-marketing comments ("Warm Tactile Paper", "Phosphor Duotone", "Origin UI", "WCAG AAA" …)
   in files you touch; keep comments that explain logic.
</hard_rules>

<banned_patterns>
Run this from web-portal/ on YOUR owned files before reporting; it must print nothing:
  grep -nE '#[0-9A-Fa-f]{3,8}\b|\[#|rgba?\(|\b(bg|text|border|ring|from|to|via|fill|stroke|divide|outline|accent)-(slate|zinc|gray|neutral|stone|emerald|red|rose|amber|orange|yellow|green|teal|cyan|sky|blue|indigo|violet|purple)-[0-9]{2,3}|font-(bold|extrabold|black)|rounded-(2xl|3xl)|rounded-\[|text-\[1[01]px\]|weight="duotone"|whileHover|whileTap|surface-paper|uppercase tracking|tabler' <files>
(Exception: inside SVG/Recharts/xyflow props you may use "var(--token)" strings.)
Also check by eye: no tinted square/circle behind an icon; no bordered/filled box inside a card.
</banned_patterns>

<verify>
cd web-portal
npx tsc --noEmit                      # must be clean (if another agent's file errors, say so, don't fix it)
npx eslint <your owned files>         # clean
npx vitest run                        # all pass (report count)
banned-pattern grep above             # empty
</verify>

<report_format>
## Kết quả <ID>
- File đã sửa: ...
- Lệnh đã chạy + kết quả thật (tsc / eslint / vitest pass-fail + số test / grep): ...
- Thay đổi thiết kế chính (3–6 gạch đầu dòng, theo DESIGN.md §): ...
- Copy đã đổi (cũ → mới, chỉ những câu đáng kể): ...
- Case CHƯA kiểm / rủi ro: ...
- Cần quyết định: ...
</report_format>
