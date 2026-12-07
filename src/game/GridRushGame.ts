import { WordBombError, type HostedGame, type HostedPlayer, type HostedSubmit } from "@wordbombio/sdk";
import { CONFIG } from "../config.ts";
import { Grid } from "../grid/Grid.ts";
import { GridGenerator } from "../grid/GridGenerator.ts";
import type { LetterStats } from "../lang/LetterStats.ts";
import type { LetterStatsProvider } from "../lang/LetterStatsProvider.ts";
import { WORD_EVENT, type GridRushState, type GridRushView, type Phase, type RoundRecap, type SubmitData, type WordResult } from "../shared/protocol.ts";
import { EliminationPolicy, type EliminationDecision } from "./EliminationPolicy.ts";
import { PlayerRound } from "./PlayerRound.ts";
import { Round, type Standing } from "./Round.ts";
import { Tournament } from "./Tournament.ts";

export type Game = HostedGame<GridRushState, GridRushView>;

const ACTIVE_PHASES: ReadonlySet<Phase> = new Set(["countdown", "playing", "recap", "over"]);
const END_RETRY_MS = 3_000;

/**
 * Une salle qui joue à GridRush. Enchaîne les phases d'une partie :
 * countdown → playing → recap → (countdown → playing → recap)… → over → game.end.
 *
 * Le jeu vit dans Tournament et Round ; game.state n'en est que le reflet public,
 * et game.view(sid) le reflet privé de chaque joueur.
 */
export class GridRushGame {
    private readonly game: Game;
    private readonly letters: LetterStatsProvider;
    private readonly elimination = new EliminationPolicy();
    private stats: LetterStats | null = null;
    private tournament: Tournament | null = null;
    private round: Round | null = null;
    /** La grille de la prochaine manche, tirée pendant le compte à rebours (gardée secrète jusque-là). */
    private nextGrid: Grid | null = null;
    private cancelPhaseTimer: (() => void) | null = null;

    constructor(game: Game, letters: LetterStatsProvider) {
        this.game = game;
        this.letters = letters;

        // Un état repris en cours de partie est gardé : onStart le reprendra. Sinon, état neuf.
        const kept = game.resumed && game.started && game.state.match === game.match && ACTIVE_PHASES.has(game.state.phase);
        if (!kept) game.state = GridRushGame.emptyState(game, game.state.phase === "unsupported" ? "unsupported" : "waiting");

        // Les écouteurs sont posés avant tout await : join et start partent juste après le retour du handler.
        game.on("join", ({ player }) => this.onJoin(player));
        game.on("leave", ({ player }) => this.onLeave(player));
        game.on("change", ({ player, previous }) => this.onChange(player, previous));
        game.on("start", () => this.onStart());
        game.on("stop", () => this.onStop());
        game.on("submit", (submit) => this.onSubmit(submit));
        game.on("close", ({ reason }) => this.log(`fermée (${reason})`));

        this.log(`ouverte en ${game.language}${game.resumed ? " (reprise)" : ""}`);
        void this.checkLanguage();
    }

    private get state(): GridRushState {
        return this.game.state;
    }

    private static emptyState(game: Game, phase: Phase): GridRushState {
        return {
            match: game.match,
            phase,
            language: game.language,
            round: 0,
            phaseEndsAt: 0,
            grid: [],
            bonusCell: -1,
            alive: [],
            duelWins: 0,
            wins: {},
            out: [],
            names: {},
            scores: {},
            wordCounts: {},
            recap: null,
            winner: null,
        };
    }

    // ───────────────────────── Évènements de la salle ─────────────────────────

    private onJoin(player: HostedPlayer): void {
        this.state.names[player.sid] = player.name;
        const view = this.game.view(player.sid);
        view.words ??= [];
    }

    private onLeave(player: HostedPlayer): void {
        this.dropPlayer(player);
    }

    /** Un joueur en lice qui passe spectateur abandonne, comme s'il était parti. */
    private onChange(player: HostedPlayer, previous: HostedPlayer): void {
        this.state.names[player.sid] = player.name;
        if (player.spectating && !previous.spectating) this.dropPlayer(player);
    }

    private dropPlayer(player: HostedPlayer): void {
        const tournament = this.tournament;
        if (!tournament?.isAlive(player.sid)) return;
        tournament.leave(player.sid, player.name);
        this.round?.remove(player.sid);
        delete this.state.scores[player.sid];
        delete this.state.wordCounts[player.sid];
        this.state.alive = tournament.alive;
        this.state.out = tournament.out;
        this.log(`${player.name} abandonne (${tournament.alive.length} en lice)`);

        // Plus assez de joueurs pour continuer : la partie s'arrête tout de suite, sauf pendant un récap
        // (il se termine normalement et la fin de partie est décidée à ce moment-là).
        if (this.state.phase !== "recap" && this.state.phase !== "over" && tournament.isDecided(false)) this.finishMatch();
    }

