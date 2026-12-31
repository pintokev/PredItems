// Contrôle complet du contenu. Avec --robot, un nouvel item encore sans texte français est un avertissement, pas une erreur :
// l'app sait l'afficher en anglais en attendant.
import { existsSync, statSync } from 'node:fs';
import { chemin, lire } from './commun.mjs';
import { fusionner } from '../js/fusion.js';
import { STATS, UTILITES, RENFORCE, PROFILS, ROLES } from '../js/termes.js';
import { prioriteDe } from '../js/conseils.js';
import { comparerNombres } from './nombres.mjs';

const robot = process.argv.includes('--robot'), erreurs = [], avertis = [];
const erreur = (t) => erreurs.push(t), manque = (t) => (robot ? avertis : erreurs).push(t);
const [jeu, textes, synergies, lexique, corrections, nouveautes, atouts, roles, ordres] = ['jeu', 'textes', 'synergies', 'lexique', 'corrections', 'nouveautes', 'atouts', 'roles', 'ordres'].map((f) => lire(chemin(`data/${f}.json`)));
const D = fusionner({ jeu, textes, synergies, lexique, corrections, nouveautes, atouts, roles, ordres });
const image = (d, id, qui) => { const f = chemin('img', d, `${id}.webp`); if (!id || !existsSync(f) || statSync(f).size < 200) erreur(`${qui} : image absente`); };
const vide = (t) => !t || !String(t).trim();
const liens = (t, qui) => { for (const m of String(t).matchAll(/\[\[(.*?)\]\]/g)) if (!D.items.has(m[1])) erreur(`${qui} : cite l'item inconnu ${m[1]}`); };

// ---------- Items ----------
// « Ce que l'effet renforce » doit s'appuyer sur le texte du jeu, et être décidé dès que ce texte parle d'attaques ou de compétences.
const PREUVES = { BA: /basic attack|on-hit|critical|attack/i, AC: /on ability cast.*basic attack/is, CP: /abilit|cooldown/i, AL: /alternat/i, UL: /ultimate/i }, EN_PARLE = /abilit|basic attack|on-hit|ultimate|critical|attack speed|cooldown/i;
for (const i of D.items.values()) {
  image('items', i.icone, i.en);
  if (vide(i.en)) erreur(`${i.id} : nom anglais absent`);
  if (vide(i.fr) || !i.traduit) manque(`${i.en} : nom français absent`);
  if (vide(i.resume) || i.aTraduire) manque(`${i.en} : résumé absent`);
  if (!i.effet?.length || i.effet.some(vide)) { if (i.effets.some((e) => e.texte)) manque(`${i.en} : effet français absent`); }
  if (vide(i.qui) || vide(i.quand)) manque(`${i.en} : « à qui » ou « quand » absent`);
  for (const t of i.tags) if (!UTILITES[t]) erreur(`${i.en} : utilité inconnue ${t}`);
  const texteJeu = i.effets.map((e) => [e.condition, e.texte].join(' ')).join(' ');
  if (EN_PARLE.test(texteJeu) && !textes[i.id]?.renforce) manque(`${i.en} : « ce que l'effet renforce » à décider`);
  for (const r of i.renforce) if (!RENFORCE[r] || !PREUVES[r].test(texteJeu)) erreur(`${i.en} : « renforce ${r} » ne correspond pas au texte du jeu`);
  for (const p of i.pour) if (!PROFILS[p]) erreur(`${i.en} : profil inconnu ${p}`);
  for (const [s, v] of Object.entries(i.stats)) if (!STATS[s] || !Number.isFinite(v)) erreur(`${i.en} : statistique ${s} illisible`);
  liens([i.resume, ...(i.effet || []), i.qui, i.quand].join(' '), i.en);
}

// ---------- Rôles ----------
const chiffresDe = (t) => String(t).match(/\d+(?:,\d+)?/g) || [];
for (const r of Object.keys(ROLES)) {
  if (vide(roles[r]?.texte)) erreur(`Rôle ${r} : guide absent`);
  for (const [id, g] of Object.entries(roles[r]?.items || {})) {
    const i = D.items.get(id); if (!i) { manque(`Rôle ${r} : ${id} n'est plus dans le jeu`); continue; }
    if (vide(g.raison) || !/[.]$/.test(g.raison)) erreur(`Rôle ${r}, ${i.en} : raison absente ou sans point`);
    const connus = chiffresDe(i.effet.join(' ')); for (const n of chiffresDe(g.raison)) if (!connus.includes(n)) manque(`Rôle ${r}, ${i.en} : le chiffre ${n} n'est pas dans l'effet de l'item`);
  }
}
for (const h of jeu.heros) for (const r of h.roles) if (!ROLES[r]) erreur(`${h.nom} : rôle inconnu ${r}`);

