import type { HostedPlayer } from "@wordbombio/sdk";
import type { Dictionaries } from "../../dict/Dictionaries.ts";
import type { LetterStats } from "../../lang/LetterStats.ts";
import { CONFIG } from "../../config.ts";
import { rulesOf } from "../../shared/options.ts";
import type { DuelPlayer, GridRushState, GridRushView, WordResult } from "../../shared/protocol.ts";
import { Random } from "../../util/Random.ts";
import { ClassicMatch } from "../ClassicMatch.ts";
import { emptyState, type MatchGame, type MatchHost } from "../Match.ts";
import type { Submission } from "../Round.ts";
import type { Scheduler } from "./RankedQueue.ts";
import type { RatingStore } from "./RatingStore.ts";
import { GameTally } from "../../stats/GameTally.ts";
import type { PlayerStats } from "../../stats/PlayerStats.ts";

/** Un des deux joueurs d'un duel ranked, vu depuis sa salle (RankedMatch). */
export interface RankedSeat {
    readonly player: HostedPlayer;
    /** Langue de la salle : les deux joueurs d'un duel ont la même, donc les mêmes grilles. */
    readonly language: string;
    readonly stats: LetterStats;
    readonly dictionaries: Dictionaries;
    /** La salle ne suit plus le duel (partie arrêtée par la salle, salle fermée). */
    readonly detached: boolean;
    /** Le joueur est toujours assis dans sa salle. */
    present(): boolean;
    /** Sa vue privée (ses mots), dans sa salle. */
    view(next?: GridRushView): GridRushView;
    /** Le duel commence. */
    paired(duel: RankedDuel): void;
    /** Recopie l'état du duel dans la salle. msLeft : temps restant de la phase, null sans limite. */
    show(state: GridRushState, msLeft: number | null): void;
    /** Le duel est fini : termine la partie dans la salle. */
    finish(ranking: readonly string[], winner: string | null): void;
}

export interface RankedDuelOptions {
    /** Seed des grilles et des tirages au sort ; au hasard par défaut. */
    seed?: number;
    /** Statistiques des joueurs ; par défaut pas enregistrées. */
    playerStats?: PlayerStats | null;
}

/**
 * Un duel ranked entre deux joueurs de deux salles différentes.
 *
 * Le duel est un ClassicMatch à deux (manches gagnées, mêmes grilles pour les deux, tirées d'une seed) qui
 * tourne sur une « salle virtuelle » : l'état public vit ici, les vues privées et la présence des joueurs
 * dans leurs vraies salles, et les minuteurs sur un Scheduler commun. Après chaque changement (lancement, mot,
 * départ, fin de phase), l'état est recopié dans les deux salles : chacun y voit l'autre comme s'il était là.
 *
 * L'élo des deux joueurs est dans l'état (state.duel) : avant, pour l'écran « Adversaire trouvé ! » ;
 * après, dès que le gagnant est connu, pour le récap de la dernière manche. Sur abandon, il n'y a pas de récap :
 * l'écran de fin, avec l'élo, reste affiché CONFIG.ranked.resultMs avant que les salles terminent leur partie.
 */
export class RankedDuel implements MatchHost {
    public readonly game: MatchGame;
    public readonly seed: number;
    public readonly random: Random;
    private readonly seats: readonly RankedSeat[];
    private readonly scheduler: Scheduler;
    private readonly ratings: RatingStore;
    /** Statistiques des joueurs (null : pas enregistrées). */
    private readonly playerStats: PlayerStats | null;
    /** Ce que font les deux joueurs pendant le duel, pour leurs statistiques. */
    private readonly tally: GameTally;
    private readonly match: ClassicMatch;
    private cancelTimer: (() => void) | null = null;
    private finished = false;
    /** L'élo du duel a été enregistré. */
    private rated = false;
    /** Un joueur est en train d'abandonner (drop). */
    private dropping = false;

