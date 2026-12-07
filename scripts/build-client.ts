/**
 * Construit le client dans client/dist : client/src/main.ts compilé en un seul main.js,
 * plus les fichiers statiques de client/public. C'est ce dossier que bot.mode envoie aux joueurs.
 *
 * Usage : node scripts/build-client.ts [--watch]
 */
import { context, type BuildOptions } from "esbuild";
import { cpSync, mkdirSync, rmSync, watch } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const clientDir = path.join(root, "client");
const publicDir = path.join(clientDir, "public");
const outDir = path.join(clientDir, "dist");

const options: BuildOptions = {
    entryPoints: [path.join(clientDir, "src", "main.ts")],
    outfile: path.join(outDir, "main.js"),
    bundle: true,
    format: "esm",
    target: "es2022",
    sourcemap: false,
    minify: false,
    legalComments: "none",
    logLevel: "info",
};

function copyPublic(): void {
    cpSync(publicDir, outDir, { recursive: true });
}

/** Construit une fois, ou, avec watch, reconstruit à chaque modification. Résout après la première construction. */
export async function buildClient(watchMode: boolean): Promise<void> {
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    copyPublic();
    const ctx = await context(options);
    if (!watchMode) {
        await ctx.rebuild();
        await ctx.dispose();
        return;
    }
    await ctx.rebuild();
    await ctx.watch();
    watch(publicDir, { recursive: true }, () => {
        copyPublic();
        console.log("[client] fichiers statiques recopiés");
    });
}

if (import.meta.main) await buildClient(process.argv.includes("--watch"));
