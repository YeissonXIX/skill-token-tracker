import { getDb } from '@/persistence/db';
import { countImportErrors } from '@/persistence/import-errors-repo';
import { countSourceFiles, latestScanAt } from '@/persistence/source-files-repo';
import { getAdapters } from '@/providers/registry';
import type { SyncStatus } from '@/services/types';
import type { IngestSummary } from './ingest-service';
import { getIngestService } from './runtime';
import { startWatcher, type Watcher } from './watcher';

const PERIODIC_SCAN_MS = 60_000;

interface WorkerState {
  started: boolean;
  watcher: Watcher | null;
  timer: NodeJS.Timeout | null;
  lastSyncAt: string | null;
}

const globalForWorker = globalThis as unknown as { __sttWorker?: WorkerState };

function state(): WorkerState {
  if (!globalForWorker.__sttWorker) {
    globalForWorker.__sttWorker = { started: false, watcher: null, timer: null, lastSyncAt: null };
  }
  return globalForWorker.__sttWorker;
}

function logSummary(label: string, summary: IngestSummary): void {
  if (summary.errors.length > 0) console.error(`[stt] ${label}: ${summary.errors.length} error(s), first: ${summary.errors[0]}`);
}

/** Full scan; used by the worker, the periodic safety net and POST /api/sync. */
export async function runFullSync(): Promise<IngestSummary> {
  const summary = await getIngestService().ingestAll();
  state().lastSyncAt = new Date().toISOString();
  return summary;
}

export function getSyncStatus(): SyncStatus {
  const db = getDb();
  const worker = state();
  return {
    lastSyncAt: worker.lastSyncAt ?? latestScanAt(db),
    filesTracked: countSourceFiles(db),
    importErrors: countImportErrors(db),
    isWatching: worker.watcher !== null,
  };
}

/** Idempotent: initial scan in the background, then watcher plus a 60 s safety-net scan. */
export function startIngestWorker(): void {
  const worker = state();
  if (worker.started) return;
  worker.started = true;

  void runFullSync()
    .then((summary) => logSummary('initial import', summary))
    .catch((error) => console.error('[stt] initial import failed:', error))
    .then(() => {
      const adapters = getAdapters();
      const roots = adapters.flatMap((adapter) => adapter.roots());
      worker.watcher = startWatcher({
        roots,
        onPaths: (paths) => {
          void getIngestService()
            .ingestPaths(paths)
            .then((summary) => {
              worker.lastSyncAt = new Date().toISOString();
              logSummary('incremental import', summary);
            })
            .catch((error) => console.error('[stt] incremental import failed:', error));
        },
      });
    });

  worker.timer = setInterval(() => {
    void runFullSync()
      .then((summary) => logSummary('periodic scan', summary))
      .catch((error) => console.error('[stt] periodic scan failed:', error));
  }, PERIODIC_SCAN_MS);
  worker.timer.unref();
}
