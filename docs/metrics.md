# Metrics methodology

This document is the source of truth for every number Skill Token Tracker shows.
If code and this document disagree, the code is wrong.

Two independent questions are answered for every token:

1. **How many tokens were processed?** Always the provider-reported `usage` of real
   requests. Never estimated, never redistributed.
2. **Where do they belong?** Attribution, labelled with a precision:
   - **Exact**: assigned by a verifiable identifier (message id, prompt id,
     tool use id, agent id, explicit step marker).
   - **Estimated**: assigned by a documented heuristic (this document).
   - **Unattributed**: real consumption that cannot be assigned to a step or task.

Attributed + unattributed always equals the real consumption.

---

## 1. Token categories

Per request, from Claude Code's `message.usage`:

| Category | Source field |
|---|---|
| Input (uncached) | `input_tokens` |
| Output (includes thinking) | `output_tokens` |
| Cache read | `cache_read_input_tokens` |
| Cache write 5m | `cache_creation.ephemeral_5m_input_tokens` |
| Cache write 1h | `cache_creation.ephemeral_1h_input_tokens` |
| Thinking (subset of output) | `output_tokens_details.thinking_tokens` |

- If `cache_creation` is missing, all of `cache_creation_input_tokens` is counted as 5m.
- **Cache write** = 5m + 1h. **Context tokens** of a request = input + cache read + cache write.
- **Total processed tokens** = input + output + cache read + cache write.
  Thinking is never added (it is already inside output).
- The UI always shows the four categories separately: they have very different prices.
  No cost in USD and no subscription-limit usage are computed.
- `usage.iterations`: when present and non-empty, the request usage is the **sum of its
  iterations** (`usageSource = 'iterations'`); otherwise top-level fields are used. With
  compaction the top level can be 0 while iterations carry the real counts (Anthropic docs).

## 2. Request deduplication

Claude Code writes one JSONL record per content block of a response. All records of a
response share `message.id` and repeat the same `usage`.

- One `ModelRequestRecord` per `(sessionId, message.id)`.
- Usage merge: **maximum per category** across the records (older CLI versions wrote
  partial snapshots with growing `output_tokens`).
- Content blocks are merged in file order: tool uses, step markers and narration from all
  records of the response are kept (dropping earlier records loses tool calls).
- `startedAt` = first record timestamp, `endedAt` = last record timestamp.
- Records with model `<synthetic>` or `isApiErrorMessage` are not requests; they become `api_error` events.
- **Agent tool results** carry `totalTokens`/`usage` of the subagent's **last request only**.
  They are never summed. Subagent consumption comes from the subagent transcript.

### Forks and ownership

`--fork-session` copies earlier records (same uuids and message ids) into a new session
file. A copied message is counted **once**, in its owner session:

- Two sessions share message ids → the **parent** is the session whose main file has a
  provider report (`cost-state`) after its first shared request and before its first
  non-shared request (or end of file). A fork copy never has one there: its first report
  comes after its own new requests. Fallback: earlier file birth time; last fallback:
  lexicographically smaller session id.
- `parentReportAtBranchLine` = the last parent report located **after the parent's last shared
  request** and before its first non-shared request (null if none, e.g. interactive sessions
  that only write the counter at exit). A report between shared requests would leave part of
  the shared usage in the fork's total, so it does not qualify. With null, the fork's
  reconciliation is `unverified`.
- Fork tasks whose requests are all inherited belong to the parent and are not tasks of the fork.
- Chains (fork of a fork) resolve pairwise: a message is owned by the session that has it
  and is not a child of another session that has it.
- In the fork, shared messages are **inherited**: shown in the timeline, excluded from totals.

## 3. Tasks

A task is one user request and everything needed to complete it.

User records are classified by the adapter (`UserTurnKind`). Only `prompt` and
`slash_command` open a task. Tool results, meta records, injected skill content,
local command output, interrupts and compaction summaries never do.

- Main-thread records are assigned to the latest task opened before them (file order).
- Subagent records follow the task of the tool call that spawned the agent.
- A `slash_command` task with zero model requests is dropped (e.g. `/clear`, `/model`).
- **Status**: `interrupted` if an `interrupt` turn occurs in the task; `error` if an
  `api_error` occurs and the last request did not end with `end_turn`; `completed` if the last
  main-thread request ended with `end_turn`; `in_progress` if it is the session's last task and
  the last activity is less than 5 minutes old; otherwise `unknown`.
- **Duration**: sum of `turn_duration` events inside the task (`reported`); otherwise
  last record timestamp − task start (`derived`).
- **Skill used**: union of request `attributionSkill` values and skills loaded in the task.

## 4. Steps

Steps answer "which part of my skill consumed tokens". They are **step occurrences**:
the same step can occur several times, in any order.

