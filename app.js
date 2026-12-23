(function () {
  'use strict';
  const cfg = window.APP_CONFIG;
  const $ = function (id) { return document.getElementById(id); };

  // ---------- mappa ----------
  const map = L.map('map', { zoomControl: false, preferCanvas: true }).setView(cfg.center, cfg.zoom);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);

  const base = {
    'OpenStreetMap': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }),
    'Chiaro (CARTO)': L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 20, attribution: '&copy; OpenStreetMap &copy; CARTO' }),
    'Scuro (CARTO)': L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 20, attribution: '&copy; OpenStreetMap &copy; CARTO' }),
    'Satellite (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Tiles &copy; Esri' })
  };
  base['Scuro (CARTO)'].addTo(map);
  L.control.layers(base, null, { position: 'topright' }).addTo(map);

  const cluster = L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 45, showCoverageOnHover: false });
  map.addLayer(cluster);

  // ---------- stato ----------
  const markers = new Map();      // componentKey -> { marker, comp, visible }
  const history = new Map();      // sensorKey -> [{t, v}]
  const typeColors = new Map();
  const enabledTypes = new Set();
  const knownTypes = new Set();
  let components = new Map();
  let timer = null, countdownTimer = null, nextAt = 0, paused = false, loading = false, firstFit = true;
  let refreshSeconds = cfg.refreshSeconds;

  const PALETTE = { noise: '#ef4444', air_quality: '#a855f7', meteo: '#38bdf8', temperature: '#f97316',
    parking: '#3b82f6', traffic: '#facc15', people_flow: '#ec4899', refuse_container: '#84cc16',
    glass_container: '#22c55e', paper_container: '#0ea5e9', plastic_container: '#eab308',
    organic_container: '#a16207', soil_moisture: '#14b8a6', humidity: '#06b6d4', wind: '#94a3b8',
    luminosity: '#fde047', water_quality: '#0284c7', flowmeter: '#2563eb', electricity_meter: '#f59e0b' };

  function colorFor(type) {
    if (!typeColors.has(type)) {
      let c = PALETTE[type];
      if (!c) { let h = 0; for (const ch of type) h = (h * 31 + ch.charCodeAt(0)) % 360; c = 'hsl(' + h + ',70%,55%)'; }
      typeColors.set(type, c);
    }
    return typeColors.get(type);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function ageText(t) {
    if (!t) return 'n/d';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return s + ' s fa';
    if (s < 3600) return Math.round(s / 60) + ' min fa';
    if (s < 86400) return Math.round(s / 3600) + ' h fa';
    return Math.round(s / 86400) + ' g fa';
  }
  const isFresh = function (t) { return t && Date.now() - t < cfg.staleMinutes * 60e3; };
  const sKey = function (s) { return s.provider + '|' + s.id; };

  function fmtValue(v) {
    if (v == null || v === '') return '—';
    const n = Number(v);
    if (Number.isFinite(n) && String(v).trim() !== '') return (Math.abs(n) >= 100 ? n.toFixed(0) : +n.toFixed(2)).toLocaleString('it-IT');
    const str = String(v);
    return str.length > 40 ? str.slice(0, 40) + '…' : str;
  }

  function sparkline(points) {
    const nums = points.map(function (p) { return Number(p.v); }).filter(Number.isFinite);
    if (nums.length < 2) return '';
    const w = 70, h = 20, min = Math.min.apply(null, nums), max = Math.max.apply(null, nums), rng = max - min || 1;
    const d = nums.map(function (v, i) {
      return (i * w / (nums.length - 1)).toFixed(1) + ',' + (h - 2 - (v - min) / rng * (h - 4)).toFixed(1); }).join(' ');
    return '<svg class="spark" width="' + w + '" height="' + h + '"><polyline fill="none" stroke="#2563eb" stroke-width="1.5" points="' + d + '"/></svg>';
  }

  function popupHtml(comp) {
    const rows = comp.sensors.map(function (s) {
      const fresh = isFresh(s.time);
      return '<tr><td>' + esc(s.type || s.id) + '<div class="pp-age">' + esc(s.id) + '</div></td>' +
        '<td class="pp-val">' + esc(fmtValue(s.value)) + ' ' + esc(s.unit) + '</td>' +
        '<td>' + sparkline(history.get(sKey(s)) || []) + '<div class="pp-age' + (fresh ? '' : ' stale') + '" title="' +
        (s.time ? esc(new Date(s.time).toLocaleString('it-IT')) : '') + '">' + ageText(s.time) + '</div></td></tr>';
    }).join('');
    return '<div class="pp-title">' + esc(comp.desc || comp.id) + '</div>' +
      '<div class="pp-sub">' + esc(comp.type.replace(/_/g, ' ')) + ' · ' + esc(comp.provider) + ' · ' + esc(comp.id) + '</div>' +
      '<table class="pp-table">' + rows + '</table>';
  }

  function iconFor(comp, flash) {
    const fresh = comp.sensors.some(function (s) { return isFresh(s.time); });
    return L.divIcon({
      className: '', iconSize: [16, 16], iconAnchor: [8, 8], popupAnchor: [0, -8],
      html: '<div class="sensor-dot' + (fresh ? '' : ' stale') + (flash ? ' flash' : '') +
        '" style="background:' + colorFor(comp.type) + '"></div>'
    });
  }

  // ---------- filtri ----------
  function passes(comp) {
    if (!enabledTypes.has(comp.type)) return false;
    if ($('onlyFresh').checked && !comp.sensors.some(function (s) { return isFresh(s.time); })) return false;
    const q = $('searchInput').value.trim().toLowerCase();
    if (!q) return true;
    return comp.search.indexOf(q) !== -1;
  }

  function applyFilters() {
    const add = [], remove = [];
    markers.forEach(function (m) {
      const ok = passes(m.comp);
      if (ok && !m.visible) { add.push(m.marker); m.visible = true; }
      else if (!ok && m.visible) { remove.push(m.marker); m.visible = false; }
    });
    if (remove.length) cluster.removeLayers(remove);
    if (add.length) cluster.addLayers(add);
  }

  function renderTypeList() {
    const counts = new Map();
    components.forEach(function (c) { counts.set(c.type, (counts.get(c.type) || 0) + 1); });
    const types = [...counts.keys()].sort(function (a, b) { return counts.get(b) - counts.get(a); });
    $('typeList').innerHTML = types.map(function (t) {
      return '<li><label><input type="checkbox" data-type="' + esc(t) + '"' + (enabledTypes.has(t) ? ' checked' : '') + '>' +
        '<span class="swatch" style="background:' + colorFor(t) + '"></span>' + esc(t.replace(/_/g, ' ')) +
        '</label><span class="count">' + counts.get(t) + '</span></li>';
    }).join('');
  }

  // ---------- aggiornamento ----------
  function groupComponents(sensors) {
    const out = new Map();
    sensors.forEach(function (s) {
      if (!Number.isFinite(+s.lat) || !Number.isFinite(+s.lng)) return;
      const key = s.provider + '|' + (s.component || s.id);
      let c = out.get(key);
      if (!c) {
        c = { key: key, id: s.component || s.id, provider: s.provider, type: s.componentType || 'generic',
          desc: s.componentDesc || '', lat: +s.lat, lng: +s.lng, sensors: [], search: '' };
        out.set(key, c);
      }
      c.sensors.push(s);
    });
    out.forEach(function (c) {
      c.search = [c.id, c.desc, c.type, c.provider].concat(c.sensors.map(function (s) {
        return s.id + ' ' + s.type + ' ' + s.description; })).join(' ').toLowerCase();
    });
    return out;
  }

  function update(snap) {
    const changed = new Set();
    snap.sensors.forEach(function (s) {
      const k = sKey(s);
      const h = history.get(k) || [];
      const last = h[h.length - 1];
      if (s.time && (!last || last.t !== s.time)) {
        if (last && String(last.v) !== String(s.value)) changed.add(s.provider + '|' + (s.component || s.id));
        h.push({ t: s.time, v: s.value });
        if (h.length > cfg.historyPoints) h.shift();
        history.set(k, h);
      }
    });

    components = groupComponents(snap.sensors);
    components.forEach(function (c) {
      if (!knownTypes.has(c.type)) { knownTypes.add(c.type); enabledTypes.add(c.type); }
    });

    const toRemove = [];
    markers.forEach(function (m, key) {
      if (!components.has(key)) { if (m.visible) toRemove.push(m.marker); markers.delete(key); }
    });
    if (toRemove.length) cluster.removeLayers(toRemove);

    components.forEach(function (c, key) {
      const m = markers.get(key);
      if (m) {
        m.comp = c;
        const ll = m.marker.getLatLng();
        if (ll.lat !== c.lat || ll.lng !== c.lng) m.marker.setLatLng([c.lat, c.lng]);
        m.marker.setIcon(iconFor(c, changed.has(key)));
        if (m.marker.isPopupOpen()) m.marker.setPopupContent(popupHtml(c));
      } else {
        const marker = L.marker([c.lat, c.lng], { icon: iconFor(c, false), title: c.desc || c.id });
        marker.bindPopup(function () { return popupHtml(markers.get(key).comp); }, { maxWidth: 360 });
        markers.set(key, { marker: marker, comp: c, visible: false });
      }
    });

    applyFilters();
    renderTypeList();
    renderStats(snap);

    if (firstFit && markers.size) {
      firstFit = false;
      const b = L.latLngBounds([...components.values()].map(function (c) { return [c.lat, c.lng]; }));
      if (b.isValid()) map.fitBounds(b.pad(0.05), { maxZoom: 15 });
    }
  }

  function renderStats(snap) {
    let fresh = 0;
    snap.sensors.forEach(function (s) { if (isFresh(s.time)) fresh++; });
    $('statComponents').textContent = components.size.toLocaleString('it-IT');
    $('statSensors').textContent = snap.sensors.length.toLocaleString('it-IT');
    $('statFresh').textContent = fresh.toLocaleString('it-IT');
    $('lastUpdate').textContent = snap.generatedAt ? new Date(snap.generatedAt).toLocaleString('it-IT') : '—';
    const badge = $('sourceBadge');
    const labels = { 'sentilo-live': ['● LIVE Sentilo', 'live'], 'static': ['Snapshot GitHub', 'static'],
      'sentilo-api': ['Snapshot GitHub', 'static'], 'demo': ['DEMO · dati simulati', 'demo'] };
    const l = labels[snap.source] || [snap.source, ''];
    badge.textContent = l[0];
    badge.className = 'badge ' + l[1];
    const warn = (snap.warnings || []).concat(snap.errors || []);
    showError(warn.length ? warn.join(' · ') : '');
  }

  function showError(msg) {
    const box = $('errorBox');
    box.hidden = !msg;
    box.textContent = msg;
  }

  async function refresh() {
    if (loading) return;
    loading = true;
    $('refreshNow').disabled = true;
    try {
      const snap = await window.SentiloSources.load(cfg);
      if (!snap || !Array.isArray(snap.sensors)) throw new Error('Risposta non valida');
      update(snap);
    } catch (e) {
      showError('Errore aggiornamento: ' + e.message);
    } finally {
      loading = false;
      $('refreshNow').disabled = false;
      schedule();
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (paused) { $('countdown').textContent = 'in pausa'; return; }
    nextAt = Date.now() + refreshSeconds * 1000;
    timer = setTimeout(refresh, refreshSeconds * 1000);
  }

  countdownTimer = setInterval(function () {
    if (!paused && nextAt) $('countdown').textContent = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)) + ' s';
  }, 1000);

  // ---------- UI ----------
  $('intervalSelect').value = String(refreshSeconds);
  if (!$('intervalSelect').value) { $('intervalSelect').value = '30'; refreshSeconds = 30; }
  $('intervalSelect').addEventListener('change', function (e) { refreshSeconds = +e.target.value; schedule(); });
  $('refreshNow').addEventListener('click', refresh);
  $('pauseBtn').addEventListener('click', function () {
    paused = !paused;
    this.textContent = paused ? '▶ Riprendi' : '⏸ Pausa';
    if (paused) clearTimeout(timer); else refresh();
    schedule();
  });
  let searchT;
  $('searchInput').addEventListener('input', function () { clearTimeout(searchT); searchT = setTimeout(applyFilters, 200); });
  $('onlyFresh').addEventListener('change', applyFilters);
  $('typeList').addEventListener('change', function (e) {
    const t = e.target.getAttribute('data-type');
    if (!t) return;
    if (e.target.checked) enabledTypes.add(t); else enabledTypes.delete(t);
    applyFilters();
  });
  $('selAll').addEventListener('click', function () { knownTypes.forEach(function (t) { enabledTypes.add(t); }); renderTypeList(); applyFilters(); });
  $('selNone').addEventListener('click', function () { enabledTypes.clear(); renderTypeList(); applyFilters(); });
  $('fitAll').addEventListener('click', function () {
    const b = cluster.getBounds();
    if (b.isValid()) map.fitBounds(b.pad(0.05));
  });
  $('toggleSidebar').addEventListener('click', function () {
    $('sidebar').classList.toggle('hidden');
    document.body.classList.toggle('no-sidebar');
    setTimeout(function () { map.invalidateSize(); }, 300);
  });
  if (window.innerWidth < 760) { $('sidebar').classList.add('hidden'); document.body.classList.add('no-sidebar'); }

  refresh();
})();
