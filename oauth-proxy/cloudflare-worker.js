/**
 * Cloudflare Worker: GitHub OAuth Token Exchange Proxy
 *
 * Environment secrets (set via `wrangler secret put` or Cloudflare Dashboard):
 *   GITHUB_CLIENT_ID
 *   GITHUB_CLIENT_SECRET
 */

const ALLOWED_ORIGINS = new Set([
  'https://bestchtholly.com',
  'https://www.bestchtholly.com',
  'https://chthollyseniorious1105.github.io',
  'http://localhost:4321',
  'http://127.0.0.1:4321',
]);

function corsHeaders(origin) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://bestchtholly.com';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return Response.json({ error: 'Method Not Allowed' }, { status: 405, headers });
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return Response.json({ error: 'Origin Not Allowed' }, { status: 403, headers });
    }

    let code = '';
    try {
      const body = await request.json();
      code = typeof body?.code === 'string' ? body.code.trim() : '';
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400, headers });
    }

    if (!code) {
      return Response.json({ error: 'Missing code' }, { status: 400, headers });
    }

    const ghRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const data = await ghRes.json();
    if (!ghRes.ok || !data.access_token) {
      return Response.json(
        { error: data.error_description || data.error || 'OAuth exchange failed' },
        { status: 400, headers }
      );
    }

    return Response.json(
      {
        access_token: data.access_token,
        token_type: data.token_type,
        scope: data.scope,
      },
      { status: 200, headers }
    );
  },
};
