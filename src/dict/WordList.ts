/** Ce dont le solveur a besoin d'un dictionnaire. */
export interface WordLookup {
    has(word: string): boolean;
    /** Au moins un mot commence par `prefix`. */
    hasPrefix(prefix: string): boolean;
}

/**
 * Les mots d'une langue, triés (ordre des unités UTF-16, celui de `<` en JavaScript) et sans doublon.
 * Recherche de mot et de préfixe par dichotomie : peu de mémoire, et assez rapide pour parcourir une grille.
 */
export class WordList implements WordLookup {
    private readonly words: string[];

    private constructor(sorted: string[]) {
        this.words = sorted;
    }

    public static from(words: Iterable<string>): WordList {
        const sorted = [...new Set(words)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        return new WordList(sorted);
    }

    public get size(): number {
        return this.words.length;
    }

    public has(word: string): boolean {
        return this.words[this.lowerBound(word)] === word;
    }

    public hasPrefix(prefix: string): boolean {
        return this.words[this.lowerBound(prefix)]?.startsWith(prefix) ?? false;
    }

    /** Ajoute un mot. Renvoie false s'il y était déjà. */
    public add(word: string): boolean {
        const index = this.lowerBound(word);
        if (this.words[index] === word) return false;
        this.words.splice(index, 0, word);
        return true;
    }

    /** Retire un mot. Renvoie false s'il n'y était pas. */
    public delete(word: string): boolean {
        const index = this.lowerBound(word);
        if (this.words[index] !== word) return false;
        this.words.splice(index, 1);
        return true;
    }

    /** Premier index dont le mot n'est pas avant `target`. */
    private lowerBound(target: string): number {
        let low = 0;
        let high = this.words.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (this.words[middle]! < target) low = middle + 1;
            else high = middle;
        }
        return low;
    }
}
