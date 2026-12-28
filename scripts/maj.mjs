// Robot quotidien : met à jour les chiffres, les images et les nouveautés du patch.
// En cas de réponse absente, vide ou incomplète, il s'arrête sans rien écrire.
import { chemin, lire, ecrire } from './commun.mjs';
import { telecharger, telechargerVersion, formerItem, formerHeros, formerAtouts, garder } from './source.mjs';
import { image, teinte } from './images.mjs';

export function verifier(brut, ancien) {
  const pb = [];
  const items = garder((brut?.items || []).map((i) => i?.data && { ...i.data, slug: i.slug }).filter(Boolean));
  const heros = (brut?.heros || []).filter((h) => h?.data);
  if (!brut?.versions?.length) pb.push('aucune version');
  if (items.length < Math.max(150, 0.85 * (ancien?.items?.length || 0))) pb.push(`seulement ${items.length} items`);
  if (heros.length < Math.max(40, 0.9 * (ancien?.heros?.length || 0))) pb.push(`seulement ${heros.length} héros`);
  const incomplets = items.filter((i) => !i.name || !i.displayName || !i.icon || !Array.isArray(i.stats) || !Array.isArray(i.effects));
  if (incomplets.length) pb.push(`${incomplets.length} items incomplets`);
  const sansStats = items.filter((i) => i.slotType === 'PASSIVE' && !i.stats?.length);
  if (sansStats.length > 5) pb.push(`${sansStats.length} items sans statistiques`);
  const herosKo = heros.filter((h) => !h.data.icon || !(h.data.abilities?.length >= 4) || !(h.data.attributes?.length >= 5));
  if (herosKo.length) pb.push(`${herosKo.length} héros incomplets`);
  const { augments, eternels } = formerAtouts(brut?.atouts || []);
  const nb = Object.values(augments).flat().length, sans = heros.filter((h) => !augments[h.data.name]?.length).map((h) => h.data.displayName);
  if (nb < 150 || sans.length > 3) pb.push(`seulement ${nb} augments de héros`);
  if (eternels.length < 12) pb.push(`seulement ${eternels.length} Éternels`);
  if (eternels.some((e) => e.benedictions.length < 4)) pb.push('des Éternels sans bénédictions');
  if ([...Object.values(augments).flat(), ...eternels, ...eternels.flatMap((e) => e.benedictions)].some((a) => !a.en || !a.icone || !a.texte)) pb.push('augments ou bénédictions incomplets');
  if (pb.length) throw new Error('Données incomplètes, rien n’est modifié : ' + pb.join(', '));
  return { items, heros, augments, eternels };
}

const branche = (n) => n.split('.').slice(0, 2).join('.');

export function comparer(avant, apres, de, a) {
  const A = new Map(avant.map((i) => [i.id, i])), B = new Map(apres.map((i) => [i.id, i]));
  const vue = (i) => ({ prix: i.total, stats: i.stats, effets: i.effets });
  return {
    de, a,
    ajoutes: apres.filter((i) => !A.has(i.id)).map((i) => i.id),
    retires: avant.filter((i) => !B.has(i.id)).map((i) => ({ id: i.id, en: i.en })),
    modifies: apres.filter((i) => A.has(i.id)).filter((i) => JSON.stringify(vue(i)) !== JSON.stringify(vue(A.get(i.id))))
      .map((i) => ({ id: i.id, avant: vue(A.get(i.id)), apres: vue(i) })),
  };
}

// Tous les augments, Éternels et bénédictions d'une version, à plat.
export const listeAtouts = ({ augments, eternels }) => [...Object.values(augments).flat(), ...eternels.flatMap((e) => [e, ...e.benedictions])];
export function comparerAtouts(avant, apres) {
  const A = new Map(listeAtouts(avant).map((x) => [x.id, x])), l = listeAtouts(apres), B = new Set(l.map((x) => x.id));
  return {
    ajoutes: l.filter((x) => !A.has(x.id)).map((x) => x.id), retires: [...A.values()].filter((x) => !B.has(x.id)).map((x) => ({ id: x.id, en: x.en })),
    modifies: l.filter((x) => A.has(x.id) && A.get(x.id).texte !== x.texte).map((x) => ({ id: x.id, avant: A.get(x.id).texte, apres: x.texte })),
  };
}

export async function mettreAJour({ source = telecharger, version = telechargerVersion, images = true, dossier = chemin('data'), journal = console.log } = {}) {
  const fJeu = `${dossier}/jeu.json`, fNouv = `${dossier}/nouveautes.json`;
  const ancien = lire(fJeu, null);
  const brut = await source();
  const bon = verifier(brut, ancien);

  const items = bon.items.map((d) => formerItem(d, d.slug)).sort((a, b) => a.id.localeCompare(b.id));
  const heros = bon.heros.map(formerHeros).map((h) => ({ ...h, augments: bon.augments[h.id] || [] })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const versions = brut.versions.filter((v) => v.name && v.releaseDate).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  const actuelle = versions.at(-1);

  if (images) {
    let n = 0;
    const file = [...items.map((i) => [i.icone, 'items']), ...heros.map((h) => [h.icone, 'heros']), ...heros.flatMap((h) => h.competences.map((c) => [c.icone, 'competences'])),
      ...bon.eternels.map((e) => [e.icone, 'eternels', e.centre]), ...[...heros.flatMap((h) => h.augments), ...bon.eternels.flatMap((e) => e.benedictions)].map((a) => [a.icone, 'atouts'])].filter((x) => x[0]);
    await Promise.all(Array.from({ length: 5 }, async () => { for (let x; (x = file.pop()); ) { const neuve = await image(...x); if (neuve) n++; } }));
    journal(`${n} images ajoutées`);
    for (const i of items) i.teinte = await teinte(i.icone);
  } else {
    const t = new Map((ancien?.items || []).map((i) => [i.icone, i.teinte]));
    for (const i of items) i.teinte = t.get(i.icone) || '#8aa0ab';
  }

  const jeu = { version: actuelle.name, sortie: actuelle.releaseDate.slice(0, 10), notes: actuelle.patchNotesUrl || null, items, heros, eternels: bon.eternels };
  const change = JSON.stringify(jeu) !== JSON.stringify(ancien);
  // Les nouveautés se lisent par rapport à la dernière version du patch précédent (1.18.2 pour toute la série 1.19).
  let nouveautes = lire(fNouv, null);
  const reference = versions.filter((v) => branche(v.name) !== branche(actuelle.name)).at(-1);
  if (reference && (change || !nouveautes || nouveautes.a !== actuelle.name || nouveautes.de !== reference.name || !nouveautes.atouts)) {
    const avant = await version(reference.id);
    if (avant.items.length < 150 || avant.atouts.eternels.length < 12) throw new Error('Ancienne version incomplète, rien n’est modifié');
    nouveautes = { ...comparer(avant.items, items, reference.name, actuelle.name), atouts: comparerAtouts(avant.atouts, bon) };
  }

  if (change) ecrire(fJeu, jeu, { compact: true });
  if (nouveautes && JSON.stringify(nouveautes) !== JSON.stringify(lire(fNouv, null))) ecrire(fNouv, nouveautes, { compact: true });
  journal(`Version ${jeu.version} : ${items.length} items, ${heros.length} héros, ${bon.eternels.length} Éternels. ${change ? 'Données mises à jour.' : 'Déjà à jour.'}`);
  return { jeu, nouveautes, change };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { await mettreAJour(); } catch (e) { console.error(`::error::${e.message}`); process.exit(1); }
}
