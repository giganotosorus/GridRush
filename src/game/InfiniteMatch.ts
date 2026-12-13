import type { HostedPlayer } from "@wordbombio/sdk";
import { CONFIG } from "../config.ts";
import { GridFinder } from "../dict/GridFinder.ts";
import { GridSolver } from "../dict/GridSolver.ts";
import type { WordList } from "../dict/WordList.ts";
import { Grid } from "../grid/Grid.ts";
import { GridGenerator } from "../grid/GridGenerator.ts";
import { GIVE_UP_INPUT, type OutPlayer, type Reveal, type RevealPlayer, type WordResult } from "../shared/protocol.ts";
import { Match, type MatchHost } from "./Match.ts";
import { PlayerRound } from "./PlayerRound.ts";
import { Round, type Standing, type Submission } from "./Round.ts";

/**
 * Le mode infini : une seule grille, sans limite de temps. countdown → playing → over.
 * Les mots possibles viennent de la base de mots (GridSolver) ; le serveur Word Bomb reste seul juge :
 * un mot accepté qui n'y était pas s'ajoute aux mots possibles, un mot possible refusé en sort.
 * La partie finit dès qu'un joueur a placé tous les mots possibles, ou quand plus personne ne cherche
 * (abandons et départs). Tous les mots sont alors révélés, pendant CONFIG.infinite.revealMs avant game.end.
 * Classement au nombre de mots, puis aux points.
 */
export class InfiniteMatch extends Match {
    private readonly dictionary: WordList;
    private round: Round | null = null;
    /** La grille, tirée pendant le compte à rebours (gardée secrète jusque-là), et ses mots possibles. */
    private nextGrid: Grid | null = null;
    private readonly solutions = new Set<string>();
    /** Tous ceux qui ont joué la partie, arrivés en cours de route compris. */
    private participants: string[] = [];
    /** Ceux qui cherchent encore (state.alive). */
    private readonly searching = new Set<string>();
    private out: OutPlayer[] = [];

    constructor(host: MatchHost, dictionary: WordList) {
        super(host);
        this.dictionary = dictionary;
    }

    public begin(players: readonly string[]): void {
        this.participants = [...players];
        for (const sid of players) this.searching.add(sid);
        this.prepareGrid();

        const state = this.state;
        state.phase = "countdown";
        state.round = 1;
        state.alive = [...this.searching];
        state.scores = Object.fromEntries(players.map((sid) => [sid, 0]));
        state.wordCounts = Object.fromEntries(players.map((sid) => [sid, 0]));
        this.host.schedule(CONFIG.countdownMs, () => this.startPlaying());
    }

    public submit(player: HostedPlayer, submission: Submission): WordResult {
        const sid = player.sid;
        if (!this.round || this.state.phase !== "playing" || !this.searching.has(sid)) {
            return { ok: false, word: submission.typed, reason: "notPlaying", path: [] };
        }
        const result = this.round.submit(sid, submission);
        if (result.ok) this.host.placed(sid, result.word);

        // Le verdict vaut pour la langue du joueur : il ne touche aux mots possibles que si c'est celle de la grille.
        if ((player.language ?? this.game.language).toLowerCase() === this.game.language.toLowerCase()) {
            if (result.ok) this.solutions.add(result.word);
            else if (!submission.inDictionary) this.solutions.delete(result.word);
            this.state.total = this.solutions.size;
        }
        if (result.ok) {
            this.state.scores[sid] = this.round.scoreOf(sid);
            this.state.wordCounts[sid] = this.round.wordsOf(sid).length;
            this.setView(sid, this.round.wordsOf(sid));
        }
        // Un mot retiré peut suffire à compléter un joueur : on vérifie tout le monde.
        if ([...this.searching].some((other) => this.isComplete(other))) this.finish();
        return result;
    }

    public override input(player: HostedPlayer, name: string): void {
        if (name !== GIVE_UP_INPUT) return;
        if (this.state.phase !== "countdown" && this.state.phase !== "playing") return;
        this.stopSearching(player.sid, "gaveUp");
    }

