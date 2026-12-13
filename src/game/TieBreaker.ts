import type { Tie } from "../shared/protocol.ts";
import type { Random } from "../util/Random.ts";

/** Le score d'un joueur dans une manche, et le moment où il l'a atteint. */
export interface TimedScore {
    sid: string;
    score: number;
    scoredAt: number;
}

/**
 * Départage des joueurs au même score : celui qui l'a atteint le premier passe devant.
 * Tirage au sort quand le temps ne dit rien : personne n'a marqué, ou score atteint au même instant.
 */
export class TieBreaker {
    private readonly random: Random;

    constructor(random: Random) {
        this.random = random;
    }

    /** Le meilleur : parmi ceux au score le plus haut, le plus rapide. Il faut au moins un joueur. */
    public best(players: readonly TimedScore[]): { sid: string; tie: Tie } {
        return this.pick(players, Math.max(...players.map((player) => player.score)), Math.min);
    }

    /** Le dernier : parmi ceux au score le plus bas, le plus lent. Il faut au moins un joueur. */
    public worst(players: readonly TimedScore[]): { sid: string; tie: Tie } {
        return this.pick(players, Math.min(...players.map((player) => player.score)), Math.max);
    }

    private pick(players: readonly TimedScore[], score: number, extreme: (...times: number[]) => number): { sid: string; tie: Tie } {
        const tied = players.filter((player) => player.score === score);
        if (tied.length === 1) return { sid: tied[0]!.sid, tie: null };
        const time = extreme(...tied.map((player) => player.scoredAt));
        const candidates = score === 0 ? tied : tied.filter((player) => player.scoredAt === time);
        return { sid: this.random.pick(candidates).sid, tie: candidates.length > 1 ? "draw" : "speed" };
    }
}
