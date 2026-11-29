import type {
  DeclaredStep,
  ModelRequestRecord,
  NormalizedRecord,
  ProviderReportRecord,
  RecordPosition,
  SessionEventRecord,
  SessionMetaRecord,
  ToolCallRecord,
  ToolResultRecord,
  UserTurnRecord,
} from '@/core/domain/types';
import type { LineParseResult, ParseContext } from '@/providers/types';
import { classifyUserTurn, toolResultBlocks, type UserTurnClassification } from './classify-user-turn';
import { asArray, asNumber, asObject, asString, type JsonObject } from './json';
import { normalizeSkillName, skillNameFromBaseDirectory } from './skill-name';
import { definitionSignature, parseDeclaredSteps, parseStepMarkers } from './step-markers';
import { narrationPreview, promptPreview } from './text-preview';
import { toolLabel } from './tool-label';
import { parseCostStateUsage, parseMessageUsage } from './usage';

const PROVIDER = 'claude-code' as const;
const ok = (records: NormalizedRecord[]): LineParseResult => ({ ok: true, records });
const fail = (reason: string): LineParseResult => ({ ok: false, reason });

interface Common {
  sessionId: string;
  agentId: string | null;
  position: RecordPosition;
  at: string | null;
}

function common(record: JsonObject, context: ParseContext): Common {
  const { source } = context;
  return {
    sessionId: asString(record.sessionId) ?? source.sessionId,
    agentId: asString(record.agentId) ?? (source.role === 'subagent' ? source.agentId : null),
    position: { fileKey: source.fileKey, line: context.lineNumber },
    at: asString(record.timestamp),
  };
}

function blocks(message: JsonObject | null): JsonObject[] {
  const content = message?.content;
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return asArray(content).flatMap((b) => {
    const o = asObject(b);
    return o ? [o] : [];
  });
}

function textOf(blockList: JsonObject[]): string[] {
  return blockList.flatMap((b) => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : []));
}

function parseAssistant(record: JsonObject, c: Common): LineParseResult {
  const message = asObject(record.message);
  const messageId = asString(message?.id);
  if (!message || !messageId) return fail('assistant record without message.id');
  const at = c.at;
  if (!at) return fail('assistant record without timestamp');
  const content = blocks(message);
  const texts = textOf(content);
  const model = asString(message.model) ?? 'unknown';

  if (model === '<synthetic>' || record.isApiErrorMessage === true) {
    if (c.agentId !== null) return ok([]);
    const first = texts.map((t) => promptPreview(t)).find((t) => t.length > 0) ?? null;
    return ok([{ kind: 'api_error', provider: PROVIDER, sessionId: c.sessionId, at: at, position: c.position, message: first }]);
  }

  const attributionSkill = asString(record.attributionSkill);
  const { usage, source } = parseMessageUsage(message.usage);
  const toolUses = content.filter((b) => b.type === 'tool_use' && asString(b.id) && asString(b.name));
  const request: ModelRequestRecord = {
    kind: 'model_request',
    provider: PROVIDER,
    messageId,
    requestId: asString(record.requestId),
    sessionId: c.sessionId,
    agentId: c.agentId,
    startedAt: at,
    endedAt: at,
    requestRef: asString(record.requestRef),
    position: c.position,
    model,
    usage,
    usageSource: source,
    stopReason: asString(message.stop_reason),
    skillName: attributionSkill ? normalizeSkillName(attributionSkill) : null,
    stepMarkers: texts.flatMap(parseStepMarkers),
    narrationPreview: texts.map(narrationPreview).find((t) => t !== null) ?? null,
    toolUseIds: toolUses.map((b) => asString(b.id) ?? ''),
  };
  const calls = toolUses.map((b): ToolCallRecord => {
    const name = asString(b.name) ?? '';
    return {
      kind: 'tool_call',
      provider: PROVIDER,
      toolUseId: asString(b.id) ?? '',
      messageId,
      sessionId: c.sessionId,
      agentId: c.agentId,
      name,
      label: toolLabel(name, b.input),
      at: at,
    };
  });
  return ok([request, ...calls]);
}

function resultBytes(block: JsonObject): number {
  const content = block.content;
  if (content === undefined || content === null) return 0;
  return Buffer.byteLength(typeof content === 'string' ? content : JSON.stringify(content), 'utf8');
}

function toolResults(record: JsonObject, c: Common, at: string): ToolResultRecord[] {
  const found = toolResultBlocks(record);
  const meta = found.length === 1 ? asObject(record.toolUseResult) : null;
  return found.flatMap((block): ToolResultRecord[] => {
    const toolUseId = asString(block.tool_use_id);
    if (!toolUseId) return [];
    return [{
      kind: 'tool_result',
      provider: PROVIDER,
      toolUseId,
      sessionId: c.sessionId,
      agentId: c.agentId,
      at,
      position: c.position,
      status: meta?.interrupted === true ? 'interrupted' : block.is_error === true ? 'error' : 'success',
      resultBytes: resultBytes(block),
      spawnedAgentId: asString(meta?.agentId),
    }];
  });
}

function skillOf(record: JsonObject, text: string): UserTurnRecord['skill'] {
  const declaredSteps: DeclaredStep[] = parseDeclaredSteps(text);
  return {
    name: skillNameFromBaseDirectory(text) ?? 'unknown',
    sourceToolUseId: asString(record.sourceToolUseID),
    declaredSteps,
    definitionSignature: definitionSignature(declaredSteps),
  };
}