    /**
     * On entre à tout moment avant la révélation, sur la même grille, à zéro. Un joueur parti qui revient perd ses mots
     * d'avant ; un abandon par le bouton est définitif (ce joueur-là reste classé avec ses mots).
     */
    public override admit(player: HostedPlayer): boolean {
        const sid = player.sid;
        if (this.state.phase !== "countdown" && this.state.phase !== "playing") return false;
        if (this.searching.has(sid)) return false;
        const exits = this.formerExits(player);
        if (exits.some((out) => out.reason === "gaveUp")) return false;

        const former = exits.map((out) => out.sid);
        this.out = this.out.filter((out) => !former.includes(out.sid));
        this.participants = [...this.participants.filter((other) => !former.includes(other)), sid];
        for (const old of former) {
            this.round?.remove(old);
            delete this.state.scores[old];
            delete this.state.wordCounts[old];
        }
        this.searching.add(sid);
        this.round?.enter(sid);
        this.state.alive = [...this.searching];
        this.state.out = [...this.out];
        this.state.scores[sid] = 0;
        this.state.wordCounts[sid] = 0;
        this.setView(sid, []);
        this.host.log(`${player.name} ${former.length > 0 ? "revient" : "entre"} en cours de partie (${this.searching.size} cherche(nt))`);
        return true;
    }

    public drop(player: HostedPlayer): void {
        if (this.state.phase === "over") return;
        this.rememberDeparture(player);
        this.stopSearching(player.sid, "left");
    }

    // ───────────────────────── Phases ─────────────────────────

    /** Tire une grille qui a assez de mots possibles dans la base. */
    private prepareGrid(): void {
        const rules = this.state.rules;
        const generator = new GridGenerator(this.host.stats, this.host.random, rules.gridSize);
        const minWords = rules.bonusRequired ? CONFIG.grid.minBonusWords : CONFIG.infinite.minWords;
        const { grid, words } = GridFinder.find(generator, rules, this.dictionary, minWords);
        this.nextGrid = grid;
        this.solutions.clear();
        for (const word of words) this.solutions.add(word);
    }

    private startPlaying(): void {
        if (!this.nextGrid) this.prepareGrid();
        const grid = this.nextGrid!;
        this.nextGrid = null;
        this.round = new Round(1, grid, this.game.language, this.participants, this.state.rules);
        this.host.cancelSchedule();

        const state = this.state;
        state.phase = "playing";
        state.grid = [...grid.letters];
        state.bonusCell = grid.bonusCell;
        state.total = this.solutions.size;
        state.startedAt = this.game.now();
        state.phaseEndsAt = 0;
        this.host.log(`grille infinie : ${grid.letters.join("")} (bonus ${grid.letterAt(grid.bonusCell)}), ${this.solutions.size} mots possibles`);
    }

    private stopSearching(sid: string, reason: "gaveUp" | "left"): void {
        if (!this.searching.delete(sid)) return;
        this.out.push({ sid, name: this.host.nameOf(sid), round: 1, reason });
        this.state.alive = [...this.searching];
        this.state.out = [...this.out];
        this.host.log(`${this.host.nameOf(sid)} ${reason === "gaveUp" ? "abandonne" : "est parti"} (${this.searching.size} cherche(nt) encore)`);
        if (this.searching.size === 0) this.finish();
    }

    private finish(): void {
        if (this.state.phase === "over") return;
        this.host.cancelSchedule();
        // Tout le monde a abandonné pendant le compte à rebours : on montre quand même la grille.
        if (!this.round && this.nextGrid) {
            this.state.grid = [...this.nextGrid.letters];
            this.state.bonusCell = this.nextGrid.bonusCell;
        }
        const reveal = this.reveal();
        const winner = reveal.players.find((player) => player.status !== "left" && player.count > 0) ?? null;

        const state = this.state;
        state.phase = "over";
        state.total = this.solutions.size;
        state.reveal = reveal;
        state.winner = winner?.sid ?? null;
        this.host.log(`partie infinie finie, gagnant : ${winner ? `${winner.name} (${winner.count}/${this.solutions.size} mots)` : "personne"}`);
        // La révélation s'affiche dans la partie : game.end passerait tout de suite à l'écran de résultats de Word Bomb.
        this.host.schedule(CONFIG.infinite.revealMs, () => this.endMatch());
    }

