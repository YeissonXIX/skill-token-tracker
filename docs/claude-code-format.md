# Claude Code transcript format (observed)

Claude Code documents the transcript location but **not** its schema ("internal to Claude
Code and changes between versions"). Everything below was observed in CLI 2.1.311–2.1.332.
The adapter must ignore unknown record types and unknown fields, and never throw.

## Files

```
~/.claude/projects/<project-dir>/<sessionId>.jsonl                       main transcript
~/.claude/projects/<project-dir>/<sessionId>/subagents/agent-<agentId>.jsonl
~/.claude/projects/<project-dir>/<sessionId>/subagents/agent-<agentId>.meta.json
```

- `<project-dir>` is the cwd with `/` replaced by `-`. Do not decode it; use the `cwd` field
  of records for the project path, and its basename as project name.
- Files are append-only while a session is active. The last line may be incomplete.
- Claude Code deletes transcripts older than `cleanupPeriodDays` (default 30). The database
  must keep data for files that disappeared.

`agent-<id>.meta.json`:
```json
{ "agentType": "web-fetch", "isBuiltIn": true, "description": "…", "toolUseId": "toolu_…",
  "spawnDepth": 1, "model": "claude-haiku-5-5", "finished": true }
```

## Common fields

`type`, `uuid`, `parentUuid`, `sessionId`, `timestamp`, `cwd`, `gitBranch`, `version`,
`isSidechain`, `agentId` (subagent records), `promptId` (user records).

## Record types used

| `type` | Use |
|---|---|
| `assistant` | Model response content blocks (one record per block) |
| `user` | Prompts, tool results, meta, local commands, interrupts, compaction summary |
| `api-request` | Request sent: `id` (= assistant `requestRef`), `timestamp`, `params.model`, `querySource` |
| `system` | `subtype`: `turn_duration` (`durationMs`), `compact_boundary` (`compactMetadata.trigger/preTokens/postTokens`), `api_error`, others ignored |
| `cost-state` | Cumulative provider counters: `modelUsage[model].{inputTokens, outputTokens, thinkingTokens, cacheReadInputTokens, cacheCreationInputTokens, cacheCreationEphemeral5mInputTokens, cacheCreationEphemeral1hInputTokens}` |
| `ai-title` | `aiTitle` |
| `custom-title` | `customTitle` (takes precedence over ai-title) |

All other types (`attachment`, `api-request-blob`, `file-history-*`, `queue-operation`,
`atis-latch`, `last-prompt`, `mode`, `session-owner`, `data-flow-*`, …) are ignored.

## Assistant records

```json
{ "type": "assistant", "uuid": "…", "requestId": "req_…", "requestRef": "<api-request id>",
  "apiBlockIndex": 1, "attributionSkill": "create-pr",
  "message": { "id": "msg_…", "model": "claude-sonnet-5-5", "stop_reason": "tool_use",
    "content": [ { "type": "tool_use", "id": "toolu_…", "name": "Bash",
                   "input": { "command": "git status", "description": "Show working tree status" } } ],
    "usage": { "input_tokens": 2, "output_tokens": 525, "cache_read_input_tokens": 19774,
      "cache_creation_input_tokens": 25358,
      "cache_creation": { "ephemeral_5m_input_tokens": 0, "ephemeral_1h_input_tokens": 25358 },
      "output_tokens_details": { "thinking_tokens": 312 },
      "iterations": [ { "type": "message", "input_tokens": 2, "output_tokens": 525, "…": "…" } ] } } }
```

- Same `message.id` across 1–7 records (one per content block); identical usage.
- Content block types: `thinking`, `text`, `tool_use`.
- Tool label field per tool: Bash → `description` (fallback `command`), Read/Write/Edit →
  `file_path`, Grep/Glob → `pattern`, WebFetch → `url`, Agent/Task → `description`
  (fallback `subagent_type`), Skill → `skill`. Truncate to 200 chars.

## User record classification (in this order)

| Condition | `UserTurnKind` |
|---|---|
| `toolUseResult` present, or content is only `tool_result` blocks | `tool_result` |
| `isCompactSummary: true` | `compact_summary` |
| `isMeta: true` and text starts with `Base directory for this skill:` | `skill_content` |
| `isMeta: true` | `meta` |
| text starts with `<local-command-stdout>`, `<local-command-stderr>` or `<local-command-caveat>` | `local_output` |
| text starts with `[Request interrupted` | `interrupt` |
| text contains `<command-name>/…</command-name>` | `slash_command` (name from the tag, args from `<command-args>`) |
| anything else | `prompt` |

- Text = string content, or the concatenation of `text` blocks.
- `textPreview`: strip `<ide_opened_file>…</ide_opened_file>`, `<ide_selection>…</ide_selection>`,
  `<system-reminder>…</system-reminder>`, `<pasted_content …>…</pasted_content …>` (replace with
  "[pasted]"), collapse whitespace, keep 120 chars. Never store full prompt text.
- Newer versions also carry `origin.kind: "human"`; it may be used as confirmation, not as
  the only signal (older records lack it).

### Skill content

`skill_content` text starts with `Base directory for this skill: <dir>` followed by the
SKILL.md body (arguments substituted, so the text varies between runs).

- Skill name: `sourceToolUseID` → the `Skill` tool call `input.skill`; otherwise the
  `commandName` of the preceding `slash_command` turn in the same prompt.
- Declared steps: every line containing `` `[step: <id>]` `` (backticks optional); name = rest of
  the line after the marker with markdown emphasis and leading list numbering removed.
- Store only declared steps and their signature, never the body.

### Tool results

`content[].tool_result.tool_use_id`, `is_error` → status `error`; `toolUseResult.interrupted`
→ `interrupted`. `toolUseResult.agentId` (Agent tool) → `spawnedAgentId`. `resultBytes` =
UTF-8 byte length of the `tool_result` content (stringified when it is an array).

## Subagent linkage

Subagent assistant/user records have `isSidechain: true` and `agentId`, and `sessionId` equals
the parent session. Link a run to its parent tool call through `meta.json.toolUseId`
(fallback: the parent tool result's `toolUseResult.agentId`). Nested subagents
(`spawnDepth > 1`) reference a tool use in another subagent transcript.
Older CLI versions may write sidechain records inline in the main file: treat any record
with `isSidechain: true` and `agentId` as subagent, whatever the file.

## Experiments (2026-11-29, Haiku, headless)

| Scenario | Observation |
|---|---|
| `--resume <id>` | Same file appended; `cost-state` cumulative across processes; same `startTime` |
| `--fork-session` | New file; earlier records copied with the same uuid/message ids and the new sessionId; its `cost-state` includes the parent's usage |
| `-p` single prompt | `cost-state` equals transcript exactly; interactive sessions add a Haiku titling request (~1.2k input) |
| Step markers | `[step: id]` lines land in text blocks of the request that runs the step; no extra requests |
