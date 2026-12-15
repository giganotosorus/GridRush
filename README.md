# GridRush

Mode de jeu Word Bomb (application « Game mode », client dessiné) : une grille de 4x4 lettres (ou 5x5), tous les joueurs ont la même, et on relie des lettres voisines pour former des mots du dictionnaire de la salle. À la fin de chaque manche, le dernier est éliminé, jusqu'à ce qu'il n'en reste qu'un.

## Lancer

1. Dans l'onglet Applications de https://wordbomb.io/bots, active **Game mode** sur l'application. Sur sa page Game mode, règle **Minimum to start** (1 permet de jouer seul) et **Maximum seats**.
2. Mets la clé dans `.env` : `WORDBOMB_APP_TOKEN=wbb_...` (ou `WORDBOMB_KEY`), et le chemin de la base de mots : `WORDS_DB_PATH=...` (voir « La base de mots »).
3. `npm install`, puis :
   - `npm start` : construit le client et lance l'application.
   - `npm run dev` : pareil, mais avec `.env.dev` au lieu de `.env`, et le client est reconstruit et renvoyé aux salles ouvertes à chaque sauvegarde (voir « Développement »).
4. Dans une salle Word Bomb, l'hôte choisit le mode App, puis GridRush, et règle les options : **Mode** (Classique par défaut, 5x5, Infini ou Ranked), **Case dorée obligatoire** et **Interdire les mots de 3 lettres** (voir « Options »).

Autres commandes : `npm test`, `npm run typecheck`, `npm run freq` (voir plus bas).

### Développement

`npm run dev` lit `.env.dev` (copie `.env.dev.exemple`), jamais `.env` ; `npm start` lit `.env`, jamais `.env.dev`. Les deux sont ignorés par git.

- Une clé ne fait tourner qu'un process à la fois (le suivant attend avec `ALREADY_RUNNING`) : crée une deuxième application Word Bomb pour le dev, avec Game mode activé, et mets sa clé dans `.env.dev`. Le dev tourne alors en même temps que la prod, dans les salles qui choisissent l'application de dev.
- `WORDS_DB_PATH` : chaque verdict du serveur modifie la base. Fais pointer le dev vers une copie de la base de prod.
- `RANKED_RATINGS_PATH` : les élos du dev, par défaut `data/ranked-ratings.dev.json` (jamais le fichier de la prod).
- `STATS_DB_PATH` : les statistiques des joueurs du dev, par défaut `data/player-stats.dev.db` (jamais la base de la prod).
- `GRIDRUSH_RANKED_SAME_ACCOUNT=1` : en ranked, un compte peut s'affronter lui-même (deux salles dans deux onglets), pour tester seul (son élo ne bouge pas). Réservé au dev.
- `GRIDRUSH_RANKED_REMATCH=1` : en ranked, deux comptes peuvent s'affronter plusieurs fois de suite (sinon interdit, contre les doubles comptes), pour tester à deux comptes. Réservé au dev.

## Règles

Quatre modes, au choix de l'hôte dans les réglages de la salle (option « Mode », `src/shared/options.ts`) : classique, 5x5, infini et ranked. Le barème et le tracé sont les mêmes.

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
- Une manche : 3 s de compte à rebours, 60 s de jeu (90 s en 5x5), 15 s de récap. Le score repart de 0 à chaque manche.
- Le dernier de la manche est éliminé ; en cas d'égalité à la dernière place, personne ne l'est. Les éliminés regardent la suite.
- Un joueur qui quitte ou passe spectateur en cours de partie abandonne. S'il ne reste qu'un joueur, il gagne tout de suite.
- Seul au départ : une manche, puis fin.
- À deux au départ (duel) : les points ne se cumulent pas d'une manche à l'autre. Le meilleur score de la manche la gagne (égalité : elle ne compte pour personne) ; le premier à 2 manches gagnées l'emporte (`CONFIG.duelWins`). Le duel final d'une partie à 3 ou plus reste en une manche.
- Rejoindre en cours de partie (le bouton « Rejoindre » est à Word Bomb, le SDK ne permet pas de le désactiver) : on entre tout de suite, à zéro, avec le temps qui reste, jusqu'à la fin de la manche 1. Un solo devient alors un duel, et un duel une partie à éliminations ; si le nouveau venu repart avant la fin de la manche 1, la partie reprend son format d'avant, comme s'il n'était pas venu. Ensuite, on regarde jusqu'à la partie suivante. Un joueur parti ou passé spectateur peut revenir dans les mêmes conditions, sans ses mots ; un éliminé ne revient pas.
- Langues : seulement celles à alphabet latin. Ailleurs, le client affiche « Langue non prise en charge ».

### Options

| Option | Par défaut | Classique, 5x5, infini | Ranked |
|---|---|---|---|
| Case dorée obligatoire | non | au choix de l'hôte | jamais |
| Interdire les mots de 3 lettres | non | au choix de l'hôte | toujours |

