import { CONFIG } from "../config.ts";
import { Alphabet } from "../lang/Alphabet.ts";
import type { LetterStats } from "../lang/LetterStats.ts";
import type { GridSize } from "../shared/options.ts";
import { QU_TILE } from "../shared/qu.ts";
import { Random } from "../util/Random.ts";
import { Grid } from "./Grid.ts";

/**
 * Génère des grilles équilibrées pour une langue :
 * - la lettre bonus est tirée dans le quart le plus rare de l'alphabet et n'apparaît qu'une fois ;
 * - les autres cases sont tirées selon la fréquence des lettres (uniformément pour une langue sans dico) ;
 * - dans une langue qui a des U, un Q tiré devient une case « Qu » ;
 * - on retire tant que la grille n'a pas assez ou a trop de voyelles, a trop de fois une même lettre
 *   (limites selon sa taille, CONFIG.grid.bySize), plus d'une case Qu ou une case bonus qui touche moins de 2 voyelles.
 */
export class GridGenerator {
    private readonly stats: LetterStats;
    private readonly random: Random;
    private readonly size: GridSize;
    private readonly rules = CONFIG.grid;
    /** Les Q deviennent des cases Qu. */
    private readonly quTiles: boolean;

    constructor(stats: LetterStats, random: Random = new Random(), size: GridSize = 4) {
        this.stats = stats;
        this.random = random;
        this.size = size;
        this.quTiles = this.rules.quTile && stats.share("U") > 0;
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
        const cells = this.size * this.size;
        const bonusCell = this.random.int(cells);
        const letters: string[] = [];
        for (let cell = 0; cell < cells; cell++) {
            letters.push(this.tile(cell === bonusCell ? bonusLetter : this.stats.draw(this.random, exclude)));
        }
        return new Grid(letters, bonusCell);
    }

    /** Ce qu'affiche la case pour une lettre tirée. */
    private tile(letter: string): string {
        return this.quTiles && letter === "Q" ? QU_TILE : letter;
    }

    /** Vérifie toutes les règles d'équilibre. Publique pour les tests. */
    public isBalanced(grid: Grid): boolean {
        const limits = this.rules.bySize[this.size];
        const vowels = grid.letters.filter((letter) => Alphabet.isVowel(letter)).length;
        if (vowels < limits.minVowels || vowels > limits.maxVowels) return false;

        const counts = new Map<string, number>();
        for (const letter of grid.letters) counts.set(letter, (counts.get(letter) ?? 0) + 1);
        for (const count of counts.values()) if (count > limits.maxSameLetter) return false;

        const bonusVowels = grid.neighbors(grid.bonusCell).filter((cell) => Alphabet.isVowel(grid.letterAt(cell))).length;
        if (bonusVowels < this.rules.bonusMinVowelNeighbors) return false;

        if ((counts.get(QU_TILE) ?? 0) > this.rules.maxQuTiles) return false;
        return true;
    }
}
