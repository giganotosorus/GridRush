/** Occurrences de chaque lettre dans le dictionnaire d'une langue. */
export interface LanguageFrequencies {
    /** Nombre de mots du dictionnaire. */
    words: number;
    /** Lettre (majuscule, NFC) → nombre d'occurrences dans tout le dictionnaire. */
    letters: Record<string, number>;
}

/** Contenu de data/letter-frequencies.json, produit par `npm run freq`. */
export interface FrequencyFile {
    generatedAt: string;
    languages: Record<string, LanguageFrequencies>;
}
