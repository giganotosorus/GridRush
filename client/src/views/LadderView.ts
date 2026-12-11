import type { LadderEntry, RankedLadder } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/**
 * Mode ranked, pendant la recherche d'adversaire : l'élo et le rang du joueur de la salle,
 * puis les premiers du classement (le joueur ajouté en dessous s'il n'en fait pas partie).
 */
export class LadderView extends Component<HTMLElement> {
    private readonly i18n: I18n;
    private readonly card = h("div", { class: "ladder-me" });
    private readonly list = h("ol", { class: "ladder-list" });
    private readonly empty = h("p", { class: "ladder-empty" });
    private rendered = "";

    constructor(i18n: I18n) {
        super(h("section", { class: "ladder" }));
        this.i18n = i18n;
        this.empty.textContent = i18n.t("ladderEmpty");
        this.el.append(this.card, h("h3", { text: i18n.t("ladderTitle") }), this.list, this.empty);
    }

    /** `isMe` : celui qui regarde est le joueur de la salle (sinon un spectateur). */
    public render(ladder: RankedLadder | null, isMe: boolean): void {
        // Appelé à chaque tick, après que le panneau l'a caché : toujours le réafficher, même sans changement.
        this.show(ladder !== null);
        const key = JSON.stringify([ladder, isMe]);
        if (key === this.rendered) return;
        this.rendered = key;
        if (!ladder) return;
        const t = this.i18n;
        const player = ladder.player;

        const standing = player.rank === null ? t.t("unranked") : t.rank(player.rank, ladder.total);
        this.card.replaceChildren(
            h("span", { class: "ladder-me-label", text: isMe ? t.t("myRating") : player.name }),
            h("span", { class: "ladder-me-rating", text: String(player.rating) }),
            h("span", { class: "ladder-me-rank", text: standing }),
            h("span", { class: "ladder-me-record", text: t.t("record", { w: player.wins, l: player.losses }) }),
        );

        const rows = ladder.top.map((entry) => this.row(entry, isMe));
        if (player.rank !== null && !ladder.top.some((entry) => entry.player)) {
            rows.push(h("li", { class: "ladder-gap", text: "…" }));
            rows.push(this.row({ ...player, rank: player.rank, player: true }, isMe));
        }
        this.list.replaceChildren(...rows);
        this.list.hidden = rows.length === 0;
        this.empty.hidden = rows.length > 0;
    }

    private row(entry: LadderEntry, isMe: boolean): HTMLLIElement {
        const t = this.i18n;
        return h(
            "li",
            { class: entry.player ? "ladder-row player" : "ladder-row" },
            h("span", { class: "rank", text: String(entry.rank) }),
            h("span", { class: "name", text: entry.player && isMe ? `${entry.name} (${t.t("you")})` : entry.name }),
            h("span", { class: "record", text: t.t("record", { w: entry.wins, l: entry.losses }) }),
            h("span", { class: "rating", text: String(entry.rating) }),
        );
    }
}
