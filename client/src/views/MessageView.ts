import { BONUS_POINTS, MIN_WORD_LENGTH, type ModeId } from "../../../src/shared/protocol.ts";
import { Scoring } from "../../../src/game/Scoring.ts";
import type { I18n } from "../I18n.ts";
import { modeUi } from "../modes.ts";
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
    private readonly mode = h("p", { class: "message-mode" });
    private readonly rules: HTMLElement;
    /** Règles propres au mode, sous le barème. */
    private readonly modeRules = h("div", { class: "rules-mode" });
    private renderedMode: ModeId | null = null;

    constructor(i18n: I18n) {
        super(h("div", { class: "panel message" }));
        this.i18n = i18n;
        this.rules = this.buildRules();
        this.el.append(this.title, this.mode, this.big, this.text, this.rules);
    }

    /** Le lobby : le mode choisi par l'hôte et ses règles. */
    public waiting(mode: ModeId): void {
        this.set(this.i18n.t("waitingTitle"), this.i18n.t("waitingText"), "", true);
        this.mode.hidden = false;
        if (mode === this.renderedMode) return;
        this.renderedMode = mode;
        this.mode.textContent = this.i18n.t("modeLine", { mode: this.i18n.modeName(mode) });
        const rules = modeUi(mode).rules(this.i18n);
        this.modeRules.replaceChildren(...rules.map((text, i) => h("p", { class: i === 0 ? "rules-elim" : "rules-note", text })));
    }

    public unsupported(): void {
        this.set(this.i18n.t("unsupportedTitle"), this.i18n.t("unsupportedText"), "", false);
    }

    /** Avant une manche : compte à rebours (ou préparation si la fin n'est pas encore connue). */
    public countdown(title: string, msLeft: number | null): void {
        if (msLeft === null) this.set(title, this.i18n.t("preparing"), "", false);
        else this.set(title, this.i18n.t("getReady"), String(Math.max(1, Math.ceil(msLeft / 1000))), false);
    }

    private set(title: string, text: string, big: string, rules: boolean): void {
        this.title.textContent = title;
        this.text.textContent = text;
        this.big.textContent = big;
        this.big.hidden = big === "";
        this.rules.hidden = !rules;
        this.mode.hidden = true;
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
            this.modeRules,
        );
    }
}
