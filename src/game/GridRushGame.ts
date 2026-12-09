import { WordBombError, type HostedGame, type HostedInput, type HostedPlayer, type HostedSubmit } from "@wordbombio/sdk";
import { CONFIG } from "../config.ts";
import { Grid } from "../grid/Grid.ts";
import { GridGenerator } from "../grid/GridGenerator.ts";
import type { LetterStats } from "../lang/LetterStats.ts";
import type { LetterStatsProvider } from "../lang/LetterStatsProvider.ts";
import { modeById, type GameMode, type GameOptions, type MatchOutcome } from "../modes/index.ts";
import {
    STOP_VOTE_INPUT,
    WORD_EVENT,
    type GridRushState,
    type GridRushView,
    type Phase,
    type RoundRecap,
    type StopVoteData,
    type SubmitData,
    type WordResult,
} from "../shared/protocol.ts";
import type { GridSolver } from "../words/GridSolver.ts";
import { PlayerRound } from "./PlayerRound.ts";
import { Round } from "./Round.ts";
import { Tournament } from "./Tournament.ts";

export type Game = HostedGame<GridRushState, GridRushView, GameOptions>;

const ACTIVE_PHASES: ReadonlySet<Phase> = new Set(["countdown", "playing", "recap", "over"]);
const END_RETRY_MS = 3_000;

/**
 * Une salle qui joue à GridRush. Enchaîne les phases d'une partie :
 * countdown → playing → recap → (countdown → playing → recap)… → over → game.end.
 *
 * Le jeu vit dans Tournament et Round ; game.state n'en est que le reflet public,
 * et game.view(sid) le reflet privé de chaque joueur. Ce qui change d'un mode de jeu à l'autre
 * (durée, fin de manche, élimination, classement) est demandé au GameMode de la partie (src/modes/).
 */
export class GridRushGame {
    private readonly game: Game;
    private readonly letters: LetterStatsProvider;
    private readonly solver: GridSolver;
    /** Le mode de la partie en cours (fixé au lancement : l'hôte ne change les options qu'entre deux parties). */
    private mode: GameMode;
    private stats: LetterStats | null = null;
    private tournament: Tournament | null = null;
    private round: Round | null = null;
    /** La grille de la prochaine manche, tirée pendant le compte à rebours (gardée secrète jusque-là). */
    private nextGrid: Grid | null = null;
    /** Les mots de cette grille, demandés au GridSolver pendant le compte à rebours. */
    private nextSolutions: Promise<Iterable<string> | null> | null = null;
    private cancelPhaseTimer: (() => void) | null = null;

    constructor(game: Game, letters: LetterStatsProvider, solver: GridSolver) {
        this.game = game;
        this.letters = letters;
        this.solver = solver;

        // Un état repris en cours de partie est gardé : onStart le reprendra. Sinon, état neuf.
        const kept = game.resumed && game.started && game.state.match === game.match && ACTIVE_PHASES.has(game.state.phase);
        this.mode = kept ? modeById(game.state.mode) : modeById(game.options.mode);
        if (!kept) game.state = this.emptyState(game.state.phase === "unsupported" ? "unsupported" : "waiting");

        // Les écouteurs sont posés avant tout await : join et start partent juste après le retour du handler.
        game.on("join", ({ player }) => this.onJoin(player));
        game.on("leave", ({ player }) => this.onLeave(player));
        game.on("change", ({ player, previous }) => this.onChange(player, previous));
        game.on("start", () => this.onStart());
        game.on("stop", () => this.onStop());
        game.on("submit", (submit) => this.onSubmit(submit));
        game.on("input", (input) => this.onInput(input));
        game.on("options", ({ options }) => this.onOptions(options.mode));
        game.on("close", ({ reason }) => this.log(`fermée (${reason})`));

        this.log(`ouverte en ${game.language}, mode ${this.mode.id}${game.resumed ? " (reprise)" : ""}`);
        void this.checkLanguage();
    }

    private get state(): GridRushState {
        return this.game.state;
    }