### 4.1 Instrumented skills (step markers)

A skill declares steps with markers in its SKILL.md, e.g. `` `[step: verify-branches]` Verify branches ``.
The model writes the marker on its own line when the step starts (see
`docs/instrumenting-skills.md`). Markers are parsed from assistant text blocks with
`^\s*\[step:\s*([a-z0-9][a-z0-9-_.]*)\]\s*$` (case-insensitive, one per line).

**Declared steps** come from the SKILL.md content **injected into the transcript** when the
skill was loaded (`skill_content` turn), so later edits to SKILL.md never change past runs.
`definitionSignature` = sha256 of the ordered `id:name` list; a different signature means a
different skill version. `end` is reserved: it is never a declared step. A declared step's
name is the text after the marker up to the first ` — `, ` – `, ` - `, `:` or `.`, with
markdown emphasis, backticks and list numbering removed (fallback: the id).

Segmentation of a task's main-thread requests, in order:

1. Before the first marker → occurrence `setup`.
2. A request with markers opens a new occurrence:
   - `[step: end]` → `wrap_up`.
   - One or more step ids → `marked`. Several markers in one request form **one combined
     occurrence** ("Count lines + Report date"); its tokens are not split.
3. Requests without markers stay in the current occurrence.
4. Subagent runs belong to the occurrence of the request that spawned them.

Flags (informational, never change token totals):

- `isRepeat`: the step id already occurred earlier in the task.
- `isOutOfOrder`: declared index lower than the highest declared index already executed for that skill.
- `isUndeclared`: id not in the injected SKILL.md (still a valid step, exact).

**Missing markers.** A declared step without any marker is reported as **"No marker"**,
never as "not executed": the model may have done the work without announcing it. Its work,
if any, is inside a neighbouring occurrence. Rule: for consecutive occurrences A → B of
the same skill (or A → end of task), every unmarked declared step U with
`index(A) < index(U) < index(B)` (or `index(U) > index(A)` when A is last) is added to
`A.possibleUnmarkedStepIds`, and A's precision becomes **estimated** with a note.
Unmarked steps declared before the first marked step go to `setup` the same way.
Otherwise marked occurrences are **exact**.

**Nested skills.** `skillName` of an occurrence = `attributionSkill` of the request that
opened it (fallback: the task's last loaded skill). Markers of a skill invoked by another
skill open occurrences of the inner skill; the partition stays linear, so every request
belongs to exactly one occurrence.

### 4.2 Historical / uninstrumented runs

- No markers but some requests have narration (text before tool calls) → each narrated
  request opens an `inferred` occurrence labelled by the narration preview. Precision
  **estimated**. Requests before the first narration → `unsegmented` (unattributed).
- No markers and no narration → one `unsegmented` occurrence, precision **unattributed**.
- Request-level detail is always available underneath.

## 5. Request attribution vs causal attribution

Each step shows two different numbers. They answer different questions and must never be mixed.

**Requests during the step (exact).** Sum of the provider usage of every request made while
the step was active (main thread + its subagents). Answers: *what was spent while this step ran.*

**Tokens caused by the step (estimated).** A tool result added in step 1 is re-read by every
later request. Causal attribution charges those re-reads to the step that added the content.
Ported from claude-code-token-usage (MIT), per session main-thread chain sorted by time:

- `ctx(i)` = context tokens of request i.
- Segment starts: request 0, the first request after a compaction, and any request with
  `ctx(i) < 0.7 × ctx(i−1)` (rewind / reset).
- At a segment start, `added = ctx(i)` → bucket `inherited_context` (if before the task) or
  `context_rebase` (inside the task).
- If i is the first request of a task (and not a segment start): `output(i−1)` →
  `inherited_context`; the whole `delta` (below) → `prompt_and_instructions`.
- Otherwise:
  - `output(i−1)` is replayed as context → charged to the occurrence of request i−1.
  - `delta = ctx(i) − ctx(i−1) − output(i−1)`. If request i−1 called tools, `delta` is split
    among its tool calls in proportion to `max(resultBytes, 1)` and charged to the occurrence
    of request i−1. If it called no tools, `delta` is the new user prompt / injected
    instructions → bucket `prompt_and_instructions` when i is the first request of a task, else
    the occurrence of request i.
  - Negative deltas are kept as negative contributions so the identity below holds.
- An addition made at request k is carried by every later request j of the same segment.
  For a task, the causal tokens of an addition = `added × |{ j in task : j ≥ k, same segment }|`.
  Additions made before the task go to `inherited_context`.
- Output tokens of request i are charged to its own occurrence.
- Subagent requests are charged to the occurrence that spawned them (their context is their own).

Limitation: when a task's first request opens a segment (first task of a session, or after a
compaction), system prompt, tools, CLAUDE.md, the prompt and the injected skill instructions
arrive together and cannot be separated from usage deltas. They form one bucket, shown as
"Context at task start"; nothing is split by guesswork.