- Case dorée obligatoire : un mot qui ne passe pas par elle est refusé, et elle ne rapporte plus de +3. La grille est retirée tant que moins de 10 mots de la base passent par la case dorée (`CONFIG.grid.minBonusWords`), au plus 50 fois : au-delà, on garde la plus riche. Dans une langue absente de la base, le classique et le 5x5 gardent le tirage ordinaire. En infini, seuls les mots qui passent par elle sont à trouver.
- Mots de 3 lettres interdits : 4 lettres minimum, aussi pour les mots possibles du mode infini.
- Le SDK montre toutes les options dans tous les modes : en ranked elles apparaissent mais ne changent rien.
- Les règles d'une partie (`state.rules`) sont fixées à son lancement.

### Mode 5x5

Le mode classique sur une grille de 25 cases, avec des manches de 90 s (`CONFIG.roundMs5x5`).

### Mode infini

- Une seule grille, sans limite de temps (le chrono affiche le temps écoulé). Chacun voit, pour tout le monde, ses mots sur le nombre de mots possibles (X / N).
- Les mots possibles sont ceux de la base de mots que l'on peut tracer sur la grille (`GridSolver`). Un mot accepté qui n'y était pas devient possible (N augmente) ; un mot possible refusé par le serveur ne l'est plus (N baisse).
- La partie s'arrête dès qu'un joueur a placé tous les mots possibles, ou quand plus personne ne cherche : chacun peut abandonner (bouton « Abandonner », deux clics), et partir ou passer spectateur compte comme un abandon. Un joueur qui a abandonné reste classé avec ses mots.
- Quand un joueur abandonne avec le bouton, ceux qui cherchent encore voient un toast de Word Bomb (`wb.ask`, 15 s) qui leur propose d'abandonner aussi ; « Continuer » ou pas de réponse, et on joue encore. Un départ n'en montre pas.
- On peut rejoindre à tout moment avant la révélation, sur la même grille, à zéro. Un joueur parti ou passé spectateur peut revenir, sans ses mots ; après le bouton « Abandonner », non.
- À la fin, tous les mots sont révélés, groupés par longueur, avec qui les a trouvés (les autres en pointillés).
- Classement au nombre de mots, puis aux points, puis au premier arrivé à son score. Le nombre de mots est le score envoyé à Word Bomb.
- Pas de base pour la langue de la salle (ou pas de base du tout) : « Mode infini indisponible », le classique marche toujours.

### Mode ranked

Un mode interne à GridRush, sans rapport avec le ranked de Word Bomb : pas de classement ni de récompense.

