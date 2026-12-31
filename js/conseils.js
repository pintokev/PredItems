// Moteur du créateur de build : totaux, suggestions, alertes, ordre d'achat, héros compatibles. Sans dépendance au navigateur.
import { STATS, enumerer, partitif, statsTriees, ROLES, EN_ROLE } from './termes.js';

export const NIVEAU_MAX = 18;
const PHYS = ['PHYSICAL_POWER', 'PHYSICAL_PENETRATION'], MAG = ['MAGICAL_POWER', 'MAGICAL_PENETRATION', 'MAGICAL_LIFESTEAL'];

// ---------- Totaux ----------
export function sommeItems(items) {
  const t = {};
  for (const i of items) for (const [s, v] of Object.entries(i.stats)) t[s] = +((t[s] || 0) + v).toFixed(4);
  return t;
}

export function totaux(heros, niveau, items) {
  const n = Math.min(NIVEAU_MAX, Math.max(1, niveau)) - 1, b = heros.base, s = sommeItems(items);
  const v = (l) => l?.[n] ?? 0, x = (k) => s[k] || 0;
  const vitesse = v(b.VA) + x('ATTACK_SPEED');
  const plafond = items.some((i) => i.id === 'CursedRing') ? 4 : 3;
  // Eden et Legion tirent en rafale : leur passif change la vitesse d'attaque en une autre stat, sans tirer plus vite.
  const convertie = heros.competences.some((c) => /converts? 1% (bonus )?attack speed/i.test(c.texte));
  const parSeconde = b.TEMPS_ATTAQUE && !convertie ? vitesse / 100 / b.TEMPS_ATTAQUE : 0;
  const acc = x('ABILITY_HASTE');
  return {
    PV: v(b.PV) + x('HEALTH'), MANA: b.MANA?.[0] ? v(b.MANA) + x('MANA') : 0,
    ARMURE_P: v(b.ARMURE_P) + x('PHYSICAL_ARMOR'), ARMURE_M: v(b.ARMURE_M) + x('MAGICAL_ARMOR'),
    ATTAQUE: v(b.DEGATS), PHYSIQUE: x('PHYSICAL_POWER'), MAGIQUE: x('MAGICAL_POWER'),
    VITESSE_ATT: vitesse, PAR_SECONDE: Math.min(plafond, parSeconde), PLAFOND: plafond, DEPASSE: parSeconde > plafond + 0.005, CONVERTIE: convertie,
    CRITIQUE: Math.min(100, x('CRITICAL_CHANCE')), CRITIQUE_BRUT: x('CRITICAL_CHANCE'),
    PEN_P: x('PHYSICAL_PENETRATION') + x('HYBRID_PENETRATION'), PEN_M: x('MAGICAL_PENETRATION') + x('HYBRID_PENETRATION'),
    ACCELERATION: acc, REDUCTION: (100 * acc) / (100 + acc),
    VOL: x('LIFESTEAL'), VOL_M: x('MAGICAL_LIFESTEAL'), OMNI: x('OMNIVAMP'), TENACITE: x('TENACITY'), SOINS: x('HEAL_AND_SHIELD_POWER'),
    REGEN_PV: v(b.REGEN_PV) * (1 + x('BASE_HEALTH_REGENERATION') / 100), REGEN_MANA: b.MANA?.[0] ? v(b.REGEN_MANA) * (1 + x('BASE_MANA_REGENERATION') / 100) : 0,
    DEPLACEMENT: b.VITESSE * (1 + x('MOVEMENT_SPEED') / 100), OR: x('GOLD_PER_SECOND'),
    PRIX: items.reduce((a, i) => a + i.total, 0),
  };
}

