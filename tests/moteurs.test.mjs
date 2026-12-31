// Tests des moteurs (sans navigateur) : quiz, filtres, corrections de l'admin, créateur de build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chemin, lire } from '../scripts/commun.mjs';
import { fusionner, filtrer, FILTRES_VIDES } from '../js/fusion.js';
import { creerSeance, progresVide, typesPossibles, TYPES, SUJETS, ECART_RATE, DELAIS } from '../js/quiz-moteur.js';
import { totaux, suggerer, alertes, autresHeros, ordreConseille, versLien, depuisLien, incompatibles, placeDansBuild, roleDe, garderRole, roleAvec, utileAuRole, ordreCompetences, prioriteDe, classerItems, jouesAuRole, direJoue, estJoue, sourceRole } from '../js/conseils.js';
import { lirePage, lireItems } from '../scripts/ordres.mjs';
import { ROLES } from '../js/termes.js';

const src = Object.fromEntries(['jeu', 'textes', 'synergies', 'lexique', 'nouveautes', 'atouts', 'roles', 'ordres'].map((f) => [f, lire(chemin(`data/${f}.json`))]));
const D = fusionner({ ...src, corrections: { noms: {}, synergies: {} } });
const items = [...D.items.values()], I = (id) => D.items.get(id), H = (id) => D.heros.get(id);
let g = 7; const alea = () => { g = (g * 16807) % 2147483647; return g / 2147483647; };
const JOUR = 86400000;

