import { app, rangement } from '../etat.js';
import { h, imgItem, riche, brut, segments, puces } from '../dom.js';
import { creerSeance, progresVide, TYPES } from '../quiz-moteur.js';
import { PROFILS, ligneStats, valeurStat, STATS, statsTriees, enumerer } from '../termes.js';

const DEFAUT = { mode: 'choix', types: Object.keys(TYPES), longueur: 10, contenu: 'tout' };
const CONTENUS = { tout: ['fini', 'blason', 'composant', 'conso'], fini: ['fini', 'blason'], composant: ['composant', 'conso'] };
let seance = null, question = null, mode = 'choix';
export const enCours = () => !!seance;

export function vueQuiz(vue) {
  if (seance) { // retour d'une fiche : une question déjà répondue n'est pas reposée, une carte retournée le reste
    if (question?.faite) question = seance.suivante();
    if (!question) return bilan(vue);
    return question.retournee ? dos(vue, app.D.items.get(question.id)) : montrer(vue);
  }
  const r = { ...DEFAUT, ...rangement.lire('reglagesQuiz', {}) };
  const p = rangement.lire('quiz', progresVide());
  const items = [...app.D.items.values()], t = Date.now();
  const vus = new Set(Object.keys(p.fiches).map((k) => k.split(':')[0])), aRevoir = new Set(Object.entries(p.fiches).filter(([, f]) => f.d <= t).map(([k]) => k.split(':')[0]));
  const finis = items.filter((i) => i.genre === 'fini');
  const vedette = finis[Math.floor(Math.random() * finis.length)];
  const garder = (m) => { Object.assign(r, m); rangement.ecrire('reglagesQuiz', r); dessiner(); };
  const zone = h('div.reglages');
  const dessiner = () => zone.replaceChildren(
    h('div', h('p.titre', 'Façon de répondre'), segments('Façon de répondre', [['choix', 'Choix multiples'], ['cartes', 'Cartes à retourner']], r.mode, (v) => garder({ mode: v }))),
    h('div', h('p.titre', 'Ce que tu veux deviner'), puces('Ce que tu veux deviner', Object.entries(TYPES), r.types, (v) => {
      const n = r.types.includes(v) ? r.types.filter((x) => x !== v) : [...r.types, v]; if (n.length) garder({ types: n });
    })),
    h('div', h('p.titre', 'Items'), segments('Items', [['tout', "Les finis d'abord"], ['fini', 'Finis seulement'], ['composant', 'Composants']], r.contenu, (v) => garder({ contenu: v }))),
    h('div', h('p.titre', 'Nombre de questions'), segments('Nombre de questions', [[10, '10'], [20, '20'], [0, 'Sans fin']], r.longueur, (v) => garder({ longueur: v }))));
  dessiner();
  vue.replaceChildren(h('div.quiz.quiz-accueil.scene', { vars: { '--teinte': vedette.teinte } },
    imgItem(vedette, 184, '', false), h('h1', 'Que fait cet item ?'),
    h('p', vus.size ? `${aRevoir.size ? `${aRevoir.size} item${aRevoir.size > 1 ? 's' : ''} à revoir aujourd'hui, ` : "Rien à revoir aujourd'hui, "}${items.length - vus.size} jamais vu${items.length - vus.size > 1 ? 's' : ''}.` : "Regarde l'image, retrouve l'item. Ceux que tu rates reviennent plus souvent."),
    zone, h('div.colle', h('button.bouton.or.large', { type: 'button', id: 'commencer', onclick: () => demarrer(vue, r) }, 'Commencer'))));
  vue.querySelector('.scene > img').classList.add('vitrine');
}

function demarrer(vue, r, seulement) {
  const p = rangement.lire('quiz', progresVide());
  mode = r.mode;
  const items = seulement ? seulement.map((id) => app.D.items.get(id)) : [...app.D.items.values()];
  seance = creerSeance({ items, progres: p, types: r.types, longueur: seulement ? seulement.length : r.longueur, genres: seulement ? CONTENUS.tout : CONTENUS[r.contenu] });
  seance.progres = p; seance.reglages = r;
  question = seance.suivante();
  montrer(vue);
}
const quitter = (vue) => { seance = null; question = null; vueQuiz(vue); };

function cadre(vue, contenu, item) {
  const n = seance.posees + 1, l = seance.longueur;
  vue.replaceChildren(h('div.quiz.scene', { vars: { '--teinte': item.teinte } },
    h('div.avancee', h('span', { id: 'compteur' }, l ? `Question ${n} sur ${l}` : `Question ${n}`), h('button', { type: 'button', onclick: () => (seance.posees ? (question = null, bilan(vue)) : quitter(vue)) }, 'Arrêter')),
    l > 0 && h('div.barre', { vars: { '--part': String(seance.posees / l) } }, h('i')), contenu));
  scrollTo(0, 0);
}
const image = (i, revele) => { const im = imgItem(i, 200, revele ? i.fr : 'Item à deviner', false); im.classList.add('devine'); return im; };

function valider(juste) {
  seance.repondre(question, juste); question.faite = true;
  rangement.ecrire('quiz', seance.progres);
}
function avancer(vue) { question = seance.suivante(); if (question) montrer(vue); else bilan(vue); }

function montrer(vue) {
  const i = app.D.items.get(question.id), q = question;
  const tete = [image(i), h('h1.enonce', q.enonce), q.revient && h('p.revient', "Tu l'as raté tout à l'heure : nouvelle chance.")];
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
    zone.append(h('div.verdict', h(`p.mot.${juste ? 'oui' : 'non'}`, { id: 'mot' }, juste ? 'Bonne réponse' : 'Raté'), h('h2', i.fr), h('p.nom-en', i.en),
      explication(i, q), detail(i)), h('div.colle', suite));
    suite.focus({ preventScroll: true });
    zone.querySelector('.verdict').scrollIntoView({ block: 'nearest' });
  }
  cadre(vue, [tete, grille, zone], i);
}
// Le pourquoi en une phrase, différent selon ce qui était demandé.
function explication(i, q) {
  if (q.type === 'effet') return h('p', riche(i.qui));
  if (q.type === 'qui') return h('p', riche(i.qui), ' ', riche(i.resume));
  if (q.type === 'quand') return h('p', riche(i.resume));
  return [q.variante === 'stats' ? null : h('p.discret', ligneStats(i.stats)), h('p', riche(i.resume))];
}

