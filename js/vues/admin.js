import { app, rangement } from '../etat.js';
import { h, feuille, annoncer, imgItem, imgAtout, segments } from '../dom.js';
import { verifierCle, corriger, DEPOT } from '../github.js';
import { NOTES } from '../termes.js';
import { choisirItem } from './items.js';

const enregistrer = async (bouton, erreur, changer, message, fermer) => {
  bouton.disabled = true; erreur.textContent = '';
  try {
    const c = await corriger(app.cle, changer, message);
    rangement.ecrire('corrections', c); fermer?.();
    app.refusionner(c);
    annoncer('Enregistré. Tes amis le verront dans quelques minutes.');
  } catch (e) { erreur.textContent = e.message; bouton.disabled = false; }
};

export function boutonNom(i) {
  if (!app.cle) return null;
  return h('p', h('button.bouton', { type: 'button', ...(app.D.items.has(i.id) ? { id: 'modifier-nom' } : { 'data-nom': i.id }), onclick: () => {
    const champ = h('input', { type: 'text', id: 'nouveau-nom', maxlength: '60', value: i.fr }), erreur = h('p.erreur-texte', { role: 'alert' });
    const b = h('button.bouton.or', { type: 'submit' }, 'Enregistrer');
    const envoyer = (nom) => enregistrer(b, erreur, (c) => { if (nom) c.noms[i.id] = nom; else delete c.noms[i.id]; }, nom ? `Nom français de ${i.en} : ${nom}` : `Nom français d'origine pour ${i.en}`, () => d.close());
    const d = feuille('Modifier le nom', h('form.formulaire', { onsubmit: (e) => { e.preventDefault(); const n = champ.value.trim(); if (n) envoyer(n); else erreur.textContent = 'Écris un nom.'; } },
      h('p.discret', `Nom anglais : ${i.en}. ${i.nomOfficiel ? 'Le nom affiché vient du jeu, version 1.12.4.' : "Le nom affiché est une traduction de l'app, pas celle du jeu."}`),
      h('div', h('label', { for: 'nouveau-nom' }, 'Nom français'), champ), erreur, h('div.rang', b, i.nomCorrige && h('button.bouton.nu', { type: 'button', onclick: () => envoyer('') }, "Revenir au nom d'origine"))));
    champ.select();
  } }, 'Modifier le nom'));
}

function editerSynergie(x, s, i) {
  const neuf = !s; let note = s?.note || 2;
  const texte = h('textarea', { id: 'syn-pourquoi', maxlength: '600' }, s?.pourquoi || ''), comp = h('select', { id: 'syn-comp' }, x.competences.map((c) => h('option', { value: c.id, selected: c.id === s?.comp }, c.en)));
  const zone = h('div'), erreur = h('p.erreur-texte', { role: 'alert' }), b = h('button.bouton.or', { type: 'submit' }, 'Enregistrer');
  const tracer = () => zone.replaceChildren(segments('Note', [[3, NOTES[3]], [2, NOTES[2]], [1, NOTES[1]]], note, (v) => { note = v; tracer(); })); tracer();
  const d = feuille(`${i.fr} sur ${x.nom}`, h('form.formulaire', { onsubmit: (e) => {
    e.preventDefault(); const t = texte.value.trim();
    if (t.length < 15) { erreur.textContent = 'Explique la synergie en une phrase au moins.'; return; }
    enregistrer(b, erreur, (c) => { (c.synergies[x.id] ??= {})[i.id] = { note, comp: comp.value, pourquoi: t, avec: s?.avec || [] }; }, `Synergie ${i.en} sur ${x.nom}`, () => d.close());
  } }, h('div', h('label', 'Note'), zone), h('div', h('label', { for: 'syn-comp' }, 'Compétence concernée'), comp), h('div', h('label', { for: 'syn-pourquoi' }, 'Pourquoi ça marche'), texte), erreur, h('div.rang', b, !neuf && h('button.bouton.nu', { type: 'button', onclick: () => enregistrer(b, erreur, (c) => { (c.synergies[x.id] ??= {})[i.id] = null; }, `Retirer ${i.en} de ${x.nom}`, () => d.close()) }, 'Retirer cette synergie'))));
}
export const boutonsSynergie = (x, s) => app.cle && h('p', h('button.bouton', { type: 'button', 'data-modifier': s.id, onclick: () => editerSynergie(x, s, app.D.items.get(s.id)) }, 'Modifier'));
export const boutonAjoutSynergie = (x) => app.cle && h('p.section', h('button.bouton', { type: 'button', id: 'ajouter-synergie', onclick: () => choisirItem('Ajouter un item conseillé', { liste: [...app.D.items.values()].filter((i) => i.genre === 'fini'), bloque: (i) => (x.items.some((s) => s.id === i.id) ? 'Déjà conseillé' : null), choisir: (i) => editerSynergie(x, null, i) }) }, 'Ajouter un item conseillé'));

