/**
 * buildSession: NormalizedRecord[] -> SessionModel (pure).
 *
 * Counting rules (docs/metrics.md): one request per message id, owned requests only (fork-inherited
 * message ids are excluded from every total), subagent usage comes from subagent transcripts.
 */
import type {
  IsoTimestamp,
  ModelRequestRecord,
  SessionBuildInput,
  SessionModel,
  StepOccurrence,
  TaskModel,
  TokenUsage,
  UserTurnRecord,
} from '@/core/domain/types';
import { attributeCausal, type CausalRequest } from '@/core/attribution/causal';
import { reconcile } from '@/core/attribution/reconciliation';
import { comparePosition, compareTime, maxTime, minTime } from '@/core/order';
import { segmentSteps, sameSkill, type LoadedSkill } from '@/core/segmentation/steps';
import {
  draftTasks,
  requestOrdered,
  taskDuration,
  taskEndedAt,
  taskStatus,
  taskTitle,
  turnOrdered,
  type TaskDraft,
} from '@/core/segmentation/tasks';
import { addUsage, emptyUsage, sumUsage, totalProcessedTokens } from '@/core/usage/token-usage';
import { resolveAgentRoots } from './agents';
import { normalizeRecords, type RecordSet } from './normalize';

interface Placement {
  taskIndex: number;
  occurrenceIndex: number;
}

function usageByModel(requests: ModelRequestRecord[]): Record<string, TokenUsage> {
  const out: Record<string, TokenUsage> = {};
  for (const r of requests) out[r.model] = addUsage(out[r.model] ?? emptyUsage(), r.usage);
  return out;
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter((p) => p.length > 0);
  return parts[parts.length - 1] ?? path;
}

/** The adapter cannot see other lines, so the name of a loaded skill is resolved here. */
function resolveSkillName(turn: UserTurnRecord, draft: TaskDraft, set: RecordSet): string {
  const skill = turn.skill;
  if (!skill) return 'unknown';
  const toolCall = skill.sourceToolUseId ? set.toolCalls.find((c) => c.toolUseId === skill.sourceToolUseId) : undefined;
  if (toolCall?.name === 'Skill' && toolCall.label) return toolCall.label;
  const command = draft.turns
    .filter((t) => t.turnKind === 'slash_command' && t.commandName && comparePosition(turnOrdered(t), turnOrdered(turn)) < 0)
    .pop();
  return command?.commandName ?? skill.name;
}

/** `end` is reserved; a definition without declared steps behaves as no definition (`withSteps`). */
function loadedSkills(draft: TaskDraft, set: RecordSet, withSteps = false): LoadedSkill[] {
  const all = draft.turns
    .filter((t) => t.turnKind === 'skill_content' && t.skill !== null)
    .map((t): LoadedSkill => ({
      skillName: resolveSkillName(t, draft, set),
      definitionSignature: t.skill?.definitionSignature ?? '',
      declaredSteps: (t.skill?.declaredSteps ?? []).filter((s) => s.id !== 'end'),
      at: turnOrdered(t),
    }));
  return withSteps ? all.filter((d) => d.declaredSteps.length > 0) : all;
}

function pickTitle(set: RecordSet, firstTaskTitle: string | null, sessionId: string): Pick<SessionModel, 'title' | 'titleSource'> {
  const latest = (source: 'custom' | 'ai') =>
    [...set.metas].reverse().find((m) => m.titleSource === source && m.title)?.title ?? null;
  const custom = latest('custom');
  if (custom) return { title: custom, titleSource: 'custom' };
  const ai = latest('ai');
  if (ai) return { title: ai, titleSource: 'ai' };
  if (firstTaskTitle) return { title: firstTaskTitle, titleSource: 'prompt' };
  return { title: `Session ${sessionId.slice(0, 8)}`, titleSource: 'fallback' };
}

function latestMeta(set: RecordSet, pick: (m: RecordSet['metas'][number]) => string | null): string | null {
  for (let i = set.metas.length - 1; i >= 0; i--) {
    const value = pick(set.metas[i] as RecordSet['metas'][number]);
    if (value) return value;
  }
  return null;
}

