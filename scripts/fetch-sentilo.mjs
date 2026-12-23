#!/usr/bin/env node
/**
 * Scarica lo snapshot dei sensori Sentilo BCN e lo salva in data/sensors.json.
 * Usato dalla GitHub Action (.github/workflows/update-data.yml) o in locale:
 *
 *   SENTILO_API_URL="https://..." SENTILO_TOKEN="..." node scripts/fetch-sentilo.mjs
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSnapshot } from './sentilo-lib.mjs';

const apiUrl = process.env.SENTILO_API_URL;
const token = process.env.SENTILO_TOKEN;
const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'sensors.json');

if (!apiUrl || !token) {
  console.log('SENTILO_API_URL o SENTILO_TOKEN non impostati: nessun aggiornamento.');
  process.exit(0);
}

try {
  const snap = await buildSnapshot({ apiUrl, token });
  if (!snap.sensors.length) throw new Error('Nessun sensore con posizione restituito dall\'API');
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(snap));
  console.log(`OK: ${snap.sensors.length} sensori da ${snap.providers} provider -> ${out}`);
  if (snap.errors.length) console.warn('Avvisi:', snap.errors);
} catch (e) {
  console.error('Errore:', e.message);
  process.exit(1);
}
