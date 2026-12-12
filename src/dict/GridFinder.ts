import { CONFIG } from "../config.ts";
import type { Grid } from "../grid/Grid.ts";
import type { GridGenerator } from "../grid/GridGenerator.ts";
import type { GameRules } from "../shared/options.ts";
import { GridSolver } from "./GridSolver.ts";
import type { WordLookup } from "./WordList.ts";

export interface SolvedGrid {
    grid: Grid;
    /** Les mots possibles sur la grille, avec les règles de la partie. */
    words: string[];
}

/** Tire des grilles jusqu'à en trouver une qui a assez de mots possibles. */
export class GridFinder {
    /**
     * La première grille d'au moins `minWords` mots, ou la plus riche de CONFIG.grid.maxSolveAttempts tirages
     * si aucune n'y arrive (chaque tirage parcourt la grille avec le dictionnaire).
     */
    public static find(generator: GridGenerator, rules: GameRules, dictionary: WordLookup, minWords: number): SolvedGrid {
        let best: SolvedGrid | null = null;
        for (let attempt = 0; attempt < CONFIG.grid.maxSolveAttempts; attempt++) {
            const grid = generator.generate();
            const words = GridSolver.solve(grid, dictionary, rules);
            if (!best || words.length > best.words.length) best = { grid, words };
            if (words.length >= minWords) break;
        }
        return best!;
    }
}
