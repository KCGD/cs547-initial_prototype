import type { Commitment_t } from "../db/db";

export type Rated<T> = T & {
    rated: number;
}

export type CommitmentWeek = {
    events: Commitment_t[];
};

type WeekRater = (events: readonly Commitment_t[]) => number;

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

export function week_rating_map(score:number): "LOW" | "MEDIUM" | "HEAVY" {
    if(score < 30) return "LOW";
    if(score < 70) return "MEDIUM";
    return "HEAVY";
}

/** Plain-language label shown to users ("Light", "Medium", "Heavy"). */
export function rating_label(score:number): "Light" | "Medium" | "Heavy" {
    const rating = week_rating_map(score);
    return rating === "LOW" ? "Light" : rating === "MEDIUM" ? "Medium" : "Heavy";
}

const STEP_DAYS = { once: 0, daily: 1, weekly: 7, "bi-weekly": 14 } as const;

/**
 * Expands recurring commitments into one entry per occurrence (through `lastDate`),
 * so every week a meeting repeats counts toward that week's load.
 * Occurrences keep the series' _id. Dates listed in `skips` are left out.
 */
export function expand_commitments<T extends Commitment_t>(events: readonly T[], lastDate: string): T[] {
    const last = Date.parse(`${lastDate}T00:00:00Z`);
    const out: T[] = [];

    for (const event of events) {
        const step = STEP_DAYS[event.repeats] ?? 0;
        const first = Date.parse(`${event.date}T00:00:00Z`);
        if (step === 0 || !Number.isFinite(first) || !Number.isFinite(last) || first > last) {
            out.push(event);
            continue;
        }

        const skipped = new Set(event.skips ?? []);
        for (let time = first; time <= last; time += step * DAY_MS) {
            const date = new Date(time).toISOString().slice(0, 10);
            if (!skipped.has(date)) out.push({ ...event, date });
        }
    }
    return out;
}

function parseDateOnly(value: string): number {
    const date = new Date(`${value}T00:00:00Z`);
    const timestamp = date.getTime();

    if (
        !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(timestamp) ||
        date.toISOString().slice(0, 10) !== value
    ) {
        throw new RangeError(`Expected a valid YYYY-MM-DD date, got "${value}"`);
    }

    return timestamp;
}

export function rate_week(events: readonly Commitment_t[]): number {
    const weights = {
        Exam: { fixed: 16, flexible: 12 },
        Meeting: { fixed: 10, flexible: 7 },
    };

    const score = events.reduce((total, event) => {
        const weight = weights[event.type];
        return total + (event.movable ? weight.flexible : weight.fixed);
    }, 0);

    return Math.min(100, score);
}

export function create_week_rating (
    events: readonly Commitment_t[],
    start_date: string,
    rater: WeekRater = rate_week,
): Record<string, Rated<CommitmentWeek>> {
    const start = parseDateOnly(start_date);
    const weekOneSunday = start - new Date(start).getUTCDay() * DAY_MS;

    const eventsByWeek = new Map<number, Commitment_t[]>();
    let firstWeek = 0;
    let lastWeek = 0;

    for (const event of events) {
        const date = parseDateOnly(event.date);
        const week = Math.floor((date - weekOneSunday) / WEEK_MS);
        const bucket = eventsByWeek.get(week);

        if (bucket) {
            bucket.push(event);
        } else {
            eventsByWeek.set(week, [event]);
        }

        firstWeek = Math.min(firstWeek, week);
        lastWeek = Math.max(lastWeek, week);
    }

    const weeks: Record<string, Rated<CommitmentWeek>> = {};

    for (let week = firstWeek; week <= lastWeek; week++) {
        const label = week < 0 ? `Pre-sem week ${-week}` : `Week ${week + 1}`;
        const weekEvents = eventsByWeek.get(week) ?? [];
        const score = rater(weekEvents);

        if (!Number.isFinite(score)) {
            throw new RangeError(`Rater returned an invalid score for ${label}`);
        }

        weeks[label] = {
            events: weekEvents,
            rated: Math.max(0, Math.min(100, Math.round(score))),
        };
    }

    // remove empty weeks
    for(const k of Object.keys(weeks)) 
        if(weeks[k].events.length < 1) delete weeks[k];

    return weeks;
}