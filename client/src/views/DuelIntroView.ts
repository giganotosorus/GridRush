import type { DuelPlayer, DuelRatings } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Mode ranked, écran « Adversaire trouvé ! » : les deux joueurs face à face, avec leur élo, leur rang et leur bilan. */
export class DuelIntroView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private rendered = "";

    constructor(i18n: I18n) {
        super(h("div", { class: "versus" }));
        this.i18n = i18n;
    }

    /** `me` en premier (à gauche) quand celui qui regarde joue le duel. */
    public render(duel: DuelRatings, me: string | null): void {
        const key = JSON.stringify([duel.before, me]);
        if (key === this.rendered) return;
        this.rendered = key;
        const players = [...duel.before].sort((a, b) => Number(b.sid === me) - Number(a.sid === me));
        const [first, second] = players;
        this.el.replaceChildren(
            ...(first ? [this.card(first, first.sid === me)] : []),
            h("span", { class: "versus-vs", text: "VS" }),
            ...(second ? [this.card(second, second.sid === me)] : []),
        );
    }

    private card(player: DuelPlayer, isMe: boolean): HTMLElement {
        const t = this.i18n;
        return h(
            "div",
            { class: isMe ? "versus-card me" : "versus-card" },
            h("span", { class: "versus-name", text: isMe ? `${player.name} (${t.t("you")})` : player.name }),
            h("span", { class: "versus-rating", text: String(player.rating) }),
            h("span", { class: "versus-rank", text: player.rank === null ? t.t("unranked") : t.rank(player.rank, player.total) }),
            h("span", { class: "versus-record", text: t.t("record", { w: player.wins, l: player.losses }) }),
        );
    }
}
