import { app, rangement } from '../etat.js';
import { h, imgItem, imgHeros, riche, feuille, puces, segments, remplir } from '../dom.js';
import { filtrer, autreRenfort, FILTRES_VIDES, PRIX } from '../fusion.js';
import { sansAccent, STATS, ORDRE_STATS, PROFILS, RARETES, GENRES, UTILITES, RENFORCE, NOTES, nombre, valeurStat, statsTriees, enumerer, ligneStats } from '../termes.js';
import { statsListe } from './quiz.js';
import { boutonNom } from './admin.js';
import { detailItem, effetComp, nomComp } from './detail.js';
import { rayons, ligneAtout } from './atouts.js';
import { lireEnCours, boutonBuild, noteBuild, barreBuild } from './encours.js';

let F = { ...FILTRES_VIDES };
export const large = matchMedia('(min-width: 62rem)');
// Les filtres choisis sur la page des items servent aussi à choisir un item dans un build, et inversement.
export const filtresItems = { get f() { return F; }, set f(v) { F = v; } };
export const poserFiltres = (m) => { F = { ...FILTRES_VIDES, ...m }; };

export const tuile = (i, { href = `#/items/${i.id}`, clic, actif, bloque, titre, decrite } = {}) => {
  const c = [imgItem(i, 76), h('span.filet'), h('span.nom', i.fr), decrite && h('span.sous', riche(i.resume, { termes: false, liens: false }))];
  const a = { vars: { '--rarete': `var(--r-${i.rarete})` }, title: titre || null, 'data-item': i.id };
  return clic ? h('button.tuile', { ...a, type: 'button', 'aria-disabled': bloque ? 'true' : null, onclick: clic }, c) : h('a.tuile', { ...a, href, 'aria-current': actif ? 'true' : null }, c);
};

// Tout l'item d'un coup d'œil, sans ouvrir sa fiche.
// Dans une fenêtre de choix (« clic »), un bouton « Choisir » remplace le lien vers la fiche et l'ajout au build.
const blocItem = (i, B, { actif, clic, bloque, titre, plus } = {}) => {
  const tete = [imgItem(i, 58), h('div', h('h3', i.fr), h('p', h('span.rarete', RARETES[i.rarete]), ', ', i.total ? h('span.prix', `${nombre(i.total)} or`) : 'gratuit'))];
  return h('article.bloc', { vars: { '--rarete': `var(--r-${i.rarete})` }, 'data-item': i.id },
    h('div.bloc-tete', clic ? h('div.bloc-nom', tete) : h('a', { href: `#/items/${i.id}`, 'aria-current': actif ? 'true' : null }, tete),
      clic ? h('button.bouton.ajout', { type: 'button', 'data-choisir': i.id, 'aria-label': `Choisir ${i.fr}`, 'aria-disabled': bloque ? 'true' : null, onclick: clic }, 'Choisir') : boutonBuild(i, B)),
    titre && h('p.bloc-bloque', `${titre}.`), (B || !clic) && noteBuild(i, B),
    // La phrase automatique d'un composant simple ne ferait que répéter ses statistiques.
    (i.redige || i.aTraduire || !Object.keys(i.stats).length) && h('p.bloc-resume', riche(i.resume, { termes: false })), detailItem(i), plus,
    i.quand && h('p.bloc-quand', h('b', "Quand l'acheter : "), riche(i.quand, { termes: false })));
};

// Trois formes : images seules, « decrite » (une ligne par item, avec en une phrase ce qu'il fait), « blocs » (tout l'item).
const enForme = (l, options, forme, B) => h(forme === 'blocs' ? 'div.blocs' : `div.grille${forme ? `.${forme}` : ''}`, l.map((i) => (forme === 'blocs' ? blocItem(i, B, options?.(i)) : tuile(i, { ...options?.(i), decrite: !!forme }))));
export function grilles(liste, options, forme, B = forme === 'blocs' && lireEnCours(), titre = null) {
  const o = [];
  for (const [g, nom] of Object.entries(GENRES)) {
    const l = liste.filter((i) => i.genre === g).sort((a, b) => a.fr.localeCompare(b.fr, 'fr'));
    if (l.length) o.push(h('section.groupe', h('h2', `${titre || nom} `, h('span', String(l.length))), enForme(l, options, forme, B)));
  }
  return o;
}

