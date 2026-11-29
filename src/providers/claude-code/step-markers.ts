import { createHash } from 'node:crypto';
import type { DeclaredStep } from '@/core/domain/types';

const MARKER_LINE = /^\s*\[step:\s*([a-z0-9][a-z0-9-_.]*)\]\s*$/i;
const DECLARATION = /\[step:\s*([a-z0-9][a-z0-9-_.]*)\](.*)$/i;

/** `[step: id]` lines of an assistant text block, lowercased, in order. */
export function parseStepMarkers(text: string): string[] {
  const ids: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = MARKER_LINE.exec(line);
    if (match?.[1]) ids.push(match[1].toLowerCase());
  }
  return ids;
}

/** Name of a declaration: text after the marker up to the first ` — `, ` – `, ` - `, `:` or `.`, without markdown. */
function declaredName(rest: string, fallback: string): string {
  const cleaned = rest
    .replace(/[*_`]/g, '')
    .replace(/^[\s:\-–—.)]+/, '');
  const name = (cleaned.split(/\s[—–-]\s|:|\./)[0] ?? '').trim();
  return name.length > 0 ? name : fallback;
}

/** Declared steps of an injected SKILL.md: every line containing `[step: id]`. First declaration of an id wins. */
export function parseDeclaredSteps(skillText: string): DeclaredStep[] {
  const steps: DeclaredStep[] = [];
  for (const line of skillText.split(/\r?\n/)) {
    const match = DECLARATION.exec(line);
    if (!match?.[1]) continue;
    const id = match[1].toLowerCase();
    // `end` is reserved for wrap-up: it is never a declared step.
    if (id === 'end' || steps.some((s) => s.id === id)) continue;
    steps.push({ id, name: declaredName(match[2] ?? '', id), index: steps.length });
  }
  return steps;
}

/** sha256 hex of the ordered `id:name` lines. */
export function definitionSignature(steps: DeclaredStep[]): string {
  return createHash('sha256')
    .update(steps.map((s) => `${s.id}:${s.name}`).join('\n'))
    .digest('hex');
}
