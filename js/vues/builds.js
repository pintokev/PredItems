import { app, rangement } from '../etat.js';
import { h, imgItem, imgHeros, imgAtout, riche, feuille, annoncer, puces, segments } from '../dom.js';
import { totaux, suggerer, alertes, autresHeros, ordreConseille, incompatibles, versLien, depuisLien, compatibilite, blasonFinal, roleDe, garderRole, roleAvec, poidsRole, utileAuRole, direJoue, sourceRole, EMPLACEMENTS, NIVEAU_MAX } from '../conseils.js';
import { blocOrdre, rappelOrdre } from './ordre.js';
import { nombre, NOTES, ROLES, EN_ROLE, enumerer, sansAccent } from '../termes.js';
import { badges, choisirItem, corpsFiche, filtresItems } from './items.js';
import { ligneAtout, ligneChoix, choisirAugment, choisirEternel, choisirBenediction } from './atouts.js';
import { detailItem, listeCompetences, nomComp } from './detail.js';
import { tuileHeros } from './heros.js';
import { lireBuilds, lireEnCours, garderEnCours, ouvrirEnCours, estEnregistre, nomBuild, nouveauBuild } from './encours.js';

let niveau = NIVEAU_MAX;
const grand = (t) => t.replace(/^./, (l) => l.toUpperCase());
const PROFIL_CLASSE = { SHARPSHOOTER: 'TIREUR', FIGHTER: 'COMBATTANT', MAGE: 'MAGE', ASSASSIN: 'ASSASSIN', EXECUTIONER: 'ASSASSIN', TANK: 'TANK', WARDEN: 'TANK', SUPPORT: 'SUPPORT', ENCHANTER: 'SUPPORT', CATCHER: 'SUPPORT' };

export function vueBuilds(vue) {
  const D = app.D, l = lireBuilds().filter((b) => D.heros.has(b.heros));
  const parHeros = new Map(), avant = (b) => [ROLES[roleDe(D.heros.get(b.heros), b)], ...[b.augment, b.eternel].map((id) => D.atouts.get(id)?.fr)].filter(Boolean).join(', ');
  for (const b of l) (parHeros.get(b.heros) || parHeros.set(b.heros, []).get(b.heros)).push(b);
  const carte = (b) => { const x = D.heros.get(b.heros); return h('div.carte-build', { 'data-build': b.id },
    h('a', { href: versLien(b), tabindex: '-1', 'aria-hidden': 'true' }, imgHeros(x, 64)),
    h('div', h('a.nom', { href: versLien(b) }, b.nom || `Build ${x.nom}`), h('div.mini', b.items.filter((i) => D.items.has(i)).map((i) => imgItem(D.items.get(i), 36, D.items.get(i).fr))), avant(b) && h('p.discret.petit', avant(b))),
    h('button.bouton.nu', { type: 'button', onclick: () => { const E = lireEnCours(), sien = E && (E.id === b.id || versLien(E) === versLien(b)); rangement.ecrire('builds', lireBuilds().filter((k) => k.id !== b.id)); if (sien) garderEnCours(null); vueBuilds(vue); annoncer('Build supprimé.', { nom: 'Annuler', faire: () => { rangement.ecrire('builds', [...lireBuilds(), b]); if (sien) garderEnCours(E); vueBuilds(vue); } }); } }, 'Supprimer')); };
  // Commencé ou modifié, mais pas encore enregistré.
  const E = lireEnCours(), brouillon = E && (E.items.length || E.blason || E.augment || E.eternel) && !estEnregistre(E) && h('section', { id: 'en-cours' }, h('h2', 'Pas encore enregistré'),
    h('div.carte-build', h('a', { href: versLien(E), tabindex: '-1', 'aria-hidden': 'true' }, imgHeros(D.heros.get(E.heros), 64)), h('div', h('a.nom', { href: versLien(E) }, nomBuild(E)), h('div.mini', E.items.map((i) => imgItem(D.items.get(i), 36, D.items.get(i).fr)))), h('a.bouton', { href: versLien(E) }, 'Reprendre')));
  vue.replaceChildren(h('div', h('div.tete', h('h1', 'Builds'), h('button.bouton.or', { type: 'button', id: 'nouveau-build', onclick: () => choisirHeros((x, role) => { location.hash = versLien(nouveauBuild(x, role)); }) }, 'Nouveau build')), brouillon,
    l.length ? [...parHeros].map(([id, bs]) => h('section.section', h('h2', D.heros.get(id).nom), bs.map(carte)))
      : !brouillon && h('p.attente', "Tu n'as pas encore de build. Choisis un héros : l'app te propose les items un par un et t'explique pourquoi.")));
}

