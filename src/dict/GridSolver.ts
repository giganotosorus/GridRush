import type { Grid } from "../grid/Grid.ts";
import type { GameRules } from "../shared/options.ts";
import { QU_TILE, letterCount } from "../shared/qu.ts";
import type { WordLookup } from "./WordList.ts";

/**
 * Trouve tous les mots d'un dictionnaire qu'on peut tracer sur une grille : cases voisines (diagonales comprises),
 * chacune une fois par mot, avec les règles de la partie (nombre de lettres minimum, case dorée obligatoire). Une case Qu vaut QU ou Q, comme pour les joueurs.
 * Parcours en profondeur, coupé dès qu'aucun mot ne commence par le chemin en cours.
 */
export class GridSolver {
    /** Les mots trouvés, sans doublon, du plus long au plus court puis dans l'ordre alphabétique. */
    public static solve(grid: Grid, dictionary: WordLookup, rules: Pick<GameRules, "minLength" | "bonusRequired">): string[] {
        const found = new Set<string>();
        const neighbors = grid.letters.map((_, cell) => grid.neighbors(cell));
        const used = new Array<boolean>(grid.cells).fill(false);

        const visit = (cell: number, prefix: string): void => {
            used[cell] = true;
            for (const letters of GridSolver.valuesOf(grid.letterAt(cell))) {
                const word = prefix + letters;
                if (!dictionary.hasPrefix(word)) continue;
                const allowed = letterCount(word) >= rules.minLength && (!rules.bonusRequired || used[grid.bonusCell]);
                if (allowed && dictionary.has(word)) found.add(word);
                for (const next of neighbors[cell]!) if (!used[next]) visit(next, word);
            }
            used[cell] = false;
        };
        for (let cell = 0; cell < grid.cells; cell++) visit(cell, "");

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
