// Relève l'ordre des compétences et les items les plus joués, par héros et par rôle, sur les pages publiques de statz.gg (autorisées par leur robots.txt).
//   node scripts/ordres.mjs              relève puis met à jour les lignes « = » et « + » de textes/ordres.txt ; les raisons « ? » écrites à la main sont gardées
//   node scripts/ordres.mjs <dossier>    même chose à partir de pages déjà téléchargées (héros_rôle.html)
// À lancer à la main à chaque patch : le robot quotidien n'y touche pas.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { chemin, lire } from './commun.mjs';

const SITE = 'https://statz.gg', MINIMUM = 25, TOUCHES = { Q: 'P', E: 'S', RMB: 'A', R: 'U' }, NOMS = { PRIMARY: 'P', SECONDARY: 'S', ALTERNATE: 'A', ULTIMATE: 'U' };
const ROLES = { jungle: 'JUNGLE', offlane: 'OFFLANE', midlane: 'MIDLANE', carry: 'CARRY', support: 'SUPPORT' };
const colle = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''), tiret = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const attendre = (ms) => new Promise((f) => { setTimeout(f, ms); });
const page = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${u} : ${r.status}`); return r.text(); };
// Ordre dans lequel les compétences arrivent à leur maximum.
export const priorite = (suite) => [...'PSA'].filter((k) => suite.includes(k)).sort((a, b) => suite.lastIndexOf(a) - suite.lastIndexOf(b)).join('');

// Une page montre plusieurs builds, chacun avec son nombre de parties et son ordre : on additionne les parties de chaque ordre.
export function lirePage(html, heros) {
  const texte = html.replace(/<(script|style|svg)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#x27;|&#39;|&#x2019;/g, "'").replace(/&amp;/g, '&').replace(/\s*\n\s*/g, '\n');
  const noms = Object.fromEntries(heros.competences.filter((c) => NOMS[c.touche]).map((c) => [NOMS[c.touche], colle(c.en)])), suites = new Map();
  for (const [, tete, corps] of texte.matchAll(/Skill Upgrade Priorities\n([\s\S]*?)Skill Order\n([\s\S]*?)(?=Skill Upgrade Priorities\n|$)/g)) {
    const parties = Number(tete.match(/([\d,]+) Matches/)?.[1].replace(/,/g, '')), s = Array(18).fill('?');
    for (const [, nom, t, niveaux] of corps.matchAll(/([^\n]+) \[(Q|E|RMB|R)\]((?:\n\d+(?=\n|$))+)/g)) {
      if (colle(nom) !== noms[TOUCHES[t]]) throw new Error(`${heros.nom} : ${t} s'appelle ${nom} et non ${noms[TOUCHES[t]]}`);
      for (const n of niveaux.trim().split('\n').map(Number)) if (n <= 18) s[n - 1] = TOUCHES[t];
    }
    if (parties && !s.includes('?')) suites.set(s.join(''), (suites.get(s.join('')) || 0) + parties);
  }
  const total = [...suites.values()].reduce((a, b) => a + b, 0); if (total < MINIMUM) return null;
  // On choisit d'abord la priorité la plus jouée, puis la suite exacte la plus jouée avec cette priorité.
  const par = new Map(); for (const [s, n] of suites) par.set(priorite(s), (par.get(priorite(s)) || 0) + n);
  const rang = [...par].sort((a, b) => b[1] - a[1]), suite = [...suites].filter(([s]) => priorite(s) === rang[0][0]).sort((a, b) => b[1] - a[1])[0][0];
  const autre = rang[1] && rang[1][1] / total >= 0.25 ? `${rang[1][0]} ${Math.round((100 * rang[1][1]) / total)}` : '';
  return { suite, total, autre };
}