    /** Termine la partie côté Word Bomb, avec le classement de la révélation. */
    private endMatch(): void {
        const players = this.state.reveal?.players ?? [];
        this.state.phaseEndsAt = 0;
        this.host.end(
            players.map((player) => player.sid),
            Object.fromEntries(players.map((player) => [player.sid, player.count])),
        );
    }

    /** Tous les mots possibles et qui les a trouvés, plus le classement. */
    private reveal(): Reveal {
        const finders = new Map<string, string[]>();
        for (const sid of this.participants) {
            for (const found of this.round?.wordsOf(sid) ?? []) {
                const list = finders.get(found.word) ?? [];
                list.push(sid);
                finders.set(found.word, list);
            }
        }
        const words = GridSolver.sort(new Set([...this.solutions, ...finders.keys()])).map((word) => ({ word, by: finders.get(word) ?? [] }));
        return { words, players: this.ranking().map((standing) => this.revealPlayer(standing)) };
    }

    private revealPlayer(standing: Standing): RevealPlayer {
        const complete = this.isComplete(standing.sid);
        const out = this.out.find((player) => player.sid === standing.sid);
        return {
            sid: standing.sid,
            name: this.host.nameOf(standing.sid),
            count: standing.words.length,
            score: standing.score,
            complete,
            status: complete ? "complete" : out?.reason === "gaveUp" ? "gaveUp" : out?.reason === "left" ? "left" : "playing",
        };
    }

    /** Au nombre de mots, puis aux points, puis au premier arrivé à son score. */
    private ranking(): Standing[] {
        const standings = this.round?.standings() ?? this.participants.map((sid) => ({ sid, score: 0, words: [], scoredAt: 0 }));
        return standings.sort((a, b) => b.words.length - a.words.length || b.score - a.score || a.scoredAt - b.scoredAt);
    }

    /** Le joueur a placé tous les mots possibles. */
    private isComplete(sid: string): boolean {
        if (!this.round || this.solutions.size === 0) return false;
        const found = new Set(this.round.wordsOf(sid).map((word) => word.word));
        for (const word of this.solutions) if (!found.has(word)) return false;
        return true;
    }

    public resume(): void {
        const state = this.state;
        this.participants = Object.keys(state.wordCounts);
        this.out = [...state.out];
        for (const sid of state.alive) this.searching.add(sid);
        this.host.log(`reprise du mode infini en phase ${state.phase}`);

        if (state.phase === "countdown") {
            // La grille tirée n'était pas dans l'état (secrète) : on en tire une autre.
            this.prepareGrid();
            this.host.schedule(Math.max(0, state.phaseEndsAt - this.game.now()), () => this.startPlaying());
        } else if (state.phase === "playing" && state.grid.length === state.rules.gridSize ** 2 && state.bonusCell >= 0) {
            const grid = new Grid(state.grid, state.bonusCell);
            const players = this.participants.map((sid) =>
                PlayerRound.fromWords(sid, this.game.players.has(sid) ? (this.game.view(sid).words ?? []) : []),
            );
            this.round = new Round(1, grid, this.game.language, players, state.rules);
            for (const word of GridSolver.solve(grid, this.dictionary, state.rules)) this.solutions.add(word);
            for (const player of players) for (const found of player.words) this.solutions.add(found.word);
            state.total = this.solutions.size;
        } else if (state.phase === "over" && state.reveal) {
            // Reprise pendant la révélation : on la laisse finir son temps.
            this.host.schedule(Math.max(0, state.phaseEndsAt - this.game.now()), () => this.endMatch());
            return;
        } else {
            this.finish();
            return;
        }
        // Les joueurs partis pendant l'absence du process ne cherchent plus.
        for (const sid of [...this.searching]) if (!this.game.players.has(sid)) this.stopSearching(sid, "left");
        if ([...this.searching].some((sid) => this.isComplete(sid))) this.finish();
    }
}
