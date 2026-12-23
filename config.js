/**
 * Configurazione della webapp.
 *
 * mode:
 *   'auto'   -> usa il proxy se proxyUrl è impostato, altrimenti data/sensors.json,
 *               e se anche questo non contiene dati reali passa alla modalità demo
 *   'proxy'  -> tempo reale tramite Cloudflare Worker (cartella /worker)
 *   'static' -> file JSON aggiornato periodicamente dalla GitHub Action
 *   'demo'   -> dati simulati (per provare la mappa senza credenziali)
 */
window.APP_CONFIG = {
  mode: 'auto',
  proxyUrl: '',                 // es. 'https://sentilo-proxy.tuoaccount.workers.dev'
  staticUrl: 'data/sensors.json',
  refreshSeconds: 30,           // intervallo di aggiornamento iniziale
  staleMinutes: 60,             // oltre questa età un dato è considerato "non recente"
  historyPoints: 30,            // punti mantenuti in memoria per il mini-grafico nel popup
  center: [41.3874, 2.1686],    // Barcellona
  zoom: 13
};
