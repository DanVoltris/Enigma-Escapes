"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import DatePicker from "@/components/DatePicker";
import SingleSelect from "@/components/SingleSelect";
import { addDaysISO, formatDateLong, formatMoney, formatTime, todayISO } from "@/lib/format";
import { CORPORATE_LEAD_IN_MINUTES, STAFF_BOOKING_WINDOW_DAYS } from "@/lib/pricing";
import { minutesOfTime, minutesToTime, STAFF_OVER_LIMIT } from "@/lib/capacity";
import { promoOffLabel } from "@/lib/promo-label";
import { promoCovers, promoLimited, promoScopeLabel, type PromoScope } from "@/lib/promo-dates";

// Staff can book walk-ins of any size; the 4-person minimum is customer-only.
const WALK_IN_MIN = 1;

// Sentinel value for the "Custom time…" entry in the time dropdown.
const CUSTOM = "__custom";

type Exp = {
  id: string;
  name: string;
  location: string;
  priceCents: number;
  capacity: number;
  // The published limit — what the website would allow. Older payloads don't
  // carry it, so capacity stands in.
  maxParty?: number;
  times: string[];
  // Published times that can't take a booking right now, with why — "booked",
  // "blocked off" — so the picker can say so instead of the save failing.
  unavailable?: Record<string, string>;
};

// What the room is sold for, which is what the desk is being allowed to exceed.
const publishedMax = (exp: { maxParty?: number; capacity: number }): number => exp.maxParty ?? exp.capacity;

// The first start time on the day that a booking could actually go into. What
// a fresh row and a room switch default to: defaulting to times[0] put the
// desk on a booked slot whenever the day's first session had gone.
const firstFreeTime = (exp: Exp | undefined): string =>
  exp?.times.find((t) => !exp.unavailable?.[t]) ?? "";
type KnownCustomer = { firstName: string; lastName: string; email: string; phone: string };

// One room on the booking. A group often takes two — same reference, one total,
// one payment — so this is a list rather than a single room/date/time.
// `key` only exists to keep React rows stable while they're being edited.
type Session = {
  key: number;
  roomId: string;
  date: string;
  time: string;
  quantity: number;
  // Set once someone gives this room a date of its own. Until then it follows
  // the first room, because a group taking two rooms is coming on one visit.
  ownDate?: boolean;
  // The desk typed this start time rather than picking it off the room's
  // schedule. Kept per row: one room of a booking can run off-grid while the
  // others sit on their published times.
  timeCustom?: boolean;
};

// "today · 7:00 pm", "Fri 27 Nov 2026 · 7:00 pm", or the dates when rooms differ.
function buttonWhen(sessions: Session[], today: string): string {
  const dates = [...new Set(sessions.map((x) => x.date))].sort();
  const label = (d: string) => (d === today ? `TODAY (${formatDateLong(d)})` : formatDateLong(d));
  if (dates.length !== 1) return dates.map(label).join(" + ");
  const times = [...new Set(sessions.map((x) => x.time).filter(Boolean))];
  return times.length === 1 ? `${label(dates[0])} · ${formatTime(times[0])}` : label(dates[0]);
}

// The form as it's being filled in, kept on this device (localStorage) until
// the booking is saved. Two hours is long enough for a phone call and short
// enough that tomorrow's shift doesn't open on yesterday's half-finished one.
const DRAFT_KEY = "voltris-walkin-draft";
const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;
type Draft = {
  sessions: Session[];
  pickedDates: Record<number, string>;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  corporate: boolean;
  leadIn: string;
  paymentOption: "full" | "none";
};
function isBlank(d: Draft): boolean {
  return (
    !d.firstName && !d.lastName && !d.email && !d.phone && Object.keys(d.pickedDates).length === 0 && !d.corporate
  );
}
function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const { at, draft } = JSON.parse(raw) as { at: number; draft: Draft };
    if (!draft || !Array.isArray(draft.sessions) || draft.sessions.length === 0) return null;
    if (Date.now() - at > DRAFT_TTL_MS || isBlank(draft)) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}
function writeDraft(draft: Draft): void {
  try {
    if (isBlank(draft)) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), draft }));
  } catch {
    // Private browsing or storage full: the form still works, it just won't survive a reload.
  }
}
function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* nothing to clear */
  }
}

// Sessions left on a day that has passed move to the new today; the time is
// cleared with them because the new day runs a different schedule. Exported so
// the rollover can be checked without waiting for midnight.
export function rollForward(sessions: Session[], today: string): Session[] {
  return sessions.map((x) => (x.date < today ? { ...x, date: today, time: "", timeCustom: false } : x));
}

// onRoomChange lets the page react to the chosen experience — the on-shift
// panel above the form uses it to highlight who can run that room.
export type WalkInPreset = { roomId: string; date: string; time: string };

