import { type NextRequest, NextResponse } from 'next/server';
import { DemoStartSchema, createRateLimiter, demoKeyMatches, isDemoAction } from '@/lib/demo-auth';
import { apiBaseUrl } from '@/lib/proxy';

const UPSTREAM_TIMEOUT_MS = 15_000;
const allow = createRateLimiter(30, 60_000);

/** POST /api/demo/{start|stop|reset}: demo controls, guarded by DEMO_ACCESS_KEY. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!isDemoAction(action)) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const client = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!allow(client)) return NextResponse.json({ error: 'too many requests' }, { status: 429 });

  const accessKey = process.env.DEMO_ACCESS_KEY;
  const adminKey = process.env.ADMIN_API_KEY;
  if (!accessKey || !adminKey) return NextResponse.json({ error: 'demo controls are not configured on this dashboard' }, { status: 503 });
  if (!demoKeyMatches(accessKey, req.headers.get('x-demo-key'))) return NextResponse.json({ error: 'wrong demo access key' }, { status: 401 });

  let body: string | undefined;
  if (action === 'start') {
    const parsed = DemoStartSchema.safeParse(await req.json().catch(() => undefined));
    if (!parsed.success) return NextResponse.json({ error: 'invalid start request' }, { status: 400 });
    body = JSON.stringify(parsed.data);
  }

  try {
    const upstream = await fetch(`${apiBaseUrl()}/admin/demo/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-key': adminKey },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const payload: unknown = await upstream.json().catch(() => ({ error: `HTTP ${upstream.status}` }));
    // A 401 here means the dashboard's ADMIN_API_KEY does not match the API's; say so plainly.
    if (upstream.status === 401) return NextResponse.json({ error: 'dashboard ADMIN_API_KEY does not match the API' }, { status: 502 });
    return NextResponse.json(payload, { status: upstream.status });
  } catch {
    return NextResponse.json({ error: 'Pala API unreachable' }, { status: 502 });
  }
}
