import type { Commitment_t } from "../../lib/db/db";
import { rating_label, week_rating_map } from "../../lib/planner/planner";
import {
    DAY,
    WEEK,
    dateKey,
    formatDay,
    loadPlanner,
    moveOccurrence,
    parseDate,
    semesterBounds,
    sunday,
    weekChoices,
    weekLabel,
    type MoveUndo,
    type PlannerData,
    type SavedCommitment,
} from "../../lib/planner/weeks";
import { Component } from "../component";
import type { MainComponent } from "../main_component";
import { showToast } from "../toast";
import { openWeekPicker } from "../week_picker";
import { dispatchPlannerUpdate, type WeekViewData } from "./week_view";

import "../../style/suggestions.css";

type Suggestion = {
    event: SavedCommitment;
    date: string;
    targetWeek: number;
    before: number;
    after: number;
};

type Selection = {
    start: number;
    label: string;
    dismissed: Set<string>;
    dates: Map<string, string>;
};

/** Occurrences of one recurring series share an _id, so the date is part of the key. */
const keyOf = (event: Commitment_t & { _id: string }) => `${event._id}@${event.date}`;

function comparisonBar(before: number, after: number, emphasizeAfter: boolean): HTMLElement {
    const meter = document.createElement("span");
    meter.className = "suggestions-meter";
    meter.setAttribute("aria-label", `Workload before ${before} of 100, after ${after} of 100`);
    meter.setAttribute("role", "img");

    const track = document.createElement("span");
    track.className = "suggestions-track";
    const scores = emphasizeAfter ? [before, after] : [after, before];
    for (const [index, score] of scores.entries()) {
        const bar = document.createElement("span");
        bar.className = index === 0 ? "suggestions-bar suggestions-faded" : "suggestions-bar";
        bar.dataset.rating = week_rating_map(score);
        bar.style.width = `${Math.max(4, Math.min(100, score))}%`;
        track.appendChild(bar);
    }

    const rating = document.createElement("span");
    rating.className = "suggestions-rating";
    rating.textContent = rating_label(emphasizeAfter ? after : before);
    meter.append(track, rating);
    return meter;
}

export class Suggestions extends Component {
    header = "Suggested Moves";

    constructor(element: HTMLElement, parent: MainComponent) {
        super(element);
        this.element.classList.add("suggestions-page");

        const content = document.createElement("div");
        content.className = "suggestions-content";
        content.hidden = true;
        content.innerHTML = `
            <p class="suggestions-intro"></p>
            <div class="suggestions-list"></div>
            <div class="suggestions-total"></div>
            <button type="button" class="suggestions-apply"></button>
            <p class="suggestions-status" role="status"></p>
        `;
        const intro = content.querySelector<HTMLElement>(".suggestions-intro")!;
        const list = content.querySelector<HTMLElement>(".suggestions-list")!;
        const total = content.querySelector<HTMLElement>(".suggestions-total")!;
        const apply = content.querySelector<HTMLButtonElement>(".suggestions-apply")!;
        const status = content.querySelector<HTMLElement>(".suggestions-status")!;

        let selection: Selection | undefined;
        let planner: PlannerData | undefined;
        let suggestions: Suggestion[] = [];
        let loading = false;
        let saving = false;
        let revision = 0;

        const makeButton = (label: string, className: string) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = className;
            button.textContent = label;
            button.disabled = loading || saving;
            return button;
        };

        const chooseWeek = (suggestion: Suggestion) => {
            if (!selection || !planner) return;
            const current = selection;
            openWeekPicker({
                title: `Move “${suggestion.event.name}” to`,
                note: "Bars show how loaded each week would be with it.",
                choices: weekChoices(planner, suggestion.event, suggestion.event.date),
                currentStart: current.start,
                suggestedStart: suggestion.targetWeek,
                onPick: (choice) => {
                    current.dates.set(keyOf(suggestion.event), choice.date);
                    render();
                },
            });
        };

