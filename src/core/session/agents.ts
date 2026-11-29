import type { AgentRunRecord, ModelRequestRecord, ToolCallRecord, ToolResultRecord } from '@/core/domain/types';

/**
 * Maps every subagent to the main-thread request that (transitively) spawned it.
 * A run links to its parent tool call through `parentToolUseId`, falling back to the parent tool
 * result's `spawnedAgentId`. Nested agents resolve through the subagent request that called them.
 * Agents that cannot be linked map to null (their usage stays outside any task).
 */
export function resolveAgentRoots(
  requests: ModelRequestRecord[],
  toolCalls: ToolCallRecord[],
  toolResults: ToolResultRecord[],
  runs: AgentRunRecord[],
): Map<string, string | null> {
  const messageOfTool = new Map<string, string>();
  for (const r of requests) for (const id of r.toolUseIds) messageOfTool.set(id, r.messageId);
  for (const c of toolCalls) messageOfTool.set(c.toolUseId, c.messageId);
  const requestById = new Map(requests.map((r) => [r.messageId, r]));

  const parentTool = new Map<string, string>();
  for (const result of toolResults) if (result.spawnedAgentId) parentTool.set(result.spawnedAgentId, result.toolUseId);
  for (const run of runs) if (run.parentToolUseId) parentTool.set(run.agentId, run.parentToolUseId);

  const agentIds = new Set<string>(parentTool.keys());
  for (const r of requests) if (r.agentId) agentIds.add(r.agentId);
  for (const run of runs) agentIds.add(run.agentId);

  const resolve = (agentId: string, seen: Set<string>): string | null => {
    if (seen.has(agentId)) return null;
    seen.add(agentId);
    const toolUseId = parentTool.get(agentId);
    const messageId = toolUseId ? messageOfTool.get(toolUseId) : undefined;
    const request = messageId ? requestById.get(messageId) : undefined;
    if (!messageId || !request) return null;
    return request.agentId === null ? messageId : resolve(request.agentId, seen);
  };

  const roots = new Map<string, string | null>();
  for (const id of agentIds) roots.set(id, resolve(id, new Set()));
  return roots;
}
