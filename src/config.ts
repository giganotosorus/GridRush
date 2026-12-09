/** Réglages du jeu. Tout ce qui est « au choix » est ici. */
export const CONFIG = {
    /** Compte à rebours avant chaque manche. */
    countdownMs: 3_000,
    /** Durée d'une manche (mode classique). */
    roundMs: 60_000,
    /** Durée du récap entre deux manches (et du récap final). */
    recapMs: 15_000,
    /** Une partie lancée à 2 se gagne au premier qui remporte ce nombre de manches (points non cumulés). */
    duelWins: 2,
    /** Mode infini : la manche finit quand plus de cette part des joueurs en lice a voté pour terminer. */
    endlessStopShare: 0.5,
    /** Fréquence d'envoi de l'état aux joueurs (bot.mode syncMs). */
    syncMs: 100,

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