        const render = () => {
            if (!selection || !planner) return;

            const current = selection;
            const data = planner;
            const bounds = semesterBounds();
            const { first, last, firstSunday } = bounds;
            const buckets = data.buckets;
            const effectiveScore = data.effectiveScore;

            const source = buckets.get(current.start) ?? [];
            const before = effectiveScore(current.start, source);
            const candidates = source.filter((event) => event.movable &&
                event._id && !current.dismissed.has(keyOf(event)));
            const planned = new Map<number, SavedCommitment[]>();

            const reserve = (event: SavedCommitment, date: string, start: number) => {
                const events = planned.get(start) ?? [...(buckets.get(start) ?? [])];
                events.push({ ...event, date });
                planned.set(start, events);
            };

            // Reserve dates the user picked before assigning automatic recommendations.
            for (const event of candidates) {
                const chosen = current.dates.get(keyOf(event));
                const date = chosen && parseDate(chosen);
                if (chosen && typeof date === "number") reserve(event, chosen, sunday(date));
            }

            suggestions = [];
            for (const event of candidates) {
                let targetDate = current.dates.get(keyOf(event));
                if (!targetDate) {
                    const sourceDate = parseDate(event.date)!;
                    const dayOffset = sourceDate - current.start;
                    let bestScore = Infinity;
                    let bestDistance = Infinity;

                    // look a few weeks back (front-load work) and a couple ahead, not at the far end of the semester
                    for (let start = firstSunday; start <= last; start += WEEK) {
                        if (start === current.start) continue;
                        if (start < current.start - 4 * WEEK || start > current.start + 2 * WEEK) continue;
                        const day = Math.min(Math.min(last, start + 6 * DAY),
                            Math.max(first, start + dayOffset));
                        const date = dateKey(day);
                        const events = planned.get(start) ?? buckets.get(start) ?? [];
                        const score = effectiveScore(start, [...events, { ...event, date }]);
                        const distance = Math.abs(day - sourceDate);
                        if (score < bestScore || (score === bestScore && distance < bestDistance)) {
                            bestScore = score;
                            bestDistance = distance;
                            targetDate = date;
                        }
                    }
                    if (targetDate) reserve(event, targetDate, sunday(parseDate(targetDate)!));
                }

                if (!targetDate) continue;
                const targetWeek = sunday(parseDate(targetDate)!);
                const targetEvents = buckets.get(targetWeek) ?? [];
                suggestions.push({
                    event,
                    date: targetDate,
                    targetWeek,
                    before: effectiveScore(targetWeek, targetEvents),
                    after: effectiveScore(targetWeek, [...targetEvents, { ...event, date: targetDate }]),
                });
            }

            const moving = new Set(suggestions.map(({ event }) => keyOf(event)));
            const after = effectiveScore(current.start, source.filter((event) => !moving.has(keyOf(event))));
            intro.textContent = suggestions.length > 0
                ? `${current.label} is ${rating_label(before).toLowerCase()}. These flexible commitments could move:`
                : "No moves suggested for this week. Mark items as “Can move” to get suggestions.";
            list.replaceChildren();

            for (const suggestion of suggestions) {
                const card = document.createElement("article");
                card.className = "suggestions-card";
                const name = document.createElement("h2");
                name.textContent = suggestion.event.name;
                const date = document.createElement("p");
                date.className = "suggestions-date";
                date.textContent = `${formatDay.format(parseDate(suggestion.event.date)!)}, now in ${current.label}`;

                const target = document.createElement("div");
                target.className = "suggestions-comparison";
                const targetLabel = document.createElement("span");
                targetLabel.textContent = `Move to ${weekLabel(suggestion.targetWeek, firstSunday, true)}`;
                const targetDate = document.createElement("small");
                targetDate.className = "suggestions-target-date";
                targetDate.textContent = formatDay.format(parseDate(suggestion.date)!);
                targetLabel.appendChild(targetDate);
                target.append(targetLabel, comparisonBar(suggestion.before, suggestion.after, false));

                const actions = document.createElement("div");
                actions.className = "suggestions-actions";
                const move = makeButton("Move", "suggestions-primary");
                move.addEventListener("click", () => void save([suggestion], false));
                const keep = makeButton("Keep", "suggestions-keep");
                keep.addEventListener("click", () => {
                    current.dismissed.add(keyOf(suggestion.event));
                    current.dates.delete(keyOf(suggestion.event));
                    render();
                });
                actions.append(move, keep);

                const choose = makeButton("Choose another week", "suggestions-choose");
                choose.addEventListener("click", () => chooseWeek(suggestion));
                card.append(name, date, target, actions, choose);
                list.appendChild(card);
            }

            const totalLabel = document.createElement("span");
            totalLabel.textContent = `${current.label} after changes`;
            total.replaceChildren(totalLabel, comparisonBar(before, after, true));
            apply.textContent = `Apply ${suggestions.length} ${suggestions.length === 1 ? "change" : "changes"}`;
            apply.disabled = loading || saving || suggestions.length === 0;
            content.hidden = false;
        };

