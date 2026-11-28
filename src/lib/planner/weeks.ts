import { semester_dates } from "../../const";
import {
    ensure_commitmentdb,
    ensure_overridedb,
    type Commitment_t,
} from "../db/db";
import { create_week_rating, expand_commitments } from "./planner";

export type SavedCommitment = Commitment_t & { _id: string };

export const DAY = 86_400_000;
export const WEEK = 7 * DAY;

export const formatDay = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
});
export const formatMonthDay = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
});

export function dateKey(date: number): string {
    return new Date(date).toISOString().slice(0, 10);
}

export function parseDate(value: string): number | undefined {
    if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const date = Date.parse(`${value}T00:00:00Z`);
    if (Number.isFinite(date) && dateKey(date) === value) return date;
}

export function sunday(date: number): number {
    return date - new Date(date).getUTCDay() * DAY;
}

export function weekLabel(start: number, semesterSunday: number, short = false): string {
    const offset = Math.round((start - semesterSunday) / WEEK);
    const title = short ? "Wk" : "Week";
    return offset < 0 ? `Pre-sem ${title} ${-offset}` : `${title} ${offset + 1}`;
}

export type SemesterBounds = {
    start: string;
    end: string;
    first: number;
    last: number;
    firstSunday: number;
};

export function semesterBounds(): SemesterBounds {
    const { start, end } = semester_dates();
    const first = parseDate(start)!;
    const last = parseDate(end)!;
    return { start, end, first, last, firstSunday: sunday(first) };
}

/** Every Sunday that starts a week of the semester. */
export function semesterWeekStarts(bounds = semesterBounds()): number[] {
    const starts: number[] = [];
    for (let start = bounds.firstSunday; start <= bounds.last; start += WEEK) starts.push(start);
    return starts;
}

export function scoreWeek(start: number, events: readonly Commitment_t[]): number {
    return events.length === 0
        ? 0
        : create_week_rating([...events], dateKey(start))["Week 1"]?.rated ?? 0;
}

export type PlannerData = {
    raw: SavedCommitment[];
    /** Recurring commitments expanded into one entry per occurrence. */
    occurrences: SavedCommitment[];
    overrides: Map<string, number>;
    buckets: Map<number, SavedCommitment[]>;
    /** User override if one was set, otherwise the calculated load. */
    effectiveScore: (start: number, events: readonly Commitment_t[]) => number;
};

export async function loadPlanner(): Promise<PlannerData> {
    const [raw, overrideDocs] = await Promise.all([
        ensure_commitmentdb().find({}) as Promise<SavedCommitment[]>,
        ensure_overridedb().find({}),
    ]);
    const overrides = new Map(overrideDocs.map(({ start_date, rating }) => [start_date, rating] as const));
    const occurrences = expand_commitments(raw, semesterBounds().end);
    const buckets = new Map<number, SavedCommitment[]>();

    for (const event of occurrences) {
        const date = parseDate(event.date);
        if (date === undefined) continue;
        const start = sunday(date);
        const bucket = buckets.get(start);
        if (bucket) bucket.push(event);
        else buckets.set(start, [event]);
    }

    return {
        raw,
        occurrences,
        overrides,
        buckets,
        effectiveScore: (start, events) => overrides.get(dateKey(start)) ?? scoreWeek(start, events),
    };
}

export type WeekChoice = {
    start: number;
    label: string;
    dateLabel: string;
    date: string;
    before: number;
    after: number;
};

/**
 * One row per semester week showing how loaded that week would be if `event`
 * were placed in it on the same weekday.
 */
export function weekChoices(data: PlannerData, event: Commitment_t, sourceDate: string): WeekChoice[] {
    const bounds = semesterBounds();
    const weekday = new Date(parseDate(sourceDate) ?? bounds.first).getUTCDay();

    return semesterWeekStarts(bounds).map((start) => {
        const day = Math.min(bounds.last, Math.max(bounds.first, start + weekday * DAY));
        const date = dateKey(day);
        const existing = data.buckets.get(start) ?? [];
        return {
            start,
            label: weekLabel(start, bounds.firstSunday, true),
            dateLabel: formatDay.format(day),
            date,
            before: data.effectiveScore(start, existing),
            after: data.effectiveScore(start, [...existing, { ...event, date }]),
        };
    });
}

/** What undoing a move needs to restore. */
export type MoveUndo = () => Promise<void>;

/**
 * Moves one occurrence of a commitment to `newDate`.
 * One-time commitments change date. For a recurring series, that single occurrence
 * is skipped and a one-time copy is created on the new date.
 */
export async function moveOccurrence(
    event: SavedCommitment,
    occurrenceDate: string,
    newDate: string,
): Promise<MoveUndo> {
    const db = ensure_commitmentdb();
    const stored = await db.findOne({ _id: event._id });
    if (!stored) throw new Error("Commitment changed before saving");

    if (stored.repeats === "once") {
        await db.update({ _id: stored._id }, { date: newDate });
        return async () => {
            await db.update({ _id: stored._id }, { date: stored.date });
        };
    }

    const previousSkips = [...(stored.skips ?? [])];
    await db.update({ _id: stored._id }, { skips: [...previousSkips, occurrenceDate] });
    const { _id: _ignored, skips: _skips, ...rest } = stored;
    const copy = await db.insert({ ...rest, repeats: "once", date: newDate });
    return async () => {
        await db.remove({ _id: copy._id });
        await db.update({ _id: stored._id }, { skips: previousSkips });
    };
}

export async function insertCommitments(items: Commitment_t[]): Promise<SavedCommitment[]> {
    const db = ensure_commitmentdb();
    const saved: SavedCommitment[] = [];
    for (const item of items) saved.push((await db.insert(item)) as SavedCommitment);
    return saved;
}

export async function removeCommitments(ids: string[]): Promise<void> {
    const db = ensure_commitmentdb();
    for (const id of ids) await db.remove({ _id: id });
}