const resumeFiltres = (E, sans = []) => {
  const o = [];
  for (const s of E.f.stats) o.push([STATS[s].nom, () => (E.f.stats = E.f.stats.filter((x) => x !== s))]);
  for (const p of E.f.profils) o.push([PROFILS[p], () => (E.f.profils = E.f.profils.filter((x) => x !== p))]);
  if (E.f.heros) o.push([`Pour ${app.D.heros.get(E.f.heros)?.nom}`, () => (E.f.heros = '')]);
  for (const x of E.f.renforce) o.push([RENFORCE[x], () => (E.f.renforce = E.f.renforce.filter((y) => y !== x))]);
  for (const t of E.f.tags) o.push([UTILITES[t], () => (E.f.tags = E.f.tags.filter((x) => x !== t))]);
  if (E.f.prix && !sans.includes('prix')) o.push([PRIX[E.f.prix][0], () => (E.f.prix = '')]);
  if (!sans.includes('raretes')) for (const r of E.f.raretes) o.push([RARETES[r], () => (E.f.raretes = E.f.raretes.filter((x) => x !== r))]);
  if (!sans.includes('genres')) for (const g of E.f.genres) o.push([GENRES[g], () => (E.f.genres = E.f.genres.filter((x) => x !== g))]);
  return o;
};

export function vueItems(vue, [id]) {
  const item = app.D.items.get(id);
  if (id && !item) { vue.replaceChildren(h('p.attente', "Cet item n'existe pas, ou plus, dans cette version du jeu. ", h('a', { href: '#/items' }, 'Voir tous les items'))); return; }
  if (item && !large.matches) { vue.replaceChildren(h('div.fiche.scene', { vars: { '--teinte': item.teinte } }, h('a.retour', { href: '#/items' }, 'Tous les items'), fiche(item)), barreBuild()); return; }

  const resultats = h('div', { id: 'resultats' }), ailleurs = h('div', { id: 'ailleurs' }), actifs = h('div.actifs'), compte = h('p.discret', { id: 'compte', role: 'status' }), affichage = h('div', { id: 'affichage' }), aussi = h('p.discret', { id: 'aussi' });
  const panneau = large.matches ? h('aside.fiche.scene', { 'aria-label': "Fiche de l'item" }) : null;
  const dessiner = () => {
    const l = filtrer(app.D, F), r = resumeFiltres(filtresItems), detaille = rangement.lire('affichage', 'detaille') === 'detaille';
    affichage.replaceChildren(segments('Affichage', [['detaille', 'Détaillé'], ['court', 'Court']], detaille ? 'detaille' : 'court', (v) => { rangement.ecrire('affichage', v); dessiner(); }));
    compte.textContent = l.length === app.D.items.size ? `${l.length} items` : `${l.length} item${l.length > 1 ? 's' : ''} sur ${app.D.items.size}`;
    // Ceux qui renforcent les attaques et les compétences ne sont pas dans la liste, mais on dit qu'ils existent.
    const autre = autreRenfort(F.renforce), deux = autre ? { ...F, renforce: [...F.renforce, autre] } : null, n = deux ? filtrer(app.D, deux).length : 0; aussi.hidden = !n;
    aussi.replaceChildren(...(n ? [`${n} autre${n > 1 ? 's' : ''} renforce${n > 1 ? 'nt' : ''} aussi les ${RENFORCE[autre].toLowerCase()}. `, h('button.lien', { type: 'button', onclick: () => { F = deux; dessiner(); } }, n > 1 ? 'Les voir' : 'Le voir')] : []));
    actifs.replaceChildren(...r.map(([t, oter]) => h('button', { type: 'button', 'aria-label': `Retirer le filtre ${t}`, onclick: () => { oter(); dessiner(); } }, t)));
    bouton.textContent = r.length ? `Filtres (${r.length})` : 'Filtres';
    resultats.replaceChildren(...(l.length ? grilles(l, (i) => ({ actif: i.id === id }), detaille ? 'blocs' : r.length > 0 || F.q.trim() ? 'decrite' : '') : [h('p.attente', 'Aucun item ne correspond. ', h('button.bouton', { type: 'button', onclick: () => { F = { ...FILTRES_VIDES }; champ.value = ''; dessiner(); } }, 'Tout effacer'))]));
    // Un nom d'Éternel, de bénédiction ou d'augment tapé ici se trouve aussi.
    const m0 = sansAccent(F.q), trouves = m0.length > 2 ? [...app.D.atouts.values()].filter((a) => a.cherche.includes(m0)).slice(0, 12) : [];
    ailleurs.replaceChildren(...(trouves.length ? [h('section.groupe', h('h2', 'Éternels, bénédictions et augments'), trouves.map((a) => ligneAtout(a, { lien: true, origine: true })))] : []));
    if (panneau) { const m = item || l.find((i) => i.genre === 'fini') || l[0]; if (m) { panneau.style.setProperty('--teinte', m.teinte); remplir(panneau, fiche(m)); } }
  };
  const champ = h('input', { type: 'search', id: 'recherche', placeholder: 'Nom français ou anglais', 'aria-label': 'Chercher un item', autocomplete: 'off', value: F.q, oninput: () => { F.q = champ.value; dessiner(); } });
  const bouton = h('button.bouton', { type: 'button', id: 'filtres', onclick: () => ouvrirFiltres(filtresItems, dessiner) }, 'Filtres');
  const liste = h('div', h('h1', 'Items'), rayons('items'), h('div.recherche', champ, bouton), actifs, h('div.compte', compte, affichage), aussi, resultats, ailleurs, barreBuild());
  vue.replaceChildren(panneau ? h('div.volets', liste, panneau) : liste);
  dessiner();
}

