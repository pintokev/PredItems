import { app } from '../etat.js';
import { h, imgItem, imgHeros, riche, puces, segments } from '../dom.js';
import { CLASSES, ROLES, EN_ROLE, NOTES, enumerer, nombre, sansAccent } from '../termes.js';
import { totaux, classerItems, sourceRole, garderRole, versLien, NIVEAU_MAX } from '../conseils.js';
import { detailItem, listeCompetences, nomComp } from './detail.js';
import { augmentsDe, ligneChoix } from './atouts.js';
import { ordresHeros } from './ordre.js';
import { boutonsSynergie, boutonAjoutSynergie } from './admin.js';

let role = '', q = '', choix = {}; // choix : le rôle regardé sur la page d'un héros
export const tuileHeros = (x, o = {}) => h(o.clic ? 'button.tuile' : 'a.tuile', o.clic ? { type: 'button', onclick: o.clic, 'data-heros': x.id } : { href: `#/heros/${x.id}`, 'data-heros': x.id }, imgHeros(x, 110), h('span', x.nom));

export function vueHeros(vue, [id]) {
  if (id) return pageHeros(vue, app.D.heros.get(id));
  const zone = h('div'), filtres = h('div');
  const dessiner = () => {
    filtres.replaceChildren(puces('Rôle', [['', 'Tous'], ['JUNGLE', 'Jungle'], ['OFFLANE', 'Offlane'], ['MIDLANE', 'Mid'], ['CARRY', 'Carry'], ['SUPPORT', 'Support']], [role], (v) => { role = v; dessiner(); }));
    const l = [...app.D.heros.values()].filter((x) => (!role || x.roles.includes(role)) && x.cherche.includes(sansAccent(q)));
    zone.replaceChildren(l.length ? h('div.heros-grille', l.map((x) => tuileHeros(x))) : h('p.attente', 'Aucun héros ne correspond.'));
  };
  const champ = h('input', { type: 'search', placeholder: 'Nom du héros', 'aria-label': 'Chercher un héros', autocomplete: 'off', value: q, oninput: () => { q = champ.value; dessiner(); } });
  vue.replaceChildren(h('div', h('h1', 'Héros'), h('div.recherche', champ), filtres, zone));
  dessiner();
}

