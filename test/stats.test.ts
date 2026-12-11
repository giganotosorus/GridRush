import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { GameTally } from "../src/stats/GameTally.ts";
import { PlayerStats } from "../src/stats/PlayerStats.ts";

test("décompte : par compte, mots répétés, victoire seulement contre un autre compte", () => {
    const tally = new GameTally("fr-FR");
    tally.join("s1", { userId: "u1", name: "Un" });
    tally.join("s2", { userId: "u2", name: "Deux" });
    tally.join("s3", { userId: "u1", name: "Un bis" });
    tally.placed("s1", "CHAT");
    tally.placed("s3", "CHAT");
    tally.placed("s2", "RAT");
    tally.placed("inconnu", "NON");
    const record = tally.result("s3");
    assert.equal(record.players.length, 2, "deux sessions d'un compte n'en font qu'un");
    const one = record.players.find((player) => player.userId === "u1")!;
    assert.equal(one.name, "Un bis");
    assert.equal(one.won, true);
    assert.deepEqual([...one.words], [["CHAT", 2]]);

    const alone = new GameTally("fr-FR");
    alone.join("s1", { userId: "u1", name: "Un" });
    assert.equal(alone.result("s1").players[0]!.won, false, "seul : pas de victoire");
});

test("statistiques : cumul par langue, adversaires, mots, relues depuis le fichier", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gridrush-stats-"));
    try {
        const file = path.join(dir, "stats.db");
        const stats = new PlayerStats(file);
        const words = (...list: string[]) => new Map(list.map((word) => [word, 1]));
        stats.record({
            language: "fr-FR",
            players: [
                { userId: "u1", name: "Un", won: true, words: words("CHAT", "RAT") },
                { userId: "u2", name: "Deux", won: false, words: words("CHAT") },
                { userId: "u3", name: "Trois", won: false, words: new Map() },
            ],
        });
        stats.record({
            language: "fr-fr",
            players: [
                { userId: "u1", name: "Un renommé", won: false, words: new Map([["CHAT", 2]]) },
                { userId: "u2", name: "Deux", won: true, words: words("RAT") },
            ],
        });
        stats.record({ language: "en-US", players: [{ userId: "u1", name: "Un renommé", won: false, words: words("CAT") }] });
        stats.close();

        const reloaded = new PlayerStats(file);
        assert.deepEqual(reloaded.player("u1", "fr-FR"), {
            userId: "u1",
            name: "Un renommé",
            language: "fr-fr",
            games: 2,
            wins: 1,
            words: 4,
            distinctWords: 2,
        });
        assert.deepEqual(reloaded.words("u1", "fr-FR"), [{ word: "CHAT", count: 3 }, { word: "RAT", count: 1 }]);
        assert.deepEqual(reloaded.opponents("u1", "fr-FR"), [
            { userId: "u2", name: "Deux", games: 2, wins: 1 },
            { userId: "u3", name: "Trois", games: 1, wins: 1 },
        ]);
        assert.deepEqual(reloaded.opponents("u2", "fr-FR")[0], { userId: "u1", name: "Un renommé", games: 2, wins: 1 });
        assert.deepEqual(reloaded.languages("u1"), ["fr-fr", "en-us"]);
        assert.equal(reloaded.wordTotal("fr-FR", "CHAT"), 4);
        assert.equal(reloaded.wordTotal("en-US", "CHAT"), 0, "chaque langue à part");
        assert.equal(reloaded.player("u1", "de-DE"), null);
        reloaded.close();
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
