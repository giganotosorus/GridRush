import { RankedDuel, type RankedSeat } from "./RankedDuel.ts";
import { RatingStore } from "./RatingStore.ts";
import type { PlayerStats } from "../../stats/PlayerStats.ts";

/**
 * Les minuteurs d'un duel ranked. Un duel couvre deux salles : il ne peut pas vivre sur les minuteurs
 * d'une seule (game.after), qui s'arrêtent avec elle. Injectable, pour les tests.
 */
export interface Scheduler {
    now(): number;
    /** Appelle fn dans ms millisecondes ; renvoie de quoi l'annuler. */
    after(ms: number, fn: () => void): () => void;
}

export const systemScheduler: Scheduler = {
    now: () => Date.now(),
    after(ms, fn) {
        const timer = setTimeout(() => {
            try {
                fn();
            } catch (error) {
                console.error("[ranked] erreur dans un minuteur :", error);
            }
        }, ms);
        return () => clearTimeout(timer);
    },
};

export interface RankedQueueOptions {
    /** Apparie aussi un compte avec lui-même (dans deux salles) : pour tester seul en dev. */
    sameAccount?: boolean;
    /** Autorise deux duels de suite contre le même compte : pour tester à deux comptes en dev. */
    rematch?: boolean;
    /** Les élos ; par défaut en mémoire seulement. */
    ratings?: RatingStore;
    /** Statistiques des joueurs ; par défaut pas enregistrées. */
    playerStats?: PlayerStats | null;
}

/**
 * La file d'attente ranked, partagée par toutes les salles du process (une par application).
 * Un joueur qui y entre est apparié au premier qui attend dans la même langue (un autre compte que le sien,
 * sauf option sameAccount), et le duel commence aussitôt ; sinon il attend.
 *
 * Jamais deux duels de suite entre les deux mêmes comptes (sauf option rematch) : sinon un double compte
 * qui perd exprès ferait monter l'élo de l'autre sans effort. Tout duel commencé compte, même abandonné.
 * Les derniers adversaires ne vivent qu'en mémoire : un redémarrage les oublie.
 */
export class RankedQueue {
    private readonly scheduler: Scheduler;
    private readonly sameAccount: boolean;
    private readonly rematch: boolean;
    /** Le dernier adversaire de chaque compte (userId → userId). */
    private readonly lastOpponent = new Map<string, string>();
    public readonly ratings: RatingStore;
    private readonly playerStats: PlayerStats | null;
    private readonly waiting: RankedSeat[] = [];

    constructor(scheduler: Scheduler = systemScheduler, options: RankedQueueOptions = {}) {
        this.scheduler = scheduler;
        this.sameAccount = options.sameAccount ?? false;
        this.rematch = options.rematch ?? false;
        this.ratings = options.ratings ?? new RatingStore(null);
        this.playerStats = options.playerStats ?? null;
    }

    /** Joueurs qui attendent un adversaire. */
    public get size(): number {
        return this.waiting.length;
    }

    /** Entre dans la file. Renvoie de quoi en sortir (sans effet une fois apparié). */
    public join(seat: RankedSeat): () => void {
        const language = seat.language.toLowerCase();
        const index = this.waiting.findIndex(
            (other) =>
                !other.detached &&
                other.language.toLowerCase() === language &&
                // Le duel repère les joueurs à leur sid : deux sessions identiques ne peuvent pas s'affronter.
                other.player.sid !== seat.player.sid &&
                (this.sameAccount || other.player.userId !== seat.player.userId) &&
                (this.rematch || !this.justPlayed(other.player.userId, seat.player.userId)),
        );
        if (index >= 0) {
            const [opponent] = this.waiting.splice(index, 1);
            this.remember(opponent!.player.userId, seat.player.userId);
            new RankedDuel([opponent!, seat], this.scheduler, this.ratings, { playerStats: this.playerStats }).start();
            return () => {};
        }
        this.waiting.push(seat);
        return () => {
            const at = this.waiting.indexOf(seat);
            if (at >= 0) this.waiting.splice(at, 1);
        };
    }

    /** L'un des deux comptes a eu l'autre pour dernier adversaire. */
    private justPlayed(a: string, b: string): boolean {
        return this.lastOpponent.get(a) === b || this.lastOpponent.get(b) === a;
    }

    /** Un duel commence entre deux comptes (un compte contre lui-même, en dev, ne compte pas). */
    private remember(a: string, b: string): void {
        if (a === b) return;
        this.lastOpponent.set(a, b);
        this.lastOpponent.set(b, a);
    }
}
