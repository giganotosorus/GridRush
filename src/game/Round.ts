import type { Grid } from "../grid/Grid.ts";
import type { GameRules } from "../shared/options.ts";
import type { FoundWord, WordResult } from "../shared/protocol.ts";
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
    private readonly rules: GameRules;
    private readonly players = new Map<string, PlayerRound>();

    constructor(number: number, grid: Grid, language: string, players: Iterable<PlayerRound | string>, rules: GameRules) {
        this.number = number;
        this.grid = grid;
        this.language = language;
        this.rules = rules;
        for (const player of players) {
            const record = typeof player === "string" ? new PlayerRound(player) : player;
            this.players.set(record.sid, record);
        }
    }

    public has(sid: string): boolean {
        return this.players.has(sid);
    }

    /** Un joueur entre en pleine manche, sans aucun mot. */
    public enter(sid: string): void {
        this.players.set(sid, new PlayerRound(sid));
    }

    public remove(sid: string): void {
        this.players.delete(sid);
    }

    public scoreOf(sid: string): number {
        return this.players.get(sid)?.score ?? 0;
    }

    public wordsOf(sid: string): FoundWord[] {
        return this.players.get(sid)?.words ?? [];
    }

    /** Juge un mot : chemin valide sur la grille, assez long, par la case dorée si elle est obligatoire, nouveau pour ce joueur et dans le dictionnaire. */
    public submit(sid: string, submission: Submission): WordResult {
        const path = this.cleanPath(submission.path);
        const typed = submission.typed.normalize("NFC").toLocaleUpperCase(this.language);
        const player = this.players.get(sid);
        if (!player) return { ok: false, word: typed, reason: "notPlaying", path };

        const forms = this.grid.formsFromPath(submission.path);
        // Le mot envoyé doit être un de ceux du chemin : sinon le client triche ou est désynchronisé.
        if (forms === null || !forms.includes(typed)) return { ok: false, word: typed, reason: "badPath", path };
        const word = typed;
        const length = letterCount(word);
        if (length < this.rules.minLength) return { ok: false, word, reason: "tooShort", path };
        const throughBonus = this.grid.usesBonus(path);
        if (this.rules.bonusRequired && !throughBonus) return { ok: false, word, reason: "noBonus", path };
        if (player.has(word)) return { ok: false, word, reason: "alreadyFound", path };
        if (!submission.inDictionary) return { ok: false, word, reason: "notAWord", path };

        // Obligatoire, la case dorée ne rapporte rien de plus : tous les mots l'auraient.
        const bonus = throughBonus && !this.rules.bonusRequired;
        const points = Scoring.pointsFor(length, bonus);
        player.add({ word, points, bonus, at: submission.at });
        return { ok: true, word, points, bonus, path };
    }

    /** Classement de la manche, du meilleur au moins bon (à égalité : celui qui a atteint son score le premier). */
    public standings(): Standing[] {
        return [...this.players.values()]
            .map((player) => ({ sid: player.sid, score: player.score, words: player.words, scoredAt: player.scoredAt }))
            .sort((a, b) => b.score - a.score || a.scoredAt - b.scoredAt);
    }

    /** Un chemin renvoyé au client : seulement des index de cases, pour qu'il puisse le dessiner. */
    private cleanPath(path: unknown): number[] {
        if (!Array.isArray(path)) return [];
        return path.filter((cell): cell is number => this.grid.isCell(cell)).slice(0, this.grid.cells);
    }
}
