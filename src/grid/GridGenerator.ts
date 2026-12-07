import { CONFIG } from "../config.ts";
import { Alphabet } from "../lang/Alphabet.ts";
import type { LetterStats } from "../lang/LetterStats.ts";
import { Random } from "../util/Random.ts";
import { Grid } from "./Grid.ts";

/**
 * Génère des grilles équilibrées pour une langue :
 * - la lettre bonus est tirée dans le quart le plus rare de l'alphabet et n'apparaît qu'une fois ;
 * - les 15 autres cases sont tirées selon la fréquence des lettres (uniformément pour une langue sans dico) ;
 * - on retire tant que la grille n'a pas entre 4 et 8 voyelles, a plus de 3 fois une même lettre,
 *   a un Q sans U à côté ou une case bonus qui touche moins de 2 voyelles.
 */
export class GridGenerator {
    private readonly stats: LetterStats;
    private readonly random: Random;
    private readonly rules = CONFIG.grid;

    constructor(stats: LetterStats, random: Random = new Random()) {
        this.stats = stats;
        this.random = random;
    }

    public generate(): Grid {
        const bonusLetter = this.random.pick(this.stats.rareLetters());
        let grid = this.roll(bonusLetter);
        for (let attempt = 1; attempt < this.rules.maxAttempts && !this.isBalanced(grid); attempt++) {
            grid = this.roll(bonusLetter);
        }
        return grid;
    }

    private roll(bonusLetter: string): Grid {
        const exclude = new Set([bonusLetter]);
        const bonusCell = this.random.int(Grid.CELLS);
        const letters: string[] = [];
        for (let cell = 0; cell < Grid.CELLS; cell++) {
            letters.push(cell === bonusCell ? bonusLetter : this.stats.draw(this.random, exclude));
        }
        return new Grid(letters, bonusCell);
    }

    /** Vérifie toutes les règles d'équilibre. Publique pour les tests. */
    public isBalanced(grid: Grid): boolean {
        const vowels = grid.letters.filter((letter) => Alphabet.isVowel(letter)).length;
        if (vowels < this.rules.minVowels || vowels > this.rules.maxVowels) return false;

        const counts = new Map<string, number>();
        for (const letter of grid.letters) counts.set(letter, (counts.get(letter) ?? 0) + 1);
        for (const count of counts.values()) if (count > this.rules.maxSameLetter) return false;

        const bonusVowels = Grid.neighbors(grid.bonusCell).filter((cell) => Alphabet.isVowel(grid.letterAt(cell))).length;
        if (bonusVowels < this.rules.bonusMinVowelNeighbors) return false;

        if (this.rules.qNeedsU && this.stats.share("U") > 0) {
            for (let cell = 0; cell < Grid.CELLS; cell++) {
                if (grid.letterAt(cell) !== "Q") continue;
                if (!Grid.neighbors(cell).some((other) => grid.letterAt(other) === "U")) return false;
            }
        }
        return true;
    }
}
