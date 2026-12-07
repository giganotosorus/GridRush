import type { FoundWord } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** En bas : les mots que le joueur a placés pendant la manche, le dernier en premier. */
export class WordListView extends Component<HTMLElement> {
    private readonly i18n: I18n;
    private readonly summary = h("span", { class: "summary" });
    private readonly list = h("ul", { class: "words" });
    private rendered = "";

    constructor(i18n: I18n) {
        super(h("section", { class: "word-list" }));
        this.i18n = i18n;
        this.el.append(h("div", { class: "word-list-title" }, h("span", { text: i18n.t("myWords") }), this.summary), this.list);
    }

    public render(words: readonly FoundWord[]): void {
        const key = words.map((word) => word.word).join();
        if (key === this.rendered) return;
        this.rendered = key;
        const total = words.reduce((sum, word) => sum + word.points, 0);
        this.summary.textContent = `${this.i18n.t("words", { n: words.length })} · ${this.i18n.points(total)}`;
        if (words.length === 0) {
            this.list.replaceChildren(h("li", { class: "empty", text: this.i18n.t("noWords") }));
            return;
        }
        this.list.replaceChildren(...[...words].reverse().map((word) => WordListView.chip(word)));
    }

    public static chip(word: FoundWord): HTMLLIElement {
        return h(
            "li",
            { class: word.bonus ? "chip bonus" : "chip" },
            h("span", { class: "chip-word", text: word.word }),
            h("span", { class: "chip-points", text: `+${word.points}` }),
        );
    }
}
