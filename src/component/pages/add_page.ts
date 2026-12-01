import { ensure_commitmentdb, type Commitment_t } from "../../lib/db/db";
import type { LsDb } from "../../lib/db/lsdb";
import { Component } from "../component";
import type { MainComponent } from "../main_component";
import { showToast } from "../toast";
import { removeCommitments, semesterBounds, formatMonthDay } from "../../lib/planner/weeks";
import { dispatchPlannerUpdate } from "./week_view";

import "../../style/add.css";

/** First date on or after the semester start that falls on `weekday`, so a weekly meeting repeats all semester. */
function firstWeekdayDate(weekday: number): string {
    const { first } = semesterBounds();
    const offset = (weekday - new Date(first).getUTCDay() + 7) % 7;
    return new Date(first + offset * 86_400_000).toISOString().slice(0, 10);
}

export class AddPage extends Component {
    private db: LsDb<Commitment_t> = ensure_commitmentdb();
    private pending: Commitment_t[] = [];

    header = "Add Commitment";

    constructor(element: HTMLElement, parent: MainComponent) {
        super(element);
        this.element.classList.add("add-commitment");

        const form = document.createElement("form");
        form.noValidate = true;
        form.innerHTML = `
            <fieldset class="add-fields">
                <fieldset class="add-options add-type">
                    <legend>Commitment type</legend>
                    <label>
                        <input type="radio" name="type" value="Exam" checked>
                        <span>Exam</span>
                    </label>
                    <label>
                        <input type="radio" name="type" value="Meeting">
                        <span>Meeting</span>
                    </label>
                </fieldset>

                <label class="add-field">
                    <span>Name</span>
                    <input type="text" name="name" required>
                </label>

                <label class="add-field" data-repeats hidden>
                    <span>Repeats</span>
                    <select name="repeats">
                        <option value="once" selected>Once</option>
                        <option value="daily">Every day</option>
                        <option value="weekly">Every week</option>
                        <option value="bi-weekly">Every two weeks</option>
                    </select>
                </label>

                <div class="add-date-time">
                    <label class="add-field" data-date>
                        <span>Date</span>
                        <input type="date" name="date" required>
                    </label>

                    <label class="add-field" data-day hidden>
                        <span>Day</span>
                        <select name="day" required>
                            <option value="" selected disabled>Select a day</option>
                            <option value="0">Sun</option>
                            <option value="1">Mon</option>
                            <option value="2">Tue</option>
                            <option value="3">Wed</option>
                            <option value="4">Thu</option>
                            <option value="5">Fri</option>
                            <option value="6">Sat</option>
                        </select>
                    </label>

                    <label class="add-field" data-time hidden>
                        <span>Time (optional)</span>
                        <input type="time" name="time" step="60">
                    </label>
                </div>

                <fieldset class="add-options">
                    <legend>Can this move?</legend>
                    <label>
                        <input type="radio" name="movable" value="false" checked>
                        <span>No, it is fixed</span>
                    </label>
                    <label>
                        <input type="radio" name="movable" value="true">
                        <span>Yes, it can move</span>
                    </label>
                    <p class="add-help">Fixed items stay put. Items that can move may be suggested for lighter weeks.</p>
                </fieldset>

                <section class="add-queue">
                    <h2>Added so far</h2>
                    <ul></ul>
                </section>

                <div class="add-actions">
                    <button type="button">Save and add another</button>
                    <button type="submit">Save and add all commitments</button>
                    <p class="add-help add-submit-help" hidden>Nothing is saved until you choose what to do.</p>
                </div>
            </fieldset>
            <p class="add-status" role="status"></p>
        `;

        const fields = form.querySelector<HTMLFieldSetElement>(".add-fields")!;
        const nameInput = form.querySelector<HTMLInputElement>('[name="name"]')!;
        const dateInput = form.querySelector<HTMLInputElement>('[name="date"]')!;
        const meetingRadio = form.querySelector<HTMLInputElement>('[name="type"][value="Meeting"]')!;
        const repeatsInput = form.querySelector<HTMLSelectElement>('[name="repeats"]')!;
        const dayInput = form.querySelector<HTMLSelectElement>('[name="day"]')!;
        const timeInput = form.querySelector<HTMLInputElement>('[name="time"]')!;
        const repeatsField = form.querySelector<HTMLElement>("[data-repeats]")!;
        const dateField = form.querySelector<HTMLElement>("[data-date]")!;
        const dayField = form.querySelector<HTMLElement>("[data-day]")!;
        const timeField = form.querySelector<HTMLElement>("[data-time]")!;
        const queue = form.querySelector<HTMLElement>(".add-queue")!;
        const list = form.querySelector<HTMLUListElement>(".add-queue > ul")!;
        const status = form.querySelector<HTMLParagraphElement>(".add-status")!;
        const addAnother = form.querySelector<HTMLButtonElement>('.add-actions button[type="button"]')!;
        const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        const submitHelp = form.querySelector<HTMLElement>(".add-submit-help")!;
        const bounds = semesterBounds();
        const boundsText = `${formatMonthDay.format(bounds.first)} to ${formatMonthDay.format(bounds.last)}`;
        dateInput.min = bounds.start;
        dateInput.max = bounds.end;
        dateInput.title = `Pick a date between ${boundsText}`;

        if (dateInput.type === "text") {
            dateInput.placeholder = "YYYY-MM-DD";
        }
        if (timeInput.type === "text") {
            timeInput.placeholder = "HH:mm";
        }

        const dateFormat = new Intl.DateTimeFormat("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            timeZone: "UTC",
        });