// ---------- Items joués ----------
for (const [id, o] of Object.entries(ordres.heros)) for (const [r, j] of Object.entries(o.joues || {})) {
  if (!ROLES[r] || !(j.parties >= 15) || Object.keys(j.items).length < 3) erreur(`${id} : relevé d'items illisible en ${r}`);
  for (const [k, v] of Object.entries(j.items)) { const i = D.items.get(k); if (!i) manque(`${id}, ${r} : ${k} n'est plus dans le jeu`); else if (i.genre !== 'fini' || v.length !== 2 || v.some((n) => !(n >= 0 && n <= 100))) erreur(`${id}, ${r} : relevé faux pour ${k}`); }
  for (const [k, n] of Object.entries(j.blasons)) { const i = D.items.get(k); if (!i) manque(`${id}, ${r} : ${k} n'est plus dans le jeu`); else if (i.genre !== 'blason' || !(n > 0 && n <= 100)) erreur(`${id}, ${r} : relevé faux pour ${k}`); }
}

// ---------- Ordre des compétences ----------
if (!/^\d+\.\d+$/.test(ordres.patch)) erreur('Ordre des compétences : patch du relevé absent');
for (const h of D.heros.values()) {
  if (!h.ordre) { manque(`${h.nom} : ordre des compétences absent`); continue; }
  // Ce que dit la raison doit se retrouver dans les compétences : effets, recharges et coûts.
  const connus = new Set(h.competences.flatMap((c) => [...chiffresDe(c.effet.join(' ')), ...[...c.delai, ...c.cout].map((n) => String(n).replace('.', ','))])), voulues = new Set();
  for (const [r, o] of Object.entries(h.ordre.roles)) {
    const n = (k) => [...o.suite].filter((x) => x === k).length, max = h.competences.find((c) => c.touche === 'PRIMARY').cout.length === 6 ? 6 : 5; voulues.add(prioriteDe(o.suite));
    if (!ROLES[r] || o.suite.length !== 18 || [...'PSA'].some((k) => n(k) !== max) || (max === 5 && [6, 11, 16].some((k) => o.suite[k - 1] !== 'U'))) erreur(`${h.nom} : ordre des compétences impossible en ${r}, ${o.suite}`);
    if (!Number.isInteger(o.parties) || (o.autre && (prioriteDe(o.autre[0]).length !== 3 || o.autre[0] === prioriteDe(o.suite) || !(o.autre[1] > 0 && o.autre[1] <= 50)))) erreur(`${h.nom} : relevé illisible en ${r}`);
  }
  for (const p of voulues) if (vide(h.ordre.raisons[p]) || !/[.]$/.test(h.ordre.raisons[p])) erreur(`${h.nom} : raison absente pour l'ordre ${p}`);
  for (const [p, t] of Object.entries(h.ordre.raisons)) { if (!voulues.has(p)) erreur(`${h.nom} : raison en trop pour l'ordre ${p}`); for (const n of chiffresDe(h.competences.reduce((s, c) => s.replaceAll(c.en, ''), t))) if (!connus.has(n)) manque(`${h.nom}, ordre ${p} : le chiffre ${n} n'est pas dans ses compétences`); }
}

