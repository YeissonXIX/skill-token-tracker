-- Skill Token Tracker schema, version 1.
-- Normalized tables hold adapter output (idempotent upserts on natural keys).
-- Derived tables are fully rebuilt per session by the session builder (core).
-- Token columns follow TokenUsage: input, output, cache_read, cache_write_5m, cache_write_1h, thinking.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Collection state
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS source_files (
  file_key        TEXT PRIMARY KEY,            -- path relative to provider root
  provider        TEXT NOT NULL,
  absolute_path   TEXT NOT NULL,
  session_id      TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('main', 'subagent')),
  agent_id        TEXT,
  inode           INTEGER,
  size_bytes      INTEGER NOT NULL DEFAULT 0,
  mtime_ms        INTEGER NOT NULL DEFAULT 0,
  birthtime_ms    INTEGER,
  byte_offset     INTEGER NOT NULL DEFAULT 0, -- end of the last complete line processed
  line_count      INTEGER NOT NULL DEFAULT 0,
  parser_version  TEXT NOT NULL,
  missing_on_disk INTEGER NOT NULL DEFAULT 0, -- file deleted by cleanup; data is kept
  last_scanned_at TEXT,
  last_error      TEXT
);

CREATE TABLE IF NOT EXISTS import_errors (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  file_key    TEXT NOT NULL,
  line        INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  UNIQUE (file_key, line)
);

