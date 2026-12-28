// Le détail d'un item ou d'une compétence, écrit de la même façon partout dans l'app.
import { h, imgComp, riche } from '../dom.js';
import { TOUCHES, nombre, ligneStats } from '../termes.js';

// Une valeur par niveau : « 25/23,5/22 s », « 50 mana » si elle ne change pas, « 22 à 7 s selon ton niveau » s'il y en a trop.
export function parNiveau(l, unite) {
  const v = l.filter((x) => Number.isFinite(x));
  if (!v.some((x) => x > 0)) return '';
  if (new Set(v).size === 1) return `${nombre(v[0])} ${unite}`;
  return v.length > 6 ? `${nombre(v[0])} à ${nombre(v.at(-1))} ${unite} selon ton niveau` : `${v.map((x) => nombre(x)).join('/')} ${unite}`;
}
const RESSOURCES = { Scarlet: "d'énergie", Mech: 'de chaleur' };
export function chiffresComp(x, c) {
  // Le jeu note « 1 s » pour des passifs qui n'ont pas de vraie recharge.
  const delai = c.touche === 'PASSIVE' && Math.max(0, ...c.delai) <= 1 ? '' : parNiveau(c.delai, 's');
  const cout = parNiveau(c.cout, RESSOURCES[x.id] || 'de mana');
  return [delai && `Recharge ${delai}`, cout && `coût ${cout}`].filter(Boolean).join(', ').replace(/^./, (l) => l.toUpperCase());
}

// Effet complet d'une compétence. Pas encore traduit, ou changé depuis : le texte du jeu, toujours à jour, s'affiche avec.
export const effetComp = (x, c) => {
  const chiffres = chiffresComp(x, c);
  return [chiffres && h('p.chiffres', chiffres),
    c.effet.length > 0 && h('ul.effet', c.effet.map((e) => h('li', riche(e, { chiffres: true })))),
    c.aRevoir && h('p.revoir', 'À revoir : cette compétence a changé, le texte français décrit encore son ancien effet. Voici le texte actuel du jeu.'),
    (c.aRevoir || !c.effet.length) && h('p.discret', c.texte)];
};
export const nomComp = (c) => h('p.comp', imgComp(c), `${c.en}, ${(TOUCHES[c.touche] || '').toLowerCase()}`);
export const listeCompetences = (x) => [h('p.discret', '60/85/110 : une valeur par niveau de la compétence.'),
  h('ul.competences', x.competences.map((c) => h('li', { 'data-competence': c.id }, imgComp(c, 44), h('div', h('h3', c.en, h('span.discret.petit', ` ${TOUCHES[c.touche] || ''}`)), x.texteComp[c.id] && h('p.idee', riche(x.texteComp[c.id])), effetComp(x, c)))))];

// Statistiques et effet complet d'un item, sous son nom.
export const detailItem = (i) => h('div.detail', { vars: { '--teinte': i.teinte } }, Object.keys(i.stats).length > 0 && h('p.chiffres', ligneStats(i.stats)),
  i.aRevoir && h('p.revoir', 'À revoir : cet item a changé, ce texte décrit encore son ancien effet.'),
  i.effets.some((e) => e.texte) && i.effet.length > 0 && h('ul.effet', i.effet.map((e) => h('li', riche(e, { chiffres: true })))));