**Identity (tested):** for every task, the sum of `causalTokens` over occurrences plus causal
buckets equals the task's total processed main-thread tokens plus its subagent tokens.

## 6. Session reconciliation

Claude Code makes requests that never appear as transcript records (Haiku titling, prompt
suggestions, compaction summaries, classifiers). Its `cost-state` counter (per model,
cumulative) includes them and the session's subagents.

- `transcript` = owned requests of the session (main + subagents), per model and category.
- Snapshots are read in file order. Verified behaviour: `--resume` appends to the same file
  and restores the counter (cumulative); `--fork-session` starts the counter from the parent's value.

| Status | Rule | Reported total |
|---|---|---|
| `verified` | Snapshots monotonic and last snapshot ≥ transcript in every category | last snapshot |
| `fork_adjusted` | Fork with parent found | last snapshot − parent's last snapshot positioned before the end of the shared records |
| `reconstructed` | A snapshot decreases (counter reset) | sum of the last snapshot of each monotonic run (estimated) |
| `unverified` | Reported < transcript in some category, or fork parent not found | transcript only; UI warns |
| `floor` | No snapshot | transcript only; lower bound |

`auxiliary = max(0, reported − transcript)` per model and category: **Unattributed** at
session level, never distributed to tasks. Session total = transcript + auxiliary.
The interactive `/resume` path was not verified experimentally; it is covered by the same
consistency rules, so any inconsistency surfaces as `unverified`.

### 6.1 Verify Usage

The "Verify Usage" button (primary action in the session page header) runs Claude Code's own `/usage`
command and compares it with the tracker, per model for input, output, cache read and cache write. The
result feeds the "Claude Code reported tokens" card (6.2); there is no separate per-model breakdown in the UI.

- Mechanism: the session's main transcript (and its subagent directory) is copied to a temp
  config dir and `claude --bare -p "/usage" --resume <id> --output-format json` runs there with
  `CLAUDE_CONFIG_DIR` pointing at the copy. Resume appends to the copy only; the original is never
  passed or modified and `~/.claude` is never written.
- Safety: API-key and OAuth env vars are removed, and the result is rejected unless
  `local_command == "usage"`, `num_turns == 0`, `duration_api_ms == 0` and `is_error == false`
  (proof that no model request happened).
- Semantics: `/usage` prints Claude Code's in-memory counters, restored on resume from the LAST
  `cost-state` record. It is not an independent API measurement: it is Claude Code's own reading
  of the same data, so it validates the tracker's import of the provider report.
- Compared values: Claude Code, tracker provider report (raw last snapshot, not fork-adjusted,
  because /usage includes the parent's usage in forks) and tracker transcript. Delta = tracker -
  Claude Code; percent = delta / Claude Code * 100 (0% when both are 0, "n/a" when Claude Code is 0).
- Verdict: `match` if the provider report equals Claude Code in every model and category and the
  model sets are equal; `mismatch` otherwise; `no_report` if Claude Code returns no models or only
  zeros (a running session usually has no cost-state yet; not a mismatch). Transcript gaps are
  auxiliary requests and, for forks, the parent's usage.

### 6.2 Claude Code reported tokens (card)

The session page shows a card next to "Total tokens" with the `/usage` total (sum of input, output,
cache read and cache write over all models) from the last Verify Usage run in the browser (not persisted,
never re-run on render). Before a run, or when the verdict is `no_report` or the reported total is 0, it shows
"Not verified" (gray), never 0.

- `difference = tracked - reported`, `tracked` = session total = transcript + auxiliary (the session Total tokens card,
  with the split as its sub-value). Comparing the transcript alone would
  count auxiliary requests (titling, suggestions, compaction) as a divergence.
- `agreement = clamp(1 - |tracked - reported| / reported, 0, 1) * 100`.
- Green (`success`): difference is exactly 0 tokens (shown as 100%). Yellow (`warning`): 99% <= agreement < 100%.
  Red (`danger`): agreement < 99%. Gray (`neutral`): unavailable.
- A non-zero difference is never displayed as 100%: the value is floored to 2 decimals and capped at 99.99%.

## 7. Durations and counts

- **Request duration** = `endedAt − sentAt` when the matching `api-request` record exists;
  otherwise not shown.
- **Tool duration** = tool result timestamp − tool call timestamp.
- **Session duration** = sum of task durations (active time); the wall-clock span is shown separately.
- **Model requests** = deduplicated requests (main + subagents). **Tool calls** = tool_use blocks.
- `requestsWithoutUsage` = `api-request` records with no response (failed or interrupted
  requests). Their consumption, if any, is only visible through `auxiliary`.
