// Booking requests: bookings that start inside the venue's request window
// (SiteSettings.requestWindowMinutes) go through manager approval instead of
// instant checkout. Accepted requests
// carry a token the customer uses to finish (details + payment) — see
// /request/[token] and the requestToken check in create-booking.
import { randomBytes, randomUUID } from "crypto";
import { minutesUntilSlot } from "./format";
import { rest, restError } from "./supabase";

// pending   — waiting on staff
// accepted  — staff said yes; the customer has been texted and must reply Y
// confirmed — customer replied Y; they turn up and pay in store
// declined / cancelled / expired / completed — done with, holds nothing
export type RequestStatus =
  | "pending"
  | "accepted"
  | "confirmed"
  | "declined"
  | "completed"
  | "cancelled"
  | "expired";

// A request holds its slot from the moment it arrives until it is dead. Staff
// approval and the customer's Y both take time, and in that time the slot must
// not be sellable to anyone else — the whole point of the hold.
export const HOLDING_STATUSES: RequestStatus[] = ["pending", "accepted", "confirmed"];

// How long the customer has to reply Y, and when they get nudged.
export const REPLY_REMINDER_MINUTES = 15;
export const REPLY_DEADLINE_MINUTES = 30;
// How close to the session the hold stops being managed automatically. Inside
// this, staff are dealing with the group in person and the software should keep
// its hands off.
export const REPLY_GRACE_MINUTES = 10;

// How long a held request actually gets to reply, and whether it may be
// released at all. A null deadline means never release it automatically.
//
// The flat thirty minutes took no account of when the game starts. A request
// accepted seven minutes before its session was released twenty-three minutes
// INTO it — cancelling a booking for a group that may well have been in the
// room, and freeing a slot nobody could have bought anyway. Five of the ten
// bookings lost this way in a month were accepted with under 45 minutes to go.
//
// So the window is capped to end REPLY_GRACE_MINUTES before the session, and
// once the session is that close, or has started, nothing is released at all —
// it goes to staff instead, who can see it in the Requests tab.
export function replyWindow(
  minutesUntilSession: number,
  minutesWaited: number
): { deadline: number | null; reminderAt: number | null } {
  // Measured against the session as it stands NOW, not against how far away it
  // was when staff accepted. The sweep rides on site traffic, so on a quiet
  // afternoon it can run well after a window expired — and releasing then, with
  // the game about to start, is the very thing this is here to stop.
  if (minutesUntilSession < REPLY_GRACE_MINUTES) return { deadline: null, reminderAt: null };
  // Minutes from the moment staff accepted to the session start — fixed, so it
  // is the same however long the reply has been outstanding.
  const runway = minutesUntilSession + minutesWaited;
  const deadline = Math.min(REPLY_DEADLINE_MINUTES, runway - REPLY_GRACE_MINUTES);
  return { deadline, reminderAt: Math.max(1, Math.min(REPLY_REMINDER_MINUTES, Math.round(deadline / 2))) };
}

export type BookingRequest = {
  id: string;
  createdAt: string;
  roomId: string;
  roomName: string;
  location: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  quantity: number;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  status: RequestStatus;
  // What it was before the session started and it counted as expired — so the
  // Requests page can still say "Accepted" or "Confirmed" rather than a bare
  // "Expired" for something staff said yes to. Display only.
  statusBeforeExpiry: RequestStatus;
  token: string;
  decidedAt: string | null;
  bookingId: string | null;
  remindedAt: string | null;
};

type Row = {
  id: string; created_at: string; room_id: string; room_name: string; location: string;
  date: string; time: string; quantity: number; first_name: string; last_name: string;
  phone: string; email: string | null; status: string; token: string;
  decided_at: string | null; booking_id: string | null;
  reminded_at?: string | null;
};

function toRequest(r: Row): BookingRequest {
  const stored = ["pending", "accepted", "confirmed", "declined", "completed", "cancelled", "expired"].includes(
    r.status
  )
    ? (r.status as RequestStatus)
    : "pending";
  // A request whose slot has started is dead regardless of stored status
  // (unless it already became a booking or was declined).
  const status: RequestStatus =
    HOLDING_STATUSES.includes(stored) && minutesUntilSlot(r.date, r.time) <= 0 ? "expired" : stored;
  return {
    id: r.id, createdAt: r.created_at, roomId: r.room_id, roomName: r.room_name, location: r.location,
    date: r.date, time: r.time, quantity: r.quantity, firstName: r.first_name, lastName: r.last_name,
    phone: r.phone, email: r.email, status, statusBeforeExpiry: stored, token: r.token, decidedAt: r.decided_at, bookingId: r.booking_id,
    remindedAt: r.reminded_at ?? null,
  };
}

export async function createRequest(input: {
  roomId: string; roomName: string; location: string; date: string; time: string;
  quantity: number; firstName: string; lastName: string; phone: string; email: string | null;
}): Promise<BookingRequest> {
  const row: Row = {
    id: randomUUID(),
    created_at: new Date().toISOString(),
    room_id: input.roomId, room_name: input.roomName, location: input.location,
    date: input.date, time: input.time, quantity: input.quantity,
    first_name: input.firstName, last_name: input.lastName,
    phone: input.phone, email: input.email,
    status: "pending",
    token: randomBytes(24).toString("hex"),
    decided_at: null, booking_id: null, reminded_at: null,
  };
  const res = await rest("booking_requests", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw await restError(res, "Sending the booking request");
  return toRequest(row);
}

export async function listRequests(): Promise<BookingRequest[]> {
  const res = await rest("booking_requests?select=*&order=created_at.desc");
  if (res.status === 404) return []; // table not created yet
  if (!res.ok) throw await restError(res, "Loading booking requests");
  return ((await res.json()) as Row[]).map(toRequest);
}

export async function getRequestByToken(token: string): Promise<BookingRequest | undefined> {
  if (!/^[a-f0-9]{48}$/.test(token)) return undefined;
  const res = await rest(`booking_requests?token=eq.${token}&select=*&limit=1`);
  if (!res.ok) throw await restError(res, "Loading the booking request");
  const rows = (await res.json()) as Row[];
  return rows[0] ? toRequest(rows[0]) : undefined;
}

export async function getRequestById(id: string): Promise<BookingRequest | undefined> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return undefined;
  const res = await rest(`booking_requests?id=eq.${id}&select=*&limit=1`);
  if (!res.ok) throw await restError(res, "Loading the booking request");
  const rows = (await res.json()) as Row[];
  return rows[0] ? toRequest(rows[0]) : undefined;
}

