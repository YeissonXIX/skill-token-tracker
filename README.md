# Skill Token Tracker

A local profiler that shows where your Claude Code skills spend tokens.

It reads the JSONL transcripts Claude Code writes to `~/.claude/projects` and imports them into
a local SQLite database. Each session is broken into tasks and steps, and every model request is
attributed to the skill, step and tool call that caused it. A dashboard shows the results, with
input, output and cache tokens listed separately. The numbers are reconciled against Claude
Code's own counters, so you can see how precise each figure is.

Everything runs on your machine. Transcripts are opened read-only, the server only listens on
`127.0.0.1`, and nothing is sent over the network.

## Requirements

- Node.js 26 (pinned in `mise.toml`; run `mise install` if you use [mise](https://mise.jdx.dev)).
  The app uses the built-in `node:sqlite` module.
- Claude Code transcripts in `~/.claude/projects`.

## Getting started

```bash
npm install
npm run dev
```

Then open http://127.0.0.1:3000.

When the dev server starts, it imports your existing transcripts and then watches for new ones,
so active sessions update live. You can also trigger a sync from the UI.

### Production build

```bash
npm run build
npm start
```

### One-off import from the CLI

```bash
npm run import
```

This imports all transcripts without starting the server. Imports are incremental: only new
or changed parts of the files are read.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `STT_CLAUDE_PROJECTS_DIR` | `~/.claude/projects` | Where to read transcripts from |
| `STT_DB_PATH` | `./data/skill-token-tracker.db` | SQLite database location |
| `STT_DISABLE_WATCHER` | unset | Set it to turn off the background importer in the server |

## Development

```bash
npm test           # unit tests (Vitest)
npm run typecheck  # TypeScript
```

See `docs/` for the architecture (`architecture.md`), metric definitions (`metrics.md`) and the
observed transcript format (`claude-code-format.md`).

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
