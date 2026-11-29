import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { AgentRunRecord, NormalizedRecord } from '@/core/domain/types';
import type { LineParseResult, ParseContext, ProviderAdapter, SourceFile } from '@/providers/types';
import { asNumber, asObject, asString } from './json';
import { parseLine } from './parse-line';

const PARSER_VERSION = '2';
const AGENT_FILE = /^agent-(.+)\.jsonl$/;

export interface ClaudeCodeAdapterOptions {
  /** Root of Claude Code transcripts (~/.claude/projects). */
  projectsDir: string;
}

async function listDir(dir: string): Promise<import('node:fs').Dirent[]> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

export function createClaudeCodeAdapter(options: ClaudeCodeAdapterOptions): ProviderAdapter {
  const root = path.resolve(options.projectsDir);

  const mainSource = (relative: string[]): SourceFile => ({
    provider: 'claude-code',
    absolutePath: path.join(root, ...relative),
    fileKey: relative.join('/'),
    sessionId: (relative[1] ?? '').replace(/\.jsonl$/, ''),
    role: 'main',
    agentId: null,
  });

  const subagentSource = (relative: string[], agentId: string): SourceFile => ({
    provider: 'claude-code',
    absolutePath: path.join(root, ...relative),
    fileKey: relative.join('/'),
    sessionId: relative[1] ?? '',
    role: 'subagent',
    agentId,
  });

  /** `<project>/<session>.jsonl` or `<project>/<session>/subagents/agent-<id>.jsonl`. */
  function classifySegments(segments: string[]): SourceFile | null {
    if (segments.length === 2 && segments[1]?.endsWith('.jsonl')) return mainSource(segments);
    if (segments.length === 4 && segments[2] === 'subagents') {
      const agentId = AGENT_FILE.exec(segments[3] ?? '')?.[1];
      if (agentId) return subagentSource(segments, agentId);
    }
    return null;
  }

  return {
    id: 'claude-code',
    parserVersion: PARSER_VERSION,
    roots: () => [root],

    async discover(): Promise<SourceFile[]> {
      const files: SourceFile[] = [];
      for (const project of await listDir(root)) {
        if (!project.isDirectory()) continue;
        for (const entry of await listDir(path.join(root, project.name))) {
          const found = classifySegments([project.name, entry.name]);
          if (entry.isFile() && found) files.push(found);
          if (!entry.isDirectory()) continue;
          const subagentsDir = path.join(root, project.name, entry.name, 'subagents');
          for (const agentFile of await listDir(subagentsDir)) {
            const agent = agentFile.isFile() ? classifySegments([project.name, entry.name, 'subagents', agentFile.name]) : null;
            if (agent) files.push(agent);
          }
        }
      }
      return files.sort((a, b) => a.fileKey.localeCompare(b.fileKey));
    },

    classify(absolutePath: string): SourceFile | null {
      const relative = path.relative(root, path.resolve(absolutePath));
      if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null;
      return classifySegments(relative.split(path.sep));
    },

    parseLine(line: string, context: ParseContext): LineParseResult {
      return parseLine(line, context);
    },

    async readSidecar(source: SourceFile): Promise<NormalizedRecord[]> {
      if (source.role !== 'subagent' || !source.agentId) return [];
      try {
        const text = await readFile(source.absolutePath.replace(/\.jsonl$/, '.meta.json'), 'utf8');
        const meta = asObject(JSON.parse(text));
        if (!meta) return [];
        const run: AgentRunRecord = {
          kind: 'agent_run',
          provider: 'claude-code',
          agentId: source.agentId,
          sessionId: source.sessionId,
          parentToolUseId: asString(meta.toolUseId),
          agentType: asString(meta.agentType),
          description: asString(meta.description),
          model: asString(meta.model),
          depth: asNumber(meta.spawnDepth) ?? 1,
        };
        return [run];
      } catch {
        return [];
      }
    },
  };
}