// ---------- Profil du héros ----------
// Les stats de ses items conseillés, pondérées par leur note, disent ce qui compte pour lui.
const profils = new WeakMap();
export function profilStats(D, h) {
  if (profils.has(h)) return profils.get(h);
  const w = {}; let tot = 0;
  for (const x of h.items) { tot += x.note; for (const s of Object.keys(D.items.get(x.id).stats)) w[s] = (w[s] || 0) + x.note; }
  for (const s of Object.keys(w)) w[s] /= tot || 1;
  profils.set(h, w);
  return w;
}

const typiques = new WeakMap();
function typique(D) {
  if (typiques.has(D)) return typiques.get(D);
  const v = {}; for (const i of D.items.values()) if (i.genre === 'fini') for (const [s, x] of Object.entries(i.stats)) (v[s] ??= []).push(x);
  const m = {}; for (const s of Object.keys(v)) m[s] = v[s].sort((a, b) => a - b)[Math.floor(v[s].length / 2)];
  typiques.set(D, m); return m;
}

// Une stat est inutile si rien chez le héros ne s'en sert.
export function statInutile(D, h, s) {
  const p = h.profil, w = profilStats(D, h);
  if (w[s] >= 0.15) return null;
  if ((s === 'MANA' || s === 'BASE_MANA_REGENERATION') && !p.mana) return `${h.nom} n'utilise pas de mana`;
  if (MAG.includes(s) && !p.mag) return `aucune compétence de ${h.nom} ne profite de la puissance magique`;
  if (PHYS.includes(s) && !p.phys && !h.classes.includes('SHARPSHOOTER')) return `aucune compétence de ${h.nom} ne profite de la puissance physique`;
  if (s === 'HEAL_AND_SHIELD_POWER' && !p.soin) return `${h.nom} n'a ni soin ni bouclier dans ses compétences`;
  return null;
}

export function compatibilite(D, h, item) {
  const c = h.items.find((x) => x.id === item.id);
  if (c) return { score: 58 + c.note * 14, conseille: c };
  const w = profilStats(D, h), typ = typique(D);
  let gain = 0, perte = 0, total = 0;
  for (const [s, v] of Object.entries(item.stats)) {
    const poids = Math.min(1.5, v / (typ[s] || v)); total += poids;
    if (statInutile(D, h, s)) perte += poids; else gain += poids * (w[s] || 0);
  }
  const base = total ? gain / total : 0;
  return { score: Math.max(0, Math.min(56, 78 * base - 40 * (total ? perte / total : 0))), conseille: null };
}

// ---------- Suggestions ----------
export const incompatibles = (a, b) => a.id === b.id || a.bloque.includes(b.id) || b.bloque.includes(a.id);

function raisonAuto(D, h, item) {
  const w = profilStats(D, h);
  const cles = statsTriees(item.stats).map(([s]) => s).filter((s) => (w[s] || 0) >= 0.3).sort((a, b) => w[b] - w[a]).slice(0, 2);
  const debut = cles.length ? `Donne ${enumerer(cles.map(partitif))}, ce que cherchent aussi les meilleurs items de ${h.nom}.` : '';
  return `${debut} ${item.resume}`.trim();
}

// ---------- Rôle ----------
// Un build ne garde son rôle que s'il diffère du rôle habituel du héros : les anciens liens restent valables.
export const roleDe = (h, b) => b.role || h.roles[0] || null;
export const garderRole = (h, role) => (ROLES[role] && role !== h.roles[0] ? role : null);
// En changeant de héros, on garde le rôle si le nouveau le joue aussi.
export const roleAvec = (D, b, autre) => { const r = roleDe(D.heros.get(b.heros), b); return autre.roles.includes(r) ? garderRole(autre, r) : null; };
export const conseilRole = (D, role, id) => D.roles[role]?.items.get(id) || null;
// L'item du guide sert-il à CE héros ? Il l'a dans ses conseils, ou il en a l'usage : le bon type de puissance, et la capacité que l'item demande.
export function utileAuRole(D, h, role, item) {
  const r = conseilRole(D, role, item.id), c = compatibilite(D, h, item);
  if (!r) return null;
  if (c.conseille || (item.genre === 'blason' && r.force === 3)) return r;
  const w = profilStats(D, h), puissances = ['PHYSICAL_POWER', 'MAGICAL_POWER'].filter((s) => item.stats[s]);
  return (item.genre === 'blason' || c.score >= 28) && (!r.besoin || h.profil[r.besoin]) && (!puissances.length || puissances.some((s) => (w[s] || 0) >= 0.3)) ? r : null;
}

