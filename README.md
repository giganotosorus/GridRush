# GridRush

Mode de jeu Word Bomb (application « Game mode », client dessiné) : une grille de 4x4 lettres, tous les joueurs ont la même, et on relie des lettres voisines pour former des mots du dictionnaire de la salle. À la fin de chaque manche, le dernier est éliminé, jusqu'à ce qu'il n'en reste qu'un.

## Lancer

1. Dans l'onglet Applications de https://wordbomb.io/bots, active **Game mode** sur l'application. Sur sa page Game mode, règle **Minimum to start** (1 permet de jouer seul) et **Maximum seats**.
2. Mets la clé dans `.env` : `WORDBOMB_APP_TOKEN=wbb_...` (ou `WORDBOMB_KEY`), et le chemin de la base de mots : `WORDS_DB_PATH=...` (voir « La base de mots »).
3. `npm install`, puis :
   - `npm start` : construit le client et lance l'application.
   - `npm run dev` : pareil, mais le client est reconstruit et renvoyé aux salles ouvertes à chaque sauvegarde.
4. Dans une salle Word Bomb, l'hôte choisit le mode App, puis GridRush, et l'option **Mode** : Classique (par défaut) ou Infini.

Autres commandes : `npm test`, `npm run typecheck`, `npm run freq` (voir plus bas).

## Règles

Deux modes, au choix de l'hôte dans les réglages de la salle (option « Mode », `src/shared/options.ts`) : classique et infini. Le barème et le tracé sont les mêmes.

| Lettres | Points |
|---|---|
| 3 | 1 |
| 4 | 6 |
| 5 | 8 |
| 6 | 10 |
| 7 | 12 |
| 8 et + | 14 |

- On glisse (souris ou doigt) de case en case, diagonales comprises, chaque case une fois par mot. Revenir sur l'avant-dernière case annule la dernière. Relâcher envoie le mot.
- Le mot est jugé par le serveur Word Bomb dans la langue du joueur. Un mot accepté sans ses accents compte aussi (les dictionnaires du jeu sont déjà sans accents pour la plupart des langues).
- Case dorée : +3 si le chemin passe par elle (la même lettre ailleurs ne donne rien). Sa lettre est tirée dans le quart le plus rare de l'alphabet et n'apparaît qu'une fois dans la grille.
- Si plusieurs joueurs trouvent le même mot, chacun marque.
- Case « Qu » : dans une langue qui a des U, un Q est toujours collé à son U sur la même case. Elle vaut QU ou Q seul, n'importe où dans le mot (QUI, CINQ, COQS) : le client fait juger les formes une par une (en fin de mot, Q seul d'abord, puisqu'aucun mot ne finit par QU), et la première acceptée compte ; une forme déjà placée est sautée, si bien qu'en retraçant le chemin après QUI on peut placer QI. Les points et le minimum de 3 lettres comptent les lettres du mot accepté (QUE = 3 lettres sur 2 cases).
- Une manche : 3 s de compte à rebours, 90 s de jeu, 15 s de récap. Le score repart de 0 à chaque manche.
- Le dernier de la manche est éliminé ; en cas d'égalité à la dernière place, personne ne l'est. Les éliminés regardent la suite.
- Un joueur qui quitte ou passe spectateur en cours de partie abandonne. S'il ne reste qu'un joueur, il gagne tout de suite.
- Seul au départ : une manche, puis fin.
- À deux au départ (duel) : les points ne se cumulent pas d'une manche à l'autre. Le meilleur score de la manche la gagne (égalité : elle ne compte pour personne) ; le premier à 2 manches gagnées l'emporte (`CONFIG.duelWins`). Le duel final d'une partie à 3 ou plus reste en une manche.
- Un joueur qui arrive en cours de partie regarde jusqu'à la suivante.
- Langues : seulement celles à alphabet latin. Ailleurs, le client affiche « Langue non prise en charge ».

### Mode infini

- Une seule grille, sans limite de temps (le chrono affiche le temps écoulé). Chacun voit, pour tout le monde, ses mots sur le nombre de mots possibles (X / N).
- Les mots possibles sont ceux de la base de mots que l'on peut tracer sur la grille (`GridSolver`). Un mot accepté qui n'y était pas devient possible (N augmente) ; un mot possible refusé par le serveur ne l'est plus (N baisse).
- La partie s'arrête dès qu'un joueur a placé tous les mots possibles, ou quand plus personne ne cherche : chacun peut abandonner (bouton « Abandonner », deux clics), et partir ou passer spectateur compte comme un abandon. Un joueur qui a abandonné reste classé avec ses mots.
- À la fin, tous les mots sont révélés, groupés par longueur, avec qui les a trouvés (les autres en pointillés).
- Classement au nombre de mots, puis aux points, puis au premier arrivé à son score. Le nombre de mots est le score envoyé à Word Bomb.
- Pas de base pour la langue de la salle (ou pas de base du tout) : « Mode infini indisponible », le classique marche toujours.

## La base de mots

