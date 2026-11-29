/**
 * Step segmentation (docs/metrics.md section 4).
 *
 * Partitions the main-thread requests of one task into step occurrences. Every request
 * belongs to exactly one occurrence. Usage, agents and causal tokens are filled in later
 * by the session builder; here they are zero / empty.
 */
import type {
  DeclaredStep,
  ModelRequestRecord,
  Precision,
  StepOccurrence,
  StepOccurrenceKind,
  TaskModel,
} from '@/core/domain/types';
import { comparePosition, type Ordered } from '@/core/order';
import { emptyUsage } from '@/core/usage/token-usage';
import { requestOrdered } from './tasks';

/** A skill definition injected into the task (from a `skill_content` turn). */
export interface LoadedSkill {
  skillName: string;
  definitionSignature: string;
  declaredSteps: DeclaredStep[];
  at: Ordered;
}

export interface SegmentedSteps {
  segmentation: TaskModel['segmentation'];
  occurrences: StepOccurrence[];
  unmarkedDeclaredStepIds: TaskModel['unmarkedDeclaredStepIds'];
}

interface Draft {
  kind: StepOccurrenceKind;
  stepIds: string[];
  label: string;
  skillName: string | null;
  precision: Precision;
  isRepeat: boolean;
  isOutOfOrder: boolean;
  isUndeclared: boolean;
  requests: ModelRequestRecord[];
  /** Declared index of each step id (null when undeclared), parallel to stepIds. */
  declaredIndexes: Array<number | null>;
  possibleUnmarkedStepIds: string[];
}

function baseName(skill: string): string {
  const colon = skill.lastIndexOf(':');
  return colon >= 0 ? skill.slice(colon + 1) : skill;
}

/** `plugin:skill` and `skill` name the same skill. */
export function sameSkill(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return a === b || baseName(a) === baseName(b);
}

function lastLoadedBefore(defs: LoadedSkill[], at: Ordered): LoadedSkill | null {
  let found: LoadedSkill | null = null;
  for (const def of defs) if (comparePosition(def.at, at) <= 0) found = def;
  return found;
}

/** Definition that applies to a request of `skillName`: the latest loaded before it. */
function definitionFor(defs: LoadedSkill[], skillName: string | null, at: Ordered): LoadedSkill | null {
  const matching = defs.filter((d) => sameSkill(d.skillName, skillName));
  const pool = skillName !== null ? matching : defs;
  return lastLoadedBefore(pool, at) ?? pool[0] ?? null;
}

function openingSkill(request: ModelRequestRecord, defs: LoadedSkill[]): string | null {
  if (request.skillName) return request.skillName;
  const at = requestOrdered(request);
  return (lastLoadedBefore(defs, at) ?? defs[defs.length - 1])?.skillName ?? null;
}

function newDraft(kind: StepOccurrenceKind, label: string, precision: Precision, skillName: string | null, request: ModelRequestRecord): Draft {
  return {
    kind,
    stepIds: [],
    label,
    skillName,
    precision,
    isRepeat: false,
    isOutOfOrder: false,
    isUndeclared: false,
    requests: [request],
    declaredIndexes: [],
    possibleUnmarkedStepIds: [],
  };
}

function hasNarration(r: ModelRequestRecord): boolean {
  return r.narrationPreview !== null && r.toolUseIds.length > 0 && r.stepMarkers.length === 0;
}

function markedDrafts(requests: ModelRequestRecord[], defs: LoadedSkill[]): Draft[] {
  const drafts: Draft[] = [];
  let current: Draft | null = null;
  const executed = new Set<string>();
  const highestIndex = new Map<string, number>();

  for (const request of requests) {
    if (request.stepMarkers.length === 0) {
      if (current) current.requests.push(request);
      else {
        current = newDraft('setup', 'Setup', 'exact', openingSkill(request, defs), request);
        drafts.push(current);
      }
      continue;
    }
    const skillName = openingSkill(request, defs);
    const def = definitionFor(defs, skillName, requestOrdered(request));
    const declared = new Map(def?.declaredSteps.map((s) => [s.id, s]) ?? []);
    const ids = request.stepMarkers.filter((id) => id !== 'end');

    if (ids.length === 0) {
      current = newDraft('wrap_up', 'Wrap-up', 'exact', skillName, request);
      drafts.push(current);
      continue;
    }
    current = newDraft('marked', '', 'exact', skillName, request);
    current.stepIds = ids;
    current.declaredIndexes = ids.map((id) => declared.get(id)?.index ?? null);
    current.label = ids.map((id) => declared.get(id)?.name ?? id).join(' + ');
    const skillKey = skillName ?? '';
    const highest = highestIndex.get(skillKey) ?? -1;
    current.isRepeat = ids.some((id) => executed.has(`${skillKey}|${id}`));
    current.isOutOfOrder = current.declaredIndexes.some((i) => i !== null && i < highest);
    current.isUndeclared = def !== null && ids.some((id) => !declared.has(id));
    for (const id of ids) executed.add(`${skillKey}|${id}`);
    for (const i of current.declaredIndexes) if (i !== null && i > (highestIndex.get(skillKey) ?? -1)) highestIndex.set(skillKey, i);
    drafts.push(current);
  }
  return drafts;
}

