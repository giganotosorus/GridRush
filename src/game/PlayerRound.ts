import type { FoundWord } from "../shared/protocol.ts";

/** Ce qu'un joueur a fait pendant une manche. */
export class PlayerRound {
    public readonly sid: string;
    private readonly found = new Map<string, FoundWord>();
    private total = 0;
    /** Moment (horloge partagée) où le joueur a atteint son score actuel. */
    private lastScoredAt = 0;

    constructor(sid: string) {
        this.sid = sid;
    }

    /** Reconstruit un joueur à partir de sa vue (reprise après un redémarrage du process). */
    public static fromWords(sid: string, words: readonly FoundWord[]): PlayerRound {
        const player = new PlayerRound(sid);
        for (const word of words) player.add(word, 0);
        return player;
    }

    public has(word: string): boolean {
        return this.found.has(word);
    }

    public add(word: FoundWord, at: number): void {
        if (this.found.has(word.word)) return;
        this.found.set(word.word, word);
        this.total += word.points;
        this.lastScoredAt = at;
    }

    public get score(): number {
        return this.total;
    }

    public get scoredAt(): number {
        return this.lastScoredAt;
    }

    /** Dans l'ordre où ils ont été placés. */
    public get words(): FoundWord[] {
        return [...this.found.values()];
    }
}
