import { app, rangement } from './etat.js';
import { annoncer, fermerFeuilles, h } from './dom.js';
import { fusionner } from './fusion.js';
import { vueQuiz, toucheQuiz } from './vues/quiz.js';
import { vueItems, vueComparer, vueNouveautes, large } from './vues/items.js';
import { vueHeros } from './vues/heros.js';
import { vueBuilds, vueBuild } from './vues/builds.js';
import { vuePlus, vueLexique, vueAPropos } from './vues/plus.js';
import { vueAdmin } from './vues/admin.js';
import { vueEternels, vueAugments } from './vues/atouts.js';

const ROUTES = {
  quiz: [vueQuiz, 'quiz', 'Quiz'], items: [vueItems, 'items', 'Items'], comparer: [vueComparer, 'items', 'Comparer'], eternels: [vueEternels, 'items', 'Éternels'], augments: [vueAugments, 'items', 'Augments'], heros: [vueHeros, 'heros', 'Héros'], builds: [vueBuilds, 'builds', 'Builds'], build: [vueBuild, 'builds', 'Build'],
  plus: [vuePlus, 'plus', 'Plus'], nouveautes: [vueNouveautes, 'plus', 'Nouveautés'], lexique: [vueLexique, 'plus', 'Lexique'], admin: [vueAdmin, 'plus', 'Admin'], 'a-propos': [vueAPropos, 'plus', 'À propos'],
};
const vue = document.getElementById('vue');
let precedente = null; const hauteurs = new Map();

function afficher() {
  const [nom, ...p] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [f, onglet, titre] = ROUTES[nom] || ROUTES.quiz;
  if (precedente !== null) hauteurs.set(precedente, scrollY);
  fermerFeuilles();
  f(vue, p);
  const cible = (nom === 'items' && app.D.items.get(p[0])?.fr) || (nom === 'eternels' && app.D.atouts.get(`Eternal_${p[0]}`)?.fr) || ((nom === 'heros' || nom === 'build') && app.D.heros.get(p[0])?.nom) || titre;
  document.title = `${cible}, PredItems`;
  for (const a of document.querySelectorAll('.onglet')) a.toggleAttribute('aria-current', a.dataset.onglet === onglet);
  const h1 = location.hash || '#/quiz';
  // Sur PC, changer de fiche ne doit pas faire remonter la liste.
  const memeListe = large.matches && nom === 'items' && /^#\/items/.test(precedente || '');
  scrollTo(0, memeListe ? scrollYAvant : retourArriere ? hauteurs.get(h1) || 0 : 0);
  if (nom === 'heros' && p[1] && !(retourArriere && hauteurs.has(h1))) document.getElementById(`${p[1]}-heros`)?.scrollIntoView({ block: 'start' });
  if (precedente !== null && !memeListe) vue.focus({ preventScroll: true });
  precedente = h1; retourArriere = false;
}
let retourArriere = false, scrollYAvant = 0;
addEventListener('scroll', () => { scrollYAvant = scrollY; }, { passive: true });
addEventListener('popstate', () => { retourArriere = true; });
document.addEventListener('click', (e) => { if (e.target.closest?.('a')) setTimeout(() => { retourArriere = false; }); }, true);

const lire = async (f) => { const r = await fetch(`data/${f}.json`); if (!r.ok) throw new Error(`${f} : ${r.status}`); return r.json(); };

async function demarrer() {
  const [jeu, textes, synergies, lexique, corrections, nouveautes, atouts, roles, ordres] = await Promise.all(['jeu', 'textes', 'synergies', 'lexique', 'corrections', 'nouveautes', 'atouts', 'roles', 'ordres'].map(lire));
  app.refusionner = (c, redessiner = true) => { app.D = fusionner({ jeu, textes, synergies, lexique, nouveautes, atouts, roles, ordres, corrections: c }); if (redessiner) afficher(); };
  // Une correction tout juste enregistrée reste visible en attendant la remise en ligne du site.
  const locales = rangement.lire('corrections', null);
  const plusRecentes = locales?.maj && locales.maj > (corrections.maj || '');
  if (locales && !plusRecentes) rangement.ecrire('corrections', null);
  app.cle = rangement.lire('cle', null);
  for (const t of lexique) for (const f of [t.terme, ...t.formes]) app.formes.set(f.toLowerCase(), t);
  const formes = [...app.formes.keys()].sort((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  app.motif = new RegExp(`(?<![\\p{L}])(?:${formes.join('|')})(?![\\p{L}])`, 'giu');
  app.refusionner(plusRecentes ? locales : corrections, false);
  addEventListener('hashchange', afficher);
  large.addEventListener('change', afficher);
  addEventListener('keydown', toucheQuiz);
  afficher();
  document.documentElement.dataset.pret = 'oui';
}

function horsConnexion() {
  if (!('serviceWorker' in navigator)) return;
  const dejaLa = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((r) => { setInterval(() => r.update().catch(() => {}), 3600000); }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data === 'pret') { document.documentElement.dataset.horsConnexion = 'oui'; if (dejaLa) annoncer('Une mise à jour est prête.', { nom: 'Recharger', faire: () => location.reload() }); }
  });
}

demarrer().then(horsConnexion).catch((e) => { console.error(e); vue.replaceChildren(h('p.attente', "Les données n'ont pas pu être chargées. Vérifie ta connexion, puis ", h('a', { href: './' }, 'recharge la page'), '.')); });
