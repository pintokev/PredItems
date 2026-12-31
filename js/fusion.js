// Assemble les chiffres du jeu, les textes rédigés et les corrections de l'admin. Aucune dépendance au navigateur.
import { statsTriees, partitif, enumerer, genre, sansAccent, PROFILS } from './termes.js';

export function fusionner({ jeu, textes = {}, synergies = {}, corrections = {}, nouveautes = null, lexique = [], atouts = {}, roles = {}, ordres = {} }) {
  const items = new Map(), heros = new Map();
  const nomsAdmin = corrections.noms || {}, synAdmin = corrections.synergies || {};

  for (const b of jeu.items) {
    const t = textes[b.id] || {};
    items.set(b.id, {
      ...b, genre: genre(b), fr: nomsAdmin[b.id] || t.fr || b.en, nomOfficiel: !!t.duJeu, nomCorrige: !!nomsAdmin[b.id], traduit: !!(nomsAdmin[b.id] || t.fr),
      resume: t.resume, redige: !!t.resume, effet: t.effet || [], pour: t.pour || [], tags: t.tags || [], renforce: t.renforce || [], qui: t.qui, quand: t.quand,
      aRevoir: !!(t.resume && t.emp && t.emp !== b.empEffet), aTraduire: !t.resume && b.effets.some((e) => e.texte), heros: [],
    });
  }

  // Les composants simples n'ont pas de texte rédigé : on le déduit de leurs stats et de ce qu'ils deviennent.
  for (const i of items.values()) {
    const suites = i.vers.map((v) => items.get(v)).filter((x) => x && x.id !== i.id);
    if (!i.resume) {
      const s = statsTriees(i.stats).map(([k]) => partitif(k));
      if (i.aTraduire) { i.resume = `Texte français pas encore rédigé.${s.length ? ` Donne ${enumerer(s)}.` : ''}`; }
      else i.resume = s.length ? `Composant simple : donne ${enumerer(s)}.` : 'Item sans statistique ni effet.';
    }
    if (!i.effet.length && !i.effets.some((e) => e.texte)) i.effet = ["Aucun effet particulier : cet item n'apporte que ses statistiques."];
    if (i.effet[0] === '-') i.effet = [];
    if (!i.pour.length && suites.length) {
      const n = {}; for (const s of suites) for (const p of s.pour) n[p] = (n[p] || 0) + 1;
      i.pour = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p]) => p);
    }
    if (!i.qui) i.qui = i.pour.length ? `${i.pour.length > 1 ? 'Surtout aux profils' : 'Surtout au profil'} ${enumerer(i.pour.map((p) => PROFILS[p].toLowerCase()))}, selon l'item fini que tu vises.` : 'À tous les héros.';
    if (!i.quand) i.quand = suites.length ? `Quand tu construis ${enumerer(suites.slice(0, 3).map((x) => `[[${x.id}]]`)).replace(/ et (?=\[\[[^\]]*\]\]$)/, ' ou ')}.` : 'Selon tes besoins du moment.';
    i.cherche = sansAccent(`${i.fr} ${i.en} ${textes[i.id]?.fr || ''}`);
  }

  // Augments de héros, Éternels et bénédictions : mêmes champs qu'un item, pour servir aussi au quiz.
  const parId = new Map(), eternels = [];
  const atout = (b, genre, plus) => {
    const t = atouts.atouts?.[b.id] || {}, fr = nomsAdmin[b.id] || t.fr || b.en;
    const a = { ...b, genre, dossier: genre === 'eternel' ? 'eternels' : 'atouts', fr, nomOfficiel: false, nomCorrige: !!nomsAdmin[b.id], traduit: !!(nomsAdmin[b.id] || t.fr), effet: t.effet || [], resume: t.resume || (t.effet || []).join(' ') || b.texte,
      qui: t.qui, quand: t.quand, pour: t.pour || [], conseille: !!t.conseille, aRevoir: !!(t.emp && t.emp !== b.emp), aTraduire: !t.effet, tags: [], renforce: [], stats: {}, vers: [], effets: [{ texte: b.texte }], heros: [], ...plus };
    a.cherche = sansAccent(`${a.fr} ${a.en} ${t.fr || ''}`); parId.set(a.id, a); return a;
  };
  for (const e of jeu.eternels || []) {
    const f = atouts.familles?.[e.famille], E = atout(e, 'eternel', { familleFr: f?.fr || e.famille, familleTexte: f?.texte || '' });
    E.benedictions = e.benedictions.map((b) => atout(b, 'benediction', { teinte: e.teinte, eternel: E })); eternels.push(E);
  }

  for (const h of jeu.heros) {
    const s = synergies[h.id] || {}, c = synAdmin[h.id] || {};
    let liste = (s.items || []).map((x) => ({ ...x }));
    for (const [id, m] of Object.entries(c)) {
      const k = liste.findIndex((x) => x.id === id);
      if (m === null) { if (k >= 0) liste.splice(k, 1); }
      else if (k >= 0) liste[k] = { ...liste[k], ...m, corrige: true };
      else liste.push({ avec: [], ...m, id, corrige: true });
    }
    liste = liste.filter((x) => items.has(x.id)).map((x) => ({
      ...x, note: Math.min(3, Math.max(1, Number(x.note) || 1)), avec: (x.avec || []).filter((a) => items.has(a)),
      aRevoir: !x.corrige && ((x.emp && x.emp !== items.get(x.id).empItem) || (s.emp && s.emp !== h.emp)),
    })).sort((a, b) => b.note - a.note);
    const competences = h.competences.map((k) => { const e = s.effets?.[k.id]; return { ...k, effet: e?.t || [], aRevoir: !!(e && e.emp !== k.emp) }; });
    const H = { ...h, competences, resume: s.resume || '', texteComp: s.competences || {}, items: liste, aRevoir: !!(s.emp && s.emp !== h.emp), cherche: sansAccent(`${h.nom} ${h.id}`) };
    // Ce que les joueurs achètent avec lui, rôle par rôle.
    const o = ordres.heros?.[h.id], presents = (l) => new Map(Object.entries(l || {}).filter(([id]) => items.has(id)));
    H.joues = Object.fromEntries(Object.entries(o?.joues || {}).map(([r, j]) => [r, { parties: j.parties, items: presents(j.items), blasons: presents(j.blasons) }]));
    H.ordre = o && Object.keys(o.roles).length ? { ...o, aRevoir: o.emp !== h.competences.map((k) => k.emp).join() } : null;
    H.augments = (h.augments || []).map((a) => atout(a, 'augment', { teinte: '#7fa9b8', heros: [{ heros: H }] })).sort((a, b) => b.conseille - a.conseille || a.fr.localeCompare(b.fr, 'fr'));
    H.eternels = (atouts.heros?.[h.id] || []).map((c) => ({ ...c, eternel: parId.get(c.eternel), benedictions: c.benedictions.map((b) => parId.get(b)) })).filter((c) => c.eternel && c.benedictions.every(Boolean));
    for (const c of H.eternels) c.eternel.heros.push({ heros: H, ...c });
    heros.set(h.id, H);
    for (const x of liste) items.get(x.id).heros.push({ heros: H, ...x });
  }
  for (const i of items.values()) i.heros.sort((a, b) => b.note - a.note || a.heros.nom.localeCompare(b.heros.nom, 'fr'));
  // Ce que chaque rôle change. Un item retiré du jeu disparaît du guide.
  const guide = Object.fromEntries(Object.entries(roles).map(([r, g]) => [r, { texte: g.texte, items: new Map(Object.entries(g.items).filter(([id]) => items.has(id))) }]));
  return { version: jeu.version, sortie: jeu.sortie, notes: jeu.notes, roles: guide, patchOrdres: ordres.patch, items, heros, atouts: parId, eternels, nouveautes, lexique, corrections };
}