Une base SQLite qui vit hors du projet, avec la structure de celle de GigaBot-WB (`words`, `lang`, `word_lang`, `word_cat`), lue avec better-sqlite3. Son chemin est `WORDS_DB_PATH` dans `.env` (absolu, ou relatif à la racine du projet).

- Mode infini : les mots de la langue de la salle sont lus une fois (environ 200 ms pour 400 000 mots), puis gardés en mémoire, triés.
- Dans les deux modes, chaque verdict du serveur Word Bomb corrige la base, dans la langue du joueur : un mot accepté absent est ajouté (sans ses accents s'il n'a été accepté que sans eux), un mot refusé présent est retiré de la langue (avec ses catégories dans cette langue ; un mot qui n'appartient plus à rien disparaît de `words`). Une langue absente de la table `lang` n'est jamais créée.
- Ce qu'un autre process change dans la base n'apparaît dans la mémoire de GridRush qu'au redémarrage.

## Sons

Générés en Web Audio par le client (aucun fichier audio), dans `client/src/audio/` :

- `SoundEngine` : synthèse de bas niveau, volume, et déblocage de l'audio au premier geste du joueur (le navigateur l'exige).
- `GameSounds` : les bruitages.
- `SoundDirector` : décide quand les jouer, à partir de l'état. Rien n'est joué pour ce qui s'est passé avant l'arrivée du joueur.

| Moment | Son |
|---|---|
| Mot accepté | deux notes douces (gamme pentatonique), plus aiguës pour un mot long, légèrement variées à chaque fois ; une note dorée en plus via la case bonus |
| Mot refusé (dictionnaire, déjà trouvé, 2 lettres) | « bloup » grave et bref ; un simple clic sur une case reste silencieux |
| 10 dernières secondes | un tic par seconde, un peu plus aigu sur les 3 dernières |
| Fin d'une manche | trois notes qui descendent |
| Gagnant connu | arpège puis accord tenu (après le son de fin de manche si c'était la dernière) |

Les sons suivent le volume de jeu de Word Bomb (`wb.volume`). Le bouton haut-parleur de l'en-tête les coupe, mais le client ne peut rien stocker : le réglage est perdu au rechargement.

## Les lettres

`data/letter-frequencies.json` compte les occurrences de chaque lettre dans chaque dictionnaire de la base de GigaBot-WB. Il est calculé une fois avec `npm run freq` (chemin de la base en argument, par défaut `../GigaBot-WB/db/app.db`).

- Langue présente dans ce fichier : lettres tirées selon leur fréquence. Seules sont gardées les lettres latines qui pèsent au moins 0,05 % des occurrences, pour écarter le bruit (kanas dans le dico anglais, W en français…).
- Langue absente : tirage uniforme parmi les lettres de `bot.words.info`. Pour choisir la lettre bonus, la rareté est estimée une fois par `bot.words.count` (environ 26 appels) et gardée dans `data/estimated-frequencies.json`.
- Une grille est retirée tant qu'elle n'a pas entre 4 et 8 voyelles, qu'elle a plus de 3 fois une même lettre, plus d'une case Qu, ou une case bonus qui touche moins de 2 voyelles.

Tous les réglages sont dans `src/config.ts`.

## Structure

```
src/
  main.ts, App.ts          connexion et enregistrement du mode (bot.mode)
  config.ts                durées et règles de génération
  shared/protocol.ts       état public, vue privée et évènements, partagés avec le client
  shared/qu.ts             la case Qu et les formes d'un mot, partagées avec le client
  shared/options.ts        l'option « Mode » de l'hôte, partagée avec le client
  game/GridRushGame.ts     une salle : choix du mode, minuteurs, fin de partie, apprentissage de la base
  game/Match.ts            une partie (classe de base) et ce que la salle lui fournit
  game/ClassicMatch.ts     mode classique : manches, récaps, éliminations, duel
  game/InfiniteMatch.ts    mode infini : une grille, abandons, révélation
  game/Tournament.ts       joueurs en lice, sortis, classement final
  game/Round.ts            une manche : jugement des mots, classement
  game/PlayerRound.ts      les mots d'un joueur dans une manche
  game/EliminationPolicy.ts qui est éliminé
  game/Scoring.ts          barème
  grid/Grid.ts             grille, voisinage, validation d'un chemin
  grid/GridGenerator.ts    tirage équilibré
  lang/                    fréquences des lettres par langue
  dict/                    base de mots (better-sqlite3), dictionnaires en mémoire, solveur de grille
client/
  public/                  index.html, style.css
  src/GridRushClient.ts    contrôleur : wb → vues
  src/views/               en-tête et scores, grille (glisser), mot en cours, mots, récap, fin, révélation, boutons muet et abandon
  src/audio/               sons (Web Audio)
scripts/                   build du client (esbuild), mode dev, calcul des fréquences
test/                      tests de la logique et d'une partie simulée
```

Le process est seul juge : le client envoie le mot et son chemin (`wb.submit(mot, { path })`), le process vérifie que le chemin est valide sur la grille et qu'il forme bien ce mot, puis applique le verdict du dictionnaire. Les mots d'un joueur restent dans sa vue privée pendant la manche, et ne deviennent publics qu'au récap.
