/** Une partie de l'interface : possède un élément racine et sait l'afficher ou le cacher. */
export abstract class Component<E extends HTMLElement = HTMLElement> {
    public readonly el: E;

    protected constructor(el: E) {
        this.el = el;
    }

    public show(visible: boolean): void {
        this.el.hidden = !visible;
    }
}
