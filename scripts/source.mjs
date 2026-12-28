// Récupère et met en forme les données publiques de pred.gg.
import { nettoyer, empreinte } from './commun.mjs';

export const API = 'https://pred.gg/gql';
export const IMAGES = 'https://pred.gg/assets/';

const CHAMPS_ITEM = `name displayName icon price totalPrice rarity slotType class aggressionType isEvolved isHidden
  stats { stat value showPercent } effects { name active condition cooldown text }
  buildsFrom { name } buildsInto { name } blocks { name } blockedBy { name }`;

async function requete(query, essais = 3) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'PredItems (projet de fan non officiel)' },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(60000),
      });
      if (!r.ok) throw new Error(`pred.gg a répondu ${r.status}`);
      const j = await r.json();
      if (j.errors?.length) throw new Error(`pred.gg : ${j.errors[0].message}`);
      if (!j.data) throw new Error('pred.gg : réponse vide');
      return j.data;
    } catch (e) {
      if (n >= essais) throw e;
      await new Promise((ok) => setTimeout(ok, 3000 * n));
    }
  }
}

export async function telecharger() {
  const versions = (await requete('{ versions { id name releaseDate patchType patchNotesUrl } }')).versions;
  const items = (await requete(`{ items { slug data { ${CHAMPS_ITEM} } } }`)).items;
  const heros = (await requete(`{ heroes { slug data { name displayName icon classes roles
    attributes { stat values } abilities { name displayName key type icon cooldown cost gameDescription menuDescription } } } }`)).heroes;
  return { versions, items, heros };
}

export async function telechargerVersion(id) {
  const v = (await requete(`{ version(by: { id: "${Number(id)}" }) { name itemData { ${CHAMPS_ITEM} } } }`)).version;
  return garder(v.itemData).map((d) => formerItem(d));
}

// pred.gg masque les blasons légendaires, alors qu'ils s'obtiennent en jeu : on les garde s'ils
// sont l'évolution d'un blason visible.
export function garder(liste) {
  const visibles = liste.filter((d) => !d.isHidden);
  const evolutions = new Set(visibles.filter((d) => d.slotType === 'CREST').flatMap((d) => (d.buildsInto || []).map((x) => x.name)));
  return liste.filter((d) => !d.isHidden || (d.slotType === 'CREST' && evolutions.has(d.name)));
}

const noms = (l) => [...new Set((l || []).map((x) => x.name))].sort();

export function formerItem(d, slug) {
  const stats = {};
  for (const s of d.stats || []) if (s.stat !== 'DEFAULT') stats[s.stat] = (stats[s.stat] || 0) + s.value;
  const effets = (d.effects || []).map((e) => ({
    nom: nettoyer(e.name), actif: !!e.active, condition: nettoyer(e.condition), delai: nettoyer(e.cooldown), texte: nettoyer(e.text),
  }));
  const it = {
    id: d.name, slug: slug || undefined, en: d.displayName, icone: d.icon, prix: d.price, total: d.totalPrice, rarete: d.rarity, type: d.slotType,
    classe: d.class, genre: d.aggressionType, evolue: !!d.isEvolved, stats, effets,
    depuis: (d.buildsFrom || []).map((x) => x.name), vers: noms(d.buildsInto),
    bloque: [...new Set([...noms(d.blocks), ...noms(d.blockedBy)])].filter((n) => n !== d.name).sort(),
  };
  it.empEffet = empreinte(effets);
  it.empItem = empreinte([effets, stats]);
  return it;
}

// Ce qui fait grandir les compétences du héros : sert aux conseils et aux alertes.
function profiler(comp, att) {
  const t = comp.filter((c) => c.touche !== 'BASIC').map((c) => c.texte + ' ' + c.detail).join('\n');
  const n = (r) => (t.match(r) || []).length;
  return {
    phys: n(/puissance physique/g), mag: n(/puissance magique/g), mana: (att.MAX_MANA?.[0] || 0) > 0,
    soutien: /\b(all(y|ies|ied))\b[^.]*\b(heal|shield|restor)|\b(heal|shield|restor)\w*\b[^.]*\ball(y|ies|ied)\b/i.test(t),
    soin: /\b(heal|restor|shield)/i.test(t), controle: /\b(stun|root|knock|immobiliz|pull|launch|silenc)/i.test(t), ruee: /\b(dash|leap|teleport|jump|blink|charge)/i.test(t),
  };
}

const NIVEAUX = 18;
export function formerHeros(h) {
  const d = h.data;
  const att = {};
  for (const a of d.attributes || []) {
    let somme = 0;
    att[a.stat] = a.values.slice(0, NIVEAUX).map((v) => +(somme += v).toFixed(4));
  }
  const brut = (n) => (d.attributes || []).find((a) => a.stat === n)?.values?.[0] ?? 0;
  const comp = (d.abilities || []).map((a) => ({
    id: a.name, en: a.displayName, touche: a.key, type: a.type, icone: a.icon, delai: a.cooldown || [], cout: a.cost || [],
    texte: nettoyer(a.menuDescription), detail: nettoyer(a.gameDescription),
  }));
  for (const c of comp) c.emp = empreinte([c.texte, c.detail]);
  return {
    id: d.name, slug: h.slug, nom: d.displayName, icone: d.icon, classes: d.classes, roles: d.roles,
    base: {
      PV: att.MAX_HEALTH, MANA: att.MAX_MANA, DEGATS: att.DAMAGE, VA: att.ATTACK_SPEED, ARMURE_P: att.BASIC_ARMOR, ARMURE_M: att.ABILITY_ARMOR,
      REGEN_PV: att.HEALTH_REGEN, REGEN_MANA: att.MANA_REGEN, VITESSE: brut('MOVEMENT_SPEED'), PORTEE: brut('ATTACK_RANGE'), TEMPS_ATTAQUE: brut('BASIC_ATTACK_TIME'),
    },
    profil: profiler(comp, att),
    competences: comp,
    emp: empreinte([d.classes, d.roles, comp.map((c) => [c.id, c.texte, c.detail])]),
  };
}
