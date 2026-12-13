import type { GridRushState, RoundRecap } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";
import { EloView } from "./EloView.ts";
import { HeaderView } from "./HeaderView.ts";
import { WordListView } from "./WordListView.ts";

/** Récap d'une manche : les mots de chaque joueur, le score, l'éliminé, et le temps avant la suite. */
export class RecapView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "recap-title" });
    private readonly note = h("p", { class: "recap-note" });
    private readonly players = h("div", { class: "recap-players" });
    private readonly footer = h("p", { class: "recap-footer" });
    private readonly elo: EloView;
    private rendered: RoundRecap | null = null;
    private renderedMe: string | null = null;

    constructor(i18n: I18n) {
        super(h("div", { class: "panel recap" }));
        this.i18n = i18n;
        this.elo = new EloView(i18n);
        this.el.append(this.title, this.note, this.elo.el, this.players, this.footer);
    }

    public render(state: GridRushState, me: string | null): void {
        // Ranked : l'élo arrive avec le récap de la dernière manche.
        this.elo.render(state, me);
        const recap = state.recap;
        if (!recap || (recap === this.rendered && me === this.renderedMe)) return;
        this.rendered = recap;
        this.renderedMe = me;
        const t = this.i18n;
        this.title.textContent = t.t("recapTitle", { n: recap.round });
        const duel = state.duelWins > 0;
        const nameOf = (sid: string | null | undefined) => (sid ? (state.names[sid] ?? recap.players.find((player) => player.sid === sid)?.name) : undefined) ?? "?";
        // roundWinner peut manquer dans un récap d'avant la mise à jour : le premier du classement.
        const roundWinner = nameOf(recap.roundWinner ?? recap.players[0]?.sid);
        // Un récap d'avant le départage au temps a `true` : c'était un tirage au sort.
        const speed = recap.tie === "speed";
        if (recap.tie && duel) this.note.textContent = t.t(speed ? "duelTieSpeed" : "duelTie", { name: roundWinner });
        else if (recap.tie) this.note.textContent = t.t(speed ? "tieSpeed" : "tie", { name: nameOf(recap.players.find((player) => player.eliminated)?.sid) });
        else if (recap.noElimination) this.note.textContent = t.t("duelNote", { name: roundWinner, n: state.duelWins });
        else this.note.textContent = "";
        this.note.hidden = this.note.textContent === "";
        this.players.replaceChildren(
            ...recap.players.map((player, index) => {
                const classes = ["recap-player"];
                if (player.eliminated) classes.push("eliminated");
                if (player.sid === me) classes.push("me");
                if (player.sid === state.winner) classes.push("winner");
                return h(
                    "article",
                    { class: classes.join(" ") },
                    h(
                        "header",
                        {},
                        h("span", { class: "rank", text: String(index + 1) }),
                        h("span", { class: "name", text: player.name }),
                        player.eliminated && h("span", { class: "tag", text: t.t("eliminated") }),
                        h("span", { class: "points", text: t.points(player.score) }),
                        player.wins !== null && HeaderView.winDots(player.wins, state.duelWins, t.t("wins", { n: player.wins })),
                    ),
                    h("ul", { class: "words" }, ...[...player.words].sort((a, b) => b.points - a.points || a.word.localeCompare(b.word)).map((word) => WordListView.chip(word))),
                );
            }),
        );
    }

    public tick(state: GridRushState, now: number): void {
        const seconds = Math.max(0, Math.ceil((state.phaseEndsAt - now) / 1000));
        const t = this.i18n;
        if (state.winner) {
            this.footer.textContent = `${t.t("winner", { name: state.names[state.winner] ?? "?" })} · ${t.t("endIn", { s: seconds })}`;
        } else {
            this.footer.textContent = t.t("nextRoundIn", { s: seconds });
        }
    }
}
