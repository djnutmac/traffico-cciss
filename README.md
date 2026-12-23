# ✈️ Cielo sopra casa
Un solo `index.html`: carica su GitHub e attiva Settings → Pages (branch main, root).

## CORS
L'app prova da sola: richiesta diretta → corsproxy.io → codetabs → allorigins → cors.lol → thingproxy, su tutte le fonti ADS-B, e ricorda quella che funziona (lo vedi in alto: "adsb.lol via …").

Per la massima affidabilità crea il tuo proxy gratuito:
1. dash.cloudflare.com → Workers & Pages → Create → Worker → incolla `worker.js` → Deploy.
2. Nell'app ⚙️ → Proxy CORS personale: `https://<nome>.<account>.workers.dev/?url=` → Salva.
