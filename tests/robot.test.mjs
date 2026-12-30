// Test du robot : part de la vraie réponse de pred.gg, puis simule des pannes et un patch dans un dossier temporaire.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chemin, lire } from '../scripts/commun.mjs';
import { telecharger, telechargerVersion } from '../scripts/source.mjs';
import { mettreAJour } from '../scripts/maj.mjs';
import { comparerNombres } from '../scripts/nombres.mjs';
import { fusionner } from '../js/fusion.js';

const FICHIERS = ['jeu', 'textes', 'synergies', 'lexique', 'corrections', 'nouveautes', 'atouts', 'roles', 'ordres'];
const dossier = () => { const d = mkdtempSync(join(tmpdir(), 'preditems-')); cpSync(chemin('data'), d, { recursive: true }); return d; };
const trace = (d) => Object.fromEntries(readdirSync(d).sort().map((f) => [f, createHash('sha256').update(readFileSync(join(d, f))).digest('hex')]));
const charger = (d) => fusionner(Object.fromEntries(FICHIERS.map((f) => [f, lire(join(d, `${f}.json`))])));
const muet = () => {};
let vrai; before(async () => { vrai = await telecharger(); });
const copie = () => structuredClone(vrai);

test('réponse vide, partielle ou en erreur : rien n’est écrit', async () => {
  const pannes = {
    'réponse nulle': () => null, 'objet vide': () => ({}), 'listes vides': () => ({ versions: [], items: [], heros: [] }),
    'items vides': () => ({ ...copie(), items: [] }), 'héros vides': () => ({ ...copie(), heros: [] }), 'moitié des items': () => ({ ...copie(), items: copie().items.slice(0, 140) }),
    'items sans données': () => ({ ...copie(), items: copie().items.map((i) => ({ ...i, data: null })) }),
    'stats effacées': () => { const c = copie(); for (const i of c.items) if (i.data) i.data.stats = []; return c; },
    'compétences effacées': () => { const c = copie(); for (const h of c.heros) if (h.data) h.data.abilities = []; return c; },
    'Éternels absents': () => ({ ...copie(), atouts: undefined }), 'Éternels vides': () => ({ ...copie(), atouts: [] }), 'moitié des Éternels': () => { const c = copie(); let k = 0; c.atouts = c.atouts.filter((a) => a.slot !== 'ETERNAL_1' || k++ % 2); return c; },
    'augments effacés': () => ({ ...copie(), atouts: copie().atouts.filter((a) => a.slot !== 'HERO_SPECIFIC_1') }), 'bénédictions détachées': () => { const c = copie(); for (const a of c.atouts) a.minorBlessings = []; return c; }, 'textes des augments vides': () => { const c = copie(); for (const a of c.atouts) a.description = ''; return c; },
    'site en panne': () => { throw new Error('pred.gg a répondu 503'); },
  };
  for (const [nom, source] of Object.entries(pannes)) {
    const d = dossier(), avant = trace(d);
    await assert.rejects(mettreAJour({ source: async () => source(), images: false, dossier: d, journal: muet }), Error, nom);
    assert.deepEqual(trace(d), avant, nom);
  }
});

test('même version : aucun fichier ne change', async () => {
  const d = dossier(), avant = trace(d);
  const r = await mettreAJour({ source: async () => copie(), images: false, dossier: d, journal: muet });
  assert.equal(r.change, false); assert.deepEqual(trace(d), avant);
});

