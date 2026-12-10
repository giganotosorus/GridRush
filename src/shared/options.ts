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
        ],
        default: "classic",
    },
} as const;

export type GameMode = "classic" | "infinite";

export interface GridRushOptions {
    mode: GameMode;
}

/** Le mode choisi, « classique » quand la salle n'envoie rien de reconnaissable (vieux serveur, option inconnue). */
export function modeOf(options: Readonly<Partial<Record<string, unknown>>> | undefined): GameMode {
    return options?.mode === "infinite" ? "infinite" : "classic";
}