export function buildSession(input: SessionBuildInput): SessionModel {
  const set = normalizeRecords(input.records);
  const key = `${input.provider}:${input.sessionId}`;
  const inherited = new Set(input.inheritedMessageIds);
  const isOwned = (r: ModelRequestRecord) => !inherited.has(r.messageId);

  const requestOrder = (a: ModelRequestRecord, b: ModelRequestRecord) => comparePosition(requestOrdered(a), requestOrdered(b));
  const mainRequests = set.requests.filter((r) => r.agentId === null).sort(requestOrder);
  const agentRequests = set.requests.filter((r) => r.agentId !== null && isOwned(r)).sort(requestOrder);
  const ownedRequests = [...mainRequests.filter(isOwned), ...agentRequests];

  const roots = resolveAgentRoots(set.requests, set.toolCalls, set.toolResults, set.runs);
  const allDrafts = draftTasks({
    turns: set.turns.filter((t) => t.agentId === null),
    requests: mainRequests,
    events: set.events,
    toolResults: set.toolResults.filter((r) => r.agentId === null),
  });

  // Tasks made only of inherited requests belong to the fork parent.
  const drafts = allDrafts.filter((d) => d.requests.length === 0 || d.requests.some(isOwned));

  // Step segmentation per task and placement of every main-thread request.
  const segmented = drafts.map((draft, ordinal) => segmentSteps(`${key}:${ordinal}`, draft.requests, loadedSkills(draft, set, true)));
  const placement = new Map<string, Placement>();
  segmented.forEach((seg, taskIndex) => {
    seg.occurrences.forEach((occ, occurrenceIndex) => {
      for (const id of occ.messageIds) placement.set(id, { taskIndex, occurrenceIndex });
    });
  });

  // Subagent requests follow the occurrence of the request that spawned them.
  const agentPlacement = (r: ModelRequestRecord): Placement | null => {
    const root = r.agentId ? roots.get(r.agentId) : null;
    return (root ? placement.get(root) : null) ?? null;
  };

  // Causal attribution over the main-thread chain.
  const compactions = set.events.filter((e) => e.kind === 'compaction');
  const causalRequests: CausalRequest[] = mainRequests.map((r, i) => {
    const previous = mainRequests[i - 1];
    const here = requestOrdered(r);
    const afterCompaction = compactions.some(
      (c) => comparePosition(c, here) < 0 && (!previous || comparePosition(requestOrdered(previous), c) < 0),
    );
    const p = placement.get(r.messageId);
    return {
      usage: r.usage,
      counted: isOwned(r),
      taskIndex: p?.taskIndex ?? -1,
      occurrenceIndex: p?.occurrenceIndex ?? -1,
      callsTools: r.toolUseIds.length > 0,
      afterCompaction,
    };
  });
  const causal = attributeCausal(causalRequests, segmented.map((s) => s.occurrences.length));

  const toolCallIds = (requests: ModelRequestRecord[]): Set<string> => {
    const messageIds = new Set(requests.map((r) => r.messageId));
    return new Set([
      ...requests.flatMap((r) => r.toolUseIds),
      ...set.toolCalls.filter((c) => messageIds.has(c.messageId)).map((c) => c.toolUseId),
    ]);
  };

  const lastTaskIndex = drafts.length - 1;
  const tasks = drafts.map((draft, taskIndex): TaskModel => {
    const seg = segmented[taskIndex] as (typeof segmented)[number];
    const ownedMain = draft.requests.filter(isOwned);
    const taskAgents = agentRequests.filter((r) => agentPlacement(r)?.taskIndex === taskIndex);
    const taskRequests = [...ownedMain, ...taskAgents].sort((a, b) => compareTime(a.startedAt, b.startedAt));

    const occurrences = seg.occurrences.map((occ, occurrenceIndex): StepOccurrence => {
      const own = ownedMain.filter((r) => placement.get(r.messageId)?.occurrenceIndex === occurrenceIndex);
      const spawned = taskAgents.filter((r) => agentPlacement(r)?.occurrenceIndex === occurrenceIndex);
      const causalAgents = spawned.reduce((sum, r) => sum + totalProcessedTokens(r.usage), 0);
      return {
        ...occ,
        agentIds: unique(spawned.flatMap((r) => (r.agentId ? [r.agentId] : []))),
        requestUsage: sumUsage([...own, ...spawned].map((r) => r.usage)),
        causalTokens: (causal[taskIndex]?.occurrenceTokens[occurrenceIndex] ?? 0) + causalAgents,
      };
    });

    const buckets = causal[taskIndex]?.buckets;
    const causalBuckets = (['inherited_context', 'prompt_and_instructions', 'context_rebase'] as const)
      .map((kind) => ({ kind, tokens: buckets?.[kind] ?? 0 }))
      .filter((b) => b.tokens !== 0);

    const endedAt = taskEndedAt(draft, taskAgents.map((r) => r.endedAt));
    const defs = loadedSkills(draft, set);
    const skillNames: string[] = [];
    const named = [
      ...draft.requests.map((r) => ({ name: r.skillName, at: requestOrdered(r) })),
      ...defs.map((d) => ({ name: d.skillName, at: d.at })),
    ].sort((a, b) => comparePosition(a.at, b.at));
    for (const { name } of named) {
      if (name && !skillNames.some((existing) => sameSkill(existing, name))) skillNames.push(name);
    }

    const skillDefinitions: TaskModel['skillDefinitions'] = [];
    for (const d of defs.filter((x) => x.declaredSteps.length > 0)) {
      if (!skillDefinitions.some((s) => s.skillName === d.skillName && s.definitionSignature === d.definitionSignature)) {
        skillDefinitions.push({ skillName: d.skillName, definitionSignature: d.definitionSignature, declaredSteps: d.declaredSteps });
      }
    }

    return {
      id: `${key}:${taskIndex}`,
      sessionKey: key,
      ordinal: taskIndex,
      promptId: draft.opener.promptId,
      kind: draft.opener.turnKind === 'slash_command' ? 'slash_command' : 'prompt',
      title: taskTitle(draft, taskIndex),
      startedAt: draft.opener.at,
      endedAt,
      ...taskDuration(draft, endedAt),
      status: taskStatus(draft, endedAt, taskIndex === lastTaskIndex, input.now),
      models: unique(taskRequests.map((r) => r.model)),
      skillNames,
      skillDefinitions,
      unmarkedDeclaredStepIds: seg.unmarkedDeclaredStepIds,
      segmentation: seg.segmentation,
      usage: sumUsage(taskRequests.map((r) => r.usage)),
      usageByModel: usageByModel(taskRequests),
      modelRequestCount: taskRequests.length,
      toolCallCount: toolCallIds(taskRequests).size,
      agentRunCount: unique(taskAgents.map((r) => r.agentId)).length,
      steps: occurrences,
      causalBuckets,
    };
  });

  // Reconciliation against the provider counters.
  const reconciliation = reconcile({
    transcriptByModel: usageByModel(ownedRequests),
    snapshots: set.reports.map((r) => r.byModel),
    forkParent: input.forkParent,
  });

  // Session metadata and activity span.
  const times: IsoTimestamp[] = [
    ...ownedRequests.flatMap((r) => [r.startedAt, r.endedAt]),
    ...set.turns.map((t) => t.at),
    ...set.events.map((e) => e.at),
  ];
  const firstActivityAt = times.reduce((a, b) => minTime(a, b), times[0] ?? input.now);
  const lastActivityAt = times.reduce((a, b) => maxTime(a, b), times[0] ?? input.now);
  const firstPrompt = drafts.find((d) => d.opener.turnKind === 'prompt' && d.opener.textPreview?.trim())?.opener.textPreview?.trim() ?? null;
  const cwd = latestMeta(set, (m) => m.cwd);
  const sentRefs = new Set(set.requests.map((r) => r.requestRef).filter((ref): ref is string => ref !== null));

  return {
    key,
    provider: input.provider,
    sessionId: input.sessionId,
    ...pickTitle(set, firstPrompt, input.sessionId),
    projectPath: cwd,
    projectName: cwd ? basename(cwd) : null,
    gitBranch: latestMeta(set, (m) => m.gitBranch),
    cliVersion: latestMeta(set, (m) => m.cliVersion),
    firstActivityAt,
    lastActivityAt,
    durationMs: tasks.reduce((sum, t) => sum + t.durationMs, 0),
    forkedFromSessionId: input.forkParent?.sessionId ?? null,
    inheritedMessageCount: set.requests.filter((r) => inherited.has(r.messageId)).length,
    models: unique([...ownedRequests].sort((a, b) => compareTime(a.startedAt, b.startedAt)).map((r) => r.model)),
    tasks,
    usage: sumUsage(ownedRequests.map((r) => r.usage)),
    reconciliation,
    modelRequestCount: ownedRequests.length,
    toolCallCount: toolCallIds(ownedRequests).size,
    requestsWithoutUsage: set.sent.filter((s) => !sentRefs.has(s.requestRef)).length,
  };
}
