# VayShield Web — Design System ("Calm Ledger")

> Source of truth for every UI change in `web-portal/`. Written by the tech lead (Opus).
> Implementers: read this whole file before touching a component. If something here conflicts with
> an older comment in the code ("Warm Tactile Paper", "Phosphor Duotone", "Origin UI"…), **this file wins**.

## 0. Why this exists — what made the old UI look like AI slop
| Symptom (measured 2026-12-02) | Rule that replaces it |
|---|---|
| 485 hard-coded hex colours (`bg-[#0B4F4A]`, `text-[#C83E2B]`…) in `features/` + raw `slate-*/emerald-*/red-*` in `v0-blocks/` → two visual systems | §2 Colour: **tokens only** |
| 90× `font-extrabold`, 11px text, ALL-CAPS tracking-wider eyebrows | §3 Type: weights 400/500/600, min 12px, sentence case |
| 73× `rounded-2xl/3xl`, soft shadows on every box | §4 Shape: radius 8/10/12, borders not shadows |
| Tinted square "icon tiles" + duotone icons on every card, 3 icon libraries | §5 Icons: inline, Phosphor regular, no tiles |
| Card inside card inside card, 3-column card grids everywhere | §6 Layout: one surface level, lists + dividers |
| "1. / 2. / 3." numbered marketing cards, badge-pill rows, Title Case Vietnamese, self-praising copy ("0 giây", "WCAG AAA") | §7 Copy |
| Hover lift (`whileHover y:-2`), spring pills | §8 Motion |
| Hand-rolled `<button className="inline-flex h-10 …">` everywhere | §9 Use `components/ui/*` |

The product is a **safety tool for stressed borrowers** (often on a cheap Android phone, often older or less tech-savvy) and a **fraud-ops console for banks**. It must feel like a bank statement or a public-service form: calm, plain, legible, trustworthy. Not a landing page.

## 1. Principles
1. **The tool is the hero.** The first screen shows the input, not a pitch.
2. **One accent.** Brand green appears only on: primary button, active nav, links, focus ring. Everything else is ink on paper.
3. **Colour means risk.** `danger` / `caution` / `safe` are reserved for verdicts and risk states. Never decoration.
4. **Hierarchy through type and space, not boxes.** If you are about to add a border or background to group something, try spacing + a heading first.
5. **Plain Vietnamese.** Short sentences, sentence case, no jargon (SSE, HSM, XIRR, NAPAS) in borrower-facing copy unless explained.

## 2. Colour — tokens only
All colours come from CSS variables in `src/app/globals.css`, exposed as Tailwind classes.

**Banned in `.tsx`:** `#xxxxxx` literals, `bg-[#…]`, `text-[#…]`, `border-[#…]`, `rgb(…)`, and raw palette classes (`slate-*`, `zinc-*`, `gray-*`, `emerald-*`, `red-*`, `amber-*`, `teal-*`, `green-*`, `blue-*`…). Exception: SVG/chart libraries that require a string — pass `var(--token)`.

| Role | Class | Use |
|---|---|---|
| Page | `bg-background` | page canvas |
| Surface | `bg-card` + `border` | the one card level |
| Sunken | `bg-muted` | input fill, table header, code |
| Ink | `text-foreground` | body text |
| Secondary ink | `text-muted-foreground` | help text, meta |
| Hairline | `border-border` | dividers, card borders |
| Accent | `bg-primary text-primary-foreground`, `text-primary` | primary CTA, links, active nav |
| Accent soft | `bg-accent text-accent-foreground` | selected row / active tab bg (sparingly) |
| Danger | `text-danger bg-danger-soft border-danger-border` | scam / illegal / emergency |
| Caution | `text-caution bg-caution-soft border-caution-border` | suspicious, needs checking |
| Safe | `text-safe bg-safe-soft border-safe-border` | legal / protected |

