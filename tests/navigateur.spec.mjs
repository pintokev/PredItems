// Tests dans un vrai Chrome, en taille téléphone puis PC.
//   npm run test:navigateur                    sur le dossier site/
//   SITE=https://… npm run test:navigateur     sur le site en ligne
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { servir } from './serveur.mjs';
import { chemin, lire } from '../scripts/commun.mjs';

const EN_LIGNE = process.env.SITE;
const jeu = lire(chemin('data/jeu.json')), textes = lire(chemin('data/textes.json')), syn = lire(chemin('data/synergies.json')), at = lire(chemin('data/atouts.json')), roles = lire(chemin('data/roles.json')), ordres = lire(chemin('data/ordres.json'));
// Ce que l'app doit afficher pour un item ou une compétence, tiré des données et non de l'app.
const net = (t) => t.replace(/[\u00a0\u202f]/g, ' '), brut = (t) => net(t).replace(/\[\[(\w+)\]\]/g, (_, id) => textes[id].fr);
const effetItem = (id) => (parId.get(id).effets.some((e) => e.texte) ? (textes[id].effet || []) : []).map(brut), effetComp = (h, c) => syn[h].effets[c].t.map(brut);
const effetAt = (id) => at.atouts[id].effet.map(brut), bens = jeu.eternels.flatMap((e) => e.benedictions), imagesAtouts = [...jeu.eternels.map((e) => `img/eternels/${e.icone}.webp`), ...new Set([...bens, ...jeu.heros.flatMap((h) => h.augments)].map((a) => `img/atouts/${a.icone}.webp`))];
const fr = (id) => textes[id].fr, parId = new Map(jeu.items.map((i) => [i.id, i]));
let nav, local, URL_SITE;
before(async () => { nav = await chromium.launch({ channel: 'chrome' }); if (!EN_LIGNE) local = await servir(chemin('site')); URL_SITE = EN_LIGNE || local.url; console.log('Site testé :', URL_SITE); });
after(async () => { await nav?.close(); await local?.fermer(); });

