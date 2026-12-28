// Fonctions partagées par le robot et les contrôles.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
export const chemin = (...p) => join(RACINE, ...p);
export const lire = (f, defaut) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : defaut);

// Écriture en deux temps : le fichier en place n'est jamais à moitié écrit.
export function ecrire(f, donnees, { compact = false } = {}) {
  const tmp = f + '.tmp';
  writeFileSync(tmp, JSON.stringify(donnees, null, compact ? 0 : 1) + '\n');
  renameSync(tmp, f);
}

export const empreinte = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 10);

const ICONES = {
  ADIconOrange: 'puissance physique', APIconBlue: 'puissance magique', HealthIconGreen: 'PV', ManaBlue: 'mana', PhysPen: 'pénétration physique',
  ArmorOrange: 'armure physique', MRIcon: 'armure magique', BonusDamage: 'dégâts bonus', HasteIconWhite: 'accélération', AbilityHaste: 'accélération',
  ASIconOrange: "vitesse d'attaque", AttackSpeedIcon: "vitesse d'attaque", CritIconGold: 'coup critique',
};

// Les textes du jeu contiennent un balisage maison : on le ramène à du texte simple.
export function nettoyer(t) {
  return (t || '')
    .replace(/<img id="?(\w+)"?\s*\/?>(<\/\w*>)?/g, (_, i) => ` ${ICONES[i] || ''}`)
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/?[A-Za-z_]*>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\(\s+/g, '(')
    .trim();
}
