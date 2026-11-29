# Architecture

Skill Token Tracker is a local profiler that measures where Claude Code skills spend tokens.
It reads Claude Code's JSONL transcripts, stores normalized records in SQLite and rebuilds a
derived model per session.

```
~/.claude/projects/**/*.jsonl
        │  (chokidar watcher + periodic scan)
        ▼
Data Collection      src/collection      byte-range tailing, cursors, error recovery
        │ complete lines
        ▼
Provider Adapters    src/providers       line → NormalizedRecord[] (provider-specific)
        │ NormalizedRecord[]
        ▼
Data Persistence     src/persistence     idempotent upserts (natural keys) in SQLite
        │ all records of a changed session
        ▼
Data Processing /    src/core            pure: buildSession(records) → SessionModel
Business Logic                           (dedup, tasks, steps, causal attribution, reconciliation)
        │ SessionModel
        ▼
Data Persistence     src/persistence     replace derived rows of that session (one transaction)
        │
        ▼
Services             src/services        read models (src/services/types.ts)
        │
        ▼
User Interface       src/app, src/components   Next.js 16 App Router + shadcn/ui (Tailwind CSS v4) + Recharts
```

## Rules

- `src/core` is pure TypeScript: no I/O, no Node APIs, no provider-specific fields.
- Adapters never touch the database. The collector never interprets JSON.
- Only `src/persistence` imports `node:sqlite`.
- Server components call services directly; there is no public API except
  `POST /api/sync` (manual sync), `GET /api/status` and
  `POST /api/sessions/[sessionKey]/verify-usage` (runs Claude Code's local `/usage` on a temp copy).
- The ingest worker starts once from `src/instrumentation.ts` (Node runtime only, guarded by a
  `globalThis` singleton). `npm run import` runs a full import from the CLI.
- The server binds to `127.0.0.1`. No telemetry. Source transcripts are opened read-only.
- Database: `./data/skill-token-tracker.db` (override with `STT_DB_PATH`). Transcript root:
  `~/.claude/projects` (override with `STT_CLAUDE_PROJECTS_DIR`).

## Incremental import

1. For each source file: `stat` → compare with `source_files` (inode, size, mtime, parser version).
2. Unchanged → skip. Grown with same inode → read from `byte_offset`. Shrunk, new inode or
   new parser version → re-read from 0 (upserts make it idempotent).
3. Read only complete lines (ending in `\n`); `byte_offset` advances to the end of the last
   complete line, so a partially written line is retried next time.
4. Malformed lines → `import_errors`, then continue.
5. Sessions with new records are rebuilt by `buildSession` in one transaction.
6. A file missing on disk is flagged `missing_on_disk`; its data is kept.

## Folder ownership (for parallel implementation)

| Folder | Owner |
|---|---|
| `src/core/domain`, `src/providers/types.ts`, `src/services/types.ts`, `src/persistence/schema.sql`, `docs/` | Architect (Opus) |
| `src/core/**` (except domain), `src/providers/claude-code/**`, `tests/core/**`, `tests/providers/**`, `tests/fixtures/**` | Core implementer |
| `src/persistence/**` (except schema.sql), `src/collection/**`, `src/instrumentation.ts`, `src/app/api/**`, `scripts/**`, `tests/persistence/**`, `tests/collection/**` | Pipeline implementer |
| `src/app/**` (except api), `src/components/**`, `src/theme/**`, config files at the root | UI implementer |
| `src/services/**` (except types.ts) | Screens implementer (phase 2) |
| `src/verification/**` | Verify Usage: server-only Node I/O that runs the Claude Code CLI on a temp copy of a transcript |
