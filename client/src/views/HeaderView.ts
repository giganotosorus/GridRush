import type { GridRushState } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/**
 * En haut : la manche, le temps restant, et le score en direct de chaque joueur en lice (en duel : ses manches gagnées).
 * Mode infini : « Infini », le temps écoulé, et pour chaque participant ses mots sur le total possible.
 */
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
        const infinite = state.mode === "infinite";
        if (state.round === 0 || state.phase === "waiting" || state.phase === "unsupported") this.round.textContent = "";
        else if (infinite) this.round.textContent = this.i18n.t("infinite");
        else if (state.mode === "ranked") this.round.textContent = `${this.i18n.t("ranked")} · ${this.i18n.round(state.round)}`;
        else this.round.textContent = this.i18n.round(state.round);
        this.el.classList.toggle("untimed", infinite);
        if (state.phaseEndsAt !== this.phaseEndsAt) {
            this.phaseEndsAt = state.phaseEndsAt;
            this.phaseLength = Math.max(1, state.phaseEndsAt - now);
        }
        this.el.classList.toggle("playing", state.phase === "playing");
        this.renderScores(state, me, active);
    }

    /** Appelé souvent : seulement le chrono et la barre. */
    public tick(state: GridRushState, now: number): void {
        if (state.mode === "infinite") {
            // Pas de limite : le temps écoulé depuis le début de la grille.
            const elapsed = state.phase === "playing" && state.startedAt > 0 ? Math.max(0, Math.floor((now - state.startedAt) / 1000)) : -1;
            this.clock.textContent = elapsed >= 0 ? HeaderView.clockText(elapsed) : "";
            this.clock.classList.remove("urgent");
            return;
        }
        const left = state.phaseEndsAt > 0 ? Math.max(0, state.phaseEndsAt - now) : 0;
        const timed = state.phase === "playing" && left > 0;
        const seconds = Math.ceil(left / 1000);
        this.clock.textContent = timed ? HeaderView.clockText(seconds) : "";
        this.clock.classList.toggle("urgent", timed && seconds <= 10);
        this.bar.style.width = timed ? `${(100 * left) / this.phaseLength}%` : "0%";
    }

    private static clockText(seconds: number): string {
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    }

    /** Duel : une pastille par manche à gagner, pleine pour chaque manche gagnée. */
    public static winDots(wins: number, needed: number, label: string): HTMLElement {
        return h("span", { class: "wins", text: "●".repeat(Math.min(wins, needed)) + "○".repeat(Math.max(0, needed - wins)), attrs: { title: label, "aria-label": label } });
    }

    private renderScores(state: GridRushState, me: string | null, active: boolean): void {
        if (state.mode === "infinite") return this.renderProgress(state, me, active);
        const rows = active
            ? state.alive
                  .map((sid) => ({ sid, score: state.scores[sid] ?? 0, words: state.wordCounts[sid] ?? 0, wins: state.wins[sid] ?? 0 }))
                  .sort((a, b) => b.score - a.score || (state.names[a.sid] ?? "").localeCompare(state.names[b.sid] ?? ""))
            : [];
        const key = JSON.stringify([rows, me, state.duelWins]);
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
                    state.duelWins > 0 && HeaderView.winDots(row.wins, state.duelWins, this.i18n.t("wins", { n: row.wins })),
                ),
            ),
        );
    }

    /** Mode infini : chaque participant (abandons compris), au nombre de mots puis aux points. */
    private renderProgress(state: GridRushState, me: string | null, active: boolean): void {
        const playing = new Set(state.alive);
        const rows = active
            ? Object.keys(state.wordCounts)
                  .map((sid) => ({ sid, score: state.scores[sid] ?? 0, words: state.wordCounts[sid] ?? 0, playing: playing.has(sid) }))
                  .sort((a, b) => b.words - a.words || b.score - a.score || (state.names[a.sid] ?? "").localeCompare(state.names[b.sid] ?? ""))
            : [];
        const key = JSON.stringify(["infinite", rows, me, state.total]);
        if (key === this.renderedScores) return;
        this.renderedScores = key;
        this.scores.replaceChildren(
            ...rows.map((row, index) =>
                h(
                    "li",
                    { class: ["score", row.sid === me ? "me" : "", row.playing ? "" : "stopped"].filter(Boolean).join(" ") },
                    h("span", { class: "rank", text: String(index + 1) }),
                    h("span", { class: "name", text: state.names[row.sid] ?? "?" }),
                    h("span", { class: "points", text: `${row.words}/${state.total}` }),
                    h("span", { class: "count", text: this.i18n.points(row.score) }),
                ),
            ),
        );
    }
}
