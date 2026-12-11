import { CONFIG } from "../../config.ts";

/** L'élo : ce que chaque joueur gagne ou perd au bout d'un duel. */
export class Elo {
    /** Chance de gagner de `rating` contre `opponent`, entre 0 et 1. */
    public static expected(rating: number, opponent: number): number {
        return 1 / (1 + 10 ** ((opponent - rating) / 400));
    }

    /** Les nouveaux élos après un duel (arrondis ; ce que gagne l'un, l'autre le perd). */
    public static afterDuel(winner: number, loser: number, k: number = CONFIG.ranked.k): { winner: number; loser: number } {
        const delta = Math.round(k * (1 - Elo.expected(winner, loser)));
        return { winner: winner + delta, loser: loser - delta };
    }
}
