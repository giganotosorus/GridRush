import type { OptionDefs } from "@wordbombio/sdk";
import { DEFAULT_MODE, modeIdOf, type ModeId } from "../shared/protocol.ts";
import { ClassicMode } from "./ClassicMode.ts";
import { EndlessMode } from "./EndlessMode.ts";
import type { GameMode } from "./GameMode.ts";

/** Tous les modes, dans l'ordre où l'hôte les voit dans les réglages de la salle. */
export const MODES: Readonly<Record<ModeId, GameMode>> = {
    classic: new ClassicMode(),
    endless: new EndlessMode(),
};

/** Le mode d'un id venu des options ou d'un état repris ; le mode par défaut pour une valeur inconnue. */
export function modeById(id: unknown): GameMode {
    return MODES[modeIdOf(id)];
}

/** Réglages que l'hôte choisit dans la salle avant une partie (bot.mode options). Jusqu'à 8. */
export const GAME_OPTIONS = {
    mode: {
        type: "choice",
        label: { fr: "Mode", en: "Mode" },
        choices: Object.values(MODES).map((mode) => ({ value: mode.id, label: mode.label })),
        default: DEFAULT_MODE,
    },
} as const satisfies OptionDefs;

export type GameOptions = typeof GAME_OPTIONS;

export type { GameMode, MatchOutcome, RoundEnd } from "./GameMode.ts";
