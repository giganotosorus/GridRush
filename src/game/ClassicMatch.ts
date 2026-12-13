import type { HostedPlayer } from "@wordbombio/sdk";
import { CONFIG } from "../config.ts";
import { GridFinder } from "../dict/GridFinder.ts";
import { Grid } from "../grid/Grid.ts";
import { GridGenerator } from "../grid/GridGenerator.ts";
import type { RoundRecap, WordResult } from "../shared/protocol.ts";
import { EliminationPolicy, type EliminationDecision } from "./EliminationPolicy.ts";
import { Match, type MatchHost } from "./Match.ts";
import { PlayerRound } from "./PlayerRound.ts";
import { Round, type Standing, type Submission } from "./Round.ts";
import { Tournament } from "./Tournament.ts";

/**
 * Le mode classique : countdown → playing → recap → (countdown → playing → recap)… → over.
 * Le dernier de chaque manche sort ; à deux au départ, duel en manches gagnées ; seul, une manche.
 * Aussi le mode 5x5 (state.rules.gridSize), avec des manches plus longues.
 */
export class ClassicMatch extends Match {
    /** Compte à rebours de la manche 1 (le ranked l'allonge pour l'écran « Adversaire trouvé ! »). */
    private readonly firstCountdownMs: number;
    private tournament: Tournament | null = null;
    private round: Round | null = null;
    /** La grille de la prochaine manche, tirée pendant le compte à rebours (gardée secrète jusque-là). */
    private nextGrid: Grid | null = null;
    /** Ceux qui sont entrés après le lancement (pas ceux qui reviennent). */
    private readonly latecomers = new Set<string>();

    constructor(host: MatchHost, options: { firstCountdownMs?: number } = {}) {
        super(host);
        this.firstCountdownMs = options.firstCountdownMs ?? CONFIG.countdownMs;
    }

    public begin(players: readonly string[]): void {
        this.tournament = new Tournament(players);
        this.state.duelWins = this.tournament.duelWins;
        this.startCountdown();
    }

    public submit(player: HostedPlayer, submission: Submission): WordResult {
        const sid = player.sid;
        if (!this.round || this.state.phase !== "playing") return { ok: false, word: submission.typed, reason: "notPlaying", path: [] };
        const result = this.round.submit(sid, submission);
        if (result.ok) {
            this.host.placed(sid, result.word);
            this.state.scores[sid] = this.round.scoreOf(sid);
            this.state.wordCounts[sid] = this.round.wordsOf(sid).length;
            this.setView(sid, this.round.wordsOf(sid));
        }
        return result;
    }

    /** Les entrées sont ouvertes jusqu'à la fin de la manche 1, avant toute élimination. */
    private get open(): boolean {
        return this.state.round === 1 && (this.state.phase === "countdown" || this.state.phase === "playing");
    }

    /** Le joueur entre tout de suite, à zéro, avec le temps qui reste. Un solo devient un duel, un duel une partie à éliminations. */
    public override admit(player: HostedPlayer): boolean {
        const tournament = this.tournament;
        const sid = player.sid;
        if (!tournament || !this.open || tournament.isAlive(sid)) return false;
        const former = this.formerExits(player).map((out) => out.sid);
        if (former.length === 0) this.latecomers.add(sid);
        tournament.enter(sid, former);
        this.round?.enter(sid);
        this.state.alive = tournament.alive;
        this.state.out = tournament.out;
        this.state.duelWins = tournament.duelWins;
        this.state.scores[sid] = 0;
        this.state.wordCounts[sid] = 0;
        this.setView(sid, []);
        this.host.log(`${player.name} ${former.length > 0 ? "revient" : "entre"} en cours de partie (${tournament.alive.length} en lice)`);
        return true;
    }

    public drop(player: HostedPlayer): void {
        const tournament = this.tournament;
        if (!tournament?.isAlive(player.sid)) return;
        if (this.open && this.latecomers.delete(player.sid)) {
            // Entré puis reparti avant la fin de la manche 1 : le solo ou le duel des autres reprend son format.
            tournament.forget(player.sid);
            this.host.forget(player.sid);
            this.state.duelWins = tournament.duelWins;
        } else {
            tournament.leave(player.sid, player.name);
            this.rememberDeparture(player);
        }
        this.round?.remove(player.sid);
        delete this.state.scores[player.sid];
        delete this.state.wordCounts[player.sid];
        this.state.alive = tournament.alive;
        this.state.out = tournament.out;
        this.host.log(`${player.name} abandonne (${tournament.alive.length} en lice)`);

        // Plus assez de joueurs pour continuer : la partie s'arrête tout de suite, sauf pendant un récap
        // (il se termine normalement et la fin de partie est décidée à ce moment-là).
        if (this.state.phase !== "recap" && this.state.phase !== "over" && tournament.isDecided(false)) this.finishMatch();
    }

    // ───────────────────────── Phases ─────────────────────────

    private startCountdown(): void {
        const tournament = this.tournament!;
        const number = tournament.nextRound();
        this.nextGrid = this.drawGrid();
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
        for (const sid of this.game.players.keys()) this.setView(sid, []);

        this.host.schedule(number === 1 ? this.firstCountdownMs : CONFIG.countdownMs, () => this.startPlaying());
    }

