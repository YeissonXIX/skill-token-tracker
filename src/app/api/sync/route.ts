import { getSyncStatus, runFullSync } from '@/collection/worker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(): Promise<Response> {
  try {
    await runFullSync();
    return Response.json(getSyncStatus());
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'sync failed' }, { status: 500 });
  }
}
