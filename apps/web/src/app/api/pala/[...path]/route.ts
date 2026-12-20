import { type NextRequest, NextResponse } from 'next/server';
import { apiBaseUrl, forwardedQuery, isAllowedApiPath } from '@/lib/proxy';

const UPSTREAM_TIMEOUT_MS = 8_000;
const PASS_HEADERS = ['content-type', 'cache-control', 'content-length'];

/** Read-only proxy to the Pala API for the dashboard's own pages. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!isAllowedApiPath(path)) return NextResponse.json({ error: 'not found' }, { status: 404 });

  let base: string;
  try {
    base = apiBaseUrl();
  } catch {
    return NextResponse.json({ error: 'dashboard misconfigured: PALA_API_URL' }, { status: 500 });
  }

  try {
    // Server-side only: the read key never reaches the browser (no NEXT_PUBLIC_ prefix).
    const readKey = process.env.PALA_API_READ_KEY?.trim();
    const upstream = await fetch(`${base}/${path.join('/')}${forwardedQuery(req.nextUrl.searchParams)}`, {
      cache: 'no-store',
      headers: readKey ? { 'x-read-key': readKey } : {},
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const headers = new Headers();
    for (const name of PASS_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: 'Pala API unreachable' }, { status: 502 });
  }
}
