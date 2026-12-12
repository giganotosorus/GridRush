import { wordForms } from "../shared/qu.ts";

/** Une grille carrée de lettres et sa case bonus. Immuable. Une case peut porter « QU » (voir shared/qu.ts). */
export class Grid {
    /** Côté de la grille (4 ou 5). */
    public readonly size: number;
    /** Nombre de cases. */
    public readonly cells: number;
    public readonly letters: readonly string[];
    public readonly bonusCell: number;

    constructor(letters: readonly string[], bonusCell: number) {
        this.cells = letters.length;
        this.size = Math.sqrt(letters.length);
        if (this.size !== 4 && this.size !== 5) throw new Error(`Une grille a 16 ou 25 cases, pas ${letters.length}`);
        if (!this.isCell(bonusCell)) throw new Error(`Case bonus hors grille : ${bonusCell}`);
        this.letters = Object.freeze([...letters]);
        this.bonusCell = bonusCell;
    }

    public isCell(index: unknown): index is number {
        return Number.isInteger(index) && (index as number) >= 0 && (index as number) < this.cells;
    }

    /** Deux cases se touchent, diagonales comprises. */
    public adjacent(a: number, b: number): boolean {
        if (a === b) return false;
        const dr = Math.abs(Math.floor(a / this.size) - Math.floor(b / this.size));
        const dc = Math.abs((a % this.size) - (b % this.size));
        return dr <= 1 && dc <= 1;
    }

    /** Les cases qui touchent `index`. */
    public neighbors(index: number): number[] {
        const out: number[] = [];
        for (let other = 0; other < this.cells; other++) if (this.adjacent(index, other)) out.push(other);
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
        if (!Array.isArray(path) || path.length === 0 || path.length > this.cells) return null;
        const seen = new Set<number>();
        const tiles: string[] = [];
        let previous = -1;
        for (const cell of path) {
            if (!this.isCell(cell) || seen.has(cell)) return null;
            if (previous !== -1 && !this.adjacent(previous, cell)) return null;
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
