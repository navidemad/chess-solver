# Coup d'œil

**[Ouvrir l'app](https://navidemad.github.io/chess-solver/)** (à ouvrir sur un téléphone, puis « Sur l'écran d'accueil »)

Filme un vrai échiquier avec ton téléphone : le meilleur coup s'affiche dessus. Chaque coup proposé porte une icône de
qualité (meilleur, seul bon coup, imprécis, gaffe…) et dit ce qu'il fait (« Attaque la dame »). Touche un coup pour voir
la suite, numérotée sur l'échiquier. Tout tourne dans le navigateur, aucune image ne quitte le téléphone.

Pour l'analyse et l'entraînement : se faire aider pendant une partie officielle ou en ligne est de la triche.

## Lancer

```bash
mise install     # Node et aube
aube install
aube run dev     # http://localhost:5173
aube run check   # types, tests, build
```

Chaque changement sur `main` est vérifié puis mis en ligne sur GitHub Pages (`.github/workflows/site.yml`). C'est un
simple site statique, qui marche sur n'importe quel hébergeur en HTTPS (la caméra l'exige). Le service worker ajoute
les deux en-têtes (COOP, COEP) qui permettent à la lecture d'utiliser plusieurs cœurs.

## Comment ça marche

| Étape | Code |
| --- | --- |
| Trouver le plateau, le recadrer, lire les 64 cases | `src/vision/boardReader.ts` |
| Remettre l'image d'aplomb si le téléphone était tourné, et redresser un plateau vu de côté | `src/vision/geometry.ts`, `src/vision/framing.ts`, `src/vision/frame.ts` |
| Faire tourner le modèle sur la puce graphique si elle est plus rapide | `src/vision/fastestModel.ts` |
| Filmer, et lire chaque image avec un cadrage différent | `src/vision/film.ts` |
| Imposer les règles (un roi par camp, pas de pion sur les bords, promotions rares) | `src/vision/reading.ts` |
| Ignorer les mains et le flou, suivre les coups et le trait, retenir les corrections | `src/vision/positionTracker.ts` |
| Calculer les coups | `src/engine/engine.ts` |
| Poser les flèches en perspective sur l'image | `src/vision/geometry.ts`, `src/ui/Marks.tsx` |
| Juger chaque coup (seuils de Lichess) et dire ce qu'il fait | `src/chess/advice.ts` |

Le gros du calcul est déjà en WebAssembly : le modèle (LiteRT), Stockfish et les règles des échecs. TypeScript ne fait
que le lien et l'écran.

Au démarrage, le modèle est essayé sur le processeur et sur la puce graphique (WebGPU). La puce n'est gardée que si elle
est plus rapide et donne les mêmes résultats ; si elle lâche en route, le processeur prend le relais. Sur un Mac, une
image prend 4 ms au lieu de 22. Le fichier du modèle a été adapté pour WebGPU avec `tools/flatten-head.py`, sans changer
ses poids.

## Limites

- Le modèle se trompe parfois d'une case, même en étant sûr de lui. Sur une photo, « Vérifier »
  passe en revue les cases douteuses ; « Corriger » sert à rectifier les autres ; en mode caméra, la correction est retenue.
- Filmé très bas, le plateau a des pièces cachées derrière d'autres : l'app demande alors de monter le téléphone.
- Avec des pièces au dessin inhabituel, la lecture se trompe souvent. Avec très peu de pièces, elle peut se tromper de
  sens : « Corriger » permet de tourner le plateau.
- Une image ne dit pas qui doit jouer : au départ ce sont les blancs, puis le trait suit les coups filmés.
- Le roque est supposé permis si le roi et la tour sont sur leur case de départ.

## Licences

GPL-3.0-or-later, à cause de [Stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0). La lecture vient de
[@chesscam/recorder](https://github.com/Pbatch/ChessCamRecorder) (MIT) et de son modèle
[chesscam-mobilenetv4](https://huggingface.co/PBatch23888/chesscam-mobilenetv4) (MIT, sources des données dans
`public/models/NOTICE`, dont certaines réservées à un usage non commercial).