export function choisirHeros(faire, titre = 'Choisir un héros') {
  let q = '', role = ''; const zone = h('div'), filtres = h('div');
  const tracer = () => {
    filtres.replaceChildren(puces('Rôle', [['', 'Tous'], ...Object.entries(ROLES)], [role], (v) => { role = v; tracer(); }));
    const l = [...app.D.heros.values()].filter((x) => (!role || x.roles.includes(role)) && x.cherche.includes(sansAccent(q))); zone.replaceChildren(l.length ? h('div.heros-grille', l.map((x) => tuileHeros(x, { clic: () => { d.close(); faire(x, role); } }))) : h('p.attente', 'Aucun héros ne correspond.'));
  };
  const champ = h('input', { type: 'search', placeholder: 'Nom du héros', 'aria-label': 'Chercher un héros', autocomplete: 'off', oninput: () => { q = champ.value; tracer(); } });
  tracer(); const d = feuille(titre, [h('div.recherche', champ), filtres, zone]);
}

const classerBlasons = (D, x, role) => {
  const p = new Set(x.classes.map((c) => PROFIL_CLASSE[c]));
  return [...D.items.values()].filter((i) => blasonFinal(D, i))
    .map((i) => ({ i, c: compatibilite(D, x, i) })).map(({ i, c }) => ({ i, s: c.score + poidsRole(D, x, role, i, c) + (p.has(i.pour[0]) ? 40 : i.pour.some((k) => p.has(k)) ? 22 : 0) })).sort((a, b) => b.s - a.s).map((k) => k.i);
};

