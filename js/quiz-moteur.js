// Moteur du quiz : quels items montrer, quelles questions poser, quand les reposer. Sans dépendance au navigateur.
import { PROFILS, ligneStats } from './termes.js';

export const TYPES = { effet: 'Son effet', qui: 'À qui il sert', quand: "Quand l'acheter", nom: 'Son nom et ses stats' };
// Ce qu'on apprend : les genres interrogés, et le nom des types de questions quand il change.
export const SUJETS = {
  items: { nom: 'Items', genres: ['fini', 'blason', 'composant', 'conso'], types: TYPES },
  eternels: { nom: 'Éternels', genres: ['eternel', 'benediction'], types: { effet: 'Son effet', qui: "À qui l'associer", quand: 'Quand le choisir', nom: 'Son nom' } },
  augments: { nom: 'Augments', genres: ['augment'], types: { effet: 'Son effet', qui: 'À quel héros il appartient', quand: 'Quand le choisir', nom: 'Son nom' } },
};
const JOUR = 86400000;
// Jours avant de revoir un item, selon le nombre de réussites de suite. Un raté revient le lendemain, jamais dans la séance suivante du même jour.
export const DELAIS = [1, 3, 7, 16, 35, 60].map((j) => j * JOUR);
export const PART_REPRISES = 0.4; // au plus 4 questions sur 10 déjà posées, tant qu'il reste des items jamais vus
// La journée change à 4 h du matin : un item raté le soir est à revoir dès le matin.
const echeance = (t, delai) => { const d = new Date(t - 4 * 3600000); d.setHours(4, 0, 0, 0); d.setDate(d.getDate() + Math.round(delai / JOUR)); return d.getTime(); };
export const ECART_RATE = 3; // un item raté revient après 3 autres questions

export const progresVide = () => ({ v: 1, fiches: {} });
const cle = (id, type) => `${id}:${type}`;

export function typesPossibles(i) {
  const pret = !i.aTraduire && !i.aRevoir;
  if (i.genre === 'eternel') return pret ? ['effet', 'qui', 'quand', 'nom'] : ['nom'];
  if (i.genre === 'augment') return pret ? ['effet', 'qui', 'quand', 'nom'] : ['qui', 'nom'];
  if (i.genre === 'benediction') return pret ? ['effet', 'qui', 'nom'] : ['qui'];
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
  f.d = echeance(maintenant, DELAIS[f.b]);
  progres.fiches[cle(id, type)] = f;
  return f;
}

export const niveau = (progres, id, type) => progres.fiches[cle(id, type)]?.b || 0;

const melanger = (l, alea) => { const t = [...l]; for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; };

// Une séance pioche, dans cet ordre : les ratés du moment, ce qui est à revoir aujourd'hui, puis du nouveau.
export function creerSeance({ items, tous, imposees = [], progres, types = Object.keys(TYPES), longueur = 10, genres = ['fini', 'blason', 'composant', 'conso'], alea = Math.random, maintenant = () => Date.now() }) {
  // Jamais vus d'abord. Pour les items, on finit un genre (avec ses autres questions) avant de passer au suivant.
  const connus = new Set(Object.keys(progres.fiches).map((k) => k.split(':')[0]));
  const rang = (i) => (connus.has(i.id) ? { fini: 1, blason: 3, composant: 5, conso: 7, eternel: 2, benediction: 3, augment: 1 } : { fini: 0, blason: 2, composant: 4, conso: 6, eternel: 0, benediction: 1, augment: 0 })[i.genre];
  const listeItems = [...items].filter((i) => genres.includes(i.genre) && typesPossibles(i).some((t) => types.includes(t)));
  const parId = new Map(listeItems.map((i) => [i.id, i]));
  const ordreNeuf = melanger(listeItems, alea).sort((a, b) => rang(a) - rang(b)), file = [...imposees];
  const rates = []; // { id, type, apres }
  const vus = new Set();
  let posees = 0, dernier = null, justes = 0, reprises = 0;
  const bilan = [];

  function choisir() {
    const t = maintenant();
    if (file.length) return file.shift();
    const pret = rates.findIndex((r) => r.apres <= posees && r.id !== dernier);
    const neuf = ordreNeuf.find((i) => !vus.has(i.id) && i.id !== dernier && typesPossibles(i).some((x) => types.includes(x) && !progres.fiches[cle(i.id, x)]));
    // Tant qu'il reste des items jamais vus, ils passent devant ; ensuite, ce sont les révisions.
    const inconnu = neuf && !connus.has(neuf.id), place = !inconnu || reprises < PART_REPRISES * (posees + 1);
    if (pret >= 0 && place) { const [r] = rates.splice(pret, 1); return { id: r.id, type: r.type, revient: true }; }
    const dus = [];
    for (const [k, f] of Object.entries(progres.fiches)) {
      const [id, type] = k.split(':');
      if (!parId.has(id) || !types.includes(type) || vus.has(id) || id === dernier || f.d > t || !typesPossibles(parId.get(id)).includes(type)) continue;
      dus.push({ id, type, b: f.b, d: f.d });
    }
    dus.sort((a, b) => a.b - b.b || a.d - b.d);
    if (dus.length && (!neuf || (inconnu ? place && posees % 3 === 2 : posees % 3 !== 2))) return { ...dus[0], reprise: true };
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
      vus.add(c.id); dernier = c.id; if (c.revient || c.reprise) reprises++;
      return { ...fabriquer(parId.get(c.id), c.type, tous || (listeItems.length > 12 ? listeItems : [...items]), niveau(progres, c.id, c.type), alea), revient: !!c.revient };
    },
    repondre(question, juste) {
      posees++; if (juste) justes++;
      repondre(progres, question.id, question.type, juste, maintenant());
      if (!juste && !question.revient) rates.push({ id: question.id, type: question.type, apres: posees + ECART_RATE });
      bilan.push({ id: question.id, type: question.type, juste });
    },
  };
}

