import { BONUS_POINTS } from "../../../src/shared/protocol.ts";
import { Scoring } from "../../../src/game/Scoring.ts";
import { CONFIG } from "../../../src/config.ts";
import { rulesOf, type GameMode, type GameRules } from "../../../src/shared/options.ts";
import type { DuelRatings, RankedLadder, UnsupportedReason } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";
import { DuelIntroView } from "./DuelIntroView.ts";
import { LadderView } from "./LadderView.ts";

/** Lignes du barème affichées dans les règles : de 3 lettres à « 8 lettres et + ». */
const RULE_LENGTHS = [3, 4, 5, 6, 7, 8];

/**
 * Panneau par-dessus la grille : attente (avec les règles), recherche d'adversaire ranked, adversaire trouvé,
 * langue non jouable, compte à rebours.
 */
export class MessageView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "message-title" });
    private readonly text = h("p", { class: "message-text" });
    private readonly big = h("div", { class: "message-big" });
    private readonly rules: HTMLElement;
    /** La ligne du barème des mots de 3 lettres, cachée quand ils sont interdits. */
    private readonly threeLetters: HTMLElement;
    private readonly minLengthRule = h("p", { class: "rules-note" });
    private readonly bonusRule = h("p", { class: "rules-bonus" });
    private readonly ladder: LadderView;
    private readonly versus: DuelIntroView;
    /** Règles propres à chaque mode, montrées selon le mode choisi. */
    private readonly classicRules: HTMLElement[] = [];
    private readonly infiniteRules: HTMLElement[] = [];
    private readonly rankedRules: HTMLElement[] = [];

    constructor(i18n: I18n) {
        super(h("div", { class: "panel message" }));
        this.i18n = i18n;
        const rows = this.buildRows();
        this.threeLetters = rows[0]!;
        this.rules = this.buildRules(rows);
        this.ladder = new LadderView(i18n);
        this.versus = new DuelIntroView(i18n);
        this.el.append(this.title, this.versus.el, this.big, this.text, this.ladder.el, this.rules);
    }

    public waiting(mode: GameMode = "classic", rules: GameRules = rulesOf(mode)): void {
        const text = mode === "infinite" ? "waitingInfiniteText" : mode === "ranked" ? "waitingRankedText" : "waitingText";
        this.set(this.i18n.t("waitingTitle"), this.i18n.t(text), "", true);
        this.showRules(mode, rules);
    }

    /**
     * Mode ranked : le joueur attend un adversaire d'une autre salle depuis `elapsedMs`,
     * avec son élo et le classement. `isMe` : celui qui regarde est ce joueur.
     */
    public queue(elapsedMs: number, ladder: RankedLadder | null, isMe: boolean): void {
        const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
        const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
        this.set(this.i18n.t("queueTitle"), this.i18n.t("queueText"), clock, false);
        this.el.classList.add("queueing");
        this.ladder.render(ladder, isMe);
    }

    /** Mode ranked, compte à rebours de la manche 1 : l'adversaire trouvé, face au joueur. */
    public duelIntro(duel: DuelRatings, me: string | null, msLeft: number | null, duelWins: number): void {
        const big = msLeft === null ? "" : String(Math.max(1, Math.ceil(msLeft / 1000)));
        this.set(this.i18n.t("opponentFound"), this.i18n.t("duelIntroText", { n: duelWins }), big, false);
        this.versus.render(duel, me);
        this.versus.show(true);
    }

    private showRules(mode: GameMode, rules: GameRules): void {
        this.threeLetters.hidden = rules.minLength > 3;
        this.minLengthRule.hidden = rules.minLength <= 3;
        this.minLengthRule.textContent = this.i18n.t("rulesMinLength", { n: rules.minLength });
        this.bonusRule.textContent = rules.bonusRequired ? this.i18n.t("rulesBonusRequired") : this.i18n.t("rulesBonus", { n: BONUS_POINTS });
        for (const rule of this.classicRules) rule.hidden = mode !== "classic" && mode !== "classic5x5";
        for (const rule of this.infiniteRules) rule.hidden = mode !== "infinite";
        for (const rule of this.rankedRules) rule.hidden = mode !== "ranked";
    }

    public unsupported(reason: UnsupportedReason | null): void {
        if (reason === "dictionary") this.set(this.i18n.t("unsupportedDictionaryTitle"), this.i18n.t("unsupportedDictionaryText"), "", false);
        else this.set(this.i18n.t("unsupportedTitle"), this.i18n.t("unsupportedText"), "", false);
    }

    /** Avant une manche : compte à rebours (ou préparation si la fin n'est pas encore connue). */
    public countdown(round: number, msLeft: number | null): void {
        const title = this.i18n.round(round);
        if (msLeft === null) this.set(title, this.i18n.t("preparing"), "", false);
        else this.set(title, this.i18n.t("getReady"), String(Math.max(1, Math.ceil(msLeft / 1000))), false);
    }

    private set(title: string, text: string, big: string, rules: boolean): void {
        this.title.textContent = title;
        this.text.textContent = text;
        this.big.textContent = big;
        this.big.hidden = big === "";
        this.rules.hidden = !rules;
        this.el.classList.remove("queueing");
        this.ladder.show(false);
        this.versus.show(false);
    }

    /** Les lignes du barème, de la plus courte longueur à la plus longue. */
    private buildRows(): HTMLElement[] {
        const t = this.i18n;
        return RULE_LENGTHS.map((length, i) => {
            const label = i === RULE_LENGTHS.length - 1 ? t.t("rulesLettersMore", { n: length }) : t.t("rulesLetters", { n: length });
            return h("li", {}, h("span", { text: label }), h("b", { text: t.points(Scoring.pointsFor(length, false)) }));
        });
    }

    private buildRules(rows: readonly HTMLElement[]): HTMLElement {
        const t = this.i18n;
        this.classicRules.push(
            h("p", { class: "rules-elim", text: t.t("rulesElimination") }),
            h("p", { class: "rules-note", text: t.t("rulesDuel", { n: CONFIG.duelWins }) }),
        );
        this.infiniteRules.push(h("p", { class: "rules-elim", text: t.t("rulesInfinite") }));
        this.rankedRules.push(h("p", { class: "rules-elim", text: t.t("rulesRanked", { n: CONFIG.duelWins }) }));
        return h(
            "div",
            { class: "rules" },
            h("h3", { text: t.t("rulesPoints") }),
            h("ul", { class: "rules-table" }, ...rows),
            this.minLengthRule,
            this.bonusRule,
            h("p", { class: "rules-note", text: t.t("rulesQu") }),
            ...this.classicRules,
            ...this.infiniteRules,
            ...this.rankedRules,
        );
    }
}
