import { app, rangement } from '../etat.js';
import { h, annoncer, feuille } from '../dom.js';
import { sansAccent } from '../termes.js';

let installation = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installation = e; });
const installee = () => matchMedia('(display-mode: standalone)').matches;

export function vuePlus(vue) {
  const D = app.D, ligne = (href, nom, sous) => h('a', { href }, h('span.nom', nom), h('span.sous', sous));
  vue.replaceChildren(h('div', h('h1', 'Plus'), h('div.menu.section',
    ligne('#/nouveautes', 'Nouveautés du patch', D.nouveautes ? `Ce qui a changé entre la ${D.nouveautes.de} et la ${D.nouveautes.a}` : `Version ${D.version}`),
    ligne('#/eternels', 'Éternels et bénédictions', 'Le pouvoir que tu choisis avant la partie'), ligne('#/augments', 'Augments', 'Les trois améliorations de chaque héros'), ligne('#/lexique', 'Lexique', 'Les mots du jeu expliqués simplement'), ligne('#/comparer', 'Comparer deux items', 'Stats et effets côte à côte'),
    !installee() && h('button', { type: 'button', id: 'installer', onclick: async () => { if (installation) { installation.prompt(); await installation.userChoice; installation = null; } else feuille("Installer l'app", h('div.prose', h('p', "Sur Android, avec Chrome : ouvre le menu à trois points, puis « Ajouter à l'écran d'accueil » ou « Installer l'application »."), h('p', "Sur PC, avec Chrome ou Edge : clique sur l'icône d'installation à droite de la barre d'adresse."))); } }, h('span.nom', "Installer l'app"), h('span.sous', "Sur l'écran d'accueil, et utilisable sans connexion")),
    h('button', { type: 'button', id: 'effacer-quiz', onclick: () => { const d = feuille('Remettre le quiz à zéro ?', [h('p', 'Tous les items seront de nouveau considérés comme jamais vus. Tes builds ne changent pas.'), h('div.section.rang', h('button.bouton.or', { type: 'button', onclick: () => { rangement.ecrire('quiz', null); d.close(); annoncer('Le quiz repart de zéro.'); } }, 'Remettre à zéro'), h('button.bouton.nu', { type: 'button', onclick: () => d.close() }, 'Garder ma progression'))]); } }, h('span.nom', 'Remettre le quiz à zéro'), h('span.sous', 'Oublier les réponses enregistrées sur cet appareil')),
    ligne('#/admin', 'Admin', app.cle ? 'Clé active sur cet appareil' : 'Corriger les noms et les synergies'), ligne('#/a-propos', 'À propos', `Données de la version ${D.version}, sources et mentions`))));
}

export function vueLexique(vue) {
  const zone = h('dl.lexique'); let q = '';
  const tracer = () => { const m = sansAccent(q), l = app.D.lexique.filter((t) => sansAccent(`${t.terme} ${t.en} ${t.formes.join(' ')}`).includes(m)).sort((a, b) => a.terme.localeCompare(b.terme, 'fr')); zone.replaceChildren(...(l.length ? l.flatMap((t) => [h('dt', t.terme, t.en && t.en !== t.terme && h('span', t.en)), h('dd', t.def)]) : [h('p.attente', 'Aucun mot ne correspond.')])); };
  const champ = h('input', { type: 'search', placeholder: 'Mot français ou anglais', 'aria-label': 'Chercher un mot', autocomplete: 'off', oninput: () => { q = champ.value; tracer(); } });
  vue.replaceChildren(h('div', h('h1', 'Lexique'), h('div.recherche', champ), zone)); tracer();
}

export function vueAPropos(vue) {
  const D = app.D, non = [...D.items.values()].filter((i) => !i.nomOfficiel && !i.nomCorrige).length;
  const jour = new Date(`${D.sortie}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  vue.replaceChildren(h('div.prose', h('h1', 'À propos'), h('p', `PredItems utilise les données de Predecessor ${D.version}, sortie le ${jour}. L'app vérifie chaque jour s'il y a un nouveau patch.`),
    h('h2', 'Projet de fan'), h('p', "PredItems est un projet de fan non officiel, gratuit et sans publicité. Il n'est ni affilié à Omeda Studios, ni approuvé par le studio. Predecessor, ses images et ses textes appartiennent à Omeda Studios."),
    h('h2', 'Sources'), h('p', 'Chiffres, effets et images : ', h('a', { href: 'https://pred.gg', target: '_blank', rel: 'noopener noreferrer' }, 'pred.gg'), '. Noms français : ', h('a', { href: 'https://predforge.fr', target: '_blank', rel: 'noopener noreferrer' }, 'PredForge'), `, d'après le jeu en version 1.12.4. ${non} noms récents sont des traductions de l'app et peuvent différer de ton jeu.`),
    h('p', "Augments, Éternels et bénédictions : leurs noms français sont tous des traductions de l'app, car le jeu ne les publie pas. Le nom anglais est toujours écrit à côté. Les choix marqués « Souvent joué » viennent des parties relevées par ", h('a', { href: 'https://statz.gg', target: '_blank', rel: 'noopener noreferrer' }, 'statz.gg'), ', page du patch 1.19 consultée en décembre 2026.'),
    h('p', `Compétences à monter : l'ordre est le plus joué dans les parties du patch ${app.D.patchOrdres} relevées par statz.gg, et l'explication est écrite pour l'app à partir des chiffres du jeu. Les items « très joués », « souvent joués » ou « parfois joués » dans un rôle viennent des mêmes parties. Joué ne veut pas dire meilleur : c'est ce que les autres achètent. Quand un héros est trop peu joué dans un rôle, l'app regarde ceux qui lui ressemblent, et le dit.`),
    h('p', 'Les textes français et les synergies ont été rédigés par Claude, une IA, à partir des compétences des héros, des effets des items, des guides publics de la communauté et des notes de patch. Ce sont des conseils, pas des vérités : si quelque chose te semble faux, fais confiance au jeu.'),
    h('h2', 'Tes données'), h('p', "Ta progression et tes builds restent sur cet appareil. L'app ne collecte rien et n'utilise aucun traceur. Elle est hébergée par GitHub.")));
}