// ---------- Héros ----------
const phrases = new Map(); let total = 0;
for (const h of D.heros.values()) {
  image('heros', h.icone, h.nom);
  if (vide(h.resume)) manque(`${h.nom} : résumé absent`);
  for (const c of h.competences) { image('competences', c.icone, `${h.nom}, ${c.en}`); if (vide(h.texteComp[c.id])) manque(`${h.nom}, ${c.en} : description française absente`);
    if (!c.effet.length || c.effet.some(vide)) manque(`${h.nom}, ${c.en} : effet complet absent`);
    // Tant que la compétence n'a pas changé, chaque chiffre du texte français doit être celui du jeu, et aucun ne doit manquer.
    else if (!c.aRevoir) for (const p of comparerNombres(c.texte, c.effet.join(' '))) erreur(`${h.nom}, ${c.en} : chiffre ${p}`); }
  // Les synergies sont contrôlées avant fusion : une synergie retirée par l'admin ne doit pas faire échouer le site.
  const l = synergies[h.id]?.items || [];
  if (l.length !== 10) manque(`${h.nom} : ${l.length} synergies au lieu de 10`);
  if (new Set(l.map((s) => s.id)).size !== l.length) erreur(`${h.nom} : item en double`);
  for (const s of l) {
    total++; const qui = `${h.nom} + ${s.id}`, i = D.items.get(s.id);
    if (!i) { manque(`${qui} : item inconnu`); continue; }
    if (i.genre !== 'fini') erreur(`${qui} : ce n'est pas un item fini`);
    if (![1, 2, 3].includes(s.note)) erreur(`${qui} : note ${s.note}`);
    if (!h.competences.some((c) => c.id === s.comp)) (robot ? avertis : erreurs).push(`${qui} : compétence inconnue ${s.comp}`);
    if (vide(s.pourquoi) || s.pourquoi.length < 40) erreur(`${qui} : explication trop courte`);
    if (!s.avec?.length) erreur(`${qui} : aucun item associé`);
    for (const a of s.avec || []) { if (!D.items.has(a)) manque(`${qui} : item associé inconnu ${a}`); if (a === s.id) erreur(`${qui} : associé à lui-même`); if (i.bloque.includes(a)) erreur(`${qui} : associé à ${a}, incompatible`); }
    liens(s.pourquoi, qui);
    // Une même phrase, noms des héros et des items mis à part, ne doit pas servir deux fois.
    for (const p of s.pourquoi.split(/(?<=[.!?])\s+/)) { const k = p.toLowerCase().replaceAll(h.nom.toLowerCase(), '').replace(/\[\[\w+\]\]/g, '').replace(/[^\p{L}\d]+/gu, ' ').trim(); if (k.split(' ').length < 6) continue; if (phrases.has(k)) erreur(`${qui} : phrase déjà utilisée pour ${phrases.get(k)} : « ${p} »`); else phrases.set(k, qui); }
  }
}
// ---------- Augments, Éternels et bénédictions ----------
for (const a of D.atouts.values()) {
  const qui = `${a.genre} ${a.eternel?.en || (a.genre === 'augment' ? a.heros[0].heros.nom : '')} ${a.en}`.replace(/  +/g, ' ');
  image(a.dossier, a.icone, qui);
  if (!a.traduit) manque(`${qui} : nom français absent`);
  if (!a.effet.length || a.effet.some(vide)) manque(`${qui} : effet complet absent`);
  else if (!a.aRevoir) for (const p of comparerNombres(a.texte, a.effet.join(' '))) erreur(`${qui} : chiffre ${p}`);
  if (a.genre !== 'benediction' && !a.aTraduire && vide(a.quand)) erreur(`${qui} : « quand » absent`);
  if (a.genre === 'eternel' && !a.aTraduire && (vide(a.qui) || !a.pour.length)) erreur(`${qui} : « à qui » absent`);
}
for (const e of D.eternels) for (const p of [1, 2]) if (e.benedictions.filter((b) => b.place === p).length !== 3) manque(`${e.en} : ${e.benedictions.filter((b) => b.place === p).length} bénédictions ${p} au lieu de 3`);
for (const h of D.heros.values()) {
  // Chaque héros a 3 augments. Un de plus dans les données veut souvent dire qu'un ancien a été retiré du jeu : voir RETIRES dans source.mjs.
  if (h.augments.length !== 3) manque(`${h.nom} : ${h.augments.length} augments au lieu de 3`);
  if (h.augments.filter((a) => a.conseille).length !== 1) manque(`${h.nom} : il faut un augment conseillé`);
  if (h.eternels.length !== 2) manque(`${h.nom} : ${h.eternels.length} Éternels conseillés au lieu de 2`);
  for (const c of h.eternels) { if (vide(c.pourquoi) || c.pourquoi.length < 60) erreur(`${h.nom} + ${c.eternel.en} : explication trop courte`); if (phrases.has(c.pourquoi)) erreur(`${h.nom} : explication déjà utilisée`); phrases.set(c.pourquoi, h.nom); }
}
const revoir = [...D.items.values(), ...D.atouts.values(), ...[...D.heros.values()].flatMap((h) => h.competences)].filter((i) => i.aRevoir).length;
console.log(`Version ${D.version} : ${D.items.size} items, ${D.heros.size} héros, ${[...D.heros.values()].reduce((a, h) => a + h.competences.length, 0)} compétences, ${total} synergies, ${D.eternels.length} Éternels, ${[...D.atouts.values()].filter((a) => a.genre === 'benediction').length} bénédictions, ${[...D.atouts.values()].filter((a) => a.genre === 'augment').length} augments, ${D.lexique.length} mots de lexique, ${revoir} textes à revoir.`);
if (avertis.length) console.log(`${avertis.length} avertissements, dont :\n  ${avertis.slice(0, 12).join('\n  ')}`);
if (erreurs.length) { console.log(`${erreurs.length} ERREURS :\n  ${erreurs.slice(0, 40).join('\n  ')}`); process.exit(1); }
console.log('CONTRÔLE RÉUSSI : aucune erreur.');