    private async onStart(): Promise<void> {
        const signal = this.game.signal;
        const stats = await this.loadStats();
        if (signal.aborted) return;
        if (!stats) {
            this.game.state = GridRushGame.emptyState(this.game, "unsupported");
            this.log(`langue ${this.game.language} non jouable, partie annulée`);
            this.endWith([]);
            return;
        }
        this.stats = stats;

        // Même partie que celle de l'état gardé (process redémarré) : on la reprend là où elle en était.
        if (this.state.match === this.game.match && ACTIVE_PHASES.has(this.state.phase) && this.state.round > 0) {
            this.resume();
        } else {
            this.beginMatch();
        }
    }

    private onStop(): void {
        this.cancelPhaseTimer = null;
        this.tournament = null;
        this.round = null;
        this.nextGrid = null;
        // Une partie finie garde son résultat affiché ; une partie coupée par la salle revient à l'attente.
        if (this.state.phase !== "over" && this.state.phase !== "unsupported") {
            this.state.phase = "waiting";
            this.state.phaseEndsAt = 0;
            this.state.grid = [];
            this.state.bonusCell = -1;
        }
        this.log("partie arrêtée");
    }

    private onSubmit(submit: HostedSubmit<GridRushState, GridRushView>): void {
        const sid = submit.player.sid;
        const data = submit.data as Partial<SubmitData> | undefined;
        const result: WordResult =
            this.round && this.state.phase === "playing"
                ? this.round.submit(sid, {
                      typed: submit.typed,
                      path: data?.path,
                      inDictionary: submit.valid || submit.folded,
                      at: this.game.now(),
                  })
                : { ok: false, word: submit.typed, reason: "notPlaying", path: [] };

        if (result.ok && this.round) {
            this.state.scores[sid] = this.round.scoreOf(sid);
            this.state.wordCounts[sid] = this.round.wordsOf(sid).length;
            this.game.view(sid).words = this.round.wordsOf(sid);
        }
        this.game.emit(WORD_EVENT, result, { to: sid });
    }

    // ───────────────────────── Phases ─────────────────────────

    private beginMatch(): void {
        const players = [...this.game.players.values()].filter((player) => !player.spectating);
        this.game.state = GridRushGame.emptyState(this.game, "countdown");
        for (const player of this.game.players.values()) {
            this.state.names[player.sid] = player.name;
            this.game.view(player.sid, { words: [] });
        }
        if (players.length === 0) {
            this.endWith([]);
            return;
        }
        this.tournament = new Tournament(players.map((player) => player.sid));
        this.state.duelWins = this.tournament.duelWins;
        this.log(`partie lancée avec ${players.length} joueur(s)`);
        this.startCountdown();
    }

    private startCountdown(): void {
        const tournament = this.tournament!;
        const number = tournament.nextRound();
        this.nextGrid = new GridGenerator(this.stats!).generate();
        this.round = null;

        const state = this.state;
        state.phase = "countdown";
        state.round = number;
        state.grid = [];
        state.bonusCell = -1;
        state.alive = tournament.alive;
        state.out = tournament.out;
        state.scores = Object.fromEntries(tournament.alive.map((sid) => [sid, 0]));
        state.wordCounts = Object.fromEntries(tournament.alive.map((sid) => [sid, 0]));
        state.recap = null;
        state.winner = null;
        for (const sid of this.game.players.keys()) this.game.view(sid, { words: [] });

        this.schedule(CONFIG.countdownMs, () => this.startPlaying());
    }

    private startPlaying(): void {
        const tournament = this.tournament!;
        const grid = this.nextGrid ?? new GridGenerator(this.stats!).generate();
        this.nextGrid = null;
        this.round = new Round(tournament.round, grid, this.game.language, tournament.alive);

        this.state.phase = "playing";
        this.state.grid = [...grid.letters];
        this.state.bonusCell = grid.bonusCell;
        this.log(`manche ${tournament.round} : ${grid.letters.join("")} (bonus ${grid.letterAt(grid.bonusCell)})`);

        this.schedule(CONFIG.roundMs, () => this.finishRound());
    }

    private finishRound(): void {
        const tournament = this.tournament!;
        const round = this.round!;
        const standings = round.standings();
        const decision = this.decideElimination(tournament, standings);
        for (const sid of decision.eliminated) tournament.eliminate(sid, this.nameOf(sid));

        const recap: RoundRecap = {
            round: round.number,
            tie: decision.tie,
            noElimination: tournament.duel && decision.eliminated.length === 0 && !decision.tie,
            players: standings.map((standing) => ({
                sid: standing.sid,
                name: this.nameOf(standing.sid),
                score: standing.score,
                words: standing.words,
                wins: tournament.duel ? tournament.winsOf(standing.sid) : null,
                eliminated: decision.eliminated.includes(standing.sid),
            })),
        };

        const state = this.state;
        state.phase = "recap";
        state.recap = recap;
        if (tournament.duel) state.wins = tournament.wins;
        state.alive = tournament.alive;
        state.out = tournament.out;
        state.winner = tournament.isDecided(true) ? tournament.winner : null;
        this.log(
            `fin de manche ${round.number} : ` +
                (decision.tie ? "égalité, personne n'est éliminé" : `${decision.eliminated.map((sid) => this.nameOf(sid)).join(", ") || "personne"} éliminé`),
        );

        this.schedule(CONFIG.recapMs, () => (tournament.isDecided(true) ? this.finishMatch() : this.startCountdown()));
    }

