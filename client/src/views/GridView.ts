import type { GameRules } from "../../../src/shared/options.ts";
import { BONUS_POINTS } from "../../../src/shared/protocol.ts";
import { QU_TILE } from "../../../src/shared/qu.ts";
import { h, svg } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Rayon de la zone qui attrape le doigt, en fraction de la taille d'une case : laisse passer les diagonales. */
const HIT_RADIUS = 0.42;
const FLASH_MS = 450;

export interface GridViewEvents {
    /** La sélection change pendant le glisser. */
    onSelect(word: string, path: readonly number[]): void;
    /** Le joueur relâche avec une sélection d'au moins une case. */
    onRelease(word: string, path: number[]): void;
}

/**
 * La grille, 4x4 ou 5x5 selon les règles. Le joueur glisse (souris ou doigt) de case voisine en case voisine ;
 * revenir sur l'avant-dernière case annule la dernière.
 */
export class GridView extends Component<HTMLDivElement> {
    private readonly board: HTMLDivElement;
    private cells: HTMLDivElement[] = [];
    /** Côté de la grille, 0 tant qu'elle n'est pas construite. */
    private size = 0;
    private readonly line: SVGPolylineElement;
    private readonly overlay: SVGSVGElement;
    private readonly events: GridViewEvents;

    private letters: readonly string[] = [];
    private bonusCell = -1;
    private bonusRequired = false;
    private enabled = false;
    private path: number[] = [];
    private pointerId: number | null = null;
    private rects: DOMRect[] = [];
    private boardRect: DOMRect | null = null;

    constructor(events: GridViewEvents) {
        super(h("div", { class: "grid-view" }));
        this.events = events;
        this.board = h("div", { class: "board hidden-grid" });
        this.overlay = svg("svg", { class: "trace" });
        this.line = svg("polyline", { class: "trace-line" });
        this.overlay.append(this.line);
        this.board.append(this.overlay);
        this.resize(4);
        this.el.append(this.board);

        this.board.addEventListener("pointerdown", (e) => this.onDown(e));
        this.board.addEventListener("pointermove", (e) => this.onMove(e));
        this.board.addEventListener("pointerup", (e) => this.onUp(e));
        this.board.addEventListener("pointercancel", () => this.cancel());
        this.board.addEventListener("lostpointercapture", () => this.cancel());
        this.board.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    /** Affiche une grille (vide : cases cachées). Ne refait rien si elle n'a pas changé. */
    public setGrid(letters: readonly string[], bonusCell: number, rules: GameRules): void {
        const same = rules.gridSize === this.size && rules.bonusRequired === this.bonusRequired && bonusCell === this.bonusCell;
        if (same && letters.join() === this.letters.join()) return;
        this.cancel();
        this.letters = [...letters];
        this.bonusCell = bonusCell;
        this.bonusRequired = rules.bonusRequired;
        if (rules.gridSize !== this.size) this.resize(rules.gridSize);
        const hidden = letters.length !== this.cells.length;
        this.board.classList.toggle("hidden-grid", hidden);
        this.cells.forEach((cell, i) => {
            const tile = hidden ? "" : (letters[i] ?? "");
            cell.querySelector(".letter")!.textContent = tile === QU_TILE ? "Qu" : tile;
            cell.classList.toggle("digraph", tile.length > 1);
            const isBonus = !hidden && i === bonusCell;
            cell.classList.toggle("bonus", isBonus);
            cell.dataset["badge"] = isBonus && !rules.bonusRequired ? `+${BONUS_POINTS}` : "";
        });
    }

    /** Refait les cases pour une grille de ce côté. */
    private resize(size: number): void {
        this.size = size;
        this.cells = Array.from({ length: size * size }, () => h("div", { class: "cell" }, h("span", { class: "letter" })));
        this.rects = [];
        this.board.style.setProperty("--size", String(size));
        this.board.replaceChildren(...this.cells, this.overlay);
    }

    public setEnabled(enabled: boolean): void {
        if (this.enabled === enabled) return;
        this.enabled = enabled;
        this.board.classList.toggle("disabled", !enabled);
        if (!enabled) this.cancel();
    }

    /** Fait clignoter un chemin après la réponse du serveur. */
    public flash(path: readonly number[], ok: boolean): void {
        const name = ok ? "flash-ok" : "flash-ko";
        for (const index of path) {
            const cell = this.cells[index];
            if (!cell) continue;
            cell.classList.remove("flash-ok", "flash-ko");
            void cell.offsetWidth; // relance l'animation
            cell.classList.add(name);
            setTimeout(() => cell.classList.remove(name), FLASH_MS);
        }
    }

    // ───────────── Glisser ─────────────

    private onDown(e: PointerEvent): void {
        if (!this.enabled || this.pointerId !== null || e.button > 0) return;
        this.measure();
        const cell = this.cellAt(e.clientX, e.clientY, 0.5);
        if (cell === null) return;
        e.preventDefault();
        this.pointerId = e.pointerId;
        this.board.setPointerCapture(e.pointerId);
        this.path = [cell];
        this.update();
    }

    private onMove(e: PointerEvent): void {
        if (e.pointerId !== this.pointerId) return;
        // Les mouvements rapides arrivent groupés : on les rejoue tous pour ne sauter aucune case.
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const point of events.length > 0 ? events : [e]) this.extend(point.clientX, point.clientY);
    }

