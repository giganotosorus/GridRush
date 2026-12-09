import type { GridRushState } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { modeUi } from "../modes.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/**
 * Fin de partie : le gagnant puis les autres, du dernier sorti au premier.
 * Dans les modes classés au score : les joueurs restés jusqu'au bout avec leurs points, puis ceux partis avant.
 */
export class FinalView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "final-title" });
    private readonly subtitle = h("h3", { class: "final-subtitle" });
    private readonly list = h("ol", { class: "final-list" });
    private rendered = "";

    constructor(i18n: I18n) {
        super(h("div", { class: "panel final" }));
        this.i18n = i18n;
        this.el.append(this.title, this.subtitle, this.list);
    }

    public render(state: GridRushState, me: string | null): void {
        const byScore = modeUi(state.mode).finalByScore;
        const key = JSON.stringify([state.winner, state.out, me, byScore && state.recap]);
        if (key === this.rendered) return;
        this.rendered = key;
        const t = this.i18n;
        const name = (sid: string) => state.names[sid] ?? "?";
        this.title.textContent = state.winner ? t.t("winner", { name: name(state.winner) }) : t.t("noWinner");
        this.subtitle.textContent = t.t("finalTitle");

        const rows: HTMLLIElement[] = [];
        if (byScore) {
            const left = new Set(state.out.map((out) => out.sid));
            for (const player of state.recap?.players ?? []) {
                if (!left.has(player.sid)) rows.push(FinalView.row(player.name, t.points(player.score), player.sid === me, player.sid === state.winner ? "first" : ""));
            }
            for (const out of [...state.out].reverse()) rows.push(FinalView.row(out.name, t.t("left"), out.sid === me, ""));
            this.list.replaceChildren(...rows);
            return;
        }
        if (state.winner) rows.push(FinalView.row(name(state.winner), t.t("champion"), state.winner === me, "first"));
        for (const out of [...state.out].reverse()) {
            const detail = out.reason === "eliminated" ? t.t("outEliminated", { n: out.round }) : t.t("outLeft", { n: out.round });
            rows.push(FinalView.row(out.name, detail, out.sid === me, ""));
        }
        this.list.replaceChildren(...rows);
    }

    private static row(name: string, detail: string, isMe: boolean, extra: string): HTMLLIElement {
        return h(
            "li",
            { class: ["final-row", isMe ? "me" : "", extra].filter(Boolean).join(" ") },
            h("span", { class: "name", text: name }),
            h("span", { class: "detail", text: detail }),
        );
    }
}
