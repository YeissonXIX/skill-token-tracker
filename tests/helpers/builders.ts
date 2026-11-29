import type {
  DeclaredStep,
  IsoTimestamp,
  NormalizedRecord,
  SessionBuildInput,
  TokenUsage,
  UserTurnKind,
} from '@/core/domain/types';
import { emptyUsage } from '@/core/usage/token-usage';

export const BASE_TIME = Date.parse('2026-11-29T10:00:00.000Z');
export const MAIN_FILE = 'proj/sess-1.jsonl';

export function usage(input: number, output: number, cacheRead = 0, cacheWrite5m = 0, cacheWrite1h = 0, thinking = 0): TokenUsage {
  return { ...emptyUsage(), inputTokens: input, outputTokens: output, cacheReadTokens: cacheRead, cacheWrite5mTokens: cacheWrite5m, cacheWrite1hTokens: cacheWrite1h, thinkingTokens: thinking };
}

export interface RequestOptions {
  agentId?: string | null;
  model?: string;
  markers?: string[];
  narration?: string | null;
  /** tool_use ids emitted by the request; a ToolCallRecord is created for each. */
  tools?: string[];
  toolName?: string;
  stop?: string | null;
  skillName?: string | null;
  requestRef?: string | null;
  fileKey?: string;
}

/** Builds synthetic normalized records with increasing lines and one-second ticks. */
export class Recorder {
  records: NormalizedRecord[] = [];
  private line = 0;
  private seconds = 0;
  private uuid = 0;

  constructor(public sessionId = 'sess-1') {}

  at(): IsoTimestamp {
    return new Date(BASE_TIME + this.seconds * 1000).toISOString();
  }

  advance(seconds: number): this {
    this.seconds += seconds;
    return this;
  }

  private next(fileKey = MAIN_FILE): { at: IsoTimestamp; position: { fileKey: string; line: number } } {
    this.line += 1;
    this.seconds += 1;
    return { at: this.at(), position: { fileKey, line: this.line } };
  }

  turn(kind: UserTurnKind, text: string | null = null, extra: { promptId?: string | null; agentId?: string | null; commandName?: string | null } = {}): this {
    const { at, position } = this.next();
    this.uuid += 1;
    this.records.push({
      kind: 'user_turn', provider: 'claude-code', uuid: `u-${this.uuid}`, sessionId: this.sessionId,
      promptId: extra.promptId ?? null, agentId: extra.agentId ?? null, at, position, turnKind: kind,
      textPreview: text, commandName: extra.commandName ?? null, skill: null,
    });
    return this;
  }

  prompt(text: string): this {
    return this.turn('prompt', text, { promptId: `p-${this.uuid + 1}` });
  }

  slash(name: string, args = ''): this {
    return this.turn('slash_command', `/${name} ${args}`.trim(), { commandName: name, promptId: `p-${this.uuid + 1}` });
  }

  skillContent(skillName: string, stepIds: string[], sourceToolUseId: string | null = null, signature = 'sig-1'): this {
    const { at, position } = this.next();
    this.uuid += 1;
    const declaredSteps: DeclaredStep[] = stepIds.map((id, index) => ({ id, name: `Step ${id}`, index }));
    this.records.push({
      kind: 'user_turn', provider: 'claude-code', uuid: `u-${this.uuid}`, sessionId: this.sessionId, promptId: null, agentId: null,
      at, position, turnKind: 'skill_content', textPreview: null, commandName: null,
      skill: { name: skillName, sourceToolUseId, declaredSteps, definitionSignature: signature },
    });
    return this;
  }

  request(messageId: string, u: TokenUsage, o: RequestOptions = {}): this {
    const { at, position } = this.next(o.fileKey);
    const tools = o.tools ?? [];
    const agentId = o.agentId ?? null;
    this.records.push({
      kind: 'model_request', provider: 'claude-code', messageId, requestId: null, sessionId: this.sessionId, agentId,
      startedAt: at, endedAt: at, requestRef: o.requestRef ?? null, position, model: o.model ?? 'model-a', usage: u,
      usageSource: 'top_level', stopReason: o.stop ?? (tools.length > 0 ? 'tool_use' : 'end_turn'), skillName: o.skillName ?? null,
      stepMarkers: o.markers ?? [], narrationPreview: o.narration ?? null, toolUseIds: tools,
    });
    for (const id of tools) {
      this.records.push({ kind: 'tool_call', provider: 'claude-code', toolUseId: id, messageId, sessionId: this.sessionId, agentId, name: o.toolName ?? 'Bash', label: id, at });
    }
    return this;
  }

  toolResult(toolUseId: string, extra: { bytes?: number; spawnedAgentId?: string | null; agentId?: string | null } = {}): this {
    const { at, position } = this.next();
    this.records.push({
      kind: 'tool_result', provider: 'claude-code', toolUseId, sessionId: this.sessionId, agentId: extra.agentId ?? null, at, position,
      status: 'success', resultBytes: extra.bytes ?? 100, spawnedAgentId: extra.spawnedAgentId ?? null,
    });
    return this;
  }

  agentRun(agentId: string, parentToolUseId: string | null, depth = 1): this {
    this.records.push({ kind: 'agent_run', provider: 'claude-code', agentId, sessionId: this.sessionId, parentToolUseId, agentType: null, description: null, model: null, depth });
    return this;
  }

  duration(durationMs: number): this {
    const { at, position } = this.next();
    this.records.push({ kind: 'turn_duration', provider: 'claude-code', sessionId: this.sessionId, at, position, durationMs });
    return this;
  }

  compaction(): this {
    const { at, position } = this.next();
    this.records.push({ kind: 'compaction', provider: 'claude-code', sessionId: this.sessionId, at, position, trigger: 'auto', preTokens: 1000, postTokens: 100 });
    return this;
  }

  apiError(): this {
    const { at, position } = this.next();
    this.records.push({ kind: 'api_error', provider: 'claude-code', sessionId: this.sessionId, at, position, message: 'overloaded' });
    return this;
  }

  report(byModel: Record<string, TokenUsage>): this {
    const { position } = this.next();
    this.records.push({ kind: 'provider_report', provider: 'claude-code', sessionId: this.sessionId, position, byModel });
    return this;
  }

  meta(m: { title?: string; source?: 'custom' | 'ai'; cwd?: string; gitBranch?: string; cliVersion?: string }): this {
    const { position } = this.next();
    this.records.push({
      kind: 'session_meta', provider: 'claude-code', sessionId: this.sessionId, position, title: m.title ?? null,
      titleSource: m.title ? (m.source ?? 'ai') : null, cwd: m.cwd ?? null, gitBranch: m.gitBranch ?? null, cliVersion: m.cliVersion ?? null,
    });
    return this;
  }

  input(extra: Partial<SessionBuildInput> = {}): SessionBuildInput {
    return {
      provider: 'claude-code', sessionId: this.sessionId, records: this.records, inheritedMessageIds: [], forkParent: null,
      now: '2026-11-29T13:00:00.000Z', ...extra,
    };
  }
}