test('quiz : 4 types, bonne réponse présente une seule fois, 4 choix différents', () => {
  const vus = new Set();
  for (const type of Object.keys(TYPES)) {
    const s = creerSeance({ items, progres: progresVide(), types: [type], longueur: 0, alea });
    for (let k = 0; k < 150; k++) {
      const q = s.suivante(); assert.equal(q.type, type); vus.add(type);
      assert.equal(q.choix.length, 4, `${q.id} ${type}`); assert.equal(new Set(q.choix).size, 4);
      assert.equal(q.choix.filter((c) => c === q.bonne).length, 1); assert.ok(typesPossibles(I(q.id)).includes(type));
      s.repondre(q, true);
    }
  }
  assert.equal(vus.size, 4);
});
test('quiz : longueurs 10, 20 et sans fin', () => {
  for (const l of [10, 20]) { const s = creerSeance({ items, progres: progresVide(), longueur: l, alea }); let n = 0; for (let q; (q = s.suivante()); n++) s.repondre(q, n % 2 === 0); assert.equal(n, l); assert.ok(s.finie); assert.equal(s.bilan.length, l); }
  const s = creerSeance({ items, progres: progresVide(), longueur: 0, alea }); for (let k = 0; k < 700; k++) { const q = s.suivante(); assert.ok(q); s.repondre(q, alea() > 0.3); } assert.equal(s.finie, false);
});
test('quiz : items finis en premier, composants ensuite', () => {
  const s = creerSeance({ items, progres: progresVide(), longueur: 0, alea }), genres = [];
  for (let k = 0; k < 144; k++) { const q = s.suivante(); genres.push(I(q.id).genre); s.repondre(q, true); }
  assert.ok(genres.every((x) => x === 'fini'));
});
test('quiz : un item raté revient dans la séance, et plus souvent ensuite', () => {
  const p = progresVide(), s = creerSeance({ items, progres: p, longueur: 0, alea });
  const q = s.suivante(); s.repondre(q, false); let ecart = 0;
  for (let k = 1; k < 12; k++) { const r = s.suivante(); if (r.id === q.id) { ecart = k; assert.equal(r.revient, true); break; } s.repondre(r, true); }
  assert.equal(ecart, ECART_RATE + 1);
  // Sur 60 jours simulés, ce que l'on rate est revu bien plus que ce que l'on sait.
  const lot = items.filter((i) => i.genre === 'fini').slice(0, 40), rates = new Set(lot.slice(0, 8).map((i) => i.id)), n = {}, pr = progresVide(); let t = 1e12;
  for (let j = 0; j < 60; j++, t += JOUR) { const se = creerSeance({ items: lot, progres: pr, longueur: 20, alea, maintenant: () => t }); for (let x; (x = se.suivante());) { n[x.id] = (n[x.id] || 0) + 1; se.repondre(x, !rates.has(x.id)); } }
  const moy = (f) => { const l = lot.filter((i) => f(rates.has(i.id))).map((i) => n[i.id] || 0); return l.reduce((a, b) => a + b, 0) / l.length; };
  assert.ok(moy((r) => r) > 2 * moy((r) => !r), `${moy((r) => r)} contre ${moy((r) => !r)}`);
  assert.ok(DELAIS.every((d, k) => !k || d > DELAIS[k - 1]));
});
test('quiz : pas toujours les mêmes items d’une séance à l’autre', () => {
  // Quelqu'un qui rate une question sur deux enchaîne 8 séances le même jour.
  for (const taux of [0.3, 0.5, 0.8]) {
    const pr = progresVide(); let t = new Date(2027, 0, 5, 18).getTime(), total = 0; const poses = new Set();
    for (let s = 0; s < 8; s++) {
      const se = creerSeance({ items, progres: pr, longueur: 10, alea, maintenant: () => t }), fois = {}; let neufs = 0;
      for (let q; (q = se.suivante()); t += 15000) {
        if (!q.revient) { assert.ok(!poses.has(q.id), `${q.id} déjà vu dans une séance précédente du même jour`); neufs++; poses.add(q.id); }
        fois[q.id] = (fois[q.id] || 0) + 1; assert.ok(fois[q.id] <= 2, 'un raté ne revient qu’une fois par séance'); se.repondre(q, alea() < taux);
      }
      assert.ok(neufs >= 6, `${neufs} nouveaux sur 10`); total += neufs;
    }
    assert.ok(total >= 48);
  }
});
test('quiz : un raté est à revoir dès le lendemain matin, pas avant, et il revient vraiment', () => {
  const pr = progresVide(), soir = new Date(2027, 0, 5, 22, 30).getTime(), se = creerSeance({ items, progres: pr, longueur: 1, alea, maintenant: () => soir }), q = se.suivante(); se.repondre(q, false);
  const f = Object.values(pr.fiches)[0]; assert.ok(f.d > new Date(2027, 0, 6, 3).getTime() && f.d <= new Date(2027, 0, 6, 7).getTime());
  const poses = (t) => { const s = creerSeance({ items, progres: structuredClone(pr), longueur: 10, alea, maintenant: () => t }), l = []; for (let x; (x = s.suivante());) { l.push(`${x.id}:${x.type}`); s.repondre(x, true); } return l; };
  assert.ok(!poses(soir + 600000).includes(`${q.id}:${q.type}`)); assert.ok(poses(new Date(2027, 0, 6, 8).getTime()).includes(`${q.id}:${q.type}`));
  // Rater après minuit compte encore pour la soirée : à revoir le matin même.
  const p2 = progresVide(), nuit = new Date(2027, 0, 6, 1).getTime(), s2 = creerSeance({ items, progres: p2, longueur: 1, alea, maintenant: () => nuit }); s2.repondre(s2.suivante(), false); assert.equal(Object.values(p2.fiches)[0].d, f.d);
});
test('quiz : refaire les ratés repose exactement les questions ratées', () => {
  const pr = progresVide(), tous = [...items], s = creerSeance({ items, progres: pr, longueur: 10, alea }), r = []; for (let q; (q = s.suivante());) { const ok = !!q.revient || r.length >= 4; if (!ok) r.push({ id: q.id, type: q.type }); s.repondre(q, ok); }
  const l = r.map((x) => I(x.id)), n = creerSeance({ items: l, tous, imposees: r, progres: pr, longueur: r.length, alea }), vus = []; for (let q; (q = n.suivante());) { vus.push({ id: q.id, type: q.type }); assert.equal(q.choix.length, 4); n.repondre(q, true); } assert.deepEqual(vus, r);
});
test('recherche : français, anglais, sans accents', () => {
  const ch = (q) => filtrer(D, { ...FILTRES_VIDES, q }).map((i) => i.id);
  assert.ok(ch('renaissance').includes('Rebirth')); assert.ok(ch('REBIRTH').includes('Rebirth')); assert.ok(ch('egide').includes('AegisOfAgawar')); assert.deepEqual(ch('grimoire vie'), ['Lifebinder']); assert.deepEqual(ch('zzzz'), []);
});
test('filtres cumulés : identiques à un calcul indépendant', () => {
  const f = { ...FILTRES_VIDES, stats: ['HEALTH', 'PHYSICAL_ARMOR'], profils: ['TANK'], raretes: ['EPIC'], prix: 'c' };
  const brut = src.jeu.items.filter((i) => i.stats.HEALTH && i.stats.PHYSICAL_ARMOR && i.rarete === 'EPIC' && i.total >= 2001 && i.total <= 2900 && (src.textes[i.id].pour || []).includes('TANK')).map((i) => i.id).sort();
  assert.ok(brut.length > 3); assert.deepEqual(filtrer(D, f).map((i) => i.id).sort(), brut);
  assert.deepEqual(filtrer(D, { ...FILTRES_VIDES, heros: 'Grux' }).map((i) => i.id).sort(), src.synergies.Grux.items.map((s) => s.id).sort());
  const deux = filtrer(D, { ...FILTRES_VIDES, tags: ['AS'], heros: 'Grux' }).map((i) => i.id); assert.deepEqual(deux, ['TaintedBlade']);
});
test('filtre « ce que l’effet renforce » : juste, et jamais trompé par un effet subi', () => {
  const ids = (...renforce) => filtrer(D, { ...FILTRES_VIDES, renforce }).map((i) => i.id).sort();
  assert.deepEqual(ids('UL'), ['AstralCatalyst', 'Elysia', 'GiantsRing', 'Necrosis', 'Overseer', 'QuantumCore', 'SpearOfDesolation', 'TruesilverBracelet', 'Tyranny']);
  assert.deepEqual(ids('AL'), ['Alternata', 'Alternator']); assert.deepEqual(ids('AL', 'UL'), []);
  // Strict : « Attaques de base » n'a aucun item qui renforce aussi les compétences, ni d'attaque qui demande d'abord une compétence.
  const code = (id) => src.textes[id].renforce || [], tous = (r) => src.jeu.items.map((i) => i.id).filter((id) => src.textes[id]?.renforce?.includes(r)).sort();
  assert.deepEqual(ids('AC'), ['Augmentation', 'Crescelia', 'Elafrost', 'Oathkeeper', 'Solaris', 'SpellSlasher', 'SyonicEcho']); assert.deepEqual(ids('BA', 'CP'), ['ClawOfHermes', 'Infernum', 'Mutilator', 'Omen', 'ReinforcedCarapace', 'Viper']);
  for (const id of ids('BA')) { assert.ok(!code(id).includes('CP') && !code(id).includes('AC'), id); assert.doesNotMatch(src.textes[id].effet.join(' '), /[Tt]es compétences (font|infligent|te rendent)|[Aa]près une compétence|[Ll]ancer une compétence/, id); } for (const id of ids('CP')) assert.ok(!code(id).includes('BA'), id);
  // Rien ne se perd : seuls, à deux, ou après une compétence, tout item classé se retrouve.
  assert.deepEqual([...ids('BA'), ...ids('BA', 'CP')].sort(), tous('BA')); assert.deepEqual([...ids('CP'), ...ids('BA', 'CP')].sort(), tous('CP'));
  // Tout item dont une attaque de base réussie déclenche l'effet y est ; ceux qui réagissent aux coups reçus ou bloquent un sort n'y sont pas.
  const BA = tous('BA'), CP = tous('CP'), texte = (i) => i.effets.map((e) => [e.condition, e.texte].join(' ')).join(' ');
  for (const i of src.jeu.items) if (/empower your next basic attack|on successful basic attacks?:[^/]*deal/i.test(texte(i))) assert.ok(/^on ability cast/i.test(texte(i)) ? ids('AC').includes(i.id) : BA.includes(i.id), i.id);
  for (const i of src.jeu.items) if (/abilities deal|reduce your (other current |non-ultimate |basic ability )/i.test(texte(i))) assert.ok(CP.includes(i.id), i.id);
  for (const id of ['BarbedPauldron', 'HornedPlate', 'TaintedGuard', 'Frostguard', 'HexboundBracers', 'WardensFaith']) assert.ok(!BA.includes(id), id);
  for (const id of ['Mesmer', 'Spellbreaker', 'Silentium']) assert.ok(!CP.includes(id), id);
  assert.deepEqual(ids('BA', 'CP'), BA.filter((x) => CP.includes(x)));
  assert.deepEqual(filtrer(D, { ...FILTRES_VIDES, renforce: ['UL'], stats: ['MAGICAL_POWER'] }).map((i) => i.id).sort(), ids('UL').filter((x) => src.jeu.items.find((i) => i.id === x).stats.MAGICAL_POWER));
});
test('ajouter un item à un build : libre, déjà dedans, ou à la place d’un autre', () => {
  const b = (l, blason = null) => ({ heros: 'Khaimera', blason, items: l, nom: '', augment: null, eternel: null, benedictions: [null, null] }), six = ['Ashbringer', 'Draconum', 'SkySplitter', 'Viper', 'Rebirth', 'Citadel'];
  const place = (l, id, c) => { const p = placeDansBuild(D, b(l, c), I(id)); return p && [p.etat, ...(p.contre || []).map((x) => x.id)]; };
  assert.deepEqual(place([], 'Draconum'), ['libre']); assert.deepEqual(place(['Draconum'], 'Draconum'), ['dedans']);
  assert.deepEqual(place(six, 'Mutilator'), ['remplacer', ...six]); assert.deepEqual(place(six, 'Viper'), ['dedans']);
  assert.deepEqual(place(['Draconum', 'ThePerforator'], 'Demolisher'), ['remplacer', 'ThePerforator']); // même s'il reste de la place
  assert.deepEqual(place(six, 'Judgement'), ['libre']); assert.deepEqual(place(six, 'Judgement', 'Judgement'), ['dedans']);
  // Tout item fini et tout blason final peut entrer dans un build ; rien d'autre.
  for (const i of items) { const final = i.genre === 'fini' || (i.type === 'CREST' && !src.jeu.items.find((x) => x.id === i.id).vers.length); assert.equal(!!placeDansBuild(D, null, i), final, i.id); }
  // Tout ce qui est « libre » donne un build sans objets incompatibles.
  for (const i of items.filter((x) => x.genre === 'fini')) for (const a of items.filter((x) => x.genre === 'fini' && x !== i)) assert.equal(place([a.id], i.id)[0], incompatibles(a, i) ? 'remplacer' : 'libre');
});
test("admin : nom, synergie modifiée, retirée, ajoutée ; la correction survit et n'est jamais « à revoir »", () => {
  const c = { noms: { Rebirth: 'Seconde chance' }, synergies: { Grux: { Rapture: { note: 1, comp: 'DoublePain', pourquoi: 'Mon explication à moi.', avec: [] }, Citadel: null, Rebirth: { note: 3, comp: 'Stampede', pourquoi: 'Ajout personnel.', avec: [] } } } };
  const E = fusionner({ ...src, corrections: c }), l = E.heros.get('Grux').items;
  assert.equal(E.items.get('Rebirth').fr, 'Seconde chance'); assert.ok(E.items.get('Rebirth').cherche.includes('renaissance'));
  assert.equal(l.find((s) => s.id === 'Rapture').pourquoi, 'Mon explication à moi.'); assert.equal(l.find((s) => s.id === 'Citadel'), undefined); assert.equal(l.find((s) => s.id === 'Rebirth').note, 3);
});
test('build : suggestions compatibles et expliquées pour les 57 héros', () => {
  for (const h of D.heros.values()) {
    const b = [];
    while (b.length < 6) { const [s] = suggerer(D, h, b, 1); assert.ok(s, `${h.nom} : plus rien à proposer après ${b.length}`); assert.ok(s.raison.length > 30); assert.ok(!b.some((x) => incompatibles(x, s.item))); b.push(s.item); }
    const graves = alertes(D, h, null, b).filter((a) => ['erreur', 'stat', 'doublon', 'trop'].includes(a.genre));
    assert.deepEqual(graves.map((a) => a.texte), [], `${h.nom} : ${b.map((i) => i.id)}`);
    assert.ok(b.filter((i) => h.items.some((s) => s.id === i.id)).length >= 4, `${h.nom} : trop peu d'items conseillés`);
    assert.equal(ordreConseille(h, b).length, 6);
  }
});
const remplir = (h, role) => { const b = []; while (b.length < 6) { const [s] = suggerer(D, h, b, 1, role); assert.ok(s, `${h.nom} ${role} : plus rien à proposer`); b.push(s.item); } return b; };
test('rôle : un build complet, sans alerte grave, pour les 57 héros dans les 5 rôles', () => {
  for (const h of D.heros.values()) for (const role of Object.keys(ROLES)) {
    const b = remplir(h, role), noms = `${h.nom} ${role} : ${b.map((i) => i.id)}`;
    assert.deepEqual(alertes(D, h, null, b, role).filter((a) => ['erreur', 'stat', 'doublon', 'trop'].includes(a.genre)).map((a) => a.texte), [], noms);
    // Dans ses rôles habituels, le héros garde surtout des items rédigés pour lui, ou utiles à ce rôle.
    if (h.roles.includes(role)) assert.ok(b.filter((i) => h.items.some((s) => s.id === i.id) || utileAuRole(D, h, role, i) || estJoue(D, h, role, i)).length >= 4, noms);
    for (const s of suggerer(D, h, [], 12, role)) { assert.ok(s.raison.length > 30); if (s.role) assert.equal(s.role, D.roles[role].items.get(s.item.id).raison); }
  }
});
test('rôle : les conseils changent vraiment, et sans rôle rien ne bouge', () => {
  const ids = (h, role) => remplir(H(h), role).map((i) => i.id);
  // Khaimera : les trois premiers achats des joueurs de jungle y sont, et pas en offlane.
  for (const id of ['Terminus', 'Malady', 'Necrosis']) { assert.ok(ids('Khaimera', 'JUNGLE').includes(id), id); assert.ok(!ids('Khaimera', 'OFFLANE').includes(id), id); }
  assert.ok(ids('Kwang', 'JUNGLE').includes('SpiritOfAmir')); assert.ok(!ids('Kwang', 'OFFLANE').includes('SpiritOfAmir')); // fait pour la jungle
  // En support, au moins trois items d'équipe pour tous ceux qui jouent ce rôle, et un build moins cher que dans leur autre rôle.
  const prix = (l) => l.reduce((s, i) => s + i.total, 0);
  for (const h of [...D.heros.values()].filter((x) => x.roles.includes('SUPPORT'))) {
    const b = remplir(h, 'SUPPORT'); assert.ok(b.filter((i) => D.roles.SUPPORT.items.has(i.id) || estJoue(D, h, 'SUPPORT', i)).length >= 3, `${h.nom} : ${b.map((i) => i.id)}`);
    for (const r of h.roles.filter((k) => k !== 'SUPPORT')) assert.ok(prix(b) < prix(remplir(h, r)), `${h.nom} ${r}`);
  }
  for (const h of D.heros.values()) assert.deepEqual(suggerer(D, h, [], 10).map((s) => [s.item.id, s.role]), suggerer({ ...D, roles: {} }, h, [], 10, 'JUNGLE').map((s) => [s.item.id, s.role]), h.nom);
});
test('rôle : les items vraiment joués passent devant, et deux rôles ne donnent jamais la même liste', () => {
  const huit = (h, r) => classerItems(D, h, r).slice(0, 8).map((k) => k.item.id); let releves = 0;
  for (const h of D.heros.values()) {
    for (const [r, j] of Object.entries(src.ordres.heros[h.id].joues || {})) {
      releves++; const l = huit(h, r); for (const [id, [debut]] of Object.entries(j.items)) if (debut >= 50) { assert.ok(l.includes(id), `${h.nom} ${r} : ${id}`); assert.match(direJoue(D, h, r, I(id)).texte, new RegExp(`^très joué .* sur ${h.nom.replace('.', '\\.')}$`)); }
    }
    // Entre deux rôles où on connaît les parties, ou deux rôles habituels, la liste change vraiment.
    const rs = [...new Set([...h.roles, ...Object.keys(h.joues)])]; for (const a of rs) for (const b of rs) if (a < b) assert.ok(huit(h, a).filter((id) => huit(h, b).includes(id)).length <= 7, `${h.nom} ${a} ${b}`);
    for (const r of Object.keys(ROLES)) {
      const j = jouesAuRole(D, h, r); assert.equal(j.sien, r in (src.ordres.heros[h.id].joues || {})); assert.match(sourceRole(D, h, r), j.sien ? /^Ce qui est « joué » vient de \d+ parties/ : /^Trop peu de parties/);
      // Jamais « joué » sans parties derrière : chaque héros cité achète vraiment l'item dans ce rôle.
      for (const k of classerItems(D, h, r)) if (k.joue && !j.sien) { const cites = j.proches.filter((y) => k.joue.texte.includes(y.nom)); assert.ok(cites.length, k.joue.texte); for (const y of cites) assert.ok(src.ordres.heros[y.id].joues[r].items[k.item.id], `${h.nom} ${r} : ${k.joue.texte}`); }
    }
  }
  assert.ok(releves >= 70); const T = H('TwinBlast'), commun = huit(T, 'MIDLANE').filter((id) => huit(T, 'CARRY').includes(id)).length; assert.ok(commun <= 5, `TwinBlast : ${commun} en commun`);
  // Un item retiré par un patch, ou un héros sans relevé, ne casse rien.
  const jeu = structuredClone(src.jeu); jeu.items = jeu.items.filter((i) => i.id !== 'Solaris'); const E = fusionner({ ...src, jeu, corrections: {} }); assert.ok(!classerItems(E, E.heros.get('TwinBlast'), 'CARRY').some((k) => k.item.id === 'Solaris'));
  const F = fusionner({ ...src, ordres: {}, corrections: {} }); assert.equal(classerItems(F, F.heros.get('TwinBlast'), 'CARRY').some((k) => k.joue), false);
});
test('rôle : lecture des items joués sur une page de relevé', () => {
  const noms = new Map(items.map((i) => [i.en.toLowerCase().replace(/[^a-z0-9]/g, ''), i])), im = (n, k) => `<img alt="${n}" /><svg></svg><p>50% WR</p>${k ? `<p>${k} Matches</p>` : ''}`;
  const build = (n, trois, quatre) => `Best Carry Crest</span>${im('Marksman Crest', 99)}<div class="evolution-3">${im('Liberator', 30)}${im('Pacifier', 10)}</div><h2 class="hero-section-title">Core Items</h3>${trois.map((x) => im(x)).join('')}<p>${n} Matches</p><h3 class="item-section-title">Fourth Item</h3>${quatre.map(([x, k]) => im(x, k)).join('')} Skill Upgrade Priorities ${im('Rebirth', 900)}`;
  const l = lireItems(build('1,500', ['Solaris', 'Storm Breaker', 'Vanquisher'], [['Imperator', 30], ['Ashbringer', 10]]) + build(500, ['Solaris', 'Ashbringer', 'Imperator'], [['Terminus', 2]]), noms);
  assert.equal(l.parties, 2000); assert.deepEqual(l.items, [['Solaris', 100, 0], ['StormBreaker', 75, 0], ['Vanquisher', 75, 0], ['Imperator', 25, 56], ['Ashbringer', 25, 19]]); // deux parties seulement au 4e item : trop peu, on n'en dit rien
  assert.deepEqual(l.blasons, [['Liberator', 75], ['Pacifier', 25]]); assert.equal(lireItems(build(9, ['Solaris'], []), noms), null); assert.throws(() => lireItems(build(90, ['Item Bidon'], []), noms), /Item inconnu/);
});
test('rôle : blason, alertes, rôle habituel et changement de héros', () => {
  const solstone = [...D.roles.SUPPORT.items].filter(([, g]) => g.force === 3).map(([id]) => id).sort(); assert.deepEqual(solstone, items.filter((i) => i.genre === 'blason' && !i.vers.length && /Solstone/.test(i.effet.join())).map((i) => i.id).sort());
  const conseils = (h, blason, l, role) => alertes(D, H(h), I(blason), l.map(I), role).filter((a) => a.genre === 'conseil').map((a) => a.texte).join(' ');
  assert.match(conseils('Riktor', 'GoblinGlue', [], 'SUPPORT'), /Solstone/); assert.doesNotMatch(conseils('Riktor', 'Florescence', [], 'SUPPORT'), /Solstone|sert surtout/);
  assert.match(conseils('Steel', 'Florescence', [], 'OFFLANE'), /sert surtout en support/); assert.match(conseils('Kwang', 'Judgement', ['SpiritOfAmir'], 'OFFLANE'), /sert surtout en jungle/); assert.doesNotMatch(conseils('Kwang', 'Judgement', ['SpiritOfAmir'], 'JUNGLE'), /sert surtout/);
  for (const h of D.heros.values()) { assert.ok(h.roles.length); assert.equal(roleDe(h, {}), h.roles[0]); assert.equal(garderRole(h, h.roles[0]), null); assert.equal(garderRole(h, 'NIMPORTE'), null); }
  const autre = Object.keys(ROLES).find((r) => r !== H('Khaimera').roles[0] && H('Grux').roles.includes(r)); // le rôle suit si le nouveau héros le joue aussi
  assert.equal(roleDe(H('Grux'), { role: roleAvec(D, { heros: 'Khaimera', role: autre }, H('Grux')) }), autre); assert.equal(roleAvec(D, { heros: 'Khaimera' }, H('Muriel')), null);
  assert.equal(depuisLien(D, ['Khaimera', '-', '-', '-', ',,,,NIMPORTE']).role, null); assert.equal(depuisLien(D, ['Khaimera', '-', '-', '-', ',,,,OFFLANE']).role, 'OFFLANE');
});
test('compétences à monter : un ordre possible et expliqué, pour les 57 héros dans les 5 rôles', () => {
  for (const h of D.heros.values()) for (const role of Object.keys(ROLES)) {
    const o = ordreCompetences(h, role), qui = `${h.nom} ${role}`; assert.ok(o, qui); assert.equal(o.relevePourRole, role in h.ordre.roles, qui); assert.ok(h.ordre.roles[o.role], qui);
    assert.equal(o.suite.length, 18); assert.ok(o.suite.every(Boolean), qui); assert.ok(o.raison.length > 60, qui); assert.equal(o.aRevoir, false, qui);
    // Chaque niveau sert une seule fois, et la priorité est bien l'ordre d'arrivée au maximum.
    assert.deepEqual([...o.liste.flatMap((k) => k.niveaux), ...(o.ultime?.niveaux || [])].sort((a, b) => a - b), Array.from({ length: 18 }, (_, k) => k + 1), qui);
    assert.deepEqual(o.liste.map((k) => k.niveaux.at(-1)), o.liste.map((k) => k.niveaux.at(-1)).sort((a, b) => a - b), qui);
    if (h.id === 'Wukong') { assert.equal(o.ultime, null); assert.ok(o.liste.every((k) => k.niveaux.length === 6)); } else assert.deepEqual(o.ultime.niveaux, [6, 11, 16], qui);
  }
  const noms = (id, role) => ordreCompetences(H(id), role).liste.map((k) => k.comp.en);
  assert.deepEqual(noms('Khaimera', 'JUNGLE'), ['Unleash', 'Ambush', 'Invigorate']); assert.equal(noms('Riktor', 'SUPPORT')[0], 'Riplash'); assert.equal(noms('Riktor', 'JUNGLE')[0], 'Electrocute'); assert.equal(noms('Zinx', 'SUPPORT')[0], 'Infuse');
  assert.equal(prioriteDe('PASPPUPAPAUAASSUSS'), 'PAS'); assert.equal(ordreCompetences({ ordre: null }, 'JUNGLE'), null);
  // Une compétence change dans un patch : l'ordre passe « à revoir ». Un nouveau héros sans relevé n'en a pas.
  const jeu = structuredClone(src.jeu); jeu.heros.find((h) => h.id === 'Khaimera').competences[2].emp = 'change'; jeu.heros.push({ ...structuredClone(jeu.heros[0]), id: 'Nouveau', nom: 'Nouveau' });
  const E = fusionner({ ...src, jeu, corrections: {} }); assert.ok(ordreCompetences(E.heros.get('Khaimera'), 'JUNGLE').aRevoir); assert.equal(ordreCompetences(E.heros.get('Grux'), 'JUNGLE').aRevoir, false); assert.equal(E.heros.get('Nouveau').ordre, null);
});
test('compétences à monter : lecture d’une page de relevé', () => {
  const h = H('Khaimera'), S = { Q: 'Unleash', RMB: 'Ambush', E: 'Invigorate', R: 'Cull' };
  const build = (parties, o, noms = S) => `<div>Skill Upgrade Priorities</div><b>Q</b><i>50% WR</i><i>${parties} Matches</i><h3>Skill Order</h3><p>Most popular ability upgrade path</p><p>Hack</p><p>(Basic Attack)</p>${Object.entries(o).map(([t, l]) => `<p>${noms[t]} [${t}]</p>${l.map((n) => `<b>${n}</b>`).join('')}`).join('')}`;
  const A = { Q: [1, 4, 5, 7, 9], RMB: [2, 8, 10, 12, 13], E: [3, 14, 15, 17, 18], R: [6, 11, 16] }, B = { ...A, Q: A.RMB, RMB: A.Q }, troue = { ...A, E: [3, 14, 15, 17] };
  assert.deepEqual(lirePage(build('1,200', A), h), { suite: 'PASPPUPAPAUAASSUSS', total: 1200, autre: '' });
  assert.deepEqual(lirePage(build(40, A) + build(100, B) + build(60, A) + build(500, troue), h), { suite: 'PASPPUPAPAUAASSUSS', total: 200, autre: 'APS 50' }); // une suite incomplète ne compte pas
  assert.equal(lirePage(build(10, A), h), null); assert.throws(() => lirePage(build(90, A, { ...S, Q: 'Autre' }), h), /s'appelle/);
});
test('build : alertes attendues', () => {
  const a = (h, l) => alertes(D, H(h), null, l.map(I)).map((x) => x.genre);
  assert.ok(a('Khaimera', ['Alternata']).includes('stat')); // mana sur un héros sans mana
  assert.ok(a('Huntress', ['OblivionCrown']).includes('stat')); // Kira : aucune compétence n'utilise la puissance magique
  assert.ok(a('Murdock', ['OblivionCrown']).includes('conseil')); // Murdock : seulement ses pièges et son ultime, un peu
  assert.ok(a('Gideon', ['Imperator']).some((g) => g === 'stat' || g === 'conseil'));
  assert.deepEqual(a('DemonKing', ['TruesilverBracelet']), ['info']); // conseillé pour son effet, malgré le mana inutile
  assert.ok(a('Grux', ['TaintedBlade', 'TaintedGuard']).includes('doublon')); // deux anti-soins
  assert.ok(a('Grux', ['ThePerforator', 'Demolisher']).includes('erreur')); // refusé par le jeu
  assert.deepEqual(a('Grux', ['SkySplitter', 'Rapture']), []);
});
test('build : autres héros compatibles, et pas ceux qui ne peuvent rien en faire', () => {
  const o = autresHeros(D, H('Gideon'), ['OblivionCrown', 'Caustica', 'WraithLeggings'].map(I), 10);
  assert.ok(o.length >= 3); assert.ok(o.every((x) => x.raison.texte)); assert.ok(!o.some((x) => ['Murdock', 'Grux', 'Khaimera'].includes(x.heros.id)));
});
test('totaux : Eden et Legion convertissent la vitesse d’attaque, la limite ne les concerne pas', () => {
  const conv = [...D.heros.values()].filter((h) => totaux(h, 18, []).CONVERTIE).map((h) => h.nom).sort(); assert.deepEqual(conv, ['Eden', 'Legion']);
  assert.equal(totaux(H('Trooper'), 18, [I('Viper'), I('Deathstalker')]).DEPASSE, false); assert.equal(totaux(H('Khaimera'), 18, ['NuclearRounds', 'OnixianQuiver', 'Kingsbane', 'Spectra', 'BanditsToll', 'HereticsBlade'].map(I)).DEPASSE, true);
});
test('partage : le lien redonne le même build, un lien abîmé ne casse rien', () => {
  const b = { heros: 'Grux', blason: items.find((i) => i.genre === 'blason').id, items: ['SkySplitter', 'Rapture'], nom: 'Mon build / été 100 % <b>' };
  const rien = { role: null, augment: null, eternel: null, benedictions: [null, null] }, relire = (x) => depuisLien(D, versLien(x).replace('#/build/', '').split('/'));
  assert.deepEqual(relire(b), { ...b, ...rien }); assert.deepEqual(versLien({ ...b, ...rien }), versLien(b)); // un ancien build enregistré garde le même lien
  // Augment, Éternel et bénédictions : pour les 57 héros et leurs deux choix conseillés, avec ou sans nom de build.
  for (const h of D.heros.values()) for (const a of h.augments) for (const c of h.eternels) for (const nom of ['', 'Été / 2']) {
    for (const role of [null, ...Object.keys(ROLES).filter((r) => r !== h.roles[0])]) { const x = { heros: h.id, role, blason: null, items: [], nom, augment: a.id, eternel: c.eternel.id, benedictions: c.benedictions.map((k) => k.id) }; assert.deepEqual(relire(x), x); }
  }
  const partiel = { ...b, role: null, augment: null, eternel: 'Eternal_Vermis', benedictions: [null, D.eternels.find((e) => e.id === 'Eternal_Vermis').benedictions.find((k) => k.place === 2).id] }; assert.deepEqual(relire(partiel), partiel);
  // L'augment d'un autre héros, ou une bénédiction d'un autre Éternel, est ignoré.
  assert.deepEqual(relire({ ...b, augment: H('Khaimera').augments[0].id, eternel: 'Eternal_Vermis', benedictions: [D.eternels.find((e) => e.id === 'Eternal_Vesh').benedictions[0].id, null] }), { ...b, role: null, augment: null, eternel: 'Eternal_Vermis', benedictions: [null, null] });
  assert.equal(depuisLien(D, ['Inconnu']), null);
  assert.deepEqual(depuisLien(D, ['Grux', 'nimporte', 'Faux,SkySplitter,SkySplitter', '%E0%A4%A'])?.items, ['SkySplitter']);
});
test('totaux : cas simple recalculé à la main', () => {
  const t = totaux(H('Grux'), 1, [I('SkySplitter')]), b = H('Grux').base;
  assert.equal(t.PHYSIQUE, 35); assert.equal(t.VITESSE_ATT, b.VA[0] + 30); assert.equal(t.PV, b.PV[0]); assert.equal(t.PRIX, 3100);
});

const atouts = [...D.atouts.values()];
test('augments, Éternels et bénédictions : tout est là, rattaché au bon héros ou au bon Éternel', () => {
  assert.equal(D.eternels.length, 16); assert.ok(D.eternels.every((e) => [1, 2].every((p) => e.benedictions.filter((b) => b.place === p).length === 3)));
  for (const h of D.heros.values()) { assert.equal(h.augments.length, 3, h.nom); assert.equal(h.augments.filter((a) => a.conseille).length, 1, h.nom); assert.equal(h.eternels.length, 2, h.nom);
    for (const c of h.eternels) { assert.deepEqual(c.benedictions.map((b) => [b.eternel, b.place]), [[c.eternel, 1], [c.eternel, 2]]); assert.ok(c.eternel.heros.some((x) => x.heros === h)); } }
  assert.ok(atouts.every((a) => a.effet.length && a.traduit && !a.aRevoir && !a.aTraduire));
});
test('quiz des Éternels et des augments : une seule bonne réponse, aucun doublon, et la bonne', () => {
  for (const [sujet, S] of Object.entries(SUJETS)) { if (sujet === 'items') continue;
    for (const type of Object.keys(S.types)) {
      const s = creerSeance({ items: [...items, ...atouts], progres: progresVide(), types: [type], longueur: 0, genres: S.genres, alea }), vus = new Set();
      for (let k = 0; k < 260; k++) {
        const q = s.suivante(), a = D.atouts.get(q.id); assert.ok(S.genres.includes(a.genre)); vus.add(a.genre); assert.equal(q.type, type); assert.ok(typesPossibles(a).includes(type));
        const n = a.genre === 'augment' && type !== 'qui' ? 3 : 4; assert.equal(new Set(q.choix).size, n, `${q.id} ${type}`); assert.equal(q.choix.length, n);
        const x = a.heros[0]?.heros, juste = { effet: a.resume, quand: a.quand, nom: a.fr, qui: a.genre === 'augment' ? x.nom : a.genre === 'benediction' ? a.eternel.fr : null }[type]; if (juste) assert.equal(q.bonne, juste); assert.ok(q.choix.includes(q.bonne));
        if (a.genre === 'augment' && type !== 'qui') { const siens = x.augments.map((b) => ({ effet: b.resume, quand: b.quand, nom: b.fr })[type]); assert.deepEqual([...q.choix].sort(), [...siens].sort()); assert.ok(q.enonce.includes(x.nom)); }
        // Un dessin partagé ne suffit pas à reconnaître une bénédiction : la question donne toujours son nom ou son effet, jamais la réponse.
        if (a.genre === 'benediction') { assert.ok(q.indice); assert.notEqual(q.indice, q.bonne); }
        s.repondre(q, true);
      }
      assert.deepEqual([...vus].sort(), type === 'quand' && sujet === 'eternels' ? ['eternel'] : [...S.genres].sort());
    } }
});
test('quiz : refaire un ou deux ratés propose toujours assez de réponses', () => {
  const tous = [...items, ...atouts];
  for (const [ids, n] of [[['SkySplitter'], 4], [['SkySplitter', 'Rebirth'], 4], [['Eternal_Vermis'], 4], [['Blessing_Vermis_Brace'], 4]]) for (const type of ['effet', 'nom']) {
    const l = ids.map((id) => D.items.get(id) || D.atouts.get(id)), s = creerSeance({ items: l, tous, progres: progresVide(), types: [type], longueur: l.length, genres: l.map((i) => i.genre), alea });
    for (let q; (q = s.suivante()); s.repondre(q, true)) { assert.ok(ids.includes(q.id)); assert.equal(q.choix.length, n, `${q.id} ${type}`); }
  }
});
test('un augment ou un Éternel changé par un patch est « à revoir » et sort des questions sur son effet', () => {
  const jeu = structuredClone(src.jeu); jeu.eternels.find((e) => e.id === 'Eternal_Vermis').emp = 'autre'; jeu.heros.find((h) => h.id === 'Khaimera').augments[0].emp = 'autre';
  const E = fusionner({ ...src, jeu, corrections: { noms: { Eternal_Vermis: 'Le Ver' }, synergies: {} } }), v = E.atouts.get('Eternal_Vermis');
  assert.equal(v.aRevoir, true); assert.equal(v.fr, 'Le Ver'); assert.ok(v.cherche.includes('vermis')); assert.deepEqual(typesPossibles(v), ['nom']); assert.equal([...E.atouts.values()].filter((a) => a.aRevoir).length, 2);
});
