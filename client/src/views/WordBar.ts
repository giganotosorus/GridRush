import type { WordResult } from "../../../src/shared/protocol.ts";
import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

const RESULT_MS = 1_400;

/** Au-dessus de la grille : le mot en cours de tracé, puis le verdict du dernier mot envoyé. */
export class WordBar extends Component<HTMLDivElement> {
    private readonly i18n: I18n;
    private readonly word = h("span", { class: "current-word" });
    private readonly note = h("span", { class: "current-note" });
    private clearTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(i18n: I18n) {
        super(h("div", { class: "word-bar" }));
        this.i18n = i18n;
        this.el.append(this.word, this.note);
    }

    /** Le joueur trace : on montre le mot et on efface le verdict précédent. */
    public tracing(word: string): void {
        if (word === "" && this.clearTimer !== null) return; // garde le verdict affiché
        this.stopTimer();
        this.set(word, "", "tracing");
    }

    public pending(word: string): void {
        this.stopTimer();
        this.set(word, "…", "pending");
    }

    /** `minLength` : nombre de lettres minimum de la partie, pour le refus « trop court ». */
    public result(result: WordResult, minLength: number): void {
        this.stopTimer();
        if (result.ok) this.set(result.word, `+${result.points}${result.bonus ? " ★" : ""}`, "ok");
        else this.set(result.word, this.i18n.reject(result.reason, minLength), "ko");
        this.clearTimer = setTimeout(() => {
            this.clearTimer = null;
            this.set("", "", "");
        }, RESULT_MS);
    }

    public clear(): void {
        this.stopTimer();
        this.set("", "", "");
    }

    private set(word: string, note: string, kind: string): void {
        this.word.textContent = word;
        this.note.textContent = note;
        this.el.dataset["kind"] = kind;
    }

    private stopTimer(): void {
        if (this.clearTimer !== null) clearTimeout(this.clearTimer);
        this.clearTimer = null;
    }
}
