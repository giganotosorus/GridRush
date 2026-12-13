import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CONFIG } from "../src/config.ts";
import { Scoring } from "../src/game/Scoring.ts";
import { Dictionaries } from "../src/dict/Dictionaries.ts";
import { GridSolver } from "../src/dict/GridSolver.ts";
import type { StoredLanguage, WordStore } from "../src/dict/WordDatabase.ts";
import { GridRushGame, type Game } from "../src/game/GridRushGame.ts";
import { RankedQueue, type Scheduler } from "../src/game/ranked/RankedQueue.ts";
import { RatingStore } from "../src/game/ranked/RatingStore.ts";
import { Grid } from "../src/grid/Grid.ts";
import { LetterStats } from "../src/lang/LetterStats.ts";
import type { LetterStatsProvider } from "../src/lang/LetterStatsProvider.ts";
import type { FrequencyFile } from "../src/lang/frequency.types.ts";
import { rulesOf, type GameMode } from "../src/shared/options.ts";
import { GIVE_UP_INPUT, type GridRushState, type GridRushView, type WordResult } from "../src/shared/protocol.ts";
import { letterCount } from "../src/shared/qu.ts";
import { PlayerStats } from "../src/stats/PlayerStats.ts";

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
    public options: { mode: GameMode; bonusRequired: boolean; noThreeLetters: boolean } = { mode: "classic", bonusRequired: false, noThreeLetters: false };
    public state = {} as GridRushState;
    public readonly players = new Map<string, FakePlayer>();
    /** Classement de chaque fin de partie ([] pour abort), et les scores envoyés. */
    public readonly ended: string[][] = [];
    public readonly endScores: Array<Record<string, number> | undefined> = [];
    public readonly endOutcomes: Array<string | undefined> = [];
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

    async end(result: { ranking: Iterable<string>; scores?: Record<string, number>; outcome?: string }): Promise<void> {
        this.ended.push([...result.ranking]);
        this.endScores.push(result.scores);
        this.endOutcomes.push(result.outcome);
        await this.stop();
    }

    async abort(): Promise<void> {
        this.ended.push([]);
        this.endScores.push(undefined);
        this.endOutcomes.push(undefined);
        await this.stop();
    }

    async input(sid: string, name: string): Promise<void> {
        await this.fire("input", { player: this.players.get(sid), name, data: null });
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

    async join(sid: string, name: string, spectating = false, userId = sid): Promise<void> {
        const player = { sid, userId, name, language: this.language, spectating };
        this.players.set(sid, player);
        await this.fire("join", { player });
    }

    async leave(sid: string): Promise<void> {
        const player = this.players.get(sid)!;
        this.players.delete(sid);
        this.views.delete(sid);
        await this.fire("leave", { player });
    }

    /** Passe spectateur, ou redevient joueur (bouton « Rejoindre »). */
    async spectate(sid: string, spectating: boolean): Promise<void> {
        const previous = this.players.get(sid)!;
        const player = { ...previous, spectating };
        this.players.set(sid, player);
        await this.fire("change", { player, previous });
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

/** Une base de mots en mémoire, qui note ce qu'on lui ajoute et retire. */
class MemoryStore implements WordStore {
    public readonly added: string[] = [];
    public readonly removed: string[] = [];
    private readonly locales: string[];
    private readonly words: Array<Set<string>>;

    constructor(languages: Record<string, string[]>) {
        this.locales = Object.keys(languages);
        this.words = Object.values(languages).map((words) => new Set(words));
    }

    languages(): StoredLanguage[] {
        return this.locales.map((locale, id) => ({ id, locale }));
    }

    wordsOf(id: number): string[] {
        return [...this.words[id]!];
    }

    add(id: number, word: string): boolean {
        if (this.words[id]!.has(word)) return false;
        this.words[id]!.add(word);
        this.added.push(word);
        return true;
    }

    remove(id: number, word: string): boolean {
        if (!this.words[id]!.delete(word)) return false;
        this.removed.push(word);
        return true;
    }
}

interface SetupOptions {
    mode?: GameMode;
    /** Options de l'hôte « Case dorée obligatoire » et « Interdire les mots de 3 lettres ». */
    bonusRequired?: boolean;
    noThreeLetters?: boolean;
    store?: MemoryStore | null;
    /** File ranked partagée entre plusieurs salles de test. */
    queue?: RankedQueue;
    language?: string;
    /** Statistiques des joueurs. */
    playerStats?: PlayerStats;
}

function setup(players: string[], options: SetupOptions = {}): FakeGame {
    const fake = new FakeGame();
    fake.options = { mode: options.mode ?? "classic", bonusRequired: options.bonusRequired ?? false, noThreeLetters: options.noThreeLetters ?? false };
    if (options.language) fake.language = options.language;
    const stats = LetterStats.fromCounts("fr-FR", frequencies.languages["fr-FR"]!.letters, { weighted: true, source: "dictionary" })!;
    const letters = { get: async () => stats } as unknown as LetterStatsProvider;
    new GridRushGame(fake as unknown as Game, letters, new Dictionaries(options.store ?? null), options.queue, options.playerStats ?? null);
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

/** Des chemins de 4 cases, pour le ranked (pas de mots de 3 lettres). */
const LONG_PATHS = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [8, 9, 10, 11],
];

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Les minuteurs des duels ranked, sur une horloge qu'on avance à la main. */
class FakeScheduler implements Scheduler {
    private clock = 0;
    private timers: Array<{ at: number; fn: () => void; live: boolean }> = [];

    now(): number {
        return this.clock;
    }

    after(ms: number, fn: () => void): () => void {
        const timer = { at: this.clock + ms, fn, live: true };
        this.timers.push(timer);
        return () => (timer.live = false);
    }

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
}

/** Deux salles ranked (a dans l'une, b dans l'autre) qui partagent une file. */
async function rankedRooms(ratings = new RatingStore(null)): Promise<{ scheduler: FakeScheduler; queue: RankedQueue; room1: FakeGame; room2: FakeGame }> {
    const scheduler = new FakeScheduler();
    const queue = new RankedQueue(scheduler, { ratings });
    const room1 = setup(["a"], { mode: "ranked", queue });
    const room2 = setup(["b"], { mode: "ranked", queue });
    await flush();
    return { scheduler, queue, room1, room2 };
}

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
    assert.equal(game.state.grid.length, 16);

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

    // manche 2 : égalité → l'un des deux est tiré au sort et éliminé
    game.advance(CONFIG.recapMs);
    assert.equal(game.state.phase, "countdown");
    assert.equal(game.state.round, 2);
    assert.equal(game.state.scores["a"], 0, "scores remis à zéro");
    assert.equal(game.view("a").words.length, 0);
    game.advance(CONFIG.countdownMs);
    const eliminatedTry = await game.submit("c", PATHS[0]!);
    assert.equal(!eliminatedTry.ok && eliminatedTry.reason, "notPlaying", "un éliminé ne joue plus");
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.tie, "draw");
    const drawn = game.state.recap!.players.filter((p) => p.eliminated).map((p) => p.sid);
    assert.equal(drawn.length, 1, "un seul éliminé au tirage au sort");
    assert.ok(["a", "b"].includes(drawn[0]!));
    const survivor = drawn[0] === "a" ? "b" : "a";
    assert.deepEqual(game.state.alive, [survivor]);
    assert.equal(game.state.winner, survivor, "gagnant annoncé dès le récap final");
    assert.equal(game.ended.length, 0);

    game.advance(CONFIG.recapMs);
    await flush();
    assert.equal(game.state.phase, "over");
    assert.deepEqual(game.ended, [[survivor, drawn[0], "c"]]);
});

