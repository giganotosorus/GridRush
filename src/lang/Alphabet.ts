/** Règles sur les caractères, communes à toutes les langues latines. */
export class Alphabet {
    private static readonly LATIN = /^\p{Script=Latin}$/u;
    private static readonly LETTER = /^\p{L}$/u;
    private static readonly VOWEL_BASES = new Set(["A", "E", "I", "O", "U"]);
    private static readonly VOWEL_LIGATURES = new Set(["Æ", "Ø", "Œ", "Ə"]);

    public static isLetter(char: string): boolean {
        return Alphabet.LETTER.test(char);
    }

    public static isLatin(char: string): boolean {
        return Alphabet.LATIN.test(char);
    }

    /** Voyelle, accents compris (É, Ü, Å, İ…). Le Y n'en est pas une ici. */
    public static isVowel(char: string): boolean {
        if (Alphabet.VOWEL_LIGATURES.has(char)) return true;
        const base = char.normalize("NFD")[0]?.toUpperCase() ?? "";
        return Alphabet.VOWEL_BASES.has(base);
    }
}
