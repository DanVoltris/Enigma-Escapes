"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { itemKey, useCart } from "@/lib/cart";
import {
  addDaysISO,
  dateBadgeParts,
  formatDateLong,
  formatMoney,
  formatTime,
  localeConfig,
  minutesInWords,
  parseISODate,
  todayISO,
} from "@/lib/format";
import { preTaxUnitCents } from "@/lib/pricing";
import { useSiteConfig } from "@/lib/site-config";
import type { Slot } from "@/lib/types";
import { RoomIcon, ROOM_ICONS } from "@/lib/room-icons";

export type ExperienceSummary = {
  id: string;
  name: string;
  location: string;
  // A seasonal room is shown before it opens, with the day it opens on, so the
  // Christmas rooms aren't a secret in October.
  tagline?: string;
  priceCents?: number;
  badgeBg?: string;
  badgeFg?: string;
  icon?: string | null;
  availableFrom?: string | null;
  availableTo?: string | null;
};

// The server page (app/(site)/page.tsx) renders this with the day's sessions and
// the room list already loaded, so they show with the page instead of after a
// second round trip. Either can be null if that lookup failed on the server —
// the browser then fetches it the old way.
export default function BrowsePage({
  initialDate,
  initialSlots,
  initialExperiences,
}: {
  initialDate: string;
  initialSlots: Slot[] | null;
  initialExperiences: ExperienceSummary[] | null;
}) {
  const router = useRouter();
  const { items, addItem, pricingMode, taxPercent, taxLabel, hydrated } = useCart();
  // Tax-inclusive prices are LISTED pre-tax (like other booking sites), with the
  // tax added back at checkout so the all-in figure stays a round number.
  const unitCents = (cents: number) =>
    pricingMode.taxInclusive ? preTaxUnitCents(cents, taxPercent) : cents;
  const site = useSiteConfig(); // booking window + slot labels from Settings

  const [date, setDate] = useState(initialDate);
  // One location at a time ("All" = every one), chosen from the slide-up panel.
  const [location, setLocation] = useState<string>("All");
  // Times first (most people know when, not which room), or rooms first.
  const [view, setView] = useState<"time" | "room">("time");
  const [sheet, setSheet] = useState<null | "loc" | "cal">(null);
  const [experiences, setExperiences] = useState<ExperienceSummary[]>(initialExperiences ?? []);
  const [slots, setSlots] = useState<Slot[] | null>(initialSlots);
  // The date the server already loaded. Its first lookup here happens in the
  // background, over the list already on screen: /api/availability is also what
  // records the look in the Demand report and nudges the booking-request timer,
  // so skipping it would quietly lose both.
  const seededDate = useRef<string | null>(initialSlots ? initialDate : null);
  // The date of the most recent lookup — the only one whose answer is shown.
  const wantedDate = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [expiredNotice, setExpiredNotice] = useState(false);

  // Sub-4h slots collect a request (name + phone, no payment) instead of
  // going to checkout — the manager accepts/declines from the portal.
  const [rfFirst, setRfFirst] = useState("");
  const [rfLast, setRfLast] = useState("");
  const [rfPhone, setRfPhone] = useState("");
  const [rfEmail, setRfEmail] = useState("");
  const [rfBusy, setRfBusy] = useState(false);
  const [rfError, setRfError] = useState<string | null>(null);
  const [rfSentKey, setRfSentKey] = useState<string | null>(null);

  async function sendRequest(slot: Slot) {
    setRfBusy(true);
    setRfError(null);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: slot.roomId,
          date: slot.date,
          time: slot.time,
          quantity,
          firstName: rfFirst,
          lastName: rfLast,
          phone: rfPhone,
          email: rfEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? "Could not send your request. Please call us.");
      setRfSentKey(itemKey(slot));
    } catch (err) {
      setRfError(err instanceof Error ? err.message : "Could not send your request. Please call us.");
    } finally {
      setRfBusy(false);
    }
  }

  // The slot a deep link opened, until its party size has been seeded — see below.
  const deepLinkKey = useRef<string | null>(null);

  // Deep-link support: /?date=YYYY-MM-DD&slot=roomId|HH:MM (used by "Edit booking"),
  // and /?expired=1 after a lapsed hold. Read once on mount.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qDate = params.get("date");
    const qSlot = params.get("slot");
    if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) setDate(qDate);
    if (qDate && qSlot) {
      const [roomId, time] = qSlot.split("|");
      if (roomId && time) {
        deepLinkKey.current = `${roomId}|${qDate}|${time}`;
        setExpandedKey(deepLinkKey.current);
      }
    }
    if (params.get("expired")) setExpiredNotice(true);
    if (qDate || qSlot || params.get("expired")) {
      window.history.replaceState(null, "", "/");
    }
  }, []);

  // A deep-linked slot opens with the party size already in the cart ("Edit
  // booking"), or the room's minimum. It used to open at 1, and pressing
  // Continue silently replaced a party of 5 with 1 — refused only at Pay. The
  // cart restores from localStorage after mount, so this waits for that.
  useEffect(() => {
    const key = deepLinkKey.current;
    if (!key || !hydrated) return;
    const existing = items.find((i) => itemKey(i) === key);
    const slot = slots?.find((s) => itemKey(s) === key);
    if (!existing && !slot) return; // sessions still loading
    setQuantity(existing ? existing.quantity : (slot as Slot).minParty);
    deepLinkKey.current = null;
  }, [hydrated, items, slots]);

  // The experience list (for the filter) rarely changes — load it once, unless
  // the server already did.
  useEffect(() => {
    if (initialExperiences) return;
    fetch("/api/experiences")
      .then((res) => res.json())
      .then((data) => setExperiences(data.experiences ?? []))
      .catch(() => setExperiences([]));
  }, [initialExperiences]);

  const loadSlots = useCallback(async () => {
    const background = seededDate.current === date;
    seededDate.current = null;
    wantedDate.current = date;
    if (!background) {
      setSlots(null);
      setError(null);
    }
    try {
      const res = await fetch(`/api/availability?date=${date}`);
      const data = await res.json();
      // Clicking Next twice starts two lookups, and they can finish in either
      // order: a day the customer has already moved past must not fill the
      // list under the new day's heading.
      if (wantedDate.current !== date) return;
      if (!res.ok) throw new Error(data.error ?? "Could not load availability.");
      setSlots(data.slots);
    } catch (e) {
      // A failed background refresh keeps the server's list rather than
      // replacing sessions already on screen with an error.
      if (background || wantedDate.current !== date) return;
      setError(e instanceof Error ? e.message : "Could not load availability. Check your connection and try again.");
    }
  }, [date]);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  const today = todayISO();
  const lastBookable = addDaysISO(today, site.windowDays);

  // Only the rooms that run on the day being shown. A seasonal room — the
  // Christmas ones — would otherwise sit in the filter list all year and, when
  // picked in July, show an empty day rather than saying it isn't running.
  // Before the day's sessions have loaded, the full list stands in.
  const shown = useMemo(() => {
    if (!slots) return experiences;
    const running = new Set(slots.map((s) => s.roomId));
    // Plus the ones that open later and are shown as such below.
    const soon = new Set(
      experiences.filter((e) => e.availableFrom && e.availableFrom > date && e.availableFrom <= lastBookable).map((e) => e.id)
    );
    const open = experiences.filter((e) => running.has(e.id) || soon.has(e.id));
    return open.length > 0 ? open : experiences;
  }, [experiences, slots, date, lastBookable]);

  const locations = useMemo(
    () =>
      shown.reduce<string[]>((acc, e) => {
        if (!acc.includes(e.location)) acc.push(e.location);
        return acc;
      }, []),
    [shown]
  );

  const visibleSlots = useMemo(
    () => (slots ?? []).filter((s) => location === "All" || s.location === location),
    [slots, location]
  );

  // Rooms that open after the day being shown — the Christmas rooms seen in
  // October. They are advertised rather than hidden, and tapping one moves the
  // page to their opening day, which is the first date they can be booked on.
  // Out beyond the booking window there is nothing to move to, so they wait.
  const upcoming = useMemo(() => {
    return experiences
      .filter((e) => e.availableFrom && e.availableFrom > date && e.availableFrom <= lastBookable)
      .filter((e) => location === "All" || e.location === location)
      .sort((a, b) => (a.availableFrom ?? "").localeCompare(b.availableFrom ?? "") || a.name.localeCompare(b.name));
  }, [experiences, date, lastBookable, location]);


  function toggleSlot(slot: Slot) {
    const key = itemKey(slot);
    if (expandedKey === key) {
      setExpandedKey(null);
      return;
    }
    const existing = items.find((i) => itemKey(i) === key);
    setQuantity(existing ? existing.quantity : slot.minParty);
    setExpandedKey(key);
  }

  function continueToCheckout(slot: Slot) {
    addItem({
      roomId: slot.roomId,
      roomName: slot.roomName,
      location: slot.location,
      date: slot.date,
      time: slot.time,
      // Never below the room's minimum, whatever path set the stepper.
      quantity: Math.max(slot.minParty, quantity),
      priceCents: slot.priceCents,
      durationMinutes: slot.durationMinutes,
      depositPercent: slot.depositPercent,
      badgeBg: slot.badgeBg,
      badgeFg: slot.badgeFg,
      icon: slot.icon,
    });
    router.push("/checkout");
  }

  // Laptop width, where the strip shows all fourteen days (.bk-strip in
  // globals.css, from 1024px). Starts false so the server and the first
  // render agree.
  const [wideStrip, setWideStrip] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWideStrip(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const pickDate = (d: string) => {
    setDate(d);
    setExpandedKey(null);
    setSheet(null);
  };

  // The strip starts on today while the chosen day is among the days on show
  // (seven on a phone, fourteen on a laptop), so today stays in view and a
  // tile never slides out from under the click; past them the chosen day sits
  // third. Never past the window.
  const span = wideStrip ? 14 : 7;
  const stripStart = (() => {
    let start = date <= addDaysISO(today, span - 1) ? today : addDaysISO(date, -2);
    if (addDaysISO(start, span - 1) > lastBookable) start = addDaysISO(lastBookable, -(span - 1));
    return start < today ? today : start;
  })();
  // Fourteen days from there: a phone shows the first seven, a laptop all of
  // them (.bk-strip in globals.css).
  const strip = Array.from({ length: 14 }, (_, i) => addDaysISO(stripStart, i)).filter((d) => d <= lastBookable);

  // A time's rooms, in name order. Sold out, on hold and too-few-left sessions
  // aren't offered — only counted — so the list is what can be booked.
  const bookableSlot = (s: Slot) => s.remaining > 0 && s.remaining >= s.minParty;
  const byTime = useMemo(() => {
    const groups = new Map<string, Slot[]>();
    for (const s of visibleSlots) groups.set(s.time, [...(groups.get(s.time) ?? []), s]);
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, list]) => ({ time, list: list.sort((a, b) => a.roomName.localeCompare(b.roomName)) }));
  }, [visibleSlots]);
  const byRoom = useMemo(() => {
    const groups = new Map<string, Slot[]>();
    for (const s of visibleSlots) groups.set(s.roomId, [...(groups.get(s.roomId) ?? []), s]);
    return [...groups.values()]
      .map((list) => list.sort((a, b) => a.time.localeCompare(b.time)))
      .sort((a, b) => a[0].roomName.localeCompare(b[0].roomName));
  }, [visibleSlots]);

  const roomsAt = (loc: string) => shown.filter((e) => loc === "All" || e.location === loc).length;
  const dateHeading = `${date === today ? "Today · " : ""}${parseISODate(date).toLocaleDateString(localeConfig().language, {
    weekday: "short",
    month: "long",
    day: "numeric",
  })}`;

  // The players picker, request form and Continue for one session — the same
  // booking rules as before, restyled.
  const panelFor = (slot: Slot) => {
    const key = itemKey(slot);
    const stepMax = Math.min(slot.remaining, slot.maxParty);
    return (
      <div className="bk-panel">
        {slot.description && <p className="bk-panel-desc">{slot.description}</p>}
        <p className="bk-panel-meta">
          {formatTime(slot.time)} · {slot.durationMinutes} min · {slot.location}
          {slot.isPrivate ? " · private game" : ` · ${slot.remaining}/${slot.capacity} spots left`}
        </p>
        {slot.requestOnly && rfSentKey === key ? (
          <div className="bk-request-sent">
            <strong>Request sent.</strong> We&apos;ll text you at {rfPhone} — if it&apos;s a yes, the text has a link to
            finish your booking.
          </div>
        ) : (
          <>
            {slot.requestOnly && (
              <p className="bk-panel-note">
                This game starts within {minutesInWords(slot.requestWindowMinutes)}, so it needs a quick staff
                confirmation. Leave your details — no payment yet — and we&apos;ll text you within minutes.
              </p>
            )}
            <div className="bk-players">
              <span className="bk-players-label">
                Players
                <span>
                  {formatMoney(unitCents(slot.priceCents))} each
                  {pricingMode.taxInclusive ? ` + ${taxLabel}` : ""} · minimum {slot.minParty}
                </span>
              </span>
              <div className="bk-stepper">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(slot.minParty, q - 1))}
                  disabled={quantity <= slot.minParty}
                  aria-label="Fewer players"
                >
                  −
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(stepMax, q + 1))}
                  disabled={quantity >= stepMax}
                  aria-label="More players"
                >
                  +
                </button>
              </div>
            </div>
            {slot.requestOnly ? (
              <div className="bk-request">
                {rfError && <div className="error-banner">{rfError}</div>}
                <div className="field-row">
                  <div className="field">
                    <label htmlFor={`rf-fn-${key}`}>First name</label>
                    <input id={`rf-fn-${key}`} type="text" value={rfFirst} onChange={(e) => setRfFirst(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`rf-ln-${key}`}>Last name</label>
                    <input id={`rf-ln-${key}`} type="text" value={rfLast} onChange={(e) => setRfLast(e.target.value)} />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor={`rf-ph-${key}`}>Mobile number</label>
                    <input
                      id={`rf-ph-${key}`}
                      type="tel"
                      value={rfPhone}
                      onChange={(e) => setRfPhone(e.target.value)}
                      placeholder="We text the yes/no here"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`rf-em-${key}`}>Email</label>
                    <input id={`rf-em-${key}`} type="email" value={rfEmail} onChange={(e) => setRfEmail(e.target.value)} />
                  </div>
                </div>
                <button
                  type="button"
                  className="bk-cta"
                  onClick={() => sendRequest(slot)}
                  disabled={rfBusy || !rfFirst.trim() || !rfLast.trim() || !rfPhone.trim() || !rfEmail.trim()}
                >
                  {rfBusy ? "Sending…" : "Send booking request"}
                </button>
              </div>
            ) : (
              <div className="bk-panel-foot">
                <span className="bk-subtotal">
                  {formatMoney(quantity * slot.priceCents)}
                  <span>{pricingMode.taxInclusive ? "all in" : `+ ${taxLabel}`}</span>
                </span>
                <button type="button" className="bk-cta" onClick={() => continueToCheckout(slot)}>
                  Continue
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  // The room's picture in the list: its icon on the venue's brand colour when it
  // has one (the way customers spot a room at a glance), else its poster, else
  // the room's colour.
  const thumb = (slot: { imageUrl?: string | null; badgeBg?: string; badgeFg?: string; icon?: string | null }) =>
    slot.icon && ROOM_ICONS[slot.icon] ? (
      <span className="bk-thumb bk-thumb-icon" aria-hidden="true">
        <RoomIcon name={slot.icon} size={26} />
      </span>
    ) : slot.imageUrl ? (
      // eslint-disable-next-line @next/next/no-img-element -- venue-uploaded poster
      <img src={slot.imageUrl} alt="" className="bk-thumb" />
    ) : (
      <span className="bk-thumb" style={{ background: slot.badgeBg ?? "#0B2540" }} aria-hidden="true" />
    );

  return (
    <div className="bk">
      {expiredNotice && (
        <div className="error-banner bk-wide">
          Your booking hold expired, so your cart was cleared. Pick your time slots again to rebook.
        </div>
      )}

      <div className="bk-top">
        <div className="bk-titlebar">
          <h1 className="bk-title">Book a game</h1>
          <div className="bk-seg" role="group" aria-label="Browse by">
            <button type="button" className={view === "time" ? "on" : ""} aria-pressed={view === "time"} onClick={() => setView("time")}>
              By time
            </button>
            <button type="button" className={view === "room" ? "on" : ""} aria-pressed={view === "room"} onClick={() => setView("room")}>
              By room
            </button>
          </div>
        </div>

        {locations.length > 1 && (
          <button type="button" className="bk-loc" onClick={() => setSheet("loc")} aria-haspopup="dialog">
            <span className="bk-loc-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
                <circle cx="12" cy="9.5" r="2.5" />
              </svg>
            </span>
            <span className="bk-loc-text">
              <span className="bk-label">Location</span>
              <span className="bk-loc-value">{location === "All" ? "All locations" : location}</span>
            </span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}

        <div className="bk-datebar">
          <span className="bk-label">{dateHeading}</span>
          <button type="button" className="bk-cal-btn" onClick={() => setSheet("cal")} aria-haspopup="dialog">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="8" y1="3" x2="8" y2="7" />
              <line x1="16" y1="3" x2="16" y2="7" />
            </svg>
            Calendar
          </button>
        </div>
        <div className="bk-strip" role="group" aria-label="Date">
          {strip.map((d) => {
            const b = dateBadgeParts(d);
            return (
              <button
                key={d}
                type="button"
                className={`bk-day${d === date ? " on" : ""}`}
                aria-pressed={d === date}
                aria-label={formatDateLong(d)}
                onClick={() => pickDate(d)}
              >
                <span className="bk-day-dow">{d === today ? "Today" : b.weekday.charAt(0) + b.weekday.slice(1).toLowerCase()}</span>
                <span className="bk-day-num">{b.day}</span>
                <span className={`bk-day-mark${d === today ? " today" : ""}`} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="bk-main">
      {error && (
        <div className="empty-state">
          <p className="error-banner">{error}</p>
          <button type="button" className="bk-cta" onClick={loadSlots}>
            Try again
          </button>
        </div>
      )}
      {!error && slots === null && <p className="empty-state">Loading times…</p>}
      {!error && slots !== null && visibleSlots.length === 0 && upcoming.length === 0 && (
        <p className="empty-state">Nothing free on this day{location !== "All" ? ` at ${location}` : ""}. Try another date.</p>
      )}

      {!error && view === "time" &&
        byTime.map(({ time, list }) => {
          const free = list.filter(bookableSlot);
          const full = list.length - free.length;
          if (free.length === 0) return null;
          return (
            <section key={time} className="bk-slot">
              <h2 className="bk-slot-head">
                <span>{formatTime(time)}</span>
                <span className="bk-slot-note">
                  {free.length} {free.length === 1 ? "room" : "rooms"} free{full ? ` · ${full} full` : ""}
                </span>
              </h2>
              <ul className="bk-rows">
                {free.map((slot) => {
                  const key = itemKey(slot);
                  const open = expandedKey === key;
                  return (
                    <li key={key} className={`bk-row-wrap${open ? " open" : ""}`}>
                      <button type="button" className="bk-row" aria-expanded={open} onClick={() => toggleSlot(slot)}>
                        {thumb(slot)}
                        <span className="bk-row-text">
                          <span className="bk-row-name">{slot.roomName}</span>
                          <span className="bk-row-meta">
                            {slot.location}
                            {slot.tagline ? ` · ${slot.tagline}` : ""}
                          </span>
                        </span>
                        <span className={`bk-book${open ? " on" : ""}`}>{open ? "Close" : slot.requestOnly ? "Request" : "Book"}</span>
                      </button>
                      {open && panelFor(slot)}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

      {!error && view === "room" &&
        byRoom.map((list) => {
          const room = list[0];
          const openSlot = list.find((s) => itemKey(s) === expandedKey);
          return (
            <section key={room.roomId} className="bk-room">
              <div className="bk-room-head">
                {thumb(room)}
                <span className="bk-row-text">
                  <span className="bk-row-name">{room.roomName}</span>
                  <span className="bk-row-meta">
                    {room.location}
                    {room.tagline ? ` · ${room.tagline}` : ""}
                  </span>
                </span>
                <span className="bk-room-price">{formatMoney(unitCents(room.priceCents))}</span>
              </div>
              <div className="bk-times">
                {list.map((slot) => {
                  const ok = bookableSlot(slot);
                  const on = itemKey(slot) === expandedKey;
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      className={`bk-time${on ? " on" : ""}`}
                      disabled={!ok}
                      onClick={() => toggleSlot(slot)}
                      aria-pressed={on}
                    >
                      {formatTime(slot.time)}
                      {!ok && <span className="bk-time-full">{slot.remaining > 0 && slot.heldSeats > 0 ? "On hold" : site.soldOutLabel}</span>}
                    </button>
                  );
                })}
              </div>
              {openSlot && panelFor(openSlot)}
            </section>
          );
        })}

      {upcoming.length > 0 && (
        <section className="bk-slot">
          <h2 className="bk-slot-head">
            <span>Opening soon</span>
          </h2>
          <ul className="bk-rows">
            {upcoming.map((e) => {
              const opens = e.availableFrom as string;
              return (
                <li key={`soon:${e.id}`} className="bk-row-wrap">
                  <button type="button" className="bk-row" onClick={() => pickDate(opens)}>
                    {thumb(e)}
                    <span className="bk-row-text">
                      <span className="bk-row-name">{e.name}</span>
                      <span className="bk-row-meta">
                        {e.location}
                        {e.tagline ? ` · ${e.tagline}` : ""}
                      </span>
                    </span>
                    <span className="bk-book">Opens {formatDateLong(opens)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      </div>

      {hydrated && items.length > 0 && (
        <div className="bk-cartbar">
          <span className="bk-cartbar-text">
            <strong>
              {items.length} {items.length === 1 ? "game" : "games"} in your booking
            </strong>
            <span>Held while you check out</span>
          </span>
          <Link href="/checkout" className="bk-cta">
            Checkout
          </Link>
        </div>
      )}

      {sheet === "loc" && (
        <Sheet title="Choose a location" onClose={() => setSheet(null)}>
          {["All", ...locations].map((loc) => {
            const on = location === loc;
            const n = roomsAt(loc);
            return (
              <button
                key={loc}
                type="button"
                className={`bk-option${on ? " on" : ""}`}
                aria-pressed={on}
                onClick={() => {
                  setLocation(loc);
                  setExpandedKey(null);
                  setSheet(null);
                }}
              >
                <span className="bk-option-text">
                  <span className="bk-option-name">{loc === "All" ? "All locations" : loc}</span>
                  <span className="bk-option-sub">
                    {n} {n === 1 ? "room" : "rooms"}
                    {loc === "All" ? ` at ${locations.length} locations` : ""}
                  </span>
                </span>
                <span className="bk-check" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="5 12 10 17 19 7" />
                  </svg>
                </span>
              </button>
            );
          })}
        </Sheet>
      )}

      {sheet === "cal" && (
        <Sheet title="Pick a date" onClose={() => setSheet(null)}>
          <MonthCalendar value={date} min={today} max={lastBookable} today={today} onPick={pickDate} />
        </Sheet>
      )}
    </div>
  );
}

// A panel that rises from the bottom on a phone and sits centred on a computer.
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="bk-sheet-backdrop" onClick={onClose}>
      <div className="bk-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="bk-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="bk-sheet-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="bk-sheet-body">{children}</div>
      </div>
    </div>
  );
}

// A month at a time, bookable days only, today marked with the sky-blue line.
function MonthCalendar({
  value,
  min,
  max,
  today,
  onPick,
}: {
  value: string;
  min: string;
  max: string;
  today: string;
  onPick: (d: string) => void;
}) {
  const start = parseISODate(value);
  const [year, setYear] = useState(start.getFullYear());
  const [month, setMonth] = useState(start.getMonth());
  const firstDay = localeConfig().firstDay; // 0 = Sunday, 1 = Monday
  const lang = localeConfig().language;
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (d: number) => `${year}-${pad(month + 1)}-${pad(d)}`;
  const monthKey = `${year}-${pad(month + 1)}`;
  const canPrev = monthKey > min.slice(0, 7);
  const canNext = monthKey < max.slice(0, 7);
  const shift = (delta: number) => {
    const m = month + delta;
    setYear(year + Math.floor(m / 12));
    setMonth(((m % 12) + 12) % 12);
  };
  const lead = (new Date(year, month, 1).getDay() - firstDay + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const heads = Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, 1 + ((i + firstDay) % 7)).toLocaleDateString(lang, { weekday: "narrow" })
  );
  return (
    <div className="bk-month">
      <div className="bk-month-nav">
        <button type="button" onClick={() => shift(-1)} disabled={!canPrev} aria-label="Previous month">
          ‹
        </button>
        <span>{new Date(year, month, 1).toLocaleDateString(lang, { month: "long", year: "numeric" })}</span>
        <button type="button" onClick={() => shift(1)} disabled={!canNext} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="bk-month-grid">
        {heads.map((h, i) => (
          <span key={`h${i}`} className="bk-month-head">
            {h}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = iso(i + 1);
          const off = d < min || d > max;
          return (
            <button
              key={d}
              type="button"
              className={`bk-month-day${d === value ? " on" : ""}`}
              disabled={off}
              onClick={() => onPick(d)}
            >
              {i + 1}
              <span className={`bk-day-mark${d === today ? " today" : ""}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
