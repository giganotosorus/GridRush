import type { Random } from "../util/Random.ts";

export interface EliminationDecision {
    /** Les joueurs éliminés (zéro ou un). */
    eliminated: string[];
    /** Plusieurs joueurs à égalité à la dernière place : l'éliminé a été tiré au sort parmi eux. */
    tie: boolean;
}

/**
 * Le dernier de la manche est éliminé ; en cas d'égalité à la dernière place, l'un d'eux est tiré au sort
 * (sinon des joueurs qui ne marquent rien, ou toujours autant, feraient durer la partie à l'infini).
 */
export class EliminationPolicy {
    private readonly random: Random;

    constructor(random: Random) {
        this.random = random;
    }

    public decide(standings: ReadonlyArray<{ sid: string; score: number }>): EliminationDecision {
        if (standings.length < 2) return { eliminated: [], tie: false };
        const lowest = Math.min(...standings.map((player) => player.score));
        const last = standings.filter((player) => player.score === lowest);
        return { eliminated: [this.random.pick(last).sid], tie: last.length > 1 };
    }
}