export const FILTRES_VIDES = { q: '', stats: [], profils: [], heros: '', renforce: [], tags: [], prix: '', raretes: [], genres: [] };
export const PRIX = { a: ['Moins de 1 000', 0, 999], b: ['1 000 à 2 000', 1000, 2000], c: ['2 001 à 2 900', 2001, 2900], d: ['Plus de 2 900', 2901, Infinity] };

// Les filtres se cumulent : un item doit respecter tous les groupes choisis.
// Dans un groupe, les stats et les utilités s'additionnent (il faut tout avoir), les autres sont au choix.
// « Attaques de base » seul écarte les items qui renforcent aussi les compétences, et inversement. Choisir les deux montre ceux qui font les deux.
export const autreRenfort = (renforce) => (renforce.includes('BA') === renforce.includes('CP') ? null : renforce.includes('BA') ? 'CP' : 'BA');
export function filtrer(D, f) {
  const exclu = autreRenfort(f.renforce);
  const mots = sansAccent(f.q).split(/\s+/).filter(Boolean);
  const h = f.heros && D.heros.get(f.heros);
  const duHeros = h && new Set(h.items.map((x) => x.id));
  return [...D.items.values()].filter((i) =>
    mots.every((m) => i.cherche.includes(m))
    && f.stats.every((s) => i.stats[s])
    && (!f.profils.length || f.profils.some((p) => i.pour.includes(p)))
    && (!duHeros || duHeros.has(i.id))
    && f.renforce.every((r) => i.renforce.includes(r)) && !i.renforce.includes(exclu)
    && f.tags.every((t) => i.tags.includes(t))
    && (!f.prix || (i.total >= PRIX[f.prix][1] && i.total <= PRIX[f.prix][2]))
    && (!f.raretes.length || f.raretes.includes(i.rarete))
    && (!f.genres.length || f.genres.includes(i.genre)));
}
