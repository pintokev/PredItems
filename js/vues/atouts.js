// Augments de héros, Éternels et bénédictions : pages, fiches et blocs réutilisés par les héros, les builds et le quiz.
import { app } from '../etat.js';
import { h, imgAtout, imgHeros, riche, feuille } from '../dom.js';
import { PROFILS, enumerer, sansAccent } from '../termes.js';
import { boutonNom } from './admin.js';

export const lienAtout = (a) => (a.genre === 'augment' ? `#/heros/${a.heros[0].heros.id}/augments` : `#/eternels/${(a.eternel || a).id.replace('Eternal_', '')}`);
export const origineAtout = (a) => (a.genre === 'augment' ? `Augment de ${a.heros[0].heros.nom}` : a.genre === 'eternel' ? `Éternel, famille ${a.familleFr} (${a.famille})` : `Bénédiction mineure de ${a.eternel.fr}, ${a.place === 1 ? 'premier' : 'second'} choix`);

// Les trois rubriques de l'encyclopédie, en haut de chacune.
export const rayons = (actif) => h('nav.segments.rayons', { 'aria-label': "Rubriques de l'encyclopédie" }, [['items', 'Items'], ['eternels', 'Éternels'], ['augments', 'Augments']].map(([v, t]) => h('a', { href: `#/${v}`, 'aria-current': v === actif ? 'page' : null }, t)));

// Effet complet, avec le texte du jeu tant que le français n'est pas à jour.
export const effetAtout = (a) => h('div.detail', { vars: { '--teinte': a.teinte } },
  a.effet.length > 0 && h('ul.effet', { 'data-effet': a.id }, a.effet.map((e) => h('li', riche(e, { chiffres: true })))),
  a.aRevoir && h('p.revoir', `À revoir : le jeu a changé au patch ${app.D.version}, le texte français décrit encore l'ancien effet. Voici le texte actuel du jeu.`),
  a.aTraduire && h('p.revoir', 'Texte français pas encore rédigé. Voici le texte du jeu.'),
  (a.aRevoir || a.aTraduire) && h('p.discret', a.texte));

// Une ligne : image, nom, effet complet, et ce qu'il faut savoir pour choisir.
export function ligneAtout(a, { lien, bouton, avant, admin, origine, suite } = {}) {
  const nom = [lien ? h('a.nom', { href: lienAtout(a) }, a.fr) : h('b.nom', a.fr), a.en !== a.fr && h('span.nom-en.petit', a.en)];
  return h('div.synergie', { 'data-atout': a.id }, imgAtout(a, 54), h('div',
    h('p.haut', nom, a.conseille && h('span.note.note-3', 'Conseillé')), origine && h('p.discret.petit', origineAtout(a)),
    avant && h('p', riche(avant)), effetAtout(a), a.quand && !a.aTraduire && h('p.quand', h('b', 'Quand le choisir : '), riche(a.quand)), admin && boutonNom(a), bouton), suite);
}
export const augmentsDe = (x, options) => x.augments.map((a) => ligneAtout(a, options));

const benediction = (b) => h('div', { 'data-atout': b.id }, imgAtout(b, 34), h('div', h('p.haut', h('b', b.fr), h('span.nom-en.petit', b.en)), effetAtout(b)));
// Les six bénédictions mineures d'un Éternel, avec tout ce qu'elles font : une à choisir dans chaque groupe de trois.
const mineures = (e) => h('div.mineures', [1, 2].map((p) => h('div', { 'data-place': String(p) }, h('h3', p === 1 ? 'Première bénédiction' : 'Seconde bénédiction', ' ', h('span', '1 au choix sur 3')), h('div.benedictions', e.benedictions.filter((b) => b.place === p).map(benediction)))));

// Un Éternel avec ses deux bénédictions, tel qu'on le choisit avant la partie.
export function ligneChoix(c, { titre, lien = true, bouton, texte = c.pourquoi } = {}) {
  const E = c.eternel;
  return h('div.synergie', { 'data-choix': E.id }, imgAtout(E, 54), h('div',
    h('p.haut', titre || (lien ? h('a.nom', { href: lienAtout(E) }, E.fr) : h('b.nom', E.fr)), h(`span.note.note-${c.joue ? 3 : 1}`, c.joue ? 'Souvent joué' : 'Autre idée')),
    texte && h('p', riche(texte)), effetAtout(E),
    h('div.benedictions', c.benedictions.filter(Boolean).map(benediction)), bouton));
}

