/**
 * Développement : lit .env.dev (pas .env, qui reste à la prod), reconstruit le client à chaque sauvegarde
 * et lance l'application avec bot.mode({ watch: true }), qui renvoie le client aux salles ouvertes après chaque construction.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { buildClient } from "./build-client.ts";

const envFile = path.join(import.meta.dirname, "..", ".env.dev");
if (!existsSync(envFile)) {
    console.error("[dev] .env.dev introuvable : copie .env.dev.exemple en .env.dev et remplis-le (clé d'une application de dev).");
    process.exit(1);
}
process.loadEnvFile(envFile);
// Les élos du dev ne vont jamais dans le fichier de la prod, même si .env.dev ne dit rien.
process.env.RANKED_RATINGS_PATH ||= "data/ranked-ratings.dev.json";
// Pareil pour les statistiques des joueurs.
process.env.STATS_DB_PATH ||= "data/player-stats.dev.db";
console.log(`[dev] configuration : .env.dev (élos ranked : ${process.env.RANKED_RATINGS_PATH}, statistiques : ${process.env.STATS_DB_PATH})`);

await buildClient(true);
process.env.GRIDRUSH_WATCH = "1";
await import("../src/main.ts");
