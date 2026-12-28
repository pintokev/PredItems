import { app, rangement } from '../etat.js';
import { h, imgItem, imgAtout, riche, segments, puces } from '../dom.js';
import { creerSeance, progresVide, TYPES, SUJETS } from '../quiz-moteur.js';
import { valeurStat, STATS, statsTriees } from '../termes.js';
import { badges, corpsFiche } from './items.js';
import { detailItem } from './detail.js';
import { corpsAtout, effetAtout, lienAtout, origineAtout } from './atouts.js';

const DEFAUT = { mode: 'choix', types: Object.keys(TYPES), longueur: 10, contenu: 'tout', sujet: 'items' };
const CONTENUS = { tout: ['fini', 'blason', 'composant', 'conso'], fini: ['fini', 'blason'], composant: ['composant', 'conso'] };
const contenu = (r) => (r.sujet === 'items' ? CONTENUS[r.contenu] : SUJETS[r.sujet].genres);
// Un item, ou un Éternel, une bénédiction, un augment : les écrans du quiz les traitent pareil.
const trouver = (id) => app.D.items.get(id) || app.D.atouts.get(id);
const img = (i, ...o) => (i.dossier ? imgAtout(i, ...o) : imgItem(i, ...o));
const lien = (i) => (i.dossier ? lienAtout(i) : `#/items/${i.id}`);
const sousTitre = (i) => (i.dossier ? h('p.discret', origineAtout(i)) : badges(i));
let seance = null, question = null, mode = 'choix';
export const enCours = () => !!seance;