// `from` makes the change conditional: it only applies while the request is
// still in that status, and the result says whether it did. The reply flow
// needs this — a sweep, a second overlapping sweep and the customer's own text
// can all act on the same request at once, and without it the last one to write
// wins (a Y confirmed, then overwritten by a release that loaded it a second
// earlier).
export async function setRequestStatus(
  id: string,
  status: RequestStatus,
  bookingId?: string,
  from?: RequestStatus
): Promise<boolean> {
  const patch: Record<string, unknown> = { status, decided_at: new Date().toISOString() };
  if (bookingId) patch.booking_id = bookingId;
  const res = await rest(`booking_requests?id=eq.${id}${from ? `&status=eq.${from}` : ""}`, {
    method: "PATCH",
    headers: { Prefer: from ? "return=representation" : "return=minimal" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw await restError(res, "Updating the booking request");
  if (!from) return true;
  return ((await res.json()) as Row[]).length > 0;
}

// Slots held by a live request, keyed "roomId|time", with how many seats each
// holds. Availability subtracts these so a slot someone is mid-request for
// can't be sold underneath them — and so a second customer can't request it
// either. Expired rows are ignored by the same rule toRequest applies, and so
// are requests staff have accepted: accepting books them, and that booking
// already counts, so holding the seats as well would take them twice.
export async function heldSeatsForDate(date: string): Promise<Map<string, number>> {
  const held = new Map<string, number>();
  try {
    const statuses = HOLDING_STATUSES.join(",");
    const res = await rest(
      `booking_requests?select=room_id,time,quantity,status,date,booking_id&date=eq.${encodeURIComponent(date)}` +
        `&status=in.(${statuses})`
    );
    if (!res.ok) return held;
    for (const r of (await res.json()) as Row[]) {
      if (minutesUntilSlot(r.date, r.time) <= 0) continue; // dead, holds nothing
      if (r.booking_id) continue; // its booking holds the seats
      const key = `${r.room_id}|${r.time}`;
      held.set(key, (held.get(key) ?? 0) + r.quantity);
    }
  } catch (err) {
    console.error("loading held slots failed:", err); // never block availability on this
  }
  return held;
}

// The same for one slot, for the checks that only care about one.
export async function heldSeats(roomId: string, date: string, time: string): Promise<number> {
  return (await heldSeatsForDate(date)).get(`${roomId}|${time}`) ?? 0;
}

// Requests whose customer has been asked to reply and hasn't yet — the sweep
// reads this to send reminders and to cancel the ones that ran out of time.
export async function requestsAwaitingReply(): Promise<BookingRequest[]> {
  const res = await rest(`booking_requests?select=*&status=eq.accepted&order=decided_at.asc`);
  if (!res.ok) return [];
  return ((await res.json()) as Row[]).map(toRequest).filter((r) => r.status === "accepted");
}

// The live requests for a phone number, newest first — how an inbound "Y"
// finds what it is answering, since a text carries nothing but the number it
// came from.
export async function liveRequestsForPhone(phone: string): Promise<BookingRequest[]> {
  const digits = phone.replace(/\D/g, "").slice(-10);
  if (digits.length < 10) return [];
  // The phone is stored as the customer typed it — "(204) 555-0134", "204 555
  // 0134" — while Twilio sends +12045550134. Matching the bare digits only found
  // people who typed no punctuation; everyone else's Y was answered "no booking
  // waiting" and their hold lapsed. So the database is asked for the digits in
  // order with anything between them, and the exact comparison happens here.
  const loose = digits.split("").join("*");
  const res = await rest(`booking_requests?select=*&phone=like.*${loose}*&order=created_at.desc&limit=20`);
  if (!res.ok) return [];
  return ((await res.json()) as Row[])
    .filter((r) => r.phone.replace(/\D/g, "").slice(-10) === digits)
    .slice(0, 5)
    .map(toRequest);
}

// Stamps when the reminder went out, so the sweep never sends it twice.
// Returns false if it couldn't be stamped — including when the column doesn't
// exist yet. The caller stamps BEFORE texting, so a database that can't
// remember having reminded someone sends nothing at all, rather than the same
// nudge every five minutes until their slot lapses. Only an unstamped row is
// stamped, so when two sweeps overlap just one of them gets to send it.
export async function markReminded(id: string): Promise<boolean> {
  try {
    const res = await rest(`booking_requests?id=eq.${id}&reminded_at=is.null`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ reminded_at: new Date().toISOString() }),
    });
    if (!res.ok) {
      console.error("marking a request reminded failed:", await res.text().catch(() => ""));
      return false;
    }
    return ((await res.json()) as Row[]).length > 0;
  } catch (err) {
    console.error("marking a request reminded failed:", err);
    return false;
  }
}
