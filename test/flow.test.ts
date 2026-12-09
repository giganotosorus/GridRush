import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CONFIG } from "../src/config.ts";
import { Scoring } from "../src/game/Scoring.ts";
import { GridRushGame, type Game } from "../src/game/GridRushGame.ts";
import { Grid } from "../src/grid/Grid.ts";
import { LetterStats } from "../src/lang/LetterStats.ts";
import type { LetterStatsProvider } from "../src/lang/LetterStatsProvider.ts";
import type { FrequencyFile } from "../src/lang/frequency.types.ts";
import { STOP_VOTE_INPUT, type GridRushState, type GridRushView, type ModeId, type WordResult } from "../src/shared/protocol.ts";
import type { GridSolver } from "../src/words/GridSolver.ts";
import { letterCount } from "../src/shared/qu.ts";

const frequencies = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "..", "data", "letter-frequencies.json"), "utf8"),
) as FrequencyFile;

interface FakePlayer {
    sid: string;
    userId: string;
    name: string;
    language: string;
    spectating: boolean;
}

/** Un HostedGame en mémoire, avec une horloge qu'on avance à la main. */
class FakeGame {
    public key = "room-key-1234";
    public resumed = false;
    public started = false;
    public match = 0;
    public language = "fr-FR";
    public state = {} as GridRushState;
    public readonly players = new Map<string, FakePlayer>();
    public options: { mode: ModeId } = { mode: "classic" };
    /** Classement de chaque partie terminée ([] : annulée par abort). */
    public readonly ended: string[][] = [];
    public readonly endScores: Array<Record<string, number> | undefined> = [];
    public readonly emitted: Array<{ name: string; data: unknown; to: string }> = [];
    private readonly views = new Map<string, GridRushView>();
    private readonly listeners = new Map<string, Array<(payload: never) => unknown>>();
    private timers: Array<{ at: number; fn: () => unknown; live: boolean }> = [];
    private clock = 1_000_000;
    private controller = new AbortController();

    get signal(): AbortSignal {
        return this.controller.signal;
    }

    on(event: string, fn: (payload: never) => unknown): () => void {
        const list = this.listeners.get(event) ?? [];
        list.push(fn);
        this.listeners.set(event, list);
        return () => {};
    }

    async fire(event: string, payload: object): Promise<void> {
        for (const fn of this.listeners.get(event) ?? []) await fn({ game: this, ...payload } as never);
    }

    view(sid: string, next?: GridRushView): GridRushView {
        if (!this.players.has(sid)) throw new Error("NOT_FOUND");
        if (next) this.views.set(sid, next);
        if (!this.views.has(sid)) this.views.set(sid, {} as GridRushView);
        return this.views.get(sid)!;
    }

    now(): number {
        return this.clock;
    }

    after(ms: number, fn: () => unknown): () => void {
        const timer = { at: this.clock + ms, fn, live: true };
        this.timers.push(timer);
        return () => (timer.live = false);
    }

    emit(name: string, data: unknown, options: { to: string }): boolean {
        this.emitted.push({ name, data, to: options.to });
        return true;
    }

    async end(result: { ranking: Iterable<string>; scores?: Record<string, number> }): Promise<void> {
        const ranking = [...result.ranking];
        if (ranking.length === 0) throw new Error("INVALID");
        this.ended.push(ranking);
        this.endScores.push(result.scores);
        await this.stop();
    }

    async abort(): Promise<void> {
        this.ended.push([]);
        this.endScores.push(undefined);
        await this.stop();
    }

    /** L'hôte change les options (entre deux parties). */
    async setOptions(options: { mode: ModeId }): Promise<void> {
        const previous = this.options;
        this.options = options;
        await this.fire("options", { options, previous });
    }

    /** Une entrée envoyée par le client (wb.send). */
    async input(sid: string, name: string, data: unknown): Promise<void> {
        await this.fire("input", { player: this.players.get(sid), name, data });
    }

