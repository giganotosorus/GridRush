import { WordList } from "./WordList.ts";
import type { StoredLanguage, WordStore } from "./WordDatabase.ts";

/** Ce que la base a appris d'un verdict. */
export type Learned = "added" | "removed" | null;

/**
 * Les dictionnaires de la base de mots, par langue de Word Bomb.
 * - list(language) : les mots d'une langue, chargés une fois puis gardés en mémoire (solveur du mode infini).
 * - learn(language, word, valid) : corrige la base d'après le verdict du serveur Word Bomb, seul juge :
 *   un mot accepté absent est ajouté, un mot refusé présent est retiré.
 * Sans base (store null), rien n'est disponible et rien n'est appris.
 *
 * La liste en mémoire suit ce que ce process écrit ; ce qu'un autre process (GigaBot…) change dans la base
 * n'y apparaît qu'au redémarrage.
 */
export class Dictionaries {
    private readonly store: WordStore | null;
    private readonly languages: StoredLanguage[];
    private readonly lists = new Map<number, WordList>();

    constructor(store: WordStore | null) {
        this.store = store;
        this.languages = store?.languages() ?? [];
        if (store) console.log(`[Dico] base ouverte : ${this.languages.map((language) => language.locale).join(", ")}`);
    }

    public get available(): boolean {
        return this.store !== null;
    }

    /** La base a des mots pour cette langue. */
    public has(language: string): boolean {
        return this.languageId(language) !== null;
    }

    /**
     * Les mots de la langue, ou null si la base ne la connaît pas (ou ne se lit pas).
     * Le premier appel lit la base (synchrone, quelques centaines de ms pour 400 000 mots), les suivants la mémoire.
     */
    public list(language: string): WordList | null {
        const id = this.languageId(language);
        if (id === null || !this.store) return null;
        const cached = this.lists.get(id);
        if (cached) return cached;
        try {
            const started = performance.now();
            const list = WordList.from(this.store.wordsOf(id).map((word) => Dictionaries.normalize(word, language)));
            this.lists.set(id, list);
            console.log(`[Dico] ${language} : ${list.size} mots chargés en ${Math.round(performance.now() - started)} ms`);
            return list;
        } catch (error) {
            console.error(`[Dico] lecture impossible (${language}) :`, error);
            return null;
        }
    }

    /**
     * Corrige la base d'après un verdict du serveur.
     * `valid` : le mot tel quel est dans le dictionnaire du jeu. `folded` : seule sa forme sans accents l'est,
     * c'est donc elle qu'on ajoute (les dictionnaires de la base sont sans accents pour la plupart).
     */
    public learn(language: string, typed: string, verdict: { valid: boolean; folded: boolean }): Learned {
        const id = this.languageId(language);
        const store = this.store;
        if (id === null || !store) return null;
        const word = Dictionaries.normalize(verdict.valid || !verdict.folded ? typed : Dictionaries.fold(typed), language);
        if (!Dictionaries.isWord(word)) return null;
        const list = this.lists.get(id);
        try {
            if (verdict.valid || verdict.folded) {
                if (list?.has(word)) return null;
                list?.add(word);
                if (!store.add(id, word)) return null;
                console.log(`[Dico] ${language} : +${word}`);
                return "added";
            }
            if (list && !list.has(word)) return null;
            list?.delete(word);
            if (!store.remove(id, word)) return null;
            console.log(`[Dico] ${language} : -${word}`);
            return "removed";
        } catch (error) {
            console.error(`[Dico] écriture impossible (${language}, ${word}) :`, error);
            return null;
        }
    }

    /** Majuscules de la langue, forme NFC : la forme sous laquelle les mots sont comparés et rangés. */
    public static normalize(word: string, language: string): string {
        return word.normalize("NFC").toLocaleUpperCase(language);
    }

    /** Sans accents (É → E, Ü → U). Les lettres sans décomposition (Œ, Ø, ß) restent. */
    public static fold(word: string): string {
        return word.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
    }

    /** Uniquement des lettres : ce qu'une grille peut former. */
    private static isWord(word: string): boolean {
        return /^\p{L}+$/u.test(word);
    }

    /**
     * La langue de la base qui correspond à une langue de Word Bomb : même code (sans tenir compte de la casse),
     * sinon même langue de base si une seule correspond (« ru » ↔ « ru-RU »).
     */
    private languageId(language: string): number | null {
        const wanted = language.toLowerCase();
        const exact = this.languages.find((stored) => stored.locale.toLowerCase() === wanted);
        if (exact) return exact.id;
        const base = wanted.split("-")[0];
        const sameBase = this.languages.filter((stored) => stored.locale.toLowerCase().split("-")[0] === base);
        return sameBase.length === 1 ? sameBase[0]!.id : null;
    }
}