test('patch simulé : chiffres à jour, textes « à revoir », corrections de l’admin gardées', async () => {
  const d = dossier();
  const admin = { noms: { SkySplitter: 'Fendeur de cieux' }, synergies: { Grux: { SkySplitter: { note: 2, comp: 'DoublePain', pourquoi: 'Correction écrite par l’admin.', avec: ['Rapture'] } } } };
  writeFileSync(join(d, 'corrections.json'), JSON.stringify(admin));
  const fixes = ['corrections.json', 'textes.json', 'synergies.json', 'lexique.json', 'atouts.json'], avant = trace(d), A = charger(d);

  const p = copie(), it = (n) => p.items.find((i) => i.data?.name === n).data, hero = (n) => p.heros.find((h) => h.data?.name === n).data;
  p.versions.push({ id: '99999', name: '1.20', releaseDate: '2027-01-20T00:00:00.000Z', patchType: 'MAJOR', patchNotesUrl: null });
  it('SkySplitter').totalPrice = 3333; it('SkySplitter').stats.find((s) => s.stat === 'PHYSICAL_POWER').value = 41; // chiffres seulement
  it('Rebirth').effects[0].text = 'You come back as a chicken.'; // effet réécrit
  hero('Serath').abilities[1].cooldown = [77, 66, 55, 44, 33]; // recharge seulement
  hero('Kwang').abilities[1].gameDescription += ' Now also heals.'; hero('Kwang').abilities[1].menuDescription += ' Now also heals.';
  p.items.push({ slug: 'nouvel-item', data: { ...structuredClone(it('SkySplitter')), name: 'NouvelItem', displayName: 'Brand New Item', buildsInto: [], blocks: [], blockedBy: [] } });
  p.items = p.items.filter((i) => i.data?.name !== 'WorldBreaker');
  const atout = (n) => p.atouts.find((a) => a.name === n); atout('Eternal_Vermis').description += ' Now also heals.'; atout('Perk_Khaimera_AmbushRange').description = 'Ambush Range is increased by 20%.';
  const neuve = { ...structuredClone(atout('Blessing_Vesh_Lich')), name: 'Blessing_Vesh_Neuve', displayName: 'Brand New Blessing' }; p.atouts.push(neuve); atout('Eternal_Vesh').minorBlessings.push({ name: neuve.name });
  p.atouts = p.atouts.filter((a) => a.name !== 'Blessing_Knell_Peal');

  await mettreAJour({ source: async () => p, version: telechargerVersion, images: false, dossier: d, journal: muet });
  const apres = trace(d), B = charger(d);
  assert.notEqual(apres['jeu.json'], avant['jeu.json']);
  for (const f of fixes) assert.equal(apres[f], avant[f], `${f} ne doit pas être touché`);

  assert.equal(B.version, '1.20'); assert.equal(B.items.get('SkySplitter').total, 3333); assert.equal(B.items.get('SkySplitter').stats.PHYSICAL_POWER, 41);
  assert.equal(B.items.get('SkySplitter').aRevoir, false, 'un simple changement de chiffre ne périme pas la description de l’effet');
  assert.equal(B.items.get('Rebirth').aRevoir, true); assert.equal(A.items.get('Rebirth').aRevoir, false);
  // Synergies : l'item changé et le héros changé sont marqués, le reste non.
  const syn = (D, h, i) => D.heros.get(h).items.find((s) => s.id === i);
  assert.equal(syn(B, 'Serath', 'SkySplitter').aRevoir, true); assert.equal(syn(B, 'Serath', 'Spectra').aRevoir, false);
  assert.ok(B.heros.get('Kwang').items.every((s) => s.aRevoir)); assert.ok(!A.heros.get('Kwang').items.some((s) => s.aRevoir));
  // Compétences : seule celle qui a changé est « à revoir » ; une recharge se met à jour toute seule.
  assert.deepEqual(B.heros.get('Kwang').competences.map((c) => c.aRevoir), hero('Kwang').abilities.map((_, k) => k === 1)); assert.ok([...A.heros.values()].every((h) => h.competences.every((c) => !c.aRevoir && c.effet.length)));
  const chute = B.heros.get('Serath').competences[1]; assert.deepEqual(chute.delai, [77, 66, 55, 44, 33]); assert.equal(chute.aRevoir, false);
  // Admin : nom et synergie corrigés toujours en place, et jamais « à revoir ».
  assert.equal(B.items.get('SkySplitter').fr, 'Fendeur de cieux');
  assert.equal(syn(B, 'Grux', 'SkySplitter').pourquoi, 'Correction écrite par l’admin.'); assert.equal(syn(B, 'Grux', 'SkySplitter').aRevoir, false);
  // Item ajouté : visible en anglais en attendant ; item retiré : disparaît partout sans rien casser.
  assert.equal(B.items.get('NouvelItem').fr, 'Brand New Item'); assert.equal(B.items.get('NouvelItem').aTraduire, true);
  assert.ok(!B.items.has('WorldBreaker')); assert.ok([...B.heros.values()].every((h) => h.items.every((s) => s.id !== 'WorldBreaker' && !s.avec.includes('WorldBreaker'))));
  // Nouveautés comparées à la dernière 1.19.
  assert.deepEqual([B.nouveautes.de, B.nouveautes.a], [vrai.versions.filter((v) => v.name && v.releaseDate).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)).at(-1).name, '1.20']);
  assert.deepEqual(B.nouveautes.ajoutes, ['NouvelItem']); assert.deepEqual(B.nouveautes.retires.map((r) => r.id), ['WorldBreaker']);
  // Augments et Éternels : seuls ceux qui ont changé sont « à revoir », avec le texte actuel du jeu ; le nouveau s'affiche en anglais, le retiré disparaît même des conseils.
  assert.deepEqual([...B.atouts.values()].filter((a) => a.aRevoir).map((a) => a.id).sort(), ['Eternal_Vermis', 'Perk_Khaimera_AmbushRange']); assert.match(B.atouts.get('Eternal_Vermis').texte, /Now also heals/);
  assert.equal(B.atouts.get('Blessing_Vesh_Neuve').fr, 'Brand New Blessing'); assert.equal(B.atouts.get('Blessing_Vesh_Neuve').aTraduire, true); assert.ok(!B.atouts.has('Blessing_Knell_Peal')); assert.ok([...B.heros.values()].every((h) => h.eternels.every((c) => c.benedictions.every((b) => b.id !== 'Blessing_Knell_Peal'))));
  assert.ok(B.nouveautes.atouts.ajoutes.includes('Blessing_Vesh_Neuve')); assert.ok(B.nouveautes.atouts.retires.some((r) => r.id === 'Blessing_Knell_Peal')); assert.match(B.nouveautes.atouts.modifies.find((x) => x.id === 'Perk_Khaimera_AmbushRange').apres, /20%/);
  const m = B.nouveautes.modifies.find((x) => x.id === 'SkySplitter'); assert.deepEqual([m.avant.prix, m.apres.prix], [A.items.get('SkySplitter').total, 3333]);
});