    /** Avance l'horloge en déclenchant les minuteurs dans l'ordre. */
    advance(ms: number): void {
        const target = this.clock + ms;
        for (;;) {
            const next = this.timers.filter((t) => t.live && t.at <= target).sort((a, b) => a.at - b.at)[0];
            if (!next) break;
            this.clock = next.at;
            next.live = false;
            next.fn();
        }
        this.clock = target;
    }

    async join(sid: string, name: string, spectating = false): Promise<void> {
        const player = { sid, userId: sid, name, language: this.language, spectating };
        this.players.set(sid, player);
        await this.fire("join", { player });
    }

    async leave(sid: string): Promise<void> {
        const player = this.players.get(sid)!;
        this.players.delete(sid);
        this.views.delete(sid);
        await this.fire("leave", { player });
    }

    async start(): Promise<void> {
        this.match++;
        this.started = true;
        this.controller = new AbortController();
        await this.fire("start", {});
    }

    async stop(): Promise<void> {
        this.started = false;
        this.timers.forEach((t) => (t.live = false));
        this.controller.abort();
        await this.fire("stop", {});
    }

    /** Soumet un mot comme le ferait le client, jugé « dans le dictionnaire » ou non. */
    async submit(sid: string, cells: number[], inDictionary = true): Promise<WordResult> {
        const word = cells.map((cell) => this.state.grid[cell]).join("");
        const before = this.emitted.length;
        await this.fire("submit", {
            player: this.players.get(sid),
            word,
            typed: word,
            valid: inDictionary,
            folded: false,
            categories: [],
            data: { path: cells },
        });
        return this.emitted.slice(before).find((e) => e.to === sid)!.data as WordResult;
    }
}

const NO_SOLVER: GridSolver = { solve: async () => null };

function setup(players: string[], options: { mode?: ModeId; solver?: GridSolver } = {}): FakeGame {
    const fake = new FakeGame();
    fake.options = { mode: options.mode ?? "classic" };
    const stats = LetterStats.fromCounts("fr-FR", frequencies.languages["fr-FR"]!.letters, { weighted: true, source: "dictionary" })!;
    const letters = { get: async () => stats } as unknown as LetterStatsProvider;
    new GridRushGame(fake as unknown as Game, letters, options.solver ?? NO_SOLVER);
    for (const sid of players) void fake.join(sid, sid.toUpperCase());
    return fake;
}

/** Un chemin valide de 3 cases (ligne du haut), et d'autres pour varier les mots. */
const PATHS = [
    [0, 1, 2],
    [1, 2, 3],
    [4, 5, 6],
    [5, 6, 7],
    [0, 1, 2, 3],
];

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("partie complète : manches, élimination du dernier, gagnant", async () => {
    const game = setup(["a", "b", "c"]);
    await flush();
    assert.equal(game.state.phase, "waiting");

    await game.start();
    assert.equal(game.state.phase, "countdown");
    assert.equal(game.state.round, 1);
    assert.deepEqual(game.state.grid, [], "grille secrète pendant le compte à rebours");

    game.advance(CONFIG.countdownMs);
    assert.equal(game.state.phase, "playing");
    assert.equal(game.state.grid.length, Grid.CELLS);

    // a : 2 mots, b : 1 mot, c : rien → c est éliminé
    assert.equal((await game.submit("a", PATHS[0]!)).ok, true);
    assert.equal((await game.submit("a", PATHS[4]!)).ok, true);
    assert.equal((await game.submit("b", PATHS[0]!)).ok, true, "chacun marque");
    const dup = await game.submit("a", PATHS[0]!);
    assert.equal(!dup.ok && dup.reason, "alreadyFound");
    const bad = await game.submit("c", PATHS[2]!, false);
    assert.equal(!bad.ok && bad.reason, "notAWord");
    // La case bonus est tirée au hasard : le score attendu en tient compte.
    const points = (cells: number[]) =>
        Scoring.pointsFor(letterCount(cells.map((cell) => game.state.grid[cell]).join("")), cells.includes(game.state.bonusCell));
    assert.equal(game.state.scores["a"], points(PATHS[0]!) + points(PATHS[4]!));
    assert.equal(game.view("a").words.length, 2);
    assert.equal(game.view("c").words.length, 0);

    game.advance(CONFIG.roundMs);
    assert.equal(game.state.phase, "recap");
    assert.deepEqual(game.state.recap!.players.map((p) => p.sid), ["a", "b", "c"]);
    assert.equal(game.state.recap!.players[2]!.eliminated, true);
    assert.deepEqual(game.state.alive.sort(), ["a", "b"]);
    assert.equal(game.state.winner, null);
    const late = await game.submit("a", PATHS[1]!);
    assert.equal(!late.ok && late.reason, "notPlaying", "pas de mot pendant le récap");

    // manche 2 : égalité → personne n'est éliminé
    game.advance(CONFIG.recapMs);
    assert.equal(game.state.phase, "countdown");
    assert.equal(game.state.round, 2);
    assert.equal(game.state.scores["a"], 0, "scores remis à zéro");
    assert.equal(game.view("a").words.length, 0);
    game.advance(CONFIG.countdownMs);
    const eliminatedTry = await game.submit("c", PATHS[0]!);
    assert.equal(!eliminatedTry.ok && eliminatedTry.reason, "notPlaying", "un éliminé ne joue plus");
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.tie, true);
    assert.deepEqual(game.state.alive.sort(), ["a", "b"]);

    // manche 3 : b gagne
    game.advance(CONFIG.recapMs + CONFIG.countdownMs);
    assert.equal(game.state.round, 3);
    await game.submit("b", PATHS[0]!);
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.winner, "b", "gagnant annoncé dès le récap final");
    assert.equal(game.ended.length, 0);

    game.advance(CONFIG.recapMs);
    await flush();
    assert.equal(game.state.phase, "over");
    assert.deepEqual(game.ended, [["b", "a", "c"]]);
});