export function vueBuild(vue, p) {
  const D = app.D, lu = depuisLien(D, p);
  if (!lu) { vue.replaceChildren(h('p.attente', "Ce lien de build n'est pas valable. ", h('a', { href: '#/builds' }, 'Voir mes builds'))); return; }
  const B = lu, lien0 = versLien(B);
  // Un build enregistré puis modifié ailleurs reste le même build : « Enregistrer » le met à jour au lieu d'en créer un second.
  const E = lireEnCours(), suite = E?.id && versLien(E) === lien0 && lireBuilds().some((b) => b.id === E.id);
  B.id = lireBuilds().find((b) => versLien(b) === lien0)?.id || (suite ? E.id : null);
  ouvrirEnCours(B);
  const x = () => D.heros.get(B.heros), role = () => roleDe(x(), B), items = () => B.items.map((i) => D.items.get(i)), blason = () => (B.blason ? D.items.get(B.blason) : null);
  const zones = { rappel: h('div'), monter: h('section.section', { id: 'monter-build' }), role: h('div', { id: 'role-build' }), slots: h('div.emplacements', { 'aria-label': 'Blason et items' }), alertes: h('div'), avant: h('div.avant', { 'aria-label': 'Augment et Éternel' }), atouts: h('section.section', { id: 'atouts-build' }), sugg: h('section.section'), stats: h('div'), ordre: h('section.section'), autres: h('section.section') };
  zones.gauche = h('div', zones.sugg, zones.atouts, zones.ordre);
  const nom = h('input', { type: 'text', id: 'nom-build', maxlength: '60', placeholder: `Build ${x().nom}`, 'aria-label': 'Nom du build', value: B.nom, oninput: () => { B.nom = nom.value.trim(); garderLien(); } });
  const garderLien = () => { history.replaceState(null, '', versLien(B)); garderEnCours(B); };

  const enlever = (id) => { B.items = B.items.filter((k) => k !== id); tout(); };
  const mettre = (i, place) => { if (place !== undefined && B.items[place]) B.items[place] = i.id; else if (B.items.length < EMPLACEMENTS) B.items.push(i.id); tout(); };
  // Pourquoi cet item, pour ce héros et pour ce rôle.
  const pourquoi = (heros, r) => [heros && h('p.raison-role', h('b', `Sur ${x().nom} : `), riche(heros)), r && h('p.raison-role', h('b', `${EN_ROLE[role()]} : `), r)];
  const choix = (place) => {
    const autres = items().filter((_, k) => k !== place), l = suggerer(D, x(), autres, Infinity, role()), par = new Map(l.map((k) => [k.item.id, k]));
    choisirItem('Choisir un item', {
      liste: [...D.items.values()].filter((i) => i.genre === 'fini'), build: B, filtres: filtresItems,
      conseil: `Conseillés pour ${x().nom}`, suggestions: l.filter((k) => k.note || k.role || k.joue || k.score >= 40).map((k) => k.item), raison: (i) => { const k = par.get(i.id); return k && pourquoi(k.note ? k.raison : null, k.role); },
      bloque: (i) => { const c = autres.find((a) => incompatibles(a, i)); return c ? (c.id === i.id ? 'Déjà dans le build' : `Incompatible avec ${c.fr}`) : null; }, choisir: (i) => mettre(i, place),
    });
  };
  const choixBlason = () => { const l = classerBlasons(D, x(), role()); choisirItem('Choisir un blason', { liste: l, build: B, conseil: `Conseillés pour ${x().nom}`, suggestions: l, combien: 4, raison: (i) => pourquoi(x().items.find((k) => k.id === i.id)?.pourquoi, utileAuRole(D, x(), role(), i)?.raison), choisir: (i) => { B.blason = i.id; tout(); } }); };
  const menuSlot = (i, place) => {
    const s = x().items.find((k) => k.id === i.id);
    const d = feuille(i.fr, [h('div.fiche-tete', imgItem(i, 122, '', false), h('div', h('p.nom-en', i.en), badges(i))),
      h('div.rang', h('button.bouton', { type: 'button', onclick: () => { d.close(); place === null ? choixBlason() : choix(place); } }, 'Remplacer'), h('button.bouton.nu', { type: 'button', onclick: () => { d.close(); if (place === null) { B.blason = null; tout(); } else enlever(i.id); } }, 'Retirer'), ),
      s && h('div.section', h('h3', `Pourquoi sur ${x().nom}`), h('p', riche(s.pourquoi))), h('div.section.fiche', { vars: { '--teinte': i.teinte } }, corpsFiche(i))]);
  };

  // Ce qui se choisit pendant la sélection des héros : augment, Éternel, deux bénédictions.
  const A = (id) => (id ? D.atouts.get(id) : null);
  const poserEternel = (e, b) => { B.eternel = e.id; B.benedictions = b.map((k) => k?.id || null); tout(); };
  const choixAugment = () => choisirAugment(x(), (a) => { B.augment = a.id; tout(); }), choixEternel = () => choisirEternel(x(), poserEternel);
  const choixBenediction = (n) => choisirBenediction(A(B.eternel), n + 1, (b) => { B.benedictions[n] = b.id; tout(); });
  const bouton = (id, texte, faire) => h('button.bouton', { type: 'button', id, onclick: faire }, texte);
  function dessinerAtouts() {
    const a = A(B.augment), e = A(B.eternel), b = B.benedictions.map(A), conseil = e && x().eternels.find((c) => c.eternel === e && c.benedictions.every((k, n) => k === b[n]));
    zones.avant.replaceChildren(h('button', { type: 'button', id: 'slot-augment', onclick: choixAugment }, a ? imgAtout(a, 44) : h('i', '+'), h('span', h('small', 'Augment'), a ? a.fr : 'À choisir')),
      h('button', { type: 'button', id: 'slot-eternel', onclick: choixEternel }, e ? imgAtout(e, 44) : h('i', '+'), h('span', h('small', 'Éternel'), e ? e.fr : 'À choisir')));
    zones.atouts.replaceChildren(...(a || e ? [h('h2', 'Avant la partie'),
      a && ligneAtout(a, { bouton: h('p.rang', bouton('changer-augment', "Changer d'augment", choixAugment), h('button.bouton.nu', { type: 'button', 'aria-label': `Retirer ${a.fr}`, onclick: () => { B.augment = null; tout(); } }, 'Retirer')) }),
      e && [conseil ? ligneChoix(conseil) : ligneAtout(e, { lien: true }), !conseil && b.filter(Boolean).map((k) => ligneAtout(k)),
        h('p.rang.choix-eternel', bouton('changer-eternel', "Changer d'Éternel", choixEternel), [0, 1].map((n) => bouton(`benediction-${n + 1}`, `${b[n] ? 'Changer' : 'Choisir'} la ${n ? 'seconde' : 'première'} bénédiction`, () => choixBenediction(n))),
          h('button.bouton.nu', { type: 'button', 'aria-label': `Retirer ${e.fr}`, onclick: () => { B.eternel = null; B.benedictions = [null, null]; tout(); } }, 'Retirer'))]].flat(Infinity).filter(Boolean) : []));
  }

  function tout() {
    garderLien(); dessinerAtouts();
    const monter = blocOrdre(x(), role()), rappel = rappelOrdre(x(), role(), () => zones.monter.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    zones.rappel.replaceChildren(...[rappel].filter(Boolean)); zones.monter.replaceChildren(...(monter ? [h('h2', 'Compétences à monter'), monter] : []));
    zones.role.replaceChildren(segments('Rôle', Object.entries(ROLES), role(), (r) => { B.role = garderRole(x(), r); tout(); }));
    const L = items(), c = blason(), al = alertes(D, x(), c, L, role()), mal = new Set(al.filter((a) => a.genre !== 'info' && a.genre !== 'conseil').flatMap((a) => a.ids));
    zones.slots.replaceChildren(h('button.emplacement.blason', { type: 'button', 'aria-label': c ? `Blason : ${c.fr}` : 'Choisir un blason', onclick: () => (c ? menuSlot(c, null) : choixBlason()) }, c ? imgItem(c, 60) : '+'),
      ...Array.from({ length: EMPLACEMENTS }, (_, k) => { const i = L[k]; return h(`button.emplacement${i && mal.has(i.id) ? '.alerte' : ''}`, { type: 'button', 'data-place': String(k), 'aria-label': i ? i.fr : `Emplacement ${k + 1}, vide`, onclick: () => (i ? menuSlot(i, k) : choix()) }, i ? imgItem(i, 60) : '+'); }));
    zones.alertes.replaceChildren(al.length ? h('ul.alertes', { id: 'alertes', 'aria-label': 'Alertes' }, al.map((a) => h(`li${a.genre === 'erreur' ? '.erreur' : a.genre === 'info' ? '.info' : ''}`, { 'data-genre': a.genre }, a.texte))) : '');

    const pleins = L.length >= EMPLACEMENTS, s = pleins ? [] : suggerer(D, x(), L, 5, role()), ici = EN_ROLE[role()], habituels = x().roles.map((r) => EN_ROLE[r].replace(/^./, (l) => l.toLowerCase()));
    const proposer = (k) => { const comp = x().competences.find((z) => z.id === k.comp); return h('div.suggestion', { 'data-suggestion': k.item.id }, h('a', { href: `#/items/${k.item.id}`, tabindex: '-1', 'aria-hidden': 'true' }, imgItem(k.item, 54)),
      h('div', h('p.haut', h('b', k.item.fr), ' ', k.note ? h(`span.note.note-${k.note}`, NOTES[k.note]) : !k.joue && h('span.note.note-1', 'Compatible')), k.joue && h('p.raison-joue', `${grand(k.joue.texte)}.`), comp && nomComp(comp), h('p', riche(k.raison)), k.role && h('p.raison-role', h('b', `${ici} : `), k.role), detailItem(k.item), k.avec.length > 0 && h('p.discret', `Va bien avec ${enumerer(k.avec.map((a) => a.fr))}, déjà dans ton build.`)),
      h('button.bouton', { type: 'button', 'aria-label': `Ajouter ${k.item.fr}`, onclick: () => mettre(k.item) }, 'Ajouter')); };
    // Ceux que le rôle rend utiles mais que le classement général laisse plus bas.
    const aussi = pleins ? [] : suggerer(D, x(), L, Infinity, role()).slice(5).filter((k) => k.role).slice(0, 2);
    zones.sugg.replaceChildren(h('h2', pleins ? 'Build complet' : L.length ? 'Et ensuite ?' : 'Par quoi commencer'),
      D.roles[role()] && h('p.discret', { id: 'guide-role' }, h('b', `${ici} : `), D.roles[role()].texte.replace(/^./, (l) => l.toLowerCase()), !x().roles.includes(role()) && habituels.length > 0 && ` ${x().nom} se joue d'habitude ${enumerer(habituels)}.`, ` ${sourceRole(D, x(), role())}`),
      ...(pleins ? [h('p.discret', 'Touche un item pour le remplacer.')] : [h('div', { id: 'suggestions' }, s.map(proposer)),
      ...(aussi.length ? [h('h3.section', `${aussi.length > 1 ? 'Aussi utiles' : 'Aussi utile'} ${ici.replace(/^./, (l) => l.toLowerCase())}`), h('div', { id: 'suggestions-role' }, aussi.map(proposer))] : []),
      h('div.rang.section', h('button.bouton.nu', { type: 'button', id: 'remplir', onclick: () => { while (B.items.length < EMPLACEMENTS) { const n = suggerer(D, x(), items(), 1, role())[0]; if (!n) break; B.items.push(n.item.id); } if (!B.blason) B.blason = classerBlasons(D, x(), role())[0]?.id || null; const c = x().eternels[0]; if (!B.augment) B.augment = x().augments[0]?.id || null; if (!B.eternel && c) { B.eternel = c.eternel.id; B.benedictions = c.benedictions.map((k) => k.id); } B.items = ordreConseille(x(), items()).map((i) => i.id); tout(); scrollTo(0, 0); } }, 'Compléter automatiquement'), h('a.bouton.nu', { href: '#/items', id: 'parcourir' }, 'Choisir dans tous les items'))]));

    dessinerStats();
    let cumul = 0;
    const bouger = (k, d) => { const t = B.items; [t[k], t[k + d]] = [t[k + d], t[k]]; tout(); };
    zones.ordre.replaceChildren(...(L.length ? [h('h2', "Ordre d'achat"), h('ol.achats', { id: 'achats' }, L.map((i, k) => { cumul += i.total; return h('li', imgItem(i, 44), h('span', h('b', i.fr), h('br'), h('span.discret.petit', `${nombre(i.total)} or, ${nombre(cumul)} au total`)),
      h('span.fleches', h('button', { type: 'button', 'aria-label': `Acheter ${i.fr} plus tôt`, disabled: k === 0, onclick: () => bouger(k, -1) }, '↑'), h('button', { type: 'button', 'aria-label': `Acheter ${i.fr} plus tard`, disabled: k === L.length - 1, onclick: () => bouger(k, 1) }, '↓'))); })),
    L.length > 2 && h('button.bouton.nu', { type: 'button', id: 'ordre-conseille', onclick: () => { B.items = ordreConseille(x(), items()).map((i) => i.id); tout(); annoncer('Ordre conseillé appliqué.'); } }, "Appliquer l'ordre conseillé")].filter(Boolean) : []));

    const o = autresHeros(D, x(), L, 5, role());
    zones.autres.replaceChildren(...(L.length >= 2 ? [h('h2', "À qui d'autre convient ce build ?"), o.length ? h('div', { id: 'autres' }, o.map((k) => { const ex = k.raison.exemple; return h('div.synergie', { 'data-autre': k.heros.id }, h('a', { href: `#/heros/${k.heros.id}`, tabindex: '-1', 'aria-hidden': 'true' }, (() => { const m = imgHeros(k.heros, 54); m.classList.add('portrait'); return m; })()),
      h('div', h('p.haut', h('a.nom', { href: `#/heros/${k.heros.id}` }, k.heros.nom), h('span.discret.petit', enumerer(k.roles))), h('p', `${k.raison.texte}.`), ex && h('p.discret', h('b', `${ex.i.fr} : `), riche(ex.conseille.pourquoi)), k.perdus.length > 0 && h('p.discret', `Moins utile sur ${k.heros.nom} : ${enumerer(k.perdus.map((i) => i.fr))}.`),
        h('p', h('a', { href: versLien({ ...B, heros: k.heros.id, role: roleAvec(D, B, k.heros), nom: '', augment: null }) }, `Essayer ce build sur ${k.heros.nom}`)))); })) : h('p.discret', "Ce build est très spécialisé : aucun autre héros ne l'utilise vraiment bien.")] : []));
  }

  function dessinerStats() {
    const curseur = h('input', { type: 'range', min: '1', max: String(NIVEAU_MAX), id: 'niveau', 'aria-label': 'Niveau du héros', oninput: () => { niveau = Number(curseur.value); sortie.textContent = `Niveau ${niveau}`; lignes(); } }); curseur.value = String(niveau);
    const sortie = h('output', `Niveau ${niveau}`), dl = h('dl.totaux', { id: 'totaux' });
    const lignes = () => {
      const t = totaux(x(), niveau, [...(blason() ? [blason()] : []), ...items()]);
      const L = [['PV', 'PV', nombre(t.PV, 0)], t.MANA > 0 && ['MANA', 'Mana', nombre(t.MANA, 0)], ['PHYSIQUE', 'Puissance physique', nombre(t.PHYSIQUE)], ['MAGIQUE', 'Puissance magique', nombre(t.MAGIQUE)],
        ['ARMURE_P', 'Armure physique', nombre(t.ARMURE_P, 0), `${nombre((100 * t.ARMURE_P) / (100 + t.ARMURE_P), 0)} % de dégâts en moins`], ['ARMURE_M', 'Armure magique', nombre(t.ARMURE_M, 0), `${nombre((100 * t.ARMURE_M) / (100 + t.ARMURE_M), 0)} % de dégâts en moins`],
        ['VITESSE_ATT', "Vitesse d'attaque", `${nombre(t.VITESSE_ATT, 0)} %`, t.CONVERTIE ? 'convertie en une autre stat par son passif' : `${nombre(t.PAR_SECONDE)} attaques par seconde`], ['ACCELERATION', 'Accélération', nombre(t.ACCELERATION), t.ACCELERATION ? `recharges ${nombre(t.REDUCTION, 0)} % plus courtes` : null],
        t.CRITIQUE > 0 && ['CRITIQUE', 'Coup critique', `${nombre(t.CRITIQUE)} %`], t.PEN_P > 0 && ['PEN_P', 'Pénétration physique', nombre(t.PEN_P)], t.PEN_M > 0 && ['PEN_M', 'Pénétration magique', nombre(t.PEN_M)],
        t.VOL > 0 && ['VOL', 'Vol de vie', `${nombre(t.VOL)} %`], t.VOL_M > 0 && ['VOL_M', 'Vol de vie magique', `${nombre(t.VOL_M)} %`], t.OMNI > 0 && ['OMNI', 'Omnivampirisme', `${nombre(t.OMNI)} %`], t.TENACITE > 0 && ['TENACITE', 'Ténacité', nombre(t.TENACITE)],
        t.SOINS > 0 && ['SOINS', 'Soins et boucliers', `+${nombre(t.SOINS)} %`], ['REGEN_PV', 'Régénération de PV', nombre(t.REGEN_PV)], t.REGEN_MANA > 0 && ['REGEN_MANA', 'Régénération de mana', nombre(t.REGEN_MANA)], ['DEPLACEMENT', 'Déplacement', nombre(t.DEPLACEMENT, 0)], ['PRIX', 'Prix total', `${nombre(t.PRIX)} or`]].filter(Boolean);
      dl.replaceChildren(...L.map(([k, n, v, s]) => h('div', h('dt', n), h('dd', { 'data-total': k }, v, s && h('small', s)))));
    };
    lignes();
    zones.stats.replaceChildren(h('section.section', h('h2', 'Statistiques du build'), h('p.discret', "Héros et items additionnés, sans les effets spéciaux, l'augment ni l'Éternel."), h('div.niveau', curseur, sortie), dl));
  }

  const sauver = () => { const l = lireBuilds(), k = l.findIndex((b) => b.id === B.id), b = { id: B.id || `b${Date.now().toString(36)}`, heros: B.heros, role: B.role, blason: B.blason, items: B.items, nom: B.nom, augment: B.augment, eternel: B.eternel, benedictions: B.benedictions }; if (k >= 0) l[k] = b; else l.push(b); B.id = b.id; garderEnCours(B); annoncer(rangement.ecrire('builds', l) ? 'Build enregistré sur cet appareil.' : "Impossible d'enregistrer : le stockage de l'appareil est plein ou bloqué."); };
  const partager = async () => {
    const url = location.origin + location.pathname + versLien(B), titre = B.nom || `Build ${x().nom}`;
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: titre, url }); else { await navigator.clipboard.writeText(url); annoncer('Lien copié.'); } }
    catch (e) { if (e.name !== 'AbortError') feuille('Partager ce build', h('p', h('a', { href: url }, url))); }
  };
  vue.replaceChildren(h('div', h('a.retour', { href: '#/builds' }, 'Mes builds'),
    h('div.build-tete', h('button', { type: 'button', 'aria-label': `Changer de héros, actuellement ${x().nom}`, onclick: () => choisirHeros((k, r) => { location.hash = versLien({ ...B, heros: k.id, role: r ? garderRole(k, r) : roleAvec(D, B, k), augment: k.id === B.heros ? B.augment : null }); }) }, imgHeros(x(), 72, '', false)), h('div', h('h1', x().nom), nom)),
    zones.role, zones.slots, zones.avant, zones.rappel, zones.alertes, h('div.rang', h('button.bouton.or', { type: 'button', id: 'enregistrer', onclick: sauver }, 'Enregistrer'), h('button.bouton', { type: 'button', id: 'partager', onclick: partager }, 'Partager')),
    h('div.deux.build', zones.gauche, zones.stats, zones.autres), zones.monter, h('section.section', { id: 'competences-build' }, h('h2', `Compétences de ${x().nom}`), listeCompetences(x()))));
  tout();
}
