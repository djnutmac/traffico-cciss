/* Sorgenti dati: proxy (tempo reale), file statico, demo. Tutte restituiscono
 * { source, generatedAt, sensors:[{id, provider, component, componentType,
 *   componentDesc, type, unit, description, lat, lng, value, time}] } */
(function () {
  'use strict';

  async function getJson(url) {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(url + sep + '_=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' su ' + url);
    return res.json();
  }

  function valid(snap) {
    return snap && Array.isArray(snap.sensors) && snap.sensors.length > 0;
  }

  // ---------- DEMO ----------
  const DEMO_TYPES = [
    { ct: 'noise', type: 'noise', unit: 'dBA', base: 60, amp: 12, n: 70, prov: 'DEMO_NOISE' },
    { ct: 'air_quality', type: 'no2', unit: 'µg/m³', base: 35, amp: 20, n: 25, prov: 'DEMO_AIR' },
    { ct: 'meteo', type: 'temperature', unit: '°C', base: 14, amp: 4, n: 20, prov: 'DEMO_METEO' },
    { ct: 'parking', type: 'parking', unit: '', base: 0.5, amp: 0.5, n: 80, prov: 'DEMO_PARKING', bool: true },
    { ct: 'traffic', type: 'traffic', unit: 'veh/h', base: 600, amp: 400, n: 35, prov: 'DEMO_TRAFFIC' },
    { ct: 'refuse_container', type: 'fill_level', unit: '%', base: 50, amp: 45, n: 60, prov: 'DEMO_WASTE' },
    { ct: 'people_flow', type: 'people_flow', unit: 'pers/h', base: 300, amp: 250, n: 20, prov: 'DEMO_FLOW' },
    { ct: 'soil_moisture', type: 'soil_moisture', unit: '%', base: 30, amp: 15, n: 25, prov: 'DEMO_PARKS' }
  ];
  let demoState = null;

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  function demoSnapshot() {
    const now = Date.now();
    if (!demoState) {
      const r = rng(42);
      demoState = [];
      DEMO_TYPES.forEach(function (t) {
        for (let i = 0; i < t.n; i++) {
          // punti dentro l'area urbana di Barcellona (approssimata)
          const lat = 41.355 + r() * 0.08;
          const lng = 2.105 + r() * 0.10 + (lat - 41.355) * 0.3;
          const id = t.prov + '-' + String(i + 1).padStart(3, '0');
          demoState.push({
            id: id, provider: t.prov, component: id, componentType: t.ct,
            componentDesc: 'Sensore demo ' + t.ct.replace(/_/g, ' ') + ' #' + (i + 1),
            type: t.type, unit: t.unit, description: 'Dato simulato',
            lat: +lat.toFixed(6), lng: +lng.toFixed(6),
            _v: t.base + (r() - 0.5) * t.amp, _t: t, time: now - Math.floor(r() * 3600e3 * 2),
            value: null
          });
        }
      });
    }
    demoState.forEach(function (s) {
      if (Math.random() < 0.35) {
        const t = s._t;
        if (t.bool) s._v = Math.random() < 0.5 ? 0 : 1;
        else s._v = Math.max(0, s._v + (Math.random() - 0.5) * t.amp * 0.15);
        s.time = now;
      }
      s.value = s._t.bool ? (s._v ? 'true' : 'false') : s._v.toFixed(1);
    });
    return {
      source: 'demo', generatedAt: new Date(now).toISOString(),
      sensors: demoState.map(function (s) {
        const o = Object.assign({}, s); delete o._v; delete o._t; return o;
      })
    };
  }

  // ---------- caricamento ----------
  async function load(cfg) {
    const mode = cfg.mode || 'auto';
    if (mode === 'demo') return demoSnapshot();
    if (mode === 'proxy') return getJson(cfg.proxyUrl.replace(/\/+$/, '') + '/snapshot');
    if (mode === 'static') return getJson(cfg.staticUrl);

    // auto
    const errors = [];
    if (cfg.proxyUrl) {
      try {
        const s = await getJson(cfg.proxyUrl.replace(/\/+$/, '') + '/snapshot');
        if (valid(s)) return s;
      } catch (e) { errors.push('proxy: ' + e.message); }
    }
    try {
      const s = await getJson(cfg.staticUrl);
      if (valid(s) && s.source !== 'demo') { s.source = s.source === 'sentilo-api' ? 'static' : s.source; return s; }
    } catch (e) { errors.push('static: ' + e.message); }
    const d = demoSnapshot();
    d.warnings = errors;
    return d;
  }

  window.SentiloSources = { load: load, demoSnapshot: demoSnapshot };
})();
