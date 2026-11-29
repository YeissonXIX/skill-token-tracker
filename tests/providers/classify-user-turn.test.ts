import { describe, expect, it } from 'vitest';
import { classifyUserTurn } from '@/providers/claude-code/classify-user-turn';

const text = (t: string, extra: Record<string, unknown> = {}) => ({ type: 'user', message: { content: t }, ...extra });
const blocks = (content: unknown[], extra: Record<string, unknown> = {}) => ({ type: 'user', message: { content }, ...extra });

describe('user-turn classification', () => {
  it('detects tool results by toolUseResult or by content blocks', () => {
    expect(classifyUserTurn(blocks([{ type: 'tool_result', tool_use_id: 't', content: 'x' }])).kind).toBe('tool_result');
    expect(classifyUserTurn(text('anything', { toolUseResult: { stdout: '' } })).kind).toBe('tool_result');
  });

  it('detects meta, skill content, compact summaries and local output', () => {
    expect(classifyUserTurn(text('hidden note', { isMeta: true })).kind).toBe('meta');
    expect(classifyUserTurn(blocks([{ type: 'text', text: 'Base directory for this skill: /x/y\n# Y' }], { isMeta: true })).kind).toBe('skill_content');
    expect(classifyUserTurn(text('Base directory for this skill: /x/y')).kind).toBe('prompt');
    expect(classifyUserTurn(text('summary', { isCompactSummary: true, isMeta: true })).kind).toBe('compact_summary');
    for (const tag of ['stdout', 'stderr', 'caveat']) {
      expect(classifyUserTurn(text(`<local-command-${tag}>out</local-command-${tag}>`)).kind).toBe('local_output');
    }
  });

  it('detects interrupts in string and block content', () => {
    expect(classifyUserTurn(text('[Request interrupted by user]')).kind).toBe('interrupt');
    expect(classifyUserTurn(blocks([{ type: 'text', text: '[Request interrupted by user for tool use]' }])).kind).toBe('interrupt');
  });

  it('detects slash commands with and without arguments', () => {
    const withArgs = classifyUserTurn(text('<command-name>/review</command-name>\n<command-message>review</command-message>\n<command-args>main branch</command-args>'));
    expect([withArgs.kind, withArgs.commandName, withArgs.commandArgs]).toEqual(['slash_command', 'review', 'main branch']);
    const without = classifyUserTurn(text('<command-name>/clear</command-name><command-args></command-args>'));
    expect([without.kind, without.commandName, without.commandArgs]).toEqual(['slash_command', 'clear', null]);
  });

  it('treats everything else as a prompt, including block content with several text blocks', () => {
    expect(classifyUserTurn(text('Fix the build')).kind).toBe('prompt');
    const multi = classifyUserTurn(blocks([{ type: 'text', text: 'one' }, { type: 'image', source: {} }, { type: 'text', text: 'two' }]));
    expect([multi.kind, multi.text]).toEqual(['prompt', 'one\ntwo']);
  });

  it('applies the documented order: tool results beat meta, meta beats local output', () => {
    expect(classifyUserTurn(text('x', { toolUseResult: {}, isMeta: true })).kind).toBe('tool_result');
    expect(classifyUserTurn(text('<local-command-caveat>c</local-command-caveat>', { isMeta: true })).kind).toBe('meta');
  });
});
