/**
 * Fork detection (docs/metrics.md section 2, "Forks and ownership").
 *
 * `--fork-session` copies earlier records, with the same message ids, into a new session.
 * A copied message is owned by the parent only.
 */
import type { ForkRelation, ForkResolutionInput } from '@/core/domain/types';

interface PairRelation {
  parent: string;
  child: string;
  shared: Set<string>;
  parentReportAtBranchLine: number | null;
}

interface Branching {
  firstShared: number;
  lastShared: number;
  /** First request after the first shared one that is not shared. Infinity when none. */
  firstNonShared: number;
}

function branching(session: ForkResolutionInput, shared: Set<string>): Branching {
  const sharedLines = session.requests.filter((r) => shared.has(r.messageId)).map((r) => r.line);
  const firstShared = Math.min(...sharedLines);
  const nonShared = session.requests
    .filter((r) => !shared.has(r.messageId) && r.line > firstShared)
    .map((r) => r.line);
  return {
    firstShared,
    lastShared: Math.max(...sharedLines),
    firstNonShared: nonShared.length > 0 ? Math.min(...nonShared) : Number.POSITIVE_INFINITY,
  };
}

/** The parent has a report between its first shared request and its first non-shared one. */
function hasReportAtBranch(session: ForkResolutionInput, b: Branching): boolean {
  return session.reportLines.some((line) => line > b.firstShared && line < b.firstNonShared);
}

function pickParent(a: ForkResolutionInput, b: ForkResolutionInput, shared: Set<string>): [ForkResolutionInput, ForkResolutionInput] {
  const reportA = hasReportAtBranch(a, branching(a, shared));
  const reportB = hasReportAtBranch(b, branching(b, shared));
  if (reportA !== reportB) return reportA ? [a, b] : [b, a];
  const birthA = a.fileBirthtimeMs;
  const birthB = b.fileBirthtimeMs;
  if (birthA !== null && birthB !== null && birthA !== birthB) return birthA < birthB ? [a, b] : [b, a];
  return a.sessionId < b.sessionId ? [a, b] : [b, a];
}

function reportLineAtBranch(parent: ForkResolutionInput, shared: Set<string>): number | null {
  const b = branching(parent, shared);
  // The report must cover every shared request, otherwise subtracting it would leave shared usage behind.
  const lines = parent.reportLines.filter((line) => line > b.lastShared && line < b.firstNonShared);
  return lines.length > 0 ? Math.max(...lines) : null;
}

function isSubset(small: Set<string>, ...bigs: Set<string>[]): boolean {
  return [...small].every((id) => bigs.every((big) => big.has(id)));
}

export function resolveForks(inputs: ForkResolutionInput[]): ForkRelation[] {
  const pairs: PairRelation[] = [];
  for (let i = 0; i < inputs.length; i++) {
    for (let j = i + 1; j < inputs.length; j++) {
      const a = inputs[i] as ForkResolutionInput;
      const b = inputs[j] as ForkResolutionInput;
      const idsB = new Set(b.requests.map((r) => r.messageId));
      const shared = new Set(a.requests.map((r) => r.messageId).filter((id) => idsB.has(id)));
      if (shared.size === 0) continue;
      const [parent, child] = pickParent(a, b, shared);
      pairs.push({
        parent: parent.sessionId,
        child: child.sessionId,
        shared,
        parentReportAtBranchLine: reportLineAtBranch(parent, shared),
      });
    }
  }

  // Two forks of the same parent share the parent's messages but are not related to each other.
  const find = (parent: string, child: string) => pairs.find((p) => p.parent === parent && p.child === child);
  const kept = pairs.filter(
    (p) =>
      !pairs.some((z) => {
        if (z.child !== p.parent) return false;
        const other = find(z.parent, p.child);
        return other !== undefined && isSubset(p.shared, z.shared, other.shared);
      }),
  );

  const relations: ForkRelation[] = [];
  for (const input of inputs) {
    const own = kept.filter((p) => p.child === input.sessionId);
    if (own.length === 0) continue;
    const nearest = [...own].sort((x, y) => y.shared.size - x.shared.size || (x.parent < y.parent ? -1 : 1))[0] as PairRelation;
    const inherited = new Set(own.flatMap((p) => [...p.shared]));
    relations.push({
      parentSessionId: nearest.parent,
      childSessionId: input.sessionId,
      inheritedMessageIds: input.requests.map((r) => r.messageId).filter((id) => inherited.has(id)),
      parentReportAtBranchLine: nearest.parentReportAtBranchLine,
    });
  }
  return relations;
}
