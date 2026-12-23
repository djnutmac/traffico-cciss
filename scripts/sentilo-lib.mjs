/**
 * Funzioni condivise (GitHub Action + Cloudflare Worker) per leggere
 * l'API REST ufficiale di Sentilo e produrre un "snapshot" normalizzato.
 *
 * API usate (documentazione Sentilo):
 *   GET {api}/catalog              -> provider e sensori autorizzati (con location)
 *   GET {api}/data/{provider}?limit=1 -> ultima osservazione di ogni sensore del provider
 * Autenticazione: header IDENTITY_KEY con il token dell'applicazione.
 */

export function parseLocation(loc) {
  if (!loc || typeof loc !== 'string') return null;
  // Formato Sentilo: "lat lon" ; più punti separati da virgola -> prendo il primo
  const first = loc.split(',')[0].trim();
  const parts = first.split(/\s+/).map(Number);
  if (parts.length < 2 || parts.some(n => !Number.isFinite(n))) return null;
  const [lat, lng] = parts;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}

export function parseSentiloTimestamp(ts) {
  // "dd/MM/yyyyTHH:mm:ss" (UTC)
  const m = /^(\d{2})\/(\d{2})\/(\d{4})T(\d{2}):(\d{2}):(\d{2})/.exec(ts || '');
  if (!m) return null;
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
}

async function getJson(url, token, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'IDENTITY_KEY': token, 'Accept': 'application/json' },
      signal: ctrl.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} su ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx]); } catch (e) { out[idx] = { error: String(e.message || e) }; }
    }
  });
  await Promise.all(workers);
  return out;
}

export async function fetchCatalog(apiUrl, token) {
  const base = apiUrl.replace(/\/+$/, '');
  return getJson(`${base}/catalog`, token);
}

export async function buildSnapshot({ apiUrl, token, catalog, concurrency = 6 }) {
  const base = apiUrl.replace(/\/+$/, '');
  const cat = catalog || await fetchCatalog(base, token);
  const providers = (cat.providers || []).filter(p => p && p.provider);

  // indice sensori dal catalogo
  const sensors = new Map();
  for (const p of providers) {
    for (const s of p.sensors || []) {
      if (!s.sensor) continue;
      const loc = parseLocation(s.location);
      sensors.set(`${p.provider}|${s.sensor}`, {
        id: s.sensor,
        provider: p.provider,
        component: s.component || s.sensor,
        componentType: s.componentType || 'generic',
        componentDesc: s.componentDesc || '',
        type: s.type || '',
        unit: s.unit || '',
        description: s.description || '',
        lat: loc ? loc[0] : null,
        lng: loc ? loc[1] : null,
        value: null,
        time: null
      });
    }
  }

  const errors = [];
  const results = await mapLimit(providers.map(p => p.provider), concurrency, async (prov) => {
    const data = await getJson(`${base}/data/${encodeURIComponent(prov)}?limit=1`, token);
    return { prov, data };
  });

  for (const r of results) {
    if (!r || r.error) { if (r) errors.push(r.error); continue; }
    for (const s of (r.data && r.data.sensors) || []) {
      const key = `${r.prov}|${s.sensor}`;
      const obs = (s.observations || [])[0];
      if (!obs) continue;
      const item = sensors.get(key) || {
        id: s.sensor, provider: r.prov, component: s.sensor, componentType: 'generic',
        componentDesc: '', type: '', unit: '', description: '', lat: null, lng: null
      };
      item.value = obs.value;
      item.time = Number(obs.time) || parseSentiloTimestamp(obs.timestamp);
      // posizione dell'osservazione (sensori mobili) se presente
      const ol = parseLocation(obs.location);
      if (ol) { item.lat = ol[0]; item.lng = ol[1]; }
      sensors.set(key, item);
    }
  }

  const list = [...sensors.values()].filter(s => s.lat !== null && s.lng !== null);
  return {
    source: 'sentilo-api',
    generatedAt: new Date().toISOString(),
    providers: providers.length,
    errors: errors.slice(0, 20),
    sensors: list
  };
}
