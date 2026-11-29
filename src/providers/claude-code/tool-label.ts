/**
 * Short human label of a tool call. The input field used per tool follows nateherkai/token-dashboard
 * (https://github.com/nateherkai/token-dashboard, MIT, (c) 2026 Nathan Herkelman).
 */
import { asObject, asString } from './json';
import { collapseWhitespace } from './text-preview';
import { normalizeSkillName } from './skill-name';

const LABEL_LENGTH = 200;

function firstString(input: Record<string, unknown>, ...fields: string[]): string | null {
  for (const field of fields) {
    const value = asString(input[field]);
    if (value) return value;
  }
  return null;
}

export function toolLabel(name: string, rawInput: unknown): string | null {
  const input = asObject(rawInput);
  if (!input) return null;
  let label: string | null;
  switch (name) {
    case 'Bash': label = firstString(input, 'description', 'command'); break;
    case 'Read':
    case 'Write':
    case 'Edit':
    case 'MultiEdit': label = firstString(input, 'file_path'); break;
    case 'Grep':
    case 'Glob': label = firstString(input, 'pattern'); break;
    case 'WebFetch': label = firstString(input, 'url'); break;
    case 'Agent':
    case 'Task': label = firstString(input, 'description', 'subagent_type'); break;
    case 'Skill': {
      const skill = firstString(input, 'skill');
      label = skill ? normalizeSkillName(skill) : null;
      break;
    }
    default: label = null;
  }
  return label ? collapseWhitespace(label).slice(0, LABEL_LENGTH) : null;
}
