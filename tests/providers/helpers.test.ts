import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { definitionSignature, parseDeclaredSteps, parseStepMarkers } from '@/providers/claude-code/step-markers';
import { normalizeSkillName, skillNameFromBaseDirectory } from '@/providers/claude-code/skill-name';
import { narrationPreview, promptPreview } from '@/providers/claude-code/text-preview';
import { toolLabel } from '@/providers/claude-code/tool-label';

describe('step marker parsing', () => {
  it('reads one marker per line, case-insensitive, lowercased', () => {
    expect(parseStepMarkers('[step: Count-Lines]\nWorking\n  [STEP:verify_2]  \n[step: end]')).toEqual(['count-lines', 'verify_2', 'end']);
  });

  it('ignores markers that share a line with other text', () => {
    expect(parseStepMarkers('I will write [step: a] soon\n`[step: b]`\n[step: ]')).toEqual([]);
  });

  it('parses declared steps with names, in order, first declaration wins', () => {
    const md = [
      '# Skill', '',
      '1. `[step: verify-branches]` **Verify branches**',
      '- [step: Count]: Count lines',
      '`[step: report]`',
      '2. `[step: count]` duplicate',
      'Write `[step: end]` alone on a line when finished.',
      '3. `[step: list]` **List files** — run ls -la.',
      '4. `[step: sum]` Sum totals. Then print.',
    ].join('\n');
    expect(parseDeclaredSteps(md)).toEqual([
      { id: 'verify-branches', name: 'Verify branches', index: 0 },
      { id: 'count', name: 'Count lines', index: 1 },
      { id: 'report', name: 'report', index: 2 },
      { id: 'list', name: 'List files', index: 3 },
      { id: 'sum', name: 'Sum totals', index: 4 },
    ]);
  });

  it('signs the ordered id:name lines with sha256', () => {
    const steps = parseDeclaredSteps('`[step: a]` Alpha\n`[step: b]` Beta');
    expect(definitionSignature(steps)).toBe(createHash('sha256').update('a:Alpha\nb:Beta').digest('hex'));
    expect(definitionSignature(steps)).not.toBe(definitionSignature([...steps].reverse()));
  });
});

describe('text previews', () => {
  it('strips tags, replaces pasted content and collapses whitespace to 120 chars', () => {
    const raw = '<ide_opened_file>a.ts</ide_opened_file><ide_selection>sel</ide_selection><system-reminder>r</system-reminder>  Fix\n the   build <pasted_content id="1">big</pasted_content id="1">';
    expect(promptPreview(raw)).toBe('Fix the build [pasted]');
    expect(promptPreview('x'.repeat(300))).toHaveLength(120);
  });

  it('narration is the first non-marker line, 80 chars', () => {
    expect(narrationPreview('[step: a]\n\nNow reading   the files\nsecond')).toBe('Now reading the files');
    expect(narrationPreview('[step: a]')).toBeNull();
    expect(narrationPreview('y'.repeat(200))).toHaveLength(80);
  });
});

describe('tool labels and skill names', () => {
  it('picks the documented field per tool and truncates to 200 characters', () => {
    expect(toolLabel('Bash', { command: 'ls', description: 'List files' })).toBe('List files');
    expect(toolLabel('Bash', { command: 'git status' })).toBe('git status');
    expect(toolLabel('Read', { file_path: '/home/dev/project-alpha/a.ts' })).toBe('/home/dev/project-alpha/a.ts');
    expect(toolLabel('Grep', { pattern: 'TODO' })).toBe('TODO');
    expect(toolLabel('Glob', { pattern: '**/*.ts' })).toBe('**/*.ts');
    expect(toolLabel('WebFetch', { url: 'https://example.com' })).toBe('https://example.com');
    expect(toolLabel('Agent', { subagent_type: 'general-purpose' })).toBe('general-purpose');
    expect(toolLabel('Task', { description: 'Explore', subagent_type: 'x' })).toBe('Explore');
    expect(toolLabel('Skill', { skill: '/create-pr' })).toBe('create-pr');
    expect(toolLabel('Unknown', { a: 1 })).toBeNull();
    expect(toolLabel('Bash', 'not an object')).toBeNull();
    expect(toolLabel('Bash', { command: 'z'.repeat(500) })).toHaveLength(200);
  });

  it('normalizes skill names and reads the name from the base directory line', () => {
    expect(normalizeSkillName(' /plugin:skill ')).toBe('plugin:skill');
    expect(normalizeSkillName('x:x')).toBe('x');
    expect(skillNameFromBaseDirectory('Base directory for this skill: /home/dev/.claude/skills/create-pr\n\nBody')).toBe('create-pr');
    expect(skillNameFromBaseDirectory('Base directory for this skill: /a/b/SKILL.md')).toBe('b');
    expect(skillNameFromBaseDirectory('no directory here')).toBeNull();
  });
});
