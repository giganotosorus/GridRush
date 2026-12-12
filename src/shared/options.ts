/**
 * Options que l'hôte règle dans les paramètres de la salle (bot.mode({ options }), lues dans game.options / wb.options),
 * et les règles de partie qui en découlent.
 * Sans dépendance : le process et le client s'en servent tous les deux.
 *
 * Le SDK montre toutes les options dans tous les modes : le ranked ignore celles qui ne le concernent pas (voir rulesOf).
 */
export const MODE_OPTIONS = {
    mode: {
        type: "choice",
        label: { en: "Mode", fr: "Mode" },
        choices: [
            { value: "classic", label: { en: "Classic", fr: "Classique" } },
            { value: "classic5x5", label: { en: "5x5", fr: "5x5" } },
            { value: "infinite", label: { en: "Infinite", fr: "Infini" } },
            // Ranked : un joueur par salle, apparié avec un joueur d'une autre salle (src/game/ranked/).
            { value: "ranked", label: { en: "Ranked", fr: "Ranked" }, seats: { min: 1, max: 1 } },
        ],
        default: "classic",
    },
    bonusRequired: {
        type: "toggle",
        label: { en: "Golden tile required", fr: "Case dorée obligatoire" },
        default: false,
    },
    noThreeLetters: {
        type: "toggle",
        label: { en: "No 3-letter words", fr: "Interdire les mots de 3 lettres" },
        default: false,
    },
} as const;

/**
 * - classic    : manches chronométrées, le dernier sort ; duel en manches gagnées à deux.
 * - classic5x5 : le classique sur une grille 5x5, avec des manches plus longues.
 * - infinite   : une grille, sans limite de temps, tous les mots à trouver.
 * - ranked     : interne à GridRush (rien à voir avec le ranked de Word Bomb) : chaque joueur, seul dans sa salle,
 *                attend un adversaire d'une autre salle de la même langue, puis duel en manches gagnées sur les mêmes grilles.
 */
export type GameMode = "classic" | "classic5x5" | "infinite" | "ranked";

const MODES: ReadonlySet<unknown> = new Set<GameMode>(["classic", "classic5x5", "infinite", "ranked"]);

/** Côté de la grille, en cases. */
export type GridSize = 4 | 5;

/** Les règles d'une partie, fixées à son lancement. */
export interface GameRules {
    gridSize: GridSize;
    /** Nombre de lettres minimum d'un mot. */
    minLength: number;
    /** Chaque mot doit passer par la case dorée, qui ne rapporte alors aucun point en plus. */
    bonusRequired: boolean;
}

type Options = Readonly<Partial<Record<string, unknown>>> | undefined;

/** Le mode choisi, « classique » quand la salle n'envoie rien de reconnaissable (vieux serveur, option inconnue). */
export function modeOf(options: Options): GameMode {
    return MODES.has(options?.["mode"]) ? (options!["mode"] as GameMode) : "classic";
}

/** Les règles d'un mode avec les options de la salle. Celles du ranked sont fixes : les mêmes pour tous les duels. */
export function rulesOf(mode: GameMode, options?: Options): GameRules {
    if (mode === "ranked") return { gridSize: 4, minLength: 4, bonusRequired: false };
    return {
        gridSize: mode === "classic5x5" ? 5 : 4,
        minLength: options?.["noThreeLetters"] === true ? 4 : 3,
        bonusRequired: options?.["bonusRequired"] === true,
    };
}
