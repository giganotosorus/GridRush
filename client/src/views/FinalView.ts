import type { GridRushState } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";
import { EloView } from "./EloView.ts";
import { HeaderView } from "./HeaderView.ts";

/** Fin de partie : le gagnant puis les autres, du dernier sorti au premier (en duel : avec leurs manches gagnées). */
export class FinalView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "final-title" });
    private readonly subtitle = h("h3", { class: "final-subtitle" });
    private readonly list = h("ol", { class: "final-list" });
    private readonly elo: EloView;
    private readonly footer = h("p", { class: "recap-footer" });
    private rendered = "";

    constructor(i18n: I18n) {
        super(h("div", { class: "panel final" }));
        this.i18n = i18n;
        this.elo = new EloView(i18n);
        this.el.append(this.title, this.elo.el, this.subtitle, this.list, this.footer);
        this.footer.hidden = true;
    }

    public render(state: GridRushState, me: string | null): void {
        this.elo.render(state, me);
        const key = JSON.stringify([state.winner, state.out, state.wins, me]);
        if (key === this.rendered) return;
        this.rendered = key;
        const t = this.i18n;
        const name = (sid: string) => state.names[sid] ?? "?";
        this.title.textContent = state.winner ? t.t("winner", { name: name(state.winner) }) : t.t("noWinner");
        this.subtitle.textContent = t.t("finalTitle");

        const wins = (sid: string): HTMLElement | null => {
            if (state.duelWins === 0) return null;
            const n = state.wins[sid] ?? 0;
            return HeaderView.winDots(n, state.duelWins, t.t("wins", { n }));
        };

        const rows: HTMLLIElement[] = [];
        if (state.winner) rows.push(FinalView.row(name(state.winner), t.t("champion"), state.winner === me, "first", wins(state.winner)));
        for (const out of [...state.out].reverse()) {
            const detail = out.reason === "eliminated" ? t.t("outEliminated", { n: out.round }) : t.t("outLeft", { n: out.round });
            rows.push(FinalView.row(out.name, detail, out.sid === me, "", wins(out.sid)));
        }
        this.list.replaceChildren(...rows);
    }

    /** Ranked, fin sur abandon : le temps qui reste avant l'écran de résultats de Word Bomb. */
    public tick(state: GridRushState, now: number): void {
        const seconds = state.phaseEndsAt > 0 ? Math.max(0, Math.ceil((state.phaseEndsAt - now) / 1000)) : 0;
        this.footer.textContent = seconds > 0 ? this.i18n.t("endIn", { s: seconds }) : "";
        this.footer.hidden = seconds === 0;
    }

    private static row(name: string, detail: string, isMe: boolean, extra: string, wins: HTMLElement | null): HTMLLIElement {
        return h(
            "li",
            { class: ["final-row", isMe ? "me" : "", extra].filter(Boolean).join(" ") },
            h("span", { class: "name", text: name }),
            h("span", { class: "detail", text: detail }),
            wins,
        );
    }
}
