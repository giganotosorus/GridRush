import { CONFIG } from "../config.ts";
import { EliminationPolicy } from "../game/EliminationPolicy.ts";
import type { Standing } from "../game/Round.ts";
import type { Tournament } from "../game/Tournament.ts";
import type { GameMode, MatchOutcome, RoundEnd } from "./GameMode.ts";

/**
 * Mode classique : manches chronométrées, le dernier de chaque manche est éliminé jusqu'au dernier en lice.
 * Seul : une manche. À deux : duel en manches gagnées (voir Tournament).
 */
export class ClassicMode implements GameMode {
    public readonly id = "classic";
    public readonly label = { fr: "Classique", en: "Classic" };
    public readonly stopVote = false;
    public readonly needsSolutions = false;
    private readonly elimination = new EliminationPolicy();

    public roundMs(): number {
        return CONFIG.roundMs;
    }

    public duelWins(tournament: Tournament): number {
        return tournament.duelWins;
    }

    public isRoundOver(): boolean {
        return false;
    }

    /**
     * Hors duel : le dernier de la manche sort.
     * En duel : le meilleur score gagne la manche (égalité : elle ne compte pour personne),
     * et l'autre sort quand le gagnant atteint le nombre de manches à gagner.
     */
    public closeRound(tournament: Tournament, standings: readonly Standing[]): RoundEnd {
        if (!tournament.duel) return { ...this.elimination.decide(standings), noElimination: false };
        const roundWinner = tournament.addRound(standings);
        if (roundWinner === null) return { eliminated: [], tie: standings.length > 1, noElimination: false };
        const champion = tournament.duelChampion;
        if (champion === null) return { eliminated: [], tie: false, noElimination: true };
        return { eliminated: standings.map((standing) => standing.sid).filter((sid) => sid !== champion), tie: false, noElimination: false };
    }

    public isDecided(tournament: Tournament, roundFinished: boolean): boolean {
        return tournament.isDecided(roundFinished);
    }

    public result(tournament: Tournament): MatchOutcome {
        return { ranking: tournament.ranking(), winner: tournament.winner };
    }
}
