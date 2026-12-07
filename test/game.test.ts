import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Grid } from "../src/grid/Grid.ts";
import { GridGenerator } from "../src/grid/GridGenerator.ts";
import { LetterStats } from "../src/lang/LetterStats.ts";
import { Alphabet } from "../src/lang/Alphabet.ts";
import { Scoring } from "../src/game/Scoring.ts";
import { Round } from "../src/game/Round.ts";
import { EliminationPolicy } from "../src/game/EliminationPolicy.ts";
import { Tournament } from "../src/game/Tournament.ts";
import { Random } from "../src/util/Random.ts";
import type { FrequencyFile } from "../src/lang/frequency.types.ts";

const frequencies = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "..", "data", "letter-frequencies.json"), "utf8"),
) as FrequencyFile;
const statsFor = (language: string) =>
    LetterStats.fromCounts(language, frequencies.languages[language]!.letters, { weighted: true, source: "dictionary" });

//  C A T S
//  O R E N
//  B I L D
//  U Q X Y
const LETTERS = [..."CATSORENBILDUQXY"];
const grid = new Grid(LETTERS, 5); // bonus sur le R

test("barème", () => {
    assert.equal(Scoring.pointsFor(2, false), 0);
    assert.equal(Scoring.pointsFor(3, false), 1);
    assert.equal(Scoring.pointsFor(4, false), 6);
    assert.equal(Scoring.pointsFor(5, false), 8);
    assert.equal(Scoring.pointsFor(6, false), 10);
    assert.equal(Scoring.pointsFor(7, false), 12);
    assert.equal(Scoring.pointsFor(8, false), 14);
    assert.equal(Scoring.pointsFor(12, false), 14);
    assert.equal(Scoring.pointsFor(4, true), 9);
});

test("adjacence, diagonales comprises", () => {
    assert.ok(Grid.adjacent(0, 1));
    assert.ok(Grid.adjacent(0, 5));
    assert.ok(!Grid.adjacent(3, 4), "fin de ligne → début de la suivante");
    assert.ok(!Grid.adjacent(0, 2));
    assert.ok(!Grid.adjacent(5, 5));
    assert.deepEqual(Grid.neighbors(0), [1, 4, 5]);
    assert.equal(Grid.neighbors(5).length, 8);
});

test("chemins", () => {
    assert.equal(grid.wordFromPath([0, 1, 2]), "CAT");
    assert.equal(grid.wordFromPath([0, 1, 2, 3]), "CATS");
    assert.equal(grid.wordFromPath([0, 2]), null, "cases qui ne se touchent pas");
    assert.equal(grid.wordFromPath([0, 1, 0]), null, "case réutilisée");
    assert.equal(grid.wordFromPath([0, 1, 16]), null, "hors grille");
    assert.equal(grid.wordFromPath([0, 1.5]), null);
    assert.equal(grid.wordFromPath("0,1,2"), null);
    assert.equal(grid.wordFromPath([]), null);
});

test("manche : mots acceptés, refusés, doublons, bonus", () => {
    const round = new Round(1, grid, "en-US", ["a", "b"]);
    const submit = (sid: string, typed: string, pathCells: unknown, inDictionary = true) =>
        round.submit(sid, { typed, path: pathCells, inDictionary, at: 0 });

    assert.deepEqual(submit("a", "CATS", [0, 1, 2, 3]), { ok: true, word: "CATS", points: 6, bonus: false, path: [0, 1, 2, 3] });
    assert.equal(submit("a", "CATS", [0, 1, 2, 3]).ok, false);
    assert.deepEqual(submit("a", "CATS", [0, 1, 2, 3]), { ok: false, word: "CATS", reason: "alreadyFound", path: [0, 1, 2, 3] });
    assert.equal(submit("b", "cats", [0, 1, 2, 3]).ok, true, "chacun marque, la casse ne compte pas");

    // C-A-R-E passe par la case bonus (R, index 5)
    assert.deepEqual(submit("a", "CARE", [0, 1, 5, 6]), { ok: true, word: "CARE", points: 9, bonus: true, path: [0, 1, 5, 6] });

    const tooShort = submit("a", "CA", [0, 1]);
    assert.equal(!tooShort.ok && tooShort.reason, "tooShort");
    const notWord = submit("a", "TAC", [2, 1, 0], false);
    assert.equal(!notWord.ok && notWord.reason, "notAWord");
    const forged = submit("a", "CATE", [0, 1, 2, 3]);
    assert.equal(!forged.ok && forged.reason, "badPath", "le mot doit être celui du chemin");
    const outsider = submit("z", "CAT", [0, 1, 2]);
    assert.equal(!outsider.ok && outsider.reason, "notPlaying");

    assert.equal(round.scoreOf("a"), 15);
    assert.equal(round.scoreOf("b"), 6);
    assert.deepEqual(round.standings().map((s) => s.sid), ["a", "b"]);
});