export function vueAdmin(vue) {
  const c = app.D.corrections, noms = Object.entries(c.noms || {}), syn = Object.entries(c.synergies || {}).flatMap(([x, l]) => Object.entries(l).map(([i, v]) => [x, i, v]));
  const etapes = h('ol', h('li', 'Ouvre ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener noreferrer' }, 'la page de création de clé de GitHub'), ', connecté à ton compte.'), h('li', 'Donne-lui un nom, par exemple « PredItems », et une date de fin.'),
    h('li', 'Dans « Repository access », choisis « Only select repositories », puis PredItems.'), h('li', "Dans les permissions du dépôt, mets « Contents » sur « Read and write ». Ne touche à rien d'autre."), h('li', 'Crée la clé, copie-la et colle-la ici.'));
  if (!app.cle) {
    const champ = h('input', { type: 'password', id: 'cle', autocomplete: 'off', spellcheck: 'false', placeholder: 'github_pat_…' }), erreur = h('p.erreur-texte', { id: 'erreur-cle', role: 'alert' }), b = h('button.bouton.or', { type: 'submit', id: 'verifier-cle' }, 'Vérifier la clé');
    vue.replaceChildren(h('div', h('h1', 'Admin'), h('p.prose.discret', 'Cette partie est réservée à la personne qui gère PredItems. Elle sert à corriger les noms français et les synergies, pour tout le monde.'),
      h('form.formulaire.section', { onsubmit: async (e) => { e.preventDefault(); b.disabled = true; erreur.textContent = ''; const v = champ.value.trim(); try { await verifierCle(v); app.cle = v; rangement.ecrire('cle', v); vueAdmin(vue); annoncer('Clé acceptée. Tu peux modifier les fiches.'); } catch (x) { erreur.textContent = x.message; b.disabled = false; } } },
        h('div', h('label', { for: 'cle' }, 'Clé GitHub'), champ), erreur, b), h('div.prose', h('h2', 'Créer la clé'), etapes, h('p.discret', 'La clé reste sur cet appareil. Si tu le perds, supprime-la depuis GitHub : elle ne marchera plus.'))));
    return;
  }
  const annuler = (faire, message) => h('button.bouton.nu', { type: 'button', onclick: (e) => { const er = h('span'); enregistrer(e.target, er, faire, message, null).then(() => er.textContent && annoncer(er.textContent)); } }, 'Annuler');
  vue.replaceChildren(h('div', h('h1', 'Admin'), h('p.prose', "Ta clé est active sur cet appareil. Un bouton « Modifier » apparaît sur chaque item, héros, augment, Éternel et bénédiction."),
    h('div.section.rang', h('a.bouton', { href: '#/items' }, 'Corriger un item'), h('a.bouton', { href: '#/heros' }, 'Corriger un héros'), h('a.bouton', { href: '#/eternels' }, 'Corriger un Éternel'), h('button.bouton.nu', { type: 'button', id: 'oublier-cle', onclick: () => { app.cle = null; rangement.ecrire('cle', null); vueAdmin(vue); annoncer('Clé effacée de cet appareil.'); } }, 'Oublier la clé')),
    h('section.section', h('h2', 'Corrections en place'), noms.length + syn.length === 0 && h('p.discret', "Aucune pour l'instant."), h('div', { id: 'corrections' },
      noms.map(([id, n]) => [id, n, app.D.items.get(id) || app.D.atouts.get(id)]).filter((x) => x[2]).map(([id, n, i]) => { return h('div.ligne-item', app.D.items.has(id) ? imgItem(i, 52) : imgAtout(i, 52), h('span', h('span.nom', n), h('br'), h('span.sous', `Nom français de ${i.en}`)), annuler((k) => { delete k.noms[id]; }, `Nom français d'origine pour ${i.en}`)); }),
      syn.filter(([x, i]) => app.D.heros.has(x) && app.D.items.has(i)).map(([x, id, v]) => { const i = app.D.items.get(id), H = app.D.heros.get(x); return h('div.ligne-item', imgItem(i, 52), h('span', h('span.nom', `${i.fr} sur ${H.nom}`), h('br'), h('span.sous', v ? NOTES[v.note] : 'Synergie retirée')), annuler((k) => { delete k.synergies[x][id]; if (!Object.keys(k.synergies[x]).length) delete k.synergies[x]; }, `Synergie d'origine : ${i.en} sur ${H.nom}`)); }))),
    h('p.section.discret', `Les corrections sont enregistrées dans le projet ${DEPOT}, et un patch ne les efface jamais.`)));
}
