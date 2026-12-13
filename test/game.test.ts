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
import { CONFIG } from "../src/config.ts";
import { Random } from "../src/util/Random.ts";
import { modeOf, rulesOf } from "../src/shared/options.ts";
import { QU_TILE, wordForms } from "../src/shared/qu.ts";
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
    assert.ok(grid.adjacent(0, 1));
    assert.ok(grid.adjacent(0, 5));
    assert.ok(!grid.adjacent(3, 4), "fin de ligne → début de la suivante");
    assert.ok(!grid.adjacent(0, 2));
    assert.ok(!grid.adjacent(5, 5));
    assert.deepEqual(grid.neighbors(0), [1, 4, 5]);
    assert.equal(grid.neighbors(5).length, 8);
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
    const round = new Round(1, grid, "en-US", ["a", "b"], rulesOf("classic"));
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

test("règles : selon le mode et les options de l'hôte", () => {
    assert.deepEqual(rulesOf("classic"), { gridSize: 4, minLength: 3, bonusRequired: false });
    const options = { mode: "ranked", bonusRequired: true, noThreeLetters: true };
    for (const mode of ["classic", "infinite"] as const) assert.deepEqual(rulesOf(mode, options), { gridSize: 4, minLength: 4, bonusRequired: true });
    assert.deepEqual(rulesOf("classic5x5", options), { gridSize: 5, minLength: 4, bonusRequired: true });
    const ranked = { gridSize: 4, minLength: 4, bonusRequired: false };
    assert.deepEqual(rulesOf("ranked", options), ranked, "le ranked ignore les options");
    assert.deepEqual(rulesOf("ranked", { bonusRequired: false, noThreeLetters: false }), ranked);
    assert.equal(modeOf({ mode: "classic5x5" }), "classic5x5");
    assert.equal(modeOf({ mode: "constructor" }), "classic");
    assert.equal(modeOf(undefined), "classic");
});

test("manche : mots de 3 lettres interdits, case dorée obligatoire", () => {
    const round = new Round(1, grid, "en-US", ["a"], { gridSize: 4, minLength: 4, bonusRequired: true });
    const submit = (typed: string, pathCells: number[], inDictionary = true) => round.submit("a", { typed, path: pathCells, inDictionary, at: 0 });

    const three = submit("CAR", [0, 1, 5]);
    assert.equal(!three.ok && three.reason, "tooShort");
    const without = submit("CATS", [0, 1, 2, 3]);
    assert.equal(!without.ok && without.reason, "noBonus");
    assert.deepEqual(submit("CARE", [0, 1, 5, 6]), { ok: true, word: "CARE", points: 6, bonus: false, path: [0, 1, 5, 6] }, "pas de +3");
    assert.equal(round.scoreOf("a"), 6);
});

test("grille 5x5 : taille, adjacence, chemins", () => {
    const big = new Grid([..."ABCDEFGHIJKLMNOPQRSTUVWXY"], 12);
    assert.equal(big.size, 5);
    assert.ok(big.adjacent(4, 8) && big.adjacent(0, 6));
    assert.ok(!big.adjacent(4, 5), "fin de ligne → début de la suivante");
    assert.equal(big.neighbors(12).length, 8);
    assert.equal(big.wordFromPath([18, 24]), "SY");
    assert.equal(big.wordFromPath([24, 25]), null, "hors grille");
    assert.throws(() => new Grid([..."ABC"], 0));
});

test("case Qu : formes à essayer, dans l'ordre", () => {
    assert.deepEqual(wordForms([..."CAT"]), ["CAT"]);
    assert.deepEqual(wordForms(["C", "I", "N", QU_TILE]), ["CINQ", "CINQU"], "en fin de mot, Q seul d'abord");
    assert.deepEqual(wordForms([QU_TILE, "I"]), ["QUI", "QI"]);
    assert.deepEqual(wordForms(["C", "O", QU_TILE, "S"]), ["COQUS", "COQS"]);
    assert.deepEqual(wordForms([QU_TILE, "A", QU_TILE]), ["QUAQ", "QAQ", "QUAQU", "QAQU"]);
});