function pageHeros(vue, x) {
  if (!x) { vue.replaceChildren(h('p.attente', "Ce héros n'existe pas. ", h('a', { href: '#/heros' }, 'Voir tous les héros'))); return; }
  const D = app.D;
  if (choix.heros !== x.id) choix = { heros: x.id, role: x.roles[0] };
  // Un item conseillé par l'app, ou seulement très joué dans ce rôle (« s » est alors absent).
  const ligne = ({ item: i, conseille: s, raison, role: utile, joue }) => {
    const c = s && x.competences.find((k) => k.id === s.comp);
    if (!s) return h('div.synergie', { 'data-joue': i.id }, h('a', { href: `#/items/${i.id}`, tabindex: '-1', 'aria-hidden': 'true' }, imgItem(i, 54)), h('div', h('p.haut', h('a.nom', { href: `#/items/${i.id}` }, i.fr), h('span.nom-en.petit', i.en)), joue && h('p.raison-joue', `${joue.texte.replace(/^./, (l) => l.toUpperCase())}.`), h('p', riche(raison)), utile && h('p.raison-role', h('b', `${EN_ROLE[choix.role]} : `), utile), detailItem(i)));
    return h('div.synergie', { 'data-synergie': s.id }, h('a', { href: `#/items/${i.id}`, tabindex: '-1', 'aria-hidden': 'true' }, imgItem(i, 54)), h('div',
      h('p.haut', h('a.nom', { href: `#/items/${i.id}` }, i.fr), h('span.nom-en.petit', i.en), h(`span.note.note-${s.note}`, NOTES[s.note])),
      joue && h('p.raison-joue', `${joue.texte.replace(/^./, (l) => l.toUpperCase())}.`), c && nomComp(c), h('p', riche(s.pourquoi)), utile && h('p.raison-role', h('b', `${EN_ROLE[choix.role]} : `), utile), detailItem(i),
      s.aRevoir && h('p.revoir', `À revoir : le héros ou l'item a changé au patch ${D.version}.`),
      s.avec.length > 0 && h('p.avec', 'Va bien avec', s.avec.map((a) => { const o = D.items.get(a); return h('a', { href: `#/items/${a}` }, imgItem(o, 30), o.fr); })),
      boutonsSynergie(x, s)));
  };
  // Les mêmes conseils que dans un build : les huit meilleurs pour ce rôle, puis le reste de ses items conseillés.
  const zoneItems = h('div', { id: 'items-heros' }), lien = h('a', `Créer un build pour ${x.nom}`);
  const tracerItems = () => {
    const l = classerItems(D, x, choix.role), haut = l.slice(0, 8), reste = l.slice(8).filter((k) => k.conseille), en = EN_ROLE[choix.role].replace(/^./, (c) => c.toLowerCase());
    lien.setAttribute('href', versLien({ heros: x.id, role: garderRole(x, choix.role), items: [] }));
    zoneItems.replaceChildren(h('section.section', h('h2', `Items ${en}`), segments('Rôle', Object.entries(ROLES), choix.role, (v) => { choix.role = v; tracerItems(); }), h('p.discret', { id: 'source-role' }, sourceRole(D, x, choix.role)), h('div', { id: 'items-role' }, haut.map(ligne))),
      ...(reste.length ? [h('section.section', h('h2', 'Ses autres items conseillés'), reste.map(ligne))] : []), ...[boutonAjoutSynergie(x)].filter(Boolean));
  };
  tracerItems();
  vue.replaceChildren(h('div', h('a.retour', { href: '#/heros' }, 'Tous les héros'),
    h('div.heros-tete', imgHeros(x, 102, '', false), h('div', h('h1', x.nom), h('p.discret', `${enumerer(x.classes.map((c) => CLASSES[c] || c))}, ${enumerer(x.roles.map((r) => ROLES[r] || r))}`), h('p', lien))),
    x.resume && h('p.resume.section', riche(x.resume, { termes: false })),
    h('div.acces', [['Items', 'items-heros'], x.augments.length > 0 && ['Augments', 'augments-heros'], x.eternels.length > 0 && ['Éternels', 'eternels-heros'], x.ordre && ['À monter', 'monter-heros'], ['Compétences', 'competences-heros'], ['Statistiques', 'stats-heros']].filter(Boolean).map(([t, id]) => h('button.bouton', { type: 'button', onclick: () => document.getElementById(id).scrollIntoView({ block: 'start' }) }, t))),
    h('div.deux', zoneItems,
      h('div', x.augments.length > 0 && h('section.section', { id: 'augments-heros' }, h('h2', 'Augments'), h('p.discret', 'Un seul au choix, avant la partie.'), augmentsDe(x, { admin: true })),
        x.eternels.length > 0 && h('section.section', { id: 'eternels-heros' }, h('h2', 'Éternels conseillés'), h('p.discret', 'Un seul au choix, avec ses deux bénédictions mineures. ', h('a', { href: '#/eternels' }, `Voir les ${app.D.eternels.length} Éternels`)), x.eternels.map((c) => ligneChoix(c))),
        x.ordre && h('section.section', { id: 'monter-heros' }, h('h2', 'Compétences à monter'), ordresHeros(x)),
        h('section.section', { id: 'competences-heros' }, h('h2', 'Compétences'), listeCompetences(x)), statsHeros(x)))));
}

function statsHeros(x) {
  const [a, b] = [1, NIVEAU_MAX].map((n) => totaux(x, n, []));
  const L = [['PV', 'PV', 0], a.MANA > 0 && ['Mana', 'MANA', 0], ["Dégâts de l'attaque de base", 'ATTAQUE', 0], !a.CONVERTIE && ['Attaques par seconde', 'PAR_SECONDE', 2], ['Armure physique', 'ARMURE_P', 0], ['Armure magique', 'ARMURE_M', 0], ['Régénération de PV', 'REGEN_PV', 1], a.MANA > 0 && ['Régénération de mana', 'REGEN_MANA', 1], ['Déplacement', 'DEPLACEMENT', 0]].filter(Boolean);
  return h('section.section', { id: 'stats-heros' }, h('h2', 'Statistiques'), h('p.discret', `Sans aucun item. Portée de l'attaque de base : ${nombre(x.base.PORTEE, 0)}.`),
    h('table.tableau.niveaux', h('thead', h('tr', h('th', { scope: 'col' }, 'Statistique'), h('th', { scope: 'col' }, 'Niveau 1'), h('th', { scope: 'col' }, `Niveau ${NIVEAU_MAX}`))), h('tbody', L.map(([n, k, d]) => h('tr', h('th', { scope: 'row' }, n), h('td', nombre(a[k], d)), h('td', nombre(b[k], d)))))));
}
