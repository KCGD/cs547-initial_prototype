import type { OnClickFunction } from "../util";
import { Component } from "./component";

import "../style/hozmenu.css";

const CLASS_SELECTED = "hozmenu-selected";

export type HozMenuOptions = Array<{
    name: string;
    icon: string;
    text: string;
    selected: boolean;
    function: OnClickFunction;
}>

export class HozMenu extends Component {
    private menu: HozMenuOptions;
    private elements: Record<string, HTMLElement> = {};
    header="Footer Menu";

    constructor(element:HTMLElement, menu: HozMenuOptions) {
        super(element);
        this.element.classList.add("hozmenu");
        this.element.setAttribute("role", "navigation");
        this.element.setAttribute("aria-label", "Main");
        this.menu = menu;

        for(const item of menu) {
            // real buttons so the menu works with keyboard and screen readers
            const el = document.createElement("button");
            el.type = "button";

            // create icon element
            const icon = document.createElement("img");
            icon.src = item.icon;
            icon.alt = "";
            el.appendChild(icon);

            // create text element
            const text = document.createElement("span");
            text.textContent = item.text;
            el.appendChild(text);

            this.mark(el, item.selected);

            // assign element click function
            // same as "setactive" but with function call
            el.addEventListener('click', (ev) => {
                this.setActive(item.name);
                item.function.call(el, ev);
            });

            // attach to parent
            this.element.appendChild(el);
            this.elements[item.name] = el;
        }
    }

    private mark(el: HTMLElement, selected: boolean) {
        el.classList.toggle(CLASS_SELECTED, selected);
        if (selected) el.setAttribute("aria-current", "page");
        else el.removeAttribute("aria-current");
    }

    public hasOption(name:string) {
        return this.menu.filter((item)=>item.name === name).length > 0;
    }

    /**
     * Cosmetic "set active" without function call
     */
    public setActive(name:string) {
        for(const n of this.menu) this.mark(this.elements[n.name], n.name === name);
    }
}
