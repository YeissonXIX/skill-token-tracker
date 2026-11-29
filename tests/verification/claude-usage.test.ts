import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTempDir } from '../helpers/fakes';

const execFile = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({ execFile }));
import { parseClaudeUsageOutput, runClaudeUsage } from '@/verification/claude-usage';

const result = {
  type: 'result', local_command: 'usage', num_turns: 0, duration_api_ms: 0, is_error: false,
  modelUsage: { model: { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 40 } },
};

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('Claude /usage output validation', () => {
  it.each([-1, 1.5, '10', null])('rejects an invalid counter (%s) instead of silently changing its value', (inputTokens) => {
    expect(() => parseClaudeUsageOutput(JSON.stringify({ ...result,
      modelUsage: { model: { ...result.modelUsage.model, inputTokens } },
    }), 'now')).toThrow(/token count/i);
  });

  it('rejects a result that reports model execution', () => {
    expect(() => parseClaudeUsageOutput(JSON.stringify({ ...result, num_turns: 1 }), 'now')).toThrow(/zero model requests/);
  });

  it('maps valid counters without estimating them', () => {
    expect(parseClaudeUsageOutput(JSON.stringify(result), 'now')).toMatchObject({
      byModel: { model: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40 } },
      checkedAt: 'now', modelRequests: 0, apiDurationMs: 0,
    });
  });
});

it('runs only on temporary copies, strips credentials and cleans up afterward', async () => {
  const root = makeTempDir('stt-usage-test-');
  dirs.push(root);
  const sessionId = 'aaaaaaaa-0000-4000-8000-000000000001';
  const main = path.join(root, `${sessionId}.jsonl`);
  const agents = path.join(root, sessionId);
  fs.mkdirSync(path.join(agents, 'subagents'), { recursive: true });
  fs.writeFileSync(main, 'original transcript\n');
  fs.writeFileSync(path.join(agents, 'subagents', 'agent-a.jsonl'), 'original agent\n');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'test-token');
  vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', 'test-oauth');
  let temp = '';
  execFile.mockImplementation((_bin, args, options, callback) => {
    temp = options.cwd;
    expect(args).toEqual(['--bare', '-p', '/usage', '--resume', sessionId, '--output-format', 'json']);
    expect(options.env.CLAUDE_CONFIG_DIR).toBe(temp);
    for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN']) expect(options.env[key]).toBeUndefined();
    const copiedMain = path.join(temp, 'projects', 'verify', `${sessionId}.jsonl`);
    expect(fs.readFileSync(copiedMain, 'utf8')).toBe('original transcript\n');
    expect(fs.readFileSync(path.join(temp, 'projects', 'verify', sessionId, 'subagents', 'agent-a.jsonl'), 'utf8')).toBe('original agent\n');
    fs.appendFileSync(copiedMain, 'resumed copy\n');
    callback(null, JSON.stringify(result));
    return { stdin: { end: vi.fn() } };
  });
  await runClaudeUsage({ sessionId, mainFilePath: main, subagentDir: agents });
  expect(execFile).toHaveBeenCalledTimes(1);
  expect(fs.readFileSync(main, 'utf8')).toBe('original transcript\n');
  expect(fs.readFileSync(path.join(agents, 'subagents', 'agent-a.jsonl'), 'utf8')).toBe('original agent\n');
  expect(fs.existsSync(temp)).toBe(false);
});
