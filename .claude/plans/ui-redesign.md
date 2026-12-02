# Plan: ui-redesign — kill the "AI slop" look of web-portal

- **Owner / planner:** Opus (tech lead, main session) — writes plan, DESIGN.md, prompts; verifies in browser.
- **Implementers:** Sonnet subagents (one per task, parallel within a wave, disjoint `owns`).
- **Log reader:** Haiku subagent — runs lint / typecheck / test / build, reads the logs, reports a short triage.
- **Branch:** `claude/ui-design-improvement-892cdc` (this worktree). Agents share this worktree, do **not** switch branch, do **not** commit — tech lead commits after verification, on user approval.
- **Design source of truth:** [`web-portal/DESIGN.md`](../../web-portal/DESIGN.md) ("Calm Ledger").
- **Progress:** [`ui-redesign/PROGRESS.md`](ui-redesign/PROGRESS.md) — updated at the end of every session/wave.

## Goal
Same features, same API calls, same routes — new visual system that reads as a calm, trustworthy financial
safety tool instead of a generated landing page. Measurable: 0 banned patterns (hex literals, raw palette,
extrabold, rounded-2xl/3xl, duotone, icon tiles) in in-scope files; tests/lint/typecheck/build green;
desktop 1280px + mobile 375px reviewed by tech lead.

## Out of scope
- Backend, `contracts/**`, android-app.
- Dead components only referenced by tests: `v0-blocks/contract-audit-panel.tsx`, `family-guardian-card.tsx`,
  `family-pairing-drawer.tsx`, `bottom-nav.tsx`, `sandbox/judge-sandbox-sheet.tsx`, `craft/native-sheet.tsx`
  → follow-up: delete or re-wire (separate decision).
- New features or copy rewrites that change meaning.

## Tasks
| ID | Wave | Model | Task | owns |
|---|---|---|---|---|
| T00 | 0 | Sonnet | Foundation: tokens, type scale, primitives | `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/{button,badge,alert,input,card,tabs}.tsx` |
| T01 | 1 | Sonnet | Borrower shell + home (idle/stream/error) | `src/features/borrower/borrower-shell.tsx`, `src/components/craft/journey-rail.tsx`, `src/features/audit/audit-workbench.tsx`, `src/features/audit/sse-timeline.tsx`, `src/components/craft/file-dropzone-pro.tsx`, `src/app/page.tsx` |
| T02 | 1 | Sonnet | Verdict receipt + voice drawer | `src/features/audit/verdict-receipt-card.tsx`, `src/components/craft/comparison-bars.tsx`, `src/components/craft/number-ticker.tsx`, `src/components/v0-blocks/voice-terms-drawer.tsx` |
| T03 | 1 | Sonnet | Shield 24h + Guardian + onboarding/interception | `src/features/shield/shield-workbench.tsx`, `src/features/guardian/guardian-workbench.tsx`, `src/app/shield/page.tsx`, `src/app/guardian/page.tsx`, `src/components/craft/otp-code-boxes.tsx`, `src/components/v0-blocks/shield-interception-modal.tsx`, `src/components/v0-blocks/onboarding-sheet.tsx` |
| T04 | 1 | Sonnet | Triage 60 phút | `src/features/triage/triage-workbench.tsx`, `src/app/triage/page.tsx`, `src/components/craft/bank-command-picker.tsx` |
| T05 | 1 | Sonnet | Fraud Ops Studio (dark B2B) | `src/features/ops/ops-studio.tsx`, `src/app/workspace/page.tsx`, `src/components/v0-blocks/{campaign-clusters-table,mule-network-flow,simo-copilot-sheet}.tsx`, `src/components/v0-blocks/__tests__/b2b-ops.test.tsx` |
| T06 | 1 | Sonnet | Demo portal + Developers + Sandbox split | `src/features/demo/demo-portal.tsx`, `src/app/demo/page.tsx`, `src/app/developers/page.tsx`, `src/app/sandbox-split/page.tsx`, `src/components/v0-blocks/scalar-openapi-viewer.tsx` |
| T07 | 2 | Sonnet | Design-guard test (regression lock) | `src/test/design-guard.test.ts` |
| H01 | 2 | Haiku | Run all checks, read logs, triage | read-only; writes logs to scratchpad |
| V01 | 2 | Opus | Browser review desktop + mobile, fix list → Sonnet round 2 | – |

`src/components/v0-blocks/__tests__/b2c-flows.test.tsx` is shared by T01–T03 (copy assertions). Rule: no task edits it in wave 1; if a copy change breaks it, the task keeps the old string or reports it under "Cần quyết định"; tech lead fixes the test after the wave.

## Wave order
- **W0:** T00 (everything depends on tokens + primitives).
- **W1:** T01–T06 in parallel (disjoint owns). Agents may run `tsc`, `eslint <files>`, `vitest run` but **never `next build`** (shared `.next`).
- **W2:** T07 + H01 → V01 (Opus in browser) → fix round(s) via Sonnet on the same owns.

## Shared rules for every implementer prompt
1. Read `CLAUDE.md` and `web-portal/DESIGN.md` first.
2. Edit only files in `owns`. Do not touch `package.json`, lockfile, other tasks' files, `.claude/**`, `contracts/**`.
3. Do not switch branch, do not commit, do not run `next build`, do not start dev servers.
4. Zero behaviour change: same props, handlers, hooks, store selectors, API calls, `data-testid`s, exported names.
5. Verify: `npx tsc --noEmit`, `npx eslint <owned files>`, `npx vitest run`, banned-pattern grep on owned files.
6. Report with the CLAUDE.md §8 format.