function inferredDrafts(requests: ModelRequestRecord[], defs: LoadedSkill[]): Draft[] {
  const drafts: Draft[] = [];
  let current: Draft | null = null;
  for (const request of requests) {
    if (hasNarration(request)) {
      current = newDraft('inferred', request.narrationPreview ?? '', 'estimated', openingSkill(request, defs), request);
      drafts.push(current);
    } else if (current) {
      current.requests.push(request);
    } else {
      current = newDraft('unsegmented', 'Unsegmented', 'unattributed', openingSkill(request, defs), request);
      drafts.push(current);
    }
  }
  return drafts;
}

/** Declared steps without a marker that may have run inside a neighbouring marked occurrence. */
function assignPossibleUnmarked(drafts: Draft[], defs: LoadedSkill[], hasMarker: (skill: string, id: string) => boolean): void {
  const skills = new Map<string, LoadedSkill>();
  for (const def of defs) skills.set(def.skillName, def);
  const setup = drafts.find((d) => d.kind === 'setup');

  for (const def of skills.values()) {
    const unmarked = def.declaredSteps.filter((s) => !hasMarker(def.skillName, s.id));
    if (unmarked.length === 0) continue;
    const usable = drafts.filter(
      (d) => d.kind === 'marked' && sameSkill(d.skillName, def.skillName) && d.declaredIndexes.some((i) => i !== null),
    );
    const bounds = usable.map((d) => {
      const indexes = d.declaredIndexes.filter((i): i is number => i !== null);
      return { draft: d, min: Math.min(...indexes), max: Math.max(...indexes) };
    });
    const first = bounds[0];
    if (!first) continue;
    if (setup) {
      for (const u of unmarked) if (u.index < first.min) setup.possibleUnmarkedStepIds.push(u.id);
    }
    bounds.forEach((a, i) => {
      const nextMin = bounds[i + 1]?.min ?? Number.POSITIVE_INFINITY;
      for (const u of unmarked) {
        if (u.index > a.max && u.index < nextMin) a.draft.possibleUnmarkedStepIds.push(u.id);
      }
    });
  }
}

export function segmentSteps(taskId: string, requests: ModelRequestRecord[], defs: LoadedSkill[]): SegmentedSteps {
  const hasMarkers = requests.some((r) => r.stepMarkers.length > 0);
  const hasNarrated = requests.some(hasNarration);
  const segmentation: SegmentedSteps['segmentation'] =
    requests.length === 0 ? 'none' : hasMarkers ? 'markers' : hasNarrated ? 'inferred' : 'none';

  let drafts: Draft[];
  if (requests.length === 0) drafts = [];
  else if (hasMarkers) drafts = markedDrafts(requests, defs);
  else if (hasNarrated) drafts = inferredDrafts(requests, defs);
  else {
    const first = requests[0] as ModelRequestRecord;
    drafts = [newDraft('unsegmented', 'Unsegmented', 'unattributed', openingSkill(first, defs), first)];
    drafts[0]?.requests.push(...requests.slice(1));
  }

  const hasMarker = (skill: string, id: string): boolean => drafts.some(
    (d) => sameSkill(d.skillName, skill) && d.stepIds.includes(id),
  );
  assignPossibleUnmarked(drafts, defs, hasMarker);

  const occurrences = drafts.map((d, ordinal): StepOccurrence => {
    const first = d.requests[0] as ModelRequestRecord;
    const last = d.requests[d.requests.length - 1] as ModelRequestRecord;
    const possible = d.possibleUnmarkedStepIds;
    const estimatedByGap = possible.length > 0;
    return {
      id: `${taskId}:${ordinal}`,
      taskId,
      ordinal,
      kind: d.kind,
      stepIds: d.stepIds,
      label: d.label,
      skillName: d.skillName,
      precision: estimatedByGap && d.precision === 'exact' ? 'estimated' : d.precision,
      precisionNote: estimatedByGap
        ? `Declared steps without a marker may have run here: ${possible.join(', ')}.`
        : d.kind === 'inferred'
          ? 'Phase inferred from assistant narration; the skill has no step markers.'
          : d.kind === 'unsegmented'
            ? 'No step markers or narration: the task cannot be split.'
            : null,
      possibleUnmarkedStepIds: possible,
      isRepeat: d.isRepeat,
      isOutOfOrder: d.isOutOfOrder,
      isUndeclared: d.isUndeclared,
      startedAt: first.startedAt,
      endedAt: last.endedAt,
      messageIds: d.requests.map((r) => r.messageId),
      agentIds: [],
      requestUsage: emptyUsage(),
      causalTokens: 0,
    };
  });

  const unmarked: SegmentedSteps['unmarkedDeclaredStepIds'] = [];
  const seenSkills = new Map<string, LoadedSkill>();
  for (const def of defs) seenSkills.set(def.skillName, def);
  for (const def of seenSkills.values()) {
    for (const step of def.declaredSteps) {
      if (!hasMarker(def.skillName, step.id)) unmarked.push({ skillName: def.skillName, stepId: step.id });
    }
  }
  return { segmentation, occurrences, unmarkedDeclaredStepIds: unmarked };
}
