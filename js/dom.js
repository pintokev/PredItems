// Petite boîte à outils d'affichage. Tout passe par textContent : aucun texte n'est interprété comme du HTML.
import { app } from './etat.js';

export function h(sel, ...reste) {
  const [balise, ...classes] = sel.split('.');
  const el = document.createElement(balise || 'div');
  if (classes.length) el.className = classes.join(' ');
  let k = 0;
  if (reste[0] && reste[0].constructor === Object) {
    k = 1;
    for (const [n, v] of Object.entries(reste[0])) {
      if (v === null || v === undefined || v === false) continue;
      if (n.startsWith('on')) el.addEventListener(n.slice(2), v);
      else if (n === 'vars') for (const [c, x] of Object.entries(v)) el.style.setProperty(c, x);
      else if (n in el && !['list', 'width', 'height', 'form'].includes(n) && typeof v !== 'string') el[n] = v;
      else el.setAttribute(n, v === true ? '' : v);
    }
  }
  ajouter(el, reste.slice(k));
  return el;
}
// Espaces insécables du français : « mot », 12 %, deux points, etc.
export const typo = (t) => String(t).replace(/« /g, '«\u00a0').replace(/ ([»:;?!%])/g, '\u00a0$1').replace(/(\d) (?=(?:s|or|PV)\b)/g, '$1\u00a0');
export const remplir = (el, ...enfants) => { el.replaceChildren(); return ajouter(el, enfants); };
export function ajouter(el, enfants) {
  for (const e of enfants.flat(Infinity)) if (e !== null && e !== undefined && e !== false && e !== '') el.append(e instanceof Node ? e : document.createTextNode(typo(e)));
  return el;
}

const image = (dossier, id, cote, alt, paresseux) => h('img', { src: `img/${dossier}/${id}.webp`, width: String(cote), height: String(cote), alt, loading: paresseux ? 'lazy' : 'eager', decoding: 'async', draggable: 'false' });
export const imgItem = (i, cote = 64, alt = '', paresseux = true) => image('items', i.icone, cote, alt, paresseux);
export const imgHeros = (x, cote = 64, alt = '', paresseux = true) => image('heros', x.icone, cote, alt, paresseux);
// Portrait d'un Éternel, ou pictogramme blanc posé sur une pastille à la couleur de l'Éternel.
export const imgAtout = (a, cote = 54, alt = '', paresseux = true) => { const m = image(a.dossier, a.icone, cote, alt, paresseux); if (a.genre === 'eternel') m.classList.add('portrait'); else { m.classList.add('picto'); m.style.setProperty('--teinte', a.teinte); } return m; };
export const imgComp = (c, cote = 28, alt = '') => image('competences', c.icone, cote, alt, true);

// Texte enrichi : [[Item]] devient un lien avec le nom actuel, les mots du lexique deviennent cliquables.
export function riche(texte, { termes = true, chiffres = false, liens = true } = {}) {
  const sortie = document.createDocumentFragment(), vus = new Set();
  const morceaux = typo(texte || '').split(/(\[\[\w+\]\])/);
  for (const m of morceaux) {
    const lien = m.match(/^\[\[(\w+)\]\]$/);
    if (lien) {
      const i = app.D.items.get(lien[1]);
      sortie.append(i ? (liens ? h('a.lien-item', { href: `#/items/${i.id}` }, i.fr) : i.fr) : lien[1]);
    } else if (termes && app.motif) {
      let d = 0;
      for (const r of m.matchAll(app.motif)) {
        const t = app.formes.get(r[0].toLowerCase());
        if (!t || vus.has(t)) continue;
        vus.add(t);
        avecChiffres(sortie, m.slice(d, r.index), chiffres);
        const ouvrir = (e) => { if (e.type === 'keydown' && !['Enter', ' '].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); montrerTerme(t); };
        sortie.append(h('span.terme', { role: 'button', tabindex: '0', onclick: ouvrir, onkeydown: ouvrir }, r[0]));
        d = r.index + r[0].length;
      }
      avecChiffres(sortie, m.slice(d), chiffres);
    } else avecChiffres(sortie, m, chiffres);
  }
  return sortie;
}
function avecChiffres(n, t, actif) {
  if (!actif) { n.append(t); return; }
  let d = 0;
  for (const r of t.matchAll(/[+-]?\d+(?:[.,]\d+)?(?:\s(?=\d{3}\b)\d{3})?(?:\s?%|\ss\b)?/g)) { n.append(t.slice(d, r.index), h('b.chiffre', r[0])); d = r.index + r[0].length; }
  n.append(t.slice(d));
}
export const brut = (t) => String(t || '').replace(/\[\[(\w+)\]\]/g, (_, id) => app.D.items.get(id)?.fr || id);

export function montrerTerme(t) {
  feuille(t.terme, h('div.terme-def', t.en && h('p.nom-en', `En anglais : ${t.en}`), h('p', t.def), h('p', h('a', { href: '#/lexique' }, 'Voir tout le lexique'))));
}

// Fenêtre du bas (téléphone) ou centrée (PC).
export function feuille(titre, contenu, { classe = '', auFermer } = {}) {
  const d = h('dialog.feuille', { 'aria-label': titre },
    h('div.feuille-tete', h('h2', titre), h('button.fermer', { type: 'button', 'aria-label': 'Fermer', onclick: () => d.close() }, '×')),
    h('div.feuille-corps', contenu));
  if (classe) d.classList.add(classe);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { d.remove(); auFermer?.(); });
  document.body.append(d);
  d.showModal();
  return d;
}
export const fermerFeuilles = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());

export function annoncer(texte, action) {
  const zone = document.getElementById('annonces');
  const a = h('div.annonce', h('span', texte), action && h('button', { type: 'button', onclick: () => { a.remove(); action.faire(); } }, action.nom));
  zone.replaceChildren(a);
  if (!action) setTimeout(() => a.remove(), 4500);
}

export const segments = (nom, options, valeur, changer) => h('div.segments', { role: 'radiogroup', 'aria-label': nom },
  options.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === valeur), onclick: () => changer(v) }, t)));
export const puces = (nom, options, choisis, basculer) => h('div.puces', { role: 'group', 'aria-label': nom },
  options.map(([v, t]) => h('button.puce', { type: 'button', 'aria-pressed': String(choisis.includes(v)), onclick: () => basculer(v) }, t)));