function previewOf(k: UserTurnClassification): string | null {
  if (k.kind === 'slash_command') return promptPreview(`/${k.commandName ?? ''} ${k.commandArgs ?? ''}`);
  return k.kind === 'prompt' ? promptPreview(k.text) : null;
}

function parseUser(record: JsonObject, c: Common): LineParseResult {
  const uuid = asString(record.uuid);
  if (!uuid) return fail('user record without uuid');
  if (!c.at) return fail('user record without timestamp');
  const k = classifyUserTurn(record);
  const turn: UserTurnRecord = {
    kind: 'user_turn',
    provider: PROVIDER,
    uuid,
    sessionId: c.sessionId,
    promptId: asString(record.promptId),
    agentId: c.agentId,
    at: c.at,
    position: c.position,
    turnKind: k.kind,
    textPreview: previewOf(k),
    commandName: k.kind === 'slash_command' ? k.commandName : null,
    skill: k.kind === 'skill_content' ? skillOf(record, k.text) : null,
  };
  const records: NormalizedRecord[] = [turn, ...toolResults(record, c, c.at)];
  // Session metadata comes from main-thread task openers: persistence keeps the latest non-null values.
  const opensTask = k.kind === 'prompt' || k.kind === 'slash_command';
  const cwd = asString(record.cwd);
  const gitBranch = asString(record.gitBranch);
  const cliVersion = asString(record.version);
  if (c.agentId === null && opensTask && (cwd || gitBranch || cliVersion)) {
    records.push({
      kind: 'session_meta', provider: PROVIDER, sessionId: c.sessionId, position: c.position,
      title: null, titleSource: null, cwd, gitBranch, cliVersion,
    });
  }
  return ok(records);
}

function parseSystem(record: JsonObject, c: Common): LineParseResult {
  // These lifecycle events describe only the thread that emitted them.
  if (c.agentId !== null) return ok([]);
  const subtype = asString(record.subtype);
  if (subtype !== 'turn_duration' && subtype !== 'compact_boundary' && subtype !== 'api_error') return ok([]);
  if (!c.at) return fail(`system ${subtype} record without timestamp`);
  const base = { provider: PROVIDER, sessionId: c.sessionId, at: c.at, position: c.position };
  let event: SessionEventRecord;
  if (subtype === 'turn_duration') {
    const durationMs = asNumber(record.durationMs);
    if (durationMs === null) return fail('turn_duration without durationMs');
    event = { kind: 'turn_duration', ...base, durationMs };
  } else if (subtype === 'compact_boundary') {
    const meta = asObject(record.compactMetadata);
    event = { kind: 'compaction', ...base, trigger: asString(meta?.trigger), preTokens: asNumber(meta?.preTokens), postTokens: asNumber(meta?.postTokens) };
  } else {
    const error = asObject(record.error);
    event = { kind: 'api_error', ...base, message: asString(record.content) ?? asString(error?.message) ?? null };
  }
  return ok([event]);
}

function parseCostState(record: JsonObject, c: Common, role: ParseContext['source']['role']): LineParseResult {
  const modelUsage = asObject(record.modelUsage);
  if (!modelUsage) return fail('cost-state without modelUsage');
  if (role === 'subagent') return ok([]);
  const byModel: ProviderReportRecord['byModel'] = {};
  for (const [model, raw] of Object.entries(modelUsage)) {
    const entry = asObject(raw);
    if (entry) byModel[model] = parseCostStateUsage(entry);
  }
  return ok([{ kind: 'provider_report', provider: PROVIDER, sessionId: c.sessionId, position: c.position, byModel }]);
}

function parseTitle(title: string | null, source: 'custom' | 'ai', c: Common): LineParseResult {
  if (!title) return fail(`${source}-title without title`);
  const meta: SessionMetaRecord = {
    kind: 'session_meta', provider: PROVIDER, sessionId: c.sessionId, position: c.position,
    title, titleSource: source, cwd: null, gitBranch: null, cliVersion: null,
  };
  return ok([meta]);
}

function parseRecord(record: JsonObject, context: ParseContext): LineParseResult {
  const type = asString(record.type);
  if (!type) return fail('record without type');
  const c = common(record, context);
  switch (type) {
    case 'assistant': return parseAssistant(record, c);
    case 'user': return parseUser(record, c);
    case 'system': return parseSystem(record, c);
    case 'cost-state': return parseCostState(record, c, context.source.role);
    case 'ai-title': return parseTitle(asString(record.aiTitle), 'ai', c);
    case 'custom-title': return parseTitle(asString(record.customTitle), 'custom', c);
    case 'api-request': {
      const requestRef = asString(record.id);
      if (!requestRef || !c.at) return fail('api-request without id or timestamp');
      return ok([{
        kind: 'request_sent', provider: PROVIDER, requestRef, sessionId: c.sessionId, agentId: c.agentId,
        at: c.at, model: asString(asObject(record.params)?.model),
      }]);
    }
    default: return ok([]);
  }
}

/** Never throws: malformed JSON or missing required fields give `{ ok: false }`. */
export function parseLine(line: string, context: ParseContext): LineParseResult {
  if (line.trim().length === 0) return ok([]);
  try {
    const parsed: unknown = JSON.parse(line);
    const record = asObject(parsed);
    if (!record) return fail('line is not a JSON object');
    return parseRecord(record, context);
  } catch (error) {
    return fail(error instanceof SyntaxError ? `malformed JSON: ${error.message}` : 'unexpected error while parsing line');
  }
}
