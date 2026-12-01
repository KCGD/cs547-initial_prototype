import type { Commitment_t } from "../../lib/db/db";
import { rating_label, week_rating_map } from "../../lib/planner/planner";
import {
    formatDay,
    formatMonthDay,
    insertCommitments,
    loadPlanner,
    parseDate,
    removeCommitments,
    semesterBounds,
    sunday,
    weekChoices,
    weekLabel,
    type PlannerData,
} from "../../lib/planner/weeks";
import { Component } from "../component";
import type { MainComponent } from "../main_component";
import { showToast } from "../toast";
import { openWeekPicker } from "../week_picker";
import { dispatchPlannerUpdate } from "./week_view";

import "../../style/impact.css";

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

function countText(events: readonly Commitment_t[]): string {
    const exams = events.filter((event) => event.type === "Exam").length;
    const meetings = events.length - exams;
    const parts = [];
    if (exams > 0) parts.push(`${exams} ${exams === 1 ? "exam" : "exams"}`);
    if (meetings > 0) parts.push(`${meetings} ${meetings === 1 ? "meeting" : "meetings"}`);
    return parts.join(" + ") || "nothing yet";
}

function meter(score: number): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "impact-meter";
    wrap.dataset.rating = week_rating_map(score);

    const bar = document.createElement("span");
    bar.className = "impact-bar";
    bar.setAttribute("aria-hidden", "true");
    bar.style.setProperty("--week-score", String(Math.max(4, Math.min(100, score)) / 100));

    const label = document.createElement("strong");
    label.className = "impact-rating";
    label.textContent = rating_label(score);
    wrap.append(bar, label);
    return wrap;
}

/**
 * Task 3: shows what a late request does to its week before anything is saved,
 * then lets the user add it, move it to a lighter week, or not add it.
 */
export class ImpactPage extends Component {
    header = "Before you add this";

