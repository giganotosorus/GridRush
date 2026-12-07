import type { GridRushState } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** En haut : la manche, le temps restant, et le score en direct de chaque joueur en lice (en duel : son total). */
export class HeaderView extends Component<HTMLElement> {
    private readonly i18n: I18n;
    private readonly round = h("span", { class: "round" });
    private readonly clock = h("span", { class: "clock" });
    private readonly top: HTMLDivElement;
    private readonly bar = h("div", { class: "timebar-fill" });
    private readonly scores = h("ol", { class: "scores" });
    private renderedScores = "";
    /** Durée totale de la phase en cours, pour la barre de temps. */
    private phaseLength = 0;
    private phaseEndsAt = 0;

    constructor(i18n: I18n) {
        super(h("header", { class: "header" }));
        this.i18n = i18n;
        this.top = h("div", { class: "header-top" }, h("span", { class: "brand", text: i18n.t("title") }), this.round, this.clock);
        this.el.append(
            this.top,
            h("div", { class: "timebar" }, this.bar),
            this.scores,
        );
    }

    /** Ajoute un contrôle (bouton…) à droite de la ligne du haut. */
    public addControl(control: HTMLElement): void {
        this.top.append(control);
    }

    public render(state: GridRushState, me: string | null, now: number): void {
        const active = state.phase === "countdown" || state.phase === "playing" || state.phase === "recap";
        this.round.textContent = state.round > 0 && state.phase !== "waiting" ? this.i18n.round(state.round, state.duelRounds) : "";
        if (state.phaseEndsAt !== this.phaseEndsAt) {
            this.phaseEndsAt = state.phaseEndsAt;
            this.phaseLength = Math.max(1, state.phaseEndsAt - now);
        }
        this.el.classList.toggle("playing", state.phase === "playing");
        this.renderScores(state, me, active);
    }

    /** Appelé souvent : seulement le chrono et la barre. */
    public tick(state: GridRushState, now: number): void {
        const left = state.phaseEndsAt > 0 ? Math.max(0, state.phaseEndsAt - now) : 0;
        const timed = state.phase === "playing" && left > 0;
        const seconds = Math.ceil(left / 1000);
        this.clock.textContent = timed ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "";
        this.clock.classList.toggle("urgent", timed && seconds <= 10);
        this.bar.style.width = timed ? `${(100 * left) / this.phaseLength}%` : "0%";
    }

    /** Le score affiché : celui de la manche, ou en duel le total cumulé (manche en cours comprise). */
    private static scoreOf(state: GridRushState, sid: string): number {
        const round = state.scores[sid] ?? 0;
        if (state.duelRounds === 0) return round;
        // state.totals compte déjà la manche qui vient de finir pendant le récap.
        return (state.totals[sid] ?? 0) + (state.phase === "playing" ? round : 0);
    }

    private renderScores(state: GridRushState, me: string | null, active: boolean): void {
        const rows = active
            ? state.alive
                  .map((sid) => ({ sid, score: HeaderView.scoreOf(state, sid), words: state.wordCounts[sid] ?? 0 }))
                  .sort((a, b) => b.score - a.score || (state.names[a.sid] ?? "").localeCompare(state.names[b.sid] ?? ""))
            : [];
        const key = JSON.stringify([rows, me]);
        if (key === this.renderedScores) return;
        this.renderedScores = key;
        this.scores.replaceChildren(
            ...rows.map((row, index) =>
                h(
                    "li",
                    { class: row.sid === me ? "score me" : "score" },
                    h("span", { class: "rank", text: String(index + 1) }),
                    h("span", { class: "name", text: state.names[row.sid] ?? "?" }),
                    h("span", { class: "points", text: String(row.score) }),
                    h("span", { class: "count", text: this.i18n.t("words", { n: row.words }) }),
                ),
            ),
        );
    }
}
