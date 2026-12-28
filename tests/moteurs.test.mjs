// Tests des moteurs (sans navigateur) : quiz, filtres, corrections de l'admin, créateur de build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chemin, lire } from '../scripts/commun.mjs';
import { fusionner, filtrer, FILTRES_VIDES } from '../js/fusion.js';
import { creerSeance, progresVide, typesPossibles, TYPES, ECART_RATE, DELAIS } from '../js/quiz-moteur.js';
import { totaux, suggerer, alertes, autresHeros, ordreConseille, versLien, depuisLien, incompatibles } from '../js/conseils.js';

const src = Object.fromEntries(['jeu', 'textes', 'synergies', 'lexique', 'nouveautes'].map((f) => [f, lire(chemin(`data/${f}.json`))]));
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
  assert.deepEqual(depuisLien(D, versLien(b).replace('#/build/', '').split('/')), b);
  assert.equal(depuisLien(D, ['Inconnu']), null);
  assert.deepEqual(depuisLien(D, ['Grux', 'nimporte', 'Faux,SkySplitter,SkySplitter', '%E0%A4%A'])?.items, ['SkySplitter']);
});
test('totaux : cas simple recalculé à la main', () => {
  const t = totaux(H('Grux'), 1, [I('SkySplitter')]), b = H('Grux').base;
  assert.equal(t.PHYSIQUE, 35); assert.equal(t.VITESSE_ATT, b.VA[0] + 30); assert.equal(t.PV, b.PV[0]); assert.equal(t.PRIX, 3100);
});