test('contrôle des chiffres : un chiffre faux, oublié ou inventé dans une compétence est repéré', () => {
  const en = 'Deals 60/85/110 (+7.5% puissance physique) damage over 1.5s. Level: 10/20/30/40/50/60/70/80.';
  assert.deepEqual(comparerNombres(en, 'Inflige 60/85/110 (+7,5 %) en 1,5 s, de 10 à 80 selon ton niveau.'), []);
  assert.deepEqual(comparerNombres(en, 'Inflige 60/85/100 (+7,5 %) en 1,5 s, de 10 à 80.'), ['manque 60/85/110', 'en trop 60/85/100']);
  assert.deepEqual(comparerNombres(en, 'Inflige 60/85/110 en 1,5 s, de 10 à 80, 3 fois.'), ['manque 7.5', 'en trop 3']);
  // « 6%/7%/8% » et « 6/7/8 % » sont la même liste ; une liste fausse ou incomplète reste refusée.
  assert.deepEqual(comparerNombres('Heals 6%/7%/8%.', 'Rend 6/7/8 %.'), []); assert.deepEqual(comparerNombres('Heals 6%/7%/8%.', 'Rend 6 %, 7 % puis 8 %.'), []);
  assert.ok(comparerNombres('Heals 6%/7%/8%.', 'Rend 6/7/9 %.').length); assert.deepEqual(comparerNombres('Heals 6%/7%/8%.', 'Rend 6 % à 8 %.'), ['manque 7']);
});

test('le contrôle en mode robot accepte les données actuelles', () => {
  const r = spawnSync(process.execPath, [chemin('scripts/controle.mjs'), '--robot'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
});
