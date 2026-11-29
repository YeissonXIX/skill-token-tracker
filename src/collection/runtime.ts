import { buildSession, mergeModelRequest, resolveForks } from '@/core';
import { getDb } from '@/persistence/db';
import { getAdapters } from '@/providers/registry';
import { createIngestService, type IngestService } from './ingest-service';

const globalForIngest = globalThis as unknown as { __sttIngestService?: IngestService };

/** Process-wide ingest service wired to the real DB, adapters and core. */
export function getIngestService(): IngestService {
  if (!globalForIngest.__sttIngestService) {
    globalForIngest.__sttIngestService = createIngestService({
      db: getDb(),
      adapters: getAdapters(),
      core: { buildSession, resolveForks, mergeModelRequest },
    });
  }
  return globalForIngest.__sttIngestService;
}
