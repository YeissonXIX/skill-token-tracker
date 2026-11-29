import { decodeParam } from '@/lib/urls';
import { verifyUsage, VerificationError } from '@/services/usage-verification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_request: Request, { params }: { params: Promise<{ sessionKey: string }> }): Promise<Response> {
  const sessionKey = decodeParam((await params).sessionKey);
  try {
    return Response.json(await verifyUsage(sessionKey));
  } catch (error) {
    if (error instanceof VerificationError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: error instanceof Error ? error.message : 'verification failed' }, { status: 500 });
  }
}