        const getRepeats = (): Commitment_t["repeats"] =>
            meetingRadio.checked
                ? (repeatsInput.value as Commitment_t["repeats"])
                : "once";

        const usesWeekday = () => {
            const repeats = getRepeats();
            return repeats === "weekly" || repeats === "bi-weekly";
        };

        const syncFields = () => {
            const meeting = meetingRadio.checked;
            const weekday = usesWeekday();

            form.classList.toggle("is-meeting", meeting);
            repeatsField.hidden = !meeting;
            dateField.hidden = weekday;
            dayField.hidden = !weekday;
            timeField.hidden = !meeting;

            addAnother.hidden = meeting;
            queue.hidden = meeting && this.pending.length === 0;
            const previewsImpact = meeting && getRepeats() === "once" && this.pending.length === 0;
            submit.textContent = previewsImpact
                ? "Check impact"
                : meeting && this.pending.length === 0
                    ? "Save meeting"
                    : "Save and add all commitments";
            submitHelp.hidden = !previewsImpact;
        };

        const renderPending = () => {
            list.replaceChildren();

            this.pending.forEach((commitment, index) => {
                const row = document.createElement("li");

                const label = document.createElement("span");
                const date = dateFormat.format(new Date(`${commitment.date}T00:00:00Z`));
                label.textContent = `${commitment.name}, ${date}`;
                label.title = label.textContent;

                const remove = document.createElement("button");
                remove.type = "button";
                remove.textContent = "×";
                remove.setAttribute("aria-label", `Remove ${label.textContent}`);
                remove.addEventListener("click", () => {
                    this.pending.splice(index, 1);
                    renderPending();
                    status.textContent = "";
                });

                row.append(label, remove);
                list.appendChild(row);
            });
            syncFields();
        };

        const readDraft = (): Commitment_t | null => {
            const name = nameInput.value.trim();
            nameInput.setCustomValidity(name ? "" : "Enter a commitment name.");
            if (!nameInput.reportValidity()) return null;

            const meeting = meetingRadio.checked;
            let date: string;

            if (usesWeekday()) {
                if (!dayInput.reportValidity()) return null;
                date = firstWeekdayDate(Number(dayInput.value));
            } else {
                date = dateInput.value.trim();
                const parsed = new Date(`${date}T00:00:00Z`);
                const validDate =
                    /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) &&
                    !Number.isNaN(parsed.getTime()) &&
                    parsed.toISOString().slice(0, 10) === date;

                const inSemester = validDate && date >= bounds.start && date <= bounds.end;

                dateInput.setCustomValidity(
                    !validDate
                        ? "Enter a valid date."
                        : inSemester ? "" : `Pick a date this semester (${boundsText}).`,
                );
                if (!dateInput.reportValidity()) return null;
            }