// ---------- Ce que jouent les autres ----------
const minuscule = (t) => t.replace(/^./, (l) => l.toLowerCase());
// Deux héros se ressemblent si leurs meilleurs items donnent les mêmes stats, et s'ils se battent à la même distance.
function ressemblance(D, a, b) {
  const x = profilStats(D, a), y = profilStats(D, b); let xy = 0, xx = 0, yy = 0;
  for (const s of new Set([...Object.keys(x), ...Object.keys(y)])) { xy += (x[s] || 0) * (y[s] || 0); xx += (x[s] || 0) ** 2; yy += (y[s] || 0) ** 2; }
  return (xy / (Math.sqrt(xx * yy) || 1)) * ((a.base.PORTEE > 600) === (b.base.PORTEE > 600) ? 1 : 0.8);
}
const tenus = (j) => j.parties / (j.parties + 15); // un relevé de 20 parties compte moins qu'un relevé de 500
const caches = new WeakMap();
// Ce que les joueurs achètent avec ce héros dans ce rôle. Personne ou presque ne l'y joue ? Alors ce qu'achètent les héros qui lui ressemblent le plus dans ce rôle.
export function jouesAuRole(D, h, role) {
  const c = caches.get(h) || caches.set(h, {}).get(h); if (c[role]) return c[role];
  const sien = h.joues?.[role], force = ([debut, fin]) => Math.min(1, (debut + 0.6 * fin) / 100), items = new Map(), blasons = new Map();
  if (sien) {
    for (const [id, v] of sien.items) items.set(id, { part: force(v), poids: 45 * Math.sqrt(force(v)) * tenus(sien) });
    for (const [id, v] of sien.blasons) blasons.set(id, { part: v / 100, poids: 60 * Math.sqrt(v / 100) * tenus(sien) });
    return (c[role] = { sien: true, parties: sien.parties, items, blasons, proches: [] });
  }
  const proches = [...D.heros.values()].filter((y) => y !== h && y.joues?.[role]).map((y) => ({ y, s: ressemblance(D, h, y) })).filter((k) => k.s >= 0.72).sort((a, b) => b.s - a.s).slice(0, 3);
  const total = proches.reduce((a, k) => a + k.s * tenus(k.y.joues[role]), 0);
  for (const [cible, champ, n] of [[items, 'items', 32], [blasons, 'blasons', 40]]) for (const { y, s } of proches) for (const [id, v] of y.joues[role][champ]) {
    const p = champ === 'items' ? force(v) : v / 100, e = cible.get(id) || cible.set(id, { part: 0, de: [] }).get(id); e.part += (p * s * tenus(y.joues[role])) / total; if (p >= 0.2) e.de.push(y.nom); e.poids = n * Math.sqrt(e.part);
  }
  return (c[role] = { sien: false, parties: 0, items, blasons, proches: proches.map((k) => k.y) });
}
// « très joué en mid sur Skylar », ou « souvent joué en mid par Wraith et Skylar, qui lui ressemblent ».
export function direJoue(D, h, role, item) {
  if (!D.roles[role]) return null;
  const j = jouesAuRole(D, h, role), e = j[item.genre === 'blason' ? 'blasons' : 'items'].get(item.id); if (!e || e.part < 0.1 || (!j.sien && !e.de.length)) return null;
  const mot = e.part >= 0.5 ? 'très joué' : e.part >= 0.2 ? 'souvent joué' : 'parfois joué';
  const court = `${mot} ${minuscule(EN_ROLE[role])}`; return { mot, court, texte: j.sien ? `${court} sur ${h.nom}` : `${court} par ${enumerer(e.de)}, qui ${e.de.length > 1 ? 'lui ressemblent' : 'lui ressemble'}`, sien: j.sien };
}
// D'où viennent les conseils pour ce rôle, dit franchement.
export function sourceRole(D, h, role) {
  const j = jouesAuRole(D, h, role), en = minuscule(EN_ROLE[role]);
  if (j.sien) return `Ce qui est « joué » vient de ${j.parties} parties de ${h.nom} ${en}, patch ${D.patchOrdres}${j.parties < 60 ? ' : c\'est peu, prends-le comme une piste' : ''}.`;
  return `Trop peu de parties de ${h.nom} ${en} pour savoir ce qui y marche : ${j.proches.length ? `l'app regarde aussi ce qu'achètent ${enumerer(j.proches.map((y) => y.nom))} dans ce rôle, car ${j.proches.length > 1 ? 'ils lui ressemblent' : 'il lui ressemble'}` : 'ces conseils partent surtout de ses compétences'}.`;
}