-- ---------------------------------------------------------------------------
-- Normalized records
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS session_meta (
  session_id   TEXT PRIMARY KEY,
  provider     TEXT NOT NULL,
  title        TEXT,
  title_source TEXT,                          -- 'custom' | 'ai'
  cwd          TEXT,
  git_branch   TEXT,
  cli_version  TEXT,
  updated_line INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_turns (
  session_id        TEXT NOT NULL,
  uuid              TEXT NOT NULL,
  provider          TEXT NOT NULL,
  prompt_id         TEXT,
  agent_id          TEXT,
  at                TEXT NOT NULL,
  file_key          TEXT NOT NULL,
  line              INTEGER NOT NULL,
  turn_kind         TEXT NOT NULL,
  text_preview      TEXT,
  command_name      TEXT,
  skill_name        TEXT,
  skill_source_tool_use_id TEXT,
  declared_steps_json TEXT,                   -- DeclaredStep[]
  definition_signature TEXT,
  PRIMARY KEY (session_id, uuid)
);

CREATE TABLE IF NOT EXISTS model_requests (
  session_id      TEXT NOT NULL,
  message_id      TEXT NOT NULL,
  provider        TEXT NOT NULL,
  request_id      TEXT,
  request_ref     TEXT,
  agent_id        TEXT,
  started_at      TEXT NOT NULL,
  ended_at        TEXT NOT NULL,
  sent_at         TEXT,
  file_key        TEXT NOT NULL,
  line            INTEGER NOT NULL,             -- line of the first record of the response
  model           TEXT NOT NULL,
  input_tokens          INTEGER NOT NULL,
  output_tokens         INTEGER NOT NULL,
  cache_read_tokens     INTEGER NOT NULL,
  cache_write_5m_tokens INTEGER NOT NULL,
  cache_write_1h_tokens INTEGER NOT NULL,
  thinking_tokens       INTEGER NOT NULL,
  usage_source    TEXT NOT NULL,
  stop_reason     TEXT,
  skill_name      TEXT,
  step_markers_json TEXT NOT NULL DEFAULT '[]',
  narration_preview TEXT,
  tool_use_ids_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (session_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_model_requests_message ON model_requests (message_id);

CREATE TABLE IF NOT EXISTS tool_calls (
  session_id   TEXT NOT NULL,
  tool_use_id  TEXT NOT NULL,
  provider     TEXT NOT NULL,
  message_id   TEXT NOT NULL,
  agent_id     TEXT,
  name         TEXT NOT NULL,
  label        TEXT,
  at           TEXT NOT NULL,
  result_at    TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',
  result_bytes INTEGER,
  spawned_agent_id TEXT,
  PRIMARY KEY (session_id, tool_use_id)
);

CREATE TABLE IF NOT EXISTS agent_runs (
  session_id         TEXT NOT NULL,
  agent_id           TEXT NOT NULL,
  provider           TEXT NOT NULL,
  parent_tool_use_id TEXT,
  agent_type         TEXT,
  description        TEXT,
  model              TEXT,
  depth              INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (session_id, agent_id)
);

CREATE TABLE IF NOT EXISTS requests_sent (
  session_id  TEXT NOT NULL,
  request_ref TEXT NOT NULL,
  provider    TEXT NOT NULL,
  agent_id    TEXT,
  at          TEXT NOT NULL,
  model       TEXT,
  PRIMARY KEY (session_id, request_ref)
);

CREATE TABLE IF NOT EXISTS session_events (
  session_id  TEXT NOT NULL,
  file_key    TEXT NOT NULL,
  line        INTEGER NOT NULL,
  provider    TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('turn_duration', 'compaction', 'api_error')),
  at          TEXT NOT NULL,
  payload_json TEXT NOT NULL,                 -- kind-specific fields
  PRIMARY KEY (session_id, file_key, line)
);

CREATE TABLE IF NOT EXISTS provider_reports (
  session_id  TEXT NOT NULL,
  file_key    TEXT NOT NULL,
  line        INTEGER NOT NULL,
  provider    TEXT NOT NULL,
  by_model_json TEXT NOT NULL,                -- Record<model, TokenUsage>
  PRIMARY KEY (session_id, file_key, line)
);

-- ---------------------------------------------------------------------------
-- Derived (rebuilt per session from the tables above)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sessions (
  session_key        TEXT PRIMARY KEY,        -- provider:sessionId
  provider           TEXT NOT NULL,
  session_id         TEXT NOT NULL UNIQUE,
  title              TEXT NOT NULL,
  title_source       TEXT NOT NULL,
  project_path       TEXT,
  project_name       TEXT,
  git_branch         TEXT,
  cli_version        TEXT,
  first_activity_at  TEXT NOT NULL,
  last_activity_at   TEXT NOT NULL,
  duration_ms        INTEGER NOT NULL,
  forked_from_session_id TEXT,
  inherited_message_count INTEGER NOT NULL DEFAULT 0,
  models_json        TEXT NOT NULL,
  primary_model      TEXT,                     -- model with most total processed tokens
  task_count         INTEGER NOT NULL,
  model_request_count INTEGER NOT NULL,
  tool_call_count    INTEGER NOT NULL,
  requests_without_usage INTEGER NOT NULL,
  input_tokens          INTEGER NOT NULL,
  output_tokens         INTEGER NOT NULL,
  cache_read_tokens     INTEGER NOT NULL,
  cache_write_5m_tokens INTEGER NOT NULL,
  cache_write_1h_tokens INTEGER NOT NULL,
  thinking_tokens       INTEGER NOT NULL,
  total_tokens          INTEGER NOT NULL,      -- transcript total processed
  auxiliary_tokens      INTEGER NOT NULL,      -- unattributed, from reconciliation
  reconciliation_status TEXT NOT NULL,
  reconciliation_json   TEXT NOT NULL,         -- ReconciliationModel
  built_at           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_last_activity ON sessions (last_activity_at);
CREATE INDEX IF NOT EXISTS idx_sessions_total_tokens ON sessions (total_tokens);

CREATE TABLE IF NOT EXISTS tasks (
  task_id         TEXT PRIMARY KEY,           -- sessionKey:ordinal
  session_key     TEXT NOT NULL REFERENCES sessions (session_key) ON DELETE CASCADE,
  ordinal         INTEGER NOT NULL,
  prompt_id       TEXT,
  kind            TEXT NOT NULL,
  title           TEXT NOT NULL,
  started_at      TEXT NOT NULL,
  ended_at        TEXT NOT NULL,
  duration_ms     INTEGER NOT NULL,
  duration_source TEXT NOT NULL,
  status          TEXT NOT NULL,
  models_json     TEXT NOT NULL,
  skill_names_json TEXT NOT NULL,
  segmentation    TEXT NOT NULL,
  model_request_count INTEGER NOT NULL,
  tool_call_count INTEGER NOT NULL,
  agent_run_count INTEGER NOT NULL,
  input_tokens          INTEGER NOT NULL,
  output_tokens         INTEGER NOT NULL,
  cache_read_tokens     INTEGER NOT NULL,
  cache_write_5m_tokens INTEGER NOT NULL,
  cache_write_1h_tokens INTEGER NOT NULL,
  thinking_tokens       INTEGER NOT NULL,
  total_tokens          INTEGER NOT NULL,
  detail_json     TEXT NOT NULL               -- TaskModel minus top-level columns (steps, buckets, definitions, usageByModel)
);
CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks (session_key, ordinal);
