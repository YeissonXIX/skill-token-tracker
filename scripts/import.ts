import { getIngestService } from '@/collection/runtime';
import { getDb, resolveDbPath } from '@/persistence/db';

async function main(): Promise<void> {
  getDb();
  console.log(`Importing into ${resolveDbPath()} ...`);
  const summary = await getIngestService().ingestAll();
  console.log(
    [
      `files scanned:    ${summary.filesScanned} (ingested ${summary.filesIngested}, unchanged ${summary.filesSkipped}, missing ${summary.filesMissing})`,
      `lines processed:  ${summary.linesProcessed}`,
      `line errors:      ${summary.importErrors}`,
      `sessions rebuilt: ${summary.sessionsRebuilt}`,
      `errors:           ${summary.errors.length}`,
      `elapsed:          ${(summary.elapsedMs / 1000).toFixed(1)} s`,
    ].join('\n'),
  );
  for (const message of summary.errors.slice(0, 20)) console.error(`  - ${message}`);
  process.exitCode = summary.errors.length > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
