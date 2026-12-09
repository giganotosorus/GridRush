import path from "node:path";
import { WordBomb, WordBombError } from "@wordbombio/sdk";
import { CONFIG } from "./config.ts";
import { GridRushGame } from "./game/GridRushGame.ts";
import { LetterStatsProvider } from "./lang/LetterStatsProvider.ts";
import { GAME_OPTIONS, type GameOptions } from "./modes/index.ts";
import type { GridRushState, GridRushView } from "./shared/protocol.ts";
import { NoGridSolver, type GridSolver } from "./words/GridSolver.ts";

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
    /** Les mots de chaque grille, pour les modes qui en ont besoin. Pas encore de liste : remplacer ici. */
    private readonly solver: GridSolver = new NoGridSolver();

    private constructor(bot: WordBomb) {
        this.bot = bot;
        this.letters = new LetterStatsProvider(
            bot.words,
            path.join(GridRushApp.ROOT, "data", "letter-frequencies.json"),
            path.join(GridRushApp.ROOT, "data", "estimated-frequencies.json"),
        );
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
        if (!bot.capabilities.mode) {
            console.warn("[GridRush] Game mode est désactivé : active-le dans l'onglet Applications de wordbomb.io/bots.");
        }

        bot.on("capabilities", (capabilities) => console.log("[GridRush] capacités :", capabilities));
        bot.on("error", (error) => {
            const code = error instanceof WordBombError ? error.code : error.name;
            console.error(`[GridRush] ${code} : ${error.message}`);
        });

        bot.mode<GridRushState, GridRushView, GameOptions>(
            { client: GridRushApp.CLIENT_DIR, watch: options.watchClient, syncMs: CONFIG.syncMs, options: GAME_OPTIONS },
            (game) => {
                new GridRushGame(game, this.letters, this.solver);
            },
        );
    }

    public async stop(): Promise<void> {
        await this.bot.close();
    }
}
