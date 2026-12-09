import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createTestGame } from "@wordbombio/sdk/testing";
import { CONFIG } from "../src/config.ts";
import { GridRushGame } from "../src/game/GridRushGame.ts";
import { LetterStats } from "../src/lang/LetterStats.ts";
import type { LetterStatsProvider } from "../src/lang/LetterStatsProvider.ts";
import type { FrequencyFile } from "../src/lang/frequency.types.ts";
import { GAME_OPTIONS } from "../src/modes/index.ts";
import { STOP_VOTE_INPUT, type GridRushState, type GridRushView } from "../src/shared/protocol.ts";
import { NoGridSolver } from "../src/words/GridSolver.ts";

/** Les mêmes parties, mais sur le vrai HostedGame du SDK (kit de test officiel) : options et fin de partie comprises. */

const frequencies = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "data", "letter-frequencies.json"), "utf8")) as FrequencyFile;
const stats = LetterStats.fromCounts("fr-FR", frequencies.languages["fr-FR"]!.letters, { weighted: true, source: "dictionary" })!;
const letters = { get: async () => stats } as unknown as LetterStatsProvider;

function room(mode: "classic" | "endless") {
    return createTestGame<GridRushState, GridRushView, typeof GAME_OPTIONS>((game) => new GridRushGame(game, letters, new NoGridSolver()), {
        language: "fr-FR",
        players: [{ name: "Ana" }, { name: "Bob" }],
        options: { defs: GAME_OPTIONS, values: { mode } },
    });
}

test("SDK : options acceptées, mode infini joué jusqu'au vote", async () => {
    const t = room("endless");
    await t.settle();
    assert.deepEqual(t.errors, []);
    assert.equal(t.game.state.mode, "endless");
    const [a, b] = [...t.game.players.keys()] as [string, string];

    t.start();
    await t.settle();
    t.advance(CONFIG.countdownMs);
    await t.settle();
    assert.equal(t.game.state.phase, "playing");
    assert.equal(t.game.state.phaseEndsAt, 0);

    const grid = t.game.state.grid;
    t.submit(a, grid[0]! + grid[1]! + grid[2]!, { valid: true, data: { path: [0, 1, 2] } });
    await t.settle();
    t.advance(5 * CONFIG.roundMs);
    t.input(a, STOP_VOTE_INPUT, { stop: true });
    t.input(b, STOP_VOTE_INPUT, { stop: true });
    await t.settle();
    assert.equal(t.game.state.phase, "recap");

    t.advance(CONFIG.recapMs);
    await t.settle();
    assert.deepEqual(t.errors, []);
    assert.ok(t.result !== null && t.result !== "aborted");
    assert.deepEqual(t.result.ranking, [a, b]);
    assert.equal(t.result.scores?.[a], t.game.state.recap!.players[0]!.score);
});

test("SDK : l'hôte change de mode entre deux parties", async () => {
    const t = room("classic");
    await t.settle();
    assert.equal(t.game.state.mode, "classic");
    t.setOptions({ mode: "endless" });
    await t.settle();
    assert.equal(t.game.state.mode, "endless");
    t.start();
    await t.settle();
    assert.equal(t.game.state.duelWins, 0);
});
