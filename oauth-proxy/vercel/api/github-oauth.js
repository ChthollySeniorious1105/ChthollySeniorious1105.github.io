/**
 * Vercel Serverless Function: GitHub OAuth Token Exchange Proxy
 *
 * Environment variables (set in Vercel Project Settings -> Environment Variables):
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

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : 'https://bestchtholly.com';

  res.setHeader('Access-Control-Allow-Origin', allowed);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    res.status(403).json({ error: 'Origin Not Allowed' });
    return;
  }

  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!code) {
    res.status(400).json({ error: 'Missing code' });
    return;
  }

  const ghRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  const data = await ghRes.json();
  if (!ghRes.ok || !data.access_token) {
    res.status(400).json({ error: data.error_description || data.error || 'OAuth exchange failed' });
    return;
  }

  res.status(200).json({
    access_token: data.access_token,
    token_type: data.token_type,
    scope: data.scope,
  });
}
