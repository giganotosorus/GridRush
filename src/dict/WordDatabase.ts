import Database from "better-sqlite3";

export interface StoredLanguage {
    id: number;
    locale: string;
}

/** Ce dont Dictionaries a besoin d'une base de mots (interface étroite, facile à simuler en test). */
export interface WordStore {
    languages(): StoredLanguage[];
    /** Tous les mots d'une langue. */
    wordsOf(languageId: number): string[];
    /** Ajoute le mot à la langue. Renvoie false s'il y était déjà. */
    add(languageId: number, word: string): boolean;
    /** Retire le mot de la langue. Renvoie false s'il n'y était pas. */
    remove(languageId: number, word: string): boolean;
}

/**
 * La base SQLite de mots (même structure que celle de GigaBot-WB) :
 * words (id, word), lang (id, label, locale), word_lang (lang_id, word_id), word_cat (lang_id, word_id, cat_id).
 * Le fichier vit hors du projet : son chemin vient de WORDS_DB_PATH (voir .env.example).
 */
export class WordDatabase implements WordStore {
    private readonly db: Database.Database;
    private readonly statements: {
        languages: Database.Statement<[], StoredLanguage>;
        wordsOf: Database.Statement<[number], { word: string }>;
        insertWord: Database.Statement<[string]>;
        linkWord: Database.Statement<[number, string]>;
        unlinkWord: Database.Statement<[number, string]>;
        uncategorize: Database.Statement<[number, string]>;
        dropOrphan: Database.Statement<[string]>;
    };
    private readonly addTransaction: (languageId: number, word: string) => boolean;
    private readonly removeTransaction: (languageId: number, word: string) => boolean;

    constructor(file: string) {
        // timeout : attend jusqu'à 5 s qu'un autre process (GigaBot…) relâche la base au lieu d'échouer.
        this.db = new Database(file, { fileMustExist: true, timeout: 5_000 });
        const db = this.db;
        this.statements = {
            languages: db.prepare("SELECT id, locale FROM lang"),
            wordsOf: db.prepare("SELECT w.word AS word FROM words w JOIN word_lang wl ON wl.word_id = w.id WHERE wl.lang_id = ?"),
            insertWord: db.prepare("INSERT OR IGNORE INTO words (word) VALUES (?)"),
            linkWord: db.prepare("INSERT OR IGNORE INTO word_lang (lang_id, word_id) SELECT ?, id FROM words WHERE word = ?"),
            unlinkWord: db.prepare("DELETE FROM word_lang WHERE lang_id = ? AND word_id = (SELECT id FROM words WHERE word = ?)"),
            uncategorize: db.prepare("DELETE FROM word_cat WHERE lang_id = ? AND word_id = (SELECT id FROM words WHERE word = ?)"),
            // Un mot qui n'appartient plus à aucune langue disparaît aussi de words.
            dropOrphan: db.prepare(
                "DELETE FROM words WHERE word = ? AND NOT EXISTS (SELECT 1 FROM word_lang WHERE word_id = words.id) AND NOT EXISTS (SELECT 1 FROM word_cat WHERE word_id = words.id)",
            ),
        };
        this.addTransaction = db.transaction((languageId: number, word: string) => {
            this.statements.insertWord.run(word);
            return this.statements.linkWord.run(languageId, word).changes > 0;
        });
        this.removeTransaction = db.transaction((languageId: number, word: string) => {
            const removed = this.statements.unlinkWord.run(languageId, word).changes > 0;
            this.statements.uncategorize.run(languageId, word);
            this.statements.dropOrphan.run(word);
            return removed;
        });
    }

    public languages(): StoredLanguage[] {
        return this.statements.languages.all();
    }

    public wordsOf(languageId: number): string[] {
        return this.statements.wordsOf.all(languageId).map((row) => row.word);
    }

    public add(languageId: number, word: string): boolean {
        return this.addTransaction(languageId, word);
    }

    public remove(languageId: number, word: string): boolean {
        return this.removeTransaction(languageId, word);
    }

    public close(): void {
        this.db.close();
    }
}
