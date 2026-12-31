// Assemble les textes rédigés (dossier textes/) en fichiers lus par l'app.
import { readFileSync, readdirSync } from 'node:fs';
import { chemin, lire, ecrire } from './commun.mjs';
import { lireCompetences } from './nombres.mjs';

const lignes = (f) => readFileSync(chemin('textes', f), 'utf8').split('\n').map((l) => l.trimEnd()).filter((l) => l && !l.startsWith('//'));
const PROFILS = { A: 'ASSASSIN', C: 'COMBATTANT', M: 'MAGE', T: 'TIREUR', S: 'SUPPORT', K: 'TANK' };
const liste = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);
const saut = (s) => (s || '').split(' / ').map((x) => x.trim()).filter(Boolean);

export function compiler({ refaireEmpreintes = [] } = {}) {
  const jeu = lire(chemin('data/jeu.json')), noms = lire(chemin('textes/noms-jeu.json'), {});
  const parId = new Map(jeu.items.map((i) => [i.id, i])), herosParId = new Map(jeu.heros.map((h) => [h.id, h]));
  const anciens = lire(chemin('data/textes.json'), {}), anciennesSyn = lire(chemin('data/synergies.json'), {});
  const tout = refaireEmpreintes.includes('tout');
  const erreurs = [];

  // Items
  const textes = {};
  for (const f of readdirSync(chemin('textes')).filter((f) => /^items-\d+\.txt$/.test(f)).sort()) {
    let bloc = null; const fini = () => { if (!bloc) return; const { id, entete, l } = bloc;
      if (!parId.has(id)) erreurs.push(`${f} : item inconnu ${id}`);
      if (textes[id]) erreurs.push(`${f} : ${id} en double`);
      const t = { resume: l[0], effet: l[1] && l[1] !== '-' ? saut(l[1]) : [], pour: liste(entete[1]).map((x) => PROFILS[x] || erreurs.push(`${id} : profil ${x}`)), tags: liste(entete[2]) };
      if (entete[3]) t.renforce = liste(entete[3]).filter((x) => x !== '-');
      if (entete[0]) t.fr = entete[0];
      if (l[2]) t.qui = l[2];
      if (l[3]) t.quand = l[3];
      const src = parId.get(id)?.empEffet;
      const vieux = anciens[id];
      const memes = vieux && JSON.stringify([vieux.resume, vieux.effet]) === JSON.stringify([t.resume, t.effet]);
      // Un texte inchangé garde l'empreinte de l'effet qu'il décrit : c'est elle qui permet de repérer « à revoir ».
      t.emp = memes && !tout && !refaireEmpreintes.includes(id) ? vieux.emp : src;
      textes[id] = t; };
    for (const l of lignes(f)) {
      if (l.startsWith('#')) { fini(); const [id, ...entete] = l.slice(1).split('|'); bloc = { id, entete, l: [] }; } else bloc.l.push(l);
    }
    fini();
  }
  for (const [id, fr] of Object.entries(noms)) { textes[id] ??= {}; if (!textes[id].fr) { textes[id].fr = fr; textes[id].duJeu = true; } else if (textes[id].fr.normalize('NFD').replace(/[\u0300-\u036f]/g, '') === fr) textes[id].duJeu = true; }

  // Lexique
  const lex = lignes('lexique.txt'), lexique = [];
  for (let i = 0; i < lex.length; i += 2) { const [terme, formes, en] = lex[i].split('|'); lexique.push({ terme, formes: liste(formes), en: en || '', def: lex[i + 1] }); }

  // Rôles
  const roles = {}; let R = null;
  for (const l of lignes('roles.txt')) {
    const c = l.slice(1).split('|');
    if (l[0] === '@') R = roles[c[0]] = { texte: c[1], items: {} };
    else if (l[0] !== '+' || c.length < 3 || c.length > 4 || !'123'.includes(c[1]) || (c[3] && !['soutien', 'controle', 'ruee'].includes(c[3]))) erreurs.push(`roles.txt : ligne inattendue ${l}`);
    else if (!parId.has(c[0]) || R.items[c[0]]) erreurs.push(`roles.txt : item inconnu ou en double ${c[0]}`);
    else R.items[c[0]] = { force: Number(c[1]), raison: c[2], ...(c[3] && { besoin: c[3] }) };
  }

  // Héros et synergies
  const synergies = {};
  for (const f of readdirSync(chemin('textes')).filter((f) => /^heros-\d+\.txt$/.test(f)).sort()) {
    let h = null, H = null;
    for (const l of lignes(f)) {
      if (l.startsWith('@')) {
        const [id, resume] = l.slice(1).split('|'); H = herosParId.get(id);
        if (!H) { erreurs.push(`${f} : héros inconnu ${id}`); H = null; }
        if (synergies[id]) erreurs.push(`${f} : ${id} en double`);
        h = synergies[id] = { resume, competences: {}, items: [], emp: H?.emp }; h.id = id;
      } else if (l.startsWith('-')) {
        const m = l.match(/^-([^:]+?)\s*:\s*(.+)$/); if (!m) { erreurs.push(`${f} : ligne illisible ${l}`); continue; }
        if (H && !H.competences.some((c) => c.id === m[1])) erreurs.push(`${h.id} : compétence inconnue ${m[1]}`);
        h.competences[m[1]] = m[2];
      } else if (l.startsWith('+')) {
        const [id, note, comp, avec, ...p] = l.slice(1).split('|');
        const it = parId.get(id); if (!it) erreurs.push(`${h.id} : item inconnu ${id}`);
        h.items.push({ id, note: Number(note), comp, avec: liste(avec), pourquoi: p.join('|'), emp: it?.empItem });
      } else erreurs.push(`${f} : ligne inattendue ${l}`);
    }
  }
  // Ordre des compétences
  const anciensOrdres = lire(chemin('data/ordres.json'), {}), ordres = { patch: '', heros: {} }; let O = null;
  for (const l of lignes('ordres.txt')) {
    const c = l.slice(1).split('|');
    if (l[0] === '!') ordres.patch = c[0];
    else if (l[0] === '@') { const H = herosParId.get(c[0]); if (!H || ordres.heros[c[0]]) erreurs.push(`ordres.txt : héros inconnu ou en double ${c[0]}`); O = ordres.heros[c[0]] = { emp: H?.competences.map((k) => k.emp).join(), roles: {}, raisons: {} }; }
    else if (l[0] === '=') O.roles[c[0]] = { suite: c[1], parties: Number(c[2]), ...(c[3] && { autre: [c[3].split(' ')[0], Number(c[3].split(' ')[1])] }) };
    else if (l[0] === '+') {
      const lireListe = (t) => Object.fromEntries((t || '').split(',').filter(Boolean).map((x) => { const [id, ...n] = x.split(' '); if (!parId.has(id)) erreurs.push(`ordres.txt : item inconnu ${id}`); return [id, n.length > 1 ? n.map(Number) : Number(n[0])]; }));
      (O.joues ??= {})[c[0]] = { parties: Number(c[1]), items: lireListe(c[2]), blasons: lireListe(c[3]) };
    }
    else if (l[0] === '?') O.raisons[c[0]] = c.slice(1).join('|');
    else erreurs.push(`ordres.txt : ligne inattendue ${l}`);
  }
  // Même règle que les autres textes : inchangé et pas relu, il garde l'empreinte des compétences pour lesquelles il a été écrit.
  for (const [id, o] of Object.entries(ordres.heros)) { const v = anciensOrdres.heros?.[id]; if (v && !tout && !refaireEmpreintes.includes(id) && JSON.stringify([v.roles, v.raisons]) === JSON.stringify([o.roles, o.raisons])) o.emp = v.emp; }

  // Effets complets des compétences : chacun garde l'empreinte du texte officiel qu'il traduit.
  for (const f of readdirSync(chemin('textes')).filter((f) => /^competences-\d+\.txt$/.test(f)).sort()) {
    const { H, erreurs: e } = lireCompetences(readFileSync(chemin('textes', f), 'utf8')); erreurs.push(...e.map((x) => `${f} : ${x}`));
    for (const [id, l] of Object.entries(H)) {
      if (!synergies[id]) { erreurs.push(`${f} : héros inconnu ${id}`); continue; }
      if (synergies[id].effets) erreurs.push(`${f} : ${id} en double`);
      const ef = synergies[id].effets = {}, relu = tout || refaireEmpreintes.includes(id);
      for (const [k, t] of Object.entries(l)) {
        const c = herosParId.get(id)?.competences.find((x) => x.id === k), v = anciennesSyn[id]?.effets?.[k];
        if (!c) erreurs.push(`${id} : compétence inconnue ${k}`);
        ef[k] = { t, emp: !relu && v && JSON.stringify(v.t) === JSON.stringify(t) ? v.emp : c?.emp };
      }
    }
  }
  for (const [id, s] of Object.entries(synergies)) {
    const v = anciennesSyn[id]; delete s.id;
    if (!v || tout || refaireEmpreintes.includes(id)) continue;
    if (JSON.stringify([v.resume, v.competences]) === JSON.stringify([s.resume, s.competences])) s.emp = v.emp;
    for (const x of s.items) { const y = v.items.find((k) => k.id === x.id); if (y && y.pourquoi === x.pourquoi) x.emp = y.emp; }
  }
  const atouts = compilerAtouts(jeu, lire(chemin('data/atouts.json'), {}), (id, heros) => tout || refaireEmpreintes.includes(id) || refaireEmpreintes.includes(heros), erreurs);
  if (erreurs.length) throw new Error(erreurs.join('\n'));
  ecrire(chemin('data/atouts.json'), atouts, { compact: true });
  ecrire(chemin('data/textes.json'), textes, { compact: true });
  ecrire(chemin('data/lexique.json'), lexique, { compact: true });
  ecrire(chemin('data/synergies.json'), synergies, { compact: true });
  ecrire(chemin('data/roles.json'), roles, { compact: true });
  ecrire(chemin('data/ordres.json'), ordres, { compact: true });
  return { textes, lexique, synergies, atouts };
}

