// Compare les chiffres d'une compétence en français avec ceux du texte officiel anglais.
//   node scripts/nombres.mjs 1     contrôle textes/competences-1.txt
import { readFileSync } from 'node:fs';
import { chemin, lire } from './commun.mjs';

const LONGUE = 6; // au-delà, une liste (une valeur par niveau de héros) peut s'écrire « de la première à la dernière »
// Coquilles repérées dans le texte officiel : [écrit par le jeu, lu par le contrôle]. Khaimera : une 19e valeur « -1.5 » collée à la 18e.
// Satariel : « Levels 1/0 » pour 1/10, comme l'écrivent les notes du patch 1.17.
const COQUILLES = [['/1.38/1.54-1.5(', '/1.38/1.54('], ['at Levels 1/0.', 'at Levels 1 and 10.']];
const net = (s) => s.split('/').map((x) => String(Number(x))).join('/');
const suites = (t) => [...t.matchAll(/\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*/g)].map((m) => net(m[0]));

export function comparerNombres(anglais, francais) {
  for (const [a, b] of COQUILLES) anglais = anglais.replace(a, b);
  const fr = suites(francais.replace(/(\d),(\d)/g, '$1.$2')), pb = [];
  // « 6%/7%/8% » est la même liste que « 6/7/8 % », à condition que le français la donne en entier.
  anglais = anglais.replace(/\d+(?:\.\d+)?%?(?:\/\d+(?:\.\d+)?%?)+/g, (s) => fr.includes(net(s.replaceAll('%', ''))) ? s.replaceAll('%', '') : s);
  const en = suites(anglais);
  const permis = new Set(en), voulu = [];
  for (const s of en) {
    const v = s.split('/');
    if (v.length > LONGUE) { permis.add(v[0]); permis.add(v.at(-1)); if (!fr.includes(s)) voulu.push(v[0], v.at(-1)); } else voulu.push(s);
  }
  for (const s of new Set(voulu)) if (!fr.includes(s)) pb.push(`manque ${s}`);
  for (const s of new Set(fr)) if (!permis.has(s)) pb.push(`en trop ${s}`);
  return pb;
}

// Format : @Héros puis une ligne par compétence, « =compétence: phrase / phrase / phrase ».
export function lireCompetences(texte) {
  const H = {}, erreurs = []; let h = null;
  for (const l of texte.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('//'))) {
    if (l.startsWith('@')) { const id = l.slice(1); if (H[id]) erreurs.push(`${id} en double`); h = H[id] = {}; continue; }
    const m = l.match(/^=([^:]+?)\s*:\s*(.+)$/);
    if (!m || !h) { erreurs.push(`ligne illisible : ${l.slice(0, 80)}`); continue; }
    if (h[m[1]]) erreurs.push(`${m[1]} en double`);
    h[m[1]] = m[2].split(' / ').map((x) => x.trim()).filter(Boolean);
  }
  return { H, erreurs };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = process.argv[2], jeu = lire(chemin('data/jeu.json'));
  const attendus = [...readFileSync(chemin(`textes/heros-${n}.txt`), 'utf8').matchAll(/^@([^|\n]+)/gm)].map((m) => m[1]);
  const { H, erreurs } = lireCompetences(readFileSync(chemin(`textes/competences-${n}.txt`), 'utf8'));
  for (const id of Object.keys(H)) if (!attendus.includes(id)) erreurs.push(`${id} : pas dans ce lot`);
  let bons = 0;
  for (const id of attendus) {
    if (!H[id]) { erreurs.push(`${id} : héros absent`); continue; }
    const comp = jeu.heros.find((x) => x.id === id).competences;
    for (const k of Object.keys(H[id])) if (!comp.some((c) => c.id === k)) erreurs.push(`${id} : compétence inconnue ${k}`);
    for (const c of comp) {
      const t = H[id][c.id]; if (!t) { erreurs.push(`${id}/${c.id} : absente`); continue; }
      const pb = comparerNombres(c.texte, t.join(' ')); if (pb.length) erreurs.push(`${id}/${c.id} : ${pb.join(', ')}`); else bons++;
    }
  }
  console.log(`${bons} compétences justes.`); if (erreurs.length) { console.log(erreurs.join('\n')); process.exit(1); }
}
