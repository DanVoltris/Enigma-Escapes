"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "@/components/IntentLink";
import RoomBadge from "@/components/RoomBadge";
import { formatDateLong, formatMoney, formatTime } from "@/lib/format";

// Column sizing for the occupancy grid. Room columns share whatever width is going,
// down to MIN_ROOM_COL_PX; below that the grid scrolls sideways instead of squashing.
const TIME_COL_PX = 84;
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
  isPrivate: boolean; // one booking takes the whole session
  badgeBg: string;
  badgeFg: string;
  icon?: string | null;
  label?: string;
  times: string[]; // start times offered on the viewed date
};

// Whether a session can still take a booking: a private room is taken by its
// first booking, whatever the head count (lib/capacity.ts remainingSpots).
const hasRoom = (e: Experience, count: number) => (e.isPrivate ? count === 0 : count < e.capacity);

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
  // The laptop grid shows one location at a time (or All), like the phone.
  const desk = usePhoneLocation(experiences, DESK_LOCATION_KEY, true);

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
            Who&apos;s booked into each session. Click a session to see its bookings or book it.
          </p>
          <PhoneGrid
            experiences={experiences}
            allTimes={allTimes}
            countOf={countOf}
            sessionsByKey={sessionsByKey}
            blocked={blocked}
            onSelect={setSelectedKey}
          />
          {(() => {
            const all = desk.current === ALL_LOCATIONS;
            const rooms = all ? experiences : experiences.filter((e) => e.location === desk.current);
            const countOfRoom = countOf;
            // Only the times one of these rooms runs (or has someone booked into).
            const rows = allTimes.filter((t) => rooms.some((e) => e.times.includes(t) || countOfRoom(`${e.id}|${t}`) > 0));
            const nowRow = isToday ? rows.findIndex((t) => minutesOf(t) >= nowMinutes) : -1;
            const nowLabel = formatTime(`${String(Math.floor(nowMinutes / 60)).padStart(2, "0")}:${String(nowMinutes % 60).padStart(2, "0")}`);
            return (
          <>
          <div className="cal-desktop-only cal-desk-locs">
            <LocationButtons locations={desk.locations} current={desk.current} pick={desk.pick} />
          </div>
          {rooms.length === 0 || rows.length === 0 ? (
            <p className="mgr-empty cal-desktop-only">Nothing runs at {desk.current} on this day.</p>
          ) : (
          <div className="mgr-cal-wrap cal-desktop-only">
            {/* The grid lays out with fixed columns (see .mgr-cal in globals.css), so it
                fills the window exactly instead of letting the longest room name push the
                last column off the right edge. This floor is what it refuses to shrink
                below — past it the wrapper scrolls sideways rather than squeezing the
                columns into something unreadable. Computed here because it depends on how
                many rooms there are. */}
            <table className="mgr-cal" style={{ minWidth: TIME_COL_PX + rooms.length * MIN_ROOM_COL_PX }}>
              <thead>
                <tr>
                  <th>Time</th>
                  {rooms.map((e) => (
                    <th key={e.id}>
                      <span className="cal-room-head">
                        <RoomBadge name={e.name} bg={e.badgeBg} fg={e.badgeFg} icon={e.icon} label={e.label} />
                        <span>
                          {e.name}
                          {all && (
                            <>
                              <br />
                              <span className="cal-room-loc">{e.location}</span>
                            </>
                          )}
                        </span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((time, ri) => (
                  <Fragment key={time}>
                  {ri === nowRow && ri > 0 && (
                    <tr className="cal-now-row" aria-hidden="true">
                      <td colSpan={rooms.length + 1}>
                        <span className="today-now">Now · {nowLabel}</span>
                      </td>
                    </tr>
                  )}
                  <tr className={isToday && (nowRow === -1 || ri < nowRow) ? "cal-past" : undefined}>
                    <th scope="row">{formatTime(time)}</th>
                    {rooms.map((e) => {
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
                          ) : !isBlocked && !offSchedule ? (
                            // An open session opens the same panel, with Book
                            // now — as a tap on the phone grid always has.
                            <button
                              type="button"
                              className={`cell${cls} open`}
                              onClick={() => setSelectedKey(key)}
                              title={`${e.name} at ${formatTime(time)}: open — click to book`}
                            >
                              {label}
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
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          )}
          </>
            );
          })()}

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
        <>
        <PhoneList
          isToday={isToday}
          nowMinutes={nowMinutes}
          experiences={experiences}
          countOf={countOf}
          sessionsByKey={sessionsByKey}
          blocked={blocked}
          onSelect={setSelectedKey}
        />
        <div className="cal-desktop-only">
        <ListView
          date={date}
          isToday={isToday}
          nowMinutes={nowMinutes}
          experiences={experiences}
          countOf={countOf}
          onSelect={setSelectedKey}
          blocked={blocked}
        />
        </div>
        </>
      )}

      {selectedKey && (
        <SessionPanel
          selectedKey={selectedKey}
          date={date}
          experiences={experiences}
          bookings={sessionsByKey[selectedKey] ?? []}
          count={countOf(selectedKey)}
          isBlocked={blocked.has(selectedKey)}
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
// The laptop/iPad grid remembers its own choice, which can also be All.
const DESK_LOCATION_KEY = "voltris-cal-location-desk";
const ALL_LOCATIONS = "All locations";

// The location a phone is looking at — shared by the grid and the list, and
// remembered on that phone.
function usePhoneLocation(experiences: Experience[], storageKey = PHONE_LOCATION_KEY, allowAll = false) {
  const locations = useMemo(() => {
    const out: string[] = allowAll ? [ALL_LOCATIONS] : [];
    for (const e of experiences) if (!out.includes(e.location)) out.push(e.location);
    return out;
  }, [experiences, allowAll]);
  // A computer starts on the first location rather than All: a dozen-plus
  // rooms in one grid is what made the old calendar hard to read.
  const first = allowAll ? (locations[1] ?? locations[0] ?? "") : (locations[0] ?? "");
  const [location, setLocation] = useState<string>(first);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved && locations.includes(saved)) setLocation(saved);
    } catch {
      /* storage unavailable: start on the first location */
    }
  }, [locations, storageKey]);
  const pick = (loc: string) => {
    setLocation(loc);
    try {
      localStorage.setItem(storageKey, loc);
    } catch {
      /* not remembered, still shown */
    }
  };
  const current = locations.includes(location) ? location : first;
  return { locations, current, pick };
}

function LocationButtons({
  locations,
  current,
  pick,
}: {
  locations: string[];
  current: string;
  pick: (loc: string) => void;
}) {
  if (locations.length < 2) return null;
  return (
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
  );
}

// The List tab as a phone shows it: one location, sessions grouped under their
// start time (pinned while scrolling), each a tappable row with who's in it and
// a status tag. All · Booked · Open to book narrow it down; on today, sessions
// already started fold away behind "Show earlier" and a NOW line marks the time.
function PhoneList({
  isToday,
  nowMinutes,
  experiences,
  countOf,
  sessionsByKey,
  blocked,
  onSelect,
}: {
  isToday: boolean;
  nowMinutes: number;
  experiences: Experience[];
  countOf: (key: string) => number;
  sessionsByKey: Record<string, SessionBooking[]>;
  blocked: Set<string>;
  onSelect: (key: string) => void;
}) {
  const { locations, current, pick } = usePhoneLocation(experiences);
  const [filter, setFilter] = useState<"all" | "booked" | "open">("all");
  const [showEarlier, setShowEarlier] = useState(false);

  const rooms = experiences.filter((e) => e.location === current);
  const sessions = rooms.flatMap((e) => {
    // Booked sessions off the room's times (carried over from the old system) count too.
    const times = new Set(e.times);
    for (const key of Object.keys(sessionsByKey)) {
      const [rid, t] = key.split("|");
      if (rid === e.id && countOf(key) > 0) times.add(t);
    }
    return [...times].map((time) => {
      const key = `${e.id}|${time}`;
      return {
        key,
        time,
        exp: e,
        count: countOf(key),
        isBlocked: blocked.has(key),
        past: isToday && minutesOf(time) <= nowMinutes,
        bookings: sessionsByKey[key] ?? [],
      };
    });
  });
  const guests = sessions.reduce((sum, x) => sum + x.count, 0);

  const matching = sessions.filter((x) =>
    filter === "booked" ? x.count > 0 : filter === "open" ? !x.isBlocked && !x.past && hasRoom(x.exp, x.count) : true
  );
  const earlier = matching.filter((x) => x.past);
  const shown = showEarlier ? matching : matching.filter((x) => !x.past);
  const times = [...new Set(shown.map((x) => x.time))].sort();
  let nowPlaced = false;

  return (
    <div className="cal-phone">
      <p className="cal-plist-summary">
        {sessions.length} session{sessions.length === 1 ? "" : "s"} at {current || "this location"} · {guests} guest
        {guests === 1 ? "" : "s"} booked
      </p>
      <LocationButtons locations={locations} current={current} pick={pick} />
      <div className="cal-plist-filters" role="group" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["booked", "Booked"],
            ["open", "Open to book"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            className={`cal-plist-filter${filter === v ? " on" : ""}`}
            aria-pressed={filter === v}
            onClick={() => setFilter(v)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="cal-plist">
        {earlier.length > 0 && (
          <button type="button" className="cal-plist-earlier" onClick={() => setShowEarlier((v) => !v)}>
            {showEarlier ? "Hide earlier sessions" : `Show ${earlier.length} earlier session${earlier.length === 1 ? "" : "s"}`}
          </button>
        )}
        {times.length === 0 && (
          <p className="mgr-empty" style={{ padding: "16px" }}>
            {filter === "all" ? `Nothing runs at ${current || "this location"} on this day.` : "Nothing matches — try All."}
          </p>
        )}
        {times.map((time) => {
          const items = shown
            .filter((x) => x.time === time)
            .sort((a, b) => a.exp.name.localeCompare(b.exp.name));
          const booked = items.filter((x) => x.count > 0).length;
          const nowHere = isToday && !nowPlaced && minutesOf(time) > nowMinutes;
          if (nowHere) nowPlaced = true;
          return (
            <section key={time}>
              {nowHere && (
                <div className="cal-plist-now">
                  <span>NOW</span>
                </div>
              )}
              <h3 className="cal-plist-time">
                <span>{formatTime(time)}</span>
                <span className="note">
                  {items.length} room{items.length === 1 ? "" : "s"}
                  {booked ? ` · ${booked} booked` : ""}
                </span>
              </h3>
              {items.map((x) => {
                const full = x.count >= x.exp.capacity;
                // A private room is taken by its first booking, however many
                // came: "Booked", not "Filling" (it can't take another).
                const status = x.isBlocked
                  ? { label: "Blocked", cls: "blocked" }
                  : x.exp.isPrivate && x.count > 0
                    ? { label: "Booked", cls: "full" }
                    : full
                    ? { label: "Full", cls: "full" }
                    : x.count > 0
                      ? { label: "Filling", cls: "some" }
                      : x.past
                        ? { label: "Passed", cls: "passed" }
                        : { label: "Open", cls: "open" };
                const who =
                  x.bookings.length === 0
                    ? x.isBlocked
                      ? "Taken out of service"
                      : "No bookings yet"
                    : x.bookings.length === 1
                      ? `${x.bookings[0].name} · party of ${x.bookings[0].quantity}`
                      : `${x.bookings[0].name} +${x.bookings.length - 1} more`;
                return (
                  <button
                    key={x.key}
                    type="button"
                    className={`cal-plist-row${x.past ? " past" : ""}`}
                    onClick={() => onSelect(x.key)}
                    aria-label={`${x.exp.name} at ${formatTime(time)}: ${status.label}, ${x.count} of ${x.exp.capacity} booked`}
                  >
                    <RoomBadge name={x.exp.name} bg={x.exp.badgeBg} fg={x.exp.badgeFg} icon={x.exp.icon} label={x.exp.label} />
                    <span className="main">
                      <span className="room">{x.exp.name}</span>
                      <span className="who">{who}</span>
                    </span>
                    <span className="side">
                      <span className={`cal-plist-tag ${status.cls}`}>{status.label}</span>
                      {!(x.isBlocked && x.count === 0) && (
                        <span className="count">
                          {x.count}/{x.exp.capacity}
                        </span>
                      )}
                    </span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <polyline points="9 6 15 12 9 18" />
                    </svg>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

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
  const { locations, current, pick } = usePhoneLocation(experiences);
  const rooms = experiences.filter((e) => e.location === current);
  // Only the times one of these rooms runs (or has someone booked into).
  const rows = allTimes.filter((t) => rooms.some((e) => e.times.includes(t) || countOf(`${e.id}|${t}`) > 0));

  return (
    <div className="cal-phone">
      <LocationButtons locations={locations} current={current} pick={pick} />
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
        isPrivate: e.isPrivate,
        badgeBg: e.badgeBg,
        badgeFg: e.badgeFg,
        icon: e.icon,
        label: e.label,
        count: countOf(`${e.id}|${time}`),
      }))
    )
    .sort((a, b) => (a.time === b.time ? a.name.localeCompare(b.name) : a.time.localeCompare(b.time)));

  return (
    <>
      <p className="mgr-page-sub">Every session for the day, in order. Click one to see its bookings or book it.</p>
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
                const full = r.count >= r.capacity || (r.isPrivate && r.count > 0);
                const isBlocked = blocked.has(r.key);
                let status: { label: string; cls: string };
                // Blocked is the headline: it's the reason the slot can't be
                // sold, which matters more than how full it happens to be.
                if (isBlocked) status = { label: "Blocked off", cls: "blocked" };
                else if (passed) status = { label: "Passed", cls: "muted" };
                else if (full) status = { label: r.isPrivate ? "Booked" : "Full", cls: "on" };
                else if (r.count > 0) status = { label: "Filling up", cls: "" };
                else status = { label: "Available", cls: "" };

                const hasGuests = r.count > 0;
                // Sessions with guests open their bookings; open ones open the
                // same panel to book them.
                const canOpen = hasGuests || (!isBlocked && !passed && !full);
                return (
                  <tr
                    key={r.key}
                    onClick={canOpen ? () => onSelect(r.key) : undefined}
                    style={{ ...(passed ? { opacity: 0.6 } : null), ...(canOpen ? { cursor: "pointer" } : null) }}
                  >
                    <td style={{ whiteSpace: "nowrap" }}>{formatTime(r.time)}</td>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <RoomBadge name={r.name} bg={r.badgeBg} fg={r.badgeFg} icon={r.icon} label={r.label} />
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
                      {canOpen && (
                        <button
                          type="button"
                          className="mgr-linklike"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(r.key);
                          }}
                        >
                          {hasGuests ? "View bookings" : "Book"}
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
  isBlocked,
  onClose,
}: {
  selectedKey: string;
  date: string;
  experiences: Experience[];
  bookings: SessionBooking[];
  count: number;
  isBlocked: boolean;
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

          {/* Only where the desk can actually book: a private room with any
              booking is taken (hasRoom), and a blocked session is
              closed. Offering it anyway sent the form to another time. */}
          {exp && !isBlocked && hasRoom(exp, count) && (
            <Link
              href={`/manager/bookings/new?room=${encodeURIComponent(roomId)}&date=${date}&time=${encodeURIComponent(time)}`}
              className="btn mgr-drawer-book"
            >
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