test("égalité à zéro à chaque manche : la partie finit quand même", async () => {
    const game = setup(["a", "b", "c", "d"]);
    await flush();
    await game.start();
    for (let round = 1; round <= 3; round++) {
        game.advance(CONFIG.countdownMs + CONFIG.roundMs);
        assert.equal(game.state.recap!.tie, "draw");
        assert.equal(game.state.alive.length, 4 - round, "un éliminé par manche");
        game.advance(CONFIG.recapMs);
    }
    await flush();
    assert.equal(game.state.phase, "over");
    assert.equal(game.ended.length, 1);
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

test("duel : manche à égalité, son gagnant est tiré au sort", async () => {
    const game = setup(["a", "b"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs + CONFIG.roundMs);
    const recap = game.state.recap!;
    assert.equal(recap.tie, "draw");
    assert.ok(recap.roundWinner === "a" || recap.roundWinner === "b");
    assert.deepEqual(game.state.wins, { [recap.roundWinner!]: 1 });
    assert.equal(game.state.winner, null);

    // Toujours à égalité : la manche suivante finit le duel, au plus tard la troisième.
    for (let round = 2; round <= 3 && game.state.winner === null; round++) {
        game.advance(CONFIG.recapMs + CONFIG.countdownMs);
        assert.equal(game.state.round, round);
        game.advance(CONFIG.roundMs);
        assert.equal(game.state.recap!.tie, "draw");
    }
    assert.ok(game.state.winner === "a" || game.state.winner === "b");
    assert.equal(game.state.wins[game.state.winner!], CONFIG.duelWins);
});

test("égalité : le plus lent à atteindre son score sort, le plus rapide gagne une manche de duel", async () => {
    const game = setup(["a", "b", "c"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    for (const sid of ["b", "c", "a"]) {
        game.advance(1_000);
        await game.submit(sid, PATHS[0]!);
    }
    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.tie, "speed");
    assert.deepEqual(game.state.recap!.players.map((p) => [p.sid, p.eliminated]), [["b", false], ["c", false], ["a", true]]);

    const duel = setup(["a", "b"]);
    await flush();
    await duel.start();
    duel.advance(CONFIG.countdownMs);
    await duel.submit("b", PATHS[0]!);
    duel.advance(1_000);
    await duel.submit("a", PATHS[0]!);
    // Un redémarrage du process en pleine manche n'efface pas qui a été le plus rapide.
    const resumed = setup([]);
    Object.assign(resumed, { resumed: true, started: true, match: duel.match, state: structuredClone(duel.state) });
    for (const sid of ["a", "b"]) {
        await resumed.join(sid, sid.toUpperCase());
        resumed.view(sid, structuredClone(duel.view(sid)));
    }
    await resumed.fire("start", {});
    for (const room of [duel, resumed]) {
        room.advance(CONFIG.roundMs + CONFIG.countdownMs);
        assert.equal(room.state.recap!.tie, "speed");
        assert.equal(room.state.recap!.roundWinner, "b");
    }
});

test("ranked : égalité départagée au temps, sur la même horloge pour les deux salles", async () => {
    const { scheduler, room1, room2 } = await rankedRooms();
    await room1.start();
    await room2.start();
    scheduler.advance(CONFIG.ranked.introMs);
    // L'horloge de la salle de b est en avance : elle ne doit pas compter.
    room2.advance(50_000);
    await room2.submit("b", LONG_PATHS[0]!);
    scheduler.advance(1_000);
    await room1.submit("a", LONG_PATHS[0]!);
    scheduler.advance(CONFIG.roundMs);
    assert.equal(room1.state.recap!.tie, "speed");
    assert.equal(room1.state.recap!.roundWinner, "b");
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

// ───────────────────────── Base de mots et mode infini ─────────────────────────

/** Un chemin de 3 cases voisines sans case Qu (le mot fait donc 3 lettres). */
function plainPath(game: FakeGame): number[] {
    const rows = [[0, 1, 2], [1, 2, 3], [4, 5, 6], [5, 6, 7], [8, 9, 10], [9, 10, 11], [12, 13, 14], [13, 14, 15]];
    return rows.find((cells) => cells.every((cell) => game.state.grid[cell]!.length === 1))!;
}

const wordOf = (game: FakeGame, cells: number[]) => cells.map((cell) => game.state.grid[cell]).join("");

test("mode classique : la base apprend les mots acceptés et oublie les mots refusés", async () => {
    const store = new MemoryStore({ "fr-FR": [] });
    const game = setup(["a", "b"], { store });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    const cells = plainPath(game);
    const word = wordOf(game, cells);

    await game.submit("a", cells, true);
    assert.deepEqual(store.added, [word], "mot accepté absent : ajouté");
    await game.submit("b", cells, false);
    assert.deepEqual(store.removed, [word], "mot refusé présent : retiré");
    await game.submit("b", cells, false);
    assert.deepEqual(store.removed, [word], "déjà absent : rien à retirer");
});

test("mode infini sans base pour la langue : indisponible, partie annulée", async () => {
    const game = setup(["a"], { mode: "infinite", store: new MemoryStore({ "en-US": ["CAT"] }) });
    await flush();
    assert.equal(game.state.phase, "unsupported");
    assert.equal(game.state.unsupported, "dictionary");
    await game.start();
    await flush();
    assert.equal(game.state.phase, "unsupported");
    assert.deepEqual(game.ended, [[]], "abort");
});

test("mode infini : un mot accepté hors base devient possible ; tout placer finit la partie", async () => {
    // Base vide pour la langue : aucun mot possible au départ, le premier mot accepté est le seul.
    const store = new MemoryStore({ "fr-FR": [] });
    const game = setup(["a", "b"], { mode: "infinite", store });
    await flush();
    assert.equal(game.state.phase, "waiting");
    assert.equal(game.state.mode, "infinite");

    await game.start();
    assert.equal(game.state.phase, "countdown");
    game.advance(CONFIG.countdownMs);
    assert.equal(game.state.phase, "playing");
    assert.equal(game.state.phaseEndsAt, 0, "pas de limite de temps");
    game.advance(10 * CONFIG.roundMs);
    assert.equal(game.state.phase, "playing");
    assert.equal(game.state.total, 0);

    const cells = plainPath(game);
    const word = wordOf(game, cells);
    assert.equal((await game.submit("b", cells, true)).ok, true);
    await flush();
    assert.deepEqual(store.added, [word]);
    assert.equal(game.state.phase, "over", "b a placé le seul mot possible");
    assert.equal(game.state.total, 1);
    assert.equal(game.state.winner, "b");
    const reveal = game.state.reveal!;
    assert.deepEqual(reveal.words, [{ word, by: ["b"] }]);
    assert.deepEqual(reveal.players.map((p) => [p.sid, p.count, p.status]), [["b", 1, "complete"], ["a", 0, "playing"]]);
    // La révélation reste affichée dans la partie avant l'écran de résultats de Word Bomb.
    assert.deepEqual(game.ended, [], "pas encore de game.end pendant la révélation");
    assert.equal(game.state.phaseEndsAt, game.now() + CONFIG.infinite.revealMs);
    await game.input("a", GIVE_UP_INPUT);
    game.advance(CONFIG.infinite.revealMs - 1);
    await flush();
    assert.deepEqual(game.ended, []);
    game.advance(1);
    await flush();
    assert.equal(game.state.phase, "over");
    assert.equal(game.state.phaseEndsAt, 0);
    assert.equal(game.state.reveal, reveal, "la révélation reste affichée après la fin");
    assert.deepEqual(game.ended, [["b", "a"]]);
    assert.deepEqual(game.endScores, [{ b: 1, a: 0 }], "scores = nombre de mots");
});

test("mode infini : un mot possible refusé sort de la base et des mots possibles ; abandons → révélation", async () => {
    // Tous les mots de 3 lettres : chaque chemin de 3 cases sans Qu forme un mot possible.
    const alphabet = Object.keys(frequencies.languages["fr-FR"]!.letters);
    const all = alphabet.flatMap((x) => alphabet.flatMap((y) => alphabet.map((z) => x + y + z)));
    const store = new MemoryStore({ "fr-FR": all });
    const game = setup(["a", "b", "c"], { mode: "infinite", store });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    const total = game.state.total;
    assert.ok(total > 50, `beaucoup de mots possibles (${total})`);

    const cells = plainPath(game);
    const word = wordOf(game, cells);
    const refused = await game.submit("a", cells, false);
    assert.equal(!refused.ok && refused.reason, "notAWord");
    assert.deepEqual(store.removed, [word]);
    assert.equal(game.state.total, total - 1);

    const other = PATHS.find((path) => wordOf(game, path) !== word && path.every((cell) => game.state.grid[cell]!.length === 1))!;
    assert.equal((await game.submit("b", other, true)).ok, true);
    assert.deepEqual(game.state.wordCounts, { a: 0, b: 1, c: 0 });

    await game.input("b", GIVE_UP_INPUT);
    assert.deepEqual(game.state.alive.sort(), ["a", "c"]);
    assert.equal(game.state.out[0]!.reason, "gaveUp");
    const gaveUp = await game.submit("b", other, true);
    assert.equal(!gaveUp.ok && gaveUp.reason, "notPlaying", "un joueur qui a abandonné ne joue plus");

    await game.leave("c");
    assert.equal(game.state.phase, "playing", "a cherche encore");
    await game.input("a", GIVE_UP_INPUT);
    await flush();
    assert.equal(game.state.phase, "over");
    assert.equal(game.state.winner, "b", "b a le plus de mots, même après avoir abandonné");
    const reveal = game.state.reveal!;
    assert.equal(reveal.words.length, total - 1);
    assert.ok(reveal.words.every((entry) => entry.word !== word), "le mot refusé n'est plus révélé");
    assert.deepEqual(reveal.words.filter((entry) => entry.by.length > 0).map((entry) => entry.by), [["b"]]);
    assert.deepEqual(reveal.players.map((p) => [p.sid, p.status]), [["b", "gaveUp"], ["a", "gaveUp"], ["c", "left"]]);
    assert.deepEqual(game.ended, [], "tout le monde a abandonné : la révélation s'affiche d'abord");
    game.advance(CONFIG.infinite.revealMs);
    await flush();
    assert.deepEqual(game.ended, [["b", "a"]], "c a quitté la salle");
    // La révélation correspond au solveur sur la base mise à jour.
    const solved = GridSolver.solve(new Grid(game.state.grid, game.state.bonusCell), new Dictionaries(store).list("fr-FR")!, game.state.rules);
    assert.deepEqual(reveal.words.map((entry) => entry.word), solved);
});

// ───────────────────────── Règles au choix de l'hôte ─────────────────────────

/** Tous les mots de 3 et 4 lettres qui finissent en -E ou -S : beaucoup de mots possibles sur n'importe quelle grille. */
function manyWords(): string[] {
    const alphabet = Object.keys(frequencies.languages["fr-FR"]!.letters).filter((letter) => /^[A-Z]$/.test(letter));
    const threes = alphabet.flatMap((x) => alphabet.flatMap((y) => ["E", "S"].map((z) => x + y + z)));
    return [...threes, ...alphabet.flatMap((x) => threes.map((word) => x + word))];
}

/** Trois cases voisines qui passent ou non par la case dorée, sans case Qu (sauf si c'est la case dorée). */
function pathThrough(game: FakeGame, bonus: boolean): number[] {
    const grid = new Grid(game.state.grid, game.state.bonusCell);
    const plain = (cell: number) => cell === grid.bonusCell || grid.letterAt(cell).length === 1;
    for (let a = 0; a < grid.cells; a++)
        for (const b of grid.neighbors(a))
            for (const c of grid.neighbors(b))
                if (c !== a && [a, b, c].every(plain) && grid.usesBonus([a, b, c]) === bonus) return [a, b, c];
    throw new Error("aucun chemin");
}

test("mode 5x5 : le classique sur 25 cases, manches de 90 s", async () => {
    const game = setup(["a", "b"], { mode: "classic5x5" });
    await flush();
    assert.equal(game.state.rules.gridSize, 5, "connu dès le lobby");
    await game.start();
    game.advance(CONFIG.countdownMs);
    assert.equal(game.state.grid.length, 25);
    assert.equal(game.state.phaseMs, CONFIG.roundMs5x5);
    assert.equal((await game.submit("a", [4, 9, 14, 19, 24])).ok, true, "la dernière colonne");
    const wrap = await game.submit("a", [4, 5, 6]);
    assert.equal(!wrap.ok && wrap.reason, "badPath");
    game.advance(CONFIG.roundMs5x5);
    assert.equal(game.state.phase, "recap");
    assert.deepEqual(game.state.wins, { a: 1 }, "duel en manches gagnées");
});

test("mots de 3 lettres interdits : refusés en classique, absents des mots possibles en infini", async () => {
    const store = new MemoryStore({ "fr-FR": manyWords() });
    for (const mode of ["classic", "classic5x5", "infinite"] as const) {
        const game = setup(["a", "b"], { mode, store, noThreeLetters: true });
        await flush();
        await game.start();
        game.advance(CONFIG.countdownMs);
        const refused = await game.submit("a", pathThrough(game, false));
        assert.equal(!refused.ok && refused.reason, "tooShort", mode);
        if (mode !== "infinite") continue;
        await game.input("a", GIVE_UP_INPUT);
        await game.input("b", GIVE_UP_INPUT);
        assert.ok(game.state.reveal!.words.length > 0);
        assert.ok(game.state.reveal!.words.every((entry) => letterCount(entry.word) >= 4));
    }
});

test("case dorée obligatoire : grilles jouables, mots refusés sans elle, pas de +3", async () => {
    const store = new MemoryStore({ "fr-FR": manyWords() });
    for (const mode of ["classic", "classic5x5", "infinite"] as const) {
        const game = setup(["a", "b"], { mode, store, bonusRequired: true });
        await flush();
        await game.start();
        game.advance(CONFIG.countdownMs);
        const solve = () => GridSolver.solve(new Grid(game.state.grid, game.state.bonusCell), new Dictionaries(store).list("fr-FR")!, game.state.rules);
        assert.ok(solve().length >= CONFIG.grid.minBonusWords, mode);
        if (mode === "infinite") assert.equal(game.state.total, solve().length, "seuls les mots par la case dorée sont à trouver");

        const total = game.state.total;
        const without = await game.submit("a", pathThrough(game, false));
        assert.equal(!without.ok && without.reason, "noBonus", mode);
        assert.equal(game.state.total, total, "un mot hors case dorée ne devient pas possible");
        const cells = pathThrough(game, true);
        const through = await game.submit("a", cells);
        assert.equal(through.ok && through.points, Scoring.pointsFor(letterCount(wordOf(game, cells)), false), mode);
        assert.equal(through.ok && through.bonus, false);
    }
    // Sans base pour la langue, le classique se joue quand même.
    const bare = setup(["a"], { bonusRequired: true });
    await flush();
    await bare.start();
    bare.advance(CONFIG.countdownMs);
    assert.equal(bare.state.phase, "playing");
});

test("règles : suivent les options dans le lobby, fixées pendant la partie ; un vieil état repris a celles par défaut", async () => {
    const game = setup(["a"]);
    await flush();
    game.options = { mode: "classic", bonusRequired: false, noThreeLetters: true };
    await game.fire("options", {});
    await flush();
    assert.deepEqual(game.state.rules, rulesOf("classic", { noThreeLetters: true }));
    await game.start();
    assert.equal(game.state.rules.minLength, 4);

    const resumed = new FakeGame();
    resumed.resumed = resumed.started = true;
    resumed.match = game.match;
    resumed.options = { mode: "classic", bonusRequired: true, noThreeLetters: true };
    const old = structuredClone(game.state) as Partial<GridRushState>;
    delete old.rules;
    resumed.state = old as GridRushState;
    const stats = LetterStats.fromCounts("fr-FR", frequencies.languages["fr-FR"]!.letters, { weighted: true, source: "dictionary" })!;
    new GridRushGame(resumed as unknown as Game, { get: async () => stats } as unknown as LetterStatsProvider, new Dictionaries(null));
    assert.deepEqual(resumed.state.rules, rulesOf("classic"));
});

test("ranked : mots de 3 lettres toujours interdits, options de la salle ignorées", async () => {
    const scheduler = new FakeScheduler();
    const queue = new RankedQueue(scheduler, { ratings: new RatingStore(null) });
    const room1 = setup(["a"], { mode: "ranked", queue, bonusRequired: true });
    const room2 = setup(["b"], { mode: "ranked", queue });
    await flush();
    assert.equal(room1.state.rules.minLength, 4, "annoncé dès le lobby");
    await room1.start();
    await room2.start();
    scheduler.advance(CONFIG.ranked.introMs);
    for (const room of [room1, room2]) assert.deepEqual(room.state.rules, rulesOf("ranked"));
    const refused = await room1.submit("a", plainPath(room1));
    assert.equal(!refused.ok && refused.reason, "tooShort");
    assert.equal((await room1.submit("a", LONG_PATHS[0]!)).ok, true);
});

test("ranked : deux salles appariées, mêmes grilles, l'adversaire apparaît partout, fin gagnée ou perdue", async () => {
    const { scheduler, queue, room1, room2 } = await rankedRooms();
    assert.equal(room1.state.mode, "ranked");

    await room1.start();
    assert.equal(room1.state.phase, "queue", "seul : il attend un adversaire");
    assert.equal(queue.size, 1);
    scheduler.advance(60_000);
    assert.equal(room1.state.phase, "queue");

    await room2.start();
    assert.equal(queue.size, 0);
    for (const room of [room1, room2]) {
        assert.equal(room.state.phase, "countdown");
        assert.equal(room.state.round, 1);
        assert.deepEqual([...room.state.alive].sort(), ["a", "b"], "l'adversaire est en lice dans les deux salles");
        assert.equal(room.state.names["a"], "A");
        assert.equal(room.state.names["b"], "B");
        assert.equal(room.state.duelWins, CONFIG.duelWins);
        // Écran « Adversaire trouvé ! » : compte à rebours allongé, élos de départ des deux joueurs.
        assert.equal(room.state.phaseEndsAt, room.now() + CONFIG.ranked.introMs);
        assert.equal(room.state.phaseMs, CONFIG.ranked.introMs);
        assert.deepEqual(
            room.state.duel,
            {
                before: ["a", "b"].map((sid) => ({ sid, name: sid.toUpperCase(), rating: CONFIG.ranked.initialRating, wins: 0, losses: 0, rank: null, total: 0 })),
                after: null,
            },
        );
    }

    scheduler.advance(CONFIG.ranked.introMs);
    assert.equal(room1.state.phase, "playing");
    assert.equal(room1.state.phaseMs, CONFIG.roundMs);
    assert.equal(room1.state.grid.length, 16);
    assert.deepEqual(room1.state.grid, room2.state.grid, "même grille");
    assert.equal(room1.state.bonusCell, room2.state.bonusCell);

    // Manche 1 : b marque, son score apparaît dans la salle de a ; ses mots restent dans sa vue privée.
    const endsAt = room1.state.phaseEndsAt;
    assert.equal((await room2.submit("b", LONG_PATHS[0]!)).ok, true);
    assert.ok(Math.abs(room1.state.phaseEndsAt - endsAt) < 5 && room1.state.phaseMs === CONFIG.roundMs, "un mot ne relance pas le chrono");
    assert.ok(room1.state.scores["b"]! > 0);
    assert.equal(room1.state.wordCounts["b"], 1);
    assert.equal(room2.view("b").words.length, 1);
    assert.equal(room1.view("a").words.length, 0);
    const foreign = await room1.submit("a", LONG_PATHS[0]!);
    assert.equal(foreign.ok, true, "chacun marque le même mot");
    for (const cells of LONG_PATHS.slice(1)) await room2.submit("b", cells);

    scheduler.advance(CONFIG.roundMs);
    for (const room of [room1, room2]) {
        assert.equal(room.state.phase, "recap");
        assert.deepEqual(room.state.recap!.players.map((p) => p.sid), ["b", "a"], "récap avec les deux joueurs et leurs scores");
        assert.deepEqual(room.state.wins, { b: 1 });
    }
    const grid1 = room1.state.grid.join("");

    // Manche 2 : nouvelle grille, la même dans les deux salles ; b gagne le duel.
    scheduler.advance(CONFIG.recapMs + CONFIG.countdownMs);
    assert.equal(room1.state.round, 2);
    assert.deepEqual(room1.state.grid, room2.state.grid);
    assert.notEqual(room1.state.grid.join(""), grid1);
    await room2.submit("b", LONG_PATHS[0]!);
    scheduler.advance(CONFIG.roundMs);
    assert.equal(room1.state.winner, "b");
    assert.equal(room1.state.recap!.players[0]!.score > 0, true);
    // L'élo est calculé dès que le gagnant est connu, pour le récap de la dernière manche.
    const after = room1.state.duel!.after!;
    const gain = CONFIG.ranked.k / 2;
    assert.deepEqual(
        after.map((p) => [p.sid, p.rating, p.wins, p.losses, p.rank, p.total]),
        [["a", CONFIG.ranked.initialRating - gain, 0, 1, 2, 2], ["b", CONFIG.ranked.initialRating + gain, 1, 0, 1, 2]],
    );
    assert.deepEqual(room2.state.duel, room1.state.duel);
    assert.deepEqual(room1.ended, [], "le récap s'affiche avant la fin");

    scheduler.advance(CONFIG.recapMs);
    await flush();
    for (const room of [room1, room2]) {
        assert.equal(room.state.phase, "over");
        assert.equal(room.state.winner, "b");
        assert.deepEqual(room.state.out.map((o) => o.sid), ["a"]);
    }
    assert.deepEqual(room2.ended, [["b"]], "salle du gagnant : il gagne");
    assert.deepEqual(room2.endOutcomes, [undefined]);
    assert.deepEqual(room1.ended, [["a"]], "salle du perdant : seul son joueur est classé…");
    assert.deepEqual(room1.endOutcomes, ["loss"], "… et il a perdu");
});

test("ranked : l'adversaire qui part abandonne, l'autre gagne tout de suite", async () => {
    const { scheduler, room1, room2 } = await rankedRooms();
    await room1.start();
    await room2.start();
    scheduler.advance(CONFIG.ranked.introMs);
    await room2.leave("b");
    await flush();
    assert.equal(room1.state.phase, "over");
    assert.equal(room1.state.winner, "a");
    assert.equal(room1.state.out[0]!.reason, "left");
    // Pas de récap sur abandon : l'écran de fin montre l'élo un moment avant la fin de la partie.
    assert.equal(room1.state.duel!.after!.find((p) => p.sid === "a")!.wins, 1);
    assert.equal(room1.state.phaseEndsAt, room1.now() + CONFIG.ranked.resultMs);
    assert.deepEqual(room1.ended, []);
    scheduler.advance(CONFIG.ranked.resultMs);
    await flush();
    assert.equal(room1.state.phase, "over");
    assert.deepEqual(room1.ended, [["a"]]);
    assert.deepEqual(room2.ended, [[]], "plus personne dans la salle de b : partie annulée");
    scheduler.advance(CONFIG.roundMs);
    assert.equal(room1.state.phase, "over", "plus de minuteur après la fin");
});

test("ranked : une salle qui arrête la partie fait gagner l'autre", async () => {
    const { scheduler, room1, room2 } = await rankedRooms();
    await room1.start();
    await room2.start();
    scheduler.advance(CONFIG.ranked.introMs);
    await room1.stop();
    await flush();
    assert.equal(room1.state.phase, "waiting");
    assert.deepEqual(room1.ended, [], "la salle arrêtée n'envoie pas de résultat");
    assert.equal(room2.state.winner, "b");
    scheduler.advance(CONFIG.ranked.resultMs);
    await flush();
    assert.deepEqual(room1.ended, []);
    assert.deepEqual(room2.ended, [["b"]]);
});

test("ranked : file d'attente (départ, même compte, autre langue)", async () => {
    const scheduler = new FakeScheduler();
    const queue = new RankedQueue(scheduler);

    // Quitter la file annule la partie de la salle.
    const lonely = setup(["a"], { mode: "ranked", queue });
    await flush();
    await lonely.start();
    assert.equal(queue.size, 1);
    await lonely.leave("a");
    await flush();
    assert.equal(queue.size, 0);
    assert.deepEqual(lonely.ended, [[]]);
    assert.equal(lonely.state.phase, "waiting");

    // Le même compte dans deux salles ne s'affronte pas ; une autre langue non plus.
    const first = setup([], { mode: "ranked", queue });
    const second = setup([], { mode: "ranked", queue });
    const english = setup(["e"], { mode: "ranked", queue, language: "en-US" });
    await first.join("s1", "Sam", false, "sam");
    await second.join("s2", "Sam", false, "sam");
    await flush();
    await first.start();
    await second.start();
    await english.start();
    assert.equal(queue.size, 3);
    assert.equal(second.state.phase, "queue");

    // Un autre joueur français est apparié au premier arrivé.
    const other = setup(["o"], { mode: "ranked", queue });
    await flush();
    await other.start();
    assert.equal(queue.size, 2);
    assert.deepEqual([...first.state.alive].sort(), ["o", "s1"]);
    assert.equal(second.state.phase, "queue");
    assert.equal(english.state.phase, "queue");
});

test("ranked : jamais deux duels de suite contre le même compte (sauf option rematch en dev)", async () => {
    for (const rematch of [false, true]) {
        const scheduler = new FakeScheduler();
        const queue = new RankedQueue(scheduler, { rematch });
        const room1 = setup(["a"], { mode: "ranked", queue });
        const room2 = setup(["b"], { mode: "ranked", queue });
        await flush();

        // Premier duel a contre b, abandonné pendant l'écran « Adversaire trouvé ! » : il compte quand même.
        await room1.start();
        await room2.start();
        assert.equal(room1.state.phase, "countdown");
        await room2.stop();
        scheduler.advance(CONFIG.ranked.resultMs);
        await flush();
        assert.deepEqual(room1.ended, [["a"]]);

        await room1.start();
        await room2.start();
        if (rematch) {
            assert.equal(queue.size, 0, "rematch : revanche autorisée");
            continue;
        }
        assert.equal(queue.size, 2, "a et b attendent tous les deux un autre adversaire");
        assert.equal(room1.state.phase, "queue");
        assert.equal(room2.state.phase, "queue");

        // c arrive : il affronte le premier arrivé, a ; b attend toujours.
        const room3 = setup(["c"], { mode: "ranked", queue });
        await flush();
        await room3.start();
        assert.deepEqual([...room3.state.alive].sort(), ["a", "c"]);
        assert.equal(room2.state.phase, "queue");

        // b ne peut pas affronter a, mais c, son dernier adversaire n'étant pas b, oui.
        await room1.leave("a");
        scheduler.advance(CONFIG.ranked.resultMs);
        await flush();
        await room3.start();
        assert.deepEqual([...room3.state.alive].sort(), ["b", "c"]);
        assert.equal(queue.size, 0);
    }
});

test("ranked : en dev, un compte peut s'affronter lui-même dans deux salles", async () => {
    const queue = new RankedQueue(new FakeScheduler(), { sameAccount: true });
    const first = setup([], { mode: "ranked", queue });
    const second = setup([], { mode: "ranked", queue });
    await first.join("s1", "Sam", false, "sam");
    await second.join("s2", "Sam", false, "sam");
    await flush();
    await first.start();
    await second.start();
    assert.equal(queue.size, 0);
    assert.deepEqual([...second.state.alive].sort(), ["s1", "s2"]);
});

test("ranked : élo et classement pendant la recherche, mis à jour après chaque duel", async () => {
    const ratings = new RatingStore(null);
    ratings.recordDuel({ userId: "top", name: "Top" }, { userId: "low", name: "Low" });
    const { scheduler, room1, room2 } = await rankedRooms(ratings);

    await room1.start();
    const ladder = room1.state.ladder!;
    assert.deepEqual(ladder.player, { name: "A", rating: CONFIG.ranked.initialRating, wins: 0, losses: 0, rank: null }, "pas encore classé");
    assert.deepEqual(ladder.top.map((row) => row.name), ["Top", "Low"]);
    assert.equal(ladder.total, 2);

    // Un duel qui finit ailleurs met à jour le classement de celui qui attend.
    ratings.recordDuel({ userId: "low", name: "Low" }, { userId: "top", name: "Top" });
    assert.notDeepEqual(room1.state.ladder!.top, ladder.top);

    // Duel : b gagne par abandon de a ; l'élo bouge, et plus de classement hors de la file.
    await room2.start();
    assert.equal(room1.state.ladder, null);
    scheduler.advance(CONFIG.ranked.introMs);
    await room1.leave("a");
    await flush();
    assert.equal(ratings.get("b")!.rating, CONFIG.ranked.initialRating + CONFIG.ranked.k / 2);
    assert.equal(ratings.get("a")!.losses, 1);

    // Nouvelle recherche de b : il est classé.
    await flush();
    await room2.start();
    assert.equal(room2.state.ladder!.player.rank, 1);
    assert.equal(room2.state.ladder!.top[0]!.player, true);
});

test("ranked : un compte contre lui-même (dev) ne change pas son élo", async () => {
    const ratings = new RatingStore(null);
    const scheduler = new FakeScheduler();
    const queue = new RankedQueue(scheduler, { sameAccount: true, ratings });
    const first = setup([], { mode: "ranked", queue });
    const second = setup([], { mode: "ranked", queue });
    await first.join("s1", "Sam", false, "sam");
    await second.join("s2", "Sam", false, "sam");
    await flush();
    await first.start();
    await second.start();
    scheduler.advance(CONFIG.ranked.introMs);
    await second.leave("s2");
    await flush();
    assert.equal(first.state.winner, "s1");
    assert.equal(ratings.get("sam"), null);
    assert.deepEqual(first.state.duel!.after, first.state.duel!.before, "récap d'élo : rien n'a bougé");
});

// ───────────────────────── Rejoindre en cours de partie ─────────────────────────

test("rejoindre : entrée à zéro pendant la manche 1, fermée dès son récap", async () => {
    const game = setup(["a", "b", "c"]);
    await game.join("s", "S", true);
    await flush();
    await game.start();
    await game.join("d", "D");
    assert.deepEqual(game.state.alive, ["a", "b", "c", "d"], "entre pendant le compte à rebours");
    game.advance(CONFIG.countdownMs);

    await game.spectate("s", false);
    assert.deepEqual(game.state.alive, ["a", "b", "c", "d", "s"], "un spectateur clique sur Rejoindre en pleine manche");
    assert.equal(game.state.scores["s"], 0);
    assert.equal((await game.submit("s", PATHS[0]!)).ok, true);
    assert.equal((await game.submit("d", PATHS[0]!)).ok, true);

    game.advance(CONFIG.roundMs);
    assert.equal(game.state.recap!.players.length, 5);
    const eliminated = game.state.out[0]!.sid;
    await game.join("e", "E");
    await game.spectate(eliminated, true);
    await game.spectate(eliminated, false);
    game.advance(CONFIG.recapMs);
    await game.join("f", "F");
    game.advance(CONFIG.countdownMs);
    await game.join("g", "G");
    assert.equal(game.state.alive.length, 4);
    for (const sid of ["e", "f", "g", eliminated]) assert.ok(!game.state.alive.includes(sid), `${sid} regarde`);
    const late = await game.submit("g", PATHS[0]!);
    assert.equal(!late.ok && late.reason, "notPlaying");
});

test("rejoindre : le solo devient un duel, le duel une partie à éliminations, et l'inverse si l'arrivant repart", async () => {
    const playerStats = new PlayerStats(":memory:");
    const game = setup(["a"], { playerStats });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    assert.equal(game.state.duelWins, 0);
    await game.join("b", "B");
    assert.equal(game.state.duelWins, CONFIG.duelWins);
    await game.join("c", "C");
    assert.equal(game.state.duelWins, 0);

    await game.leave("c");
    assert.equal(game.state.duelWins, CONFIG.duelWins);
    await game.leave("b");
    assert.equal(game.state.phase, "playing", "le solo continue, sans victoire par abandon");
    assert.deepEqual(game.state.alive, ["a"]);
    assert.deepEqual(game.state.out, []);
    game.advance(CONFIG.roundMs + CONFIG.recapMs);
    await flush();
    assert.deepEqual(game.ended, [["a"]]);
    assert.equal(playerStats.player("a", "fr-FR")!.wins, 0, "une partie solo n'est pas gagnée");
    assert.equal(playerStats.player("b", "fr-FR"), null, "l'arrivant reparti n'a pas joué");
});

test("rejoindre : un solo devenu duel se joue jusqu'au bout et compte pour les deux", async () => {
    const playerStats = new PlayerStats(":memory:");
    const game = setup(["a"], { playerStats });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await game.join("b", "B");
    for (let round = 1; round <= CONFIG.duelWins; round++) {
        await game.submit("b", PATHS[0]!);
        game.advance(CONFIG.roundMs);
        assert.deepEqual(game.state.wins, { b: round });
        game.advance(CONFIG.recapMs + CONFIG.countdownMs);
    }
    await flush();
    assert.deepEqual(game.ended, [["b", "a"]]);
    assert.equal(playerStats.player("b", "fr-FR")!.wins, 1);
    assert.equal(playerStats.player("a", "fr-FR")!.games, 1);
});

test("rejoindre : un joueur parti revient à zéro, même sous une autre session", async () => {
    const game = setup(["a", "b", "c"]);
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await game.submit("b", PATHS[0]!);
    await game.spectate("b", true);
    assert.equal(game.state.out.length, 1);
    await game.spectate("b", false);
    assert.deepEqual(game.state.out, []);
    assert.equal(game.state.scores["b"], 0);
    assert.deepEqual(game.view("b").words, []);
    assert.equal((await game.submit("b", PATHS[0]!)).ok, true, "son ancien mot est de nouveau à placer");

    await game.leave("c");
    await game.join("c2", "C", false, "c");
    assert.deepEqual(game.state.alive, ["a", "b", "c2"]);
    assert.deepEqual(game.state.out, [], "l'ancienne session ne reste pas dans les sortis");
});

test("rejoindre : en infini à tout moment, à zéro ; un abandon au bouton est définitif", async () => {
    const game = setup(["a", "b", "c"], { mode: "infinite", store: new MemoryStore({ "fr-FR": manyWords() }) });
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs + 5 * CONFIG.roundMs);
    await game.join("d", "D");
    assert.deepEqual(game.state.alive, ["a", "b", "c", "d"]);
    assert.equal((await game.submit("d", PATHS[0]!)).ok, true);

    // d part et revient sous une autre session : ses mots sont perdus, et il n'apparaît qu'une fois.
    await game.leave("d");
    await game.join("d2", "D", false, "d");
    assert.deepEqual(game.state.wordCounts, { a: 0, b: 0, c: 0, d2: 0 });
    assert.deepEqual(game.state.out, []);

    // b abandonne : passer spectateur, ou quitter la salle, puis revenir n'y change rien.
    await game.submit("b", PATHS[0]!);
    await game.input("b", GIVE_UP_INPUT);
    await game.spectate("b", true);
    await game.spectate("b", false);
    await game.leave("b");
    await game.join("b2", "B", false, "b");
    assert.deepEqual(game.state.alive, ["a", "c", "d2"]);
    assert.equal(game.state.wordCounts["b"], 1);

    for (const sid of ["a", "c", "d2"]) await game.input(sid, GIVE_UP_INPUT);
    assert.deepEqual(game.state.reveal!.players.map((player) => player.sid).sort(), ["a", "b", "c", "d2"]);
    await game.join("e", "E");
    assert.deepEqual(game.state.alive, [], "fermé pendant la révélation");
});

test("rejoindre : ceux arrivés pendant un redémarrage du process entrent à la reprise", async () => {
    const game = setup([]);
    for (const sid of ["a", "b", "c"]) await game.join(sid, sid.toUpperCase());
    await flush();
    await game.start();
    game.advance(CONFIG.countdownMs);
    await game.submit("a", PATHS[0]!);

    const resumed = setup([]);
    resumed.resumed = true;
    resumed.started = true;
    resumed.match = game.match;
    resumed.state = structuredClone(game.state);
    for (const sid of ["a", "b", "c", "d"]) await resumed.join(sid, sid.toUpperCase());
    resumed.view("a", structuredClone(game.view("a")));
    await resumed.fire("start", {});
    assert.deepEqual(resumed.state.alive, ["a", "b", "c", "d"]);
    assert.equal(resumed.view("a").words.length, 1, "a garde ses mots");
    assert.equal((await resumed.submit("d", PATHS[0]!)).ok, true);
});

test("rejoindre : personne n'entre dans un duel ranked ni dans la file", async () => {
    const { scheduler, room1, room2 } = await rankedRooms();
    await room1.start();
    await room1.join("x", "X");
    assert.deepEqual(room1.state.alive, ["a"]);
    await room2.start();
    scheduler.advance(CONFIG.ranked.introMs);
    await room1.join("y", "Y");
    assert.deepEqual([...room1.state.alive].sort(), ["a", "b"]);
});

// ───────────────────────── Statistiques des joueurs ─────────────────────────

/** Les mots d'une liste de chemins sur la grille en cours. */
const wordsOn = (game: FakeGame, paths: number[][]) => paths.map((cells) => cells.map((cell) => game.state.grid[cell]).join(""));

test("statistiques : une partie classique finie compte pour tous, partants compris", async () => {
    const playerStats = new PlayerStats(":memory:");
    const game = setup(["a", "b", "c", "d"], { playerStats });
    await game.join("s", "S", true);
    await flush();
    await game.start();

    // Manche 1 : d ne marque rien et sort ; c part (sa partie compte quand même, perdue).
    game.advance(CONFIG.countdownMs);
    const placed = wordsOn(game, [PATHS[0]!, PATHS[4]!]);
    await game.submit("a", PATHS[0]!);
    await game.submit("a", PATHS[4]!);
    await game.submit("b", PATHS[0]!);
    await game.submit("c", PATHS[1]!, false);
    await game.leave("c");
    game.advance(CONFIG.roundMs);
    assert.deepEqual(game.state.recap!.players.filter((p) => p.eliminated).map((p) => p.sid), ["d"]);

    // Manche 2 : a marque, b non → a gagne.
    game.advance(CONFIG.recapMs + CONFIG.countdownMs);
    placed.push(...wordsOn(game, [PATHS[0]!]));
    await game.submit("a", PATHS[0]!);
    game.advance(CONFIG.roundMs + CONFIG.recapMs);
    await flush();
    assert.equal(game.state.phase, "over");
    assert.equal(game.state.winner, "a");

    const a = playerStats.player("a", "fr-FR")!;
    assert.equal(a.games, 1);
    assert.equal(a.wins, 1);
    assert.equal(a.words, 3, "chaque placement compte, d'une manche à l'autre");
    const expected = new Map<string, number>();
    for (const word of placed) expected.set(word, (expected.get(word) ?? 0) + 1);
    assert.deepEqual(new Map(playerStats.words("a", "fr-fr").map((row) => [row.word, row.count])), expected, "langue sans casse");
    assert.deepEqual(playerStats.player("b", "fr-FR")!.wins, 0);
    assert.equal(playerStats.player("c", "fr-FR")!.games, 1);
    assert.equal(playerStats.player("c", "fr-FR")!.words, 0, "mot refusé : rien");
    assert.equal(playerStats.player("s", "fr-FR"), null, "un spectateur n'a pas joué");
    assert.deepEqual(
        playerStats.opponents("a", "fr-FR").map((row) => [row.userId, row.games, row.wins]).sort(),
        [["b", 1, 1], ["c", 1, 1], ["d", 1, 1]],
    );
    assert.deepEqual(playerStats.opponents("d", "fr-FR").map((row) => row.wins), [0, 0, 0]);
    assert.equal(playerStats.wordTotal("fr-FR", placed[0]!), [...placed, placed[0]].filter((word) => word === placed[0]).length, "a et b ont placé le même mot");
});

test("statistiques : partie arrêtée non comptée ; partie solo jouée mais pas gagnée ; infini compté", async () => {
    const playerStats = new PlayerStats(":memory:");
    const stopped = setup(["a", "b"], { playerStats });
    await flush();
    await stopped.start();
    stopped.advance(CONFIG.countdownMs);
    await stopped.submit("a", PATHS[0]!);
    await stopped.stop();
    assert.equal(playerStats.player("a", "fr-FR"), null);

    const solo = setup(["a"], { playerStats });
    await flush();
    await solo.start();
    solo.advance(CONFIG.countdownMs);
    await solo.submit("a", PATHS[0]!);
    solo.advance(CONFIG.roundMs + CONFIG.recapMs);
    await flush();
    assert.equal(solo.state.winner, "a");
    assert.deepEqual(playerStats.player("a", "fr-FR"), { userId: "a", name: "A", language: "fr-fr", games: 1, wins: 0, words: 1, distinctWords: 1 });

    const store = new MemoryStore({ "fr-FR": [] });
    const infinite = setup(["a", "b"], { mode: "infinite", store, playerStats });
    await flush();
    await infinite.start();
    infinite.advance(CONFIG.countdownMs);
    await infinite.submit("b", PATHS[0]!);
    await infinite.input("a", GIVE_UP_INPUT);
    await infinite.input("b", GIVE_UP_INPUT);
    infinite.advance(CONFIG.infinite.revealMs);
    await flush();
    assert.equal(infinite.state.phase, "over");
    assert.equal(infinite.state.winner, "b");
    assert.equal(playerStats.player("a", "fr-FR")!.games, 2);
    assert.deepEqual(playerStats.player("b", "fr-FR"), { userId: "b", name: "B", language: "fr-fr", games: 1, wins: 1, words: 1, distinctWords: 1 });
    assert.deepEqual(playerStats.languages("a"), ["fr-fr"]);
});

test("statistiques : un duel ranked compte une fois pour chacun, avec l'adversaire de l'autre salle", async () => {
    const playerStats = new PlayerStats(":memory:");
    const scheduler = new FakeScheduler();
    const queue = new RankedQueue(scheduler, { playerStats });
    const room1 = setup(["a"], { mode: "ranked", queue, playerStats });
    const room2 = setup(["b"], { mode: "ranked", queue, playerStats });
    await flush();
    await room1.start();
    await room2.start();
    scheduler.advance(CONFIG.ranked.introMs);
    const word = wordsOn(room2, [LONG_PATHS[0]!])[0]!;
    await room2.submit("b", LONG_PATHS[0]!);
    await room2.leave("b");
    await flush();
    assert.equal(room1.state.winner, "a");

    assert.deepEqual(playerStats.player("a", "fr-FR"), { userId: "a", name: "A", language: "fr-fr", games: 1, wins: 1, words: 0, distinctWords: 0 });
    assert.deepEqual(playerStats.player("b", "fr-FR"), { userId: "b", name: "B", language: "fr-fr", games: 1, wins: 0, words: 1, distinctWords: 1 });
    assert.deepEqual(playerStats.opponents("a", "fr-FR"), [{ userId: "b", name: "B", games: 1, wins: 1 }]);
    assert.deepEqual(playerStats.opponents("b", "fr-FR"), [{ userId: "a", name: "A", games: 1, wins: 0 }]);
    assert.deepEqual(playerStats.words("b", "fr-FR"), [{ word, count: 1 }]);
});