// Tout ce qui suit le nom. Sert à la page et au quiz (« premier » : ce que la question vient de demander).
export function corpsAtout(a, { premier, page } = {}) {
  const avis = { qui: a.qui && ['À qui il sert', a.qui, enumerer(a.pour.map((p) => PROFILS[p]))], quand: a.quand && ['Quand le choisir', a.quand] };
  const bloc = (k) => avis[k] && h('div', h('h3', avis[k][0]), h(k === premier ? 'p.resume' : 'p', riche(avis[k][1])), avis[k][2] && h('p.discret', avis[k][2]));
  const autres = Object.keys(avis).filter((k) => k !== premier && avis[k]).map(bloc);
  if (a.genre === 'augment') { const x = a.heros[0].heros; return [premier && h('div.demande', bloc(premier)), h('div.section', h('h2', 'Effet complet'), effetAtout(a)), autres.length > 0 && h('div.duo', autres),
    h('div.section', h('h2', `Les autres augments de ${x.nom}`), x.augments.filter((b) => b !== a).map((b) => ligneAtout(b)))]; }
  if (a.genre === 'benediction') return [h('div.section', h('h2', 'Effet complet'), effetAtout(a)), h('div.section', h('h2', `Son Éternel : ${a.eternel.fr}`), ligneAtout(a.eternel, { lien: true })),
    h('div.section', h('h2', 'Les deux autres possibilités'), h('p.discret', "Avec cet Éternel, tu en choisis une sur les trois."), a.eternel.benedictions.filter((b) => b.place === a.place && b !== a).map((b) => ligneAtout(b)))];
  return [premier && h('div.demande', bloc(premier)), !page && premier && h('h3', "Ce qu'il fait"), h('p.resume', riche(a.resume, { termes: false })), page && boutonNom(a),
    h('div.section', h('h2', 'Bénédiction majeure'), h('p.discret', "Toujours active dès que tu choisis cet Éternel."), effetAtout(a)), h('div.duo', autres),
    [1, 2].map((p) => h('div.section', { 'data-place': String(p) }, h('h2', p === 1 ? 'Première bénédiction mineure' : 'Seconde bénédiction mineure'), h('p.discret', 'Une seule au choix parmi les trois.'), a.benedictions.filter((b) => b.place === p).map((b) => ligneAtout(b, { admin: page })))),
    a.heros.length > 0 && h('div.section', h('h2', 'Héros qui en profitent'), h('div', { id: 'heros-eternel' }, a.heros.map((c) => h('div.synergie', h('a', { href: `#/heros/${c.heros.id}/eternels`, tabindex: '-1', 'aria-hidden': 'true' }, (() => { const m = imgHeros(c.heros, 54); m.classList.add('portrait'); return m; })()),
      h('div', h('p.haut', h('a.nom', { href: `#/heros/${c.heros.id}/eternels` }, c.heros.nom), h(`span.note.note-${c.joue ? 3 : 1}`, c.joue ? 'Souvent joué' : 'Autre idée')), h('p', riche(c.pourquoi)), h('p.discret', `Avec ${enumerer(c.benedictions.map((b) => b.fr))}.`)))))),
    h('details', h('summary', 'Texte original du jeu, en anglais'), h('div', h('p', h('b', a.en), ' ', a.texte), a.benedictions.map((b) => h('p', h('b', b.en), ' ', b.texte))))];
}
export const teteAtout = (a) => h('p.discret', origineAtout(a), a.pour.length > 0 && `, pour ${enumerer(a.pour.map((p) => PROFILS[p].toLowerCase()))}`);

