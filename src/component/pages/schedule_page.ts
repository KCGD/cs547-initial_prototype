import { Component } from "../component";
import type { MainComponent } from "../main_component";
import type { WeekViewData } from "./week_view";

import { rating_label, week_rating_map } from "../../lib/planner/planner";
import {
    formatMonthDay,
    loadPlanner,
    semesterBounds,
    semesterWeekStarts,
    weekLabel,
} from "../../lib/planner/weeks";

import "../../style/schedule.css";

export class SchedulePage extends Component {
    header = "My Semester";

    constructor(element: HTMLElement, parent: MainComponent) {
        super(element);
        this.element.classList.add("schedule-page");

        const emptyScreen = document.createElement("div");
        emptyScreen.className = "schedule-empty";
        emptyScreen.hidden = true;

        const icon = document.createElement("img");
        icon.alt = "";
        icon.src = "/public/schedule_icon.png";

        const emptyTitle = document.createElement("h2");
        emptyTitle.textContent = "Nothing here yet";

        const emptyDescription = document.createElement("p");
        emptyDescription.textContent =
            "Add your exams and meetings to see which weeks are going to get heavy.";

        const addButton = document.createElement("button");
        addButton.type = "button";
        addButton.textContent = "+ Add commitment";
        addButton.addEventListener("click", () => parent.setActive("add"));

        emptyScreen.append(icon, emptyTitle, emptyDescription, addButton);

        const weekScreen = document.createElement("div");
        weekScreen.className = "schedule-weeks";
        weekScreen.hidden = true;
        weekScreen.innerHTML = `
            <button type="button" class="schedule-heavy-banner" hidden>
                <span class="schedule-heavy-icon" aria-hidden="true">⚠︎</span>
                <span class="schedule-heavy-label"></span>
                <span class="schedule-heavy-arrow" aria-hidden="true"></span>
            </button>
            <p class="schedule-clear-banner" hidden><span aria-hidden="true">✓</span> No heavy weeks</p>
            <ul class="schedule-week-list" aria-label="Semester weeks"></ul>
            <p class="schedule-week-hint">Tap a week to see why it is rated that way</p>
        `;

        const banner = weekScreen.querySelector<HTMLButtonElement>(".schedule-heavy-banner")!;
        const bannerText = weekScreen.querySelector<HTMLElement>(".schedule-heavy-label")!;
        const clearBanner = weekScreen.querySelector<HTMLElement>(".schedule-clear-banner")!;
        const list = weekScreen.querySelector<HTMLUListElement>(".schedule-week-list")!;

        const status = document.createElement("p");
        status.className = "schedule-week-status";
        status.setAttribute("role", "status");

        this.element.append(emptyScreen, weekScreen, status);

        let updateVersion = 0;
        this.update = async () => {
            const version = ++updateVersion;

            try {
                const data = await loadPlanner();
                if (version !== updateVersion) return;

                const bounds = semesterBounds();
                // every week of the semester, plus any week outside it that already holds something
                const starts = new Set(semesterWeekStarts(bounds));
                for (const start of data.buckets.keys()) starts.add(start);
                const ordered = [...starts].sort((a, b) => a - b);

                const rows = document.createDocumentFragment();
                let firstHeavy: WeekViewData | undefined;

                for (const weekStartMs of ordered) {
                    const events = data.buckets.get(weekStartMs) ?? [];
                    const startDate = new Date(weekStartMs).toISOString().slice(0, 10);
                    const label = weekLabel(weekStartMs, bounds.firstSunday);
                    const score = data.effectiveScore(weekStartMs, events);
                    const selection: WeekViewData = { events, label, startDate, rated: score };
                    const rating = week_rating_map(score);
                    if (rating === "HEAVY" && !firstHeavy) firstHeavy = selection;

                    const row = document.createElement("li");
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "schedule-week-row";
                    button.dataset.rating = rating;
                    button.setAttribute(
                        "aria-label",
                        `${label}, ${formatMonthDay.format(weekStartMs)}, ${rating_label(score)}`,
                    );
                    button.style.setProperty("--week-score", String(Math.max(3, Math.min(100, score)) / 100));
                    button.addEventListener("click", () => parent.setActive("weekview", selection));

                    const heading = document.createElement("span");
                    heading.className = "schedule-week-heading";
                    const title = document.createElement("strong");
                    title.textContent = label.replace(/\bweek\b/i, "Wk");
                    const date = document.createElement("span");
                    date.className = "schedule-week-date";
                    date.textContent = formatMonthDay.format(weekStartMs);
                    heading.append(title, date);

                    const meter = document.createElement("span");
                    meter.className = "schedule-week-meter";
                    const bar = document.createElement("span");
                    bar.className = "schedule-week-bar";
                    bar.setAttribute("aria-hidden", "true");
                    const ratingText = document.createElement("span");
                    ratingText.className = "schedule-week-rating";
                    ratingText.textContent = rating_label(score);
                    meter.append(bar, ratingText);

                    button.append(heading, meter);
                    row.appendChild(button);
                    rows.appendChild(row);
                }

                list.replaceChildren(rows);
                banner.hidden = !firstHeavy;
                banner.onclick = null;
                if (firstHeavy) {
                    const week = firstHeavy;
                    bannerText.textContent = `${week.label} looks heavy`;
                    banner.onclick = () => parent.setActive("weekview", week);
                }

                const hasAnything = data.raw.length > 0;
                clearBanner.hidden = !hasAnything || !!firstHeavy;
                emptyScreen.hidden = hasAnything;
                weekScreen.hidden = !hasAnything;
                status.textContent = "";
            } catch (error) {
                if (version !== updateVersion) return;
                console.error("Could not load semester weeks", error);
                status.textContent = "Couldn’t load semester weeks.";
            }
        };

        void this.update();
    }
}
