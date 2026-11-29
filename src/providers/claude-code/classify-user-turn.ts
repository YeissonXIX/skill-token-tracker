import type { UserTurnKind } from '@/core/domain/types';
import { asArray, asObject, asString, type JsonObject } from './json';

export interface UserTurnClassification {
  kind: UserTurnKind;
  /** String content, or the concatenation of `text` blocks. */
  text: string;
  commandName: string | null;
  commandArgs: string | null;
}

const COMMAND_NAME = /<command-name>\s*\/?([^<\s]+)\s*<\/command-name>/;
const COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;

export function userContent(record: JsonObject): unknown {
  return asObject(record.message)?.content;
}

export function userText(record: JsonObject): string {
  const content = userContent(record);
  if (typeof content === 'string') return content;
  return asArray(content)
    .flatMap((block) => {
      const b = asObject(block);
      return b && b.type === 'text' && typeof b.text === 'string' ? [b.text] : [];
    })
    .join('\n');
}

export function toolResultBlocks(record: JsonObject): JsonObject[] {
  return asArray(userContent(record)).flatMap((block) => {
    const b = asObject(block);
    return b && b.type === 'tool_result' ? [b] : [];
  });
}

function isOnlyToolResults(record: JsonObject): boolean {
  const content = asArray(userContent(record));
  return content.length > 0 && content.every((b) => asObject(b)?.type === 'tool_result');
}

/** Order of the table in docs/claude-code-format.md. */
export function classifyUserTurn(record: JsonObject): UserTurnClassification {
  const text = userText(record);
  const head = text.trimStart();
  const result = (kind: UserTurnKind, commandName: string | null = null, commandArgs: string | null = null) => ({
    kind,
    text,
    commandName,
    commandArgs,
  });

  if (record.toolUseResult !== undefined || isOnlyToolResults(record)) return result('tool_result');
  if (record.isCompactSummary === true) return result('compact_summary');
  if (record.isMeta === true) {
    return result(head.startsWith('Base directory for this skill:') ? 'skill_content' : 'meta');
  }
  if (/^<local-command-(stdout|stderr|caveat)>/.test(head)) return result('local_output');
  if (head.startsWith('[Request interrupted')) return result('interrupt');
  const name = asString(COMMAND_NAME.exec(text)?.[1]);
  if (name) return result('slash_command', name, COMMAND_ARGS.exec(text)?.[1]?.trim() || null);
  return result('prompt');
}
