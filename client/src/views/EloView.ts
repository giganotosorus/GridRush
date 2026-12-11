import type { DuelPlayer, GridRushState } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Mode ranked, fin du duel : l'élo de chaque joueur avant → après, son nouveau rang et son bilan. */
export class EloView extends Component<HTMLElement> {
    private readonly i18n: I18n;
    private readonly list = h("ul", { class: "elo-list" });
    private rendered = "";

    constructor(i18n: I18n) {
        super(h("section", { class: "elo" }));
        this.i18n = i18n;
        this.el.append(h("h3", { text: i18n.t("eloTitle") }), this.list);
        this.el.hidden = true;
    }

    public render(state: GridRushState, me: string | null): void {
        const duel = state.mode === "ranked" ? state.duel : null;
        const after = duel?.after ?? null;
        this.show(after !== null);
        if (!duel || !after) return;
        const key = JSON.stringify([duel, me, state.winner]);
        if (key === this.rendered) return;
        this.rendered = key;
        // Le gagnant en premier.
        const rows = [...after].sort((a, b) => Number(b.sid === state.winner) - Number(a.sid === state.winner));
        this.list.replaceChildren(...rows.map((player) => this.row(player, duel.before.find((p) => p.sid === player.sid), player.sid === me)));
    }

    private row(after: DuelPlayer, before: DuelPlayer | undefined, isMe: boolean): HTMLLIElement {
        const t = this.i18n;
        const delta = before ? after.rating - before.rating : 0;
        const sign = delta > 0 ? "+" : delta < 0 ? "−" : "±";
        return h(
            "li",
            { class: isMe ? "elo-row me" : "elo-row" },
            h("span", { class: "name", text: isMe ? `${after.name} (${t.t("you")})` : after.name }),
            h("span", { class: "elo-ratings", text: before ? `${before.rating} → ${after.rating}` : String(after.rating) }),
            h("span", { class: `elo-delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`.trim(), text: `${sign}${Math.abs(delta)}` }),
            h("span", {
                class: "elo-detail",
                text: `${after.rank === null ? t.t("unranked") : t.rank(after.rank, after.total)} · ${t.t("record", { w: after.wins, l: after.losses })}`,
            }),
        );
    }
}
