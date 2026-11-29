import os from 'node:os';
import path from 'node:path';
import type { ProviderAdapter } from './types';
import { createClaudeCodeAdapter } from './claude-code/adapter';

/** Root of Claude Code transcripts. Overridable for tests and non-default installs. */
export function claudeProjectsDir(): string {
  return process.env.STT_CLAUDE_PROJECTS_DIR ?? path.join(os.homedir(), '.claude', 'projects');
}

/** All enabled provider adapters. Add new providers here. */
export function getAdapters(): ProviderAdapter[] {
  return [createClaudeCodeAdapter({ projectsDir: claudeProjectsDir() })];
}
