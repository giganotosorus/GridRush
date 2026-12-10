import type { I18n } from "../I18n.ts";
import { h } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Le temps pendant lequel le second clic confirme l'abandon. */
const CONFIRM_MS = 3_000;

/** Mode infini : bouton « Abandonner » de l'en-tête. Un premier clic demande confirmation, le second abandonne. */
export class GiveUpButton extends Component<HTMLButtonElement> {
    private readonly i18n: I18n;
    private confirmTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(i18n: I18n, onGiveUp: () => void) {
        super(h("button", { class: "give-up", attrs: { type: "button" } }));
        this.i18n = i18n;
        this.el.addEventListener("click", () => {
            if (this.confirmTimer === null) {
                this.setConfirming(true);
                this.confirmTimer = setTimeout(() => this.setConfirming(false), CONFIRM_MS);
                return;
            }
            this.setConfirming(false);
            onGiveUp();
        });
        this.setConfirming(false);
    }

    public override show(visible: boolean): void {
        if (!visible && this.confirmTimer !== null) this.setConfirming(false);
        super.show(visible);
    }

    private setConfirming(confirming: boolean): void {
        if (!confirming && this.confirmTimer !== null) {
            clearTimeout(this.confirmTimer);
            this.confirmTimer = null;
        }
        this.el.textContent = this.i18n.t(confirming ? "giveUpConfirm" : "giveUp");
        this.el.classList.toggle("confirm", confirming);
    }
}
