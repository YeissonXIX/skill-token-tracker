import { formatTokens } from '@/lib/format';
import type { TimelineEvent } from '@/services/types';

export interface TimelineRow {
  key: string;
  at: string;
  action: string;
  command: string | null;
  /** One-line preview of `command`. */
  title: string;
  durationMs: number | null;
  /** Secondary rows (model requests, subagents) are shown dimmed. */
  muted: boolean;
}

export interface TimelineRowOptions {
  /** Include model request and subagent rows. */
  showRequests: boolean;
}

const MCP_PREFIX = 'mcp__';
const PREVIEW_CHARS = 80;

/** Single-line preview of arbitrary text (whitespace collapsed, truncated). Not generated; a literal prefix. */
export function previewText(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > PREVIEW_CHARS ? `${line.slice(0, PREVIEW_CHARS - 1)}…` : line;
}

/** 12-hour clock "hh:mm:ss AM/PM" in the viewer's local time zone (or `timeZone`, for tests). */
export function formatClock12(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-US', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone,
  }).format(d);
}

function actionLabel(name: string): string {
  if (name.startsWith(MCP_PREFIX)) return 'MCP';
  return name === 'Task' ? 'Agent' : name;
}

/** `mcp__server__tool` -> "server/tool"; other names are returned unchanged. */
function mcpName(name: string): string {
  if (!name.startsWith(MCP_PREFIX)) return name;
  const [server = '', ...tool] = name.slice(MCP_PREFIX.length).split('__');
  return tool.length > 0 ? `${server}/${tool.join('__')}` : server;
}

/** Tool text from the stored label (the tool's description, or its command/path when it has none). */
function toolText(name: string, label: string | null): string {
  if (!name.startsWith(MCP_PREFIX)) return label ?? name;
  return label ? `${mcpName(name)} ${label}` : mcpName(name);
}

function plain(action: string, command: string | null): { action: string; command: string | null; title: string } {
  return { action, command, title: command ? previewText(command) : '-' };
}

/**
 * Presentation-only projection of the timeline: tool calls and notable events. Tool results are always
 * hidden (their duration is on the call row). No token values are shown here.
 */
export function toTimelineRows(events: readonly TimelineEvent[], { showRequests }: TimelineRowOptions): TimelineRow[] {
  const rows: TimelineRow[] = [];
  events.forEach((event, index) => {
    const base = { at: event.at, muted: false };
    switch (event.kind) {
      case 'tool_call':
        rows.push({
          ...base,
          key: `call:${event.call.toolUseId || index}`,
          ...plain(actionLabel(event.call.name), toolText(event.call.name, event.call.label)),
          durationMs: event.call.durationMs,
        });
        break;
      case 'tool_result':
        break;
      case 'model_request': {
        if (!showRequests) break;
        const r = event.request;
        const command = [r.model, r.stopReason, ...r.stepMarkers.map((m) => `[step: ${m}]`)].filter(Boolean).join(' · ');
        rows.push({ ...base, muted: true, key: `request:${r.messageId || index}`, ...plain('Request', command), durationMs: r.durationMs });
        break;
      }
      case 'subagent': {
        if (!showRequests) break;
        const run = event.run;
        const label = [run.agentType, run.description].filter(Boolean).join(': ');
        rows.push({ ...base, muted: true, key: `subagent:${run.agentId || index}`, ...plain('Subagent', label || run.agentId), durationMs: null });
        break;
      }
      case 'compaction': {
        const context = event.preTokens !== null && event.postTokens !== null
          ? `: context ${formatTokens(event.preTokens)} to ${formatTokens(event.postTokens)} tokens`
          : '';
        rows.push({ ...base, key: `compaction:${index}`, ...plain('Compaction', `${event.trigger ?? 'compaction'}${context}`), durationMs: null });
        break;
      }
      case 'interruption':
        rows.push({ ...base, key: `interruption:${index}`, ...plain('Interrupted', 'Interrupted by user'), durationMs: null });
        break;
      case 'api_error':
        rows.push({ ...base, key: `api_error:${index}`, ...plain('API error', event.message), durationMs: null });
        break;
    }
  });
  return rows;
}
