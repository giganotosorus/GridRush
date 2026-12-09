import type { GridRushState } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/**
 * Vote pour finir la manche, dans les modes qui l'ont (state.stopVotes non null) : seulement pour les joueurs en lice.
 * Affiche le nombre de votes ; un second clic retire le vote.
 */
export class StopVoteButton extends Component<HTMLButtonElement> {
    private readonly i18n: I18n;
    private voted = false;
    private rendered = "";

    constructor(i18n: I18n, onVote: (stop: boolean) => void) {
        super(h("button", { class: "stop-vote", attrs: { type: "button", title: i18n.t("stopHint") } }));
        this.i18n = i18n;
        this.el.addEventListener("click", () => onVote(!this.voted));
        this.show(false);
    }

    public render(state: GridRushState, me: string | null): void {
        const votes = state.stopVotes;
        const visible = state.phase === "playing" && votes !== null && me !== null && state.alive.includes(me);
        this.show(visible);
        if (!visible) return;
        this.voted = votes.includes(me);
        const key = `${this.voted}:${votes.length}/${state.alive.length}`;
        if (key === this.rendered) return;
        this.rendered = key;
        this.el.textContent = `${this.i18n.t(this.voted ? "stopVoted" : "stop")} · ${votes.length}/${state.alive.length}`;
        this.el.classList.toggle("voted", this.voted);
        this.el.setAttribute("aria-pressed", String(this.voted));
    }
}
