import { BONUS_POINTS, MIN_WORD_LENGTH } from "../../../src/shared/protocol.ts";
import { Scoring } from "../../../src/game/Scoring.ts";
import { CONFIG } from "../../../src/config.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Lignes du barème affichées dans les règles : de 3 lettres à « 8 lettres et + ». */
const RULE_LENGTHS = [3, 4, 5, 6, 7, 8];

/** Panneau par-dessus la grille : attente (avec les règles), langue non jouable, compte à rebours. */
export class MessageView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "message-title" });
    private readonly text = h("p", { class: "message-text" });
    private readonly big = h("div", { class: "message-big" });
    private readonly rules: HTMLElement;

    constructor(i18n: I18n) {
        super(h("div", { class: "panel message" }));
        this.i18n = i18n;
        this.rules = this.buildRules();
        this.el.append(this.title, this.big, this.text, this.rules);
    }

    public waiting(): void {
        this.set(this.i18n.t("waitingTitle"), this.i18n.t("waitingText"), "", true);
    }

    public unsupported(): void {
        this.set(this.i18n.t("unsupportedTitle"), this.i18n.t("unsupportedText"), "", false);
    }

    /** Avant une manche : compte à rebours (ou préparation si la fin n'est pas encore connue). */
    public countdown(round: number, duelRounds: number, msLeft: number | null): void {
        const title = this.i18n.round(round, duelRounds);
        if (msLeft === null) this.set(title, this.i18n.t("preparing"), "", false);
        else this.set(title, this.i18n.t("getReady"), String(Math.max(1, Math.ceil(msLeft / 1000))), false);
    }

    private set(title: string, text: string, big: string, rules: boolean): void {
        this.title.textContent = title;
        this.text.textContent = text;
        this.big.textContent = big;
        this.big.hidden = big === "";
        this.rules.hidden = !rules;
    }

    private buildRules(): HTMLElement {
        const t = this.i18n;
        const rows = RULE_LENGTHS.map((length, i) => {
            const label = i === RULE_LENGTHS.length - 1 ? t.t("rulesLettersMore", { n: length }) : t.t("rulesLetters", { n: length });
            return h("li", {}, h("span", { text: label }), h("b", { text: t.points(Scoring.pointsFor(length, false)) }));
        });
        return h(
            "div",
            { class: "rules" },
            h("h3", { text: t.t("rulesPoints") }),
            h("ul", { class: "rules-table", attrs: { "data-min": String(MIN_WORD_LENGTH) } }, ...rows),
            h("p", { class: "rules-bonus", text: t.t("rulesBonus", { n: BONUS_POINTS }) }),
            h("p", { class: "rules-note", text: t.t("rulesQu") }),
            h("p", { class: "rules-elim", text: t.t("rulesElimination") }),
            h("p", { class: "rules-note", text: t.t("rulesDuel", { n: CONFIG.duelRounds }) }),
        );
    }
}