Status surfaces use the **soft bg + 1px status border** or a **4px left border** (`border-l-4 border-l-danger`). Never fill a large area with a saturated status colour; the only solid status fill allowed is a `destructive` emergency button.

B2B Ops (`/workspace`) wraps its root in `.ops-dark`; the same token classes then resolve to the dark palette. Do not write dark colours by hand.

## 3. Typography
Font: Be Vietnam Pro (sans), JetBrains Mono (mono — **only** hashes, IDs, code, log lines; money uses sans + `tabular-nums`).

| Token class (defined in globals.css) | Size / line | Weight | Use |
|---|---|---|---|
| `type-display` | 28/36 → `sm:` 34/42, tracking -0.02em | 600 | one per page (H1) |
| `type-title` | 20/28 | 600 | section heading (H2) |
| `type-heading` | 16/24 | 600 | card / group heading (H3) |
| `text-base` | 16/26 | 400 | borrower body copy |
| `text-sm` | 14/20 | 400/500 | secondary copy, ops body |
| `text-xs` | 12/16 | 500 | meta, table headers, badges — **minimum size** |
| `type-figure` | 40/44 → `sm:` 48/52, tabular-nums | 600 | the single key number (APR, amount) |

Named `type-*` (not `text-*`) so `cn` does not merge them away with colour classes.

Rules: weights **400, 500, 600 only** (`font-bold`/`font-extrabold`/`font-black` banned). No `text-[11px]`/`text-[10px]`. No `uppercase tracking-wider` eyebrows — use `text-xs font-medium text-muted-foreground`. Max line length for prose `max-w-prose` (≈65ch).

## 4. Shape, borders, elevation
- `--radius: 0.625rem` (10px). Controls (`button`, `input`, `tabs`) → `rounded-md` (8px). Cards → `rounded-lg` (10px). Sheets/dialogs → `rounded-xl` (14px). `rounded-full` only for avatars, status dots, badges.
- **Banned:** `rounded-2xl`, `rounded-3xl`, arbitrary `rounded-[…]`.
- Cards: `rounded-lg border bg-card` — **no shadow**. Shadows only on floating layers (popover, dropdown, sheet, dialog, toast): `shadow-lg`.
- `.surface-paper` is removed; use `rounded-lg border bg-card`.

## 5. Icons
- Feature code imports icons **only from `@phosphor-icons/react`**, weight `regular` (or `bold` at ≤14px). `duotone` and `fill` are banned except `fill` for a single status glyph (e.g. verdict check/warning).
- Size 16 (inline text-sm), 20 (buttons, nav). Icons sit inline with text; **no tinted square/circle tile behind an icon** (`size-10 rounded-xl bg-… flex items-center justify-center` pattern is banned).
- `lucide-react` stays only inside `components/ui/*` primitives. Do not add `@tabler/icons-react` usages.
- Max one decorative icon per heading; list rows don't each need an icon.

## 6. Layout & spacing
- Spacing scale (Tailwind): 1, 2, 3, 4, 6, 8, 12, 16. Section gap `space-y-8` (mobile) / `space-y-10` (desktop). Inside a card `p-4 sm:p-6`, internal gaps `space-y-4`.
- **One surface level.** Never put a bordered/filled box inside a card. Inside a card, group with headings, `divide-y`, or `<dl>` rows.
- Prefer **lists over card grids**: a set of 3 choices is a `divide-y` list of rows (title + one-line description + chevron), not three boxes.
- Containers: borrower `max-w-5xl`, ops full-width with `max-w-[1440px]`.
- Mobile first: design 360px wide first. Touch targets ≥ 44px (`h-11`). Page gutter `px-4`. No horizontal scroll.
- Desktop borrower layout: main column + 288px right rail (journey). Rail is a plain list, not a stack of cards.

