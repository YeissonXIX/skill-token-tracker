import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ClaudeModelUsage } from '@/core/attribution/usage-verification';

export interface ClaudeUsageInput {
  sessionId: string;
  mainFilePath: string;
  /** Directory with the session's subagent transcripts, or null. */
  subagentDir: string | null;
}

export interface ClaudeUsageReport {
  byModel: Record<string, ClaudeModelUsage>;
  modelRequests: 0;
  apiDurationMs: 0;
  checkedAt: string;
}

const SESSION_ID = /^[0-9a-f-]{36}$/i;
const TIMEOUT_MS = 60_000;
const STRIPPED_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Unexpected token count in Claude Code /usage output.');
  }
  return value;
}

/**
 * Validates the stdout of `claude -p /usage`. The num_turns / duration_api_ms checks prove that
 * no model request was made.
 */
export function parseClaudeUsageOutput(stdout: string, checkedAt: string): ClaudeUsageReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error('Unexpected output from Claude Code /usage (not JSON).');
  }
  if (
    !isRecord(parsed) ||
    parsed.type !== 'result' ||
    parsed.local_command !== 'usage' ||
    parsed.num_turns !== 0 ||
    parsed.duration_api_ms !== 0 ||
    parsed.is_error !== false
  ) {
    throw new Error('Unexpected output from Claude Code /usage (not a local usage result with zero model requests).');
  }
  const byModel: Record<string, ClaudeModelUsage> = {};
  const modelUsage = parsed.modelUsage;
  if (modelUsage !== undefined && !isRecord(modelUsage)) throw new Error('Unexpected modelUsage in Claude Code /usage output.');
  for (const [model, usage] of Object.entries(modelUsage ?? {})) {
    if (!isRecord(usage)) throw new Error('Unexpected modelUsage entry in Claude Code /usage output.');
    byModel[model] = {
      inputTokens: count(usage.inputTokens),
      outputTokens: count(usage.outputTokens),
      cacheReadTokens: count(usage.cacheReadInputTokens),
      cacheWriteTokens: count(usage.cacheCreationInputTokens),
    };
  }
  return { byModel, modelRequests: 0, apiDurationMs: 0, checkedAt };
}

function run(bin: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, { cwd, env, timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (!error) return resolve(stdout);
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return reject(new Error('Claude Code CLI not found. Set STT_CLAUDE_BIN.'));
      if (error.killed) return reject(new Error('Claude Code /usage timed out after 60 seconds.'));
      // A non-zero exit may still carry a valid JSON result; let the parser decide.
      if (stdout.trim().length > 0) return resolve(stdout);
      reject(new Error(`Claude Code /usage failed: ${error.message}`));
    });
    child.stdin?.end();
  });
}

/**
 * Runs Claude Code's local `/usage` command on a COPY of the session transcript in a temporary
 * config dir. Resume appends records to the copy, so the original is never passed or modified.
 */
export async function runClaudeUsage(input: ClaudeUsageInput): Promise<ClaudeUsageReport> {
  if (!SESSION_ID.test(input.sessionId)) throw new Error('Invalid session id.');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'stt-verify-'));
  try {
    const projectDir = path.join(temp, 'projects', 'verify');
    await fs.mkdir(projectDir, { recursive: true });
    await fs.copyFile(input.mainFilePath, path.join(projectDir, `${input.sessionId}.jsonl`));
    if (input.subagentDir) await fs.cp(input.subagentDir, path.join(projectDir, input.sessionId), { recursive: true });

    const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_CONFIG_DIR: temp, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
    for (const key of STRIPPED_ENV) delete env[key];
    const bin = process.env.STT_CLAUDE_BIN ?? 'claude';
    const stdout = await run(bin, ['--bare', '-p', '/usage', '--resume', input.sessionId, '--output-format', 'json'], temp, env);
    return parseClaudeUsageOutput(stdout, new Date().toISOString());
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