    constructor(seats: readonly [RankedSeat, RankedSeat], scheduler: Scheduler, ratings: RatingStore, options: RankedDuelOptions = {}) {
        this.seats = seats;
        this.scheduler = scheduler;
        this.ratings = ratings;
        this.playerStats = options.playerStats ?? null;
        this.tally = new GameTally(seats[0].language);
        this.seed = (options.seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
        this.random = Random.seeded(this.seed);
        const seatOf = (sid: string): RankedSeat | undefined => seats.find((seat) => seat.player.sid === sid);
        this.game = {
            state: emptyState({ match: 0, language: seats[0].language }, "countdown", "ranked", rulesOf("ranked")),
            language: seats[0].language,
            // Les joueurs du duel encore là ; les spectateurs de chaque salle n'en font pas partie.
            get players(): ReadonlyMap<string, HostedPlayer> {
                return new Map(seats.filter((seat) => !seat.detached && seat.present()).map((seat) => [seat.player.sid, seat.player]));
            },
            view: (sid: string, next?: GridRushView): GridRushView => {
                const seat = seatOf(sid);
                if (!seat) throw new Error(`joueur ${sid} absent du duel`);
                return seat.view(next);
            },
            now: () => scheduler.now(),
        };
        this.match = new ClassicMatch(this, { firstCountdownMs: CONFIG.ranked.introMs });
    }

    public get stats(): LetterStats {
        return this.seats[0]!.stats;
    }

    public get dictionaries(): Dictionaries {
        return this.seats[0]!.dictionaries;
    }

    /** Lance le duel : compte à rebours de la manche 1 dans les deux salles. */
    public start(): void {
        for (const seat of this.seats) {
            seat.paired(this);
            this.game.state.names[seat.player.sid] = seat.player.name;
            this.tally.join(seat.player.sid, seat.player);
        }
        this.game.state.duel = { before: this.standings(), after: null };
        this.log(`duel ${this.seats.map((seat) => seat.player.name).join(" contre ")} en ${this.game.language}`);
        this.run(() => this.match.begin(this.seats.map((seat) => seat.player.sid)));
    }

    public submit(player: HostedPlayer, submission: Submission): WordResult {
        if (this.finished) return { ok: false, word: submission.typed, reason: "notPlaying", path: [] };
        // Une seule horloge pour les deux salles : le temps départage les égalités.
        return this.run(() => this.match.submit(player, { ...submission, at: this.scheduler.now() }));
    }

    /** Un joueur quitte sa salle, y passe spectateur, ou sa salle arrête la partie : il abandonne. */
    public drop(player: HostedPlayer): void {
        if (this.finished) return;
        this.dropping = true;
        try {
            this.run(() => this.match.drop(player));
        } finally {
            this.dropping = false;
        }
    }

    /** Applique un changement, puis le recopie dans les salles. */
    private run<T>(change: () => T): T {
        const result = change();
        if (!this.finished) {
            // Gagnant connu (récap de la dernière manche) : l'élo est calculé tout de suite, pour s'y afficher.
            if (this.game.state.winner !== null) this.rate();
            this.publish();
        }
        return result;
    }

    /** L'élo et le rang de chaque joueur, maintenant. */
    private standings(): DuelPlayer[] {
        return this.seats.map((seat) => ({
            sid: seat.player.sid,
            name: seat.player.name,
            ...this.ratings.standing({ userId: seat.player.userId, name: seat.player.name }),
        }));
    }

    private publish(): void {
        const state = this.game.state;
        const msLeft = state.phaseEndsAt > 0 ? Math.max(0, state.phaseEndsAt - this.scheduler.now()) : null;
        for (const seat of this.seats) if (!seat.detached) seat.show(state, msLeft);
    }

    // ───────────────────────── MatchHost ─────────────────────────

    public schedule(ms: number, next: () => void): void {
        this.cancelSchedule();
        this.game.state.phaseEndsAt = this.scheduler.now() + ms;
        this.game.state.phaseMs = ms;
        this.cancelTimer = this.scheduler.after(ms, () => {
            this.cancelTimer = null;
            if (!this.finished) this.run(next);
        });
    }

    public cancelSchedule(): void {
        this.cancelTimer?.();
        this.cancelTimer = null;
    }

    /**
     * Fin du duel : chaque salle termine sa partie, gagnée ou perdue pour son joueur.
     * Sur abandon, l'élo n'a été vu dans aucun récap : l'écran de fin reste affiché un moment avant.
     */
    public end(ranking: readonly string[]): void {
        this.cancelSchedule();
        const state = this.game.state;
        const winner = state.winner;
        if (winner !== null) this.rate();
        const linger = this.dropping && state.duel?.after != null;
        state.phaseEndsAt = linger ? this.scheduler.now() + CONFIG.ranked.resultMs : 0;
        state.phaseMs = linger ? CONFIG.ranked.resultMs : 0;
        this.publish();
        this.finished = true;
        this.saveStats(winner);
        const finish = (): void => {
            for (const seat of this.seats) if (!seat.detached) seat.finish(ranking, winner);
        };
        if (linger) this.scheduler.after(CONFIG.ranked.resultMs, finish);
        else finish();
    }

    /**
     * Une fois, dès que le duel a un gagnant : l'élo bouge (un abandon est une défaite), pas entre deux sessions
     * du même compte. Les élos d'après vont dans l'état.
     */
    private rate(): void {
        const state = this.game.state;
        if (this.rated || state.winner === null) return;
        this.rated = true;
        const won = this.seats.find((seat) => seat.player.sid === state.winner);
        const lost = this.seats.find((seat) => seat !== won);
        if (won && lost && won.player.userId !== lost.player.userId) {
            const result = this.ratings.recordDuel(
                { userId: won.player.userId, name: won.player.name },
                { userId: lost.player.userId, name: lost.player.name },
            );
            this.log(`élo : ${result.winner.name} ${result.winner.rating}, ${result.loser.name} ${result.loser.rating}`);
        }
        if (state.duel) state.duel.after = this.standings();
    }

    /** Personne n'entre dans un duel en cours : rien à oublier. */
    public forget(): void {}

    public placed(sid: string, word: string): void {
        this.tally.placed(sid, word);
    }

    /** Un duel fini compte pour les deux joueurs, abandon compris. Une base en panne ne bloque jamais la fin. */
    private saveStats(winner: string | null): void {
        if (!this.playerStats) return;
        try {
            this.playerStats.record(this.tally.result(winner));
        } catch (error) {
            this.log(`statistiques non enregistrées : ${String(error)}`);
        }
    }

    public nameOf(sid: string): string {
        return this.seats.find((seat) => seat.player.sid === sid)?.player.name ?? this.game.state.names[sid] ?? "?";
    }

    public log(message: string): void {
        console.log(`[ranked ${this.seed.toString(16).padStart(8, "0")}] ${message}`);
    }
}