// « sans » : les groupes inutiles ici, car tous les items proposés y sont pareils.
function ouvrirFiltres(E, dessiner, { base = [...app.D.items.values()], sans = [], trouver = () => filtrer(app.D, E.f) } = {}) {
  const corps = h('div.filtres');
  const basculer = (k) => (v) => { E.f[k] = E.f[k].includes(v) ? E.f[k].filter((x) => x !== v) : [...E.f[k], v]; tracer(); };
  const tracer = () => {
    const n = trouver().length;
    corps.replaceChildren(...[
      h('div', h('h3', "Ce que l'effet renforce"), puces("Ce que l'effet renforce", Object.entries(RENFORCE), E.f.renforce, basculer('renforce'))),
      h('div', h('h3', 'Utilité'), puces('Utilité', Object.entries(UTILITES), E.f.tags, basculer('tags'))),
      h('div', h('h3', 'Statistiques'), puces('Statistiques', ORDRE_STATS.filter((s) => base.some((i) => i.stats[s])).map((s) => [s, STATS[s].nom]), E.f.stats, basculer('stats'))),
      h('div', h('h3', 'Classe'), puces('Classe', Object.entries(PROFILS), E.f.profils, basculer('profils'))),
      h('div', h('label', { for: 'f-heros' }, h('h3', 'Conseillé pour un héros')), (() => { const s = h('select', { id: 'f-heros', onchange: () => { E.f.heros = s.value; tracer(); } }, h('option', { value: '' }, 'Tous les héros'), [...app.D.heros.values()].map((x) => h('option', { value: x.id, selected: E.f.heros === x.id }, x.nom))); return s; })()),
      !sans.includes('prix') && h('div', h('h3', 'Prix en or'), puces('Prix', Object.entries(PRIX).map(([k, v]) => [k, v[0]]), E.f.prix ? [E.f.prix] : [], (v) => { E.f.prix = E.f.prix === v ? '' : v; tracer(); })),
      !sans.includes('genres') && h('div', h('h3', 'Type'), puces('Type', Object.entries(GENRES), E.f.genres, basculer('genres'))),
      !sans.includes('raretes') && h('div', h('h3', 'Rareté'), puces('Rareté', Object.entries(RARETES), E.f.raretes, basculer('raretes'))),
      h('div.pied-feuille', h('button.bouton.nu', { type: 'button', onclick: () => { E.f = { ...FILTRES_VIDES, q: E.f.q }; tracer(); } }, 'Effacer'), h('button.bouton.or', { type: 'button', id: 'voir', onclick: () => d.close() }, n ? `Voir ${n} item${n > 1 ? 's' : ''}` : 'Aucun item'))].filter(Boolean));
  };
  tracer();
  const d = feuille('Filtres', corps, { auFermer: dessiner });
}

