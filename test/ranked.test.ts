import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CONFIG } from "../src/config.ts";
import { Elo } from "../src/game/ranked/Elo.ts";
import { RatingStore } from "../src/game/ranked/RatingStore.ts";

const alice = { userId: "u-alice", name: "Alice" };
const bob = { userId: "u-bob", name: "Bob" };
const carol = { userId: "u-carol", name: "Carol" };

test("élo : à niveau égal la moitié de K change de camp, l'outsider gagne plus", () => {
    assert.deepEqual(Elo.afterDuel(1000, 1000, 32), { winner: 1016, loser: 984 });
    const upset = Elo.afterDuel(1000, 1400, 32);
    const expected = Elo.afterDuel(1400, 1000, 32);
    assert.ok(upset.winner - 1000 > expected.winner - 1400);
    assert.equal(upset.winner - 1000, 1400 - upset.loser, "ce que l'un gagne, l'autre le perd");
});

test("élos : classement, rangs ex aequo, joueur hors du top", () => {
    const store = new RatingStore(null);
    let changes = 0;
    store.onChange(() => changes++);
    store.recordDuel(alice, bob);
    store.recordDuel(carol, { userId: "u-dan", name: "Dan" });
    assert.equal(changes, 2);
    assert.deepEqual(
        store.ranking().map((row) => [row.name, row.rank, row.rating]),
        [["Alice", 1, 1016], ["Carol", 1, 1016], ["Bob", 3, 984], ["Dan", 3, 984]],
    );

    const ladder = store.ladder(bob, 2);
    assert.deepEqual(ladder.top.map((row) => row.name), ["Alice", "Carol"]);
    assert.deepEqual(ladder.player, { name: "Bob", rating: 984, wins: 0, losses: 1, rank: 3 });
    assert.equal(ladder.total, 4);

    const newcomer = store.ladder({ userId: "u-new", name: "Nouveau" });
    assert.deepEqual(newcomer.player, { name: "Nouveau", rating: CONFIG.ranked.initialRating, wins: 0, losses: 0, rank: null });
    assert.ok(newcomer.top.every((row) => !row.player));
    assert.equal(store.ladder(alice).top[0]!.player, true);
});

test("élos : enregistrés dans le fichier et relus ; fichier illisible jamais écrasé", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gridrush-ratings-"));
    try {
        const file = path.join(dir, "ratings.json");
        new RatingStore(file).recordDuel(alice, bob);
        const reloaded = new RatingStore(file);
        assert.equal(reloaded.get("u-alice")!.rating, 1016);
        assert.equal(reloaded.get("u-bob")!.losses, 1);

        writeFileSync(file, "{ pas du json");
        const broken = new RatingStore(file);
        broken.recordDuel(alice, bob);
        assert.equal(readFileSync(file, "utf8"), "{ pas du json");
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