// Les joueurs le prennent vraiment avec ce héros dans ce rôle.
export const estJoue = (D, h, role, item) => { const j = D.roles[role] && jouesAuRole(D, h, role), e = j?.sien && j[item.genre === 'blason' ? 'blasons' : 'items'].get(item.id); return !!e && e.part >= 0.2; };

// Un item du guide passe devant s'il convient aussi au héros, un item vraiment joué dans ce rôle aussi ; ce qui est fait pour un autre rôle recule.
export function poidsRole(D, h, role, item, c) {
  if (!D.roles[role]) return 0;
  const j = jouesAuRole(D, h, role), e = j[item.genre === 'blason' ? 'blasons' : 'items'].get(item.id), g = poidsGuide(D, h, role, item, c);
  if (item.genre === 'blason') return g + (e?.poids || 0);
  // Un achat rare dont une stat ne sert à rien au héros ne prouve rien.
  if (e && e.part < 0.2 && Object.keys(item.stats).some((s) => statInutile(D, h, s))) return g;
  // Les joueurs l'achètent avec ce héros : cela compte plus que l'avis général sur le rôle, même si l'app ne le conseillait pas.
  if (e && j.sien) return Math.max(g, e.poids) + Math.max(0, 58 + 28 * Math.min(1, e.part / 0.5) * tenus(j) - c.score);
  // Les héros qui lui ressemblent l'achètent : à condition qu'il en ait l'usage.
  if (e) return c.score < 25 || Object.keys(item.stats).some((s) => statInutile(D, h, s)) ? g : (g < 0 ? g : 0) + Math.max(g, e.poids) + Math.max(0, 50 + 20 * Math.min(1, e.part / 0.4) - c.score);
  // Conseillé par l'app, mais personne ne l'achète avec lui dans ce rôle : il passe derrière.
  return g - (j.sien ? 28 * tenus(j) : 0);
}
function poidsGuide(D, h, role, item, { conseille }) {
  if (conseilRole(D, role, item.id)) { const r = utileAuRole(D, h, role, item); if (r?.force === 3 && item.genre === 'blason') return 100; return r ? (conseille ? [0, 8, 30, 34] : [0, 12, 40, 44])[r.force] : 0; }
  const ailleurs = Math.max(0, ...Object.keys(D.roles).map((k) => conseilRole(D, k, item.id)?.force || 0));
  // En support, l'or manque : les items chers attendent.
  return (ailleurs === 3 ? -40 : conseilRole(D, 'SUPPORT', item.id)?.force === 2 ? -16 : 0) - (role === 'SUPPORT' ? Math.max(0, (item.total - 2400) / 25) : 0);
}