    private startPlaying(): void {
        const tournament = this.tournament!;
        const grid = this.nextGrid ?? this.drawGrid();
        this.nextGrid = null;
        this.round = new Round(tournament.round, grid, this.game.language, tournament.alive, this.state.rules);

        this.state.phase = "playing";
        this.state.grid = [...grid.letters];
        this.state.bonusCell = grid.bonusCell;
        this.host.log(`manche ${tournament.round} : ${grid.letters.join("")} (bonus ${grid.letterAt(grid.bonusCell)})`);

        this.host.schedule(this.state.rules.gridSize === 5 ? CONFIG.roundMs5x5 : CONFIG.roundMs, () => this.finishRound());
    }

    /**
     * Une grille de la taille de la partie. Case dorée obligatoire : une grille où assez de mots passent par elle,
     * d'après la base de mots ; dans une langue que la base n'a pas, le tirage ordinaire.
     */
    private drawGrid(): Grid {
        const rules = this.state.rules;
        const generator = new GridGenerator(this.host.stats, this.host.random, rules.gridSize);
        const dictionary = rules.bonusRequired ? this.host.dictionaries.list(this.game.language) : null;
        return dictionary ? GridFinder.find(generator, rules, dictionary, CONFIG.grid.minBonusWords).grid : generator.generate();
    }

    private finishRound(): void {
        const tournament = this.tournament!;
        const round = this.round!;
        const standings = round.standings();
        const decision = this.decideElimination(tournament, standings);
        for (const sid of decision.eliminated) tournament.eliminate(sid, this.host.nameOf(sid));

        const recap: RoundRecap = {
            round: round.number,
            tie: decision.tie,
            noElimination: tournament.duel && decision.eliminated.length === 0,
            roundWinner: decision.roundWinner,
            players: standings.map((standing) => ({
                sid: standing.sid,
                name: this.host.nameOf(standing.sid),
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
        const tie = decision.tie === null ? "" : decision.tie === "speed" ? " (égalité, départagée au temps)" : " (égalité, tirage au sort)";
        this.host.log(
            `fin de manche ${round.number} : ` +
                (decision.roundWinner ? `${this.host.nameOf(decision.roundWinner)} gagne la manche${tie}, ` : "") +
                `${decision.eliminated.map((sid) => this.host.nameOf(sid)).join(", ") || "personne"} éliminé` +
                (tournament.duel ? "" : tie),
        );

        this.host.schedule(CONFIG.recapMs, () => this.afterRecap());
    }

    private afterRecap(): void {
        if (this.tournament!.isDecided(true)) this.finishMatch();
        else this.startCountdown();
    }

    /**
     * Hors duel : le dernier de la manche sort (égalité : le plus lent à atteindre ce score).
     * En duel : le meilleur score gagne la manche (égalité : le plus rapide à l'atteindre),
     * et l'autre sort quand le gagnant atteint le nombre de manches à gagner.
     * Dans les deux cas, tirage au sort si les ex æquo n'ont rien marqué (TieBreaker).
     */
    private decideElimination(tournament: Tournament, standings: readonly Standing[]): EliminationDecision & { roundWinner: string | null } {
        if (!tournament.duel) return { ...new EliminationPolicy(this.host.random).decide(standings), roundWinner: null };
        const round = tournament.addRound(standings, this.host.random);
        if (round === null) return { eliminated: [], tie: null, roundWinner: null };
        const champion = tournament.duelChampion;
        const eliminated = champion === null ? [] : standings.map((standing) => standing.sid).filter((sid) => sid !== champion);
        return { eliminated, tie: round.tie, roundWinner: round.winner };
    }

    private finishMatch(): void {
        const tournament = this.tournament;
        if (!tournament) return;
        this.host.cancelSchedule();

        // Une partie arrêtée en pleine manche (abandons) n'a pas de récap de cette manche :
        // on garde la grille visible et le dernier récap éventuel.
        this.state.phase = "over";
        this.state.phaseEndsAt = 0;
        this.state.alive = tournament.alive;
        this.state.out = tournament.out;
        this.state.winner = tournament.winner;
        this.host.log(`partie finie, gagnant : ${tournament.winner ? this.host.nameOf(tournament.winner) : "personne"}`);
        this.host.end(tournament.ranking());
    }

    public resume(): void {
        const state = this.state;
        const present = (sid: string) => this.game.players.has(sid);
        this.tournament = new Tournament(state.alive, state.out, state.round, state.wins ?? {});
        state.duelWins = this.tournament.duelWins;
        // Les joueurs partis pendant l'absence du process abandonnent.
        for (const sid of state.alive) if (!present(sid)) this.tournament.leave(sid, this.host.nameOf(sid));
        state.alive = this.tournament.alive;
        state.out = this.tournament.out;

        if (state.grid.length === state.rules.gridSize ** 2 && state.bonusCell >= 0) {
            const players = this.tournament.alive.map((sid) => PlayerRound.fromWords(sid, this.game.view(sid).words ?? []));
            this.round = new Round(state.round, new Grid(state.grid, state.bonusCell), this.game.language, players, state.rules);
        }
        this.host.log(`reprise en phase ${state.phase}, manche ${state.round}`);

        const left = Math.max(0, state.phaseEndsAt - this.game.now());
        switch (state.phase) {
            case "countdown":
                this.host.schedule(left, () => this.startPlaying());
                return;
            case "playing":
                if (this.round) this.host.schedule(left, () => this.finishRound());
                else this.startCountdown();
                return;
            case "recap":
                this.host.schedule(left, () => this.afterRecap());
                return;
            default:
                this.finishMatch();
        }
    }
}
