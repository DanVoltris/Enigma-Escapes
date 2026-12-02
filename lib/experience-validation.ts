import { isRoomIcon } from "./room-icons";
import { MIN_PARTY_SIZE } from "./pricing";
import { toMinutes, WEEKDAY_NAMES } from "./schedule";
import { publicImageBase } from "./storage";
import { periodsProblem } from "./time-periods";
import type { Experience, ScheduleMode, TimePeriod, Windows } from "./types";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

// dateTimes is optional: the room editor doesn't send it, and a save from there
// must not wipe a one-off slot somebody added for a particular day. Absent means
// "leave whatever is stored alone", not "clear it".
export type ExperienceInput = Omit<Experience, "id" | "sort" | "dateTimes"> & {
  sort?: number;
  dateTimes?: Record<string, string[]>;
};

// Generous: single days count too, and past ones linger until someone tidies up.
const MAX_PERIODS = 200;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

// Returns a clean ExperienceInput or a plain-language error message.
export function parseExperienceInput(raw: unknown): ExperienceInput | { error: string } {
  const d = raw as Record<string, unknown>;

  const name = typeof d.name === "string" ? d.name.trim() : "";
  if (!name || name.length > 80) return { error: "Give the experience a name (up to 80 characters)." };

  const location = typeof d.location === "string" ? d.location.trim() : "";
  if (!location || location.length > 80) return { error: "Enter a location name (up to 80 characters)." };

  const tagline = typeof d.tagline === "string" && d.tagline.trim() ? d.tagline.trim() : `Book ${name}.`;
  if (tagline.length > 140) return { error: "Keep the tagline under 140 characters." };

  const description = typeof d.description === "string" ? d.description.trim() : "";
  if (!description || description.length > 2000) {
    return { error: "Write a description customers will see (up to 2000 characters)." };
  }

  const durationMinutes = Number(d.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 240) {
    return { error: "Duration must be between 15 and 240 minutes." };
  }

  const capacity = Number(d.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
    return { error: "Capacity must be between 1 and 50." };
  }

  const minParty = Number(d.minParty);
  if (!Number.isInteger(minParty) || minParty < 1 || minParty > capacity) {
    return { error: `Minimum guests per booking must be between 1 and the capacity (${capacity}).` };
  }
  const maxParty = Number(d.maxParty);
  if (!Number.isInteger(maxParty) || maxParty < minParty || maxParty > capacity) {
    return { error: `Maximum guests per booking must be between the minimum (${minParty}) and the capacity (${capacity}).` };
  }
  const isPrivate = d.private === true || d.isPrivate === true;

  const depositPercent = Number(d.depositPercent);
  if (!Number.isFinite(depositPercent) || depositPercent < 0 || depositPercent > 100) {
    return { error: "Deposit must be between 0 and 100 percent (100 = full payment required)." };
  }

  const priceCents = Number(d.priceCents);
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 100000) {
    return { error: "Price per person must be between $0 and $1000." };
  }

  const scheduleMode: ScheduleMode =
    d.scheduleMode === "window" ? "window" : d.scheduleMode === "store" ? "store" : "times";

  // Interval only matters for window/store modes; validate it there.
  const rawInterval = Number(d.intervalMinutes);
  const intervalMinutes = Number.isInteger(rawInterval) ? rawInterval : 75;
  if (scheduleMode !== "times" && (intervalMinutes < 15 || intervalMinutes > 240)) {
    return { error: "Time between sessions must be between 15 and 240 minutes." };
  }

  // "times" mode needs an explicit list; other modes generate times.
  const times: string[] = [];
  if (scheduleMode === "times") {
    if (!Array.isArray(d.times) || d.times.length === 0) {
      return { error: "Add at least one daily start time, e.g. 10:00 or 19:30." };
    }
    for (const t of d.times) {
      if (typeof t !== "string" || !TIME_RE.test(t)) {
        return { error: `"${String(t)}" is not a valid time. Use 24-hour HH:MM, e.g. 09:30 or 19:00.` };
      }
      if (!times.includes(t)) times.push(t);
    }
    times.sort();
    if (times.length > 24) return { error: "That's too many start times — keep it to 24 per day." };
  }

  // "window" mode needs a per-weekday first/last (or closed) with ≥1 open day.
  const windows: Windows = {};
  if (scheduleMode === "window") {
    const raw = d.windows;
    if (!raw || typeof raw !== "object") {
      return { error: "Set the opening days and times for the weekly window." };
    }
    let anyOpen = false;
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[0-6]$/.test(k)) continue;
      const dw = v as { first?: unknown; last?: unknown; closed?: unknown };
      if (dw?.closed === true) {
        windows[k] = { first: "10:00", last: "20:00", closed: true };
        continue;
      }
      const first = typeof dw?.first === "string" && TIME_RE.test(dw.first) ? dw.first : null;
      const last = typeof dw?.last === "string" && TIME_RE.test(dw.last) ? dw.last : null;
      if (!first || !last) {
        return { error: `${WEEKDAY_NAMES[Number(k)]}: enter a valid first and last start time, or mark it closed.` };
      }
      if (toMinutes(last) < toMinutes(first)) {
        return { error: `${WEEKDAY_NAMES[Number(k)]}: the last start can't be before the first.` };
      }
      windows[k] = { first, last, closed: false };
      anyOpen = true;
    }
    if (!anyOpen) return { error: "Open on at least one day, or use specific times instead." };
  }

  const badgeBg = typeof d.badgeBg === "string" && HEX_RE.test(d.badgeBg) ? d.badgeBg : "#0B2540";
  const badgeFg = typeof d.badgeFg === "string" && HEX_RE.test(d.badgeFg) ? d.badgeFg : "#FFFFFF";

  // Only accept an image URL we produced (from our storage bucket); anything
  // else — including arbitrary external URLs — is rejected as null.
  let imageUrl: string | null = null;
  if (typeof d.imageUrl === "string" && d.imageUrl.startsWith(publicImageBase())) {
    imageUrl = d.imageUrl;
  }

  // A built-in icon, or none. Unknown keys are dropped rather than stored.
  // Absent = leave what is stored alone (and lets a venue without 0024 save).
  const icon = d.icon === undefined ? undefined : isRoomIcon(d.icon) ? d.icon : null;
  // Short name for the portal: letters and digits, up to 4, upper case. Absent
  // = leave it alone (and lets a venue without 0025 save).
  let abbrev: string | null | undefined;
  if (d.abbrev !== undefined) {
    const a = typeof d.abbrev === "string" ? d.abbrev.trim().toUpperCase() : "";
    if (a && !/^[A-Z0-9&]{1,4}$/.test(a)) return { error: "The short name can be up to 4 letters or numbers." };
    abbrev = a || null;
  }

  // The season a room runs in. Blank means always, which is most rooms.
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const season = (v: unknown, label: string): string | null | { error: string } => {
    if (v == null || v === "") return null;
    if (typeof v !== "string" || !DATE_RE.test(v)) return { error: `${label} must be a date, or left blank.` };
    return v;
  };
  const availableFrom = season(d.availableFrom, "The first date this room runs");
  if (availableFrom && typeof availableFrom === "object") return availableFrom;
  const availableTo = season(d.availableTo, "The last date this room runs");
  if (availableTo && typeof availableTo === "object") return availableTo;
  if (availableFrom && availableTo && availableTo < availableFrom) {
    return { error: "The last date this room runs is before the first one." };
  }

  // One-off starts, keyed by date. Left undefined when the caller doesn't send
  // them, so saving a room from the editor can't wipe a slot added for a day.
  let dateTimes: Record<string, string[]> | undefined;
  if (d.dateTimes && typeof d.dateTimes === "object") {
    dateTimes = {};
    for (const [day, list] of Object.entries(d.dateTimes as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: `"${day}" is not a valid date.` };
      if (!Array.isArray(list)) return { error: `${day}: the extra times must be a list.` };
      const clean = [...new Set(list.filter((t): t is string => typeof t === "string" && TIME_RE.test(t)))].sort();
      if (clean.length !== list.length) return { error: `${day}: every extra time must be a 24-hour HH:MM.` };
      if (clean.length > 0) dateTimes[day] = clean;
    }
  }

  // Different times for some dates. Absent leaves what's stored alone — the
  // form only sends them when there are some to save or some to clear.
  let timePeriods: TimePeriod[] | undefined;
  if (d.timePeriods !== undefined) {
    if (!Array.isArray(d.timePeriods)) return { error: "Different times must be a list." };
    if (d.timePeriods.length > MAX_PERIODS) return { error: `At most ${MAX_PERIODS} sets of different times.` };
    timePeriods = [];
    for (const raw of d.timePeriods as unknown[]) {
      const p = (raw ?? {}) as Record<string, unknown>;
      const from = typeof p.from === "string" && DATE_RE.test(p.from) ? p.from : null;
      const to = typeof p.to === "string" && DATE_RE.test(p.to) ? p.to : null;
      if (!from || !to) return { error: "Different times need a first and last day." };
      if (to < from) return { error: `Different times from ${from}: the last day is before the first.` };
      const list = Array.isArray(p.times) ? p.times : [];
      const clean = [...new Set(list.filter((t): t is string => typeof t === "string" && TIME_RE.test(t)))].sort();
      if (clean.length === 0) return { error: `Different times from ${from}: add at least one start time.` };
      timePeriods.push({ from, to, times: clean });
    }
    timePeriods.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? 1 : -1));
    const problem = periodsProblem(timePeriods);
    if (problem) return { error: problem };
  }

  return {
    name,
    location,
    tagline,
    description,
    durationMinutes,
    capacity,
    priceCents,
    minParty,
    maxParty,
    isPrivate,
    depositPercent,
    scheduleMode,
    times,
    intervalMinutes,
    windows,
    dateTimes,
    timePeriods,
    availableFrom: availableFrom as string | null,
    availableTo: availableTo as string | null,
    badgeBg,
    badgeFg,
    imageUrl,
    icon,
    abbrev,
    active: d.active !== false,
  };
}
