import { GRID_SIZE } from "../shared/protocol.ts";
import { wordForms } from "../shared/qu.ts";

/** Une grille carrée de lettres et sa case bonus. Immuable. Une case peut porter « QU » (voir shared/qu.ts). */
export class Grid {
    public static readonly SIZE = GRID_SIZE;
    public static readonly CELLS = GRID_SIZE * GRID_SIZE;

    public readonly letters: readonly string[];
    public readonly bonusCell: number;

    constructor(letters: readonly string[], bonusCell: number) {
        if (letters.length !== Grid.CELLS) throw new Error(`Une grille a ${Grid.CELLS} cases, pas ${letters.length}`);
        if (!Grid.isCell(bonusCell)) throw new Error(`Case bonus hors grille : ${bonusCell}`);
        this.letters = Object.freeze([...letters]);
        this.bonusCell = bonusCell;
    }

    public static isCell(index: unknown): index is number {
        return Number.isInteger(index) && (index as number) >= 0 && (index as number) < Grid.CELLS;
    }

    /** Deux cases se touchent, diagonales comprises. */
    public static adjacent(a: number, b: number): boolean {
        if (a === b) return false;
        const dr = Math.abs(Math.floor(a / Grid.SIZE) - Math.floor(b / Grid.SIZE));
        const dc = Math.abs((a % Grid.SIZE) - (b % Grid.SIZE));
        return dr <= 1 && dc <= 1;
    }

    /** Les cases qui touchent `index`. */
    public static neighbors(index: number): number[] {
        const out: number[] = [];
        for (let other = 0; other < Grid.CELLS; other++) if (Grid.adjacent(index, other)) out.push(other);
        return out;
    }

    public letterAt(index: number): string {
        return this.letters[index]!;
    }

    /**
     * Le mot formé par un chemin, ou null si le chemin n'est pas valide :
     * des index de cases, chacun utilisé une fois, chaque case touchant la précédente.
     * `path` vient du client : il n'est pas typé.
     */
    public wordFromPath(path: unknown): string | null {
        return this.tilesFromPath(path)?.join("") ?? null;
    }

    /** Les mots que le chemin peut former (une case Qu vaut QU ou Q), ou null si le chemin n'est pas valide. */
    public formsFromPath(path: unknown): string[] | null {
        const tiles = this.tilesFromPath(path);
        return tiles && wordForms(tiles);
    }

    private tilesFromPath(path: unknown): string[] | null {
        if (!Array.isArray(path) || path.length === 0 || path.length > Grid.CELLS) return null;
        const seen = new Set<number>();
        const tiles: string[] = [];
        let previous = -1;
        for (const cell of path) {
            if (!Grid.isCell(cell) || seen.has(cell)) return null;
            if (previous !== -1 && !Grid.adjacent(previous, cell)) return null;
            seen.add(cell);
            tiles.push(this.letters[cell]!);
            previous = cell;
        }
        return tiles;
    }

    public usesBonus(path: readonly number[]): boolean {
        return path.includes(this.bonusCell);
    }
}