export function badges(i) {
  return h('p', h('span.rarete', { vars: { '--rarete': `var(--r-${i.rarete})` } }, RARETES[i.rarete]), ', ', GENRES[i.genre].toLowerCase().replace('items finis', 'item fini').replace('composants', 'composant').replace('blasons', 'blason').replace('consommables et balises', 'consommable'), i.total ? [', ', h('span.prix', `${nombre(i.total)} or`)] : ', gratuit');
}

export const fiche = (i) => [h('div.fiche-tete', imgItem(i, 122, '', false), h('div', h('h1', i.fr), h('p.nom-en', i.en), badges(i))), h('div.ajout-fiche', boutonBuild(i, undefined, true), noteBuild(i, lireEnCours())), corpsFiche(i, { nom: boutonNom(i) })];

// Tout ce qui suit le nom. Le quiz l'affiche aussi, en commençant par ce qu'il vient de demander (« qui » ou « quand »).
export function corpsFiche(i, { nom, premier } = {}) {
  const D = app.D;
  const texteJeu = i.effets.filter((e) => e.texte);
  const profils = i.pour.length > 0 && enumerer(i.pour.map((p) => PROFILS[p]));
  const avis = { qui: ['À qui il sert', i.qui, profils], quand: ["Quand l'acheter", i.quand] };
  const bloc = (k) => { const [titre, texte, sous] = avis[k]; return h('div', h('h3', titre), h(k === premier ? 'p.resume' : 'p', riche(texte)), sous && h('p.discret', sous)); };
  return [
    premier && [h('div.demande', bloc(premier)), h('h3', "Ce qu'il fait")],
    h('p.resume', riche(i.resume, { termes: false })),
    i.aRevoir && h('p.revoir', `À revoir : cet item a changé au patch ${D.version}. Les chiffres sont à jour, mais le texte français décrit encore l'ancien effet. Le texte original du jeu est plus bas.`),
    nom,
    h('div.section', h('h2', 'Statistiques'), Object.keys(i.stats).length ? statsListe(i) : h('p.discret', 'Aucune.')),
    i.effet.length > 0 && h('div.section', h('h2', 'Effet complet'), h('ul.effet', { 'data-effet': i.id }, i.effet.map((e) => h('li', riche(e, { chiffres: true }))))),
    h('div.duo', Object.keys(avis).filter((k) => k !== premier).map(bloc)),
    i.bloque.filter((b) => D.items.has(b)).length > 0 && i.genre !== 'blason' && h('p.section.discret', 'Impossible à avoir en même temps que ', enumererLiens(i.bloque.filter((b) => D.items.has(b)))),
    i.heros.length > 0 && h('div.section', h('h2', 'Héros qui en profitent'), h('div', { id: 'heros-item' }, i.heros.map((x) => ligneHeros(x)))),
    h('div.section.rang', h('a.bouton', { href: `#/comparer/${i.id}` }, 'Comparer avec un autre item')),
    texteJeu.length > 0 && h('details', h('summary', 'Texte original du jeu, en anglais'), h('div', texteJeu.map((e) => h('p', h('b', e.nom), e.delai ? ` (${e.delai}) ` : ' ', [e.condition, e.texte].filter(Boolean).join(' '))))),
  ];
}
const enumererLiens = (ids) => ids.map((b, k) => [k ? (k === ids.length - 1 ? ' et ' : ', ') : '', h('a', { href: `#/items/${b}` }, app.D.items.get(b).fr)]).concat('.');

