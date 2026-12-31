# PredItems

Apprendre les items de Predecessor : quiz à partir des images, encyclopédie en français, synergies par héros et créateur de build.

**L'app : https://pintokev.github.io/PredItems/**

Projet de fan non officiel, gratuit et sans publicité, ni affilié à Omeda Studios ni approuvé par le studio. Predecessor, ses images et ses textes appartiennent à Omeda Studios. Données : [pred.gg](https://pred.gg). Noms français : [PredForge](https://predforge.fr).

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm ci` | installer les outils |
| `npm run maj` | récupérer la dernière version du jeu |
| `npm run textes` | compiler les textes français (`textes/`) |
| `node scripts/ordres.mjs` | relever l'ordre des compétences et les items les plus joués, par héros et par rôle (à chaque patch) |
| `npm run controle` | vérifier tout le contenu |
| `npm run site` | préparer le dossier `site/` |
| `npm test` | lancer les tests |

Après un patch, l'app affiche « à revoir » sur ce qui a changé. Une fois les fichiers de `textes/` relus, `node scripts/compiler.mjs Grux Rebirth` marque ces textes comme à jour (`tout` pour l'ensemble).