    private emptyState(phase: Phase): GridRushState {
        const game = this.game;
        return {
            match: game.match,
            phase,
            mode: this.mode.id,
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
            stopVotes: null,
            progress: null,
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
        this.publishVotes();
        this.log(`${player.name} abandonne (${tournament.alive.length} en lice)`);

        // Plus assez de joueurs pour continuer : la partie s'arrête tout de suite, sauf pendant un récap
        // (il se termine normalement et la fin de partie est décidée à ce moment-là).
        if (this.state.phase !== "recap" && this.state.phase !== "over" && this.mode.isDecided(tournament, false)) this.finishMatch();
        // Sinon, le départ peut suffire à finir la manche (votes des joueurs restants).
        else this.checkRoundOver();
    }

    /** L'hôte a changé les options (toujours entre deux parties) : le lobby montre les règles du mode choisi. */
    private onOptions(mode: unknown): void {
        if (this.state.phase !== "waiting" && this.state.phase !== "unsupported") return;
        this.mode = modeById(mode);
        this.state.mode = this.mode.id;
    }

    private async onStart(): Promise<void> {
        const signal = this.game.signal;
        const stats = await this.loadStats();
        if (signal.aborted) return;
        if (!stats) {
            this.game.state = this.emptyState("unsupported");
            this.log(`langue ${this.game.language} non jouable, partie annulée`);
            this.endWith(null);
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
        this.nextSolutions = null;
        this.state.stopVotes = null;
        // Une partie finie garde son résultat affiché ; une partie coupée par la salle revient à l'attente.
        if (this.state.phase !== "over" && this.state.phase !== "unsupported") {
            this.state.phase = "waiting";
            this.state.phaseEndsAt = 0;
            this.state.grid = [];
            this.state.bonusCell = -1;
        }
        this.log("partie arrêtée");
    }

    private onSubmit(submit: HostedSubmit<GridRushState, GridRushView, GameOptions>): void {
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
            this.state.progress = this.round.progress();
            this.game.view(sid).words = this.round.wordsOf(sid);
        }
        this.game.emit(WORD_EVENT, result, { to: sid });
        if (result.ok) this.checkRoundOver();
    }

    /** Vote pour finir la manche, dans les modes qui l'ont. */
    private onInput(input: HostedInput<GridRushState, GridRushView, GameOptions>): void {
        if (input.name !== STOP_VOTE_INPUT) return;
        const round = this.round;
        if (!round || !this.mode.stopVote || this.state.phase !== "playing") return;
        const stop = (input.data as Partial<StopVoteData> | null)?.stop;
        if (typeof stop !== "boolean" || !round.voteStop(input.player.sid, stop)) return;
        this.publishVotes();
        this.checkRoundOver();
    }

    // ───────────────────────── Phases ─────────────────────────

    private beginMatch(): void {
        const players = [...this.game.players.values()].filter((player) => !player.spectating);
        this.mode = modeById(this.game.options.mode);
        this.game.state = this.emptyState("countdown");
        for (const player of this.game.players.values()) {
            this.state.names[player.sid] = player.name;
            this.game.view(player.sid, { words: [] });
        }
        if (players.length === 0) {
            this.endWith(null);
            return;
        }
        this.tournament = new Tournament(players.map((player) => player.sid));
        this.state.duelWins = this.mode.duelWins(this.tournament);
        this.log(`partie lancée en mode ${this.mode.id} avec ${players.length} joueur(s)`);
        this.startCountdown();
    }

    private startCountdown(): void {
        const tournament = this.tournament!;
        const number = tournament.nextRound();
        const grid = new GridGenerator(this.stats!).generate();
        this.nextGrid = grid;
        this.nextSolutions = this.mode.needsSolutions ? this.solve(grid) : null;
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
        state.stopVotes = null;
        state.progress = null;
        state.recap = null;
        state.winner = null;
        for (const sid of this.game.players.keys()) this.game.view(sid, { words: [] });

        this.endPhaseAfter(CONFIG.countdownMs, () => this.startPlaying());
    }

    private startPlaying(): void {
        const tournament = this.tournament!;
        const grid = this.nextGrid ?? new GridGenerator(this.stats!).generate();
        const solutions = this.nextSolutions ?? (this.mode.needsSolutions ? this.solve(grid) : null);
        this.nextGrid = null;
        this.nextSolutions = null;
        this.round = new Round(tournament.round, grid, this.game.language, tournament.alive);

        this.state.phase = "playing";
        this.state.grid = [...grid.letters];
        this.state.bonusCell = grid.bonusCell;
        this.state.stopVotes = this.mode.stopVote ? [] : null;
        this.log(`manche ${tournament.round} : ${grid.letters.join("")} (bonus ${grid.letterAt(grid.bonusCell)})`);

        this.endPhaseAfter(this.mode.roundMs(tournament), () => this.finishRound());
        if (solutions) this.attachSolutions(this.round, solutions);
    }

    /** Termine la manche en cours si le mode le décide (tout trouvé, votes…). */
    private checkRoundOver(): void {
        const round = this.round;
        const tournament = this.tournament;
        if (this.state.phase !== "playing" || !round || !tournament) return;
        if (this.mode.isRoundOver(round, tournament)) this.finishRound();
    }

    private finishRound(): void {
        const tournament = this.tournament!;
        const round = this.round!;
        const mode = this.mode;
        const standings = round.standings();
        const end = mode.closeRound(tournament, standings);
        for (const sid of end.eliminated) tournament.eliminate(sid, this.nameOf(sid));
        const duel = mode.duelWins(tournament) > 0;

        const recap: RoundRecap = {
            round: round.number,
            tie: end.tie,
            noElimination: end.noElimination,
            players: standings.map((standing) => ({
                sid: standing.sid,
                name: this.nameOf(standing.sid),
                score: standing.score,
                words: standing.words,
                wins: duel ? tournament.winsOf(standing.sid) : null,
                eliminated: end.eliminated.includes(standing.sid),
            })),
            missed: round.missing(),
        };

        const state = this.state;
        state.phase = "recap";
        state.recap = recap;
        state.stopVotes = null;
        if (duel) state.wins = tournament.wins;
        state.alive = tournament.alive;
        state.out = tournament.out;
        const decided = mode.isDecided(tournament, true);
        state.winner = decided ? mode.result(tournament, recap).winner : null;
        this.log(
            `fin de manche ${round.number} : ` +
                (end.tie ? "égalité, personne n'est éliminé" : `${end.eliminated.map((sid) => this.nameOf(sid)).join(", ") || "personne"} éliminé`) +
                (recap.missed ? `, ${recap.missed.length} mot(s) de la grille non trouvé(s)` : ""),
        );

        this.endPhaseAfter(CONFIG.recapMs, () => this.afterRecap());
    }

    private afterRecap(): void {
        if (this.mode.isDecided(this.tournament!, true)) this.finishMatch();
        else this.startCountdown();
    }

    private finishMatch(): void {
        const tournament = this.tournament;
        if (!tournament) return;
        this.cancelPhaseTimer?.();
        this.cancelPhaseTimer = null;

        // Une partie arrêtée en pleine manche (abandons) n'a pas de récap de cette manche :
        // on garde la grille visible et le dernier récap éventuel.
        const outcome = this.mode.result(tournament, this.state.recap);
        this.state.phase = "over";
        this.state.phaseEndsAt = 0;
        this.state.stopVotes = null;
        this.state.alive = tournament.alive;
        this.state.out = tournament.out;
        this.state.winner = outcome.winner;
        this.log(`partie finie, gagnant : ${outcome.winner ? this.nameOf(outcome.winner) : "personne"}`);
        this.endWith(outcome);
    }

    /** Reprend la phase en cours après un redémarrage du process (état et vues gardés par le serveur). */
    private resume(): void {
        const state = this.state;
        const present = (sid: string) => this.game.players.has(sid);
        this.tournament = new Tournament(state.alive, state.out, state.round, state.wins ?? {});
        state.duelWins = this.mode.duelWins(this.tournament);
        // Les joueurs partis pendant l'absence du process abandonnent.
        for (const sid of state.alive) if (!present(sid)) this.tournament.leave(sid, this.nameOf(sid));
        state.alive = this.tournament.alive;
        state.out = this.tournament.out;

        if (state.grid.length === Grid.CELLS && state.bonusCell >= 0) {
            const players = this.tournament.alive.map((sid) => PlayerRound.fromWords(sid, this.game.view(sid).words ?? []));
            const round = new Round(state.round, new Grid(state.grid, state.bonusCell), this.game.language, players);
            for (const sid of state.stopVotes ?? []) round.voteStop(sid, true);
            this.round = round;
        }
        this.log(`reprise en mode ${this.mode.id}, phase ${state.phase}, manche ${state.round}`);

        const left = Math.max(0, state.phaseEndsAt - this.game.now());
        switch (state.phase) {
            case "countdown":
                this.endPhaseAfter(left, () => this.startPlaying());
                return;
            case "playing": {
                const round = this.round;
                if (!round) return this.startCountdown();
                this.publishVotes();
                // Manche sans limite : pas de minuteur (phaseEndsAt vaut 0).
                if (this.mode.roundMs(this.tournament) === null) this.endPhaseAfter(null, () => {});
                else this.endPhaseAfter(left, () => this.finishRound());
                if (this.mode.needsSolutions) this.attachSolutions(round, this.solve(round.grid));
                this.checkRoundOver();
                return;
            }
            case "recap":
                this.endPhaseAfter(left, () => this.afterRecap());
                return;
            default:
                this.finishMatch();
        }
    }

    // ───────────────────────── Outils ─────────────────────────

    /**
     * Programme la fin de la phase en cours et la publie (state.phaseEndsAt) pour les comptes à rebours.
     * `ms` null : phase sans limite (phaseEndsAt à 0), elle finira autrement.
     */
    private endPhaseAfter(ms: number | null, next: () => void): void {
        this.cancelPhaseTimer?.();
        this.cancelPhaseTimer = null;
        if (ms === null) {
            this.state.phaseEndsAt = 0;
            return;
        }
        this.state.phaseEndsAt = this.game.now() + ms;
        this.cancelPhaseTimer = this.game.after(ms, next);
    }

    /** Publie les votes pour finir la manche, dans les modes qui en ont. */
    private publishVotes(): void {
        if (this.state.phase === "playing" && this.round && this.mode.stopVote) this.state.stopVotes = this.round.stopVoters;
    }

    /** Demande les mots d'une grille au GridSolver ; une erreur vaut « pas de liste ». */
    private solve(grid: Grid): Promise<Iterable<string> | null> {
        return this.solver.solve(grid, this.game.language).catch((error: unknown) => {
            this.log(`liste des mots de la grille indisponible : ${String(error)}`);
            return null;
        });
    }

    /** Donne à la manche les mots de sa grille dès qu'ils sont connus (si elle est toujours en cours). */
    private attachSolutions(round: Round, solutions: Promise<Iterable<string> | null>): void {
        const signal = this.game.signal;
        void solutions.then((words) => {
            if (!words || signal.aborted || this.round !== round || this.state.phase !== "playing") return;
            round.setSolutions(words);
            this.state.progress = round.progress();
            this.log(`grille : ${this.state.progress?.total ?? 0} mot(s) connus`);
            this.checkRoundOver();
        });
    }

    /**
     * Termine la partie côté Word Bomb, en réessayant tant que le serveur est indisponible.
     * `outcome` null, ou personne d'encore assis dans son classement : partie annulée, sans résultat.
     */
    private endWith(outcome: MatchOutcome | null): void {
        const signal = this.game.signal;
        const seated = (outcome?.ranking ?? []).filter((sid) => {
            const player = this.game.players.get(sid);
            return player !== undefined && !player.spectating;
        });
        const scores = outcome?.scores ? Object.fromEntries(seated.filter((sid) => sid in outcome.scores!).map((sid) => [sid, outcome.scores![sid]!])) : undefined;
        const attempt = (): void => {
            const ending = seated.length > 0 ? this.game.end({ ranking: seated, ...(scores ? { scores } : {}) }) : this.game.abort();
            ending.catch((error: unknown) => {
                const retry = error instanceof WordBombError && (error.code === "GAME_SERVER_DOWN" || error.code === "RATE_LIMITED");
                if (retry && !signal.aborted) this.game.after(END_RETRY_MS, attempt);
                else if (!signal.aborted) this.log(`fin de partie refusée : ${String(error)}`);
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
