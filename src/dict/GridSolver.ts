import { Grid } from "../grid/Grid.ts";
import { MIN_WORD_LENGTH } from "../shared/protocol.ts";
import { QU_TILE, letterCount } from "../shared/qu.ts";
import type { WordLookup } from "./WordList.ts";

/**
 * Trouve tous les mots d'un dictionnaire qu'on peut tracer sur une grille : cases voisines (diagonales comprises),
 * chacune une fois par mot, au moins MIN_WORD_LENGTH lettres. Une case Qu vaut QU ou Q, comme pour les joueurs.
 * Parcours en profondeur, coupé dès qu'aucun mot ne commence par le chemin en cours.
 */
export class GridSolver {
    private static readonly NEIGHBORS: readonly (readonly number[])[] = Array.from({ length: Grid.CELLS }, (_, cell) => Grid.neighbors(cell));

    /** Les mots trouvés, sans doublon, du plus long au plus court puis dans l'ordre alphabétique. */
    public static solve(grid: Grid, dictionary: WordLookup): string[] {
        const found = new Set<string>();
        const used = new Array<boolean>(Grid.CELLS).fill(false);

        const visit = (cell: number, prefix: string): void => {
            used[cell] = true;
            for (const letters of GridSolver.valuesOf(grid.letterAt(cell))) {
                const word = prefix + letters;
                if (!dictionary.hasPrefix(word)) continue;
                if (letterCount(word) >= MIN_WORD_LENGTH && dictionary.has(word)) found.add(word);
                for (const next of GridSolver.NEIGHBORS[cell]!) if (!used[next]) visit(next, word);
            }
            used[cell] = false;
        };
        for (let cell = 0; cell < Grid.CELLS; cell++) visit(cell, "");

        return GridSolver.sort(found);
    }

    /** Du plus long au plus court (en lettres), puis dans l'ordre alphabétique. */
    public static sort(words: Iterable<string>): string[] {
        return [...words].sort((a, b) => letterCount(b) - letterCount(a) || a.localeCompare(b));
    }

    /** Ce que vaut une case. */
    private static valuesOf(tile: string): readonly string[] {
        return tile === QU_TILE ? [QU_TILE, "Q"] : [tile];
    }
}