// Éternels, bénédictions et augments de héros. Le format est décrit en tête de textes/eternels.txt et textes/augments-1.txt.
function compilerAtouts(jeu, anciens, relu, erreurs) {
  const familles = {}, atouts = {}, heros = {};
  const eternels = new Map(jeu.eternels.map((e) => [e.id, e])), source = new Map([...jeu.eternels.flatMap((e) => [e, ...e.benedictions]), ...jeu.heros.flatMap((h) => h.augments)].map((x) => [x.id, x]));
  const ajouter = (id, t, h) => {
    if (!source.has(id)) erreurs.push(`atout inconnu ${id}`);
    if (atouts[id]) erreurs.push(`${id} en double`);
    const v = anciens.atouts?.[id], memes = v && JSON.stringify(v.effet) === JSON.stringify(t.effet);
    atouts[id] = { ...t, emp: memes && !relu(id, h) ? v.emp : source.get(id)?.emp };
    return atouts[id];
  };
  let E = null;
  for (const l of lignes('eternels.txt')) {
    const c = l.slice(1).split('|');
    if (l[0] === '%') familles[c[0]] = { fr: c[1], texte: c[2] };
    else if (l[0] === '&') E = { id: c[0], fr: c[1], pour: liste(c[2]).map((x) => PROFILS[x] || erreurs.push(`${c[0]} : profil ${x}`)), resume: c[3] };
    else if (l[0] === '=') { const { id, ...t } = E; E.fini = ajouter(id, { ...t, effet: saut(l.slice(1)) }); }
    else if (l[0] === '?') Object.assign(E.fini, { qui: c[0], quand: c[1] });
    else if (l[0] === '~') { if (!eternels.get(E.id)?.benedictions.some((b) => b.id === c[0])) erreurs.push(`${E.id} : n'a pas la bénédiction ${c[0]}`); ajouter(c[0], { fr: c[1], effet: saut(c[2]) }); }
    else erreurs.push(`eternels.txt : ligne inattendue ${l}`);
  }
  for (const f of readdirSync(chemin('textes')).filter((f) => /^augments-\d+\.txt$/.test(f)).sort()) {
    let H = null;
    for (const l of lignes(f)) {
      const c = l.slice(1).split('|');
      if (l[0] === '@') { H = jeu.heros.find((h) => h.id === c[0]); if (!H || heros[c[0]]) erreurs.push(`${f} : héros inconnu ou en double ${c[0]}`); heros[c[0]] = []; }
      else if (l[0] === '*') {
        const conseille = c[0][0] === '!', nom = c[0].replace('!', ''), a = H.augments.find((x) => x.id.split('_').slice(2).join('_') === nom);
        if (!a) erreurs.push(`${H.id} : augment inconnu ${nom}`); else ajouter(a.id, { fr: c[1], effet: saut(c[2]), quand: c[3], ...(conseille && { conseille }) }, H.id);
      } else if ('>='.includes(l[0])) heros[H.id].push({ eternel: `Eternal_${c[0]}`, benedictions: [trouverBenediction(eternels, c[0], c[1], 1), trouverBenediction(eternels, c[0], c[2], 2)].map((b, k) => b || erreurs.push(`${H.id} : bénédiction ${c[k + 1]}`)), pourquoi: c[3], joue: l[0] === '>' });
      else erreurs.push(`${f} : ligne inattendue ${l}`);
    }
  }
  return { familles, atouts, heros };
}
// Dans les textes, une bénédiction s'écrit par la fin de son identifiant ou par son nom anglais, sans espaces.
const colle = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
const trouverBenediction = (eternels, e, nom, place) => eternels.get(`Eternal_${e}`)?.benedictions.find((b) => b.place === place && [b.id.split('_').at(-1), b.en].map(colle).includes(colle(nom)))?.id;

if (import.meta.url === `file://${process.argv[1]}`) {
  // node scripts/compiler.mjs            : compile, les textes inchangés gardent leur statut
  // node scripts/compiler.mjs tout       : tout a été relu, plus rien n'est « à revoir »
  // node scripts/compiler.mjs Grux Rebirth : seuls ces textes ont été relus
  try { const r = compiler({ refaireEmpreintes: process.argv.slice(2) }); console.log(`${Object.keys(r.textes).length} textes d'items, ${r.lexique.length} mots de lexique, ${Object.keys(r.synergies).length} héros, ${Object.keys(r.atouts.atouts).length} augments, Éternels et bénédictions`); }
  catch (e) { console.error(e.message); process.exit(1); }
}
