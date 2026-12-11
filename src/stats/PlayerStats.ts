import Database from "better-sqlite3";
import type { GameRecord } from "./GameTally.ts";

/** Le bilan d'un compte dans une langue. */
export interface PlayerSummary {
    userId: string;
    /** Dernier nom connu. */
    name: string;
    language: string;
    games: number;
    wins: number;
    /** Mots placés, toutes parties confondues (un mot placé deux fois compte deux fois). */
    words: number;
    /** Mots différents placés. */
    distinctWords: number;
}

/** Un adversaire : un autre compte qui a joué au moins une partie avec le joueur. */
export interface OpponentStats {
    userId: string;
    name: string;
    /** Parties jouées ensemble. */
    games: number;
    /** Parties gagnées par le joueur parmi celles-là. */
    wins: number;
}

export interface PlacedWord {
    word: string;
    count: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
    user_id TEXT PRIMARY KEY,
    name TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS player_languages (
    user_id TEXT NOT NULL,
    language TEXT NOT NULL,
    games INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    words INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, language)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS opponents (
    user_id TEXT NOT NULL,
    language TEXT NOT NULL,
    opponent_id TEXT NOT NULL,
    games INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, language, opponent_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS placed_words (
    user_id TEXT NOT NULL,
    language TEXT NOT NULL,
    word TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, language, word)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS placed_words_by_word ON placed_words (language, word);
`;

/** Les requêtes, préparées une fois. */
function prepare(db: Database.Database) {
    return {
        upsertPlayer: db.prepare<[string, string]>("INSERT INTO players (user_id, name) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET name = excluded.name"),
        addGame: db.prepare<[string, string, number, number]>(
            `INSERT INTO player_languages (user_id, language, games, wins, words) VALUES (?, ?, 1, ?, ?)
             ON CONFLICT (user_id, language) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, words = words + excluded.words`,
        ),
        addOpponent: db.prepare<[string, string, string, number]>(
            `INSERT INTO opponents (user_id, language, opponent_id, games, wins) VALUES (?, ?, ?, 1, ?)
             ON CONFLICT (user_id, language, opponent_id) DO UPDATE SET games = games + 1, wins = wins + excluded.wins`,
        ),
        addWord: db.prepare<[string, string, string, number]>(
            `INSERT INTO placed_words (user_id, language, word, count) VALUES (?, ?, ?, ?)
             ON CONFLICT (user_id, language, word) DO UPDATE SET count = count + excluded.count`,
        ),
        player: db.prepare<[string, string], PlayerSummary>(
            `SELECT p.user_id AS userId, p.name AS name, l.language AS language, l.games AS games, l.wins AS wins, l.words AS words,
                    (SELECT COUNT(*) FROM placed_words w WHERE w.user_id = l.user_id AND w.language = l.language) AS distinctWords
             FROM player_languages l JOIN players p ON p.user_id = l.user_id
             WHERE l.user_id = ? AND l.language = ?`,
        ),
        languages: db.prepare<[string], { language: string }>("SELECT language FROM player_languages WHERE user_id = ? ORDER BY games DESC, language"),
        opponents: db.prepare<[string, string, number], OpponentStats>(
            `SELECT o.opponent_id AS userId, COALESCE(p.name, '?') AS name, o.games AS games, o.wins AS wins
             FROM opponents o LEFT JOIN players p ON p.user_id = o.opponent_id
             WHERE o.user_id = ? AND o.language = ?
             ORDER BY o.games DESC, o.wins DESC, name LIMIT ?`,
        ),
        words: db.prepare<[string, string, number], PlacedWord>(
            "SELECT word, count FROM placed_words WHERE user_id = ? AND language = ? ORDER BY count DESC, word LIMIT ?",
        ),
        wordTotal: db.prepare<[string, string], { total: number | null }>("SELECT SUM(count) AS total FROM placed_words WHERE language = ? AND word = ?"),
    };
}

/**
 * Les statistiques des joueurs, par compte Word Bomb (userId) et par langue, dans une base SQLite à part
 * (STATS_DB_PATH) : parties jouées et gagnées, adversaires, mots placés et combien de fois.
 * Chaque partie finie est enregistrée d'un bloc (transaction). ":memory:" pour les tests.
 */
export class PlayerStats {
    private readonly db: Database.Database;
    private readonly statements: ReturnType<typeof prepare>;
    private readonly recordTransaction: (game: GameRecord) => void;

    constructor(file: string) {
        this.db = new Database(file, { timeout: 5_000 });
        this.db.pragma("journal_mode = WAL");
        this.db.exec(SCHEMA);
        this.statements = prepare(this.db);
        this.recordTransaction = this.db.transaction((game: GameRecord) => this.write(game));
    }

    /** Les langues sont comparées sans casse (fr-FR = fr-fr). */
    private static key(language: string): string {
        return language.toLowerCase();
    }

    /** Enregistre une partie finie. */
    public record(game: GameRecord): void {
        this.recordTransaction(game);
    }

    private write(game: GameRecord): void {
        const language = PlayerStats.key(game.language);
        const s = this.statements;
        for (const player of game.players) {
            let placed = 0;
            for (const count of player.words.values()) placed += count;
            s.upsertPlayer.run(player.userId, player.name);
            s.addGame.run(player.userId, language, player.won ? 1 : 0, placed);
            for (const [word, count] of player.words) s.addWord.run(player.userId, language, word, count);
            for (const other of game.players) {
                if (other.userId !== player.userId) s.addOpponent.run(player.userId, language, other.userId, player.won ? 1 : 0);
            }
        }
    }

    /** Le bilan d'un compte dans une langue, ou null s'il n'y a jamais fini de partie. */
    public player(userId: string, language: string): PlayerSummary | null {
        return this.statements.player.get(userId, PlayerStats.key(language)) ?? null;
    }

    /** Les langues où le compte a joué, de la plus jouée à la moins jouée. */
    public languages(userId: string): string[] {
        return this.statements.languages.all(userId).map((row) => row.language);
    }

    /** Ceux avec qui il a le plus joué dans cette langue. */
    public opponents(userId: string, language: string, limit = 20): OpponentStats[] {
        return this.statements.opponents.all(userId, PlayerStats.key(language), limit);
    }

    /** Ses mots les plus placés dans cette langue. */
    public words(userId: string, language: string, limit = 50): PlacedWord[] {
        return this.statements.words.all(userId, PlayerStats.key(language), limit);
    }

    /** Combien de fois un mot a été placé dans cette langue, tous joueurs confondus. */
    public wordTotal(language: string, word: string): number {
        return this.statements.wordTotal.get(PlayerStats.key(language), word)?.total ?? 0;
    }

    public close(): void {
        this.db.close();
    }
}