test("un joueur seul en lice après des abandons gagne tout de suite", async () => {
    const game = setup(["a", "b"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await game.leave("b");
    await flush();
    assert.equal(game.state.phase, "over");
    assert.equal(game.state.winner, "a");
    assert.deepEqual(game.ended, [["a"]], "le joueur parti n'est plus dans la salle");
});

test("passer spectateur en pleine manche = abandon ; les spectateurs ne jouent pas", async () => {
    const game = setup(["a", "b", "c"]);
    await game.join("s", "S", true);
    await flush();
    await game.start();
    assert.deepEqual(game.state.alive.sort(), ["a", "b", "c"], "les spectateurs ne sont pas en lice");
    game.advance(CONFIG.countdownMs);
    const spectator = await game.submit("s", PATHS[0]!);
    assert.equal(!spectator.ok && spectator.reason, "notPlaying");

    const c = game.players.get("c")!;
    game.players.set("c", { ...c, spectating: true });
    await game.fire("change", { player: game.players.get("c"), previous: c });
    assert.deepEqual(game.state.alive.sort(), ["a", "b"]);
    assert.equal(game.state.out[0]!.reason, "left");
    assert.equal(game.state.phase, "playing", "il reste 2 joueurs : on continue");
});

test("duel : manches gagnées, les points ne se cumulent pas", async () => {
    const game = setup(["a", "b"]);
    await flush();
    await game.start();
    assert.equal(game.state.duelWins, CONFIG.duelWins);

    // manche 1 : b marque beaucoup et gagne la manche, personne n'est éliminé
    game.advance(CONFIG.countdownMs);
    for (const cells of PATHS) await game.submit("b", cells);
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.noElimination, true);
    assert.ok(game.state.recap!.players.every((p) => !p.eliminated));
    assert.deepEqual(game.state.wins, { b: 1 });
    assert.equal(game.state.winner, null);

    // manche 2 : les scores repartent de 0, a gagne la manche avec moins que b en manche 1 : 1-1
    game.advance(CONFIG.recapMs + CONFIG.countdownMs);
    assert.equal(game.state.round, 2);
    assert.deepEqual(game.state.scores, { a: 0, b: 0 });
    await game.submit("a", PATHS[0]!);
    game.advance(CONFIG.roundMs);
    assert.deepEqual(game.state.wins, { a: 1, b: 1 });
    assert.deepEqual(game.state.recap!.players.map((p) => [p.sid, p.wins]), [["a", 1], ["b", 1]]);
    assert.equal(game.state.recap!.noElimination, true);
    assert.equal(game.state.winner, null);

    // manche 3 (décisive) : b la gagne
    game.advance(CONFIG.recapMs + CONFIG.countdownMs);
    assert.equal(game.state.round, 3);
    await game.submit("b", PATHS[0]!);
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.noElimination, false);
    assert.equal(game.state.recap!.players.find((p) => p.sid === "a")!.eliminated, true);
    assert.equal(game.state.winner, "b");
    game.advance(CONFIG.recapMs);
    await flush();
    assert.deepEqual(game.ended, [["b", "a"]]);
});

