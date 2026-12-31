// Le build en cours : le dernier ouvert ou commencé. On y ajoute des items depuis n'importe quelle page ; il reste sur l'appareil.
import { app, rangement } from '../etat.js';
import { h, imgItem, imgHeros, feuille, annoncer } from '../dom.js';
import { versLien, depuisLien, placeDansBuild, utileAuRole, direJoue, garderRole, roleDe, EMPLACEMENTS } from '../conseils.js';
import { enumerer, ligneStats, NOTES, ROLES, EN_ROLE } from '../termes.js';
import { choisirHeros } from './builds.js';

export const lireBuilds = () => rangement.lire('builds', []);
export const nomBuild = (b) => b.nom || `Build ${app.D.heros.get(b.heros).nom}`;
export const estEnregistre = (b) => lireBuilds().some((k) => versLien(k) === versLien(b));

// Le rôle du build, en badge à côté de son nom.
export const badgeRole = (b) => { const r = roleDe(app.D.heros.get(b.heros), b); return r && h('span.badge-role', { 'data-role': r }, ROLES[r]); };

let memoire = null; // sert seulement si le stockage de l'appareil est bloqué
export function lireEnCours() {
  const g = rangement.lire('enCours', memoire), b = g?.lien && depuisLien(app.D, g.lien.replace('#/build/', '').split('/'));
  return b ? { ...b, id: g.id || null } : null;
}
export function garderEnCours(b) { memoire = b && { lien: versLien(b), id: b.id || null }; rangement.ecrire('enCours', memoire); }

// Passer à un autre build : si le précédent avait des items non enregistrés, on propose de le reprendre.
export function ouvrirEnCours(b) {
  const avant = lireEnCours(); garderEnCours(b);
  if (avant && !estEnregistre(avant) && !avant.items.every((i) => b.items.includes(i))) annoncer(`« ${nomBuild(avant)} » n'était pas enregistré.`, { nom: 'Le reprendre', faire: () => { garderEnCours(avant); location.hash = versLien(avant); } });
}

const changer = (b) => { garderEnCours(b); peindre(); };
export const nouveauBuild = (x, role) => ({ heros: x.id, role: garderRole(x, role), blason: null, items: [], nom: '', augment: null, eternel: null, benedictions: [null, null], id: null });

function choisirBuild(faire) {
  const B = lireEnCours(), l = lireBuilds().filter((b) => app.D.heros.has(b.heros)), autreHeros = () => choisirHeros((x, role) => faire(nouveauBuild(x, role)), 'Un build pour quel héros ?');
  if (!B && !l.length) { autreHeros(); return; }
  const ligne = (b) => h('button.ligne-item', { type: 'button', 'data-choix-build': b.id, onclick: () => { d.close(); faire(b); } }, imgHeros(app.D.heros.get(b.heros), 51), h('span', h('span.nom', nomBuild(b), ' ', badgeRole(b)), h('span.sous', ` ${b.items.length} item${b.items.length > 1 ? 's' : ''} sur ${EMPLACEMENTS}`)));
  const d = feuille('Ajouter à quel build ?', [h('div.rang', h('button.bouton.or', { type: 'button', id: 'commencer-build', onclick: () => { d.close(); autreHeros(); } }, 'Nouveau build'),
    B && h('button.bouton.nu', { type: 'button', id: 'ranger-build', onclick: () => { d.close(); changer(null); annoncer('Barre du build cachée.', { nom: 'Annuler', faire: () => changer(B) }); } }, 'Cacher la barre')),
  l.length > 0 && h('div.section', h('h3', 'Mes builds'), l.map(ligne))]);
}

function remplacer(B, i, { contre, gene }) {
  const poser = (a) => { const reste = B.items.filter((id) => id === a.id || !gene.some((g) => g.id === id)); changer({ ...B, items: reste.map((id) => (id === a.id ? i.id : id)) }); annoncer(`${i.fr} remplace ${enumerer((gene.length ? gene : [a]).map((g) => g.fr))}.`, { nom: 'Annuler', faire: () => changer(B) }); };
  const d = feuille(gene.length ? 'Impossible à avoir en même temps' : 'Ton build est complet', [h('p', gene.length ? `${i.fr} ne peut pas aller avec ${enumerer(gene.map((g) => g.fr))}. Tu peux le mettre à la place.` : `Choisis l'item que ${i.fr} va remplacer.`),
    gene.length ? h('div.rang.section', h('button.bouton.or', { type: 'button', id: 'confirmer-remplacement', onclick: () => { d.close(); poser(gene[0]); } }, 'Remplacer'), h('button.bouton.nu', { type: 'button', onclick: () => d.close() }, 'Garder mon build'))
      : h('div.section', contre.map((a) => h('button.ligne-item', { type: 'button', 'data-remplacer': a.id, onclick: () => { d.close(); poser(a); } }, imgItem(a, 51), h('span', h('span.nom', a.fr), h('span.sous', ` ${ligneStats(a.stats)}`)))))]);
}

