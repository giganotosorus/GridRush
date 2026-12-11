/** Réglages du jeu. Tout ce qui est « au choix » est ici. */
export const CONFIG = {
    /** Compte à rebours avant chaque manche. */
    countdownMs: 3_000,
    /** Durée d'une manche. */
    roundMs: 60_000,
    /** Durée du récap entre deux manches (et du récap final). */
    recapMs: 15_000,
    /** Une partie lancée à 2 se gagne au premier qui remporte ce nombre de manches (points non cumulés). */
    duelWins: 2,
    /** Fréquence d'envoi de l'état aux joueurs (bot.mode syncMs). */
    syncMs: 100,

    ranked: {
        /** Élo d'un joueur qui n'a jamais joué en ranked. */
        initialRating: 1000,
        /** Facteur K de l'élo : points en jeu dans un duel entre deux joueurs de même élo (la moitié change de camp). */
        k: 32,
        /** Lignes du classement affiché pendant la recherche d'adversaire. */
        ladderSize: 10,
        /** Écran « Adversaire trouvé ! » : compte à rebours de la manche 1 d'un duel ranked. */
        introMs: 5_000,
        /** Fin d'un duel sur abandon : l'écran de fin (avec l'élo) reste affiché ce temps-là avant game.end. */
        resultMs: 10_000,
    },

    infinite: {
        /** Une grille du mode infini doit avoir au moins ce nombre de mots possibles dans la base… */
        minWords: 1,
        /** … sinon on la retire, au plus ce nombre de fois (chaque tirage parcourt la grille avec le dictionnaire). */
        maxGridAttempts: 50,
        /** La révélation de fin reste affichée ce temps-là dans la partie, avant l'écran de résultats de Word Bomb. */
        revealMs: 30_000,
    },

    letters: {
        /** Une lettre doit peser au moins cette part des occurrences du dico pour être tirée (filtre le bruit). */
        minShare: 0.0005,
        /** Au moins cette part des occurrences du dico doit être en alphabet latin pour que la langue soit jouable. */
        minLatinShare: 0.9,
        /** La lettre bonus est tirée dans cette fraction la plus rare de l'alphabet. */
        rareFraction: 0.25,
    },

    grid: {
        minVowels: 4,
        maxVowels: 8,
        /** Une même lettre au plus ce nombre de fois dans la grille. */
        maxSameLetter: 3,
        /** La case bonus touche au moins ce nombre de voyelles, pour qu'elle serve à quelque chose. */
        bonusMinVowelNeighbors: 2,
        /** Dans une langue qui a des U, chaque Q tiré devient une case « Qu » (voir src/shared/qu.ts). */
        quTile: true,
        /** Au plus ce nombre de cases Qu par grille (chacune double les formes à essayer). */
        maxQuTiles: 1,
        /** Tirages au-delà desquels on garde la dernière grille même imparfaite. */
        maxAttempts: 10_000,
    },
} as const;