export default function WalkInForm({
  onRoomChange,
  corporateFeeCents,
  minChargedGuests,
  preset,
}: {
  onRoomChange?: (roomId: string) => void;
  // A session picked on the Calendar ("Book now" in its panel): the form opens
  // on that room, day and time instead of a blank row or a saved draft.
  preset?: WalkInPreset | null;
  corporateFeeCents: number; // this venue's, from Settings → Taxes & fees
  // The smallest party the venue charges for (0 = no minimum). A pair booked at
  // a venue with a minimum of three pays for three, here and at save time.
  minChargedGuests: number;
}) {
  const router = useRouter();
  // Live, not frozen at page load. The desk leaves this form open, and a form
  // opened at 11:55 PM was still offering yesterday when submitted at 12:05 AM —
  // the server rejects the date as past, which reads as the form breaking.
  const [today, setToday] = useState(todayISO());

  // Room lists are per-date: a room runs different hours on a Friday than a
  // Sunday, so each session's date gets its own fetch, cached by date.
  const [expByDate, setExpByDate] = useState<Record<string, Exp[]>>({});
  const [sessions, setSessions] = useState<Session[]>([
    { key: 1, roomId: "", date: today, time: "", quantity: 2 },
  ]);
  const nextKey = useRef(2);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  // No deposit option at the desk — taken out on request. The customer-facing
  // checkout still offers one, so nothing changes for online bookings.
  //
  // Defaults to nothing taken: the money is usually collected after the booking
  // is made, and a default of "paid in full" quietly writes off a payment
  // nobody made. Owing money that has been paid is a question at the desk;
  // being marked paid when you haven't is a loss that never gets noticed.
  const [paymentOption, setPaymentOption] = useState<"full" | "none">("none");
  // Codes applied at the desk — one promo/reward (a percentage off) and one
  // gift voucher (a prepaid balance, spent as payment) can go on the same
  // booking, like at the online checkout. Checked against /api/promo the
  // moment they're applied, so a bad code is heard about before the customer's
  // details are typed in; the booking endpoint re-validates them regardless.
  const [codeInput, setCodeInput] = useState("");
  // roomIds/roomNames: a code limited to some rooms (empty = every room).
  const [appliedCode, setAppliedCode] = useState<{
    code: string;
    percentOff: number;
    amountOffCents: number; // a dollar code; 0 = percentage
    amountPerPerson: boolean;
    roomIds: string[];
    roomNames: string[];
    playFrom: string | null; // game dates it covers; null = open
    playUntil: string | null;
  } | null>(null);
  const [appliedVoucher, setAppliedVoucher] = useState<{ code: string; remainingCents: number } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const presetPending = useRef<WalkInPreset | null>(null);
  const [saving, setSaving] = useState(false);
  const [rolledOver, setRolledOver] = useState(false);
  // A booking for today asks once before it's made — a future date that had
  // somehow fallen back to today was being saved without anyone noticing.
  const [askToday, setAskToday] = useState(false);
  const todayConfirmed = useRef(false);
  // The form is kept on this device while it's filled in, so a reload (an iPad
  // tab put to sleep and woken) brings it back instead of a blank form on today.
  const [restored, setRestored] = useState(false);
  // Saving starts only after the kept copy (if any) has been read back —
  // otherwise the blank first render overwrote it before it could be restored.
  const [draftReady, setDraftReady] = useState(false);
  // A corporate event: one fee for the booking, the rooms at their usual price,
  // and the group arriving early for team building somewhere other than a room.
  const [corporate, setCorporate] = useState(false);
  const [leadIn, setLeadIn] = useState(String(CORPORATE_LEAD_IN_MINUTES));
  // Off-grid start, allowed only for corporate events. Empty = use the room's
  // published times as normal.
  const [customTime, setCustomTime] = useState("");
  // What the desk actually chose in the date picker, per row. Kept so a date
  // that changes by any other route can be caught before the booking is made
  // rather than discovered afterwards.
  const pickedDates = useRef<Record<number, string>>({});

  // Customer lookup: typing 2+ characters in ANY customer field (name, email,
  // phone) suggests known customers; picking one fills all four fields.
  // Suppressed right after a pick until they type again.
  type LookupField = "firstName" | "lastName" | "email" | "phone";
  const [suggestions, setSuggestions] = useState<KnownCustomer[]>([]);
  const [lookupField, setLookupField] = useState<LookupField | null>(null);
  const [justPicked, setJustPicked] = useState(false);
  const fieldValues: Record<LookupField, string> = { firstName, lastName, email, phone };
  const lookupQuery = lookupField ? fieldValues[lookupField].trim() : "";

  useEffect(() => {
    if (!lookupField || lookupQuery.length < 2 || justPicked) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/manager/customers/search?q=${encodeURIComponent(lookupQuery)}`)
        .then((r) => r.json())
        .then((d) => setSuggestions((d.customers ?? []) as KnownCustomer[]))
        .catch(() => setSuggestions([]));
    }, 200);
    return () => clearTimeout(t);
  }, [lookupQuery, lookupField, justPicked]);

  function pickCustomer(c: KnownCustomer) {
    setFirstName(c.firstName);
    setLastName(c.lastName);
    setEmail(c.email);
    setPhone(c.phone);
    setJustPicked(true);
    setLookupField(null);
    setSuggestions([]);
  }

  // Shared props for a lookup-enabled input, plus the dropdown it anchors.
  const lookupProps = (field: LookupField, setter: (v: string) => void) => ({
    autoComplete: "off" as const,
    "aria-autocomplete": "list" as const,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setter(e.target.value);
      setLookupField(field);
      setJustPicked(false);
    },
    onFocus: () => setLookupField(field),
    onBlur: () => setTimeout(() => setLookupField((f) => (f === field ? null : f)), 150),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") setLookupField(null);
    },
  });
  const lookupList = (field: LookupField) =>
    lookupField === field && suggestions.length > 0 ? (
      <ul className="cust-lookup-list" role="listbox" aria-label="Known customers">
        {suggestions.map((c) => (
          <li key={c.email}>
            <button type="button" role="option" aria-selected="false" onMouseDown={() => pickCustomer(c)}>
              <strong>
                {c.firstName} {c.lastName}
              </strong>
              <span className="sub">
                {c.email}
                {c.phone ? ` · ${c.phone}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    ) : null;

  // Watch for the venue day rolling over while the form sits open. Anything
  // still pointing at a day that has now passed is moved forward — leaving it
  // would only fail at the point of saving, after the customer's details have
  // been typed in.
  useEffect(() => {
    const tick = setInterval(() => {
      const now = todayISO();
      setToday((was) => {
        if (was === now) return was;
        setSessions((prev) => rollForward(prev, now));
        setRolledOver(true);
        return now;
      });
    }, 60_000);
    return () => clearInterval(tick);
  }, []);

  // Bring back a form that was being filled in on this device. Run after the
  // first render so the server-rendered page and the browser agree.
  useEffect(() => {
    if (preset && preset.date >= todayISO()) {
      // Booking a particular session from the Calendar starts a fresh booking
      // for it — a half-finished one from earlier would put the wrong
      // customer on it. The date counts as picked, so the date guard on save
      // still checks it.
      clearDraft();
      setSessions([{ key: 1, roomId: preset.roomId, date: preset.date, time: preset.time, quantity: 2 }]);
      pickedDates.current = { 1: preset.date };
      presetPending.current = preset;
      // Once only: drop ?room=&date=&time= from the address, so a reload (an
      // iPad waking a sleeping tab) brings back what was typed since rather
      // than starting this session's booking over.
      window.history.replaceState(null, "", window.location.pathname);
      setDraftReady(true);
      return;
    }
    const draft = readDraft();
    if (draft) {
      const now = todayISO();
      const rolled = rollForward(draft.sessions, now);
      setSessions(rolled);
      nextKey.current = Math.max(nextKey.current, ...rolled.map((x) => x.key + 1));
      pickedDates.current = draft.pickedDates ?? {};
      setFirstName(draft.firstName);
      setLastName(draft.lastName);
      setEmail(draft.email);
      setPhone(draft.phone);
      setCorporate(draft.corporate);
      setLeadIn(draft.leadIn);
      setPaymentOption(draft.paymentOption);
      setRestored(true);
      if (rolled.some((x, i) => x.date !== draft.sessions[i]?.date)) setRolledOver(true);
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    writeDraft({
      sessions,
      pickedDates: pickedDates.current,
      firstName,
      lastName,
      email,
      phone,
      corporate,
      leadIn,
      paymentOption,
    });
  }, [draftReady, sessions, firstName, lastName, email, phone, corporate, leadIn, paymentOption]);

  // A changed date needs confirming again if it lands on today.
  const datesKey = sessions.map((x) => x.date).join(",");
  useEffect(() => {
    todayConfirmed.current = false;
    setAskToday(false);
  }, [datesKey]);

  function startOver() {
    clearDraft();
    window.location.reload();
  }

  // Every date in play gets its room list fetched once and kept. Stale
  // responses are ignored, so stepping through dates can't leave one day's
  // times sitting under another day's rooms.
  const dates = sessions.map((x) => x.date).join(",");
  useEffect(() => {
    let current = true;
    const wanted = [...new Set(dates.split(",").filter(Boolean))];
    for (const d of wanted) {
      if (expByDate[d]) continue;
      fetch(`/api/manager/experiences/list?date=${encodeURIComponent(d)}`)
        .then((r) => r.json())
        .then((res) => {
          if (!current) return;
          setExpByDate((prev) => ({ ...prev, [d]: (res.experiences ?? []) as Exp[] }));
        })
        .catch(() => {
          if (current) setError("Could not load experiences. Reload the page.");
        });
    }
    return () => {
      current = false;
    };
  }, [dates, expByDate]);

  // The Calendar only offers Book now on an open session, but it can be taken
  // between the click and the form loading. The row below then moves to the
  // room's first free time, and that must not happen quietly — the desk would
  // save a walk-in at a time nobody asked for.
  useEffect(() => {
    const p = presetPending.current;
    const list = p && expByDate[p.date];
    if (!p || !list) return;
    presetPending.current = null;
    const room = list.find((e) => e.id === p.roomId);
    if (!room) return;
    const why = !room.times.includes(p.time) ? "isn't one of its times that day" : room.unavailable?.[p.time];
    if (why) {
      const phrase = why === "booked" ? "is already booked" : why.startsWith("isn't") ? why : `is ${why}`;
      setPresetNote(
        `${room.name} at ${formatTime(p.time)} ${phrase}, so the form has moved to another time — check it before saving.`
      );
    }
  }, [expByDate]);

  const roomsFor = (d: string): Exp[] => expByDate[d] ?? [];
  const expFor = (x: Session): Exp | undefined => roomsFor(x.date).find((e) => e.id === x.roomId);

  // Fill in a room and a time as soon as the list for that date arrives, and
  // correct any time that doesn't exist on the newly chosen day.
  useEffect(() => {
    setSessions((prev) => {
      let touched = false;
      const next = prev.map((x) => {
        const list = expByDate[x.date];
        if (!list || list.length === 0) return x;
        const room = list.find((e) => e.id === x.roomId) ?? list[0];
        // A corporate event, and any row switched to a custom time, set their
        // own start and aren't held to the room's published times, so leave
        // them alone — snapping them back to the grid was silently undoing the
        // time the desk had just typed.
        const time =
          corporate || x.timeCustom
            ? x.time
            : room.times.includes(x.time) && !room.unavailable?.[x.time]
              ? x.time
              : firstFreeTime(room);
        if (room.id === x.roomId && time === x.time) return x;
        touched = true;
        return { ...x, roomId: room.id, time };
      });
      return touched ? next : prev;
    });
    // Also runs when a row's date or room changes, not just when a new date's
    // list lands — otherwise switching to a date already fetched leaves the old
    // day's time sitting there. Returning `prev` untouched makes this a no-op,
    // so there's no loop.
  }, [expByDate, sessions, corporate]);

  // The on-shift panel above highlights whoever can run the first room.
  const leadRoom = sessions[0]?.roomId;
  useEffect(() => {
    if (leadRoom) onRoomChange?.(leadRoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback is the caller's, not a trigger
  }, [leadRoom]);

  const update = (key: number, patch: Partial<Session>) =>
    setSessions((prev) => prev.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  // Rooms follow the first one's date until one is deliberately moved.
  //
  // The second room is seeded with the first one's date, so changing only the
  // row you clicked left the other quietly sitting on today and half the
  // booking was made for the wrong day. Matching on the old date instead was
  // worse — every row matches at the start, so nothing could ever be separated.
  const changeDate = (key: number, next: string) => {
    pickedDates.current[key] = next;
    setSessions((prev) => {
      const first = prev[0];
      const movingFirst = first?.key === key;
      return prev.map((x) => {
        if (x.key === key) return { ...x, date: next, ownDate: movingFirst ? x.ownDate : true };
        // The rest follow only when the first room moves, and only while they
        // haven't been given a date of their own.
        // Rows dragged along by the first one count as chosen too — the desk
        // moved them on purpose, just with one click.
        if (movingFirst && !x.ownDate) {
          pickedDates.current[x.key] = next;
          return { ...x, date: next };
        }
        return x;
      });
    });
  };

  const addSession = () => {
    const last = sessions[sessions.length - 1];
    const date = last?.date ?? today;
    // Seeded from the last row — a second room is nearly always the same day for
    // the same group — and defaulted to a room they haven't already got, since
    // the same room twice at the same time is the one thing they can't have.
    const used = new Set(sessions.filter((x) => x.date === date).map((x) => x.roomId));
    const list = expByDate[date] ?? [];
    const room = list.find((e) => !used.has(e.id)) ?? list[0];
    setSessions((prev) => [
      ...prev,
      {
        key: nextKey.current++,
        roomId: room?.id ?? "",
        date,
        // Every room of a corporate event runs at the one time the event does.
        time: corporate ? (last?.time ?? "") : firstFreeTime(room),
        quantity: last?.quantity ?? 2,
      },
    ]);
  };

  const removeSession = (key: number) => setSessions((prev) => prev.filter((x) => x.key !== key));

  const chargedFor = (quantity: number) => Math.max(quantity, minChargedGuests);
  const roomsTotal = sessions.reduce((sum, x) => {
    const exp = expFor(x);
    return sum + (exp ? exp.priceCents * chargedFor(x.quantity) : 0);
  }, 0);
  // The fee is charged once for the booking, however many rooms it holds.
  const subtotal = roomsTotal + (corporate ? corporateFeeCents : 0);
  // Preview only — the server reprices from the database at save time, with the
  // same rounding. A promo's cut of the corporate fee is left out here (the
  // preview can't tell a promo from a reward code), so it can only understate.
  // A code limited to some rooms or game dates only discounts those sessions.
  const codeScope: PromoScope = appliedCode
    ? { roomIds: appliedCode.roomIds, playFrom: appliedCode.playFrom, playUntil: appliedCode.playUntil }
    : { roomIds: [] };
  const covered = (x: (typeof sessions)[number]) => {
    const exp = expFor(x);
    return !!exp && promoCovers(codeScope, { roomId: exp.id, date: x.date });
  };
  const discountable = promoLimited(codeScope)
    ? sessions.reduce((sum, x) => {
        const exp = expFor(x);
        return sum + (exp && covered(x) ? exp.priceCents * chargedFor(x.quantity) : 0);
      }, 0)
    : roomsTotal;
  const discount = !appliedCode
    ? 0
    : appliedCode.amountOffCents > 0
      ? Math.min(
          appliedCode.amountPerPerson
            ? appliedCode.amountOffCents *
                sessions.reduce((sum, x) => sum + (covered(x) ? chargedFor(x.quantity) : 0), 0)
            : appliedCode.amountOffCents,
          discountable
        )
      : Math.round((discountable * appliedCode.percentOff) / 100);

  // Corporate events run all their rooms at one time, so a single start time
  // governs the booking — the desk picks rooms, not a time per room.
  const applyTimeToAll = (time: string) =>
    setSessions((prev) => prev.map((x) => ({ ...x, time })));

  // When the group is expected, counted back from the rooms' start.
  const arrivesAt = (() => {
    const start = sessions[0]?.time;
    const mins = Number(leadIn);
    if (!corporate || !start || !Number.isFinite(mins) || mins <= 0) return "";
    return minutesToTime(minutesOfTime(start) - mins);
  })();

  async function applyCode() {
    const code = codeInput.trim().toUpperCase();
    if (!code) return;
    setCheckingCode(true);
    setCodeError(null);
    try {
      const qs = new URLSearchParams({ code });
      // The phone and earliest session let a reward code — locked to one
      // customer, valid only for a later visit — be judged now, not at save.
      if (phone.trim()) qs.set("phone", phone.trim());
      const start = sessions
        .filter((x) => x.date && x.time)
        .map((x) => `${x.date}T${x.time}:00`)
        .sort()[0];
      if (start) qs.set("start", start);
      const res = await fetch(`/api/promo?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not check that code.");
      if (data.kind === "voucher") {
        setAppliedVoucher({ code: data.code, remainingCents: data.remainingCents });
      } else {
        setAppliedCode({
          code: data.code,
          percentOff: data.percentOff,
          amountOffCents: data.amountOffCents ?? 0,
          amountPerPerson: data.amountPerPerson === true,
          roomIds: data.roomIds ?? [],
          roomNames: data.roomNames ?? [],
          playFrom: data.playFrom ?? null,
          playUntil: data.playUntil ?? null,
        });
      }
      setCodeInput("");
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : "Could not check that code.");
    } finally {
      setCheckingCode(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    for (const x of sessions) {
      const exp = expFor(x);
      if (!exp) return setError("Pick an experience for every room on this booking.");
      if (!x.time) return setError(`Pick a start time for ${exp.name}.`);
      // A typed time can be half-finished ("1:") in a way a picked one can't.
      if (x.timeCustom && !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)) {
        return setError(`Give ${exp.name}'s start time as HH:MM on a 24-hour clock, e.g. 18:30.`);
      }
      const ceiling = publishedMax(exp) + STAFF_OVER_LIMIT;
      if (x.quantity > ceiling) {
        return setError(`${exp.name} holds ${publishedMax(exp)}; ${ceiling} is as far over as the desk can go.`);
      }
    }
    // The same room twice at the same time is one slot sold twice, and the
    // server sees two separate items rather than a clash — so it's caught here.
    const slots = sessions.map((x) => `${x.roomId}|${x.date}|${x.time}`);
    const duplicate = slots.find((slot, i) => slots.indexOf(slot) !== i);
    if (duplicate) {
      const exp = expFor(sessions.find((x) => `${x.roomId}|${x.date}|${x.time}` === duplicate)!);
      return setError(`${exp?.name ?? "That room"} is on this booking twice at the same time.`);
    }

    // A date that isn't the one that was picked means something moved it, and
    // the desk is one click from booking the wrong day. Caught here rather than
    // trusted: this has been reported happening and the cause isn't found yet.
    const drifted = sessions.find(
      (x) => pickedDates.current[x.key] && pickedDates.current[x.key] !== x.date
    );
    if (drifted) {
      const chose = pickedDates.current[drifted.key];
      pickedDates.current = {};
      setSessions((prev) => prev.map((x) => (x.key === drifted.key ? { ...x, date: chose } : x)));
      return setError(
        `This booking was about to be made for ${formatDateLong(drifted.date)}, but ${formatDateLong(chose)} ` +
          `was chosen. The date has been put back — check it and press Create booking again.`
      );
    }

    // Booking for today? Ask, once. Today is the date a booking falls back to
    // when something goes wrong, so it's the one worth a second look.
    if (sessions.some((x) => x.date === today) && !todayConfirmed.current) {
      setAskToday(true);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/manager/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: sessions.map((x) => ({
            roomId: x.roomId,
            date: x.date,
            time: x.time,
            quantity: x.quantity,
            // Off-grid starts are only allowed where the desk asked for one, so
            // the server can still catch a time that shouldn't exist.
            customTime: x.timeCustom === true,
          })),
          ...(corporate ? { corporate: true, leadInMinutes: Number(leadIn) || 0 } : {}),
          ...(appliedCode ? { promoCode: appliedCode.code } : {}),
          ...(appliedVoucher ? { voucherCode: appliedVoucher.code } : {}),
          customer: { firstName, lastName, email, phone, subscribe: false },
          paymentOption,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save the booking.");
      clearDraft();
      router.push(`/manager/bookings/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the booking.");
      setSaving(false);
    }
  }

  return (
    <form className="form-card mgr-form walkin-form-top" onSubmit={submit} noValidate>
      {presetNote && <div className="error-banner">{presetNote}</div>}
      {error && <div className="error-banner">{error}</div>}
      {restored && (
        <div className="walkin-restored">
          <span>We kept the booking you were filling in on this device. Check the date before saving.</span>
          <button type="button" className="mgr-linklike" onClick={startOver}>
            Start over
          </button>
        </div>
      )}
      {rolledOver && (
        <div className="card-sub" style={{ color: "var(--danger)" }}>
          It&apos;s past midnight — this booking has been moved to {formatDateLong(today)}. Check the
          date and time before saving.
        </div>
      )}

      <label className="checkbox-row" style={{ marginBottom: 14 }}>
        <input
          type="checkbox"
          checked={corporate}
          onChange={(e) => {
            const on = e.target.checked;
            setCorporate(on);
            if (on) return;
            setCustomTime("");
            // The event's start time stays on the rooms rather than being
            // thrown away — it just becomes each room's own custom time now
            // that nothing holds them to one clock.
            setSessions((prev) =>
              prev.map((x) => {
                const times = (expByDate[x.date] ?? []).find((r) => r.id === x.roomId)?.times ?? [];
                return x.time && !times.includes(x.time) ? { ...x, timeCustom: true } : x;
              })
            );
          }}
        />
        <span>
          Corporate event — {formatMoney(corporateFeeCents)} plus the rooms, with team building
          first
        </span>
      </label>

      {corporate && (
        <div className="mgr-inline-form" style={{ marginBottom: 14 }}>
          <div className="field" style={{ maxWidth: 150 }}>
            <label htmlFor="corp-time">Rooms start at</label>
            {/* Uncontrolled for the same Safari reason as the per-room custom
                time input below: a controlled re-render mid-typing eats the
                second digit of the minutes. Mounts fresh when corporate is
                switched on, so defaultValue is enough. */}
            <input
              id="corp-time"
              type="time"
              defaultValue={customTime || sessions[0]?.time || ""}
              onChange={(e) => {
                setCustomTime(e.target.value);
                applyTimeToAll(e.target.value);
              }}
            />
            <p className="field-hint">Any time — a corporate event isn&apos;t held to the grid.</p>
          </div>
          <div className="field" style={{ maxWidth: 150 }}>
            <label htmlFor="corp-lead">Team building (min)</label>
            <input
              id="corp-lead"
              type="number"
              min="0"
              max="240"
              step="5"
              value={leadIn}
              onChange={(e) => setLeadIn(e.target.value)}
            />
            <p className="field-hint">
              {arrivesAt ? `Group arrives ${formatTime(arrivesAt)}` : "No room needed for this part"}
            </p>
          </div>
        </div>
      )}

      <h3>{corporate ? "Rooms" : sessions.length > 1 ? "Rooms" : "Session"}</h3>
      {sessions.map((x, i) => {
        const exp = expFor(x);
        const rooms = roomsFor(x.date);
        return (
          <div key={x.key} className={sessions.length > 1 ? "walkin-session" : undefined}>
            {sessions.length > 1 && (
              <div className="walkin-session-head">
                <strong>Room {i + 1}</strong>
                <button type="button" className="mgr-linklike danger" onClick={() => removeSession(x.key)}>
                  Remove
                </button>
              </div>
            )}
            <div className="field-row">
              <div className="field">
                <label>Date</label>
                <DatePicker
                  value={x.date}
                  min={today}
                  max={addDaysISO(today, STAFF_BOOKING_WINDOW_DAYS)}
                  onChange={(v) => changeDate(x.key, v)}
                />
              </div>
              <div className="field">
                <label>Guests</label>
                <div className="stepper">
                  <button
                    type="button"
                    onClick={() => update(x.key, { quantity: Math.max(WALK_IN_MIN, x.quantity - 1) })}
                    disabled={x.quantity <= WALK_IN_MIN}
                    aria-label={`Fewer guests in room ${i + 1}`}
                  >
                    −
                  </button>
                  <span className="value">{x.quantity}</span>
                  <button
                    type="button"
                    onClick={() =>
                      update(x.key, {
                        quantity: Math.min(exp ? publishedMax(exp) + STAFF_OVER_LIMIT : x.quantity, x.quantity + 1),
                      })
                    }
                    disabled={!!exp && x.quantity >= publishedMax(exp) + STAFF_OVER_LIMIT}
                    aria-label={`More guests in room ${i + 1}`}
                  >
                    +
                  </button>
                </div>
                {!!exp && x.quantity > publishedMax(exp) && (
                  <p className="field-hint field-warn">
                    Over {exp.name}&apos;s limit of {publishedMax(exp)} — the website wouldn&apos;t sell this.
                  </p>
                )}
                {chargedFor(x.quantity) > x.quantity && (
                  <p className="field-hint">Charged for {chargedFor(x.quantity)} — the smallest party we bill.</p>
                )}
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Experience</label>
                <SingleSelect
                  ariaLabel={`Experience for room ${i + 1}`}
                  value={x.roomId}
                  onChange={(v) => update(x.key, { roomId: v })}
                  options={rooms.map((e) => ({ value: e.id, label: `${e.name} — ${e.location}` }))}
                />
              </div>
              <div className="field">
                <label>Time</label>
                {corporate ? (
                  // One time governs the whole event, set above. The dropdown is
                  // built from the room's published starts, so an off-grid
                  // corporate time has nothing to select and the row would sit
                  // there showing a time it wasn't going to book.
                  <p className="sub" style={{ margin: "10px 0 0" }}>
                    {x.time ? formatTime(x.time) : "—"} · set for the whole event
                  </p>
                ) : x.timeCustom ? (
                  <>
                    {/* Uncontrolled on purpose. Safari builds each two-digit
                        segment keystroke by keystroke, and a controlled
                        re-render between keystrokes resets that buffer — typing
                        7:30 landed as 7:00. The row mounts fresh whenever
                        custom time is switched on, so defaultValue is enough. */}
                    <input
                      type="time"
                      defaultValue={x.time}
                      onChange={(e) => update(x.key, { time: e.target.value })}
                      aria-label={`Custom start time for room ${i + 1}`}
                    />
                    <p className="field-hint">
                      Off the grid — the room&apos;s own sessions either side of it stop being
                      bookable while this one runs.
                    </p>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() =>
                        update(x.key, { timeCustom: false, time: firstFreeTime(exp) })
                      }
                    >
                      Pick from the list
                    </button>
                  </>
                ) : (
                  <SingleSelect
                    ariaLabel={`Time for room ${i + 1}`}
                    value={x.time}
                    onChange={(v) =>
                      v === CUSTOM
                        ? update(x.key, { timeCustom: true, time: "" })
                        : update(x.key, { time: v })
                    }
                    options={[
                      ...(exp?.times ?? []).map((t) => {
                        const why = exp?.unavailable?.[t];
                        return why
                          ? { value: t, label: `${formatTime(t)} — ${why}`, disabled: true }
                          : { value: t, label: formatTime(t) };
                      }),
                      { value: CUSTOM, label: "Custom time…" },
                    ]}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Guests are counted per room, not shared: two rooms at the same time is
          two teams racing, and they are rarely the same size. */}
      <div className="vch-save" style={{ marginTop: 4, marginBottom: 20 }}>
        <button type="button" className="btn btn-outline" onClick={addSession}>
          + Add another room
        </button>
        {sessions.length > 1 && (
          <span className="sub">One booking, one reference, one payment — guests counted per room.</span>
        )}
      </div>

      <h3>Customer</h3>
      <div className="field-row">
        <div className="field cust-lookup">
          <label htmlFor="fn">First name</label>
          <input id="fn" type="text" value={firstName} {...lookupProps("firstName", setFirstName)} />
          {lookupList("firstName")}
        </div>
        <div className="field cust-lookup">
          <label htmlFor="ln">Last name</label>
          <input id="ln" type="text" value={lastName} {...lookupProps("lastName", setLastName)} />
          {lookupList("lastName")}
        </div>
      </div>
      <div className="field-row">
        <div className="field cust-lookup">
          <label htmlFor="em">Email</label>
          <input id="em" type="email" value={email} {...lookupProps("email", setEmail)} />
          {lookupList("email")}
        </div>
        <div className="field cust-lookup">
          <label htmlFor="ph">Phone</label>
          <input id="ph" type="tel" value={phone} {...lookupProps("phone", setPhone)} />
          {lookupList("phone")}
        </div>
      </div>

      <h3>Payment</h3>
      <div className="field" style={{ maxWidth: 360, marginBottom: 14 }}>
        <label htmlFor="walkin-code">Promo, reward or gift voucher code</label>
        {appliedCode && (
          <p className="sub" style={{ margin: "8px 0 0" }}>
            <strong>{appliedCode.code}</strong> — {promoOffLabel(appliedCode)}
            {promoLimited(codeScope) ? `, ${promoScopeLabel(codeScope, appliedCode.roomNames)} only` : ""}{" "}
            <button type="button" className="mgr-linklike danger" onClick={() => setAppliedCode(null)}>
              Remove
            </button>
          </p>
        )}
        {appliedVoucher && (
          <p className="sub" style={{ margin: "8px 0 0" }}>
            <strong>{appliedVoucher.code}</strong> — gift voucher, {formatMoney(appliedVoucher.remainingCents)}{" "}
            available{" "}
            <button type="button" className="mgr-linklike danger" onClick={() => setAppliedVoucher(null)}>
              Remove
            </button>
          </p>
        )}
        {/* One of each kind can stack, so the box stays until both are on. */}
        {(!appliedCode || !appliedVoucher) && (
          <div style={{ display: "flex", gap: 8, marginTop: appliedCode || appliedVoucher ? 8 : 0 }}>
            <input
              id="walkin-code"
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                setCodeError(null);
              }}
              onKeyDown={(e) => {
                // Enter applies the code rather than submitting the whole form.
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyCode();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-outline"
              onClick={applyCode}
              disabled={checkingCode || !codeInput.trim()}
            >
              {checkingCode ? "Checking…" : "Apply"}
            </button>
          </div>
        )}
        {codeError && (
          <p className="field-hint" style={{ color: "var(--danger)" }}>
            {codeError}
          </p>
        )}
      </div>
      <div className="pay-options">
        <label className={`pay-option ${paymentOption === "full" ? "selected" : ""}`}>
          <input type="radio" checked={paymentOption === "full"} onChange={() => setPaymentOption("full")} />
          <span>Paid in full at the desk</span>
        </label>
        <label className={`pay-option ${paymentOption === "none" ? "selected" : ""}`}>
          <input type="radio" checked={paymentOption === "none"} onChange={() => setPaymentOption("none")} />
          <span>
            {appliedVoucher
              ? "Just the voucher today — the rest is owed"
              : "Nothing yet — the whole amount is owed"}
          </span>
        </label>
      </div>

      {askToday && (
        <div className="walkin-today-confirm" role="alertdialog" aria-live="assertive">
          <p>
            <strong>This booking is for TODAY, {formatDateLong(today)}.</strong> Is that right?
          </p>
          <div className="vch-save" style={{ margin: 0 }}>
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                todayConfirmed.current = true;
                setAskToday(false);
                e.currentTarget.form?.requestSubmit();
              }}
            >
              Yes, book for today
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setAskToday(false);
                document.querySelector(".walkin-form-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              No — change the date
            </button>
          </div>
        </div>
      )}
      <div className="form-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="panel-subtotal">
          {corporate && (
            <span className="walkin-when" style={{ marginTop: 0, marginBottom: 4 }}>
              <span>
                Rooms {formatMoney(roomsTotal)} + corporate fee {formatMoney(corporateFeeCents)}
              </span>
            </span>
          )}
          {appliedCode && discount > 0 && (
            <span className="walkin-when" style={{ marginTop: 0, marginBottom: 4 }}>
              <span>
                {appliedCode.code} takes {formatMoney(discount)} off
              </span>
            </span>
          )}
          {appliedVoucher && (
            <span className="walkin-when" style={{ marginTop: 0, marginBottom: 4 }}>
              <span>
                Voucher {appliedVoucher.code} pays up to {formatMoney(appliedVoucher.remainingCents)} of the total
              </span>
            </span>
          )}
          Subtotal <span className="amount">{formatMoney(subtotal - discount)}</span>
          <span style={{ fontWeight: 400, textTransform: "none", color: "var(--text-secondary)" }}> + tax</span>
          {/* The date and time in plain sight at the moment of pressing, so a
              wrong day can't go through unread. */}
          <span className="walkin-when">
            {corporate && arrivesAt && (
              <span>Team building from {formatTime(arrivesAt)} — no room needed</span>
            )}
            {sessions.map((x) => (
              <span key={x.key}>
                {expFor(x)?.name ?? "—"} · {formatDateLong(x.date)}
                {x.time ? ` · ${formatTime(x.time)}` : ""}
              </span>
            ))}
          </span>
        </span>
        <button type="submit" className="btn" disabled={saving}>
          {saving ? "Saving…" : `Create booking for ${buttonWhen(sessions, today)}`}
        </button>
      </div>
    </form>
  );
}