export function vueQuiz(vue) {
  if (seance) { // retour d'une fiche : une question déjà répondue n'est pas reposée, une carte retournée le reste
    if (question?.faite) question = seance.suivante();
    if (!question) return bilan(vue);
    return question.retournee ? dos(vue, trouver(question.id)) : montrer(vue);
  }
  const r = { ...DEFAUT, ...rangement.lire('reglagesQuiz', {}) }; if (!SUJETS[r.sujet]) r.sujet = 'items';
  const p = rangement.lire('quiz', progresVide());
  const items = r.sujet === 'items' ? [...app.D.items.values()] : [...app.D.atouts.values()].filter((a) => contenu(r).includes(a.genre)), t = Date.now(), dedans = new Set(items.map((i) => i.id));
  const vus = new Set(Object.keys(p.fiches).map((k) => k.split(':')[0]).filter((id) => dedans.has(id))), aRevoir = new Set(Object.entries(p.fiches).filter(([, f]) => f.d <= t).map(([k]) => k.split(':')[0]).filter((id) => dedans.has(id)));
  const finis = items.filter((i) => ['fini', 'eternel', 'augment'].includes(i.genre));
  const vedette = finis[Math.floor(Math.random() * finis.length)];
  const garder = (m) => { Object.assign(r, m); rangement.ecrire('reglagesQuiz', r); if (m.sujet) vueQuiz(vue); else dessiner(); };
  const zone = h('div.reglages');
  const dessiner = () => zone.replaceChildren(...[
    h('div', h('p.titre', 'Ce que tu veux apprendre'), segments('Ce que tu veux apprendre', Object.entries(SUJETS).map(([k, s]) => [k, s.nom]), r.sujet, (v) => garder({ sujet: v }))),
    h('div', h('p.titre', 'Façon de répondre'), segments('Façon de répondre', [['choix', 'Choix multiples'], ['cartes', 'Cartes à retourner']], r.mode, (v) => garder({ mode: v }))),
    h('div', h('p.titre', 'Ce que tu veux deviner'), puces('Ce que tu veux deviner', Object.entries(SUJETS[r.sujet].types), r.types, (v) => {
      const n = r.types.includes(v) ? r.types.filter((x) => x !== v) : [...r.types, v]; if (n.length) garder({ types: n });
    })),
    r.sujet === 'items' && h('div', h('p.titre', 'Items'), segments('Quels items', [['tout', "Les finis d'abord"], ['fini', 'Finis seulement'], ['composant', 'Composants']], r.contenu, (v) => garder({ contenu: v }))),
    h('div', h('p.titre', 'Nombre de questions'), segments('Nombre de questions', [[10, '10'], [20, '20'], [0, 'Sans fin']], r.longueur, (v) => garder({ longueur: v })))].filter(Boolean));
  dessiner();
  vue.replaceChildren(h('div.quiz.quiz-accueil.scene', { vars: { '--teinte': vedette.teinte } },
    img(vedette, 184, '', false), h('h1', { items: 'Que fait cet item ?', eternels: 'Que fait cet Éternel ?', augments: 'Que fait cet augment ?' }[r.sujet]),
    h('p', vus.size ? `${aRevoir.size ? `${aRevoir.size} à revoir aujourd'hui, ` : "Rien à revoir aujourd'hui, "}${items.length - vus.size} jamais vu${items.length - vus.size > 1 ? 's' : ''}.` : r.sujet === 'items' ? "Regarde l'image, retrouve l'item. Ceux que tu rates reviennent plus souvent." : { eternels: `${app.D.eternels.length} Éternels, puis leurs ${items.length - app.D.eternels.length} bénédictions. Ce que tu rates revient plus souvent.`, augments: 'Les trois augments de chaque héros. Ceux que tu rates reviennent plus souvent.' }[r.sujet]),
    zone, h('div.colle', h('button.bouton.or.large', { type: 'button', id: 'commencer', onclick: () => demarrer(vue, r) }, 'Commencer'))));
  vue.querySelector('.scene > img').classList.add('vitrine');
}

// « seulement » : les questions ratées à refaire, telles quelles.
function demarrer(vue, r, seulement) {
  const p = rangement.lire('quiz', progresVide());
  mode = r.mode;
  const tous = [...app.D.items.values(), ...app.D.atouts.values()], items = seulement ? seulement.map((q) => trouver(q.id)) : tous;
  // Les mauvaises réponses viennent de tout le jeu, même quand on ne refait que deux items ratés.
  seance = creerSeance({ items, tous: seulement ? tous : null, imposees: seulement || [], progres: p, types: r.types, longueur: seulement ? seulement.length : r.longueur, genres: seulement ? [...new Set(items.map((i) => i.genre))] : contenu(r) });
  seance.progres = p; seance.reglages = r;
  question = seance.suivante();
  montrer(vue);
}
const quitter = (vue) => { seance = null; question = null; vueQuiz(vue); };

function cadre(vue, contenu, item) {
  const n = seance.posees + 1, l = seance.longueur;
  vue.replaceChildren(h('div.quiz.scene', { vars: { '--teinte': question?.neutre && !question.faite ? '#7fa9b8' : item.teinte } },
    h('div.avancee', h('span', { id: 'compteur' }, l ? `Question ${n} sur ${l}` : `Question ${n}`), h('button', { type: 'button', onclick: () => (seance.posees ? (question = null, bilan(vue)) : quitter(vue)) }, 'Arrêter')),
    l > 0 && h('div.barre', { vars: { '--part': String(seance.posees / l) } }, h('i')), contenu));
  scrollTo(0, 0);
}
const image = (i, revele) => { const im = img(i, 200, revele ? i.fr : 'À deviner', false); im.classList.add('devine'); if (question?.neutre && !revele) im.style.setProperty('--teinte', '#7fa9b8'); return im; };

function valider(juste) {
  seance.repondre(question, juste); question.faite = true;
  rangement.ecrire('quiz', seance.progres);
}
function avancer(vue) { question = seance.suivante(); if (question) montrer(vue); else bilan(vue); }

function montrer(vue) {
  const i = trouver(question.id), q = question;
  const tete = [image(i), h('h1.enonce', q.enonce), q.indice && h(`p.indice${q.long ? '.long' : ''}`, { id: 'indice' }, riche(q.indice, { termes: false, chiffres: q.long })), q.revient && h('p.revient', "Tu l'as raté tout à l'heure : nouvelle chance.")];
  if (mode === 'cartes') {
    return cadre(vue, [tete, h('div.colle', h('button.bouton.or.large', { type: 'button', id: 'retourner', onclick: () => dos(vue, i) }, 'Retourner la carte'))], i);
  }
  const zone = h('div'), boutons = q.choix.map((c) => h('button', { type: 'button', onclick: () => repondre(c) }, riche(c, { termes: false, liens: false })));
  const grille = h(`div.choix${q.forme === 'court' ? '.court' : ''}`, { id: 'choix' }, boutons);
  let fait = false;
  function repondre(c) {
    if (fait) return; fait = true;
    const juste = c === q.bonne;
    q.choix.forEach((x, k) => { boutons[k].disabled = true; if (x === q.bonne) boutons[k].classList.add('juste'); else if (x === c) boutons[k].classList.add('faux'); });
    valider(juste);
    const suite = h('button.bouton.or.large', { type: 'button', id: 'suivant', onclick: () => avancer(vue) }, seance.finie ? 'Voir le bilan' : 'Question suivante');
    zone.append(h('div.verdict', h('div.verdict-tete', h(`p.mot.${juste ? 'oui' : 'non'}`, { id: 'mot' }, juste ? 'Bonne réponse' : 'Raté'), h('h2', i.fr), i.en !== i.fr && h('p.nom-en', i.en), sousTitre(i)), ficheQuiz(i, q)), h('div.colle', suite));
    suite.focus({ preventScroll: true });
    zone.querySelector('.verdict-tete').scrollIntoView({ block: 'nearest' });
  }
  cadre(vue, [tete, grille, zone], i);
}
// Après la réponse : la fiche complète, en commençant par ce qui était demandé.
const ficheQuiz = (i, q) => h('div.fiche', { id: 'fiche-quiz', vars: { '--teinte': i.teinte } }, (i.dossier ? corpsAtout : corpsFiche)(i, { premier: ['qui', 'quand'].includes(q.type) && i[q.type] ? q.type : null }));

function dos(vue, i) {
  question.retournee = true;
  const q = question, dire = (ok) => { valider(ok); avancer(vue); };
  cadre(vue, [image(i, true), h('div.carte-dos', h('h2', { id: 'reponse' }, i.fr), i.en !== i.fr && h('p.nom-en', i.en), sousTitre(i)), ficheQuiz(i, q),
  h('div.colle', h('button.bouton.large', { type: 'button', id: 'rate', onclick: () => dire(false) }, 'À revoir'), h('button.bouton.or.large', { type: 'button', id: 'su', onclick: () => dire(true) }, 'Je savais'))], i);
}
export const statsListe = (i) => h('dl.stats', statsTriees(i.stats).map(([s, v]) => h('div', h('dd', valeurStat(s, v)), h('dt', STATS[s].nom))));

function bilan(vue) {
  const s = seance, rates = [...new Set(s.bilan.filter((b) => !b.juste).map((b) => b.id))], questions = rates.map((id) => { const { type } = s.bilan.find((b) => b.id === id && !b.juste); return { id, type }; });
  const refaire = () => { const r = s.reglages; seance = null; demarrer(vue, r, questions); };
  vue.replaceChildren(h('div.quiz', h('h1', 'Bilan'), h('p.score', { id: 'score' }, `${s.justes} sur ${s.posees}`),
    rates.length ? h('div.section', h('h2', 'À retravailler'), h('ul', rates.map((id) => { const i = trouver(id); return h('li.synergie', { 'data-rate': id }, h('a', { href: lien(i), tabindex: '-1', 'aria-hidden': 'true' }, img(i, 54)), h('div', h('a.nom', { href: lien(i) }, i.fr), i.dossier ? [h('p.discret.petit', origineAtout(i)), effetAtout(i)] : [h('p', riche(i.resume)), detailItem(i)])); })))
      : h('p.section', 'Aucune erreur. Ces questions reviendront plus tard, pour vérifier que tu retiens bien.'),
    h('div.section.rang', rates.length > 0 && h('button.bouton', { type: 'button', id: 'refaire', onclick: refaire }, 'Refaire les ratés'), h('button.bouton.or', { type: 'button', id: 'encore', onclick: () => { const r = s.reglages; seance = null; demarrer(vue, r); } }, 'Nouvelle séance'), h('button.bouton.nu', { type: 'button', onclick: () => quitter(vue) }, 'Réglages'))));
  scrollTo(0, 0);
}

// Clavier (PC) : 1 à 4 pour répondre.
export function toucheQuiz(e) {
  if (!seance || !question || document.querySelector('dialog[open]')) return;
  const b = document.querySelectorAll('#choix button')[Number(e.key) - 1];
  if (b && !b.disabled) b.click();
}
