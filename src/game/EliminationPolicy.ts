export interface EliminationDecision {
    /** Les joueurs éliminés (zéro ou un). */
    eliminated: string[];
    /** Plusieurs joueurs à égalité à la dernière place : personne n'est éliminé. */
    tie: boolean;
}

/** Le dernier de la manche est éliminé ; en cas d'égalité à la dernière place, personne ne l'est. */
export class EliminationPolicy {
    public decide(standings: ReadonlyArray<{ sid: string; score: number }>): EliminationDecision {
        if (standings.length < 2) return { eliminated: [], tie: false };
        const lowest = Math.min(...standings.map((player) => player.score));
        const last = standings.filter((player) => player.score === lowest);
        if (last.length > 1) return { eliminated: [], tie: true };
        return { eliminated: [last[0]!.sid], tie: false };
    }
}
