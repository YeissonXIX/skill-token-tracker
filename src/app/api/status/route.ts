import { getSyncStatus } from '@/collection/worker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json(getSyncStatus());
}
