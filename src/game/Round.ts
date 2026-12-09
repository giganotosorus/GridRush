import { Grid } from "../grid/Grid.ts";
import { MIN_WORD_LENGTH, type FoundWord, type WordResult } from "../shared/protocol.ts";
import { letterCount } from "../shared/qu.ts";
import { PlayerRound } from "./PlayerRound.ts";
import { Scoring } from "./Scoring.ts";

/** Une soumission telle que le serveur Word Bomb nous la remet, déjà jugée par le dictionnaire. */
export interface Submission {
    /** Ce que le client a envoyé : les lettres des cases du chemin (une case Qu en QU ou en Q). */
    typed: string;
    /** Le chemin, non vérifié (vient du client). */
    path: unknown;
    /** Le dictionnaire accepte le mot, tel quel ou sans accents. */
    inDictionary: boolean;
    /** Horloge partagée au moment de la soumission. */
    at: number;
}

export interface Standing {
    sid: string;
    score: number;
    words: FoundWord[];
    scoredAt: number;
}

/** Une manche : une grille et les mots que chaque joueur en lice y a placés. */
export class Round {
    public readonly number: number;
    public readonly grid: Grid;
    private readonly language: string;
    private readonly players = new Map<string, PlayerRound>();
    /** Tous les mots de la grille, si un GridSolver les a donnés. */
    private solutions: ReadonlySet<string> | null = null;
    /** Joueurs qui ont voté pour finir la manche (modes avec vote). */
    private readonly stopVotes = new Set<string>();

    constructor(number: number, grid: Grid, language: string, players: Iterable<PlayerRound | string>) {
        this.number = number;
        this.grid = grid;
        this.language = language;
        for (const player of players) {
            const record = typeof player === "string" ? new PlayerRound(player) : player;
            this.players.set(record.sid, record);
        }
    }

    public has(sid: string): boolean {
        return this.players.has(sid);
    }

    public remove(sid: string): void {
        this.players.delete(sid);
        this.stopVotes.delete(sid);
    }

    /** Joueurs encore dans la manche. */
    public get size(): number {
        return this.players.size;
    }

    // ── Vote pour finir la manche ──

    /** Pose ou retire le vote d'un joueur de la manche. Renvoie false si rien n'a changé. */
    public voteStop(sid: string, stop: boolean): boolean {
        if (!this.players.has(sid) || this.stopVotes.has(sid) === stop) return false;
        if (stop) this.stopVotes.add(sid);
        else this.stopVotes.delete(sid);
        return true;
    }

    public get stopVoters(): string[] {
        return [...this.stopVotes];
    }

    // ── Mots de la grille (quand un GridSolver les connaît) ──

    public setSolutions(words: Iterable<string>): void {
        this.solutions = new Set([...words].map((word) => this.normalize(word)));
    }

    public get knowsSolutions(): boolean {
        return this.solutions !== null;
    }

    /** Mots de la grille placés par au moins un joueur, sur le total. null sans liste. */
    public progress(): { found: number; total: number } | null {
        const solutions = this.solutions;
        if (!solutions) return null;
        const found = this.foundByAnyone();
        let count = 0;
        for (const word of solutions) if (found.has(word)) count++;
        return { found: count, total: solutions.size };
    }

    /** Mots de la grille que personne n'a placés, triés. null sans liste. */
    public missing(): string[] | null {
        const solutions = this.solutions;
        if (!solutions) return null;
        const found = this.foundByAnyone();
        return [...solutions].filter((word) => !found.has(word)).sort((a, b) => a.localeCompare(b, this.language));
    }

    /** Tous les mots de la grille ont été placés (faux sans liste). */
    public allFound(): boolean {
        const progress = this.progress();
        return progress !== null && progress.found === progress.total;
    }

    private foundByAnyone(): Set<string> {
        const found = new Set<string>();
        for (const player of this.players.values()) for (const word of player.words) found.add(word.word);
        return found;
    }

    private normalize(word: string): string {
        return word.normalize("NFC").toLocaleUpperCase(this.language);
    }

    public scoreOf(sid: string): number {
        return this.players.get(sid)?.score ?? 0;
    }

    public wordsOf(sid: string): FoundWord[] {
        return this.players.get(sid)?.words ?? [];
    }

    /** Juge un mot : chemin valide sur la grille, assez long, nouveau pour ce joueur et dans le dictionnaire. */
    public submit(sid: string, submission: Submission): WordResult {
        const path = Round.cleanPath(submission.path);
        const typed = this.normalize(submission.typed);
        const player = this.players.get(sid);
        if (!player) return { ok: false, word: typed, reason: "notPlaying", path };

        const forms = this.grid.formsFromPath(submission.path);
        // Le mot envoyé doit être un de ceux du chemin : sinon le client triche ou est désynchronisé.
        if (forms === null || !forms.includes(typed)) return { ok: false, word: typed, reason: "badPath", path };
        const word = typed;
        const length = letterCount(word);
        if (length < MIN_WORD_LENGTH) return { ok: false, word, reason: "tooShort", path };
        if (player.has(word)) return { ok: false, word, reason: "alreadyFound", path };
        if (!submission.inDictionary) return { ok: false, word, reason: "notAWord", path };

        const bonus = this.grid.usesBonus(path);
        const points = Scoring.pointsFor(length, bonus);
        player.add({ word, points, bonus }, submission.at);
        return { ok: true, word, points, bonus, path };
    }

    /** Classement de la manche, du meilleur au moins bon (à égalité : celui qui a atteint son score le premier). */
    public standings(): Standing[] {
        return [...this.players.values()]
            .map((player) => ({ sid: player.sid, score: player.score, words: player.words, scoredAt: player.scoredAt }))
            .sort((a, b) => b.score - a.score || a.scoredAt - b.scoredAt);
    }

    /** Un chemin renvoyé au client : seulement des index de cases, pour qu'il puisse le dessiner. */
    private static cleanPath(path: unknown): number[] {
        if (!Array.isArray(path)) return [];
        return path.filter((cell): cell is number => Grid.isCell(cell)).slice(0, Grid.CELLS);
    }
}
