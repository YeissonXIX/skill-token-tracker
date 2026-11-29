/**
 * Read models consumed by the UI. Contract between services and screens.
 * Owned by the architect (Opus).
 */
import type {
  CausalBucket,
  DeclaredStep,
  IsoTimestamp,
  Precision,
  ReconciliationModel,
  ReconciliationStatus,
  StepOccurrence,
  TaskStatus,
  TokenUsage,
  ToolCallStatus,
} from '@/core/domain/types';

export interface PageRequest {
  page: number; // 1-based
  pageSize: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
}

export type SessionSort = 'recent_activity' | 'total_tokens';

export interface SessionListQuery extends PageRequest {
  search?: string; // matches title, project name, session id prefix
  project?: string;
  provider?: string;
  model?: string;
  from?: IsoTimestamp; // last activity >= from
  to?: IsoTimestamp; // last activity <= to
  sort: SessionSort;
}

export interface SessionListItem {
  sessionKey: string;
  sessionId: string;
  title: string;
  projectName: string | null;
  provider: string;
  primaryModel: string | null;
  models: string[];
  createdAt: IsoTimestamp;
  lastActivityAt: IsoTimestamp;
  taskCount: number;
  /** Transcript total processed tokens (exact). */
  totalTokens: number;
  /** Unattributed auxiliary tokens from reconciliation. */
  auxiliaryTokens: number;
  durationMs: number;
  reconciliationStatus: ReconciliationStatus;
  isActive: boolean;
}

export interface SessionListSummary {
  totalSessions: number;
  totalTasks: number;
  totalTokens: number;
  totalAuxiliaryTokens: number;
  totalDurationMs: number;
}

export interface FilterOptions {
  projects: string[];
  providers: string[];
  models: string[];
}

export interface TaskListItem {
  taskId: string;
  ordinal: number;
  title: string;
  models: string[];
  skillNames: string[];
  startedAt: IsoTimestamp;
  usage: TokenUsage;
  totalTokens: number;
  durationMs: number;
  durationSource: 'reported' | 'derived';
  toolCallCount: number;
  modelRequestCount: number;
  status: TaskStatus;
  segmentation: 'markers' | 'inferred' | 'none';
}

export interface SessionDetail {
  sessionKey: string;
  sessionId: string;
  title: string;
  projectName: string | null;
  projectPath: string | null;
  provider: string;
  models: string[];
  gitBranch: string | null;
  createdAt: IsoTimestamp;
  lastActivityAt: IsoTimestamp;
  durationMs: number;
  usage: TokenUsage;
  totalTokens: number;
  taskCount: number;
  toolCallCount: number;
  modelRequestCount: number;
  forkedFromSessionId: string | null;
  inheritedMessageCount: number;
  reconciliation: ReconciliationModel;
  isActive: boolean;
  tasks: TaskListItem[];
}

export interface ToolCallView {
  toolUseId: string;
  name: string;
  label: string | null;
  at: IsoTimestamp;
  durationMs: number | null;
  status: ToolCallStatus;
  resultBytes: number | null;
  spawnedAgentId: string | null;
}

export interface ModelRequestView {
  messageId: string;
  agentId: string | null;
  model: string;
  startedAt: IsoTimestamp;
  durationMs: number | null;
  usage: TokenUsage;
  totalTokens: number;
  stopReason: string | null;
  skillName: string | null;
  stepMarkers: string[];
  toolCalls: ToolCallView[];
  /** Inherited from a fork parent: shown, not counted. */
  isInherited: boolean;
}

export interface AgentRunView {
  agentId: string;
  agentType: string | null;
  description: string | null;
  model: string | null;
  depth: number;
  usage: TokenUsage;
  totalTokens: number;
  modelRequestCount: number;
  requests: ModelRequestView[];
}

export interface StepView {
  occurrence: StepOccurrence;
  /** requestUsage total processed tokens. */
  totalTokens: number;
  /** Share of the task's total processed tokens (0..1). */
  share: number;
  requests: ModelRequestView[];
  agentRuns: AgentRunView[];
}

/** Steps grouped by step id across occurrences (repeated steps aggregated). */
export interface StepAggregateView {
  key: string; // skillName + stepIds, or occurrence kind
  label: string;
  skillName: string | null;
  occurrenceCount: number;
  totalTokens: number;
  causalTokens: number;
  share: number;
  precision: Precision; // weakest precision among occurrences
}

export type TimelineEvent =
  | { kind: 'model_request'; at: IsoTimestamp; request: ModelRequestView; stepOccurrenceId: string | null }
  | { kind: 'tool_call'; at: IsoTimestamp; call: ToolCallView; stepOccurrenceId: string | null }
  | { kind: 'tool_result'; at: IsoTimestamp; call: ToolCallView; stepOccurrenceId: string | null }
  | { kind: 'subagent'; at: IsoTimestamp; run: AgentRunView; stepOccurrenceId: string | null }
  | { kind: 'compaction'; at: IsoTimestamp; trigger: string | null; preTokens: number | null; postTokens: number | null }
  | { kind: 'interruption'; at: IsoTimestamp }
  | { kind: 'api_error'; at: IsoTimestamp; message: string | null };

export interface TaskDetail {
  sessionKey: string;
  sessionTitle: string;
  taskId: string;
  ordinal: number;
  title: string;
  status: TaskStatus;
  startedAt: IsoTimestamp;
  durationMs: number;
  durationSource: 'reported' | 'derived';
  models: string[];
  skillNames: string[];
  skillDefinitions: Array<{ skillName: string; definitionSignature: string; declaredSteps: DeclaredStep[] }>;
  unmarkedDeclaredStepIds: Array<{ skillName: string; stepId: string }>;
  segmentation: 'markers' | 'inferred' | 'none';
  usage: TokenUsage;
  totalTokens: number;
  usageByModel: Record<string, TokenUsage>;
  /** Usage per agent: key 'main' for the main thread, else agentId. Sums to usage. */
  usageByAgent: Array<{ agentKey: string; label: string; model: string | null; usage: TokenUsage; totalTokens: number }>;
  toolCallCount: number;
  modelRequestCount: number;
  steps: StepView[];
  stepAggregates: StepAggregateView[];
  causalBuckets: CausalBucket[];
  timeline: TimelineEvent[];
  sessionReconciliationStatus: ReconciliationStatus;
}

export interface SyncStatus {
  lastSyncAt: IsoTimestamp | null;
  filesTracked: number;
  importErrors: number;
  isWatching: boolean;
}
