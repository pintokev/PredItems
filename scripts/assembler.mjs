// Prépare le dossier site/ : uniquement ce que le navigateur doit recevoir, plus la liste des fichiers pour le hors connexion.
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { RACINE, chemin, lire } from './commun.mjs';

const SITE = chemin('site');
rmSync(SITE, { recursive: true, force: true }); mkdirSync(SITE);
for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'polices', 'icones', 'data']) cpSync(chemin(f), join(SITE, f), { recursive: true });
// Seules les images utilisées par la version actuelle partent en ligne.
const jeu = lire(chemin('data/jeu.json'));
const utiles = { items: new Set(jeu.items.map((i) => i.icone)), heros: new Set(jeu.heros.map((h) => h.icone)), competences: new Set(jeu.heros.flatMap((h) => h.competences.map((c) => c.icone))),
  eternels: new Set(jeu.eternels.map((e) => e.icone)), atouts: new Set([...jeu.heros.flatMap((h) => h.augments), ...jeu.eternels.flatMap((e) => e.benedictions)].map((a) => a.icone)) };
for (const [d, ids] of Object.entries(utiles)) { mkdirSync(join(SITE, 'img', d), { recursive: true }); for (const id of ids) if (id) cpSync(chemin('img', d, `${id}.webp`), join(SITE, 'img', d, `${id}.webp`)); }
writeFileSync(join(SITE, '.nojekyll'), '');

const liste = {}; let poids = 0;
const parcourir = (d) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) parcourir(p); else if (!['sw.js', '.nojekyll'].includes(f)) { const b = readFileSync(p); poids += b.length; liste[relative(SITE, p).replaceAll('\\', '/')] = createHash('sha256').update(b).digest('hex').slice(0, 10); } } };
parcourir(SITE);
const version = createHash('sha256').update(JSON.stringify(liste) + readFileSync(chemin('sw.js'))).digest('hex').slice(0, 12);
// Les clés du cache sont des chemins absolus : le service worker les calcule à partir de son adresse.
const sw = readFileSync(join(SITE, 'sw.js'), 'utf8').replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
  .replace('const FICHIERS = {};', `const FICHIERS = Object.fromEntries(Object.entries(${JSON.stringify(liste)}).map(([u, e]) => [new URL(u, location.href).pathname, e]));`);
writeFileSync(join(SITE, 'sw.js'), sw);
console.log(`site/ prêt : ${Object.keys(liste).length} fichiers, ${(poids / 1e6).toFixed(1)} Mo, version ${version} (${RACINE})`);
