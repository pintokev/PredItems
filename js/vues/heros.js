import { app } from '../etat.js';
import { h, imgItem, imgHeros, imgComp, riche, puces } from '../dom.js';
import { CLASSES, ROLES, NOTES, TOUCHES, enumerer, sansAccent } from '../termes.js';
import { boutonsSynergie, boutonAjoutSynergie } from './admin.js';

let role = '', q = '';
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
  const ligne = (s) => {
    const i = D.items.get(s.id), c = x.competences.find((k) => k.id === s.comp);
    return h('div.synergie', { 'data-synergie': s.id }, h('a', { href: `#/items/${i.id}`, tabindex: '-1', 'aria-hidden': 'true' }, imgItem(i, 54)), h('div',
      h('p.haut', h('a.nom', { href: `#/items/${i.id}` }, i.fr), h('span.nom-en.petit', i.en)),
      c && h('p.comp', imgComp(c), c.en), h('p', riche(s.pourquoi)),
      s.aRevoir && h('p.revoir', `À revoir : le héros ou l'item a changé au patch ${D.version}.`),
      s.avec.length > 0 && h('p.avec', 'Va bien avec', s.avec.map((a) => { const o = D.items.get(a); return h('a', { href: `#/items/${a}` }, imgItem(o, 30), o.fr); })),
      boutonsSynergie(x, s)));
  };
  vue.replaceChildren(h('div', h('a.retour', { href: '#/heros' }, 'Tous les héros'),
    h('div.heros-tete', imgHeros(x, 102, '', false), h('div', h('h1', x.nom), h('p.discret', `${enumerer(x.classes.map((c) => CLASSES[c] || c))}, ${enumerer(x.roles.map((r) => ROLES[r] || r))}`), h('p', h('a', { href: `#/build/${x.id}` }, `Créer un build pour ${x.nom}`)))),
    x.resume && h('p.resume.section', riche(x.resume, { termes: false })),
    h('div.deux', h('div', [3, 2, 1].map((n) => { const l = x.items.filter((s) => s.note === n); return l.length ? h('section.section', h('h2', n === 3 ? 'Excellents items' : n === 2 ? 'Bons items' : 'Selon la partie'), l.map(ligne)) : null; }), boutonAjoutSynergie(x)),
      h('section.section', h('h2', 'Compétences'), h('ul.competences', x.competences.map((c) => h('li', imgComp(c, 44), h('span', h('span.nom', c.en), h('span.discret.petit', ` ${TOUCHES[c.touche] || ''}`)), h('span', x.texteComp[c.id] ? riche(x.texteComp[c.id]) : h('span.discret', c.texte)))))))));
}
