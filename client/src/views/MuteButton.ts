import type { I18n } from "../I18n.ts";
import { h, svg } from "../util/dom.ts";
import { Component } from "./Component.ts";

/** Bouton haut-parleur de l'en-tête. Le client ne peut rien stocker : le réglage dure jusqu'au rechargement. */
export class MuteButton extends Component<HTMLButtonElement> {
    private readonly i18n: I18n;
    private readonly waves: SVGPathElement;
    private readonly cross: SVGPathElement;
    private muted = false;

    constructor(i18n: I18n, onToggle: (muted: boolean) => void) {
        super(h("button", { class: "mute", attrs: { type: "button" } }));
        this.i18n = i18n;
        const icon = svg("svg", { viewBox: "0 0 24 24", width: "20", height: "20", "aria-hidden": "true" });
        icon.append(svg("path", { d: "M4 9h4l5-4v14l-5-4H4z", fill: "currentColor" }));
        this.waves = svg("path", { d: "M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" });
        this.cross = svg("path", { d: "M16 9l6 6M22 9l-6 6", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" });
        icon.append(this.waves, this.cross);
        this.el.append(icon);
        this.el.addEventListener("click", () => {
            this.muted = !this.muted;
            this.update();
            onToggle(this.muted);
        });
        this.update();
    }

    private update(): void {
        this.waves.style.display = this.muted ? "none" : "";
        this.cross.style.display = this.muted ? "" : "none";
        const label = this.i18n.t(this.muted ? "unmute" : "mute");
        this.el.setAttribute("aria-label", label);
        this.el.title = label;
        this.el.setAttribute("aria-pressed", String(this.muted));
        this.el.classList.toggle("off", this.muted);
    }
}
