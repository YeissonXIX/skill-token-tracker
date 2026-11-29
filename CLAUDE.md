# Skill Token Tracker

Local profiler that measures and optimizes token consumption of Claude Code skills.

Read before changing code:
- `docs/architecture.md` — layers, data flow, folder ownership.
- `docs/metrics.md` — source of truth for every metric. Metric accuracy beats features and looks.
- `docs/claude-code-format.md` — observed JSONL format.
- Contracts: `src/core/domain/types.ts`, `src/providers/types.ts`, `src/services/types.ts`, `src/persistence/schema.sql`.
  Do not change them; report the problem instead.

## Rules

- Everything in English: code, names, files, UI text.
- TypeScript strict. No `any`. No unused abstractions.
- UI: shadcn/ui components (Tailwind CSS v4) only; no other component libraries. Charts: Recharts.
- Dark mode only. Colors, typography and spacing come from design tokens in `src/theme/`
  (exposed as CSS variables and mapped to Tailwind in `src/globals.css`). No hardcoded colors in components.
- Never invent data, never distribute tokens arbitrarily, never count a request twice.
- Privacy: everything stays local. No telemetry, no network calls. Never write to `~/.claude`.
  Do not store full prompts, tool outputs, thinking or response text.
- Server binds to 127.0.0.1.
- Tests: Vitest. Fixtures must be synthetic (no real user data).

## Commands

- `npm run dev` — dev server on http://127.0.0.1:3000
- `npm test` — unit tests
- `npm run typecheck`
- `npm run import` — full import from ~/.claude/projects