// ---------- Ordre des compétences ----------
const PLACES = { PRIMARY: 'P', SECONDARY: 'S', ALTERNATE: 'A', ULTIMATE: 'U' };
// Dans quel ordre les trois compétences arrivent à leur maximum : « PASPPU… » donne « PAS ».
export const prioriteDe = (suite) => [...'PSA'].filter((k) => suite.includes(k)).sort((a, b) => suite.lastIndexOf(a) - suite.lastIndexOf(b)).join('');
// L'ordre pour ce rôle ; sans relevé pour ce rôle, celui du rôle où le héros est le plus joué.
export function ordreCompetences(h, role) {
  const o = h.ordre; if (!o) return null;
  const sien = o.roles[role] ? role : Object.keys(o.roles).sort((a, b) => o.roles[b].parties - o.roles[a].parties)[0], r = o.roles[sien];
  const comp = (k) => h.competences.find((c) => PLACES[c.touche] === k), niveaux = (k) => [...r.suite].flatMap((x, n) => (x === k ? [n + 1] : [])), priorite = prioriteDe(r.suite);
  return { role: sien, relevePourRole: sien === role, parties: r.parties, aRevoir: o.aRevoir, raison: o.raisons[priorite] || '', priorite,
    liste: [...priorite].map((k) => ({ comp: comp(k), niveaux: niveaux(k) })), ultime: r.suite.includes('U') ? { comp: comp('U'), niveaux: niveaux('U') } : null,
    suite: [...r.suite].map(comp), autre: r.autre ? { liste: [...r.autre[0]].map(comp), part: r.autre[1] } : null };
}

export function suggerer(D, h, choisis, n = 6, role = null) {
  const tags = new Set(choisis.flatMap((i) => i.tags)), effets = new Set(choisis.flatMap((i) => i.effets.map((e) => e.nom)).filter(Boolean));
  const critique = sommeItems(choisis).CRITICAL_CHANCE || 0;
  const liste = [];
  for (const i of D.items.values()) {
    if (i.genre !== 'fini' || i.evolue || choisis.some((c) => incompatibles(c, i))) continue;
    const c = compatibilite(D, h, i);
    let score = c.score + poidsRole(D, h, role, i, c); const avec = [];
    for (const x of choisis) {
      const cx = h.items.find((k) => k.id === x.id);
      if (cx?.avec.includes(i.id) || c.conseille?.avec.includes(x.id)) avec.push(x);
    }
    score += Math.min(2, avec.length) * 9;
    if (i.tags.includes('AS') && tags.has('AS')) score -= 45;
    if (i.effets.some((e) => e.nom && effets.has(e.nom))) score -= 30;
    // Les items qui multiplient (critique, puissance totale) attendent d'avoir quelque chose à multiplier.
    if (tardif(i) && choisis.length < 2) score -= 22;
    if (i.tags.includes('EV') && choisis.length > 2) score -= 12;
    // Au-delà de 100 % de chance, le coup critique ne sert plus à rien.
    if (i.stats.CRITICAL_CHANCE && critique + i.stats.CRITICAL_CHANCE > 100) score -= 60;
    if (i.stats.ATTACK_SPEED && totaux(h, NIVEAU_MAX, [...choisis, i]).DEPASSE) score -= 60;
    if (i.id === 'CursedRing' && choisis.filter((x) => x.tags.includes('IM')).length < 2) score -= 25;
    if (score < 30) continue;
    liste.push({ item: i, score, note: c.conseille?.note || 0, comp: c.conseille?.comp, avec, raison: c.conseille ? c.conseille.pourquoi : raisonAuto(D, h, i), auto: !c.conseille, role: utileAuRole(D, h, role, i)?.raison || null, joue: direJoue(D, h, role, i) });
  }
  return liste.sort((a, b) => b.score - a.score || a.item.total - b.item.total).slice(0, n);
}

