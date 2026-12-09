import type { GridRushState, RoundRecap } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { modeUi } from "../modes.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";
import { HeaderView } from "./HeaderView.ts";
import { WordListView } from "./WordListView.ts";

/** Récap d'une manche : les mots de chaque joueur, le score, l'éliminé, les mots que personne n'a trouvés, et le temps avant la suite. */
export class RecapView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "recap-title" });
    private readonly note = h("p", { class: "recap-note" });
    private readonly players = h("div", { class: "recap-players" });
    private readonly missed = h("section", { class: "recap-missed" });
    private readonly footer = h("p", { class: "recap-footer" });
    private rendered: RoundRecap | null = null;
    private renderedMe: string | null = null;

    constructor(i18n: I18n) {
        super(h("div", { class: "panel recap" }));
        this.i18n = i18n;
        this.el.append(this.title, this.note, this.players, this.missed, this.footer);
    }

    public render(state: GridRushState, me: string | null): void {
        const recap = state.recap;
        if (!recap || (recap === this.rendered && me === this.renderedMe)) return;
        this.rendered = recap;
        this.renderedMe = me;
        const t = this.i18n;
        this.title.textContent = modeUi(state.mode).numberedRounds ? t.t("recapTitle", { n: recap.round }) : t.t("recapTitleMatch");
        this.renderMissed(recap.missed ?? null);
        const duel = state.duelWins > 0;
        if (recap.tie) this.note.textContent = t.t(duel ? "duelTie" : "tie");
        else if (recap.noElimination) this.note.textContent = t.t("duelNote", { name: recap.players[0]?.name ?? "?", n: state.duelWins });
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

    /** Les mots de la grille que personne n'a placés (null : inconnus, rien à montrer). */
    private renderMissed(missed: string[] | null): void {
        const t = this.i18n;
        this.missed.hidden = missed === null;
        if (missed === null) return;
        if (missed.length === 0) {
            this.missed.replaceChildren(h("p", { class: "recap-all-found", text: t.t("allFound") }));
            return;
        }
        this.missed.replaceChildren(
            h("h3", { text: t.t("missedTitle", { n: missed.length }) }),
            h("ul", { class: "words" }, ...missed.map((word) => h("li", { class: "chip missed", text: word }))),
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