            let time: string | null = null;
            if (meeting) {
                const enteredTime = timeInput.value.trim();
                const validTime =
                    !timeInput.validity.badInput &&
                    (enteredTime === "" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(enteredTime));

                timeInput.setCustomValidity(validTime ? "" : "Enter a valid time.");
                if (!timeInput.reportValidity()) return null;
                time = enteredTime || null;
            }

            const data = new FormData(form);
            return {
                type: meeting ? "Meeting" : "Exam",
                name,
                date,
                movable: data.get("movable") === "true",
                repeats: getRepeats(),
                time,
            };
        };

        const clearDraft = () => {
            nameInput.value = "";
            dateInput.value = "";
            dayInput.value = "";
            timeInput.value = "";
        };

        const queueDraft = () => {
            const draft = readDraft();
            if (!draft) return false;
            this.pending.push(draft);

            clearDraft();
            renderPending();
            return true;
        };

        nameInput.addEventListener("input", () => nameInput.setCustomValidity(""));
        dateInput.addEventListener("input", () => dateInput.setCustomValidity(""));
        timeInput.addEventListener("input", () => timeInput.setCustomValidity(""));

        form.addEventListener("change", (event) => {
            const input = event.target;
            if (
                input === repeatsInput ||
                (input instanceof HTMLInputElement && input.name === "type")
            ) {
                syncFields();
            }
        });

        addAnother.addEventListener("click", () => {
            status.textContent = "";
            if (queueDraft()) nameInput.focus();
        });

        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (fields.disabled) return;

            status.textContent = "";
            const hasDraft =
                nameInput.value !== "" ||
                (usesWeekday()
                    ? dayInput.value !== ""
                    : dateInput.value !== "" || dateInput.validity.badInput) ||
                (meetingRadio.checked &&
                    (timeInput.value !== "" || timeInput.validity.badInput));

            // a single one-time meeting is previewed before it is added
            if (meetingRadio.checked && getRepeats() === "once" && this.pending.length === 0) {
                const draft = readDraft();
                if (!draft) return;
                clearDraft();
                syncFields();
                parent.setActive("impact", draft);
                return;
            }

            if ((hasDraft || this.pending.length === 0) && !queueDraft()) return;

            const pendingAtStart = this.pending.length;
            const savedIds: string[] = [];
            let failed = false;
            fields.disabled = true;
            try {
                while (this.pending.length > 0) {
                    const saved = await this.db.insert(this.pending[0]);
                    savedIds.push(saved._id);
                    this.pending.shift();
                    renderPending();
                }
            } catch (error) {
                failed = true;
                console.error("Could not save commitment", error);
                status.textContent = "Couldn’t save the remaining commitments. Try again.";
            } finally {
                fields.disabled = false;
            }

            if (savedIds.length === 0) return;
            try {
                await dispatchPlannerUpdate(parent);
            } catch (error) {
                console.error("Could not refresh pages after saving commitments", error);
            }



            // show the result instead of leaving the user on a blank form
            if (!failed) parent.setActive("commitments");

            const count = savedIds.length;
            showToast(
                `${count} ${count === 1 ? "commitment" : "commitments"} saved${failed ? ` (${pendingAtStart - count} not saved)` : ""}`,
                {
                    actionLabel: "Undo",
                    onAction: async () => {
                        await removeCommitments(savedIds);
                        await dispatchPlannerUpdate(parent);
                    },
                },
            );
        });

        syncFields();
        this.element.appendChild(form);
    }
}