function ajouter(B, i) {
  const p = placeDansBuild(app.D, B, i);
  if (p.etat === 'remplacer') remplacer(B, i, p);
  else if (p.etat === 'libre' && i.genre === 'blason') { const a = app.D.items.get(B.blason); changer({ ...B, blason: i.id }); if (a) annoncer(`${i.fr} remplace ${a.fr}.`, { nom: 'Annuler', faire: () => changer(B) }); }
  else if (p.etat === 'libre') changer({ ...B, items: [...B.items, i.id] });
}

function toucher(i) {
  const B = lireEnCours();
  if (!B) { choisirBuild((b) => { ouvrirEnCours(b); peindre(); ajouter(b, i); }); return; }
  if (placeDansBuild(app.D, B, i).etat !== 'dedans') { ajouter(B, i); return; }
  changer(i.genre === 'blason' ? { ...B, blason: null } : { ...B, items: B.items.filter((k) => k !== i.id) });
  annoncer(`${i.fr} retiré du build.`, { nom: 'Annuler', faire: () => changer(B) });
}

const TEXTES = { libre: 'Ajouter', dedans: '✓ Ajouté', remplacer: 'Remplacer' };
function habiller(b, B) {
  const i = app.D.items.get(b.dataset.ajout), { etat } = placeDansBuild(app.D, B, i), texte = `${TEXTES[etat]}${'long' in b.dataset && etat !== 'remplacer' ? ' au build' : ''}`;
  b.textContent = texte; b.setAttribute('aria-label', `${texte} : ${i.fr}`); b.setAttribute('aria-pressed', String(etat === 'dedans'));
}
// Rien pour les composants, les consommables et les blasons de départ : ils ne font pas partie d'un build fini.
export function boutonBuild(i, B = lireEnCours(), long = false) {
  if (!placeDansBuild(app.D, B, i)) return null;
  const b = h('button.bouton.ajout', { type: 'button', 'data-ajout': i.id, 'data-long': long, onclick: () => toucher(i) }); habiller(b, B); return b;
}

// « Excellent sur Khaimera, très joué en jungle » : ce que vaut l'item pour le héros du build, et pour son rôle.
function noter(p, B) {
  const x = B && app.D.heros.get(B.heros), i = app.D.items.get(p.dataset.noteBuild), s = x?.items.find((k) => k.id === i.id), role = x && roleDe(x, B);
  const joue = x && direJoue(app.D, x, role, i), utile = joue ? (s && joue.sien ? joue.court : joue.texte) : x && utileAuRole(app.D, x, role, i) ? `utile ${EN_ROLE[role].replace(/^./, (l) => l.toLowerCase())}` : '';
  p.className = `note note-${s?.note || 1}`; p.textContent = [s && `${NOTES[s.note]} sur ${x.nom}`, utile].filter(Boolean).join(', ').replace(/^./, (l) => l.toUpperCase()); p.hidden = !p.textContent;
}
export const noteBuild = (i, B) => { const p = h('p.note', { 'data-note-build': i.id }); noter(p, B); return p; };

function remplirBarre(z, B) {
  z.hidden = !B; if (!B) { z.replaceChildren(); return; }
  const D = app.D, x = D.heros.get(B.heros), c = D.items.get(B.blason), n = B.items.length;
  z.replaceChildren(h('button', { type: 'button', id: 'changer-build', 'aria-label': `Changer de build, actuellement ${nomBuild(B)}`, onclick: () => choisirBuild((b) => { ouvrirEnCours(b); peindre(); }) }, imgHeros(x, 44, '', false)),
    h('a', { href: versLien(B), id: 'voir-build', 'aria-label': `Voir ${nomBuild(B)}, ${n} item${n > 1 ? 's' : ''} sur ${EMPLACEMENTS}` },
      h('span.case.blason', c && imgItem(c, 40, '', false)), Array.from({ length: EMPLACEMENTS }, (_, k) => h('span.case', B.items[k] && imgItem(D.items.get(B.items[k]), 40, '', false))), h('b', 'Voir')));
}
export function barreBuild() { const z = h('div.barre-build', { id: 'barre-build', role: 'region', 'aria-label': 'Build en cours' }); remplirBarre(z, lireEnCours()); return z; }

function peindre() {
  const B = lireEnCours(), z = document.getElementById('barre-build');
  for (const b of document.querySelectorAll('[data-ajout]')) habiller(b, B);
  for (const p of document.querySelectorAll('[data-note-build]')) noter(p, B);
  if (z) remplirBarre(z, B);
}
