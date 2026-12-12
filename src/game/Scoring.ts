import { BONUS_POINTS } from "../shared/protocol.ts";

/** Barème : points selon le nombre de lettres, +3 si le mot passe par la case bonus (sauf quand elle est obligatoire, voir Round). */
export class Scoring {
    /** Index = nombre de lettres. Au-delà de la dernière entrée, on garde la dernière valeur. */
    private static readonly BY_LENGTH: readonly number[] = [0, 0, 0, 1, 6, 8, 10, 12, 14];

    public static pointsFor(length: number, bonus: boolean): number {
        const table = Scoring.BY_LENGTH;
        const base = table[Math.min(length, table.length - 1)]!;
        return base + (bonus && base > 0 ? BONUS_POINTS : 0);
    }
}