const TAILLES = { telephone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, pc: { viewport: { width: 1366, height: 860 } } };
async function ouvrir(taille, options = {}) {
  const c = await nav.newContext({ ...TAILLES[taille], locale: 'fr-FR', serviceWorkers: options.sw ? 'allow' : 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage(); p.erreurs = []; const annulees = new Set();
  p.on('console', (m) => { if (m.type() === 'error') p.erreurs.push(m.text()); }); p.on('pageerror', (e) => p.erreurs.push(`exception : ${e.message}`)); p.on('requestfailed', (r) => {
    if (options.panne) return;
    // Changer de page pendant un chargement annule la demande (ERR_ABORTED) : ce n'est pas une panne, mais le fichier doit exister (vérifié à la fin). Tout autre échec compte.
    if (r.failure()?.errorText === 'net::ERR_ABORTED') annulees.add(r.url()); else p.erreurs.push(`échec : ${r.url()} ${r.failure()?.errorText}`);
  });
  p.aller = async (route) => { if (p.url().startsWith(URL_SITE)) await p.evaluate((r) => { location.hash = r; }, `#/${route}`); else await p.goto(`${URL_SITE}#/${route}`); await p.waitForSelector('html[data-pret]'); await p.waitForTimeout(60); };
  p.finir = async () => { for (const u of annulees) { const r = await c.request.get(u); if (!r.ok() || (await r.body()).length < 200) p.erreurs.push(`fichier absent : ${u} ${r.status()}`); } assert.deepEqual(p.erreurs, [], 'erreurs de console'); await c.close(); };
  p.sansDebord = async (ou) => { const [a, b] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); assert.ok(a <= b, `${ou} déborde : ${a} > ${b}`); await p.sansCode(ou); };
  // Aucun mot technique ne doit s'afficher à la place d'un texte.
  p.sansCode = async (ou) => { const m = (await p.evaluate(() => document.body.innerText)).match(/.{0,30}(?:\b(?:false|true|undefined|null|NaN)\b|\[object).{0,30}/); assert.equal(m?.[0], undefined, `${ou} affiche un mot technique`); };
  return p;
}
const reponseJuste = async (p) => {
  // Le test connaît la bonne réponse par les données, pas par l'app : il identifie l'item à son image.
  const icone = (await p.locator('.devine').getAttribute('src')).match(/items\/(.+)\.webp/)[1], enonce = await p.locator('.enonce').textContent(), choix = (await p.locator('#choix button').allTextContents());
  return { icone, enonce, choix, candidats: jeu.items.filter((i) => i.icone === icone) };
};

for (const taille of Object.keys(TAILLES)) describe(taille, () => {
  test('quiz : 4 types de questions en choix multiples, réponses exactes', async () => {
    const p = await ouvrir(taille); await p.aller('quiz');
    const noms = { "Son effet": /Que fait cet item/, "À qui il sert": /Quel profil/, "Quand l'acheter": /Dans quelle situation/, 'Son nom et ses stats': /Comment s'appelle|Quelles statistiques/ };
    for (const [type, motif] of Object.entries(noms)) {
      await p.aller('plus'); await p.aller('quiz');
      for (const autre of Object.keys(noms)) { const b = p.getByRole('button', { name: autre, exact: true }); const actif = await b.getAttribute('aria-pressed') === 'true'; if (actif !== (autre === type) && autre === type) await b.click(); }
      for (const autre of Object.keys(noms)) { const b = p.getByRole('button', { name: autre, exact: true }); if (autre !== type && await b.getAttribute('aria-pressed') === 'true') await b.click(); }
      await p.getByRole('radio', { name: 'Choix multiples' }).click(); await p.click('#commencer');
      for (let k = 0; k < 3; k++) {
        const { enonce, choix, candidats } = await reponseJuste(p); assert.match(enonce, motif); assert.equal(choix.length, 4);
        await p.locator('#choix button').nth(k).click();
        const juste = (await p.locator('#choix .juste').textContent()).replace(/\u00a0/g, ' ');
        const attendus = candidats.flatMap((i) => { const t = textes[i.id]; return [t.resume, t.quand, t.fr, i.en].filter(Boolean).map((x) => x.replace(/\[\[(\w+)\]\]/g, (_, id) => fr(id))); });
        if (type === 'Son effet' || type === "Quand l'acheter" || /appelle/.test(enonce)) assert.ok(attendus.includes(juste), `${juste} attendu dans ${attendus}`);
        assert.match(await p.locator('#mot').textContent(), /Bonne réponse|Raté/); assert.ok((await p.locator('.verdict p').count()) >= 3);
        await p.click('#suivant');
      }
      await p.getByRole('button', { name: 'Arrêter', exact: true }).click(); await p.getByRole('button', { name: 'Réglages' }).click();
    }
    await p.finir();
  });

  test('quiz : longueurs 10, 20, sans fin ; un item raté revient ; bilan', async () => {
    const p = await ouvrir(taille); await p.aller('quiz');
    for (const [nom, l] of [['10', 10], ['20', 20]]) {
      await p.getByRole('radio', { name: nom, exact: true }).click(); await p.click('#commencer');
      let revenus = 0; const rates = new Set();
      for (let k = 1; k <= l; k++) {
        assert.match(await p.locator('#compteur').textContent(), new RegExp(`Question ${k} sur ${l}`));
        const { icone } = await reponseJuste(p); if (await p.locator('.revient').count()) { revenus++; assert.ok(rates.has(icone)); }
        await p.locator('#choix button').first().click(); if ((await p.locator('#mot').textContent()) === 'Raté') rates.add(icone); await p.click('#suivant');
      }
      assert.match(await p.locator('#score').textContent(), new RegExp(`sur ${l}$`)); if (rates.size > 2) assert.ok(revenus > 0, 'aucun item raté revenu');
      for (const [id, t] of await p.locator('[data-rate]').evaluateAll((x) => x.map((e) => [e.dataset.rate, e.textContent]))) for (const e of effetItem(id)) assert.ok(net(t).includes(e), `bilan : effet de ${id} absent`); assert.ok(await p.locator('[data-rate]').count() >= rates.size); await p.getByRole('button', { name: 'Réglages' }).click();
    }
    await p.getByRole('radio', { name: 'Sans fin' }).click(); await p.click('#commencer');
    for (let k = 1; k <= 26; k++) { assert.equal(await p.locator('#compteur').textContent(), `Question ${k}`); await p.locator('#choix button').nth(k % 4).click(); await p.click('#suivant'); }
    await p.getByRole('button', { name: 'Arrêter', exact: true }).click(); assert.match(await p.locator('#score').textContent(), /sur 26$/);
    await p.reload(); await p.waitForSelector('#commencer'); assert.match(await p.locator('.quiz-accueil > p').textContent(), /à revoir aujourd'hui/); // progression gardée
    await p.finir();
  });

  test('quiz : cartes à retourner', async () => {
    const p = await ouvrir(taille); await p.aller('quiz'); await p.getByRole('radio', { name: 'Cartes à retourner' }).click(); await p.click('#commencer');
    for (let k = 0; k < 10; k++) {
      const icone = (await p.locator('.devine').getAttribute('src')).match(/items\/(.+)\.webp/)[1]; assert.equal(await p.locator('#reponse').count(), 0);
      await p.click('#retourner'); const nom = await p.locator('#reponse').textContent(); assert.ok(jeu.items.filter((i) => i.icone === icone).map((i) => fr(i.id)).includes(nom.replace(/\u00a0/g, ' ')), nom);
      await p.click(k % 3 ? '#su' : '#rate');
    }
    assert.match(await p.locator('#score').textContent(), /^6 sur 10$/); await p.finir();
  });

  test('quiz : fiche complète affichée dès la réponse, et retour d’une autre page sans perdre ni compter deux fois la question', async () => {
    const p = await ouvrir(taille);
    const attendu = (ids, vu) => ids.some((id) => (textes[id].effet || []).map((e) => net(e).replace(/\[\[(\w+)\]\]/g, (_, x) => fr(x))).join('') === net(vu));
    for (const mode of ['Cartes à retourner', 'Choix multiples']) {
      await p.aller('quiz'); await p.getByRole('radio', { name: mode }).click(); await p.getByRole('radio', { name: 'Finis seulement' }).click(); await p.click('#commencer');
      let ouverts = 0;
      for (let k = 1; k <= 6; k++) {
        assert.match(await p.locator('#compteur').textContent(), new RegExp(`Question ${k} sur 10`));
        const icone = (await p.locator('.devine').getAttribute('src')).match(/items\/(.+)\.webp/)[1], ids = jeu.items.filter((i) => i.icone === icone).map((i) => i.id);
        assert.equal(await p.locator('#fiche-quiz').count(), 0, 'la fiche ne doit pas dévoiler la réponse');
        if (mode === 'Choix multiples') await p.locator('#choix button').first().click(); else await p.click('#retourner');
        // Sans aucun autre geste, tout le contenu de la fiche de l'onglet Items doit être là.
        const f = p.locator('#fiche-quiz'), txt = net(await f.textContent());
        assert.ok(await f.isVisible()); for (const t of ['Statistiques', 'Effet complet', 'À qui il sert', "Quand l'acheter", 'Comparer avec un autre item']) assert.equal(txt.split(t).length, 2, `${t} : une fois`);
        assert.ok(ids.some((id) => [textes[id].resume, textes[id].qui, textes[id].quand].every((x) => txt.includes(brut(x)))), `textes absents pour ${ids}`);
        if (await f.locator('[data-effet]').count() && ids.some((id) => parId.get(id).effets.some((e) => e.texte))) assert.ok(attendu(ids, await f.locator('[data-effet]').textContent()), `effet inattendu pour ${ids}`);
        const nb = await f.locator('.synergie').count(); assert.ok(ids.some((id) => Object.values(syn).filter((x) => x.items.some((s) => s.id === id)).length === nb), `nombre de héros faux pour ${ids}`); await p.sansDebord('fiche du quiz'); ouverts++;
        if (mode === 'Choix multiples') { const [bas, haut] = await p.evaluate(() => [document.querySelector('.verdict-tete').getBoundingClientRect().bottom, document.querySelector('.colle .bouton').getBoundingClientRect().top]); assert.ok(bas <= haut + 1, `verdict caché sous le bouton : ${bas} > ${haut}`); }
        if (k === 3) {
          await p.getByRole('link', { name: 'Comparer avec un autre item' }).click(); await p.waitForSelector('.versus, h1:has-text("Comparer")'); await p.goBack(); await p.waitForSelector('#compteur');
          if (mode === 'Choix multiples') { assert.match(await p.locator('#compteur').textContent(), /Question 4 sur 10/); continue; }
          assert.match(await p.locator('#compteur').textContent(), /Question 3 sur 10/); assert.ok(await p.locator('#reponse').isVisible());
        }
        await p.click(mode === 'Choix multiples' ? '#suivant' : '#su');
      }
      assert.equal(ouverts, 6);
      await p.getByRole('button', { name: 'Arrêter', exact: true }).click(); assert.match(await p.locator('#score').textContent(), /sur 6$/); await p.getByRole('button', { name: 'Réglages' }).click();
    }
    await p.finir();
  });

  test('encyclopédie : recherche, filtres cumulés, fiche, retour', async () => {
    const p = await ouvrir(taille); await p.aller('items'); const ids = () => p.locator('#resultats [data-item]').evaluateAll((l) => l.map((e) => e.dataset.item));
    assert.equal((await ids()).length, jeu.items.length);
    // Au départ, tout est écrit dans la liste : nom, rareté, prix, statistiques, description, effet complet et quand l'acheter.
    const RARETES = { COMMON: 'Commun', UNCOMMON: 'Peu commun', RARE: 'Rare', EPIC: 'Épique', LEGENDARY: 'Légendaire' }, blocs = new Map((await p.locator('#resultats .bloc').evaluateAll((l) => l.map((e) => [e.dataset.item, e.textContent, e.scrollWidth <= e.clientWidth + 1])).then((l) => l.map(([id, t, tient]) => { assert.ok(tient, `${id} déborde`); return [id, net(t)]; }))));
    assert.equal(blocs.size, jeu.items.length); await p.sansDebord('blocs');
    for (const i of jeu.items) { const t = blocs.get(i.id), T = textes[i.id] || {}, voulus = [fr(i.id), RARETES[i.rarete], i.total ? `${net(i.total.toLocaleString('fr-FR'))} or` : 'gratuit', ...Object.values(i.stats).filter(Boolean).map((v) => `+${net(v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }))}`), ...effetItem(i.id), ...(T.resume ? [brut(T.resume)] : []), ...(T.quand ? [brut(T.quand)] : [])]; for (const v of voulus) assert.ok(t.includes(v), `${i.id} : « ${v} » absent du bloc`); }
    // Revenir d'une fiche ramène au même endroit.
    if (taille === 'telephone') { const a = p.locator('[data-item=Rebirth] a'), y = () => a.evaluate((e) => Math.round(e.getBoundingClientRect().top)); await a.scrollIntoViewIfNeeded(); await p.waitForTimeout(80); const avant = await y(); await a.click(); await p.waitForSelector('.fiche h1'); await p.goBack(); await p.waitForSelector('.bloc'); await p.waitForTimeout(120); assert.ok(Math.abs(await y() - avant) <= 2, `${avant} puis ${await y()}`); }
    // L'affichage court se choisit, et reste choisi.
    await p.locator('#affichage').getByRole('radio', { name: 'Court' }).click(); assert.equal(await p.locator('#resultats .bloc').count(), 0); await p.reload(); await p.waitForSelector('html[data-pret]'); assert.equal(await p.locator('#affichage [aria-checked=true]').textContent(), 'Court'); assert.equal((await ids()).length, jeu.items.length);
    // Sans filtre : les images seules. Dès qu'on filtre ou qu'on cherche : une ligne par item, avec sa courte description.
    const decrits = async () => { const l = await p.locator('#resultats [data-item]').evaluateAll((e) => e.map((x) => [x.dataset.item, x.querySelector('.sous')?.textContent || '', x.scrollWidth <= x.clientWidth + 1])); for (const [id, t, tient] of l) { assert.ok(tient, `${id} déborde`); if (textes[id]?.resume) assert.equal(net(t), brut(textes[id].resume)); else assert.match(t, /^(Composant simple|Item sans)/, id); } return l.length; };
    assert.equal(await p.locator('#resultats .sous').count(), 0);
    for (const [q, id] of [['renaissance', 'Rebirth'], ['rebirth', 'Rebirth'], ['egide', 'AegisOfAgawar'], ['Sky Splitter', 'SkySplitter']]) { await p.fill('#recherche', q); assert.ok((await ids()).includes(id), q); }
    await p.fill('#recherche', 'zzz'); assert.match(await p.locator('#resultats').textContent(), /Aucun item/); await p.fill('#recherche', '');
    await p.click('#filtres'); await p.locator('dialog').getByRole('button', { name: 'PV', exact: true }).click(); await p.locator('dialog').getByRole('button', { name: 'Armure physique', exact: true }).click(); await p.locator('dialog').getByRole('button', { name: 'Tank', exact: true }).click(); await p.locator('dialog').getByRole('button', { name: 'Épique', exact: true }).click(); await p.selectOption('#f-heros', 'Steel'); await p.click('#voir'); await p.waitForFunction(() => !document.querySelector('dialog'));
    const attendu = syn.Steel.items.map((s) => s.id).filter((id) => { const i = parId.get(id); return i.stats.HEALTH && i.stats.PHYSICAL_ARMOR && i.rarete === 'EPIC' && textes[id].pour.includes('TANK'); }).sort();
    assert.ok(attendu.length); assert.deepEqual((await ids()).sort(), attendu); assert.equal(await p.locator('.actifs button').count(), 5); assert.equal(await decrits(), attendu.length); await p.sansDebord('liste filtrée');
    for (let k = 0; k < 5; k++) await p.locator('.actifs button').first().click(); assert.equal((await ids()).length, jeu.items.length); assert.equal(await p.locator('#resultats .sous').count(), 0);
    // Ce que l'effet renforce : seul, puis à deux.
    const choisir = async (...noms) => { await p.click('#filtres'); for (const n of noms) await p.locator('dialog').getByRole('button', { name: n, exact: true }).click(); await p.sansDebord('filtres'); await p.click('#voir'); await p.waitForFunction(() => !document.querySelector('dialog')); }, avec = (...r) => jeu.items.filter((i) => { const l = textes[i.id]?.renforce || []; return r.every((x) => l.includes(x)) && (r.includes('BA') === r.includes('CP') || !(l.includes('BA') && l.includes('CP'))); }).map((i) => i.id).sort();
    for (const [nom, r, mini] of [['Attaques de base', 'BA', 40], ['Attaque après une compétence', 'AC', 7], ['Compétences', 'CP', 45], ['Compétence alternative', 'AL', 2], ['Ultime', 'UL', 9]]) { await choisir(nom); assert.deepEqual((await ids()).sort(), avec(r)); assert.ok((await ids()).length >= mini, nom); assert.equal(await p.locator('.actifs button').textContent(), nom); await p.locator('.actifs button').click(); assert.equal((await ids()).length, jeu.items.length); }
    // Ceux qui font les deux sont annoncés, et visibles d'un appui.
    await choisir('Attaques de base'); assert.match(net(await p.locator('#aussi').textContent()), /^6 autres renforcent aussi les compétences/); await p.sansDebord('filtre strict'); await p.locator('#aussi button').click(); assert.deepEqual((await ids()).sort(), avec('BA', 'CP')); assert.ok(await p.locator('#aussi').isHidden()); await p.locator('.actifs').getByRole('button', { name: /Attaques de base/ }).click(); assert.match(net(await p.locator('#aussi').textContent()), /^6 autres renforcent aussi les attaques de base/); await p.locator('.actifs button').click(); assert.ok(await p.locator('#aussi').isHidden());
    await choisir('Compétences', 'Ultime'); assert.deepEqual((await ids()).sort(), avec('CP', 'UL')); assert.ok(avec('CP', 'UL').includes('Elysia')); await p.click('#filtres'); await p.locator('dialog').getByRole('button', { name: 'Effacer' }).click(); await p.click('#voir'); await p.waitForFunction(() => !document.querySelector('dialog')); assert.equal((await ids()).length, jeu.items.length);
    await p.fill('#recherche', 'e'); assert.ok(await decrits() > 200); await p.sansDebord('recherche'); // presque tous les items, donc tous les textes longs
    await p.fill('#recherche', 'brise-ciel'); await p.locator('[data-item=SkySplitter]').click(); await p.waitForTimeout(150);
    const f = await p.locator('.fiche').textContent(); for (const t of ['Brise-ciel', 'Sky Splitter', '3 100', 'À qui il sert', "Quand l'acheter", 'Effet complet', 'Grux', 'Texte original']) assert.ok(f.replace(/[\u00a0\u202f]/g, ' ').includes(t), t);
    await p.locator('.fiche .terme').first().click(); assert.ok(await p.locator('dialog .terme-def').isVisible()); await p.keyboard.press('Escape');
    await p.sansDebord('fiche'); await p.finir();
  });

  // En parties qui peuvent tourner en même temps ; ensemble, elles voient tous les items et tous les héros.
  for (const n of [1, 2, 3, 4]) test(`toutes les fiches d’items, partie ${n} sur 4`, async () => {
    const lot = jeu.items.filter((_, k) => k % 4 === n - 1), p = await ouvrir(taille); assert.ok(lot.length >= Math.floor(jeu.items.length / 4) && lot.length > 50);
    for (const i of lot) { await p.aller(`items/${i.id}`); assert.equal((await p.locator('.fiche h1').textContent()).replace(/\u00a0/g, ' '), fr(i.id)); assert.equal(await p.locator('.fiche .nom-en').first().textContent().then((t) => t.replace(/\u00a0/g, ' ')), i.en);
      // Chaque héros qui en profite est cité avec l'effet complet de la compétence concernée.
      const vus = (await p.locator('#heros-item .synergie').allTextContents()).map(net), voulus = Object.entries(syn).flatMap(([h, s]) => s.items.filter((x) => x.id === i.id).map((x) => [h, x.comp]));
      assert.equal(vus.length, voulus.length, i.id); for (const [h, c] of voulus) assert.ok(vus.some((t) => effetComp(h, c).every((e) => t.includes(e))), `${i.id} : détail de ${h}/${c} absent`); }
    await p.finir();
  });

  test('tous les héros s’affichent, et toutes les images existent', async () => {
    const p = await ouvrir(taille);
    for (const h of jeu.heros) { await p.aller(`heros/${h.id}`); assert.equal(await p.locator('h1').textContent(), h.nom); assert.equal(await p.locator('[data-synergie]').count(), 10); await p.sansDebord(h.nom);
      const vues = await p.locator('[data-competence]').evaluateAll((l) => l.map((e) => [e.dataset.competence, e.textContent])); assert.deepEqual(vues.map((v) => v[0]), h.competences.map((c) => c.id));
      for (const [k, brutVu] of vues) {
        const vu = net(brutVu), c = h.competences.find((x) => x.id === k); for (const e of [syn[h.id].competences[k], ...effetComp(h.id, k)]) assert.ok(vu.includes(brut(e)), `${h.id}/${k} : « ${e} » absent`);
        // Recharge et coût : première et dernière valeur du jeu.
        if (c.touche !== 'PASSIVE') for (const l of [c.delai, c.cout]) if (l.some((v) => v > 0)) for (const v of [l[0], l.at(-1)]) assert.ok(vu.includes(String(v).replace('.', ',')), `${h.id}/${k} : ${v} absent`);
      }
      // Ses trois augments et ses deux Éternels, chacun avec tout son effet et ses bénédictions.
      assert.deepEqual((await p.locator('#augments-heros [data-atout]').evaluateAll((l) => l.map((e) => e.dataset.atout))).sort(), h.augments.map((a) => a.id).sort()); const zone = net(await p.locator('#augments-heros').textContent()); for (const a of h.augments) for (const e of [at.atouts[a.id].fr, a.en, ...effetAt(a.id), brut(at.atouts[a.id].quand)]) assert.ok(zone.includes(e), `${h.id} : « ${e} » absent`);
      const eter = (await p.locator('#eternels-heros [data-choix]').allTextContents()).map(net); assert.equal(eter.length, 2); at.heros[h.id].forEach((c, k) => { for (const e of [brut(c.pourquoi), ...effetAt(c.eternel), ...c.benedictions.flatMap((b) => [at.atouts[b].fr, ...effetAt(b)])]) assert.ok(eter[k].includes(e), `${h.id} : « ${e} » absent`); });
      for (const s of syn[h.id].items) { const vu = net(await p.locator(`[data-synergie="${s.id}"]`).textContent()); for (const e of effetItem(s.id)) assert.ok(vu.includes(e), `${h.id} : effet de ${s.id} absent`); }
      // 6 lignes pour tous, 2 de plus avec du mana, 1 de plus si la cadence de tir varie (Eden et Legion la convertissent).
      const fixe = h.competences.some((c) => /converts? 1% (bonus )?attack speed/i.test(c.texte)); assert.equal(await p.locator('#stats-heros tbody tr').count(), 6 + (h.base.MANA?.[0] ? 2 : 0) + (fixe ? 0 : 1), h.nom); }
    const ko = await p.evaluate(async (l) => { const r = []; await Promise.all(l.map((u) => new Promise((ok) => { const m = new Image(); m.onload = () => { if (!m.naturalWidth) r.push(u); ok(); }; m.onerror = () => { r.push(u); ok(); }; m.src = u; }))); return r; }, [...new Set([...imagesAtouts, ...jeu.items.map((i) => `img/items/${i.icone}.webp`), ...jeu.heros.flatMap((h) => [`img/heros/${h.icone}.webp`, ...h.competences.map((c) => `img/competences/${c.icone}.webp`)])])]);
    assert.deepEqual(ko, []); await p.finir();
  });

  test('comparaison, nouveautés du patch, lexique, menu', async () => {
    const p = await ouvrir(taille); await p.aller('items/Mutilator'); await p.getByRole('link', { name: 'Comparer avec un autre item' }).click(); await p.getByRole('button', { name: 'Choisir un item' }).click();
    await p.locator('dialog input').fill('infernum'); await p.click('dialog [data-choisir=Infernum]'); await p.waitForSelector('#comparaison');
    const t = (await p.locator('#comparaison').textContent()).replace(/[\u00a0\u202f]/g, ' '); assert.ok(t.includes('3 150') && t.includes('3 000') && t.includes('Omnivampirisme')); assert.match(p.url(), /comparer\/Mutilator\/Infernum$/);
    await p.aller('nouveautes'); const n = lire(chemin('data/nouveautes.json')); assert.equal(await p.locator('#ajoutes .synergie').count(), n.ajoutes.length); const nouv = net(await p.locator('#ajoutes').textContent()); for (const id of n.ajoutes) for (const e of effetItem(id)) assert.ok(nouv.includes(e), `nouveauté ${id}`); assert.equal(await p.locator('#modifies .synergie').count(), n.modifies.length); const modif = net(await p.locator('#modifies').textContent()); for (const m of n.modifies) for (const e of effetItem(m.id)) assert.ok(modif.includes(e), `modifié ${m.id}`); for (const [zone, ids] of [['#atouts-ajoutes', n.atouts.ajoutes], ['#atouts-modifies', n.atouts.modifies.map((m) => m.id)]]) { assert.deepEqual(await p.locator(`${zone} > [data-atout]`).evaluateAll((l) => l.map((e) => e.dataset.atout)), ids); const vu = net(await p.locator(zone).textContent()); for (const id of ids) for (const e of effetAt(id)) assert.ok(vu.includes(e), `${zone} ${id}`); } for (const r of n.atouts.retires) assert.ok(net(await p.locator('#atouts-patch').textContent()).includes(r.en)); await p.sansDebord('nouveautés');
    await p.aller('lexique'); assert.ok(await p.locator('.lexique dt').count() >= 50); await p.locator('input[type=search]').fill('haste'); assert.match(await p.locator('.lexique').textContent(), /Accélération/);
    for (const r of ['plus', 'a-propos', 'admin', 'builds', 'heros']) { await p.aller(r); await p.sansDebord(r); } await p.finir();
  });

  test('héros : recherche, rôle, page ; créateur de build complet', async () => {
    const p = await ouvrir(taille); await p.aller('heros'); await p.getByRole('button', { name: 'Jungle', exact: true }).click(); assert.equal(await p.locator('[data-heros]').count(), jeu.heros.filter((h) => h.roles.includes('JUNGLE')).length);
    await p.getByRole('button', { name: 'Tous', exact: true }).click(); await p.locator('input[type=search]').fill('grux'); await p.locator('[data-heros=Grux]').click(); await p.getByRole('link', { name: /Créer un build/ }).click(); await p.waitForSelector('#suggestions');
    // Suggestions expliquées, qui changent avec ce qui est déjà choisi.
    const s1 = await p.locator('[data-suggestion]').evaluateAll((l) => l.map((e) => e.dataset.suggestion)); assert.equal(await p.locator('#suggestions > [data-suggestion]').count(), 5); assert.ok(s1.length <= 7); assert.equal(new Set(s1).size, s1.length); for (const x of await p.locator('[data-suggestion] p:not(.haut):not(.comp):not(.chiffres)').allTextContents()) assert.ok(x.length > 20);
    for (const id of s1) { const t = net(await p.locator(`[data-suggestion=${id}]`).textContent()); for (const e of effetItem(id)) assert.ok(t.includes(e), `suggestion ${id} sans son effet`); } assert.equal(await p.locator('#competences-build [data-competence]').count(), 6);
    await p.locator(`[data-suggestion=${s1[0]}] button`).click(); const s2 = await p.locator('[data-suggestion]').evaluateAll((l) => l.map((e) => e.dataset.suggestion)); assert.ok(!s2.includes(s1[0]));
    await p.locator('.emplacement[data-place="0"]').click(); const menu = net(await p.locator('dialog').textContent()); for (const e of [...effetItem(s1[0]), brut(textes[s1[0]].quand)]) assert.ok(menu.includes(e), 'fiche absente du menu'); await p.locator('dialog').getByRole('button', { name: 'Fermer' }).click(); await p.waitForFunction(() => !document.querySelector('dialog'));
    // Ajout manuel, dont un item sans intérêt pour Grux et deux anti-soins : alertes.
    const ajouter = async (q, id) => { await p.locator('.emplacement:not(.blason)', { hasText: '+' }).first().click(); await p.locator('dialog input').fill(q); await p.click(`dialog [data-choisir=${id}]`); await p.waitForTimeout(80); };
    await ajouter('lame souillée', 'TaintedBlade'); await ajouter('garde souillée', 'TaintedGuard'); assert.ok(await p.locator('#alertes [data-genre=doublon]').count() >= 1);
    await ajouter('élysia', 'Elysia'); assert.match(await p.locator('#alertes').textContent(), /Élysia/);
    // Un item incompatible ne peut pas être choisi.
    await ajouter('perforateur', 'ThePerforator'); await p.locator('.emplacement:not(.blason)', { hasText: '+' }).first().click(); await p.locator('dialog input').fill('démolisseur'); assert.equal(await p.locator('dialog [data-choisir=Demolisher]').getAttribute('aria-disabled'), 'true'); assert.match(net(await p.locator('dialog [data-item=Demolisher]').textContent()), /Incompatible avec Le Perforateur/); await p.locator('dialog [data-choisir=Demolisher]').click({ force: true }); assert.equal(await p.locator('dialog').count(), 1); await p.locator('dialog').getByRole('button', { name: 'Fermer' }).click(); await p.waitForFunction(() => !document.querySelector('dialog'));
    // Ordre d'achat, retrait, blason, complétion.
    const ordre = () => p.locator('#achats b').allTextContents(); const o1 = await ordre(); await p.locator('#achats li').nth(1).getByRole('button', { name: /plus tôt/ }).click(); const o2 = await ordre(); assert.equal(o2[0], o1[1]);
    for (let k = 0; k < 5; k++) { await p.locator('.emplacement[data-place="0"]').click(); await p.locator('dialog').getByRole('button', { name: 'Retirer' }).click(); await p.waitForTimeout(60); } assert.equal(await p.locator('#achats').count(), 0);
    await p.locator('.emplacement.blason').click(); await p.locator('dialog [data-choisir]').first().click(); await p.click('#remplir'); assert.equal(await p.locator('#achats li').count(), 6); assert.equal(await p.locator('#alertes [data-genre=erreur], #alertes [data-genre=doublon], #alertes [data-genre=stat]').count(), 0);
    // Autres héros, avec le pourquoi.
    assert.ok(await p.locator('[data-autre]').count() >= 3); assert.match(await p.locator('[data-autre]').first().textContent(), /items/);
    // Totaux : changent avec le niveau.
    const pv = () => p.locator('[data-total=PV]').textContent(); const a = await pv(); await p.locator('#niveau').fill('1'); assert.notEqual(await pv(), a);
    // Sauvegarde, puis partage par lien ouvert sur un autre appareil.
    await p.fill('#nom-build', 'Mon Grux été'); await p.click('#enregistrer'); const lien = await p.evaluate(() => location.href); await p.aller('builds'); assert.match(await p.locator('[data-build]').textContent(), /Mon Grux été/);
    await p.reload(); await p.waitForSelector('[data-build]'); assert.equal(await p.locator('[data-build]').count(), 1);
    if (taille === 'pc') { await p.locator('[data-build] a.nom').click(); await p.click('#partager'); await p.waitForTimeout(100); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), lien); }
    const q = await ouvrir(taille); await q.goto(lien); await q.waitForSelector('#achats'); assert.equal(await q.locator('#achats li').count(), 6); assert.equal(await q.locator('#nom-build').inputValue(), 'Mon Grux été'); await q.sansDebord('build'); await q.finir();
    await p.aller('builds'); await p.getByRole('button', { name: 'Supprimer' }).click(); assert.equal(await p.locator('[data-build]').count(), 0); await p.getByRole('button', { name: 'Annuler' }).click(); assert.equal(await p.locator('[data-build]').count(), 1);
    await p.finir();
  });

  test('build en cours : ajouter, remplacer et retirer des items depuis la page des items', async () => {
    const p = await ouvrir(taille), fermee = () => p.waitForFunction(() => !document.querySelector('dialog')), bouton = (id) => p.locator(`#resultats [data-ajout=${id}]`), etat = async (id) => (await bouton(id).textContent());
    const barre = () => p.evaluate(() => [...document.querySelectorAll('#voir-build .case img')].map((m) => m.src.match(/items\/(.+)\.webp/)[1])), images = (...l) => l.map((id) => parId.get(id).icone), annuler = () => p.locator('.annonce').getByRole('button', { name: 'Annuler' }).click();
    await p.aller('items'); assert.ok(await p.locator('#barre-build').isHidden());
    // Le bouton est sur tous les items finis et les blasons finaux, et seulement là.
    const possibles = jeu.items.filter((i) => (i.type === 'CREST' ? !i.vers.length : i.rarete === 'EPIC' && !['ACTIVE', 'TRINKET'].includes(i.type))).map((i) => i.id).sort(); assert.deepEqual((await p.locator('#resultats [data-ajout]').evaluateAll((l) => l.map((e) => e.dataset.ajout))).sort(), possibles);
    // Premier ajout : on choisit le héros, et la barre apparaît.
    await bouton('Draconum').click(); await p.locator('dialog [data-heros=Khaimera]').click(); await fermee(); assert.ok(await p.locator('#barre-build').isVisible()); assert.deepEqual(await barre(), images('Draconum')); assert.equal(await etat('Draconum'), '✓ Ajouté');
    const joue = (id) => { const j = ordres.heros.Khaimera.joues.JUNGLE, [a, b] = j.items[id] || [j.blasons[id] || 0, 0], n = a + 0.6 * b; return n >= 50 ? 'très' : n >= 20 ? 'souvent' : n >= 10 ? 'parfois' : ''; };
    const conseils = Object.fromEntries(syn.Khaimera.items.map((s) => [s.id, `${{ 3: 'Excellent', 2: 'Bon', 1: 'Selon la partie' }[s.note]} sur Khaimera${joue(s.id) ? `, ${joue(s.id)} joué en jungle` : roles.JUNGLE.items[s.id] ? ', utile en jungle' : ''}`])), notes = await p.locator('#resultats [data-note-build]:not([hidden])').evaluateAll((l) => l.map((e) => [e.dataset.noteBuild, e.textContent]));
    assert.deepEqual(Object.fromEntries(notes.filter(([id]) => conseils[id])), conseils); const enPlus = notes.filter(([id]) => !conseils[id]); assert.ok(enPlus.length >= 2); for (const [id, t] of enPlus) { assert.equal(t, joue(id) ? `${joue(id).replace(/^./, (l) => l.toUpperCase())} joué en jungle sur Khaimera` : 'Utile en jungle'); assert.ok(joue(id) || roles.JUNGLE.items[id], id); } assert.ok(enPlus.some(([id, t]) => id === 'Terminus' && /^Très joué/.test(t)));
    // Incompatible : seulement à la place de l'autre, et ça s'annule.
    await bouton('ThePerforator').click(); assert.equal(await etat('Demolisher'), 'Remplacer'); await bouton('Demolisher').click(); assert.match(await p.locator('dialog').textContent(), /ne peut pas aller avec/); await p.getByRole('button', { name: 'Garder mon build' }).click(); await fermee(); assert.deepEqual(await barre(), images('Draconum', 'ThePerforator'));
    await bouton('Demolisher').click(); await p.click('#confirmer-remplacement'); await fermee(); assert.deepEqual(await barre(), images('Draconum', 'Demolisher')); await annuler(); assert.deepEqual(await barre(), images('Draconum', 'ThePerforator'));
    // Retirer d'un second appui, puis annuler.
    await bouton('ThePerforator').click(); assert.deepEqual(await barre(), images('Draconum')); assert.equal(await etat('ThePerforator'), 'Ajouter'); await annuler(); assert.equal(await etat('ThePerforator'), '✓ Ajouté'); await bouton('ThePerforator').click();
    // Build complet : on choisit lequel remplacer. Le blason a sa propre place.
    for (const id of ['Ashbringer', 'SkySplitter', 'Viper', 'Rebirth', 'Citadel']) await bouton(id).click(); assert.equal(await etat('Mutilator'), 'Remplacer'); await bouton('Mutilator').click(); assert.deepEqual(await p.locator('dialog [data-remplacer]').evaluateAll((l) => l.map((e) => e.dataset.remplacer)), ['Draconum', 'Ashbringer', 'SkySplitter', 'Viper', 'Rebirth', 'Citadel']); await p.sansDebord('remplacer'); await p.locator('dialog [data-remplacer=Viper]').click(); await fermee();
    await bouton('Judgement').click(); const final = ['Draconum', 'Ashbringer', 'SkySplitter', 'Mutilator', 'Rebirth', 'Citadel']; assert.deepEqual(await barre(), images('Judgement', ...final)); await p.sansDebord('barre du build');
    // La barre survit à une fermeture de l'app, se voit sans défiler, et la fiche d'un item a aussi son bouton.
    await p.reload(); await p.waitForSelector('#voir-build'); assert.deepEqual(await barre(), images('Judgement', ...final)); const boite = await p.locator('#barre-build').boundingBox(); assert.ok(boite.y > 0 && boite.y + boite.height <= TAILLES[taille].viewport.height + 1, `barre à ${boite.y}`);
    await p.aller('items/Citadel'); assert.equal(await p.locator('.fiche [data-ajout=Citadel]').textContent(), '✓ Ajouté au build'); await p.aller('items/ChampionCrest'); assert.equal(await p.locator('.fiche [data-ajout]').count(), 0);
    for (const l of ['-', 'Citadel', 'Citadel,Viper', 'Citadel,Viper,Rebirth']) for (const c of ['-', 'Judgement']) { const q = await ouvrir(taille); await q.aller(`build/Khaimera/${c}/${l}`); await q.sansDebord(`build ${c} ${l}`); await q.finir(); }
    // Il attend dans « Builds », s'ouvre, s'enregistre ; modifié ensuite depuis les items, il reste le même build.
    await p.aller('builds'); assert.equal(await p.locator('#en-cours').count(), 1); await p.getByRole('link', { name: 'Reprendre' }).click(); await p.waitForSelector('#achats'); assert.deepEqual(await p.locator('#achats b').allTextContents().then((l) => l.map(net)), final.map(fr)); await p.click('#enregistrer');
    await p.aller('items'); await bouton('Citadel').click(); await p.aller('builds'); assert.equal(await p.locator('#en-cours .mini img').count(), 5); assert.equal(await p.locator('[data-build] .mini img').count(), 6);
    await p.getByRole('link', { name: 'Reprendre' }).click(); await p.waitForSelector('#parcourir'); await p.click('#enregistrer'); await p.aller('builds'); assert.equal(await p.locator('#en-cours').count(), 0); assert.equal(await p.locator('[data-build]').count(), 1); assert.equal(await p.locator('[data-build] .mini img').count(), 5);
    // Cacher la barre, puis reprendre un build enregistré au moment d'ajouter.
    await p.aller('items'); await p.click('#changer-build'); await p.click('#ranger-build'); await fermee(); assert.ok(await p.locator('#barre-build').isHidden()); await bouton('Viper').click(); await p.locator('dialog [data-choix-build]').click(); await fermee(); assert.deepEqual(await barre(), images('Judgement', ...final.slice(0, 5), 'Viper'));
    // Commencer un autre build ne fait pas perdre des changements non enregistrés.
    await p.click('#changer-build'); await p.click('#commencer-build'); await p.locator('dialog [data-heros=Grux]').click(); await fermee(); assert.deepEqual(await barre(), []); await p.locator('.annonce').getByRole('button', { name: 'Le reprendre' }).click(); await p.waitForSelector('#achats'); assert.equal(await p.locator('#achats li').count(), 6);
    // Supprimer le build le retire aussi de la barre.
    await p.aller('builds'); await p.getByRole('button', { name: 'Supprimer' }).click(); assert.equal(await p.locator('#en-cours, [data-build]').count(), 0); await p.aller('items'); assert.ok(await p.locator('#barre-build').isHidden()); await p.finir();
  });

  test('build : le rôle change les conseils, s’enregistre et se partage', async () => {
    const p = await ouvrir(taille), choisi = () => p.locator('#role-build [aria-checked=true]').textContent(), role = async (nom) => { await p.locator('#role-build').getByRole('radio', { name: nom, exact: true }).click(); await p.waitForTimeout(60); };
    const nomsRoles = { JUNGLE: 'Jungle', OFFLANE: 'Offlane', MIDLANE: 'Mid', CARRY: 'Carry', SUPPORT: 'Support' }, proposes = () => p.locator('#suggestions [data-suggestion]').evaluateAll((l) => l.map((e) => e.dataset.suggestion));
    // Au départ, le rôle habituel du héros, et un lien inchangé.
    await p.aller('build/Khaimera'); assert.equal(await choisi(), 'Jungle'); assert.equal(await p.evaluate(() => location.hash), '#/build/Khaimera/-/-'); assert.doesNotMatch(await p.locator('#guide-role').textContent(), /d'habitude/);
    for (const [r, nom] of Object.entries(nomsRoles)) {
      await role(nom); assert.equal(await choisi(), nom); assert.ok(net(await p.locator('#guide-role').textContent()).includes(net(roles[r].texte).slice(1))); await p.sansDebord(`rôle ${nom}`);
      // Chaque raison affichée est celle du guide, sur le bon item, et seulement s'il est dans le guide de ce rôle.
      const vues = await p.locator('[data-suggestion]').evaluateAll((l) => l.map((e) => [e.dataset.suggestion, e.querySelector('.raison-role')?.textContent])); for (const [id, t] of vues) if (t) assert.ok(net(t).endsWith(net(roles[r].items[id].raison)), `${id} : ${t}`);
    }
    // Riktor : le support et la jungle ne proposent pas la même chose, et la complétion suit le rôle, blason compris.
    await p.aller('build/Riktor'); assert.equal(await choisi(), 'Support'); const support = await proposes(); assert.ok(support.filter((id) => roles.SUPPORT.items[id]).length >= 3); await role('Jungle'); assert.notDeepEqual(await proposes(), support);
    await role('Support'); await p.click('#remplir'); assert.equal(await p.locator('#achats li').count(), 6); const solstones = Object.keys(roles.SUPPORT.items).filter((id) => roles.SUPPORT.items[id].force === 3).map((id) => parId.get(id).icone);
    const blason = await p.evaluate(() => document.querySelector('.emplacement.blason img').src.match(/items\/(.+)\.webp/)[1]); assert.ok(solstones.includes(blason), blason);
    await role('Jungle'); assert.match(await p.locator('#vue').textContent(), /sert surtout en support/);
    // Enregistré, partagé, relu ; le rôle suit le héros choisi par le filtre.
    await p.click('#enregistrer'); const lien = await p.evaluate(() => location.href); assert.match(lien, /,JUNGLE$/); await p.aller('builds'); assert.equal(await p.locator('[data-build] .badge-role').textContent(), 'Jungle');
    // Un badge par build, avec le rôle choisi, y compris dans la fenêtre pour changer de build.
    await p.aller('build/Riktor'); await role('Support'); await p.locator('#suggestions button').first().click(); await p.click('#enregistrer'); await p.aller('builds'); assert.deepEqual((await p.locator('[data-build] .badge-role').allTextContents()).sort(), ['Jungle', 'Support']); await p.sansDebord('mes builds');
    await p.aller('items'); await p.click('#changer-build'); assert.deepEqual((await p.locator('dialog .badge-role').allTextContents()).sort(), ['Jungle', 'Support']); await p.locator('dialog').getByRole('button', { name: 'Fermer' }).click();
    await p.aller('builds'); await p.locator('[data-build]', { has: p.locator('[data-role=SUPPORT]') }).getByRole('button', { name: 'Supprimer' }).click(); await p.reload(); await p.locator('[data-build] a.nom').click(); await p.waitForSelector('#role-build button'); assert.equal(await choisi(), 'Jungle');
    const q = await ouvrir(taille); await q.goto(lien); await q.waitForSelector('#role-build button'); assert.equal(await q.locator('#role-build [aria-checked=true]').textContent(), 'Jungle'); await q.finir();
    await p.aller('builds'); await p.click('#nouveau-build'); await p.locator('dialog').getByRole('button', { name: 'Offlane', exact: true }).click(); assert.deepEqual((await p.locator('dialog [data-heros]').evaluateAll((l) => l.map((e) => e.dataset.heros))).sort(), jeu.heros.filter((x) => x.roles.includes('OFFLANE')).map((x) => x.id).sort()); await p.sansDebord('choix du héros');
    const autre = jeu.heros.find((x) => x.roles.includes('OFFLANE') && x.roles[0] !== 'OFFLANE'); await p.locator(`dialog [data-heros=${autre.id}]`).click(); await p.waitForSelector('#role-build button'); assert.equal(await p.locator('h1').textContent(), autre.nom); assert.equal(await choisi(), 'Offlane'); await p.finir();
  });

  test('build : le « + » montre tout ce que fait chaque item, avec les filtres de la page des items', async () => {
    const p = await ouvrir(taille), finis = jeu.items.filter((i) => i.type !== 'CREST' && i.rarete === 'EPIC' && !['ACTIVE', 'TRINKET'].includes(i.type)).map((i) => i.id).sort(), ids = (s = 'dialog [data-choisir]') => p.locator(s).evaluateAll((l) => l.map((e) => e.dataset.choisir));
    const fermee = (n = 0) => p.waitForFunction((k) => document.querySelectorAll('dialog').length === k, n), plus = () => p.locator('.emplacement:not(.blason)', { hasText: '+' }).first().click();
    await p.aller('build/TwinBlast'); await plus(); await p.sansDebord('choix d’un item');
    // Tous les items finis, une seule fois chacun, avec leur effet complet et le moment où les acheter.
    const tous = await ids(); assert.deepEqual([...tous].sort(), finis); const textesVus = Object.fromEntries(await p.locator('dialog [data-item]').evaluateAll((l) => l.map((e) => [e.dataset.item, e.textContent])));
    for (const id of finis) { const t = net(textesVus[id]); for (const e of [fr(id), brut(textes[id].quand), ...effetItem(id)]) assert.ok(t.includes(e), `${id} : « ${e} » absent`); }
    // Les conseillés d'abord, avec le pourquoi pour ce héros et pour son rôle.
    const conseilles = await ids('dialog [data-conseilles] [data-choisir]'); assert.equal(conseilles.length, 8); assert.deepEqual(tous.slice(0, 8), conseilles);
    for (const s of syn.TwinBlast.items) assert.ok(net(textesVus[s.id]).includes(brut(s.pourquoi)), `${s.id} : pourquoi absent`); assert.ok(net(textesVus.Imperator).includes(net(roles.CARRY.items.Imperator.raison)));
    // Filtrer : seuls les bons restent, l'étiquette le rappelle, et le type d'item n'est pas proposé.
    await p.click('dialog [data-filtres]'); assert.equal(await p.locator('dialog .filtres').getByRole('group', { name: 'Type', exact: true }).count(), 0); await p.locator('.filtres').getByRole('button', { name: 'Attaques de base', exact: true }).click(); await p.locator('.filtres').getByRole('button', { name: 'Chance de coup critique', exact: true }).click(); await p.sansDebord('filtres du choix');
    const attendus = finis.filter((id) => (textes[id].renforce || []).includes('BA') && !(textes[id].renforce || []).includes('CP') && parId.get(id).stats.CRITICAL_CHANCE).sort(); assert.ok(attendus.length > 3); assert.match(await p.locator('#voir').textContent(), new RegExp(`Voir ${attendus.length} item`));
    await p.click('#voir'); await fermee(1); assert.deepEqual((await ids()).sort(), attendus); assert.match(await p.locator('dialog [data-filtres]').textContent(), /\(2\)/); assert.equal(await p.locator('dialog .actifs button').count(), 2); await p.sansDebord('choix filtré');
    // Choisir un item le met dans le build ; les filtres restent pour le suivant, et sur la page des items.
    const premier = (await ids())[0]; await p.click(`dialog [data-choisir=${premier}]`); await fermee(); assert.match(net(await p.locator('#achats').textContent()), new RegExp(fr(premier).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); await plus(); assert.equal(await p.locator('dialog .actifs button').count(), 2);
    assert.equal(await p.locator(`dialog [data-choisir=${premier}]`).getAttribute('aria-disabled'), 'true'); assert.match(await p.locator(`dialog [data-item=${premier}]`).textContent(), /Déjà dans le build/);
    await p.locator('dialog .actifs button').first().click(); await p.locator('dialog .actifs button').first().click(); assert.deepEqual((await ids()).sort(), finis);
    // Affichage court, recherche sans résultat, puis blason.
    await p.locator('dialog').getByRole('radio', { name: 'Court' }).click(); assert.equal(await p.locator('dialog .bloc').count(), 0); assert.equal(await p.locator('dialog .tuile').count(), finis.length); await p.locator('dialog').getByRole('radio', { name: 'Détaillé' }).click(); await p.locator('dialog input').fill('zzzz'); await p.locator('dialog').getByRole('button', { name: 'Tout effacer' }).click(); assert.equal((await ids()).length, finis.length);
    await p.locator('dialog').getByRole('button', { name: 'Fermer' }).click(); await fermee(); await p.locator('.emplacement.blason').click(); const blasons = jeu.items.filter((i) => i.type === 'CREST' && !i.vers.length); assert.deepEqual((await ids()).sort(), blasons.map((i) => i.id).sort()); for (const i of blasons) { const t = net(await p.locator(`dialog [data-item=${i.id}]`).textContent()); for (const e of effetItem(i.id)) assert.ok(t.includes(e), i.id); }
    await p.click('dialog [data-filtres]'); assert.equal(await p.locator('.filtres').getByRole('group', { name: 'Prix' }).count(), 0); await p.click('#voir'); await fermee(1); const b = (await ids())[0]; await p.click(`dialog [data-choisir=${b}]`); await fermee(); assert.equal(await p.locator('.emplacement.blason img').count(), 1);
    // Un filtre posé sur la page des items s'applique aussi ici.
    await p.aller('items'); await p.click('#filtres'); await p.locator('.filtres').getByRole('button', { name: 'Chance de coup critique', exact: true }).click(); await p.click('#voir'); await fermee(); await p.aller('build/TwinBlast'); await plus(); assert.equal(await p.locator('dialog .actifs button').count(), 1); assert.deepEqual((await ids()).sort(), finis.filter((id) => parId.get(id).stats.CRITICAL_CHANCE).sort()); await p.finir();
  });

  test('page d’un héros : les items changent avec le rôle, et on dit d’où ça vient', async () => {
    const p = await ouvrir(taille), vus = () => p.locator('#items-role > div').evaluateAll((l) => l.map((e) => e.dataset.synergie || e.dataset.joue)), role = (nom) => p.locator('#items-heros').getByRole('radio', { name: nom, exact: true }).click(), texte = async (s) => net(await p.locator(s).textContent());
    await p.aller('heros/TwinBlast'); assert.equal(await p.locator('#items-heros [aria-checked=true]').textContent(), 'Carry'); const carry = await vus(); assert.equal(carry.length, 8); assert.match(await texte('#source-role'), /vient de 631 parties de TwinBlast en carry/); await p.sansDebord('items en carry');
    for (const [id, [debut]] of Object.entries(ordres.heros.TwinBlast.joues.CARRY.items)) if (debut >= 50) { assert.ok(carry.includes(id), id); const t = await texte(`#items-role [data-synergie=${id}], #items-role [data-joue=${id}]`); assert.match(t, /Très joué en carry sur TwinBlast\./); for (const e of effetItem(id)) assert.ok(t.includes(e), `${id} : effet absent`); }
    await role('Mid'); const mid = await vus(); assert.ok(mid.filter((id) => carry.includes(id)).length <= 5); assert.match(await texte('#source-role'), /Trop peu de parties de TwinBlast au mid.*Skylar et Wraith/); await p.sansDebord('items au mid');
    assert.equal(await p.locator('#items-heros [data-synergie]').count(), 10); // ses dix items conseillés restent tous là
    // Le build commencé d'ici garde le rôle, et propose la même chose, avec le blason des joueurs.
    await p.getByRole('link', { name: /Créer un build/ }).click(); await p.waitForSelector('#role-build button'); assert.equal(await p.locator('#role-build [aria-checked=true]').textContent(), 'Mid'); assert.match(await texte('#guide-role'), /Trop peu de parties/);
    await p.locator('#role-build').getByRole('radio', { name: 'Carry', exact: true }).click(); assert.match(await texte('#suggestions'), /Très joué en carry sur TwinBlast\./); await p.locator('.emplacement:not(.blason)').first().click(); const choix = await p.locator('dialog [data-conseilles] [data-choisir]').evaluateAll((l) => l.map((e) => e.dataset.choisir)); assert.ok(choix.filter((id) => carry.includes(id)).length >= 6); assert.match(await texte('dialog [data-item=Vanquisher]'), /Très joué en carry sur TwinBlast/);
    await p.locator('dialog').getByRole('button', { name: 'Fermer' }).click(); await p.locator('.emplacement.blason').click(); const joues = ordres.heros.TwinBlast.joues.CARRY.blasons; assert.equal(await p.locator('dialog [data-choisir]').first().getAttribute('data-choisir'), Object.keys(joues)[0]); await p.finir();
  });

  test('compétences à monter : page de chaque héros et build, selon le rôle', async () => {
    const p = await ouvrir(taille), lettre = { PRIMARY: 'P', SECONDARY: 'S', ALTERNATE: 'A', ULTIMATE: 'U' };
    // La suite affichée, relue à partir des images, doit être celle du relevé.
    const suites = () => p.locator('.niveaux-comp').evaluateAll((l) => l.map((o) => [...o.querySelectorAll('li')].map((e) => [e.dataset.niveau, e.querySelector('img').src.match(/competences\/(.+)\.webp/)[1]])));
    const relire = (h, s) => s.map(([n, icone], k) => { assert.equal(n, String(k + 1)); return lettre[h.competences.find((c) => c.icone === icone && lettre[c.touche]).touche]; }).join('');
    for (const h of jeu.heros) {
      const o = ordres.heros[h.id], l = Object.entries(o.roles); await p.aller(`heros/${h.id}`); const vues = (await suites()).map((s) => relire(h, s)), attendues = new Set(l.map(([, r]) => r.suite));
      assert.equal(vues.length, Object.keys(o.raisons).length, h.id); for (const v of vues) assert.ok(attendues.has(v), `${h.id} ${v}`); const texte = net(await p.locator('#monter-heros').textContent()); for (const r of Object.values(o.raisons)) assert.ok(texte.includes(net(r)), `${h.id} : raison absente`);
      await p.sansCode(h.id);
    }
    await p.aller('heros/Riktor'); await p.sansDebord('ordre de Riktor'); assert.deepEqual(await p.locator('#monter-heros h3').allTextContents(), ['En support', 'En jungle et en offlane']);
    // Dans un build, l'ordre suit le rôle ; le rappel en haut mène au détail.
    await p.aller('build/Riktor'); const role = async (nom) => { await p.locator('#role-build').getByRole('radio', { name: nom, exact: true }).click(); await p.waitForTimeout(60); }, H = jeu.heros.find((x) => x.id === 'Riktor');
    assert.equal(relire(H, (await suites())[0]), ordres.heros.Riktor.roles.SUPPORT.suite); assert.match(await p.locator('.rappel-ordre').textContent(), /Riplash/); await role('Jungle'); assert.equal(relire(H, (await suites())[0]), ordres.heros.Riktor.roles.JUNGLE.suite); assert.match(await p.locator('.rappel-ordre').textContent(), /Electrocute/);
    await role('Carry'); assert.match(net(await p.locator('#monter-build').textContent()), /Pas de relevé pour Riktor en carry/); await p.sansDebord('ordre dans un build');
    await p.click('.rappel-ordre'); await p.waitForFunction(() => { const t = document.querySelector('#monter-build h2').getBoundingClientRect(), s = document.querySelector('.emplacements').getBoundingClientRect(); return t.top >= Math.max(0, s.bottom) && t.top < innerHeight * 0.6; }, null, { timeout: 5000 });
    await p.aller('build/Wukong'); assert.match(net(await p.locator('#monter-build').textContent()), /L'ultime de Wukong ne se monte pas/); await p.aller('build/Swiftpaw'); assert.match(net(await p.locator('#monter-build').textContent()), /idée tirée de ses compétences/); await p.finir();
  });

  test('Éternels et augments : pages complètes, recherche, liens', async () => {
    const p = await ouvrir(taille); await p.aller('items'); await p.locator('.rayons').getByRole('link', { name: 'Éternels' }).click(); await p.waitForSelector('[data-famille]');
    assert.equal(await p.locator('.eternel').count(), 16); assert.equal(await p.locator('[data-famille]').count(), new Set(jeu.eternels.map((e) => e.famille)).size); const liste = net(await p.locator('#vue').textContent()); for (const e of jeu.eternels) for (const t of effetAt(e.id)) assert.ok(liste.includes(t), `${e.id} : effet absent de la liste`); await p.sansDebord('éternels');
    // Dans la liste, chaque Éternel montre ses six bénédictions, rangées par choix, avec tout leur effet.
    for (const e of jeu.eternels) for (const n of [1, 2]) { const L = p.locator(`.eternel[data-atout=${e.id}] [data-place="${n}"] [data-atout]`), siennes = e.benedictions.filter((b) => b.place === n), vus = (await L.allTextContents()).map(net); assert.equal(siennes.length, 3); assert.deepEqual(await L.evaluateAll((l) => l.map((x) => x.dataset.atout)), siennes.map((b) => b.id)); siennes.forEach((b, k) => { for (const t of [at.atouts[b.id].fr, b.en, ...effetAt(b.id)]) assert.ok(vus[k].includes(t), `${b.id} : « ${t} » absent de la liste`); }); }
    for (const e of jeu.eternels) {
      await p.aller(`eternels/${e.id.replace('Eternal_', '')}`); assert.equal(await p.locator('h1').textContent(), at.atouts[e.id].fr); const vu = net(await p.locator('#vue').textContent());
      for (const t of [e.famille, brut(at.atouts[e.id].resume), brut(at.atouts[e.id].qui), brut(at.atouts[e.id].quand), ...effetAt(e.id)]) assert.ok(vu.includes(t), `${e.id} : « ${t} » absent`);
      for (const n of [1, 2]) { const siennes = e.benedictions.filter((b) => b.place === n); assert.deepEqual(await p.locator(`[data-place="${n}"] > [data-atout]`).evaluateAll((l) => l.map((x) => x.dataset.atout)), siennes.map((b) => b.id)); for (const b of siennes) { const l = net(await p.locator(`[data-atout="${b.id}"]`).textContent()); for (const t of [at.atouts[b.id].fr, b.en, ...effetAt(b.id)]) assert.ok(l.includes(t), `${b.id} : « ${t} » absent`); } }
      const conseils = Object.entries(at.heros).flatMap(([h, l]) => l.filter((c) => c.eternel === e.id).map((c) => brut(c.pourquoi))); assert.equal(await p.locator('#heros-eternel > .synergie').count(), conseils.length); for (const t of conseils) assert.ok(vu.includes(t)); await p.sansDebord(e.id);
    }
    await p.aller('eternels/Inconnu'); assert.match(await p.locator('#vue').textContent(), /n'existe pas/);
    await p.aller('augments'); assert.equal(await p.locator('[data-atout]').count(), jeu.heros.length * 3); await p.sansDebord('augments'); await p.locator('input[type=search]').fill('khaimera'); assert.equal(await p.locator('[data-atout]').count(), 3); await p.locator('input[type=search]').fill('feral ambush'); assert.deepEqual(await p.locator('[data-atout]').evaluateAll((l) => l.map((e) => e.dataset.atout)), ['Perk_Khaimera_AmbushRange']); await p.locator('input[type=search]').fill('zzzz'); assert.match(await p.locator('#liste-augments').textContent(), /Aucun augment/);
    // Depuis la recherche des items, puis lien direct vers la bonne partie de la page du héros.
    await p.aller('items'); await p.fill('#recherche', 'vermis'); assert.ok(await p.locator('#ailleurs [data-atout=Eternal_Vermis]').count()); await p.fill('#recherche', ''); assert.equal(await p.locator('#ailleurs [data-atout]').count(), 0);
    await p.aller('heros/Kwang/eternels'); await p.waitForTimeout(150); const y = await p.locator('#eternels-heros').evaluate((e) => e.getBoundingClientRect().top); assert.ok(y > -5 && y < 500, `partie Éternels à ${y}`); await p.finir();
  });

  test('build : augment, Éternel et bénédictions, enregistrés et partagés', async () => {
    const p = await ouvrir(taille); await p.aller('build/Khaimera'); const choisi = at.heros.Khaimera[0], fermee = () => p.waitForFunction(() => !document.querySelector('dialog'));
    await p.click('#slot-augment'); assert.equal(await p.locator('dialog [data-atout]').count(), 3); await p.locator('dialog [data-atout=Perk_Khaimera_JungleInvasion] button').click(); await fermee(); assert.match(await p.locator('#slot-augment').textContent(), new RegExp(at.atouts.Perk_Khaimera_JungleInvasion.fr));
    await p.click('#slot-eternel'); assert.equal(await p.locator('dialog [data-choix]').count(), 2); await p.locator(`dialog [data-choix=${choisi.eternel}] button`).click(); await fermee();
    let vu = net(await p.locator('#atouts-build').textContent()); for (const id of ['Perk_Khaimera_JungleInvasion', choisi.eternel, ...choisi.benedictions]) for (const t of effetAt(id)) assert.ok(vu.includes(t), `${id} : « ${t} » absent`); assert.ok(vu.includes(brut(choisi.pourquoi)));
    // Un autre Éternel : ses bénédictions sont à choisir une par une.
    await p.click('#changer-eternel'); await p.sansDebord('choix d’un Éternel'); const fenetre = net(await p.locator('dialog > .feuille-corps > section').last().textContent()); for (const e of jeu.eternels) for (const b of e.benedictions) for (const t of effetAt(b.id)) assert.ok(fenetre.includes(t), `${b.id} : effet absent du choix`);
    await p.locator('dialog > .feuille-corps > section').last().locator('[data-atout=Eternal_Pilow] button').click(); await fermee(); const pil = jeu.eternels.find((e) => e.id === 'Eternal_Pilow'), prises = [];
    for (const n of [1, 2]) { await p.click(`#benediction-${n}`); assert.deepEqual(await p.locator('dialog [data-atout]').evaluateAll((l) => l.map((e) => e.dataset.atout)), pil.benedictions.filter((b) => b.place === n).map((b) => b.id)); const b = pil.benedictions.filter((k) => k.place === n)[1]; prises.push(b.id); await p.locator(`dialog [data-atout=${b.id}] button`).click(); await fermee(); }
    vu = net(await p.locator('#atouts-build').textContent()); for (const id of ['Eternal_Pilow', ...prises]) for (const t of effetAt(id)) assert.ok(vu.includes(t), `${id} absent`); await p.sansDebord('build avec Éternel');
    await p.click('#enregistrer'); const lien = await p.evaluate(() => location.href), attendu = `/JungleInvasion,Pilow,${prises.map((x) => x.split('_').at(-1)).join(',')}`; assert.ok(lien.endsWith(attendu), lien);
    await p.aller('builds'); assert.match(await p.locator('[data-build]').textContent(), /Pilow/); await p.reload(); await p.locator('[data-build] a.nom').click(); await p.waitForSelector('#changer-eternel'); assert.equal(await p.evaluate(() => location.href), lien);
    const q = await ouvrir(taille); await q.goto(lien); await q.waitForSelector('#changer-eternel'); assert.match(await q.locator('#slot-eternel').textContent(), /Pilow/); await q.finir();
    // Changer de héros garde l'Éternel, pas l'augment ; un ancien lien s'ouvre toujours ; la complétion remplit tout.
    await p.locator('.build-tete button').click(); await p.locator('dialog [data-heros=Grux]').click(); await p.waitForFunction(() => document.querySelector('h1')?.textContent === 'Grux'); assert.match(await p.locator('#slot-augment').textContent(), /À choisir/); assert.match(await p.locator('#slot-eternel').textContent(), /Pilow/);
    await p.locator('#atouts-build').getByRole('button', { name: 'Retirer Pilow' }).click(); assert.equal(await p.locator('#atouts-build [data-atout]').count(), 0);
    await p.aller('build/Khaimera/Judgement/Ashbringer,Draconum/Khaimera%20jungle'); assert.equal(await p.locator('#achats li').count(), 2); assert.equal(await p.locator('#nom-build').inputValue(), 'Khaimera jungle'); await p.click('#remplir'); assert.equal(await p.locator('#achats li').count(), 6); assert.doesNotMatch(await p.locator('.avant').textContent(), /À choisir/); await p.finir();
  });

  test('quiz des Éternels et des augments', async () => {
    const p = await ouvrir(taille);
    for (const [sujet, dossier] of [['Éternels', 'eternels'], ['Augments', 'atouts']]) {
      await p.aller('quiz'); await p.getByRole('radio', { name: sujet, exact: true }).click(); await p.waitForTimeout(60); assert.equal(await p.getByRole('radiogroup', { name: 'Quels items' }).count(), 0); await p.click('#commencer');
      for (let k = 0; k < 6; k++) {
        assert.match(await p.locator('.devine').getAttribute('src'), new RegExp(`img/${dossier}/`)); const n = await p.locator('#choix button').count(); assert.ok(n === 4 || (sujet === 'Augments' && n === 3)); await p.sansDebord(`quiz ${sujet}`);
        await p.locator('#choix button').nth(k % n).click(); await p.waitForSelector('#suivant'); assert.equal(await p.locator('#choix .juste').count(), 1);
        // La réponse montre le nom et l'effet complet, comme dans le jeu.
        const nom = net(await p.locator('.verdict-tete h2').textContent()), fiche = net(await p.locator('#fiche-quiz').textContent()), icone = (await p.locator('.devine').getAttribute('src')).match(/([^/]+)\.webp/)[1], possibles = [...jeu.eternels, ...bens, ...jeu.heros.flatMap((h) => h.augments)].filter((a) => a.icone === icone && at.atouts[a.id].fr === nom); assert.ok(possibles.length, nom); assert.ok(possibles.some((a) => effetAt(a.id).every((t) => fiche.includes(t))), `${nom} : effet absent`);
        await p.click('#suivant');
      }
      await p.getByRole('button', { name: 'Arrêter', exact: true }).click(); await p.waitForSelector('#score'); for (const l of await p.locator('[data-rate]').evaluateAll((x) => x.map((e) => [e.dataset.rate, e.textContent]))) for (const t of effetAt(l[0])) assert.ok(net(l[1]).includes(t), `bilan ${l[0]}`); await p.sansDebord('bilan'); await p.getByRole('button', { name: 'Réglages' }).click();
    }
    // Un seul raté à refaire : toujours autant de réponses proposées.
    await p.aller('quiz'); await p.getByRole('radio', { name: 'Items', exact: true }).click(); await p.click('#commencer'); for (let faux = false; !faux;) { await p.locator('#choix button').first().click(); faux = /Raté/.test(await p.locator('#mot').textContent()); if (!faux) await p.click('#suivant'); if (await p.locator('#encore').count()) { await p.click('#encore'); } }
    await p.getByRole('button', { name: 'Arrêter', exact: true }).click(); await p.click('#refaire'); assert.equal(await p.locator('#choix button').count(), 4); await p.finir();
  });

  test('hors connexion : tout fonctionne réseau coupé', async () => {
    const p = await ouvrir(taille, { sw: true, panne: true }); await p.goto(`${URL_SITE}#/quiz`); await p.waitForSelector('html[data-hors-connexion]', { timeout: 90000 });
    const recues = []; p.context().on('response', (r) => { if (!r.fromServiceWorker()) recues.push(r.url()); });
    if (!EN_LIGNE) { local.s.closeAllConnections(); local.s.dossier = '/nulle/part'; } await p.context().setOffline(true);
    try {
      await p.reload(); await p.waitForSelector('#commencer'); await p.click('#commencer'); await p.locator('#choix button').first().click(); await p.waitForSelector('#suivant');
      for (const r of ['items/Rebirth', 'heros/Kwang', 'build/Grux/-/SkySplitter,Rapture', 'comparer/Rebirth/Infernum', 'eternels', 'eternels/Vesh', 'augments', 'nouveautes', 'lexique', 'a-propos']) { await p.aller(r); assert.ok((await p.locator('#vue').textContent()).length > 200, r); }
      await p.goto(URL_SITE); await p.waitForSelector('#commencer');
      const ko = await p.evaluate(async (l) => (await Promise.all(l.map((u) => fetch(u).then((r) => r.ok && r.blob()).then((b) => (b?.size > 200 ? null : u), () => u)))).filter(Boolean), [...imagesAtouts, ...jeu.items.map((i) => `img/items/${i.icone}.webp`), ...jeu.heros.map((h) => `img/heros/${h.icone}.webp`), ...jeu.heros.flatMap((h) => h.competences.map((c) => `img/competences/${c.icone}.webp`)), 'polices/sofia-sans.woff2', 'polices/sofia-sans-etroite.woff2']);
      assert.deepEqual(ko, []); assert.deepEqual(recues, []); assert.deepEqual(p.erreurs, []);
    } finally { if (!EN_LIGNE) local.s.dossier = chemin('site'); }
    await p.context().close();
  });

  test('admin : rien sans clé, refus d’une fausse clé, enregistrement avec une API GitHub simulée', async () => {
    const p = await ouvrir(taille, { panne: true }); const appels = []; let sha = 'sha-1', conflit = true, contenu = { noms: { Rapture: 'Déjà là' }, synergies: {} };
    const BONNE = `github_pat_${'A1b2'.repeat(12)}`, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
    await p.route('https://api.github.com/**', async (r) => {
      const q = r.request(), cle = q.headers().authorization, corps = q.postDataJSON?.(); appels.push([q.method(), q.url(), cle, corps]);
      const rep = (status, json) => r.fulfill({ status, json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (q.method() === 'OPTIONS') return rep(204, {}); if (cle !== `Bearer ${BONNE}`) return rep(401, { message: 'Bad credentials' });
      if (q.url().endsWith('/PredItems')) return rep(200, { permissions: { push: true } });
      if (q.method() === 'GET') return rep(200, { sha, content: b64(contenu).replace(/(.{60})/g, '$1\n') });
      if (corps.sha !== sha || conflit) { conflit = false; sha = 'sha-2'; contenu.noms.Citadel = 'Ajout simultané'; return rep(409, { message: 'conflict' }); }
      contenu = JSON.parse(Buffer.from(corps.content, 'base64').toString()); sha = 'sha-3'; return rep(200, {});
    });
    // Sans clé : aucun bouton de modification nulle part.
    for (const r of ['items/Rebirth', 'heros/Grux', 'eternels/Vermis', 'augments', 'admin']) { await p.aller(r); assert.equal(await p.locator('#modifier-nom, [data-nom], [data-modifier], #ajouter-synergie').count(), 0, r); }
    await p.fill('#cle', 'bonjour'); await p.click('#verifier-cle'); assert.match(await p.locator('#erreur-cle').textContent(), /ne ressemble pas/); assert.equal(appels.length, 0);
    await p.fill('#cle', `github_pat_${'Z9'.repeat(20)}`); await p.click('#verifier-cle'); await p.waitForFunction(() => /refuse cette clé/.test(document.querySelector('#erreur-cle')?.textContent)); await p.aller('items/Rebirth'); assert.equal(await p.locator('#modifier-nom').count(), 0); assert.equal(await p.evaluate(() => localStorage.getItem('preditems.v1.cle')), null);
    // Même en trichant avec une fausse clé dans le stockage, GitHub refuse et rien ne change.
    await p.evaluate(() => localStorage.setItem('preditems.v1.cle', '"github_pat_fausse"')); await p.reload(); await p.waitForSelector('#modifier-nom'); await p.click('#modifier-nom'); await p.fill('#nouveau-nom', 'Piraté'); await p.locator('dialog').getByRole('button', { name: 'Enregistrer' }).click(); await p.waitForFunction(() => /refuse cette clé/.test(document.querySelector('dialog')?.textContent)); assert.ok(!appels.some((a) => a[0] === 'PUT')); await p.keyboard.press('Escape'); assert.equal(await p.locator('.fiche h1').textContent(), 'Renaissance');
    await p.evaluate(() => localStorage.removeItem('preditems.v1.cle')); await p.reload(); await p.waitForSelector('html[data-pret]');
    // Bonne clé : nom, avec un conflit d'écriture rattrapé sans perdre l'autre changement.
    await p.aller('admin'); await p.fill('#cle', BONNE); await p.click('#verifier-cle'); await p.waitForSelector('#oublier-cle'); await p.aller('items/Rebirth'); await p.click('#modifier-nom'); await p.fill('#nouveau-nom', 'Résurrection'); await p.locator('dialog').getByRole('button', { name: 'Enregistrer' }).click(); await p.waitForFunction(() => document.querySelector('.fiche h1')?.textContent === 'Résurrection');
    assert.deepEqual(contenu.noms, { Rapture: 'Déjà là', Citadel: 'Ajout simultané', Rebirth: 'Résurrection' }); assert.ok(contenu.maj);
    // Synergie modifiée, ajoutée, retirée.
    await p.aller('heros/Grux'); await p.locator('[data-modifier=SkySplitter]').click(); await p.fill('#syn-pourquoi', 'Mon explication, écrite à la main.'); await p.getByRole('radio', { name: 'Selon la partie' }).click(); await p.locator('dialog').getByRole('button', { name: 'Enregistrer' }).click(); await p.waitForFunction(() => /Mon explication, écrite à la main/.test(document.querySelector('[data-synergie=SkySplitter]')?.textContent)); assert.equal(contenu.synergies.Grux.SkySplitter.note, 1); assert.deepEqual(contenu.synergies.Grux.SkySplitter.avec, syn.Grux.items.find((s) => s.id === 'SkySplitter').avec);
    await p.click('#ajouter-synergie'); await p.locator('dialog input').fill('carquois'); await p.click('dialog [data-choisir=OnixianQuiver]'); await p.fill('#syn-pourquoi', 'Un essai que je veux garder ici.'); await p.locator('dialog').getByRole('button', { name: 'Enregistrer' }).click(); await p.waitForSelector('[data-synergie=OnixianQuiver]');
    await p.locator('[data-modifier=Citadel]').click(); await p.getByRole('button', { name: 'Retirer cette synergie' }).click(); await p.waitForFunction(() => !document.querySelector('[data-synergie=Citadel]')); assert.equal(contenu.synergies.Grux.Citadel, null);
    // La correction reste visible après rechargement, en attendant la remise en ligne, puis peut être annulée.
    await p.reload(); await p.waitForSelector('[data-synergie=OnixianQuiver]'); await p.aller('admin'); assert.ok(await p.locator('#corrections .ligne-item').count() >= 4); await p.locator('#corrections .ligne-item', { hasText: 'Résurrection' }).getByRole('button', { name: 'Annuler' }).click(); await p.waitForFunction(() => !/Résurrection/.test(document.querySelector('#corrections')?.textContent)); assert.equal(contenu.noms.Rebirth, undefined);
    // Même chose pour un Éternel, une bénédiction et un augment.
    for (const [route, id, nom] of [['eternels/Vermis', 'Eternal_Vermis', 'Le Ver'], ['eternels/Vermis', 'Blessing_Vermis_Brace', 'Garde haute'], ['heros/Khaimera', 'Perk_Khaimera_AmbushRange', 'Bond sauvage']]) { await p.aller(route); await p.locator(`[data-nom=${id}]`).click(); await p.fill('#nouveau-nom', nom); await p.locator('dialog').getByRole('button', { name: 'Enregistrer' }).click(); await p.waitForFunction((n) => !document.querySelector('dialog') && document.querySelector('#vue').textContent.includes(n), nom); assert.equal(contenu.noms[id], nom); } await p.aller('admin'); assert.match(await p.locator('#corrections').textContent(), /Bond sauvage/);
    await p.click('#oublier-cle'); await p.aller('heros/Grux'); assert.equal(await p.locator('[data-modifier]').count(), 0); assert.ok(appels.every((a) => a[1].startsWith('https://api.github.com/repos/pintokev/PredItems')));
    assert.deepEqual(p.erreurs.filter((e) => !/status of (401|409)/.test(e)), []); await p.context().close();
  });
});

test('installable sur Android : aucun reproche de Chrome, manifeste et service worker valides', async () => {
  const d = mkdtempSync(join(tmpdir(), 'preditems-chrome-')), c = await chromium.launchPersistentContext(d, { channel: 'chrome', ...TAILLES.telephone }), p = await c.newPage();
  await p.goto(`${URL_SITE}#/quiz`); await p.waitForSelector('html[data-hors-connexion]', { timeout: 90000 }); const cdp = await c.newCDPSession(p);
  const m = await cdp.send('Page.getAppManifest'), e = await cdp.send('Page.getInstallabilityErrors'); assert.deepEqual(m.errors, []); assert.deepEqual(e.installabilityErrors, []);
  const j = JSON.parse(m.data); assert.equal(j.display, 'standalone'); assert.ok(j.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const i of j.icons) assert.equal((await p.request.get(new URL(i.src, URL_SITE).href)).status(), 200); await c.close(); rmSync(d, { recursive: true, force: true });
});

test('totaux affichés : relevés pour le calcul indépendant', async () => {
  const B = [['Grux', '-', 'SkySplitter,Rapture,Draconum,HereticsBlade,VoidHelm,Citadel', 18], ['Gideon', '-', 'AzureCore,OblivionCrown,Caustica,Combustion,TaintedScepter,Orion', 18], ['Huntress', '-', 'Imperator,Terminus,Demolisher,Vanquisher,Equinox,Viper', 11], ['Steel', '-', 'Transference,Vainglory,Dynamo,RaimentOfRenewal,Elafrost,FluxMatrix', 18], ['Khaimera', '-', 'Ashbringer,OnixianQuiver,Spectra,CursedRing', 7], ['Muriel', '-', 'Everbloom,Windcaller,Timewarp,Devotion,Elysia,CrystalTear', 14], ['Kwang', '-', 'Magnify,WorldBreaker,Oathkeeper,GolemsGift', 1]].map((b) => b);
  const p = await ouvrir('pc'), sortie = [];
  for (const [h, c, i, n] of B) { await p.aller(`build/${h}/${c}/${i}`); await p.locator('#niveau').fill(String(n)); sortie.push({ heros: h, items: i.split(','), niveau: n, totaux: await p.locator('[data-total]').evaluateAll((l) => Object.fromEntries(l.map((e) => [e.dataset.total, e.firstChild.textContent]))), attaques: await p.locator('[data-total=VITESSE_ATT] small').textContent() }); }
  mkdirSync(chemin('tests/captures'), { recursive: true }); writeFileSync(chemin('tests/captures/totaux.json'), JSON.stringify(sortie, null, 1)); assert.equal(sortie.length, 7); await p.finir();
});
