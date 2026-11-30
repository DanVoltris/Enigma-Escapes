"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/IntentLink";
import RoomBadge from "@/components/RoomBadge";
import { formatDateLong, formatMoney, formatTime } from "@/lib/format";

// Column sizing for the occupancy grid. Room columns share whatever width is going,
// down to MIN_ROOM_COL_PX; below that the grid scrolls sideways instead of squashing.
const TIME_COL_PX = 64;
const MIN_ROOM_COL_PX = 92;

// One booking's slice of a single session, as shown in the slide-over panel.
// Money is booking-level (the whole transaction); quantity is this session's party.
export type SessionBooking = {
  bookingId: string;
  reference: string;
  name: string;
  email: string;
  quantity: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  noShow: boolean;
  source: "online" | "in_person";
};

type Experience = {
  id: string;
  name: string;
  location: string;
  capacity: number;
  badgeBg: string;
  badgeFg: string;
  times: string[]; // start times offered on the viewed date
};

type Props = {
  view: "calendar" | "list";
  date: string;
  isToday: boolean;
  nowMinutes: number;
  experiences: Experience[];
  allTimes: string[];
  sessionsByKey: Record<string, SessionBooking[]>; // key = `${roomId}|${time}`
  blockedKeys: string[]; // same key shape — slots taken out of service
};

