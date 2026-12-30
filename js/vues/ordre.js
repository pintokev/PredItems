// Dans quel ordre monter les compétences d'un héros : la priorité, le pourquoi, puis chaque niveau de 1 à 18.
import { app } from '../etat.js';
import { h, imgComp, riche } from '../dom.js';
import { TOUCHES, EN_ROLE, enumerer, nombre } from '../termes.js';
import { ordreCompetences, NIVEAU_MAX } from '../conseils.js';

const enRole = (r) => EN_ROLE[r].replace(/^./, (l) => l.toLowerCase()), touche = (c) => (TOUCHES[c.touche] || '').toLowerCase();
const RANGS = ['En premier', 'En deuxième', 'En dernier'];

export function blocOrdre(x, role, roles = [role]) {
  const o = ordreCompetences(x, role); if (!o) return null;
  const ligne = (c, rang, texte) => h('li', { 'data-monter': c.id }, imgComp(c, 44), h('div', h('p.haut', h('b', rang), ` ${c.en}${c.touche === 'ULTIMATE' ? '' : `, ${touche(c)}`}`), h('p.discret', texte)));
  const source = !o.parties ? 'Pas assez de parties relevées pour ce héros : cet ordre est une idée tirée de ses compétences.'
    : [`Ordre le plus joué ${enumerer(roles.map((r) => (r === role ? enRole(o.role) : enRole(r))))}, sur ${nombre(o.parties)} parties du patch ${app.D.patchOrdres} relevées par statz.gg${o.parties < 100 ? ' : c\'est peu, prends-le comme une piste' : ''}.`,
      !o.relevePourRole && `Pas de relevé pour ${x.nom} ${enRole(role)}.`, o.autre && `Un autre ordre est souvent joué (${o.autre.part} % des parties) : ${o.autre.liste.map((c) => c.en).join(', puis ')}.`].filter(Boolean).join(' ');
  return h('div.ordre-comp', { 'data-ordre': o.priorite },
    h('ol', o.ultime && ligne(o.ultime.comp, 'Ultime :', `Toujours dès que tu peux, aux niveaux ${enumerer(o.ultime.niveaux.map(String))}.`),
      o.liste.map((k, n) => ligne(k.comp, `${RANGS[n]} :`, `Au maximum au niveau ${k.niveaux.at(-1)}.`))),
    !o.ultime && h('p.discret', `L'ultime de ${x.nom} ne se monte pas : ses trois autres compétences ont ${o.liste[0].niveaux.length} niveaux chacune.`),
    o.raison && h('p.pourquoi-ordre', riche(o.raison)),
    o.aRevoir && h('p.revoir', `À revoir : une compétence de ${x.nom} a changé au patch ${app.D.version}.`),
    h('p.titre-niveaux', 'Niveau par niveau'),
    h('ol.niveaux-comp', { 'aria-label': 'Compétence à monter à chaque niveau' }, o.suite.map((c, n) => h('li', { class: c.touche === 'ULTIMATE' ? 'ultime' : '', 'data-niveau': String(n + 1) }, h('small', String(n + 1)), imgComp(c, 32, `Niveau ${n + 1} : ${c.en}`)))),
    h('p.discret.petit', source));
}

// Page d'un héros : un bloc par ordre différent. Les rôles qui se montent pareil sont réunis.
export function ordresHeros(x) {
  if (!x.ordre) return null;
  const parties = (r) => x.ordre.roles[r].parties, groupes = new Map();
  for (const r of Object.keys(x.ordre.roles).sort((a, b) => parties(b) - parties(a))) { const k = ordreCompetences(x, r).priorite; groupes.set(k, [...(groupes.get(k) || []), r]); }
  return [...groupes.values()].map((l) => [groupes.size > 1 && h('h3', enumerer(l.map(enRole)).replace(/^./, (c) => c.toUpperCase())), blocOrdre(x, l[0])]);
}

// Rappel en une ligne, en haut d'un build ; un appui descend jusqu'au détail.
export function rappelOrdre(x, role, aller) {
  const o = ordreCompetences(x, role); if (!o) return null;
  return h('button.rappel-ordre', { type: 'button', onclick: aller, 'aria-label': `Compétences à monter : ${o.liste.map((k) => k.comp.en).join(', puis ')}. Voir le détail` }, h('span', h('small', 'À monter en premier'), o.liste[0].comp.en), h('span.suite', { 'aria-hidden': 'true' }, o.liste.map((k, n) => [n > 0 && h('i', '›'), imgComp(k.comp, 34)])));
}