## 7. Copy (Vietnamese)
- **Sentence case:** "Kiểm tra hợp đồng vay", not "Kiểm Tra Hợp Đồng Vay". Proper nouns stay capitalised (VayShield, Khiên 24h is a product name → keep "Khiên 24h").
- No numbering prefixes on choices ("1. Tôi sắp vay tiền" → "Tôi sắp vay tiền").
- No self-praise or tech in UI chrome: remove "0 giây", "WCAG AAA", "Phosphor", "SSE", "chạy thật qua động cơ toán học", "Origin UI", etc.
- Button labels: verb + object, ≤ 4 words where possible ("Kiểm tra hợp đồng", "Bật Khiên 24h", "Gọi ngân hàng").
- Don't change: API field names, strings that come from the backend (`*_vi` fields), `aria-label`s that tests query (if you must change copy a test queries, update the test in the same task).

## 8. Motion
- Allowed: opacity/colour transitions ≤ 200ms, height auto-animate for expanding lists, progress/stream step reveals.
- Banned: hover lift/scale (`whileHover`, `whileTap` scale), spring `layoutId` nav pills, bouncing, pulsing glows, `animate-pulse` on non-loading elements.
- Respect `prefers-reduced-motion` (motion components: `useReducedMotion`).

## 9. Components — use the primitives
Use `@/components/ui/*` before writing markup:
- `Button` — variants `default` (primary), `outline`, `secondary`, `ghost`, `destructive`, `link`; sizes `sm` (h-8), `default` (h-10), `lg` (h-11, mobile primary). Full-width primary on mobile: `className="w-full sm:w-auto"`.
- `Input`, `Label`, `Switch`, `Select`, `Tabs` (segmented control), `Badge` (variants `secondary`, `outline`, `danger`, `caution`, `safe`), `Alert` (variants `default`, `danger`, `caution`, `safe`), `Card`, `Separator`, `Table`, `Sheet`/`Drawer`, `Skeleton`.
- `cn` import: use `@/lib/utils`.
- Links styled as buttons: `buttonVariants({ variant, size })` on `<Link>`.

## 10. Page blueprints
**Borrower shell** — 56px top bar: small brand mark + "VayShield" (600) · desktop nav = plain text links with 2px bottom underline on active (no pill) · right: ghost "Dành cho tổ chức" menu + settings icon button. Mobile bottom nav: 3 items, icon 20 + label 12, active = `text-primary` + 2px top bar; height 64 incl. safe-area padding.

**Home (/)** — H1 `type-display` "Kiểm tra hợp đồng vay trước khi ký" + one-sentence lead. Directly under: a slim danger link row "Đã lỡ chuyển tiền? Mở cấp cứu 60 phút →" (`border-l-4 border-l-danger bg-danger-soft`). Then the tool card: `Tabs` (Ảnh hợp đồng | Nhập số tiền) + ghost "Dùng giọng nói" button. Then "Chưa có hợp đồng? Thử một ví dụ" as a `divide-y` list inside one card (badge · title · metric · chevron). Then one muted line linking to Khiên 24h for people who already received money.

**Verdict** — one card: status strip (4px left border + Badge + one-line verdict) → `type-figure` APR with label → plain explanation paragraph → `<dl>` key facts (Thực nhận, Phải trả, Kỳ hạn, Phí) as rows → comparison bars → actions row (primary + outline). No nested boxes.

**Shield / Guardian / Triage** — same skeleton: H1 + lead, a single primary action, supporting detail in lists. Triage is the only place a solid `destructive` button is allowed (call bank / lock account).

**Ops studio (dark)** — Linear-style density: 14px body, 12px table headers (muted, not uppercase), 1px borders, KPI row as a single bordered strip with dividers (not 4 separate cards), tables via `components/ui/table`.

## 11. Definition of done for any UI task
- [ ] `grep` for banned patterns in owned files returns nothing (see §2–§5, §8).
- [ ] `npx tsc --noEmit` and `npm run lint` clean for owned files; `npx vitest run` passes.
- [ ] Looks right at 375px and 1280px (tech lead verifies in browser).
- [ ] No behaviour change: same handlers, same API calls, same store usage, same routes.