    private extend(x: number, y: number): void {
        const cell = this.cellAt(x, y, HIT_RADIUS);
        if (cell === null) return;
        const path = this.path;
        const last = path[path.length - 1]!;
        if (cell === last) return;
        if (cell === path[path.length - 2]) {
            path.pop();
        } else if (!path.includes(cell) && this.adjacent(last, cell)) {
            path.push(cell);
        } else {
            return;
        }
        this.update();
    }

    private onUp(e: PointerEvent): void {
        if (e.pointerId !== this.pointerId) return;
        const path = this.path;
        const word = this.wordOf(path);
        this.reset();
        if (path.length > 0) this.events.onRelease(word, path);
    }

    private cancel(): void {
        if (this.pointerId === null && this.path.length === 0) return;
        this.reset();
        this.events.onSelect("", []);
    }

    private reset(): void {
        if (this.pointerId !== null && this.board.hasPointerCapture(this.pointerId)) this.board.releasePointerCapture(this.pointerId);
        this.pointerId = null;
        this.path = [];
        this.draw();
    }

    private update(): void {
        this.draw();
        this.events.onSelect(this.wordOf(this.path), this.path);
    }

    // ───────────── Géométrie et dessin ─────────────

    private measure(): void {
        this.boardRect = this.board.getBoundingClientRect();
        this.rects = this.cells.map((cell) => cell.getBoundingClientRect());
    }

    /** La case dont le centre est à moins de `radius` × sa taille du point, ou null. */
    private cellAt(x: number, y: number, radius: number): number | null {
        for (let i = 0; i < this.rects.length; i++) {
            const rect = this.rects[i]!;
            const dx = x - (rect.left + rect.width / 2);
            const dy = y - (rect.top + rect.height / 2);
            const r = rect.width * radius;
            if (dx * dx + dy * dy <= r * r) return i;
        }
        return null;
    }

    private draw(): void {
        const selected = new Set(this.path);
        this.cells.forEach((cell, i) => {
            cell.classList.toggle("selected", selected.has(i));
            cell.classList.toggle("head", i === this.path[this.path.length - 1]);
        });
        const board = this.boardRect;
        if (!board || this.path.length < 2) {
            this.line.setAttribute("points", "");
            return;
        }
        this.overlay.setAttribute("viewBox", `0 0 ${board.width} ${board.height}`);
        const points = this.path.map((i) => {
            const rect = this.rects[i]!;
            return `${rect.left - board.left + rect.width / 2},${rect.top - board.top + rect.height / 2}`;
        });
        this.line.setAttribute("points", points.join(" "));
    }

    private wordOf(path: readonly number[]): string {
        return path.map((i) => this.letters[i] ?? "").join("");
    }

    private adjacent(a: number, b: number): boolean {
        const dr = Math.abs(Math.floor(a / this.size) - Math.floor(b / this.size));
        const dc = Math.abs((a % this.size) - (b % this.size));
        return a !== b && dr <= 1 && dc <= 1;
    }
}
