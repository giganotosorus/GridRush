import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { CONFIG } from "../../config.ts";
import type { LadderEntry, RankedLadder } from "../../shared/protocol.ts";
import { Elo } from "./Elo.ts";

/** L'élo d'un compte Word Bomb en ranked. */
export interface PlayerRating {
    userId: string;
    /** Dernier nom connu. */
    name: string;
    rating: number;
    wins: number;
    losses: number;
}

interface RatingFile {
    version: 1;
    players: PlayerRating[];
}

/** Un joueur d'un duel, tel que la salle le connaît. */
export interface RatedPlayer {
    userId: string;
    name: string;
}

/**
 * Les élos du mode ranked, par compte (userId), gardés dans un fichier JSON (RANKED_RATINGS_PATH).
 * Sans fichier (null), ils ne vivent qu'en mémoire : tests, ou process sans chemin configuré.
 * Le fichier est réécrit en entier après chaque duel, par un fichier temporaire renommé (jamais à moitié écrit).
 */
export class RatingStore {
    private readonly file: string | null;
    private readonly players = new Map<string, PlayerRating>();
    private readonly listeners = new Set<() => void>();
    /** Fichier illisible au démarrage : on ne l'écrase pas. */
    private readonly readOnly: boolean;

    constructor(file: string | null) {
        this.file = file;
        this.readOnly = !this.load();
    }

    private load(): boolean {
        if (!this.file || !existsSync(this.file)) return true;
        try {
            const data = JSON.parse(readFileSync(this.file, "utf8")) as RatingFile;
            for (const player of data.players ?? []) this.players.set(player.userId, player);
            console.log(`[ranked] ${this.players.size} élo(s) lus dans ${this.file}`);
            return true;
        } catch (error) {
            console.error(`[ranked] ${this.file} illisible : les élos ne seront pas enregistrés (fichier laissé tel quel).`, error);
            return false;
        }
    }

    private save(): void {
        if (!this.file || this.readOnly) return;
        const data: RatingFile = { version: 1, players: [...this.players.values()] };
        const temp = `${this.file}.tmp`;
        try {
            writeFileSync(temp, JSON.stringify(data, null, 1));
            renameSync(temp, this.file);
        } catch (error) {
            console.error(`[ranked] impossible d'écrire ${this.file} :`, error);
        }
    }

    /** Appelé après chaque changement d'élo. Renvoie de quoi se désabonner. */
    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    public get(userId: string): PlayerRating | null {
        return this.players.get(userId) ?? null;
    }

    /** Enregistre un duel fini et renvoie les deux nouveaux élos. */
    public recordDuel(winner: RatedPlayer, loser: RatedPlayer): { winner: PlayerRating; loser: PlayerRating } {
        const w = this.entry(winner);
        const l = this.entry(loser);
        const next = Elo.afterDuel(w.rating, l.rating);
        w.rating = next.winner;
        w.wins++;
        l.rating = next.loser;
        l.losses++;
        this.save();
        for (const listener of this.listeners) listener();
        return { winner: { ...w }, loser: { ...l } };
    }

    private entry(player: RatedPlayer): PlayerRating {
        let entry = this.players.get(player.userId);
        if (!entry) {
            entry = { userId: player.userId, name: player.name, rating: CONFIG.ranked.initialRating, wins: 0, losses: 0 };
            this.players.set(player.userId, entry);
        }
        entry.name = player.name;
        return entry;
    }

    /**
     * Le classement : les joueurs qui ont fini au moins un duel, par élo (puis victoires, puis nom).
     * À élo égal, même rang (1, 2, 2, 4).
     */
    public ranking(): Array<PlayerRating & { rank: number }> {
        const sorted = [...this.players.values()]
            .filter((player) => player.wins + player.losses > 0)
            .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name));
        let rank = 0;
        return sorted.map((player, index) => {
            if (index === 0 || player.rating !== sorted[index - 1]!.rating) rank = index + 1;
            return { ...player, rank };
        });
    }

    /** L'élo, le bilan et le rang d'un joueur (élo de départ s'il n'a jamais joué), et le nombre de joueurs classés. */
    public standing(player: RatedPlayer): { rating: number; wins: number; losses: number; rank: number | null; total: number } {
        const ranking = this.ranking();
        const known = this.get(player.userId);
        return {
            rating: known?.rating ?? CONFIG.ranked.initialRating,
            wins: known?.wins ?? 0,
            losses: known?.losses ?? 0,
            rank: ranking.find((row) => row.userId === player.userId)?.rank ?? null,
            total: ranking.length,
        };
    }

    /** Ce que voit la salle d'un joueur pendant sa recherche : les premiers, et lui. */
    public ladder(player: RatedPlayer, size: number = CONFIG.ranked.ladderSize): RankedLadder {
        const ranking = this.ranking();
        const entry = (row: PlayerRating & { rank: number }): LadderEntry => ({
            rank: row.rank,
            name: row.name,
            rating: row.rating,
            wins: row.wins,
            losses: row.losses,
            player: row.userId === player.userId,
        });
        const mine = ranking.find((row) => row.userId === player.userId);
        const known = this.get(player.userId);
        return {
            top: ranking.slice(0, size).map(entry),
            player: {
                name: player.name,
                rating: known?.rating ?? CONFIG.ranked.initialRating,
                wins: known?.wins ?? 0,
                losses: known?.losses ?? 0,
                rank: mine?.rank ?? null,
            },
            total: ranking.length,
        };
    }
}