test("case Qu : jugée en QU ou en Q, points selon les lettres", () => {
    //  C I N Qu
    //  O S E A
    //  ...
    const quGrid = new Grid(["C", "I", "N", QU_TILE, ..."OSEAXXXXXXXX"], 15);
    const round = new Round(1, quGrid, "fr-FR", ["a"], rulesOf("classic"));
    const submit = (typed: string, pathCells: number[]) => round.submit("a", { typed, path: pathCells, inDictionary: true, at: 0 });

    assert.deepEqual(submit("CINQ", [0, 1, 2, 3]), { ok: true, word: "CINQ", points: 6, bonus: false, path: [0, 1, 2, 3] });
    // QU-E : 2 cases mais 3 lettres → assez long
    assert.deepEqual(submit("QUE", [3, 6]), { ok: true, word: "QUE", points: 1, bonus: false, path: [3, 6] });
    const qa = submit("QA", [3, 7]);
    assert.equal(!qa.ok && qa.reason, "tooShort", "QA : 2 lettres");
    assert.equal(submit("QUAS", [3, 7, 6]).ok, false);
    const forged = submit("CINX", [0, 1, 2, 3]);
    assert.equal(!forged.ok && forged.reason, "badPath");
    const quea = submit("QEA", [3, 6, 7]);
    assert.equal(quea.ok, true, "Q seul au milieu");
});

/** Un joueur à ce score, atteint à ce moment. */
const timed = (sid: string, score: number, scoredAt = 0) => ({ sid, score, scoredAt });

test("élimination : le dernier, à égalité le plus lent, au sort sans aucun point", () => {
    const policy = new EliminationPolicy(Random.seeded(1));
    assert.deepEqual(policy.decide([timed("a", 10, 9), timed("b", 3, 1), timed("c", 5, 2)]), { eliminated: ["b"], tie: null });
    assert.deepEqual(policy.decide([timed("a", 10, 9), timed("b", 3, 4), timed("c", 3, 7), timed("d", 3, 5)]), { eliminated: ["c"], tie: "speed" });
    const drawn = new Set<string>();
    for (let i = 0; i < 50; i++) {
        const decision = policy.decide([timed("a", 10, 9), timed("b", 0), timed("c", 0)]);
        assert.equal(decision.tie, "draw");
        assert.equal(decision.eliminated.length, 1);
        drawn.add(decision.eliminated[0]!);
    }
    assert.deepEqual([...drawn].sort(), ["b", "c"], "seuls les derniers sont tirés, chacun peut l'être");
    assert.equal(policy.decide([timed("a", 0), timed("b", 0)]).eliminated.length, 1, "tous à zéro : un éliminé quand même");
    assert.deepEqual(policy.decide([timed("a", 0)]), { eliminated: [], tie: null });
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

    const duel = new Tournament(["a", "b"]);
    assert.equal(duel.duel, true);
    assert.equal(duel.duelWins, CONFIG.duelWins);
    duel.nextRound();
    const random = Random.seeded(1);
    assert.deepEqual(duel.addRound([timed("a", 5), timed("b", 8)], random), { winner: "b", tie: null });
    assert.equal(duel.duelChampion, null);
    duel.nextRound();
    assert.deepEqual(duel.addRound([timed("a", 10), timed("b", 1)], random), { winner: "a", tie: null });
    assert.deepEqual(duel.wins, { b: 1, a: 1 });
    assert.equal(duel.duelChampion, null);
    duel.nextRound();
    duel.addRound([timed("a", 1), timed("b", 30)], random);
    assert.equal(duel.duelChampion, "b");
    assert.equal(new Tournament(["a", "b", "c"]).duel, false);

    const tied = new Tournament(["a", "b"]);
    tied.nextRound();
    const draw = tied.addRound([timed("a", 0), timed("b", 0)], random)!;
    assert.equal(draw.tie, "draw", "0 partout : la manche est tirée au sort");
    assert.deepEqual(new Tournament(["a", "b"]).addRound([timed("a", 4, 20), timed("b", 4, 10)], random), { winner: "b", tie: "speed" });
    assert.equal(new Tournament(["a", "b"]).addRound([timed("a", 4, 10), timed("b", 4, 10)], random)!.tie, "draw", "même instant");
    assert.equal(tied.winsOf(draw.winner), 1);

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
        for (const size of [4, 5] as const) {
            const generator: GridGenerator = new GridGenerator(stats, Random.seeded(42), size);
            const rare = new Set(stats.rareLetters());
            for (let i = 0; i < 200; i++) {
                const g = generator.generate();
                assert.equal(g.cells, size * size);
                assert.ok(generator.isBalanced(g), `${language} : grille déséquilibrée ${g.letters.join("")}`);
                const bonus = g.letterAt(g.bonusCell);
                assert.ok(rare.has(bonus === QU_TILE ? "Q" : bonus), `${language} : ${bonus} n'est pas rare`);
                if (stats.share("U") > 0) assert.ok(!g.letters.includes("Q"), `${language} : Q sans son U`);
                assert.ok(g.letters.filter((l) => l === QU_TILE).length <= 1, `${language} : plusieurs cases Qu`);
                assert.equal(g.letters.filter((l) => l === bonus).length, 1, `${language} : lettre bonus en double`);
            }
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
