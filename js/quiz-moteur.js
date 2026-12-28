// Moteur du quiz : quels items montrer, quelles questions poser, quand les reposer. Sans dépendance au navigateur.
import { PROFILS, ligneStats } from './termes.js';

export const TYPES = { effet: 'Son effet', qui: 'À qui il sert', quand: "Quand l'acheter", nom: 'Son nom et ses stats' };
const JOUR = 86400000;
// Délai avant de revoir un item, selon le nombre de réussites de suite.
export const DELAIS = [0, 1, 3, 7, 16, 35].map((j) => j * JOUR);
export const ECART_RATE = 3; // un item raté revient après 3 autres questions

export const progresVide = () => ({ v: 1, fiches: {} });
const cle = (id, type) => `${id}:${type}`;

export function typesPossibles(i) {
  if (i.aTraduire || i.aRevoir) return ['nom'];
  if (i.genre === 'conso') return ['effet', 'nom'];
  if (i.genre === 'composant') return i.effets.some((e) => e.texte) ? ['effet', 'nom'] : ['nom'];
  if (i.genre === 'blason') return i.vers.length ? ['effet', 'qui', 'nom'] : ['effet', 'qui', 'quand', 'nom'];
  return i.evolue ? ['effet', 'qui', 'nom'] : ['effet', 'qui', 'quand', 'nom'];
}

export function repondre(progres, id, type, juste, maintenant = Date.now()) {
  const f = progres.fiches[cle(id, type)] || { b: 0, n: 0, r: 0 };
  f.n++;
  if (juste) f.b = Math.min(f.b + 1, DELAIS.length - 1); else { f.r++; f.b = 0; }
  f.d = maintenant + DELAIS[f.b];
  progres.fiches[cle(id, type)] = f;
  return f;
}

export const niveau = (progres, id, type) => progres.fiches[cle(id, type)]?.b || 0;

const melanger = (l, alea) => { const t = [...l]; for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; };

// Une séance pioche, dans cet ordre : les ratés du moment, ce qui est à revoir aujourd'hui, puis du nouveau.
export function creerSeance({ items, progres, types = Object.keys(TYPES), longueur = 10, genres = ['fini', 'blason', 'composant', 'conso'], alea = Math.random, maintenant = () => Date.now() }) {
  const rang = { fini: 0, blason: 1, composant: 2, conso: 3 };
  const listeItems = [...items].filter((i) => genres.includes(i.genre) && typesPossibles(i).some((t) => types.includes(t)));
  const parId = new Map(listeItems.map((i) => [i.id, i]));
  const ordreNeuf = melanger(listeItems, alea).sort((a, b) => rang[a.genre] - rang[b.genre]);
  const rates = []; // { id, type, apres }
  const vus = new Set();
  let posees = 0, dernier = null, justes = 0;
  const bilan = [];

  function choisir() {
    const t = maintenant();
    const pret = rates.findIndex((r) => r.apres <= posees && r.id !== dernier);
    if (pret >= 0) { const [r] = rates.splice(pret, 1); return { id: r.id, type: r.type, revient: true }; }
    const dus = [];
    for (const [k, f] of Object.entries(progres.fiches)) {
      const [id, type] = k.split(':');
      if (!parId.has(id) || !types.includes(type) || vus.has(id) || id === dernier || f.d > t || !typesPossibles(parId.get(id)).includes(type)) continue;
      dus.push({ id, type, b: f.b, d: f.d });
    }
    dus.sort((a, b) => a.b - b.b || a.d - b.d);
    const neuf = ordreNeuf.find((i) => !vus.has(i.id) && i.id !== dernier && typesPossibles(i).some((x) => types.includes(x) && !progres.fiches[cle(i.id, x)]));
    // Deux révisions pour une nouveauté.
    if (dus.length && (!neuf || posees % 3 !== 2)) return dus[0];
    if (neuf) return { id: neuf.id, type: melanger(typesPossibles(neuf).filter((x) => types.includes(x) && !progres.fiches[cle(neuf.id, x)]), alea)[0] };
    // Tout est à jour : on reprend ce qui sera à revoir le plus tôt.
    const reste = melanger(listeItems.filter((i) => i.id !== dernier && !vus.has(i.id)), alea);
    if (!reste.length) { vus.clear(); return listeItems.length > 1 || !dernier ? choisirLibre() : null; }
    return prochain(reste);
  }
  const choisirLibre = () => prochain(melanger(listeItems.filter((i) => i.id !== dernier), alea));
  function prochain(l) {
    let mieux = null;
    for (const i of l) for (const x of typesPossibles(i)) if (types.includes(x)) { const d = progres.fiches[cle(i.id, x)]?.d ?? 0; if (!mieux || d < mieux.d) mieux = { id: i.id, type: x, d }; }
    return mieux;
  }

  return {
    get posees() { return posees; }, get justes() { return justes; }, get longueur() { return longueur; }, bilan,
    get finie() { return longueur > 0 && posees >= longueur; },
    suivante() {
      if (this.finie) return null;
      const c = choisir(); if (!c) return null;
      vus.add(c.id); dernier = c.id;
      return { ...fabriquer(parId.get(c.id), c.type, listeItems.length > 12 ? listeItems : [...items], niveau(progres, c.id, c.type), alea), revient: !!c.revient };
    },
    repondre(question, juste) {
      posees++; if (juste) justes++;
      repondre(progres, question.id, question.type, juste, maintenant());
      if (!juste) rates.push({ id: question.id, type: question.type, apres: posees + ECART_RATE });
      bilan.push({ id: question.id, type: question.type, juste });
    },
  };
}