// Tous les items qui vont au héros dans ce rôle, du meilleur au moins bon, sans tenir compte d'un build commencé.
export function classerItems(D, h, role) {
  return [...D.items.values()].filter((i) => i.genre === 'fini' && !i.evolue).map((i) => { const c = compatibilite(D, h, i); return { item: i, score: c.score + poidsRole(D, h, role, i, c), conseille: c.conseille, raison: c.conseille ? c.conseille.pourquoi : raisonAuto(D, h, i), role: utileAuRole(D, h, role, i)?.raison || null, joue: direJoue(D, h, role, i) }; })
    .sort((a, b) => b.score - a.score || a.item.total - b.item.total);
}

// ---------- Alertes ----------
export function alertes(D, h, blason, items, role = null) {
  const l = [], tous = [...(blason ? [blason] : []), ...items];
  const dire = (genre, texte, ids = []) => l.push({ genre, texte, ids });
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) if (incompatibles(items[a], items[b])) {
    dire('erreur', items[a].id === items[b].id ? `${items[a].fr} est présent deux fois : un item fini ne s'achète qu'une fois.` : `${items[a].fr} et ${items[b].fr} ne peuvent pas être achetés ensemble.`, [items[a].id, items[b].id]);
  }
  for (const i of tous) {
    const inutiles = Object.keys(i.stats).map((s) => [s, statInutile(D, h, s)]).filter((x) => x[1]);
    const nom = (s) => STATS[s].nom.toLowerCase().replace(/^pv/, 'PV'), conseille = h.items.some((x) => x.id === i.id) || estJoue(D, h, role, i);
    if (inutiles.length) {
      const perdu = `${enumerer(inutiles.map(([s]) => nom(s)))} ne ${inutiles.length > 1 ? 'servent' : 'sert'} à rien ici, car ${[...new Set(inutiles.map((x) => x[1]))].join(', et ')}`;
      if (conseille) dire('info', `${i.fr} : ${perdu}. Son effet reste un bon choix.`, [i.id]);
      else dire('stat', `${i.fr} : ${perdu}.`, [i.id]);
    } else if (!conseille) {
      // Le héros peut s'en servir un peu, mais aucun de ses bons items ne va dans cette direction.
      const w = profilStats(D, h), [a, b] = ['PHYSICAL_POWER', 'MAGICAL_POWER'], peu = [[a, b], [b, a]].find(([x, y]) => i.stats[x] && !i.stats[y] && (w[x] || 0) < 0.12 && (w[y] || 0) >= 0.4);
      if (peu) dire('conseil', `${i.fr} : ${h.nom} profite peu de la ${nom(peu[0])}. Ses meilleurs items donnent plutôt de la ${nom(peu[1])}.`, [i.id]);
    }
  }
  if (D.roles[role]) {
    for (const i of tous) { const r = !conseilRole(D, role, i.id) && Object.keys(D.roles).find((k) => conseilRole(D, k, i.id)?.force === 3); if (r) dire('conseil', `${i.fr} sert surtout ${EN_ROLE[r].replace(/^./, (l) => l.toLowerCase())} : ${conseilRole(D, r, i.id).raison}`, [i.id]); }
    if (role === 'SUPPORT' && blason && !conseilRole(D, role, blason.id)) dire('conseil', `En support, prends plutôt un blason qui donne la Solstone : une balise de plus pour ton équipe.`, [blason.id]);
  }
  const soin = items.filter((i) => i.tags.includes('AS'));
  if (soin.length > 1) dire('doublon', `${enumerer(soin.map((i) => i.fr))} réduisent tous les soins : cet effet ne s'additionne pas, un seul suffit.`, soin.map((i) => i.id));
  const parEffet = {};
  for (const i of items) for (const e of new Set(i.effets.map((x) => x.nom).filter((n) => n && !/^restriction/i.test(n)))) (parEffet[e] ??= []).push(i);
  for (const [e, x] of Object.entries(parEffet)) if (x.length > 1 && !x.every((i) => i.tags.includes('AS')) && !x.some((i, k) => x.slice(k + 1).some((j) => incompatibles(i, j)))) {
    dire('doublon', `${enumerer(x.map((i) => i.fr))} partagent le même effet (${e}) : il ne compte qu'une fois.`, x.map((i) => i.id));
  }
  const s = sommeItems(tous), t = totaux(h, NIVEAU_MAX, tous);
  if (t.CRITIQUE_BRUT > 100) dire('trop', `${t.CRITIQUE_BRUT} % de chance de coup critique : tout ce qui dépasse 100 % est perdu.`);
  if (t.DEPASSE) dire('trop', `Au niveau 18, ta vitesse d'attaque dépasse la limite de ${t.PLAFOND} attaques par seconde : le surplus est perdu.`);
  if (items.some((i) => i.id === 'Imperator') && (s.CRITICAL_CHANCE || 0) < 40) dire('conseil', `${D.items.get('Imperator').fr} renforce les coups critiques, mais ce build en fait peu : il en faut au moins 40 %.`, ['Imperator']);
  if (items.some((i) => i.id === 'Transference') && !h.profil.soin && !tous.some((i) => i.id !== 'Transference' && /bouclier/i.test(i.effet.join(' ')))) dire('conseil', `${D.items.get('Transference').fr} a besoin de boucliers, et rien dans ce build n'en donne.`, ['Transference']);
  if (items.length >= 4) {
    if (h.classes.some((c) => c === 'TANK' || c === 'WARDEN') && !(s.PHYSICAL_ARMOR || 0) && !(s.MAGICAL_ARMOR || 0)) dire('conseil', `${h.nom} est là pour encaisser, mais ce build n'a aucune armure.`);
    const phys = s.PHYSICAL_POWER || 0, mag = s.MAGICAL_POWER || 0;
    if (phys >= 80 && mag >= 80 && !(h.profil.phys && h.profil.mag)) dire('conseil', 'Ce build mélange puissance physique et magique : en choisir une seule est presque toujours plus fort.');
  }
  for (const i of items) if (i.evolue) { const o = D.items.get(i.depuis[0]); if (o) dire('info', `${i.fr} ne s'achète pas directement : achète ${o.fr}, puis fais-le évoluer.`, [i.id]); }
  return l;
}