// Items et blasons joués. Chaque build de la page a trois premiers items, avec son nombre de parties, puis des choix pour le 4e, le 5e et le 6e.
// Deux parts en % par item : parmi les trois premiers, puis parmi les suivants (peu de parties vont jusque-là, on les compte donc à part).
export function lireItems(html, parNom) {
  const id = (n) => { const i = parNom.get(colle(n.replace(/&[^;]+;/g, ''))); if (!i) throw new Error(`Item inconnu : ${n}`); return i.id; }, nombre = (s) => Number(s.replace(/,/g, ''));
  const avecParties = (s) => [...s.matchAll(/<img[^>]*alt="([^"]+)"[^>]*>(?:(?!<img)[\s\S])*?([\d,]+) Matches/g)].map(([, n, m]) => [id(n), nombre(m)]);
  const builds = html.split('Core Items</h3>').slice(1).map((s) => { const [d, ...suite] = s.split('Skill Upgrade Priorities')[0].split('item-section-title">'); return { parties: nombre(d.match(/([\d,]+) Matches/)?.[1] || '0'), trois: [...d.matchAll(/alt="([^"]+)"/g)].map((m) => id(m[1])), suite: suite.map(avecParties) }; }).filter((b) => b.parties);
  const parties = builds.reduce((a, b) => a + b.parties, 0), debut = {}, fin = {}, blasons = {}; if (parties < 15) return null;
  for (const b of builds) {
    for (const k of new Set(b.trois)) debut[k] = (debut[k] || 0) + b.parties / parties;
    for (const l of b.suite) { const n = l.reduce((a, x) => a + x[1], 0); if (n >= 6) for (const [k, m] of l) fin[k] = (fin[k] || 0) + (m / n) * (b.parties / parties); }
  }
  for (const s of html.split(/Best \w+ Crest</).slice(1)) for (const [k, n] of avecParties(s.split('evolution-3')[1]?.split('hero-section-title')[0] || '')) blasons[k] = (blasons[k] || 0) + n;
  const pc = (x) => Math.min(100, Math.round(100 * (x || 0))), nb = Object.values(blasons).reduce((a, b) => a + b, 0);
  return { parties, items: [...new Set([...Object.keys(debut), ...Object.keys(fin)])].map((k) => [k, pc(debut[k]), pc(fin[k])]).filter((x) => x[1] >= 3 || x[2] >= 8).sort((a, b) => b[1] - a[1] || b[2] - a[2]), blasons: nb < 10 ? [] : Object.entries(blasons).map(([k, n]) => [k, pc(n / nb)]).filter((x) => x[1] >= 8).sort((a, b) => b[1] - a[1]) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const jeu = lire(chemin('data/jeu.json')), parPage = new Map(jeu.heros.flatMap((h) => [[h.slug, h], [tiret(h.nom), h]])), parNom = new Map(jeu.items.map((i) => [colle(i.en), i])), dossier = process.argv[2], pages = [];
  if (dossier) for (const f of readdirSync(dossier).filter((x) => x.endsWith('.html'))) { const k = f.lastIndexOf('_'); pages.push([f.slice(0, k), f.slice(k + 1, -5), async () => readFileSync(`${dossier}/${f}`, 'utf8')]); }
  else for (const u of new Set([...(await page(`${SITE}/sitemap-builds.xml`)).matchAll(/<loc>([^<]+\/build\/[a-z]+)</g)].map((m) => m[1]))) { const [, heros, role] = u.match(/heroes\/([^/]+)\/build\/([a-z]+)$/) || []; if (heros) pages.push([heros, role, async () => { await attendre(400); return page(u); }]); }
  const releve = {}, joues = {}, patchs = new Set();
  for (const [nom, role, contenu] of pages) { const h = parPage.get(nom); if (!h || !ROLES[role]) { console.log(`page ignorée : ${nom} ${role}`); continue; } const html = await contenu(), r = lirePage(html, h); patchs.add(html.match(/Predecessor (\d+\.\d+)/)?.[1]); if (r) (releve[h.id] ??= {})[ROLES[role]] = r; const j = lireItems(html, parNom); if (j) (joues[h.id] ??= {})[ROLES[role]] = j; }
  // Les raisons déjà écrites restent.
  const f = chemin('textes/ordres.txt'), raisons = {}, idees = {}, tete = []; let H = null;
  for (const l of existsSync(f) ? readFileSync(f, 'utf8').split('\n') : []) { if (l.startsWith('//')) tete.push(l); else if (l[0] === '@') H = l.slice(1); else if (l[0] === '=' && l.split('|')[2] === '0') (idees[H] ??= []).push(l); else if (l[0] === '?') (raisons[H] ??= {})[l.slice(1).split('|')[0]] = l.split('|').slice(1).join('|'); }
  if (patchs.size !== 1) throw new Error(`Patchs mélangés : ${[...patchs]}`);
  const l = [...tete, `!${[...patchs][0]}`];
  for (const h of jeu.heros) {
    const R = releve[h.id] || {}, sans = releve[h.id] ? [] : idees[h.id] || [], voulues = new Set([...Object.values(R).map((r) => r.suite), ...sans.map((x) => x.split('|')[1])].map(priorite)); l.push('', `@${h.id}`, ...sans);
    for (const role of Object.values(ROLES)) if (R[role]) l.push(`=${role}|${R[role].suite}|${R[role].total}|${R[role].autre}`);
    for (const role of Object.values(ROLES)) { const j = joues[h.id]?.[role]; if (j) l.push(`+${role}|${j.parties}|${j.items.map((x) => x.join(' ')).join(',')}|${j.blasons.map((x) => x.join(' ')).join(',')}`); }
    for (const p of voulues) { if (!raisons[h.id]?.[p]) console.log(`raison à écrire : ${h.id} ${p}`); l.push(`?${p}|${raisons[h.id]?.[p] || ''}`); }
    if (!releve[h.id]) console.log(`aucun relevé : ${h.id}${sans.length ? ', idée gardée' : ''}`);
  }
  writeFileSync(f, `${l.join('\n').trim()}\n`); console.log(`${Object.keys(releve).length} héros, ${Object.values(releve).flatMap(Object.keys).length} ordres, ${Object.values(joues).flatMap(Object.keys).length} relevés d'items`);
}