function ligneHeros(x) {
  const c = x.heros.competences.find((k) => k.id === x.comp);
  return h('div.synergie', h('a', { href: `#/heros/${x.heros.id}`, tabindex: '-1', 'aria-hidden': 'true' }, (() => { const m = imgHeros(x.heros, 54); m.classList.add('portrait'); return m; })()),
    h('div', h('p.haut', h('a.nom', { href: `#/heros/${x.heros.id}` }, x.heros.nom), h(`span.note.note-${x.note}`, NOTES[x.note])), c && nomComp(c), h('p', riche(x.pourquoi)), c && h('div.detail', effetComp(x.heros, c))));
}

// Fenêtre de choix d'un item, partagée par la comparaison, les builds et l'admin : tout ce que fait chaque item, et les filtres de la page des items.
// « suggestions » : les items conseillés, du meilleur au moins bon ; les premiers qui passent les filtres s'affichent d'abord, au plus « combien ».
export function choisirItem(titre, { liste, choisir, bloque, suggestions = [], combien = 8, conseil = 'Conseillés', raison, build = null, filtres = { f: { ...FILTRES_VIDES } } } = {}) {
  const base = liste || [...app.D.items.values()], dans = new Set(base.map((i) => i.id)), pareils = (k) => new Set(base.map((i) => i[k])).size < 2;
  const sans = [['genre', 'genres'], ['rarete', 'raretes'], ['total', 'prix']].filter(([k]) => pareils(k)).map(([, g]) => g);
  let q = '';
  const trouver = () => filtrer(app.D, { ...filtres.f, q, ...(sans.includes('genres') && { genres: [] }), ...(sans.includes('raretes') && { raretes: [] }), ...(sans.includes('prix') && { prix: '' }) }).filter((i) => dans.has(i.id));
  const zone = h('div'), actifs = h('div.actifs'), compte = h('p.discret', { role: 'status' }), affichage = h('div');
  const opt = (i) => { const b = bloque?.(i); return { bloque: !!b, titre: b, plus: raison?.(i), clic: () => { if (b) return; d.close(); choisir(i); } }; };
  const enHaut = () => { tracer(); d.querySelector('.feuille-corps').scrollTop = 0; };
  const tracer = () => {
    const l = trouver(), r = resumeFiltres(filtres, sans), detaille = rangement.lire('affichage', 'detaille') === 'detaille', forme = detaille ? 'blocs' : r.length || q.trim() ? 'decrite' : '';
    const vus = new Set(l.map((i) => i.id)), dabord = q.trim() ? [] : suggestions.filter((i) => vus.has(i.id)).slice(0, combien), reste = l.filter((i) => !dabord.includes(i));
    affichage.replaceChildren(segments('Affichage', [['detaille', 'Détaillé'], ['court', 'Court']], detaille ? 'detaille' : 'court', (v) => { rangement.ecrire('affichage', v); tracer(); }));
    compte.textContent = l.length === base.length ? `${l.length} ${sans.includes('prix') ? 'blasons' : 'items'}` : `${l.length} sur ${base.length}`; bouton.textContent = r.length ? `Filtres (${r.length})` : 'Filtres';
    actifs.replaceChildren(...r.map(([t, oter]) => h('button', { type: 'button', 'aria-label': `Retirer le filtre ${t}`, onclick: () => { oter(); enHaut(); } }, t)));
    zone.replaceChildren(...(dabord.length ? [h('section.groupe', { 'data-conseilles': '' }, h('h2', `${conseil} `, h('span', String(dabord.length))), enForme(dabord, opt, forme, build))] : []),
      ...(l.length ? grilles(reste, opt, forme, build, dabord.length && sans.includes('genres') ? 'Tous les autres' : null) : [h('p.attente', 'Aucun item ne correspond. ', h('button.bouton', { type: 'button', onclick: () => { filtres.f = { ...FILTRES_VIDES, q: filtres.f.q }; champ.value = q = ''; enHaut(); } }, 'Tout effacer'))]));
  };
  const champ = h('input', { type: 'search', placeholder: 'Nom français ou anglais', 'aria-label': 'Chercher un item', autocomplete: 'off', oninput: () => { q = champ.value; enHaut(); } });
  const bouton = h('button.bouton', { type: 'button', 'data-filtres': '', onclick: () => ouvrirFiltres(filtres, enHaut, { base, sans, trouver }) }, 'Filtres');
  tracer();
  const d = feuille(titre, [h('div.recherche', champ, bouton), actifs, h('div.compte', compte, affichage), zone]);
}

