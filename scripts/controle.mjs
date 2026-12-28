// Contrôle complet du contenu. Avec --robot, un nouvel item encore sans texte français est un avertissement, pas une erreur :
// l'app sait l'afficher en anglais en attendant.
import { existsSync, statSync } from 'node:fs';
import { chemin, lire } from './commun.mjs';
import { fusionner } from '../js/fusion.js';
import { STATS, UTILITES, PROFILS } from '../js/termes.js';
import { comparerNombres } from './nombres.mjs';

const robot = process.argv.includes('--robot'), erreurs = [], avertis = [];
const erreur = (t) => erreurs.push(t), manque = (t) => (robot ? avertis : erreurs).push(t);
const [jeu, textes, synergies, lexique, corrections, nouveautes] = ['jeu', 'textes', 'synergies', 'lexique', 'corrections', 'nouveautes'].map((f) => lire(chemin(`data/${f}.json`)));
const D = fusionner({ jeu, textes, synergies, lexique, corrections, nouveautes });
const image = (d, id, qui) => { const f = chemin('img', d, `${id}.webp`); if (!id || !existsSync(f) || statSync(f).size < 200) erreur(`${qui} : image absente`); };
const vide = (t) => !t || !String(t).trim();
const liens = (t, qui) => { for (const m of String(t).matchAll(/\[\[(.*?)\]\]/g)) if (!D.items.has(m[1])) erreur(`${qui} : cite l'item inconnu ${m[1]}`); };

// ---------- Items ----------
for (const i of D.items.values()) {
  image('items', i.icone, i.en);
  if (vide(i.en)) erreur(`${i.id} : nom anglais absent`);
  if (vide(i.fr) || !i.traduit) manque(`${i.en} : nom français absent`);
  if (vide(i.resume) || i.aTraduire) manque(`${i.en} : résumé absent`);
  if (!i.effet?.length || i.effet.some(vide)) { if (i.effets.some((e) => e.texte)) manque(`${i.en} : effet français absent`); }
  if (vide(i.qui) || vide(i.quand)) manque(`${i.en} : « à qui » ou « quand » absent`);
  for (const t of i.tags) if (!UTILITES[t]) erreur(`${i.en} : utilité inconnue ${t}`);
  for (const p of i.pour) if (!PROFILS[p]) erreur(`${i.en} : profil inconnu ${p}`);
  for (const [s, v] of Object.entries(i.stats)) if (!STATS[s] || !Number.isFinite(v)) erreur(`${i.en} : statistique ${s} illisible`);
  liens([i.resume, ...(i.effet || []), i.qui, i.quand].join(' '), i.en);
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
const revoir = [...D.items.values(), ...[...D.heros.values()].flatMap((h) => h.competences)].filter((i) => i.aRevoir).length;
console.log(`Version ${D.version} : ${D.items.size} items, ${D.heros.size} héros, ${[...D.heros.values()].reduce((a, h) => a + h.competences.length, 0)} compétences, ${total} synergies, ${D.lexique.length} mots de lexique, ${revoir} textes à revoir.`);
if (avertis.length) console.log(`${avertis.length} avertissements, dont :\n  ${avertis.slice(0, 12).join('\n  ')}`);
if (erreurs.length) { console.log(`${erreurs.length} ERREURS :\n  ${erreurs.slice(0, 40).join('\n  ')}`); process.exit(1); }
console.log('CONTRÔLE RÉUSSI : aucune erreur.');
