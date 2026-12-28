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
  if (erreurs.length) throw new Error(erreurs.join('\n'));
  ecrire(chemin('data/textes.json'), textes, { compact: true });
  ecrire(chemin('data/lexique.json'), lexique, { compact: true });
  ecrire(chemin('data/synergies.json'), synergies, { compact: true });
  return { textes, lexique, synergies };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // node scripts/compiler.mjs            : compile, les textes inchangés gardent leur statut
  // node scripts/compiler.mjs tout       : tout a été relu, plus rien n'est « à revoir »
  // node scripts/compiler.mjs Grux Rebirth : seuls ces textes ont été relus
  try { const r = compiler({ refaireEmpreintes: process.argv.slice(2) }); console.log(`${Object.keys(r.textes).length} textes d'items, ${r.lexique.length} mots de lexique, ${Object.keys(r.synergies).length} héros`); }
  catch (e) { console.error(e.message); process.exit(1); }
}