const partage = (a, b) => a.tags.filter((t) => b.tags.includes(t)).length + (a.pour[0] === b.pour[0] ? 1.5 : 0) + Object.keys(a.stats).filter((s) => b.stats[s]).length * 0.4 + (a.genre === b.genre ? 1 : 0);

// Mauvaises réponses : au début elles n'ont rien à voir, puis elles se ressemblent de plus en plus.
export function leurres(item, candidats, niv, alea, n = 3, texte = (i) => i.id) {
  const dit = new Set([texte(item)]);
  const tries = melanger(candidats.filter((c) => c.id !== item.id), alea).map((c) => [c, partage(item, c)]).sort((a, b) => (niv === 0 ? a[1] - b[1] : b[1] - a[1]));
  const vivier = niv === 0 ? tries.slice(0, Math.max(12, Math.floor(tries.length / 2))) : niv <= 2 ? tries.slice(0, Math.max(12, Math.floor(tries.length / 3))) : tries.slice(0, 8);
  const choix = [];
  for (const [c] of [...melanger(vivier, alea), ...tries]) { const t = texte(c); if (dit.has(t)) continue; dit.add(t); choix.push(c); if (choix.length === n) break; }
  return choix;
}

export function fabriquer(i, type, tous, niv = 0, alea = Math.random) {
  const memes = tous.filter((x) => x.genre === i.genre && !x.aTraduire && !x.aRevoir);
  const bloc = (enonce, forme, texte, candidats) => {
    const faux = leurres(i, candidats, niv, alea, 3, texte);
    return { id: i.id, type, enonce, forme, bonne: texte(i), choix: melanger([texte(i), ...faux.map(texte)], alea) };
  };
  if (type === 'effet') return bloc('Que fait cet item ?', 'phrase', (x) => x.resume, memes.filter((x) => typesPossibles(x).includes('effet')));
  if (type === 'qui') {
    const bonne = PROFILS[i.pour[0]];
    const faux = melanger(Object.keys(PROFILS).filter((p) => !i.pour.includes(p)), alea).slice(0, 3).map((p) => PROFILS[p]);
    return { id: i.id, type, enonce: 'Quel profil en profite le plus ?', forme: 'court', bonne, choix: melanger([bonne, ...faux], alea) };
  }
  if (type === 'quand') {
    // On écarte les items qui répondent au même besoin : leur réponse serait juste aussi.
    return bloc("Dans quelle situation l'acheter ?", 'phrase', (x) => x.quand, memes.filter((x) => typesPossibles(x).includes('quand') && !x.tags.some((t) => i.tags.includes(t))));
  }
  const avecStats = Object.keys(i.stats).length > 0 && alea() < 0.45;
  if (avecStats) return { ...bloc('Quelles statistiques donne-t-il ?', 'phrase', (x) => ligneStats(x.stats), memes.filter((x) => Object.keys(x.stats).length)), variante: 'stats' };
  return { ...bloc("Comment s'appelle cet item ?", 'court', (x) => x.fr, memes), variante: 'nom' };
}