function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export default function CalendarView({
  view,
  date,
  isToday,
  nowMinutes,
  experiences,
  allTimes,
  sessionsByKey,
  blockedKeys,
}: Props) {
  // The session whose bookings are shown in the panel; null when closed.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const countOf = (key: string) => (sessionsByKey[key] ?? []).reduce((s, b) => s + b.quantity, 0);
  const blocked = useMemo(() => new Set(blockedKeys), [blockedKeys]);

  // Close the panel on Escape while it's open.
  useEffect(() => {
    if (!selectedKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedKey(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedKey]);

  return (
    <>
      {view === "calendar" ? (
        <>
          <p className="mgr-page-sub cal-desktop-only">
            Who&apos;s booked into each session. Click a session with guests to see its bookings.
          </p>
          <PhoneGrid
            experiences={experiences}
            allTimes={allTimes}
            countOf={countOf}
            sessionsByKey={sessionsByKey}
            blocked={blocked}
            onSelect={setSelectedKey}
          />
          <div className="mgr-cal-wrap cal-desktop-only">
            {/* The grid lays out with fixed columns (see .mgr-cal in globals.css), so it
                fills the window exactly instead of letting the longest room name push the
                last column off the right edge. This floor is what it refuses to shrink
                below — past it the wrapper scrolls sideways rather than squeezing the
                columns into something unreadable. Computed here because it depends on how
                many rooms there are. */}
            <table className="mgr-cal" style={{ minWidth: TIME_COL_PX + experiences.length * MIN_ROOM_COL_PX }}>
              <thead>
                <tr>
                  <th>Time</th>
                  {experiences.map((e) => (
                    <th key={e.id}>
                      {e.name}
                      <br />
                      <span style={{ fontWeight: 400 }}>{e.location}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allTimes.map((time) => (
                  <tr key={time}>
                    <th scope="row">{formatTime(time)}</th>
                    {experiences.map((e) => {
                      const key = `${e.id}|${time}`;
                      const count = countOf(key);
                      // "Not offered at this time" — unless somebody is booked
                      // into it anyway, which happens with sessions carried over
                      // from the old system. Hiding those was how a sold game
                      // could be missing from the grid entirely.
                      if (!e.times.includes(time) && count === 0) {
                        return (
                          <td key={e.id}>
                            <span className="cell na">—</span>
                          </td>
                        );
                      }
                      const offSchedule = !e.times.includes(time);
                      const isBlocked = blocked.has(key);
                      // Blocked shows red whatever else is true. A blocked slot
                      // that still holds guests is worth seeing loudly — it
                      // means someone was booked in before it was taken out of
                      // service, and they still need dealing with.
                      const cls = isBlocked
                        ? " blocked"
                        : count === 0
                          ? ""
                          : count >= e.capacity
                            ? " full"
                            : " some";
                      const label = isBlocked && count === 0 ? "Blocked" : `${count}/${e.capacity}`;
                      // A booked slot carries its own time and who's in it. The
                      // grid gives the time on the row header, but staff read
                      // across a 14-room row and land a line off — putting it on
                      // the block itself is what stops the mix-up.
                      const here = sessionsByKey[key] ?? [];
                      const who =
                        here.length === 0
                          ? null
                          : here.length === 1
                            ? here[0].name
                            : `${here[0].name} +${here.length - 1}`;
                      const title = isBlocked
                        ? `${e.name} at ${formatTime(time)}: blocked off — can't be booked${
                            count > 0 ? `, but ${count} already booked in` : ""
                          }`
                        : offSchedule
                          ? `${e.name} at ${formatTime(time)}: ${count} booked, but this isn't one of the room's start times — carried over from the old system. Nobody can book it here.`
                          : `${e.name} at ${formatTime(time)}: ${count} of ${e.capacity} spots booked — view bookings`;
                      return (
                        <td key={e.id}>
                          {count > 0 ? (
                            <button
                              type="button"
                              className={`cell${cls} booked`}
                              onClick={() => setSelectedKey(key)}
                              title={title}
                            >
                              <span className="cell-time">{formatTime(time)}</span>
                              {who && <span className="cell-who">{who}</span>}
                              <span className="cell-count">{label}</span>
                            </button>
                          ) : (
                            <span className={`cell${cls}`} title={title}>
                              {label}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mgr-legend cal-desktop-only">
            <span>
              <span className="chip" style={{ background: "#fff" }} /> 0 booked
            </span>
            <span>
              <span className="chip" style={{ background: "var(--slot-some)" }} /> partly booked
            </span>
            <span>
              <span className="chip" style={{ background: "var(--slot-full)" }} /> full
            </span>
            <span>
              <span className="chip" style={{ background: "var(--slot-blocked)" }} /> blocked off
            </span>
            <span>
              <span className="chip chip-na" /> not offered at this time
            </span>
          </div>
        </>
      ) : (
        <ListView
          date={date}
          isToday={isToday}
          nowMinutes={nowMinutes}
          experiences={experiences}
          countOf={countOf}
          onSelect={setSelectedKey}
          blocked={blocked}
        />
      )}

      {selectedKey && (
        <SessionPanel
          selectedKey={selectedKey}
          date={date}
          experiences={experiences}
          bookings={sessionsByKey[selectedKey] ?? []}
          count={countOf(selectedKey)}
          onClose={() => setSelectedKey(null)}
        />
      )}
    </>
  );
}

// The grid as a phone shows it (CSS swaps it in under 640px; iPad and desktop keep
// the full table). Sixteen rooms in sixteen columns can't be read on an iPhone,
// so a phone shows one location at a time, picked with buttons and remembered on
// that phone, and drops the time rows none of that location's rooms run.
const PHONE_LOCATION_KEY = "voltris-cal-location";

function PhoneGrid({
  experiences,
  allTimes,
  countOf,
  sessionsByKey,
  blocked,
  onSelect,
}: {
  experiences: Experience[];
  allTimes: string[];
  countOf: (key: string) => number;
  sessionsByKey: Record<string, SessionBooking[]>;
  blocked: Set<string>;
  onSelect: (key: string) => void;
}) {
  const locations = useMemo(() => {
    const out: string[] = [];
    for (const e of experiences) if (!out.includes(e.location)) out.push(e.location);
    return out;
  }, [experiences]);
  const [location, setLocation] = useState<string>(locations[0] ?? "");

  // The last location picked on this phone, once the page is in the browser.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PHONE_LOCATION_KEY);
      if (saved && locations.includes(saved)) setLocation(saved);
    } catch {
      /* storage unavailable: start on the first location */
    }
  }, [locations]);

  const pick = (loc: string) => {
    setLocation(loc);
    try {
      localStorage.setItem(PHONE_LOCATION_KEY, loc);
    } catch {
      /* not remembered, still shown */
    }
  };

  const current = locations.includes(location) ? location : (locations[0] ?? "");
  const rooms = experiences.filter((e) => e.location === current);
  // Only the times one of these rooms runs (or has someone booked into).
  const rows = allTimes.filter((t) => rooms.some((e) => e.times.includes(t) || countOf(`${e.id}|${t}`) > 0));

  return (
    <div className="cal-phone">
      {locations.length > 1 && (
        <div className="cal-phone-locs" role="group" aria-label="Location">
          {locations.map((loc) => (
            <button
              key={loc}
              type="button"
              className={`cal-phone-loc${loc === current ? " on" : ""}`}
              aria-pressed={loc === current}
              onClick={() => pick(loc)}
            >
              {loc}
            </button>
          ))}
        </div>
      )}
      {rooms.length === 0 || rows.length === 0 ? (
        <p className="mgr-empty">Nothing runs at {current || "this location"} on this day.</p>
      ) : (
        <div className="cal-phone-scroll">
          <table className="cal-phone-grid">
            <thead>
              <tr>
                <th scope="col">Time</th>
                {rooms.map((e) => (
                  <th key={e.id} scope="col">
                    {e.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((time) => (
                <tr key={time}>
                  <th scope="row">{formatTime(time)}</th>
                  {rooms.map((e) => {
                    const key = `${e.id}|${time}`;
                    const count = countOf(key);
                    if (!e.times.includes(time) && count === 0) {
                      return (
                        <td key={e.id}>
                          <span className="pcell na" aria-label={`${e.name} doesn't run at ${formatTime(time)}`} />
                        </td>
                      );
                    }
                    const isBlocked = blocked.has(key);
                    const cls = isBlocked ? " blocked" : count === 0 ? "" : count >= e.capacity ? " full" : " some";
                    const here = sessionsByKey[key] ?? [];
                    const who = here.length === 0 ? "" : here.length === 1 ? here[0].name : `${here[0].name} +${here.length - 1}`;
                    return (
                      <td key={e.id}>
                        <button
                          type="button"
                          className={`pcell${cls}`}
                          onClick={() => onSelect(key)}
                          aria-label={`${e.name} at ${formatTime(time)}: ${
                            isBlocked ? "blocked" : `${count} of ${e.capacity} booked`
                          }`}
                        >
                          <span className="pcell-count">{isBlocked && count === 0 ? "Blocked" : `${count}/${e.capacity}`}</span>
                          {who && <span className="pcell-who">{who}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="cal-phone-legend">
        <span><span className="chip" style={{ background: "#fff" }} /> open</span>
        <span><span className="chip" style={{ background: "var(--slot-some)" }} /> partly booked</span>
        <span><span className="chip" style={{ background: "var(--slot-full)" }} /> full</span>
        <span><span className="chip" style={{ background: "var(--slot-blocked)" }} /> blocked</span>
        <span><span className="chip chip-na" /> not running</span>
      </div>
    </div>
  );
}

function ListView({
  date,
  isToday,
  nowMinutes,
  experiences,
  countOf,
  onSelect,
  blocked,
}: {
  date: string;
  isToday: boolean;
  nowMinutes: number;
  experiences: Experience[];
  countOf: (key: string) => number;
  onSelect: (key: string) => void;
  blocked: Set<string>;
}) {
  const rows = experiences
    .flatMap((e) =>
      e.times.map((time) => ({
        key: `${e.id}|${time}`,
        time,
        name: e.name,
        location: e.location,
        capacity: e.capacity,
        badgeBg: e.badgeBg,
        badgeFg: e.badgeFg,
        count: countOf(`${e.id}|${time}`),
      }))
    )
    .sort((a, b) => (a.time === b.time ? a.name.localeCompare(b.name) : a.time.localeCompare(b.time)));

  return (
    <>
      <p className="mgr-page-sub">Every session for the day, in order. Click one with guests to see its bookings.</p>
      {rows.length === 0 ? (
        <p className="mgr-empty">No sessions scheduled for this date.</p>
      ) : (
        <div className="mgr-table-wrap">
          <table className="mgr-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Experience</th>
                <th className="num">Booked</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const passed = isToday && minutesOf(r.time) <= nowMinutes;
                const full = r.count >= r.capacity;
                const isBlocked = blocked.has(r.key);
                let status: { label: string; cls: string };
                // Blocked is the headline: it's the reason the slot can't be
                // sold, which matters more than how full it happens to be.
                if (isBlocked) status = { label: "Blocked off", cls: "blocked" };
                else if (passed) status = { label: "Passed", cls: "muted" };
                else if (full) status = { label: "Full", cls: "on" };
                else if (r.count > 0) status = { label: "Filling up", cls: "" };
                else status = { label: "Available", cls: "" };

                const hasGuests = r.count > 0;
                return (
                  <tr
                    key={r.key}
                    onClick={hasGuests ? () => onSelect(r.key) : undefined}
                    style={{ ...(passed ? { opacity: 0.6 } : null), ...(hasGuests ? { cursor: "pointer" } : null) }}
                  >
                    <td style={{ whiteSpace: "nowrap" }}>{formatTime(r.time)}</td>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <RoomBadge name={r.name} bg={r.badgeBg} fg={r.badgeFg} />
                        <span>
                          {r.name}
                          <br />
                          <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>{r.location}</span>
                        </span>
                      </span>
                    </td>
                    <td className="num">
                      {r.count}/{r.capacity}
                    </td>
                    <td>
                      <span
                        className={`mgr-pill${status.cls === "on" ? " on" : ""}${
                          status.cls === "blocked" ? " blocked" : ""
                        }`}
                      >
                        {status.label}
                      </span>
                    </td>
                    <td>
                      {hasGuests && (
                        <button
                          type="button"
                          className="mgr-linklike"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(r.key);
                          }}
                        >
                          View bookings
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SessionPanel({
  selectedKey,
  date,
  experiences,
  bookings,
  count,
  onClose,
}: {
  selectedKey: string;
  date: string;
  experiences: Experience[];
  bookings: SessionBooking[];
  count: number;
  onClose: () => void;
}) {
  const [roomId, time] = selectedKey.split("|");
  const exp = experiences.find((e) => e.id === roomId);
  const name = exp?.name ?? "Session";

  return (
    <>
      <div className="mgr-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="mgr-drawer" role="dialog" aria-modal="true" aria-label={`Bookings for ${name}`}>
        <div className="mgr-drawer-head">
          <div>
            <h2>{name}</h2>
            {exp && <p className="loc">{exp.location}</p>}
            <p className="dt">
              {formatDateLong(date)} · {formatTime(time)}
            </p>
          </div>
          <button type="button" className="mgr-drawer-close" onClick={onClose} aria-label="Close panel">
            ×
          </button>
        </div>

        <div className="mgr-drawer-body">
          <p className="mgr-drawer-count">
            {count}
            {exp ? `/${exp.capacity}` : ""} booked · {bookings.length} booking{bookings.length === 1 ? "" : "s"}
          </p>

          {bookings.length === 0 ? (
            <p className="mgr-empty">No bookings in this session.</p>
          ) : (
            bookings.map((b) => (
              <div className="mgr-drawer-card" key={b.bookingId}>
                <Link href={`/manager/customers/${encodeURIComponent(b.email)}`} className="mgr-drawer-cust">
                  <span className="name">{b.name}</span>
                  <span className="email">{b.email}</span>
                </Link>

                <div className="mgr-drawer-tags">
                  <span>Party of {b.quantity}</span>
                  {b.source === "in_person" && <span className="mgr-pill">In-person</span>}
                  {b.noShow && (
                    <span className="mgr-pill" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
                      No-show
                    </span>
                  )}
                </div>

                <div className="mgr-drawer-money">
                  <span>
                    <span className="k">Total</span>
                    {formatMoney(b.totalCents)}
                  </span>
                  <span>
                    <span className="k">Paid</span>
                    {formatMoney(b.paidCents)}
                  </span>
                  <span className={b.balanceCents > 0 ? "due" : undefined}>
                    <span className="k">Due</span>
                    {formatMoney(b.balanceCents)}
                  </span>
                </div>

                <Link href={`/manager/bookings/${b.bookingId}`} className="mgr-drawer-view">
                  View booking {b.reference} →
                </Link>
              </div>
            ))
          )}

          {exp && count < exp.capacity && (
            <Link href="/manager/bookings/new" className="btn mgr-drawer-book">
              Book now
            </Link>
          )}
          {exp && (
            <Link
              href={`/manager/bookings?date=${date}&q=${encodeURIComponent(exp.name)}`}
              className="mgr-drawer-all"
            >
              Open in Bookings →
            </Link>
          )}
        </div>
      </aside>
    </>
  );
}