// ---------- Comparaison ----------
export function vueComparer(vue, [a, b]) {
  const D = app.D, A = D.items.get(a), B = D.items.get(b);
  const aller = (x, y) => { location.hash = `#/comparer/${x || '-'}/${y || '-'}`; };
  const cote = (i, autre, n) => (i ? tuile(i, { clic: () => choisirItem('Choisir un item', { choisir: (x) => (n ? aller(a, x.id) : aller(x.id, b)), bloque: (x) => (x.id === autre?.id ? 'Déjà choisi' : null) }) })
    : h('button.bouton.nu.large', { type: 'button', onclick: () => choisirItem('Choisir un item', { choisir: (x) => (n ? aller(a, x.id) : aller(x.id, b)), bloque: (x) => (x.id === autre?.id ? 'Déjà choisi' : null) }) }, 'Choisir un item'));
  const lignes = A && B ? ORDRE_STATS.filter((s) => A.stats[s] || B.stats[s]) : [];
  const cell = (s, x, y) => h(`td${(x.stats[s] || 0) > (y.stats[s] || 0) ? '.mieux' : ''}`, x.stats[s] ? valeurStat(s, x.stats[s]) : '–');
  vue.replaceChildren(h('div', h('h1', 'Comparer deux items'), h('p.discret', 'Touche un item pour le remplacer.'),
    h('div.versus.section', h('div', cote(A, B, 0)), h('div', cote(B, A, 1))),
    A && B && [h('table.tableau', { id: 'comparaison' }, h('tbody', h('tr', h('td', h('span.prix', A.total ? nombre(A.total) : 'gratuit')), h('th', { scope: 'row' }, 'Prix en or'), h('td', h('span.prix', B.total ? nombre(B.total) : 'gratuit'))),
      lignes.map((s) => h('tr', cell(s, A, B), h('th', { scope: 'row' }, STATS[s].nom), cell(s, B, A))))),
    [["Ce qu'il fait", 'resume'], ["Quand l'acheter", 'quand'], ['À qui il sert', 'qui']].map(([t, k]) => h('div.section', h('h2', t), h('div.versus', h('p', riche(A[k])), h('p', riche(B[k]))))),
    h('div.section', h('h2', 'Effet complet'), h('div.versus', [A, B].map((i) => h('ul.effet', { vars: { '--teinte': i.teinte } }, i.effet.map((e) => h('li', riche(e, { chiffres: true }))))))),
    h('div.section', h('h2', 'Héros qui en profitent'), h('div.versus', [A, B].map((i) => h('div', i.heros.length ? i.heros.map((x) => h('p', h('a', { href: `#/heros/${x.heros.id}` }, x.heros.nom), ' ', h(`span.note.note-${x.note}`, NOTES[x.note]))) : h('p.discret', 'Aucun héros en particulier.')))))]));
}

