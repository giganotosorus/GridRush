import type { GridRushState, Reveal, RevealPlayer, RevealWord } from "../../../src/shared/protocol.ts";
import { letterCount } from "../../../src/shared/qu.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Noms affichés à côté d'un mot avant de passer à « +N ». */
const MAX_NAMES = 2;

/**
 * Fin du mode infini : le classement, puis tous les mots possibles groupés par longueur,
 * chacun marqué par les joueurs qui l'ont trouvé (les mots que personne n'a trouvés sont grisés).
 */
export class RevealView extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly title = h("h2", { class: "final-title" });
    private readonly ranking = h("ol", { class: "reveal-ranking" });
    private readonly wordsTitle = h("h3", { class: "final-subtitle" });
    private readonly groups = h("div", { class: "reveal-groups" });
    private rendered: Reveal | null = null;
    private renderedMe: string | null = null;

    constructor(i18n: I18n) {
        super(h("div", { class: "panel reveal" }));
        this.i18n = i18n;
        this.el.append(this.title, this.ranking, this.wordsTitle, this.groups);
    }

    public render(state: GridRushState, me: string | null): void {
        const reveal = state.reveal;
        if (!reveal || (reveal === this.rendered && me === this.renderedMe)) return;
        this.rendered = reveal;
        this.renderedMe = me;
        const t = this.i18n;
        const total = reveal.words.length;

        const winner = reveal.players.find((player) => player.sid === state.winner);
        if (!winner) this.title.textContent = t.t("noWinner");
        else this.title.textContent = t.t(winner.complete ? "allWordsFound" : "winner", { name: winner.name });

        this.ranking.replaceChildren(...reveal.players.map((player) => this.playerRow(player, total, player.sid === state.winner, player.sid === me)));

        const found = reveal.words.filter((word) => word.by.length > 0).length;
        this.wordsTitle.textContent = t.t("revealWords", { found, total });
        const names = new Map(reveal.players.map((player) => [player.sid, player.name]));
        this.groups.replaceChildren(...RevealView.byLength(reveal.words).map(([length, words]) => this.group(length, words, names, me)));
    }

    private playerRow(player: RevealPlayer, total: number, winner: boolean, isMe: boolean): HTMLLIElement {
        const t = this.i18n;
        const status = { complete: "statusComplete", gaveUp: "statusGaveUp", left: "statusLeft", playing: "statusPlaying" } as const;
        return h(
            "li",
            { class: ["final-row", winner ? "first" : "", isMe ? "me" : ""].filter(Boolean).join(" ") },
            h("span", { class: "name", text: player.name }),
            h("span", { class: "detail", text: `${t.t("progressWords", { n: player.count, total })} · ${t.points(player.score)} · ${t.t(status[player.status])}` }),
        );
    }

    private group(length: number, words: readonly RevealWord[], names: ReadonlyMap<string, string>, me: string | null): HTMLElement {
        return h(
            "section",
            { class: "reveal-group" },
            h("h4", { text: `${this.i18n.t("revealLength", { n: length })} (${words.length})` }),
            h("ul", { class: "words" }, ...words.map((word) => this.chip(word, names, me))),
        );
    }

    private chip(word: RevealWord, names: ReadonlyMap<string, string>, me: string | null): HTMLLIElement {
        const t = this.i18n;
        const finders = word.by.map((sid) => names.get(sid) ?? "?");
        const classes = ["chip", "reveal-chip", finders.length > 0 ? "found" : "missed"];
        if (me !== null && word.by.includes(me)) classes.push("mine");
        const shown = finders.slice(0, MAX_NAMES).join(", ") + (finders.length > MAX_NAMES ? ` +${finders.length - MAX_NAMES}` : "");
        const label = finders.length > 0 ? t.t("foundBy", { names: finders.join(", ") }) : t.t("foundByNobody");
        return h(
            "li",
            { class: classes.join(" "), attrs: { title: label } },
            h("span", { class: "chip-word", text: word.word }),
            finders.length > 0 && h("span", { class: "chip-by", text: shown }),
        );
    }

    /** Groupes de mots de même longueur, du plus long au plus court (l'ordre des mots est gardé). */
    private static byLength(words: readonly RevealWord[]): Array<[number, RevealWord[]]> {
        const groups = new Map<number, RevealWord[]>();
        for (const word of words) {
            const length = letterCount(word.word);
            const list = groups.get(length) ?? [];
            list.push(word);
            groups.set(length, list);
        }
        return [...groups.entries()].sort((a, b) => b[0] - a[0]);
    }
}