// Deux items qui renforcent l'ultime, la compétence alternative ou l'attaque qui suit une compétence répondent au même besoin.
const besoins = (i) => [...i.tags, ...i.renforce.filter((r) => ['UL', 'AL', 'AC'].includes(r))];
const partage = (a, b) => besoins(a).filter((t) => besoins(b).includes(t)).length + (a.pour[0] === b.pour[0] ? 1.5 : 0) + Object.keys(a.stats).filter((s) => b.stats[s]).length * 0.4 + (a.genre === b.genre ? 1 : 0) + (a.eternel && a.eternel === b.eternel ? 2 : 0);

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
  if (['eternel', 'benediction', 'augment'].includes(i.genre)) return questionAtout(i, type, tous, niv, alea);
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
    return bloc("Dans quelle situation l'acheter ?", 'phrase', (x) => x.quand, memes.filter((x) => typesPossibles(x).includes('quand') && !besoins(x).some((t) => besoins(i).includes(t))));
  }
  const avecStats = Object.keys(i.stats).length > 0 && alea() < 0.45;
  if (avecStats) return { ...bloc('Quelles statistiques donne-t-il ?', 'phrase', (x) => ligneStats(x.stats), memes.filter((x) => Object.keys(x.stats).length)), variante: 'stats' };
  return { ...bloc("Comment s'appelle cet item ?", 'court', (x) => x.fr, memes), variante: 'nom' };
}

// Éternels, bénédictions et augments. « indice » s'affiche sous l'image : plusieurs bénédictions partagent le même dessin, leur nom est donc écrit.
function questionAtout(a, type, tous, niv, alea) {
  const memes = tous.filter((x) => x.genre === a.genre), prets = memes.filter((x) => typesPossibles(x).includes(type));
  const q = (enonce, forme, texte, candidats, plus) => ({ id: a.id, type, enonce, forme, bonne: texte(a), choix: melanger([texte(a), ...leurres(a, candidats, niv, alea, 3, texte).map(texte)], alea), ...plus });
  const parmi = (bonne, autres) => ({ bonne, choix: melanger([bonne, ...melanger([...new Set(autres)].filter((x) => x !== bonne), alea).slice(0, 3)], alea) });
  if (a.genre === 'augment') {
    const x = a.heros[0].heros, siens = x.augments; // les trois augments du même héros : exactement le choix à faire en jeu
    if (type === 'qui') return { id: a.id, type, enonce: 'À quel héros appartient cet augment ?', forme: 'court', indice: a.fr, ...parmi(x.nom, tous.filter((k) => k.genre === 'augment').map((k) => k.heros[0].heros.nom)) };
    if (type === 'effet') return q(`Que fait cet augment de ${x.nom} ?`, 'phrase', (k) => k.resume, siens.filter((k) => typesPossibles(k).includes('effet')));
    if (type === 'quand') return q(`Quand choisir cet augment de ${x.nom} ?`, 'phrase', (k) => k.quand, siens.filter((k) => typesPossibles(k).includes('quand')), { indice: a.fr });
    return q(`Comment s'appelle cet augment de ${x.nom} ?`, 'court', (k) => k.fr, siens);
  }
  if (a.genre === 'benediction') {
    if (type === 'qui') return { id: a.id, type, enonce: 'De quel Éternel vient cette bénédiction ?', forme: 'court', indice: a.fr, neutre: true, ...parmi(a.eternel.fr, tous.filter((k) => k.genre === 'benediction').map((k) => k.eternel.fr)) };
    if (type === 'effet') return q('Que fait cette bénédiction ?', 'phrase', (k) => k.resume, prets, { indice: a.fr });
    return q('Quelle bénédiction a cet effet ?', 'court', (k) => k.fr, prets, { indice: a.resume, long: true });
  }
  if (type === 'effet') return q('Que fait cet Éternel ?', 'phrase', (k) => k.resume, prets);
  if (type === 'qui') return { id: a.id, type, enonce: 'Quel profil en profite le plus ?', forme: 'court', indice: a.fr, ...parmi(PROFILS[a.pour[0]], Object.keys(PROFILS).filter((p) => !a.pour.includes(p)).map((p) => PROFILS[p])) };
  if (type === 'quand') return q('Dans quelle situation le choisir ?', 'phrase', (k) => k.quand, prets, { indice: a.fr });
  return q("Comment s'appelle cet Éternel ?", 'court', (k) => k.fr, memes);
}