    /**
     * Hors duel : le dernier de la manche sort.
     * En duel : le meilleur score gagne la manche (égalité : elle ne compte pour personne),
     * et l'autre sort quand le gagnant atteint le nombre de manches à gagner.
     */
    private decideElimination(tournament: Tournament, standings: readonly Standing[]): EliminationDecision {
        if (!tournament.duel) return this.elimination.decide(standings);
        const roundWinner = tournament.addRound(standings);
        if (roundWinner === null) return { eliminated: [], tie: standings.length > 1 };
        const champion = tournament.duelChampion;
        if (champion === null) return { eliminated: [], tie: false };
        return { eliminated: standings.map((standing) => standing.sid).filter((sid) => sid !== champion), tie: false };
    }

    private finishMatch(): void {
        const tournament = this.tournament;
        if (!tournament) return;
        this.cancelPhaseTimer?.();
        this.cancelPhaseTimer = null;

        // Une partie arrêtée en pleine manche (abandons) n'a pas de récap de cette manche :
        // on garde la grille visible et le dernier récap éventuel.
        this.state.phase = "over";
        this.state.phaseEndsAt = 0;
        this.state.alive = tournament.alive;
        this.state.out = tournament.out;
        this.state.winner = tournament.winner;
        this.log(`partie finie, gagnant : ${tournament.winner ? this.nameOf(tournament.winner) : "personne"}`);
        this.endWith(tournament.ranking());
    }

    /** Reprend la phase en cours après un redémarrage du process (état et vues gardés par le serveur). */
    private resume(): void {
        const state = this.state;
        const present = (sid: string) => this.game.players.has(sid);
        this.tournament = new Tournament(state.alive, state.out, state.round, state.wins ?? {});
        state.duelWins = this.tournament.duelWins;
        // Les joueurs partis pendant l'absence du process abandonnent.
        for (const sid of state.alive) if (!present(sid)) this.tournament.leave(sid, this.nameOf(sid));
        state.alive = this.tournament.alive;
        state.out = this.tournament.out;

        if (state.grid.length === Grid.CELLS && state.bonusCell >= 0) {
            const players = this.tournament.alive.map((sid) => PlayerRound.fromWords(sid, this.game.view(sid).words ?? []));
            this.round = new Round(state.round, new Grid(state.grid, state.bonusCell), this.game.language, players);
        }
        this.log(`reprise en phase ${state.phase}, manche ${state.round}`);

        const left = Math.max(0, state.phaseEndsAt - this.game.now());
        switch (state.phase) {
            case "countdown":
                this.schedule(left, () => this.startPlaying());
                return;
            case "playing":
                if (this.round) this.schedule(left, () => this.finishRound());
                else this.startCountdown();
                return;
            case "recap":
                this.schedule(left, () => (this.tournament!.isDecided(true) ? this.finishMatch() : this.startCountdown()));
                return;
            default:
                this.finishMatch();
        }
    }

    // ───────────────────────── Outils ─────────────────────────

    /** Programme la fin de la phase en cours et la publie (state.phaseEndsAt) pour les comptes à rebours. */
    private schedule(ms: number, next: () => void): void {
        this.cancelPhaseTimer?.();
        this.state.phaseEndsAt = this.game.now() + ms;
        this.cancelPhaseTimer = this.game.after(ms, next);
    }

    /** Termine la partie côté Word Bomb, en réessayant tant que le serveur est indisponible. */
    private endWith(ranking: string[]): void {
        const signal = this.game.signal;
        const seated = ranking.filter((sid) => {
            const player = this.game.players.get(sid);
            return player !== undefined && !player.spectating;
        });
        const attempt = (): void => {
            this.game.end(seated).catch((error: unknown) => {
                const retry = error instanceof WordBombError && (error.code === "GAME_SERVER_DOWN" || error.code === "RATE_LIMITED");
                if (retry && !signal.aborted) this.game.after(END_RETRY_MS, attempt);
                else if (!signal.aborted) this.log(`game.end a échoué : ${String(error)}`);
            });
        };
        attempt();
    }

    private async loadStats(): Promise<LetterStats | null> {
        try {
            return await this.letters.get(this.game.language);
        } catch (error) {
            this.log(`statistiques de lettres indisponibles pour ${this.game.language} : ${String(error)}`);
            return null;
        }
    }

    /** Affiche dès le lobby qu'une langue n'est pas jouable. */
    private async checkLanguage(): Promise<void> {
        const stats = await this.loadStats();
        const phase = this.state.phase;
        if (phase === "waiting" || phase === "unsupported") {
            this.state.phase = stats ? "waiting" : "unsupported";
            this.state.language = this.game.language;
        }
    }

    private nameOf(sid: string): string {
        return this.game.players.get(sid)?.name ?? this.state.names[sid] ?? "?";
    }

    private log(message: string): void {
        console.log(`[${this.game.key.slice(0, 8)}] ${message}`);
    }
}
