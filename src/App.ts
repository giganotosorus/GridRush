import path from "node:path";
import { WordBomb, WordBombError } from "@wordbombio/sdk";
import { CONFIG } from "./config.ts";
import { Dictionaries } from "./dict/Dictionaries.ts";
import { WordDatabase } from "./dict/WordDatabase.ts";
import { GridRushGame } from "./game/GridRushGame.ts";
import { RankedQueue, systemScheduler } from "./game/ranked/RankedQueue.ts";
import { RatingStore } from "./game/ranked/RatingStore.ts";
import { LetterStatsProvider } from "./lang/LetterStatsProvider.ts";
import { PlayerStats } from "./stats/PlayerStats.ts";
import { MODE_OPTIONS } from "./shared/options.ts";
import type { GridRushState, GridRushView } from "./shared/protocol.ts";

export interface AppOptions {
    /** Renvoie le client aux joueurs à chaque modification de client/dist (développement). */
    watchClient: boolean;
}

/** Connecte l'application Word Bomb et lui fait héberger GridRush dans toutes les salles qui la choisissent. */
export class GridRushApp {
    private static readonly ROOT = path.join(import.meta.dirname, "..");
    private static readonly CLIENT_DIR = path.join(GridRushApp.ROOT, "client", "dist");

    private readonly bot: WordBomb;
    private readonly letters: LetterStatsProvider;
    private readonly database: WordDatabase | null;
    private readonly dictionaries: Dictionaries;
    /** Statistiques des joueurs, communes à toutes les salles (null : pas enregistrées). */
    private readonly playerStats = GridRushApp.openPlayerStats();
    /** Une file ranked pour toutes les salles : c'est elle qui apparie des joueurs de salles différentes. */
    private readonly rankedQueue = new RankedQueue(systemScheduler, {
        sameAccount: process.env.GRIDRUSH_RANKED_SAME_ACCOUNT === "1",
        rematch: process.env.GRIDRUSH_RANKED_REMATCH === "1",
        ratings: new RatingStore(path.resolve(GridRushApp.ROOT, process.env.RANKED_RATINGS_PATH?.trim() || "data/ranked-ratings.json")),
        playerStats: this.playerStats,
    });

    private constructor(bot: WordBomb) {
        this.bot = bot;
        this.database = GridRushApp.openDatabase();
        this.dictionaries = new Dictionaries(this.database);
        this.letters = new LetterStatsProvider(
            bot.words,
            path.join(GridRushApp.ROOT, "data", "letter-frequencies.json"),
            path.join(GridRushApp.ROOT, "data", "estimated-frequencies.json"),
        );
    }

    /**
     * La base de mots, hors du projet : WORDS_DB_PATH dans .env (chemin absolu, ou relatif à la racine du projet).
     * Sans elle, le mode classique marche toujours, mais pas le mode infini, et la base n'apprend rien.
     */
    private static openDatabase(): WordDatabase | null {
        const configured = process.env.WORDS_DB_PATH?.trim();
        if (!configured) {
            console.warn("[Dico] WORDS_DB_PATH absent de .env : mode infini indisponible.");
            return null;
        }
        const file = path.resolve(GridRushApp.ROOT, configured);
        try {
            return new WordDatabase(file);
        } catch (error) {
            console.error(`[Dico] impossible d'ouvrir ${file} : mode infini indisponible.`, error);
            return null;
        }
    }

    /** La base des statistiques des joueurs : STATS_DB_PATH (par défaut data/player-stats.db), créée au besoin. */
    private static openPlayerStats(): PlayerStats | null {
        const file = path.resolve(GridRushApp.ROOT, process.env.STATS_DB_PATH?.trim() || "data/player-stats.db");
        try {
            const stats = new PlayerStats(file);
            console.log(`[Stats] statistiques des joueurs dans ${file}`);
            return stats;
        } catch (error) {
            console.error(`[Stats] impossible d'ouvrir ${file} : les statistiques ne seront pas enregistrées.`, error);
            return null;
        }
    }

    public static async start(options: AppOptions): Promise<GridRushApp> {
        const key = process.env.WORDBOMB_KEY ?? process.env.WORDBOMB_APP_TOKEN;
        if (!key) throw new Error("Clé manquante : mets WORDBOMB_KEY (ou WORDBOMB_APP_TOKEN) dans .env");

        const bot = await WordBomb.connect({ key });
        const app = new GridRushApp(bot);
        app.listen(options);
        return app;
    }

    private listen(options: AppOptions): void {
        const bot = this.bot;
        console.log(`[GridRush] connecté en tant que ${bot.me.name}`);
        if (process.env.GRIDRUSH_RANKED_SAME_ACCOUNT === "1") console.warn("[GridRush] ranked : un compte peut s'affronter lui-même (GRIDRUSH_RANKED_SAME_ACCOUNT=1, réservé au dev).");
        if (process.env.GRIDRUSH_RANKED_REMATCH === "1") console.warn("[GridRush] ranked : deux duels de suite contre le même compte autorisés (GRIDRUSH_RANKED_REMATCH=1, réservé au dev).");
        if (!bot.capabilities.mode) {
            console.warn("[GridRush] Game mode est désactivé : active-le dans l'onglet Applications de wordbomb.io/bots.");
        }

        bot.on("capabilities", (capabilities) => console.log("[GridRush] capacités :", capabilities));
        bot.on("error", (error) => {
            const code = error instanceof WordBombError ? error.code : error.name;
            console.error(`[GridRush] ${code} : ${error.message}`);
        });

        bot.mode<GridRushState, GridRushView, typeof MODE_OPTIONS>(
            { client: GridRushApp.CLIENT_DIR, watch: options.watchClient, syncMs: CONFIG.syncMs, options: MODE_OPTIONS },
            (game) => {
                new GridRushGame(game, this.letters, this.dictionaries, this.rankedQueue, this.playerStats);
            },
        );
    }

    public async stop(): Promise<void> {
        await this.bot.close();
        this.database?.close();
        this.playerStats?.close();
    }
}
