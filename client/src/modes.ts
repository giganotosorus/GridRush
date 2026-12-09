import { CONFIG } from "../../src/config.ts";
import { modeIdOf, type ModeId } from "../../src/shared/protocol.ts";
import type { I18n } from "./I18n.ts";

/**
 * Ce que le client affiche différemment selon le mode. Le reste suit l'état :
 * vote pour finir (state.stopVotes), progression (state.progress), mots manqués (recap.missed), duel (state.duelWins).
 */
export interface ModeUi {
    /** Règles propres au mode, sous le barème dans le lobby. */
    rules(t: I18n): string[];
    /** Les manches sont numérotées (en-tête, compte à rebours, titre du récap). */
    numberedRounds: boolean;
    /** Classement final au score de la dernière manche, plutôt que gagnant puis éliminés. */
    finalByScore: boolean;
}

const MODE_UI: Record<ModeId, ModeUi> = {
    classic: {
        rules: (t) => [t.t("rulesElimination"), t.t("rulesDuel", { n: CONFIG.duelWins })],
        numberedRounds: true,
        finalByScore: false,
    },
    endless: {
        rules: (t) => [t.t("rulesEndless"), t.t("rulesEndlessStop")],
        numberedRounds: false,
        finalByScore: true,
    },
};

export function modeUi(mode: unknown): ModeUi {
    return MODE_UI[modeIdOf(mode)];
}
