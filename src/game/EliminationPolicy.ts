import type { Tie } from "../shared/protocol.ts";
import type { Random } from "../util/Random.ts";
import { TieBreaker, type TimedScore } from "./TieBreaker.ts";

export interface EliminationDecision {
    /** Les joueurs éliminés (zéro ou un). */
    eliminated: string[];
    /** Plusieurs joueurs à égalité à la dernière place : comment l'éliminé a été départagé. null sans égalité. */
    tie: Tie;
}

/**
 * Le dernier de la manche est éliminé ; en cas d'égalité à la dernière place, le plus lent à atteindre ce score,
 * ou un tiré au sort s'ils n'ont rien marqué (voir TieBreaker). Il y a toujours un éliminé,
 * sinon des joueurs qui ne marquent rien feraient durer la partie à l'infini.
 */
export class EliminationPolicy {
    private readonly tieBreaker: TieBreaker;

    constructor(random: Random) {
        this.tieBreaker = new TieBreaker(random);
    }

    public decide(standings: readonly TimedScore[]): EliminationDecision {
        if (standings.length < 2) return { eliminated: [], tie: null };
        const last = this.tieBreaker.worst(standings);
        return { eliminated: [last.sid], tie: last.tie };
    }
}
