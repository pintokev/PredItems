// Télécharge les images manquantes, les recadre, les allège et relève leur couleur dominante.
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { IMAGES } from './source.mjs';
import { chemin } from './commun.mjs';

async function chercher(id) {
  const r = await fetch(`${IMAGES}${id}.webp`, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`image ${id} : ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

const REGLAGES = {
  // Les icônes d'items ont une large marge vide : on garde les 74 % du centre.
  items: { garde: 0.74, cote: 176, qualite: 82 },
  heros: { garde: 1, cote: 192, qualite: 78 },
  competences: { garde: 0.86, cote: 80, qualite: 80 },
  eternels: { garde: 0.8, cote: 320, qualite: 78 },
  // Pictogrammes blancs sur fond transparent, parfois plus hauts que larges : on les garde entiers.
  atouts: { entier: true, cote: 176, qualite: 80 },
};

export async function image(id, genre, centre = [0.5, 0.5]) {
  const sortie = chemin('img', genre, `${id}.webp`);
  if (existsSync(sortie)) return false;
  const { garde, cote, qualite, entier } = REGLAGES[genre];
  const brut = sharp(await chercher(id));
  if (entier) {
    const net = await brut.trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
    await sharp(net).resize(cote - 16, cote - 16, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).extend({ top: 8, bottom: 8, left: 8, right: 8, background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: qualite, alphaQuality: 80 }).toFile(sortie);
    return true;
  }
  const { width: l, height: h } = await brut.metadata();
  const c = Math.round(Math.min(l, h) * garde);
  await brut.extract({ left: Math.round((l - c) * centre[0]), top: Math.round((h - c) * centre[1]), width: c, height: c })
    .resize(cote, cote).webp({ quality: qualite, alphaQuality: 80 }).toFile(sortie);
  return true;
}

// Teinte moyenne pondérée par la saturation : c'est la lueur propre à l'item.
export async function teinte(id) {
  const { data, info } = await sharp(chemin('img', 'items', `${id}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let r = 0, v = 0, b = 0, p = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const a = data[i + 3] / 255;
    const max = Math.max(data[i], data[i + 1], data[i + 2]), min = Math.min(data[i], data[i + 1], data[i + 2]);
    if (a < 0.15 || max < 40) continue;
    const poids = a * ((max - min) / max) ** 1.5 + 0.002;
    r += data[i] * poids; v += data[i + 1] * poids; b += data[i + 2] * poids; p += poids;
  }
  if (!p) return '#8aa0ab';
  // On ramène à une luminosité lisible sur fond sombre.
  const k = 205 / Math.max(r / p, v / p, b / p, 1);
  return '#' + [r, v, b].map((x) => Math.min(255, Math.round((x / p) * k)).toString(16).padStart(2, '0')).join('');
}