// ---------- Ordre d'achat ----------
export const tardif = (i) => /troisième item|fin de (partie|build)|milieu ou fin/.test(i.quand || '') && !/version évoluée/.test(i.quand || '');
export function ordreConseille(h, items) {
  const note = (i) => h.items.find((x) => x.id === i.id)?.note || 0;
  const rang = (i) => (i.tags.includes('EV') && !tardif(i) ? 0 : tardif(i) ? 2 : 1);
  return [...items].sort((a, b) => rang(a) - rang(b) || note(b) - note(a) || a.total - b.total);
}

// ---------- Héros compatibles ----------
export function autresHeros(D, h, items, n = 5, role = null) {
  if (items.length < 2) return [];
  const l = [];
  for (const x of D.heros.values()) {
    if (x.id === h.id || !x.items.length) continue;
    const c = items.map((i) => ({ i, ...compatibilite(D, x, i) }));
    const conseilles = c.filter((k) => k.conseille).sort((a, b) => b.conseille.note - a.conseille.note);
    const perdus = items.filter((i) => Object.keys(i.stats).some((s) => ['PHYSICAL_POWER', 'MAGICAL_POWER'].includes(s) && statInutile(D, x, s)));
    const score = c.reduce((a, k) => a + k.score, 0) / c.length - 12 * perdus.length;
    if (score < 38) continue;
    const w = profilStats(D, x);
    const communes = statsTriees(sommeItems(items)).map(([s]) => s).filter((s) => (w[s] || 0) >= 0.35).sort((a, b) => w[b] - w[a]).slice(0, 3);
    const raison = conseilles.length
      ? { texte: `${conseilles.length} de ces ${items.length} items ${conseilles.length > 1 ? 'font' : 'fait'} partie de ses meilleurs choix`.replace(/^1 de/, 'Un de').replace(/^(\d+) de ces \1 items/, 'Les $1 items'), exemple: conseilles[0] }
      : { texte: `Cherche les mêmes stats : ${enumerer(communes.map((s) => STATS[s].nom.toLowerCase().replace(/^pv/, 'PV')))}`, exemple: null };
    l.push({ heros: x, score: Math.round(Math.min(100, score)), conseilles: conseilles.map((k) => k.i), raison, perdus, roles: x.roles.map((r) => ROLES[r]).filter(Boolean) });
  }
  // À score proche, ceux qui jouent le même rôle d'abord.
  const rang = (k) => k.score + (role && k.heros.roles.includes(role) ? 8 : 0);
  return l.sort((a, b) => rang(b) - rang(a)).slice(0, n);
}

