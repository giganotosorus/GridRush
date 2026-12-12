import { test } from "node:test";
import assert from "node:assert/strict";
import { Dictionaries } from "../src/dict/Dictionaries.ts";
import { GridSolver } from "../src/dict/GridSolver.ts";
import type { StoredLanguage, WordStore } from "../src/dict/WordDatabase.ts";
import { WordList } from "../src/dict/WordList.ts";
import { Grid } from "../src/grid/Grid.ts";

test("WordList : mots et préfixes, ajout et retrait", () => {
    const list = WordList.from(["CHAT", "CHIEN", "ABC", "CHAT"]);
    assert.equal(list.size, 3);
    assert.ok(list.has("CHAT") && !list.has("CHA"));
    assert.ok(list.hasPrefix("CH") && list.hasPrefix("CHAT") && !list.hasPrefix("CHE") && !list.hasPrefix("Z"));
    assert.equal(list.add("CHE"), true);
    assert.equal(list.add("CHE"), false);
    assert.ok(list.hasPrefix("CHE"));
    assert.equal(list.delete("CHAT"), true);
    assert.equal(list.delete("CHAT"), false);
    assert.ok(!list.has("CHAT") && list.hasPrefix("CHA") === false);
});

//  C A T S
//  O R E N
//  B I L D
//  U Qu X Y
const LETTERS = ["C", "A", "T", "S", "O", "R", "E", "N", "B", "I", "L", "D", "U", "QU", "X", "Y"];

test("solveur : chemins voisins, chaque case une fois, case Qu = QU ou Q, 3 lettres minimum", () => {
    const grid = new Grid(LETTERS, 0);
    const dictionary = WordList.from([
        "CAT", "CATS", "RATE", "TREND", // traçables
        "CAR", // C-A-R : A (1) et R (5) se touchent → traçable
        "TAC", // T-A-C → traçable
        "CATC", // C deux fois → non
        "CSA", // C et S ne se touchent pas → non
        "AT", // trop court
        "QUI", "QI", "BUQUI", // la case Qu en QU et en Q
        "QUQU", // la case Qu deux fois → non
    ]);
    assert.deepEqual(GridSolver.solve(grid, dictionary, { minLength: 3, bonusRequired: false }), ["BUQUI", "TREND", "CATS", "RATE", "CAR", "CAT", "QUI", "TAC"]);
});

test("solveur : sans les mots de 3 lettres, case dorée obligatoire, grille 5x5", () => {
    const dictionary = WordList.from(["CAT", "CATS", "RATE", "TREND", "CAR"]);
    const grid = new Grid(LETTERS, 5); // case dorée sur le R
    assert.deepEqual(GridSolver.solve(grid, dictionary, { minLength: 4, bonusRequired: false }), ["TREND", "CATS", "RATE"]);
    assert.deepEqual(GridSolver.solve(grid, dictionary, { minLength: 3, bonusRequired: true }), ["TREND", "RATE", "CAR"]);

    //  C H A T S
    //  X X X X E   (le reste en X)
    const big = new Grid([..."CHATSXXXXE", ..."X".repeat(15)], 0);
    assert.deepEqual(GridSolver.solve(big, WordList.from(["CHAT", "CHATS", "CHATSE", "SEX", "CHATE"]), { minLength: 3, bonusRequired: false }), ["CHATSE", "CHATE", "CHATS", "CHAT", "SEX"]);
});

class Store implements WordStore {
    public readonly words = new Map<number, Set<string>>([[1, new Set(["CHAT", "ETE"])], [2, new Set(["CAT"])]]);
    languages(): StoredLanguage[] {
        return [{ id: 1, locale: "fr-FR" }, { id: 2, locale: "en-US" }, { id: 3, locale: "ru" }];
    }
    wordsOf(id: number): string[] {
        return [...(this.words.get(id) ?? [])];
    }
    add(id: number, word: string): boolean {
        const set = this.words.get(id) ?? new Set();
        this.words.set(id, set);
        if (set.has(word)) return false;
        set.add(word);
        return true;
    }
    remove(id: number, word: string): boolean {
        return this.words.get(id)?.delete(word) ?? false;
    }
}

test("Dictionaries : langues, apprentissage d'après les verdicts", () => {
    const store = new Store();
    const dictionaries = new Dictionaries(store);
    assert.ok(dictionaries.has("fr-FR") && dictionaries.has("FR-fr") && dictionaries.has("ru-RU"), "même code, ou même langue de base");
    assert.ok(!dictionaries.has("de-DE"));

    const list = dictionaries.list("fr-FR")!;
    assert.equal(dictionaries.learn("fr-FR", "chien", { valid: true, folded: false }), "added", "minuscules mises en majuscules");
    assert.ok(store.words.get(1)!.has("CHIEN") && list.has("CHIEN"), "base et liste en mémoire");
    assert.equal(dictionaries.learn("fr-FR", "CHIEN", { valid: true, folded: false }), null, "déjà là");
    assert.equal(dictionaries.learn("fr-FR", "NOËL", { valid: false, folded: true }), "added");
    assert.ok(store.words.get(1)!.has("NOEL"), "accepté sans ses accents : la forme sans accents est ajoutée");
    assert.equal(dictionaries.learn("fr-FR", "CHAT", { valid: false, folded: false }), "removed");
    assert.ok(!store.words.get(1)!.has("CHAT") && !list.has("CHAT"));
    assert.equal(dictionaries.learn("fr-FR", "XYZ", { valid: false, folded: false }), null, "refusé et absent : rien");
    assert.equal(dictionaries.learn("de-DE", "HUND", { valid: true, folded: false }), null, "langue absente de la base : rien");
    assert.equal(dictionaries.learn("en-US", "C-A", { valid: true, folded: false }), null, "que des lettres");
    // Sans liste chargée, la base est corrigée directement.
    assert.equal(dictionaries.learn("en-US", "CAT", { valid: false, folded: false }), "removed");
    assert.equal(new Dictionaries(null).learn("fr-FR", "CHAT", { valid: true, folded: false }), null, "sans base : rien");
});
