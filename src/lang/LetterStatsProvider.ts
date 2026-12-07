import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import type { FrequencyFile } from "./frequency.types.ts";
import { LetterStats } from "./LetterStats.ts";

/** Ce dont le fournisseur a besoin de bot.words (interface étroite, facile à simuler en test). */
export interface WordsApi {
    info(language: string): Promise<{ letters: string[] }>;
    count(pattern: string, query: { language: string }): Promise<number>;
}

/**
 * Donne les statistiques de lettres d'une langue :
 * - langue présente dans data/letter-frequencies.json (dico de GigaBot-WB) : fréquences réelles, tirage pondéré ;
 * - sinon : lettres de bot.words.info, tirage uniforme, rareté estimée par bot.words.count
 *   (une fois par langue, gardée dans data/estimated-frequencies.json).
 * null : la langue n'est pas jouable.
 */
export class LetterStatsProvider {
    private readonly dictionary: FrequencyFile;
    private readonly estimates: FrequencyFile;
    private readonly cache = new Map<string, Promise<LetterStats | null>>();
    private readonly words: WordsApi;
    private readonly estimatesPath: string;

    constructor(words: WordsApi, dictionaryPath: string, estimatesPath: string) {
        this.words = words;
        this.estimatesPath = estimatesPath;
        this.dictionary = LetterStatsProvider.read(dictionaryPath);
        this.estimates = LetterStatsProvider.read(estimatesPath);
        const languages = Object.keys(this.dictionary.languages);
        console.log(`[Letters] fréquences de dico pour ${languages.length} langues : ${languages.join(", ")}`);
    }

    private static read(file: string): FrequencyFile {
        if (!existsSync(file)) return { generatedAt: "", languages: {} };
        return JSON.parse(readFileSync(file, "utf8")) as FrequencyFile;
    }

    /** Les appels simultanés pour une même langue partagent le même calcul ; un échec n'est pas gardé. */
    public get(language: string): Promise<LetterStats | null> {
        let pending = this.cache.get(language);
        if (!pending) {
            pending = this.load(language);
            pending.catch(() => this.cache.delete(language));
            this.cache.set(language, pending);
        }
        return pending;
    }

    private async load(language: string): Promise<LetterStats | null> {
        const fromDictionary = LetterStatsProvider.lookup(this.dictionary, language);
        if (fromDictionary) {
            return LetterStats.fromCounts(language, fromDictionary, { weighted: true, source: "dictionary" });
        }
        const counts = LetterStatsProvider.lookup(this.estimates, language) ?? (await this.estimate(language));
        return LetterStats.fromCounts(language, counts, { weighted: false, source: "estimate" });
    }

    private static lookup(file: FrequencyFile, language: string): Record<string, number> | null {
        const wanted = language.toLowerCase();
        for (const [locale, entry] of Object.entries(file.languages)) {
            if (locale.toLowerCase() === wanted) return entry.letters;
        }
        return null;
    }

    /** Nombre de mots contenant chaque lettre, via l'API Words. */
    private async estimate(language: string): Promise<Record<string, number>> {
        const info = await this.words.info(language);
        const letters = [...new Set(info.letters.map((letter) => letter.normalize("NFC").toLocaleUpperCase(language)))];
        console.log(`[Letters] ${language} : pas de dico, estimation de la rareté de ${letters.length} lettres via l'API`);
        const counts: Record<string, number> = {};
        for (const letter of letters) {
            counts[letter] = await this.words.count(letter, { language });
        }
        this.estimates.languages[language] = { words: 0, letters: counts };
        this.estimates.generatedAt = new Date().toISOString();
        await writeFile(this.estimatesPath, JSON.stringify(this.estimates, null, 1) + "\n").catch((error: unknown) => {
            console.error(`[Letters] impossible d'enregistrer ${this.estimatesPath}`, error);
        });
        return counts;
    }
}