        const save = async (moves: Suggestion[], leaveWhenDone: boolean) => {
            const current = selection;
            if (!current || saving || loading || moves.length === 0) return;
            saving = true;
            status.textContent = "";
            render();

            const undos: MoveUndo[] = [];
            let failed = 0;
            try {
                for (const move of moves) {
                    try {
                        undos.push(await moveOccurrence(move.event, move.event.date, move.date));
                        current.dates.delete(keyOf(move.event));
                    } catch (error) {
                        console.error("Could not move commitment", error);
                        current.dates.set(keyOf(move.event), move.date);
                        failed++;
                    }
                }

                ++revision;
                loading = false;
                if (failed > 0) {
                    status.textContent = `Couldn’t apply ${failed} of ${moves.length} changes. Try again.`;
                }
                if (undos.length > 0) {
                    try {
                        await dispatchPlannerUpdate(parent);
                    } catch (error) {
                        console.error("Could not refresh pages after moving commitments", error);
                    }
                }
            } finally {
                saving = false;
                render();
            }

            if (undos.length === 0) return;
            if (leaveWhenDone && failed === 0) parent.setActive("schedule");
            const only = moves.length === 1 ? moves[0] : undefined;
            const message = only
                ? `${only.event.name} moved to ${weekLabel(only.targetWeek, semesterBounds().firstSunday)}`
                : `${undos.length} ${undos.length === 1 ? "task" : "tasks"} moved out of ${current.label}`;
            showToast(message, {
                actionLabel: "Undo",
                onAction: async () => {
                    for (const undo of [...undos].reverse()) await undo();
                    await dispatchPlannerUpdate(parent);
                },
            });
        };

        apply.addEventListener("click", () => void save([...suggestions], true));

        this.update = async (week?: WeekViewData) => {
            if (week) {
                const provided = week.startDate && parseDate(week.startDate);
                const firstEvent = week.events.map((event) => parseDate(event.date))
                    .find((date) => date !== undefined);
                const date = typeof provided === "number" ? provided : firstEvent;
                const start = date === undefined ? undefined : sunday(date);

                if (start !== selection?.start) {
                    status.textContent = "";
                    selection = start === undefined ? undefined : {
                        start,
                        label: week.label ?? weekLabel(start, semesterBounds().firstSunday),
                        dismissed: new Set(),
                        dates: new Map(),
                    };
                }
            }

            const request = ++revision;
            if (!selection) {
                loading = false;
                content.hidden = true;
                return;
            }

            loading = true;
            render();

            try {
                const loaded = await loadPlanner();
                if (request === revision) {
                    planner = loaded;
                }
            } catch (error) {
                if (request === revision) {
                    console.error("Could not load commitments", error);
                    status.textContent = "Couldn’t load commitments.";
                }
            } finally {
                if (request === revision) {
                    loading = false;
                    render();
                }
            }
        };

        this.element.appendChild(content);
    }
}
