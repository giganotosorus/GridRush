/**
 * Compte, une seule fois, les occurrences de chaque lettre dans chaque dictionnaire
 * de la base de GigaBot-WB, et les écrit dans data/letter-frequencies.json.
 *
 * Usage : npm run freq [-- <chemin vers app.db>]
 * Par défaut : ../GigaBot-WB/db/app.db
 */
import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";
import path from "node:path";
import type { FrequencyFile, LanguageFrequencies } from "../src/lang/frequency.types.ts";

const root = path.join(import.meta.dirname, "..");
const dbPath = path.resolve(process.argv[2] ?? path.join(root, "..", "GigaBot-WB", "db", "app.db"));
const outPath = path.join(root, "data", "letter-frequencies.json");

const LETTER = /\p{L}/u;

const db = new DatabaseSync(dbPath, { readOnly: true });

const languages = db.prepare("SELECT id, locale FROM languages ORDER BY locale").all() as Array<{ id: number; locale: string }>;
const words = db.prepare(
    "SELECT w.word AS word FROM words w JOIN word_languages wl ON wl.word_id = w.id WHERE wl.language_id = ?",
);

const out: FrequencyFile = { generatedAt: new Date().toISOString(), languages: {} };

for (const { id, locale } of languages) {
    const started = performance.now();
    const letters: Record<string, number> = {};
    let count = 0;
    for (const row of words.iterate(id) as Iterable<{ word: string }>) {
        count++;
        for (const char of row.word.normalize("NFC").toLocaleUpperCase(locale)) {
            if (LETTER.test(char)) letters[char] = (letters[char] ?? 0) + 1;
        }
    }
    if (count === 0) {
        console.log(`[freq] ${locale} : aucun mot, ignorée`);
        continue;
    }
    const sorted = Object.fromEntries(Object.entries(letters).sort((a, b) => b[1] - a[1]));
    const entry: LanguageFrequencies = { words: count, letters: sorted };
    out.languages[locale] = entry;
    console.log(`[freq] ${locale} : ${count} mots, ${Object.keys(sorted).length} lettres (${(performance.now() - started).toFixed(0)} ms)`);
}

db.close();
writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
console.log(`[freq] écrit dans ${path.relative(root, outPath)}`);
