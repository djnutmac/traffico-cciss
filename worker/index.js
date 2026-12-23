/**
 * Cloudflare Worker: proxy CORS verso l'API Sentilo BCN.
 * Il token resta segreto sul Worker e non viene mai esposto nel browser.
 *
 * Endpoint:
 *   GET /snapshot  -> snapshot normalizzato (catalogo + ultime osservazioni)
 *   GET /health    -> stato
 *
 * Variabili: SENTILO_API_URL (var), SENTILO_TOKEN (secret), ALLOWED_ORIGIN (var, opzionale)
 */
import { buildSnapshot, fetchCatalog } from '../scripts/sentilo-lib.mjs';

const SNAPSHOT_TTL = 20;      // secondi
const CATALOG_TTL = 3600;     // secondi
let catalogCache = { at: 0, data: null };

function cors(env, extra = {}) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...extra
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env) });

    if (url.pathname === '/health') {
      return Response.json({ ok: true, configured: !!(env.SENTILO_API_URL && env.SENTILO_TOKEN) }, { headers: cors(env) });
    }

    if (url.pathname === '/snapshot') {
      if (!env.SENTILO_API_URL || !env.SENTILO_TOKEN) {
        return Response.json({ error: 'Worker non configurato (SENTILO_API_URL / SENTILO_TOKEN)' }, { status: 500, headers: cors(env) });
      }
      const cache = caches.default;
      const cacheKey = new Request(url.origin + '/snapshot');
      const cached = await cache.match(cacheKey);
      if (cached) {
        const r = new Response(cached.body, cached);
        Object.entries(cors(env)).forEach(([k, v]) => r.headers.set(k, v));
        return r;
      }
      try {
        const now = Date.now();
        if (!catalogCache.data || now - catalogCache.at > CATALOG_TTL * 1000) {
          catalogCache = { at: now, data: await fetchCatalog(env.SENTILO_API_URL, env.SENTILO_TOKEN) };
        }
        const snap = await buildSnapshot({ apiUrl: env.SENTILO_API_URL, token: env.SENTILO_TOKEN, catalog: catalogCache.data });
        snap.source = 'sentilo-live';
        const res = Response.json(snap, { headers: cors(env, { 'Cache-Control': `public, max-age=${SNAPSHOT_TTL}` }) });
        ctx.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      } catch (e) {
        return Response.json({ error: String(e.message || e) }, { status: 502, headers: cors(env) });
      }
    }

    return new Response('Sentilo BCN proxy: usa /snapshot', { status: 404, headers: cors(env) });
  }
};