test("élimination : le dernier, sauf égalité", () => {
    const policy = new EliminationPolicy();
    assert.deepEqual(policy.decide([{ sid: "a", score: 10 }, { sid: "b", score: 3 }, { sid: "c", score: 5 }]), { eliminated: ["b"], tie: false });
    assert.deepEqual(policy.decide([{ sid: "a", score: 10 }, { sid: "b", score: 3 }, { sid: "c", score: 3 }]), { eliminated: [], tie: true });
    assert.deepEqual(policy.decide([{ sid: "a", score: 0 }]), { eliminated: [], tie: false });
});

test("tournoi : élimination jusqu'au dernier, classement final", () => {
    const t = new Tournament(["a", "b", "c"]);
    t.nextRound();
    t.eliminate("b", "B");
    assert.equal(t.isDecided(true), false);
    t.nextRound();
    t.eliminate("c", "C");
    assert.equal(t.isDecided(true), true);
    assert.equal(t.winner, "a");
    assert.deepEqual(t.ranking(), ["a", "c", "b"]);
});

test("tournoi : abandons et partie solo", () => {
    const t = new Tournament(["a", "b"]);
    t.nextRound();
    t.leave("b", "B");
    assert.equal(t.isDecided(false), true, "seul en lice : gagné sans attendre");
    assert.equal(t.winner, "a");

    const solo = new Tournament(["a"]);
    solo.nextRound();
    assert.equal(solo.isDecided(false), false);
    assert.equal(solo.isDecided(true), true, "une seule manche en solo");
});

test("alphabet", () => {
    for (const vowel of ["A", "E", "I", "O", "U", "É", "Ü", "Å", "İ", "Œ"]) assert.ok(Alphabet.isVowel(vowel), vowel);
    for (const consonant of ["B", "Y", "Ñ", "Ç", "Ş"]) assert.ok(!Alphabet.isVowel(consonant), consonant);
});

test("statistiques : filtre du bruit, langues non latines refusées", () => {
    const en = statsFor("en-US")!;
    assert.ok(en.letters.every((letter) => /^[A-Z]$/.test(letter)), "plus de kanas ni de cyrillique en anglais");
    const fr = statsFor("fr-FR")!;
    assert.ok(!fr.letters.includes("W"), "W trop rare en français (0,016 %)");
    assert.equal(fr.rareLetters().length, Math.ceil(fr.letters.length / 4));
    assert.equal(statsFor("el-GR"), null);
    assert.equal(statsFor("ja"), null);
    assert.equal(statsFor("uk"), null);
    assert.ok(statsFor("tr-TR"));
});

test("générateur : grilles équilibrées dans toutes les langues latines", () => {
    for (const language of Object.keys(frequencies.languages)) {
        const stats = statsFor(language);
        if (!stats) continue;
        const generator = new GridGenerator(stats, Random.seeded(42));
        const rare = new Set(stats.rareLetters());
        for (let i = 0; i < 200; i++) {
            const g = generator.generate();
            assert.ok(generator.isBalanced(g), `${language} : grille déséquilibrée ${g.letters.join("")}`);
            const bonus = g.letterAt(g.bonusCell);
            assert.ok(rare.has(bonus), `${language} : ${bonus} n'est pas rare`);
            assert.equal(g.letters.filter((l) => l === bonus).length, 1, `${language} : lettre bonus en double`);
        }
    }
});

test("générateur : langue sans dico (tirage uniforme)", () => {
    const counts = Object.fromEntries([..."ABCDEFGHIJKLMNOPRSTUVWZ"].map((l, i) => [l, 1000 + i * 50]));
    const stats = LetterStats.fromCounts("pl", counts, { weighted: false, source: "estimate" })!;
    assert.deepEqual(stats.rareLetters(), ["A", "B", "C", "D", "E", "F"]);
    const generator = new GridGenerator(stats, Random.seeded(7));
    for (let i = 0; i < 100; i++) assert.ok(generator.isBalanced(generator.generate()));
});