export function vueEternels(vue, [id]) {
  const D = app.D, e = id && D.atouts.get(`Eternal_${id}`);
  if (id && !e) { vue.replaceChildren(h('p.attente', "Cet Éternel n'existe pas, ou plus, dans cette version du jeu. ", h('a', { href: '#/eternels' }, 'Voir tous les Éternels'))); return; }
  if (e) {
    vue.replaceChildren(h('div.fiche.scene.page-eternel', { vars: { '--teinte': e.teinte } }, h('a.retour', { href: '#/eternels' }, 'Tous les Éternels'),
      h('div.fiche-tete', imgAtout(e, 160), h('div', h('h1', e.fr), teteAtout(e))), corpsAtout(e, { page: true })));
    return;
  }
  const familles = [...new Set(D.eternels.map((x) => x.famille))];
  const ligne = (x) => h('div.synergie.eternel', { 'data-atout': x.id }, h('a', { href: lienAtout(x), tabindex: '-1', 'aria-hidden': 'true' }, imgAtout(x, 110)),
    h('div', h('p.haut', h('a.nom', { href: lienAtout(x) }, x.fr), h('span.discret.petit', enumerer(x.pour.map((p) => PROFILS[p])))),
      x.qui && h('p', riche(x.qui)), effetAtout(x)), mineures(x));
  vue.replaceChildren(h('div', h('h1', 'Éternels'), rayons('eternels'),
    h('p.intro', "Pendant la sélection des héros, tu choisis un Éternel. Il te donne sa bénédiction majeure, puis tu prends deux de ses bénédictions mineures. Tout est actif dès le début de la partie, gratuitement."),
    familles.map((f) => {
      const l = D.eternels.filter((x) => x.famille === f);
      return h('section.groupe', { 'data-famille': f }, h('h2', l[0].familleFr, ' ', h('span', f)), h('p.discret', l[0].familleTexte), l.map(ligne));
    })));
}

let q = '';
export function vueAugments(vue) {
  const zone = h('div', { id: 'liste-augments' }), compte = h('p.discret', { role: 'status' });
  const tracer = () => {
    const m = sansAccent(q), l = [...app.D.heros.values()].map((x) => [x, !m || x.cherche.includes(m) ? x.augments : x.augments.filter((a) => a.cherche.includes(m))]).filter(([, a]) => a.length), n = l.reduce((s, [, a]) => s + a.length, 0);
    compte.textContent = `${n} augment${n > 1 ? 's' : ''}, ${l.length} héros`;
    zone.replaceChildren(...(l.length ? l.map(([x, a]) => h('section.groupe', { 'data-heros': x.id }, h('h2.titre-heros', imgHeros(x, 44), h('a', { href: `#/heros/${x.id}` }, x.nom)), a.map((k) => ligneAtout(k, { admin: true })))) : [h('p.attente', 'Aucun augment ne correspond.')]));
  };
  const champ = h('input', { type: 'search', placeholder: 'Héros ou augment', 'aria-label': 'Chercher un héros ou un augment', autocomplete: 'off', value: q, oninput: () => { q = champ.value; tracer(); } });
  vue.replaceChildren(h('div', h('h1', 'Augments'), rayons('augments'), h('p.intro', "Chaque héros a trois augments, et tu en choisis un avant la partie. Il change ou renforce une de ses compétences, gratuitement et dès le début."), h('div.recherche', champ), compte, zone));
  tracer();
}

// ---------- Choix dans un build ----------
const fenetre = (titre, contenu) => { const d = feuille(titre, contenu(() => d.close())); return d; };
const choisir = (nom, faire) => h('p', h('button.bouton', { type: 'button', 'aria-label': `Choisir ${nom}`, onclick: faire }, 'Choisir'));
export const choisirAugment = (x, garder) => fenetre(`Augment de ${x.nom}`, (fermer) => x.augments.map((a) => ligneAtout(a, { bouton: choisir(a.fr, () => { fermer(); garder(a); }) })));
export const choisirEternel = (x, garder) => fenetre('Choisir un Éternel', (fermer) => [
  x.eternels.length > 0 && h('section', h('h3', `Conseillés pour ${x.nom}`), x.eternels.map((c) => ligneChoix(c, { lien: false, bouton: choisir(`${c.eternel.fr} et ses bénédictions conseillées`, () => { fermer(); garder(c.eternel, c.benedictions); }) }))),
  h('section.section', h('h3', 'Tous les Éternels'), app.D.eternels.map((e) => ligneAtout(e, { suite: mineures(e), bouton: choisir(e.fr, () => { fermer(); garder(e, [null, null]); }) })))]);
export const choisirBenediction = (e, place, garder) => fenetre(`${place === 1 ? 'Première' : 'Seconde'} bénédiction de ${e.fr}`, (fermer) => e.benedictions.filter((b) => b.place === place).map((b) => ligneAtout(b, { bouton: choisir(b.fr, () => { fermer(); garder(b); }) })));
