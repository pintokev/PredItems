// Vocabulaire de l'app : stats, profils, raretés, utilités.
export const STATS = {
  PHYSICAL_POWER: { nom: 'Puissance physique', court: 'Puiss. phys.' },
  MAGICAL_POWER: { nom: 'Puissance magique', court: 'Puiss. mag.' },
  HEALTH: { nom: 'PV', court: 'PV' },
  PHYSICAL_ARMOR: { nom: 'Armure physique', court: 'Arm. phys.' },
  MAGICAL_ARMOR: { nom: 'Armure magique', court: 'Arm. mag.' },
  ATTACK_SPEED: { nom: "Vitesse d'attaque", court: 'Vit. att.', pc: true },
  CRITICAL_CHANCE: { nom: 'Chance de coup critique', court: 'Critique', pc: true },
  PHYSICAL_PENETRATION: { nom: 'Pénétration physique', court: 'Pén. phys.' },
  MAGICAL_PENETRATION: { nom: 'Pénétration magique', court: 'Pén. mag.' },
  HYBRID_PENETRATION: { nom: 'Pénétration hybride', court: 'Pén. hybride' },
  PERC_PHYSICAL_PENETRATION: { nom: 'Pénétration physique (%)', court: 'Pén. phys. %', pc: true },
  PERC_MAGICAL_PENETRATION: { nom: 'Pénétration magique (%)', court: 'Pén. mag. %', pc: true },
  ABILITY_HASTE: { nom: 'Accélération de compétences', court: 'Accélération' },
  LIFESTEAL: { nom: 'Vol de vie', court: 'Vol de vie', pc: true },
  MAGICAL_LIFESTEAL: { nom: 'Vol de vie magique', court: 'Vol de vie mag.', pc: true },
  OMNIVAMP: { nom: 'Omnivampirisme', court: 'Omnivamp.', pc: true },
  HEAL_AND_SHIELD_POWER: { nom: 'Soins et boucliers', court: 'Soins/bouc.', pc: true },
  TENACITY: { nom: 'Ténacité', court: 'Ténacité' },
  MOVEMENT_SPEED: { nom: 'Vitesse de déplacement', court: 'Déplacement', pc: true },
  MANA: { nom: 'Mana', court: 'Mana' },
  BASE_MANA_REGENERATION: { nom: 'Régénération de mana', court: 'Régén. mana', pc: true },
  BASE_HEALTH_REGENERATION: { nom: 'Régénération de PV', court: 'Régén. PV', pc: true },
  GOLD_PER_SECOND: { nom: 'Or par seconde', court: 'Or/s' },
};
export const ORDRE_STATS = Object.keys(STATS);
export const PROFILS = { ASSASSIN: 'Assassin', COMBATTANT: 'Combattant', MAGE: 'Mage', TIREUR: 'Tireur', SUPPORT: 'Support', TANK: 'Tank' };
export const CLASSES = { TANK: 'Tank', FIGHTER: 'Combattant', MAGE: 'Mage', ASSASSIN: 'Assassin', SHARPSHOOTER: 'Tireur', SUPPORT: 'Support', EXECUTIONER: 'Exécuteur', ENCHANTER: 'Enchanteur', WARDEN: 'Protecteur', CATCHER: 'Attrapeur' };
export const ROLES = { JUNGLE: 'Jungle', OFFLANE: 'Offlane', MIDLANE: 'Mid', CARRY: 'Carry', SUPPORT: 'Support' };
export const EN_ROLE = { JUNGLE: 'En jungle', OFFLANE: 'En offlane', MIDLANE: 'Au mid', CARRY: 'En carry', SUPPORT: 'En support' };
export const RARETES = { COMMON: 'Commun', UNCOMMON: 'Peu commun', RARE: 'Rare', EPIC: 'Épique', LEGENDARY: 'Légendaire' };
export const GENRES = { fini: 'Items finis', composant: 'Composants', blason: 'Blasons', conso: 'Consommables et balises' };
export const UTILITES = {
  AS: 'Anti-soin', AT: 'Anti-armure et anti-PV', AB: 'Anti-bouclier', RP: 'Résister au physique', RM: 'Résister à la magie', PU: 'Échapper aux contrôles',
  SU: 'Survivre', SO: 'Se soigner', EQ: "Aider l'équipe", MO: 'Se déplacer', CO: 'Contrôler, ralentir', ZO: 'Dégâts de zone', BU: 'Gros dégâts rapides',
  DP: 'Dégâts dans la durée', IM: "Effets à l'impact", CR: 'Coups critiques', PO: 'Harceler de loin', RE: 'Recharger plus vite',
  EV: 'Grandir avec la partie', FA: 'Farm et or',
};
// Ce que l'effet d'un item rend plus fort, plus rapide, ou complète d'un bonus. Aucun item du jeu ne vise la compétence principale ou secondaire.
export const RENFORCE = { BA: 'Attaques de base', CP: 'Compétences', AC: 'Attaque après une compétence', AL: 'Compétence alternative', UL: 'Ultime' };
export const NOTES = { 3: 'Excellent', 2: 'Bon', 1: 'Selon la partie' };
export const TOUCHES = { BASIC: 'Attaque de base', PRIMARY: 'Principale', SECONDARY: 'Secondaire', ALTERNATE: 'Alternative', ULTIMATE: 'Ultime', PASSIVE: 'Passif' };

export const nombre = (v, max = 2) => Number(v).toLocaleString('fr-FR', { maximumFractionDigits: max });
export const valeurStat = (s, v) => (STATS[s]?.pc ? `${nombre(v)} %` : nombre(v));
export const genre = (i) => (i.type === 'CREST' ? 'blason' : i.type === 'ACTIVE' || i.type === 'TRINKET' ? 'conso' : i.rarete === 'EPIC' ? 'fini' : 'composant');
export const sansAccent = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/œ/g, 'oe').toLowerCase().trim();
const et = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`);
export const enumerer = et;
export const statsTriees = (stats) => ORDRE_STATS.filter((s) => stats[s]).map((s) => [s, stats[s]]);
const bas = (s) => STATS[s].nom.replace(/^(?!PV)./, (c) => c.toLowerCase());
export const ligneStats = (stats) => statsTriees(stats).map(([s, v]) => `+${valeurStat(s, v)} ${bas(s)}`).join(', ');
// « de la puissance physique », « des PV », « de l'armure »
export const partitif = (s) => {
  if (s === 'HEALTH') return 'des PV';
  if (s === 'HEAL_AND_SHIELD_POWER') return 'des soins et boucliers plus forts';
  if (['GOLD_PER_SECOND'].includes(s)) return "de l'or par seconde";
  if (/^[aeiouéo]/i.test(bas(s))) return `de l'${bas(s)}`;
  return `${['MANA', 'LIFESTEAL', 'MAGICAL_LIFESTEAL'].includes(s) ? 'du' : 'de la'} ${bas(s)}`;
};