    constructor(element: HTMLElement, parent: MainComponent) {
        super(element);
        this.element.classList.add("impact-page");

        const content = document.createElement("div");
        content.className = "impact-content";
        content.hidden = true;
        this.element.appendChild(content);

        let draft: Commitment_t | undefined;
        let data: PlannerData | undefined;
        let busy = false;
        let revision = 0;

        const finish = async (item: Commitment_t, where: string) => {
            if (busy) return;
            busy = true;
            content.querySelectorAll("button").forEach((button) => { button.disabled = true; });
            try {
                const [saved] = await insertCommitments([item]);
                draft = undefined;
                await dispatchPlannerUpdate(parent);
                parent.setActive("schedule");
                showToast(`${item.name} added to ${where}`, {
                    actionLabel: "Undo",
                    onAction: async () => {
                        await removeCommitments([saved._id]);
                        await dispatchPlannerUpdate(parent);
                    },
                });
            } catch (error) {
                console.error("Could not add commitment", error);
                showToast("Couldn’t add this. Try again.");
                busy = false;
                render();
            }
        };

        const render = () => {
            if (!draft || !data) {
                content.hidden = true;
                return;
            }
            const item = draft;
            const planner = data;
            const bounds = semesterBounds();
            const date = parseDate(item.date) ?? bounds.first;
            const start = sunday(date);
            const label = weekLabel(start, bounds.firstSunday);
            const existing = planner.buckets.get(start) ?? [];
            const nowScore = planner.effectiveScore(start, existing);
            const withIt = [...existing, item];
            const afterScore = planner.effectiveScore(start, withIt);
            const changed = week_rating_map(nowScore) !== week_rating_map(afterScore);

            const title = document.createElement("h2");
            title.textContent = item.name;
            const when = document.createElement("p");
            when.className = "impact-when";
            when.textContent = `${formatDay.format(date)}${item.time ? ` at ${item.time}` : ""}`;
            const weekRange = document.createElement("p");
            weekRange.className = "impact-when";
            weekRange.textContent = `${label} (${formatMonthDay.format(start)} to ${formatMonthDay.format(start + 6 * 86_400_000)})`;

            const compare = document.createElement("section");
            compare.className = "impact-compare";
            compare.setAttribute("aria-label", "Week before and after");

            const makeRow = (heading: string, score: number, counts: string) => {
                const row = document.createElement("div");
                row.className = "impact-row";
                const name = document.createElement("span");
                name.className = "impact-row-name";
                name.textContent = heading;
                const detail = document.createElement("small");
                detail.textContent = counts;
                row.append(name, meter(score), detail);
                return row;
            };
            const arrow = document.createElement("span");
            arrow.className = "impact-arrow";
            arrow.setAttribute("aria-hidden", "true");
            arrow.textContent = "↓";
            compare.append(
                makeRow(`${label} now`, nowScore, countText(existing)),
                arrow,
                makeRow("With this", afterScore, countText(withIt)),
            );

            const verdict = document.createElement("p");
            verdict.className = "impact-verdict";
            verdict.textContent = changed
                ? `This would make ${label} ${rating_label(afterScore).toLowerCase()}.`
                : `${label} would stay ${rating_label(afterScore).toLowerCase()}.`;

            const already = document.createElement("section");
            already.className = "impact-already";
            const alreadyTitle = document.createElement("h3");
            alreadyTitle.textContent = `Already in ${label}`;
            const list = document.createElement("ul");
            const sorted = [...existing].sort((a, b) => a.date.localeCompare(b.date));
            for (const event of sorted) {
                const li = document.createElement("li");
                const day = document.createElement("span");
                day.className = "impact-day";
                day.textContent = weekday.format(parseDate(event.date) ?? date);
                const name = document.createElement("span");
                name.textContent = event.time ? `${event.name}, ${event.time}` : event.name;
                const tag = document.createElement("span");
                tag.className = "impact-tag";
                tag.dataset.movable = String(event.movable);
                tag.textContent = event.movable ? "Can move" : "Fixed";
                li.append(day, name, tag);
                list.appendChild(li);
            }
            if (sorted.length === 0) {
                const li = document.createElement("li");
                li.className = "impact-empty";
                li.textContent = "Nothing else is planned this week.";
                list.appendChild(li);
            }
            already.append(alreadyTitle, list);

            const actions = document.createElement("div");
            actions.className = "impact-actions";
            const add = document.createElement("button");
            add.type = "button";
            add.textContent = "Add anyway";
            add.addEventListener("click", () => void finish(item, label));

            const lighter = document.createElement("button");
            lighter.type = "button";
            lighter.textContent = "Pick a lighter week";
            lighter.addEventListener("click", () => {
                const choices = weekChoices(planner, item, item.date);
                const lightest = choices
                    .filter((choice) => choice.start !== start)
                    .reduce<typeof choices[number] | undefined>(
                        (best, choice) => (!best || choice.after < best.after ? choice : best),
                        undefined,
                    );
                openWeekPicker({
                    title: "Move the meeting to",
                    note: "Bars include the meeting.",
                    choices,
                    currentStart: undefined,
                    suggestedStart: lightest?.start,
                    onPick: (choice) => void finish(
                        { ...item, date: choice.date },
                        weekLabel(choice.start, bounds.firstSunday),
                    ),
                });
            });

            const decline = document.createElement("button");
            decline.type = "button";
            decline.textContent = "Don’t add";
            decline.addEventListener("click", () => {
                draft = undefined;
                parent.setActive("schedule");
                showToast("Nothing was added.");
            });
            actions.append(add, lighter, decline);

            content.replaceChildren(title, when, weekRange, compare, verdict, already, actions);
            content.hidden = false;
        };

        this.update = async (next?: Commitment_t) => {
            if (next) {
                draft = next;
                busy = false;
            }
            if (!draft) return;

            const request = ++revision;
            try {
                const loaded = await loadPlanner();
                if (request !== revision) return;
                data = loaded;
                render();
            } catch (error) {
                console.error("Could not load the week", error);
            }
        };
    }
}

