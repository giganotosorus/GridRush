import { BONUS_POINTS, MIN_WORD_LENGTH } from "../shared/protocol.ts";

/** Barème : points selon le nombre de lettres, +3 si le mot passe par la case bonus. */
export class Scoring {
    /** Index = nombre de lettres. Au-delà de la dernière entrée, on garde la dernière valeur. */
    private static readonly BY_LENGTH: readonly number[] = [0, 0, 0, 1, 6, 8, 10, 12, 14];

    public static pointsFor(length: number, bonus: boolean): number {
        if (length < MIN_WORD_LENGTH) return 0;
        const table = Scoring.BY_LENGTH;
        const base = table[Math.min(length, table.length - 1)]!;
        return base + (bonus ? BONUS_POINTS : 0);
    }
}
