import { CONFIG } from "../config.ts";
import type { Random } from "../util/Random.ts";
import { Alphabet } from "./Alphabet.ts";

export interface LetterStatsOptions {
    /**
     * true : les lettres de la grille sont tirées selon leur fréquence (langue avec dico).
     * false : tirage uniforme (langue sans dico, fréquences seulement estimées pour la rareté).
     */
    weighted: boolean;
    source: "dictionary" | "estimate";
}

/**
 * Les lettres jouables d'une langue et leur fréquence.
 * Ne sait rien de la grille : elle sert au tirage et au choix de la lettre bonus.
 */
export class LetterStats {
    public readonly language: string;
    public readonly weighted: boolean;
    public readonly source: LetterStatsOptions["source"];
    /** Lettre → part des occurrences (somme = 1), triée de la plus fréquente à la plus rare. */
    private readonly shares: ReadonlyMap<string, number>;

    private constructor(language: string, shares: Map<string, number>, options: LetterStatsOptions) {
        this.language = language;
        this.shares = shares;
        this.weighted = options.weighted;
        this.source = options.source;
    }

    /**
     * Construit les statistiques à partir d'occurrences brutes.
     * Renvoie null quand la langue n'est pas jouable (alphabet non latin, ou trop peu de lettres).
     */
    public static fromCounts(language: string, counts: Record<string, number>, options: LetterStatsOptions): LetterStats | null {
        let total = 0;
        let latin = 0;
        for (const [char, count] of Object.entries(counts)) {
            if (!Alphabet.isLetter(char) || count <= 0) continue;
            total += count;
            if (Alphabet.isLatin(char)) latin += count;
        }
        if (total === 0 || latin / total < CONFIG.letters.minLatinShare) return null;

        const kept = Object.entries(counts)
            .filter(([char, count]) => Alphabet.isLatin(char) && count / latin >= CONFIG.letters.minShare)
            .sort((a, b) => b[1] - a[1]);
        const keptTotal = kept.reduce((sum, [, count]) => sum + count, 0);
        const shares = new Map(kept.map(([char, count]) => [char, count / keptTotal]));

        // Il faut de quoi remplir une grille équilibrée : des voyelles et des consonnes.
        const vowels = kept.filter(([char]) => Alphabet.isVowel(char)).length;
        if (kept.length < 8 || vowels < 2 || vowels === kept.length) return null;
        return new LetterStats(language, shares, options);
    }

    /** Lettres jouables, de la plus fréquente à la plus rare. */
    public get letters(): string[] {
        return [...this.shares.keys()];
    }

    public share(letter: string): number {
        return this.shares.get(letter) ?? 0;
    }

    /** Le quart (CONFIG.letters.rareFraction) le plus rare de l'alphabet, la plus rare en premier. */
    public rareLetters(): string[] {
        const letters = this.letters.reverse();
        const n = Math.max(1, Math.ceil(letters.length * CONFIG.letters.rareFraction));
        return letters.slice(0, n);
    }

    /** Tire une lettre pour la grille, en ignorant celles de `exclude`. */
    public draw(random: Random, exclude: ReadonlySet<string> = new Set()): string {
        const pool = [...this.shares].filter(([letter]) => !exclude.has(letter));
        if (this.weighted) return random.weighted(pool);
        return random.pick(pool)[0];
    }
}