export const EMPLACEMENTS = 6;
// Ce que l'item peut faire dans ce build : y entrer (« libre »), y être déjà (« dedans »), ou seulement prendre la place d'un autre. Rien si ce n'est ni un item fini ni un blason final.
export const blasonFinal = (D, i) => i.genre === 'blason' && !i.vers.some((v) => D.items.has(v));
export function placeDansBuild(D, b, i) {
  const blason = blasonFinal(D, i);
  if (i.genre !== 'fini' && !blason) return null;
  if (!b) return { etat: 'libre' };
  if (blason) return { etat: b.blason === i.id ? 'dedans' : 'libre' };
  if (b.items.includes(i.id)) return { etat: 'dedans' };
  const l = b.items.map((id) => D.items.get(id)), gene = l.filter((a) => incompatibles(a, i));
  return gene.length || l.length >= EMPLACEMENTS ? { etat: 'remplacer', contre: gene.length ? gene : l, gene } : { etat: 'libre' };
}

// ---------- Partage ----------
// Augment, Éternel et bénédictions sont écrits par la fin de leur identifiant : « AmbushRange,Thraex,TheKing,GoldenMane ».
const court = (id) => (!id ? '-' : id.startsWith('Perk_') ? id.split('_').slice(2).join('_') : id.split('_').at(-1));
export function versLien(b) {
  const atouts = [b.augment, b.eternel, b.benedictions?.[0], b.benedictions?.[1]].map(court); if (b.role) atouts.push(b.role);
  const choisis = atouts.some((a) => a !== '-');
  return `#/build/${b.heros}/${b.blason || '-'}/${b.items.join(',') || '-'}${b.nom || choisis ? `/${encodeURIComponent(b.nom || '-')}` : ''}${choisis ? `/${atouts.join(',')}` : ''}`;
}
export function depuisLien(D, p) {
  const [heros, blason, items, nom, atouts] = p, H = D.heros.get(heros);
  if (!D.heros.has(heros)) return null;
  const l = [];
  for (const id of (items || '').split(',')) { const i = D.items.get(id); if (i && i.genre !== 'blason' && l.length < EMPLACEMENTS && !l.includes(id)) l.push(id); }
  const c = D.items.get(blason);
  let titre = ''; try { titre = decodeURIComponent(nom || '').slice(0, 60); } catch { /* lien abîmé : on ignore le nom */ }
  if (atouts && titre === '-') titre = '';
  const [a, e, b1, b2, role] = (atouts || '').split(','), b = [b1, b2], E = (D.eternels || []).find((x) => court(x.id) === e);
  return { heros, blason: c?.genre === 'blason' ? blason : null, items: l, nom: titre, role: garderRole(H, role), augment: (a && H.augments.find((x) => court(x.id) === a)?.id) || null, eternel: E?.id || null,
    benedictions: [1, 2].map((n) => (E && E.benedictions.find((x) => x.place === n && court(x.id) === b[n - 1])?.id) || null) };
}
