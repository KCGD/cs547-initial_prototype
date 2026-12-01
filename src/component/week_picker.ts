import { rating_label, week_rating_map } from "../lib/planner/planner";
import type { WeekChoice } from "../lib/planner/weeks";

import "../style/week_picker.css";

type WeekPickerOptions = {
    title: string;
    note: string;
    choices: WeekChoice[];
    /** Start (ms) of the week the item is in now; it is marked and cannot be picked. */
    currentStart?: number;
    /** Start (ms) of the suggested week. */
    suggestedStart?: number;
    onPick: (choice: WeekChoice) => void;
};

/**
 * Modal list of every semester week with a load bar, so a week can be chosen
 * by comparing loads instead of remembering them.
 */
export function openWeekPicker(opts: WeekPickerOptions) {
    const dialog = document.createElement("dialog");
    dialog.className = "week-picker";
    dialog.setAttribute("aria-label", opts.title);

    const title = document.createElement("h2");
    title.textContent = opts.title;
    const note = document.createElement("p");
    note.className = "week-picker-note";
    note.textContent = opts.note;

    const list = document.createElement("ul");
    for (const choice of opts.choices) {
        const current = choice.start === opts.currentStart;
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.disabled = current;
        button.className = "week-picker-row";
        button.dataset.rating = week_rating_map(choice.after);

        const heading = document.createElement("span");
        heading.className = "week-picker-heading";
        const name = document.createElement("strong");
        name.textContent = choice.label;
        const date = document.createElement("small");
        date.textContent = choice.dateLabel;
        heading.append(name, date);

        const bar = document.createElement("span");
        bar.className = "week-picker-bar";
        bar.setAttribute("aria-hidden", "true");
        bar.style.setProperty("--week-score", String(Math.max(4, Math.min(100, choice.after)) / 100));

        const rating = document.createElement("span");
        rating.className = "week-picker-rating";
        const tag = current ? "current" : choice.start === opts.suggestedStart ? "suggested" : "";
        rating.textContent = rating_label(choice.after);
        if (tag) {
            const small = document.createElement("small");
            small.textContent = tag;
            rating.appendChild(small);
        }

        button.append(heading, bar, rating);
        button.addEventListener("click", () => {
            dialog.close();
            opts.onPick(choice);
        });
        row.appendChild(button);
        list.appendChild(row);
    }

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "week-picker-cancel";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => dialog.close());

    dialog.append(title, note, list, cancel);
    dialog.addEventListener("close", () => dialog.remove());
    document.body.appendChild(dialog);
    dialog.showModal();
    return dialog;
}
