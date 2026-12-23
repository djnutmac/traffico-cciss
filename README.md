# Sentilo BCN · Mappa sensori in tempo reale

Webapp statica (HTML + Leaflet) che mostra su mappa i sensori della piattaforma
[Sentilo](https://github.com/sentilo/sentilo) di Barcellona (Sentilo BCN, https://connecta.bcn.cat/)
con aggiornamento automatico.

## Funzionalità
- Mappa Leaflet con 4 basemap (OSM, CARTO chiaro/scuro, satellite Esri) e clustering dei marker
- Un marker per **componente**; il popup elenca tutti i suoi sensori con valore, unità, età del dato e mini-grafico dell'andamento
- Aggiornamento automatico (10 s – 10 min), pausa, aggiornamento manuale, effetto "flash" sui valori cambiati
- Filtri per tipologia (con colori e conteggi), ricerca testuale, "solo dati recenti"
- 3 sorgenti dati: **LIVE** (proxy Cloudflare), **Snapshot GitHub** (GitHub Action), **DEMO** (dati simulati)

## Struttura
```
index.html                 pagina principale
css/style.css              stile
js/config.js               ⚙️ configurazione (modalità, URL proxy, intervallo…)
js/sources.js              caricamento dati (proxy / statico / demo)
js/app.js                  logica mappa
data/sensors.json          snapshot aggiornato dalla GitHub Action
scripts/sentilo-lib.mjs    client API Sentilo (catalog + data) condiviso
scripts/fetch-sentilo.mjs  script usato dalla Action
worker/                    Cloudflare Worker (proxy CORS + token segreto)
.github/workflows/         Action che aggiorna data/sensors.json ogni 10 min
```

## 1. Pubblicazione su GitHub Pages
1. Crea un repository (es. `sentilo-bcn-map`) e carica tutti i file (compresa la cartella `.github`).
2. **Settings → Pages → Build and deployment → Deploy from a branch** → `main` / `(root)`.
3. Apri `https://<tuo-utente>.github.io/sentilo-bcn-map/`.

Senza credenziali la mappa parte in modalità **DEMO** (badge arancione) con dati simulati.

## 2. Dati reali: credenziali Sentilo BCN
L'API REST di Sentilo richiede un token applicazione nell'header `IDENTITY_KEY`.
Richiedi a Sentilo BCN (sezione *Suport* del portale) un'applicazione con permesso di lettura
e annota **URL base dell'API** e **token**. Il token non va mai messo nel codice del sito.

Endpoint usati (documentazione ufficiale Sentilo):
- `GET /catalog` → provider e sensori (con `location`, `component`, `componentType`, `unit`…)
- `GET /data/{provider}?limit=1` → ultima osservazione di ogni sensore

### Opzione A – Tempo reale (consigliata): Cloudflare Worker
```bash
cd worker
# imposta SENTILO_API_URL in wrangler.toml (e ALLOWED_ORIGIN = "https://<tuo-utente>.github.io")
npx wrangler login
npx wrangler secret put SENTILO_TOKEN
npx wrangler deploy
```
Poi in `js/config.js` imposta `proxyUrl: 'https://sentilo-proxy.<account>.workers.dev'`.
Verifica con `https://.../health` e `https://.../snapshot`. Badge verde = **LIVE**.
(Il catalogo è in cache 1 h, lo snapshot 20 s per non sovraccaricare l'API.)

### Opzione B – Solo GitHub: Action ogni 10 minuti
1. **Settings → Secrets and variables → Actions** → aggiungi `SENTILO_API_URL` e `SENTILO_TOKEN`.
2. **Actions → Aggiorna dati Sentilo → Run workflow** per il primo test.
3. La Action aggiorna `data/sensors.json`; la pagina lo rilegge automaticamente. Badge blu = **Snapshot GitHub**.

Nota: GitHub può ritardare i workflow pianificati, quindi questa modalità è "quasi" tempo reale.

### Test in locale
```bash
SENTILO_API_URL="https://..." SENTILO_TOKEN="..." node scripts/fetch-sentilo.mjs
npx serve .          # oppure: python -m http.server 8000
```

## Personalizzazione (`js/config.js`)
| chiave | significato |
|---|---|
| `mode` | `auto` · `proxy` · `static` · `demo` |
| `proxyUrl` | URL del Worker |
| `refreshSeconds` | intervallo iniziale di aggiornamento |
| `staleMinutes` | oltre questa età il dato è "non recente" (marker trasparente) |
| `center`, `zoom` | vista iniziale |

## Licenze e crediti
Dati © Ajuntament de Barcelona – Sentilo BCN (verifica le condizioni d'uso dei dati).
Sentilo è un progetto open source. Mappe © OpenStreetMap contributors, CARTO, Esri.
