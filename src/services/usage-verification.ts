import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { ReconciliationModel } from '@/core/domain/types';
import { compareUsage, type UsageVerification } from '@/core/attribution/usage-verification';
import { getDb } from '@/persistence/db';
import { str } from '@/persistence/mappers';
import { queryLastProviderReport, queryMainSourceFile } from '@/persistence/read/provider-report';
import { querySessionRow } from '@/persistence/read/sessions';
import { runClaudeUsage } from '@/verification/claude-usage';

export interface UsageVerificationResult extends UsageVerification {
  checkedAt: string;
  modelRequests: 0;
  apiDurationMs: 0;
}

export class VerificationError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 | 500,
  ) {
    super(message);
  }
}

/** Runs Claude Code's `/usage` on a copy of the session transcript and compares it with the tracker. */
export async function verifyUsage(sessionKey: string, db: DatabaseSync = getDb()): Promise<UsageVerificationResult> {
  const row = querySessionRow(db, sessionKey);
  if (!row) throw new VerificationError('Session not found.', 404);
  const sessionId = str(row, 'session_id');
  const main = queryMainSourceFile(db, sessionId);
  if (!main || main.missingOnDisk || !fs.existsSync(main.absolutePath)) {
    throw new VerificationError('The session transcript is no longer on disk.', 409);
  }
  const dir = main.absolutePath.replace(/\.jsonl$/, '');
  const subagentDir = dir !== main.absolutePath && fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? dir : null;
  const reconciliation = JSON.parse(str(row, 'reconciliation_json')) as ReconciliationModel;
  // Capture both tracker values before yielding to the CLI: a sync may finish while it runs.
  const trackerReport = queryLastProviderReport(db, sessionId);

  let report;
  try {
    report = await runClaudeUsage({ sessionId, mainFilePath: main.absolutePath, subagentDir });
  } catch (error) {
    throw new VerificationError(error instanceof Error ? error.message : 'Verification failed.', 500);
  }
  const comparison = compareUsage({
    claude: report.byModel,
    trackerReport,
    trackerTranscript: reconciliation.transcriptByModel,
  });
  return { ...comparison, checkedAt: report.checkedAt, modelRequests: report.modelRequests, apiDurationMs: report.apiDurationMs };
}
