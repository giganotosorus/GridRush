/** Un joueur tel que la salle le connaît au lancement de la partie. */
export interface TalliedPlayer {
    userId: string;
    name: string;
}

/** Une partie finie, prête à être enregistrée (PlayerStats.record). */
export interface GameRecord {
    /** Langue de la partie (celle de la salle, de la grille). */
    language: string;
    players: Array<{
        userId: string;
        name: string;
        won: boolean;
        /** Mots placés pendant la partie, et combien de fois (un même mot peut revenir d'une manche à l'autre). */
        words: Map<string, number>;
    }>;
}

/**
 * Ce que chaque joueur fait pendant une partie, pour les statistiques : qui l'a commencée, les mots placés.
 * Les joueurs sont repérés par leur compte (userId) : deux sessions d'un même compte n'en font qu'un.
 */
export class GameTally {
    private readonly language: string;
    /** Session (sid) → compte. */
    private readonly accounts = new Map<string, string>();
    private readonly players = new Map<string, { name: string; words: Map<string, number> }>();

    constructor(language: string) {
        this.language = language;
    }

    /** Un joueur qui commence la partie, ou y entre en cours de route. */
    public join(sid: string, player: TalliedPlayer): void {
        this.accounts.set(sid, player.userId);
        const known = this.players.get(player.userId);
        if (known) known.name = player.name;
        else this.players.set(player.userId, { name: player.name, words: new Map() });
    }

    /** Retire une session, et son compte s'il n'en a pas d'autre dans la partie. */
    public forget(sid: string): void {
        const userId = this.accounts.get(sid);
        this.accounts.delete(sid);
        if (userId !== undefined && ![...this.accounts.values()].includes(userId)) this.players.delete(userId);
    }

    /** Un mot accepté. Ignoré pour une session qui n'a pas commencé la partie. */
    public placed(sid: string, word: string): void {
        const userId = this.accounts.get(sid);
        const words = userId === undefined ? undefined : this.players.get(userId)?.words;
        words?.set(word, (words.get(word) ?? 0) + 1);
    }

    /**
     * La partie, avec son gagnant (sid, ou null sans gagnant).
     * Une victoire ne compte que contre au moins un autre compte : seul, on joue sans gagner.
     */
    public result(winner: string | null): GameRecord {
        const winnerId = winner === null ? undefined : this.accounts.get(winner);
        const contested = this.players.size > 1;
        return {
            language: this.language,
            players: [...this.players].map(([userId, player]) => ({
                userId,
                name: player.name,
                won: contested && userId === winnerId,
                words: player.words,
            })),
        };
    }
}
