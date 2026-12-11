import type { HostedPlayer } from "@wordbombio/sdk";
import type { Dictionaries } from "../../dict/Dictionaries.ts";
import type { LetterStats } from "../../lang/LetterStats.ts";
import type { GridRushState, GridRushView, WordResult } from "../../shared/protocol.ts";
import { Match, type Game, type MatchHost } from "../Match.ts";
import type { Submission } from "../Round.ts";
import type { RankedDuel, RankedSeat } from "./RankedDuel.ts";
import type { RankedQueue } from "./RankedQueue.ts";

/** Ce que la salle fournit à une partie ranked : une vraie salle Word Bomb. */
export interface RoomHost extends MatchHost {
    readonly game: Game;
}

/**
 * Le mode ranked, côté d'une salle : son joueur (seul assis) attend dans la file (phase queue),
 * puis, une fois apparié, la salle suit le RankedDuel qui l'oppose au joueur d'une autre salle.
 * Partir, passer spectateur ou arrêter la partie, c'est abandonner.
 */
export class RankedMatch extends Match implements RankedSeat {
    private readonly room: RoomHost;
    private readonly queue: RankedQueue;
    private seat: HostedPlayer | null = null;
    private duel: RankedDuel | null = null;
    private leaveQueue: (() => void) | null = null;
    /** Pendant la recherche : se désabonner des changements d'élo. */
    private unwatchRatings: (() => void) | null = null;
    private disposed = false;

    constructor(room: RoomHost, queue: RankedQueue) {
        super(room);
        this.room = room;
        this.queue = queue;
    }

    // ───────────────────────── Match ─────────────────────────

    public begin(players: readonly string[]): void {
        // La salle n'assoit qu'un joueur en ranked (seats de l'option) ; d'autres en trop regardent.
        const player = players[0] === undefined ? undefined : this.room.game.players.get(players[0]);
        if (!player) {
            this.room.end([]);
            return;
        }
        this.seat = player;
        const state = this.state;
        state.phase = "queue";
        state.startedAt = this.room.game.now();
        state.alive = [player.sid];
        this.room.log(`${player.name} cherche un adversaire ranked (${this.language})`);
        this.showLadder();
        const leave = this.queue.join(this);
        // Apparié tout de suite : join a déjà lancé le duel.
        if (this.duel) return;
        this.leaveQueue = leave;
        // Un duel qui finit ailleurs pendant l'attente change le classement.
        this.unwatchRatings = this.queue.ratings.onChange(() => this.showLadder());
    }

    /** Le duel vivait dans la mémoire du process : après un redémarrage, il est perdu et la partie annulée. */
    public resume(): void {
        this.room.log("duel ranked interrompu par un redémarrage : partie annulée");
        this.room.end([]);
    }

    public submit(player: HostedPlayer, submission: Submission): WordResult {
        if (!this.duel || player.sid !== this.seat?.sid) return { ok: false, word: submission.typed, reason: "notPlaying", path: [] };
        return this.duel.submit(player, submission);
    }

    public drop(player: HostedPlayer): void {
        if (player.sid !== this.seat?.sid) return;
        if (this.duel) {
            this.duel.drop(player);
            return;
        }
        // Encore dans la file : il en sort, et la partie de la salle s'arrête sans résultat.
        this.cancelQueue();
        this.room.log(`${player.name} quitte la file ranked`);
        this.room.end([]);
    }

    public override dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.cancelQueue();
        if (this.seat) this.duel?.drop(this.seat);
    }

    private cancelQueue(): void {
        this.leaveQueue?.();
        this.leaveQueue = null;
        this.stopWatchingRatings();
    }

    private stopWatchingRatings(): void {
        this.unwatchRatings?.();
        this.unwatchRatings = null;
    }

    /** Phase queue : le classement et l'élo du joueur. */
    private showLadder(): void {
        if (this.state.phase !== "queue" || !this.seat) return;
        this.state.ladder = this.queue.ratings.ladder({ userId: this.seat.userId, name: this.seat.name });
    }

    // ───────────────────────── RankedSeat ─────────────────────────

    public get player(): HostedPlayer {
        if (!this.seat) throw new Error("partie ranked sans joueur");
        return this.seat;
    }

    public get language(): string {
        return this.room.game.language;
    }

    public get stats(): LetterStats {
        return this.room.stats;
    }

    public get dictionaries(): Dictionaries {
        return this.room.dictionaries;
    }

    public get detached(): boolean {
        return this.disposed;
    }

    public present(): boolean {
        const player = this.room.game.players.get(this.player.sid);
        return player !== undefined && !player.spectating;
    }

    public view(next?: GridRushView): GridRushView {
        return this.room.game.view(this.player.sid, next);
    }

    public paired(duel: RankedDuel): void {
        this.duel = duel;
        this.leaveQueue = null;
        this.stopWatchingRatings();
    }

    public show(shared: GridRushState, msLeft: number | null): void {
        const game = this.room.game;
        const state = structuredClone(shared);
        state.match = game.match;
        state.language = game.language;
        // Les noms des spectateurs de la salle restent connus.
        state.names = { ...game.state.names, ...shared.names };
        state.phaseEndsAt = msLeft === null ? 0 : game.now() + msLeft;
        game.state = state;
    }

    public finish(ranking: readonly string[], winner: string | null): void {
        // Dans chaque salle, seul son joueur est classé : il gagne, ou il a perdu (personne ne gagne ici).
        if (winner === this.player.sid) this.room.end(ranking);
        else this.room.end(ranking, undefined, "loss");
    }
}
