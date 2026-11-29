import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createClaudeCodeAdapter } from '@/providers/claude-code/adapter';
import { fixtureProjectsDir } from '../helpers/load-fixture';

const SKILL_RUN = 'aaaaaaaa-0000-4000-8000-000000000001';
const dir = fixtureProjectsDir('skill-run');
const adapter = createClaudeCodeAdapter({ projectsDir: dir });

describe('claude code adapter', () => {
  it('identifies itself and watches the projects directory', () => {
    expect(adapter.id).toBe('claude-code');
    expect(adapter.parserVersion).toBe('2');
    expect(adapter.roots()).toEqual([dir]);
  });

  it('discovers main and subagent transcripts, but not meta files', async () => {
    const files = await adapter.discover();
    expect(files.map((f) => [f.fileKey, f.role, f.sessionId, f.agentId])).toEqual([
      [`-home-dev-project-alpha/${SKILL_RUN}.jsonl`, 'main', SKILL_RUN, null],
      [`-home-dev-project-alpha/${SKILL_RUN}/subagents/agent-agentaaa1.jsonl`, 'subagent', SKILL_RUN, 'agentaaa1'],
    ]);
    expect(files[0]?.absolutePath).toBe(path.join(dir, files[0]?.fileKey ?? ''));
  });

  it('classifies watcher paths', () => {
    const abs = (rel: string) => path.join(dir, rel);
    expect(adapter.classify(abs(`proj/${SKILL_RUN}.jsonl`))).toMatchObject({ role: 'main', sessionId: SKILL_RUN, fileKey: `proj/${SKILL_RUN}.jsonl` });
    expect(adapter.classify(abs(`proj/${SKILL_RUN}/subagents/agent-x1.jsonl`))).toMatchObject({ role: 'subagent', sessionId: SKILL_RUN, agentId: 'x1' });
    expect(adapter.classify(abs(`proj/${SKILL_RUN}/subagents/agent-x1.meta.json`))).toBeNull();
    expect(adapter.classify(abs('proj/notes.txt'))).toBeNull();
    expect(adapter.classify(abs('proj/a/b/c/d.jsonl'))).toBeNull();
    expect(adapter.classify('/elsewhere/proj/s.jsonl')).toBeNull();
    expect(adapter.classify(dir)).toBeNull();
  });

  it('reads sidecar metadata of subagents only, and tolerates missing files', async () => {
    const [main, subagent] = await adapter.discover();
    expect(await adapter.readSidecar(main as NonNullable<typeof main>)).toEqual([]);
    expect(await adapter.readSidecar(subagent as NonNullable<typeof subagent>)).toHaveLength(1);
    const missing = adapter.classify(path.join(dir, `proj/${SKILL_RUN}/subagents/agent-gone.jsonl`));
    expect(await adapter.readSidecar(missing as NonNullable<typeof missing>)).toEqual([]);
  });

  it('discovers nothing when the directory does not exist', async () => {
    expect(await createClaudeCodeAdapter({ projectsDir: path.join(dir, 'nope') }).discover()).toEqual([]);
  });
});
