// Un appareil déjà installé reçoit la nouvelle version, sans perdre ses builds, et ne retélécharge que ce qui a changé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { servir } from './serveur.mjs';
import { chemin } from '../scripts/commun.mjs';

test('mise à jour d’une app installée', async () => {
  const d = mkdtempSync(join(tmpdir(), 'preditems-maj-')); cpSync(chemin('site'), d, { recursive: true });
  const l = await servir(d, 0), b = await chromium.launch({ channel: 'chrome' }), c = await b.newContext(), p = await c.newPage();
  await p.goto(`${l.url}#/items/Rebirth`); await p.waitForSelector('html[data-hors-connexion]'); assert.equal(await p.locator('.fiche h1').textContent(), 'Renaissance'); await p.evaluate(() => localStorage.setItem('preditems.v1.temoin', '1'));
  // Nouvelle version : une correction de l'admin mise en ligne.
  const corr = JSON.stringify({ noms: { Rebirth: 'Phénix' }, synergies: {} }); writeFileSync(join(d, 'data/corrections.json'), corr);
  let sw = readFileSync(join(d, 'sw.js'), 'utf8'); const e = createHash('sha256').update(corr).digest('hex').slice(0, 12), avant = sw;
  sw = sw.replace(/(VERSION = ')[^']+/, '$1nouvelle').replace(/("[^"]*data\/corrections\.json":\s*")[^"]+/, `$1${e}`); assert.notEqual(sw, avant); writeFileSync(join(d, 'sw.js'), sw);
  const demandes = []; c.on('request', (r) => { if (r.serviceWorker()) demandes.push(new URL(r.url()).pathname); });
  await p.reload(); for (let k = 0; k < 50 && (await p.evaluate(() => caches.keys())).join() !== 'preditems-nouvelle'; k++) await p.waitForTimeout(200);
  await p.reload(); await p.waitForSelector('.fiche h1'); assert.equal(await p.locator('.fiche h1').textContent(), 'Phénix'); assert.equal(await p.evaluate(() => localStorage.getItem('preditems.v1.temoin')), '1');
  assert.deepEqual([...new Set(demandes)].filter((x) => !x.endsWith('sw.js')), ['/PredItems/data/corrections.json']);
  await b.close(); await l.fermer();
});