- Un seul joueur par salle (l'option fixe Minimum to start et Maximum seats à 1). Lancer la partie le met dans une file d'attente (« Recherche d'un adversaire… », avec le temps d'attente), qui affiche son élo, son rang, ses victoires et défaites, et le top 10 du classement (lui en dessous s'il n'y est pas). Le classement se met à jour pendant l'attente quand un duel finit ailleurs.
- La file est en mémoire, partagée par toutes les salles du process : un joueur est apparié au premier qui attend dans la même langue de salle, avec un autre compte que le sien.
- Puis c'est le duel classique, en 4x4 et sans mots de 3 lettres (premier à `CONFIG.duelWins` manches gagnées), joué par un `RankedDuel` qui couvre les deux salles : mêmes grilles pour les deux, tirées d'une seed (dans le journal, `[ranked <seed>]`), mêmes minuteurs. L'adversaire apparaît dans chaque salle comme s'il y était : scores en direct, récaps avec les mots et scores de chacun, classement final avec les manches gagnées.
- Personne ne rejoint un duel en cours : on regarde.
- Quitter la salle, passer spectateur ou arrêter la partie, c'est abandonner : l'autre gagne tout de suite. Quitter la file annule la partie de la salle.
- Fin : dans la salle du gagnant, il gagne ; dans celle du perdant, son joueur est classé avec `outcome: "loss"` (personne ne gagne dans sa salle). Un vieux serveur de jeu ignore `outcome` et l'afficherait gagnant.
- Élo par compte Word Bomb : 1000 au départ, K = 32 (`CONFIG.ranked`). Il bouge à la fin de chaque duel qui a un gagnant ; un abandon compte comme une défaite. Est classé qui a fini au moins un duel ; à élo égal, même rang. Les élos sont dans un fichier JSON (`RANKED_RATINGS_PATH`, par défaut `data/ranked-ratings.json`, ignoré par git), réécrit après chaque duel. Un fichier illisible au démarrage n'est jamais écrasé : les élos ne sont alors plus enregistrés.
- Un redémarrage du process perd les duels en cours (parties annulées) ; un joueur qui attendait reprend sa place dans la file.

## Statistiques des joueurs

Une base SQLite à part (`STATS_DB_PATH`, par défaut `data/player-stats.db`, ignorée par git), créée au premier lancement. Tout y est par compte Word Bomb (`userId`) et par langue de la partie (celle de la salle, sans casse : `fr-FR` = `fr-fr`), dans tous les modes :

| Table | Contenu |
|---|---|
| `players` | dernier nom connu de chaque compte |
| `player_languages` | parties jouées, gagnées, mots placés (au total) |
| `opponents` | pour chaque autre compte croisé : parties jouées ensemble, et gagnées par le joueur |
| `placed_words` | chaque mot placé et combien de fois, toutes parties confondues |

- Une partie compte quand elle finit (`game.end`), pour chacun de ceux qui l'ont jouée, y compris ceux qui sont partis ou ont abandonné en route (jouée, perdue). Les arrivées en cours de partie comptent aussi, sauf celles reparties avant la fin de la manche 1 (classique et 5x5). Les spectateurs ne comptent pas. Une partie arrêtée par la salle, annulée ou une file ranked quittée ne compte pas.
- Gagnée : le gagnant de la partie (`state.winner`), et seulement contre au moins un autre compte : une partie solo est jouée, pas gagnée. Deux sessions d'un même compte n'en font qu'une.
- Mots : chaque mot accepté compte, un même mot placé dans deux manches compte deux fois. Le total d'un mot pour tous les joueurs : `PlayerStats.wordTotal`.
- Ranked : le duel est enregistré une fois, par le `RankedDuel`, avec les deux joueurs (chacun a l'autre pour adversaire, même dans une autre salle).
- Après un redémarrage en cours de partie, au mieux : seuls les joueurs encore dans la salle comptent, avec les mots de la manche en cours.
- Une base en panne n'empêche jamais une partie de finir (erreur dans le journal).
- Lecture : `player`, `languages`, `opponents`, `words`, `wordTotal` dans `src/stats/PlayerStats.ts` (rien n'est encore affiché en jeu).

## La base de mots

Une base SQLite qui vit hors du projet, avec la structure de celle de GigaBot-WB (`words`, `lang`, `word_lang`, `word_cat`), lue avec better-sqlite3. Son chemin est `WORDS_DB_PATH` dans `.env` (absolu, ou relatif à la racine du projet).

- Mode infini : les mots de la langue de la salle sont lus une fois (environ 200 ms pour 400 000 mots), puis gardés en mémoire, triés.
- Dans tous les modes, chaque verdict du serveur Word Bomb corrige la base, dans la langue du joueur : un mot accepté absent est ajouté (sans ses accents s'il n'a été accepté que sans eux), un mot refusé présent est retiré de la langue (avec ses catégories dans cette langue ; un mot qui n'appartient plus à rien disparaît de `words`). Une langue absente de la table `lang` n'est jamais créée.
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
- Une grille est retirée tant qu'elle n'a pas entre 4 et 8 voyelles (7 à 12 en 5x5), qu'elle a plus de 3 fois une même lettre (4 en 5x5), plus d'une case Qu, ou une case bonus qui touche moins de 2 voyelles.

Tous les réglages sont dans `src/config.ts`.

## Structure

```
src/
  main.ts, App.ts          connexion et enregistrement du mode (bot.mode)
  config.ts                durées et règles de génération
  shared/protocol.ts       état public, vue privée et évènements, partagés avec le client
  shared/qu.ts             la case Qu et les formes d'un mot, partagées avec le client
  shared/options.ts        les options de l'hôte et les règles qui en découlent, partagées avec le client
  game/GridRushGame.ts     une salle : choix du mode, minuteurs, fin de partie, apprentissage de la base
  game/Match.ts            une partie (classe de base) et ce que la salle lui fournit
  game/ClassicMatch.ts     modes classique et 5x5 : manches, récaps, éliminations, duel
  game/InfiniteMatch.ts    mode infini : une grille, abandons, révélation
  game/ranked/             mode ranked : file d'attente commune (RankedQueue), duel entre deux salles (RankedDuel), côté salle (RankedMatch), élo (Elo, RatingStore)
  game/Tournament.ts       joueurs en lice, sortis, classement final
  game/Round.ts            une manche : jugement des mots, classement
  game/PlayerRound.ts      les mots d'un joueur dans une manche
  game/EliminationPolicy.ts qui est éliminé
  game/Scoring.ts          barème
  stats/                   statistiques des joueurs : décompte d'une partie (GameTally), base SQLite (PlayerStats)
  grid/Grid.ts             grille, voisinage, validation d'un chemin
  grid/GridGenerator.ts    tirage équilibré
  lang/                    fréquences des lettres par langue
  dict/                    base de mots (better-sqlite3), dictionnaires en mémoire, solveur de grille, choix d'une grille assez riche
client/
  public/                  index.html, style.css
  src/GridRushClient.ts    contrôleur : wb → vues
  src/GiveUpOffer.ts       mode infini : toast qui propose d'abandonner aussi
  src/views/               en-tête et scores, grille (glisser), mot en cours, mots, récap, fin, révélation, boutons muet et abandon
  src/audio/               sons (Web Audio)
scripts/                   build du client (esbuild), mode dev, calcul des fréquences
test/                      tests de la logique et d'une partie simulée
```

Le process est seul juge : le client envoie le mot et son chemin (`wb.submit(mot, { path })`), le process vérifie que le chemin est valide sur la grille et qu'il forme bien ce mot, puis applique le verdict du dictionnaire. Les mots d'un joueur restent dans sa vue privée pendant la manche, et ne deviennent publics qu'au récap.