// L'effet complet, caché tant qu'on ne le demande pas. Sans effet, seul le lien vers la fiche reste.
function detail(i) {
  const fiche = h('p', h('a', { href: `#/items/${i.id}` }, 'Voir la fiche complète'));
  if (!i.effets.some((e) => e.texte) || !i.effet.length) return fiche;
  const zone = h('div.detail', { id: 'detail', hidden: true, vars: { '--teinte': i.teinte } },
    i.aRevoir && h('p.revoir', 'À revoir : cet item a changé, ce texte décrit encore son ancien effet.'),
    h('ul.effet', i.effet.map((e) => h('li', riche(e, { chiffres: true })))), fiche);
  const bouton = h('button.bouton.voir-detail', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'detail', onclick: () => {
    zone.hidden = !zone.hidden; bouton.setAttribute('aria-expanded', String(!zone.hidden)); bouton.textContent = zone.hidden ? 'Voir le détail' : 'Masquer le détail';
    if (!zone.hidden) zone.scrollIntoView({ block: 'nearest' });
  } }, 'Voir le détail');
  return [bouton, zone];
}

function dos(vue, i) {
  question.retournee = true;
  const q = question, dire = (ok) => { valider(ok); avancer(vue); };
  const reponse = q.type === 'effet' ? h('p.resume', riche(i.resume)) : q.type === 'qui' ? h('p.resume', `${enumerer(i.pour.map((p) => PROFILS[p]))}. `, riche(i.qui)) : q.type === 'quand' ? h('p.resume', riche(i.quand)) : null;
  cadre(vue, [image(i, true), h('div.carte-dos', h('h2', { id: 'reponse' }, i.fr), h('p.nom-en', i.en), h('div.section', reponse,
    q.type !== 'effet' && h('p', riche(i.resume)), detail(i), h('div.section', statsListe(i)))),
  h('div.colle', h('button.bouton.large', { type: 'button', id: 'rate', onclick: () => dire(false) }, 'À revoir'), h('button.bouton.or.large', { type: 'button', id: 'su', onclick: () => dire(true) }, 'Je savais'))], i);
}
export const statsListe = (i) => h('dl.stats', statsTriees(i.stats).map(([s, v]) => h('div', h('dd', valeurStat(s, v)), h('dt', STATS[s].nom))));

function bilan(vue) {
  const s = seance, rates = [...new Set(s.bilan.filter((b) => !b.juste).map((b) => b.id))];
  const refaire = () => { const r = s.reglages; seance = null; demarrer(vue, r, rates); };
  vue.replaceChildren(h('div.quiz', h('h1', 'Bilan'), h('p.score', { id: 'score' }, `${s.justes} sur ${s.posees}`),
    rates.length ? h('div.section', h('h2', 'À retravailler'), h('ul', rates.map((id) => { const i = app.D.items.get(id); return h('li', h('a.ligne-item', { href: `#/items/${id}` }, imgItem(i, 52), h('span', h('span.nom', i.fr), h('br'), h('span.sous', brut(i.resume))))); })))
      : h('p.section', 'Aucune erreur. Ces items reviendront plus tard, pour vérifier que tu les retiens.'),
    h('div.section.rang', rates.length > 0 && h('button.bouton', { type: 'button', id: 'refaire', onclick: refaire }, 'Refaire les ratés'), h('button.bouton.or', { type: 'button', id: 'encore', onclick: () => { const r = s.reglages; seance = null; demarrer(vue, r); } }, 'Nouvelle séance'), h('button.bouton.nu', { type: 'button', onclick: () => quitter(vue) }, 'Réglages'))));
  scrollTo(0, 0);
}

// Clavier (PC) : 1 à 4 pour répondre.
export function toucheQuiz(e) {
  if (!seance || !question || document.querySelector('dialog[open]')) return;
  const b = document.querySelectorAll('#choix button')[Number(e.key) - 1];
  if (b && !b.disabled) b.click();
}
