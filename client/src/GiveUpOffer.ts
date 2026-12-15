import type { GridRushState } from "../../src/shared/protocol.ts";
import type { I18n } from "./I18n.ts";

/** Ce dont la proposition a besoin de Word Bomb (une partie de wb). */
export interface OfferPopups {
    ask(options: { text: string; from: string; accept: string; decline: string; timeout: number }): Promise<boolean | null>;
    closePopup(): void;
}

/** Le temps pour répondre ; sans réponse, le joueur continue de chercher. */
const ANSWER_MS = 15_000;
/** Ce que Word Bomb refuse dans le texte d'un toast, et qu'un nom de joueur pourrait contenir. */
const FORBIDDEN = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu;

/**
 * Mode infini : quand un autre joueur abandonne, un toast de Word Bomb propose à celui-ci d'abandonner aussi.
 * Un nouvel abandon remplace le toast ouvert. Rien pour les abandons d'avant l'arrivée du joueur.
 */
export class GiveUpOffer {
    private readonly popups: OfferPopups;
    private readonly i18n: I18n;
    private readonly onGiveUp: () => void;
    /** La partie (state.match) suivie, et ceux dont l'abandon y est déjà connu. */
    private match: number | null = null;
    private known = new Set<string>();
    /** La proposition affichée : seule sa réponse compte. */
    private current: symbol | null = null;

    constructor(popups: OfferPopups, i18n: I18n, onGiveUp: () => void) {
        this.popups = popups;
        this.i18n = i18n;
        this.onGiveUp = onGiveUp;
    }

    public onState(state: GridRushState, me: string | null): void {
        const gaveUp = state.out.filter((out) => out.reason === "gaveUp");
        const fresh = state.match === this.match ? gaveUp.filter((out) => !this.known.has(out.sid)) : [];
        if (state.match !== this.match) this.close();
        this.match = state.match;
        this.known = new Set(gaveUp.map((out) => out.sid));

        const searching =
            state.mode === "infinite" && (state.phase === "countdown" || state.phase === "playing") && me !== null && state.alive.includes(me);
        if (!searching) return this.close();
        const last = fresh.at(-1);
        if (last) void this.open(last.sid, last.name);
    }

    private async open(sid: string, name: string): Promise<void> {
        const offer = Symbol(sid);
        this.current = offer;
        let accepted: boolean | null = null;
        try {
            accepted = await this.popups.ask({
                text: this.i18n.t("giveUpOffer", { name: name.replace(FORBIDDEN, "") }),
                from: sid,
                accept: this.i18n.t("giveUp"),
                decline: this.i18n.t("giveUpOfferDecline"),
                timeout: ANSWER_MS,
            });
        } catch (error) {
            // Un toast refusé ne doit pas gêner la partie : le bouton « Abandonner » reste là.
            console.error("[GridRush] toast d'abandon :", error);
        }
        if (this.current !== offer) return;
        this.current = null;
        if (accepted) this.onGiveUp();
    }

    /** Le joueur ne cherche plus, ou la partie a changé : la question n'a plus de sens. */
    private close(): void {
        if (this.current === null) return;
        this.current = null;
        this.popups.closePopup();
    }
}