test("duel : manche à égalité, elle ne compte pour personne", async () => {
    const game = setup(["a", "b"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs + CONFIG.roundMs);
    assert.equal(game.state.recap!.tie, true);
    assert.deepEqual(game.state.wins, {});
    assert.equal(game.state.winner, null);
    for (let round = 2; round <= 3; round++) {
        game.advance(CONFIG.recapMs + CONFIG.countdownMs);
        assert.equal(game.state.round, round);
        await game.submit("a", PATHS[0]!);
        game.advance(CONFIG.roundMs);
    }
    assert.deepEqual(game.state.wins, { a: 2 });
    assert.equal(game.state.winner, "a");
});

test("partie solo : une manche puis fin", async () => {
    const game = setup(["a"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await game.submit("a", PATHS[0]!);
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.phase, "recap");
    assert.equal(game.state.recap!.players[0]!.eliminated, false);
    assert.equal(game.state.winner, "a");
    game.advance(CONFIG.recapMs);
    await flush();
    assert.deepEqual(game.ended, [["a"]]);
});

test("chemin truqué ou trop court refusé", async () => {
    const game = setup(["a", "b"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    const before = game.emitted.length;
    await game.fire("submit", {
        player: game.players.get("a"),
        word: "XYZ",
        typed: "XYZ",
        valid: true,
        folded: false,
        categories: [],
        data: { path: [0, 1, 2] },
    });
    const forged = game.emitted[before]!.data as WordResult;
    assert.equal(!forged.ok && forged.reason, "badPath");
    // Deux cases voisines sans case Qu (sinon QU+A ferait déjà 3 lettres).
    const pair = [[0, 1], [2, 3], [8, 9], [10, 11]].find((cells) => cells.every((cell) => game.state.grid[cell]!.length === 1))!;
    const short = await game.submit("a", pair);
    assert.equal(!short.ok && short.reason, "tooShort");
    const jump = await game.submit("a", [0, 2, 3]);
    assert.equal(!jump.ok && jump.reason, "badPath");
    assert.equal(game.state.scores["a"], 0);
});

// ───────────────────────── Mode infini ─────────────────────────

const stop = (game: FakeGame, sid: string, on = true) => game.input(sid, STOP_VOTE_INPUT, { stop: on });

test("options : le lobby suit le mode choisi, la partie garde celui du lancement", async () => {
    const game = setup(["a", "b"]);
    await flush();
    assert.equal(game.state.mode, "classic");
    await game.setOptions({ mode: "endless" });
    assert.equal(game.state.mode, "endless");
    await game.start();
    assert.equal(game.state.mode, "endless");
    assert.equal(game.state.duelWins, 0, "pas de duel en mode infini");
});

test("infini : pas de limite de temps, fin au vote, classement au score", async () => {
    const game = setup(["a", "b", "c"], { mode: "endless" });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    assert.equal(game.state.phase, "playing");
    assert.equal(game.state.phaseEndsAt, 0, "pas de fin programmée");
    assert.deepEqual(game.state.stopVotes, []);
    assert.equal(game.state.progress, null, "pas de liste : pas de progression");

    await game.submit("b", PATHS[0]!);
    await game.submit("b", PATHS[4]!);
    await game.submit("a", PATHS[1]!);
    game.advance(10 * CONFIG.roundMs);
    assert.equal(game.state.phase, "playing", "toujours en cours bien après la durée classique");

    await stop(game, "a");
    assert.deepEqual(game.state.stopVotes, ["a"]);
    await stop(game, "a", false);
    assert.deepEqual(game.state.stopVotes, [], "un vote se retire");
    await stop(game, "a");
    await stop(game, "c");
    assert.equal(game.state.phase, "recap", "2 votes sur 3 : plus de la moitié");
    assert.equal(game.state.recap!.missed, null, "mots manqués inconnus sans liste");
    assert.ok(game.state.recap!.players.every((p) => !p.eliminated && p.wins === null));
    assert.equal(game.state.recap!.players[0]!.sid, "b");
    assert.equal(game.state.winner, "b");
    assert.equal(game.state.stopVotes, null);

    game.advance(CONFIG.recapMs);
    await flush();
    assert.equal(game.state.phase, "over");
    assert.deepEqual(game.ended[0]!.slice(0, 2), ["b", "a"]);
    assert.equal(game.ended[0]!.length, 3);
    assert.equal(game.endScores[0]!["b"], game.state.recap!.players[0]!.score, "scores sur l'écran de résultats");
});

test("infini : un départ ne fait pas gagner, mais compte pour le vote ; seul, on peut finir", async () => {
    const game = setup(["a", "b"], { mode: "endless" });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await stop(game, "a");
    assert.equal(game.state.phase, "playing", "1 vote sur 2 ne suffit pas");
    await game.leave("b");
    await flush();
    assert.equal(game.state.phase, "recap", "a reste seul et avait déjà voté");
    game.advance(CONFIG.recapMs);
    await flush();
    assert.deepEqual(game.ended, [["a"]]);
});

test("infini : tout le monde part, partie annulée", async () => {
    const game = setup(["a"], { mode: "endless" });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await game.leave("a");
    await flush();
    assert.equal(game.state.phase, "over");
    assert.deepEqual(game.ended, [[]], "abort : personne à classer");
});

/** Une liste de mots pour la grille : les mots des chemins donnés. */
function solverFor(paths: number[][]): GridSolver {
    return { solve: async (grid) => paths.map((cells) => cells.map((cell) => grid.letters[cell]).join("")) };
}

test("infini avec liste : progression, fin quand tout est trouvé", async () => {
    const game = setup(["a", "b"], { mode: "endless", solver: solverFor([PATHS[0]!, PATHS[2]!]) });
    await flush();
    await game.start();
    await flush();
    game.advance(CONFIG.countdownMs);
    await flush();
    const total = game.state.progress!.total;
    assert.ok(total >= 1);
    assert.deepEqual(game.state.progress, { found: 0, total });

    await game.submit("a", PATHS[0]!);
    if (total > 1) {
        assert.deepEqual(game.state.progress, { found: 1, total });
        assert.equal(game.state.phase, "playing");
        await game.submit("b", PATHS[2]!);
    }
    assert.equal(game.state.phase, "recap", "tous les mots trouvés, à plusieurs");
    assert.deepEqual(game.state.recap!.missed, []);
});

test("infini avec liste : finie au vote avant, le récap montre les mots manqués", async () => {
    const game = setup(["a"], { mode: "endless", solver: solverFor([PATHS[0]!, PATHS[2]!]) });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await flush();
    const words = new Set([PATHS[0]!, PATHS[2]!].map((cells) => cells.map((cell) => game.state.grid[cell]).join("")));
    await stop(game, "a");
    assert.equal(game.state.phase, "recap");
    assert.deepEqual(game.state.recap!.missed, [...words].sort((x, y) => x.localeCompare(y, "fr-FR")));
});

test("classique : le vote est ignoré, pas de liste demandée", async () => {
    let asked = 0;
    const game = setup(["a", "b", "c"], { solver: { solve: async () => (asked++, ["X"]) } });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await flush();
    assert.equal(game.state.stopVotes, null);
    await stop(game, "a");
    await stop(game, "b");
    assert.equal(game.state.phase, "playing");
    assert.equal(asked, 0);
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.missed, null);
});
