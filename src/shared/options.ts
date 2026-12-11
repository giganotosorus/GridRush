/**
 * Options que l'hôte règle dans les paramètres de la salle (bot.mode({ options }), lues dans game.options / wb.options).
 * Sans dépendance : le process et le client s'en servent tous les deux.
 */
export const MODE_OPTIONS = {
    mode: {
        type: "choice",
        label: { en: "Mode", fr: "Mode" },
        choices: [
            { value: "classic", label: { en: "Classic", fr: "Classique" } },
            { value: "infinite", label: { en: "Infinite", fr: "Infini" } },
            // Ranked : un joueur par salle, apparié avec un joueur d'une autre salle (src/game/ranked/).
            { value: "ranked", label: { en: "Ranked", fr: "Ranked" }, seats: { min: 1, max: 1 } },
        ],
        default: "classic",
    },
} as const;

/**
 * - classic  : manches chronométrées, le dernier sort ; duel en manches gagnées à deux.
 * - infinite : une grille, sans limite de temps, tous les mots à trouver.
 * - ranked   : interne à GridRush (rien à voir avec le ranked de Word Bomb) : chaque joueur, seul dans sa salle,
 *              attend un adversaire d'une autre salle de la même langue, puis duel en manches gagnées sur les mêmes grilles.
 */
export type GameMode = "classic" | "infinite" | "ranked";

export interface GridRushOptions {
    mode: GameMode;
}

/** Le mode choisi, « classique » quand la salle n'envoie rien de reconnaissable (vieux serveur, option inconnue). */
export function modeOf(options: Readonly<Partial<Record<string, unknown>>> | undefined): GameMode {
    return options?.mode === "infinite" || options?.mode === "ranked" ? options.mode : "classic";
}
