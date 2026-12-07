/**
 * Développement : reconstruit le client à chaque sauvegarde et lance l'application avec
 * bot.mode({ watch: true }), qui renvoie le client aux salles ouvertes après chaque construction.
 */
import { buildClient } from "./build-client.ts";

await buildClient(true);
process.env.GRIDRUSH_WATCH = "1";
await import("../src/main.ts");
