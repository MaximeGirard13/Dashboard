/*
 * Worker Cloudflare : sert la PWA (fichiers statiques de dist/) et expose
 * une petite API sous /api/*.
 */
import { handleCalendar } from './calendar-proxy.js';
import { handleSync } from './sync.js';
import { handleShelly } from './shelly.js';

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000; includeSubDomains'
};

function withHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === '/api/calendar') return withHeaders(await handleCalendar(request, ctx, env));
      if (pathname === '/api/sync') return withHeaders(await handleSync(request, env));
      if (pathname === '/api/shelly' || pathname.startsWith('/api/shelly/')) return withHeaders(await handleShelly(request, env, ctx));
      if (pathname === '/api/health') return withHeaders(Response.json({ ok: true, version: env.APP_VERSION || 'dev' }));
      if (pathname.startsWith('/api/')) return withHeaders(Response.json({ error: 'Introuvable' }, { status: 404 }));
    } catch (e) {
      console.error(e);
      return withHeaders(Response.json({ error: 'Erreur serveur' }, { status: 500 }));
    }
    return withHeaders(await env.ASSETS.fetch(request));
  }
};