// ---------- Nouveautés ----------
export function vueNouveautes(vue) {
  const D = app.D, N = D.nouveautes;
  if (!N) { vue.replaceChildren(h('p.attente', 'Aucune comparaison de patch disponible.')); return; }
  const diff = (m) => {
    const l = [];
    if (m.avant.prix !== m.apres.prix) l.push(['Prix', `${nombre(m.avant.prix)} or`, `${nombre(m.apres.prix)} or`, m.apres.prix < m.avant.prix]);
    for (const s of ORDRE_STATS) { const x = m.avant.stats[s] || 0, y = m.apres.stats[s] || 0; if (x !== y) l.push([STATS[s].nom, x ? valeurStat(s, x) : 'rien', y ? valeurStat(s, y) : 'rien', y > x]); }
    return l;
  };
  const enTexte = (e) => e.map((x) => [x.nom, x.delai && `(${x.delai})`, x.condition, x.texte].filter(Boolean).join(' ')).join('\n');
  const modif = N.modifies.filter((m) => D.items.has(m.id)).map((m) => ({ m, i: D.items.get(m.id), d: diff(m), e: enTexte(m.avant.effets) !== enTexte(m.apres.effets) }))
    .sort((a, b) => ('fini blason composant conso'.indexOf(a.i.genre) - 'fini blason composant conso'.indexOf(b.i.genre)) || a.i.fr.localeCompare(b.i.fr, 'fr'));
  vue.replaceChildren(h('div', h('h1', 'Nouveautés du patch'), h('p.discret', `Version ${N.a}, comparée à la ${N.de}. ${N.ajoutes.length} item${N.ajoutes.length > 1 ? 's' : ''} ajouté${N.ajoutes.length > 1 ? 's' : ''}, ${modif.length} modifiés.`),
    D.notes && h('p', h('a', { href: D.notes, target: '_blank', rel: 'noopener noreferrer' }, 'Notes de patch officielles, en anglais')),
    N.ajoutes.length > 0 && h('div.section', h('h2', 'Nouveaux items'), h('div', { id: 'ajoutes' }, N.ajoutes.filter((x) => D.items.has(x)).map((x) => { const i = D.items.get(x); return h('div.synergie', h('a', { href: `#/items/${x}`, tabindex: '-1', 'aria-hidden': 'true' }, imgItem(i, 54)), h('div', h('a.nom', { href: `#/items/${x}` }, i.fr), h('p', riche(i.resume, { termes: false })), detailItem(i))); }))),
    N.retires.length > 0 && h('div.section', h('h2', 'Items retirés'), h('p', enumerer(N.retires.map((r) => r.en)))),
    h('div.section', h('h2', 'Items modifiés'), h('div', { id: 'modifies' }, modif.map(({ m, i, d, e }) => h('div.synergie', h('a', { href: `#/items/${i.id}`, tabindex: '-1', 'aria-hidden': 'true' }, imgItem(i, 54)),
      h('div', h('a.nom', { href: `#/items/${i.id}` }, i.fr), h('ul.change', d.map(([n, x, y, mieux]) => h('li', `${n} : ${x}, devient `, h(`b.${mieux ? 'plus' : 'moins'}`, y))), e && h('li', h('b', 'Effet modifié. '), riche(i.resume, { termes: false }))),
        detailItem(i),
        e && h('details', h('summary', 'Avant et après, en anglais'), h('div', h('p', h('b', 'Avant : '), enTexte(m.avant.effets)), h('p', h('b', 'Après : '), enTexte(m.apres.effets))))))))),
    nouveauxAtouts(N.atouts)));
}
function nouveauxAtouts(N) {
  const D = app.D, a = (N?.ajoutes || []).map((id) => D.atouts.get(id)).filter(Boolean), m = (N?.modifies || []).filter((x) => D.atouts.has(x.id)), r = N?.retires || [];
  if (!a.length && !m.length && !r.length) return null;
  return h('div.section', { id: 'atouts-patch' }, h('h2', 'Éternels, bénédictions et augments'),
    a.length > 0 && [h('h3', 'Ajoutés'), h('div', { id: 'atouts-ajoutes' }, a.map((x) => ligneAtout(x, { lien: true, origine: true })))],
    m.length > 0 && [h('h3.section', 'Modifiés'), h('div', { id: 'atouts-modifies' }, m.map((x) => ligneAtout(D.atouts.get(x.id), { lien: true, origine: true, bouton: h('details', h('summary', 'Avant et après, en anglais'), h('div', h('p', h('b', 'Avant : '), x.avant), h('p', h('b', 'Après : '), x.apres))) })))],
    r.length > 0 && [h('h3.section', 'Retirés du jeu'), h('p', enumerer(r.map((x) => x.en)))]);
}
