"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import { formatDateLong, formatTime, formatTimestampTime, minutesUntilSlot } from "@/lib/format";
import type { BookingRequest } from "@/lib/requests";

const STATUS_LABEL: Record<string, string> = {
  accepted: "Held — awaiting their reply",
  confirmed: "Confirmed — pays at venue",
  declined: "Declined",
  cancelled: "Released",
  // Only requests from the old pay-online flow can be "completed".
  completed: "Booked & paid",
  expired: "Expired",
};

// Green is for the ones that ended well: the customer is coming.
const GOOD_STATUSES = new Set(["confirmed", "completed"]);

// A held request counts as expired once its session starts, but "Expired" hid
// what staff had decided. Say what it was: a yes the customer confirmed, a yes
// they never answered, or a request nobody got to.
function decisionLabel(r: BookingRequest): { text: string; good: boolean } {
  if (r.status === "expired") {
    if (r.statusBeforeExpiry === "confirmed") return { text: STATUS_LABEL.confirmed, good: true };
    if (r.statusBeforeExpiry === "accepted") return { text: "Accepted — no reply", good: false };
    if (r.statusBeforeExpiry === "pending") return { text: "Expired — not answered", good: false };
  }
  return { text: STATUS_LABEL[r.status] ?? r.status, good: GOOD_STATUSES.has(r.status) };
}

function countdown(date: string, time: string): { label: string; urgent: boolean } {
  const mins = minutesUntilSlot(date, time);
  if (mins <= 0) return { label: "started", urgent: true };
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return { label: `starts in ${h > 0 ? `${h}h ` : ""}${m}m`, urgent: mins <= 45 };
}

// A number that replied STOP is unreachable by text from our number — Twilio
// refuses the send, so the booking confirmation never arrives either. Staff who
// see this must ring the customer instead.
function OptedOutWarning() {
  return (
    <span className="req-stopped">
      replied STOP — our texts can&apos;t reach them, phone them
    </span>
  );
}

export default function RequestsBoard({
  initialRequests,
  remaining,
  optedOut,
  texts,
}: {
  initialRequests: BookingRequest[];
  remaining: Record<string, number | null>;
  optedOut: Record<string, boolean>;
  texts: Record<string, { text: string; bad: boolean }>;
}) {
  const router = useRouter();
  const [requests, setRequests] = useState(initialRequests);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<BookingRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which row has its contact details showing. One at a time: the point is to
  // find one person's number, not to read the list out.
  const [openId, setOpenId] = useState<string | null>(null);

  async function decide(r: BookingRequest, action: "accept" | "decline" | "confirm") {
    setBusyId(r.id);
    setError(null);
    try {
      const res = await fetch(`/api/manager/requests/${r.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? "Could not update the request.");
      const next = action === "accept" ? "accepted" : action === "confirm" ? "confirmed" : "declined";
      setRequests((rs) => rs.map((x) => (x.id === r.id ? { ...x, status: next } : x)));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the request.");
    } finally {
      setBusyId(null);
      setDeclining(null);
    }
  }

  // The row that opens to show how to reach this person. Everything staff need
  // to pick up the phone or the booking: number, email, when they asked, when
  // it was decided, and the booking it became.
  function Contact({ r }: { r: BookingRequest }) {
    return (
      <dl className="req-contact">
        <dt>Name</dt>
        <dd>
          {r.firstName} {r.lastName}
        </dd>
        <dt>Phone</dt>
        <dd>
          <a href={`tel:${r.phone}`}>{r.phone}</a>
          {optedOut[r.id] && (
            <>
              {" "}
              · <OptedOutWarning />
            </>
          )}
        </dd>
        {r.email && (
          <>
            <dt>Email</dt>
            <dd>
              <a href={`mailto:${r.email}`}>{r.email}</a>
            </dd>
          </>
        )}
        {texts[r.id] && (
          <>
            <dt>Text</dt>
            <dd className={texts[r.id].bad ? "req-stopped" : undefined}>{texts[r.id].text}</dd>
          </>
        )}
        <dt>Asked</dt>
        <dd suppressHydrationWarning>{formatTimestampTime(r.createdAt)}</dd>
        {r.decidedAt && (
          <>
            <dt>Decided</dt>
            <dd suppressHydrationWarning>{formatTimestampTime(r.decidedAt)}</dd>
          </>
        )}
        <dt>Session</dt>
        <dd>
          {r.location} · {formatDateLong(r.date)} · {formatTime(r.time)} · {r.quantity} guest
          {r.quantity === 1 ? "" : "s"}
        </dd>
        {r.bookingId && (
          <>
            <dt>Booking</dt>
            <dd>
              <a href={`/manager/bookings/${r.bookingId}`}>Open the booking</a>
            </dd>
          </>
        )}
      </dl>
    );
  }

  const pending = requests.filter((r) => r.status === "pending");
  // Accepted but not yet confirmed: the hold is running down and staff can end
  // it either way, so these keep their own section rather than scrolling past
  // in the history.
  const held = requests.filter((r) => r.status === "accepted");
  const decided = requests.filter((r) => r.status !== "pending" && r.status !== "accepted").slice(0, 20);

  return (
    <>
      {error && <div className="error-banner">{error}</div>}

      <div className="mgr-card">
        <h2>
          {pending.length === 0
            ? "Waiting on you"
            : `${pending.length} request${pending.length === 1 ? "" : "s"} waiting on you`}
        </h2>
      {pending.length === 0 ? (
        <p className="mgr-empty">No requests waiting — new ones appear here the moment a customer asks.</p>
      ) : (
        <div className="req-grid">
          {pending.map((r) => {
            const cd = countdown(r.date, r.time);
            return (
              <div className="req-card" key={r.id}>
                <div className="req-top">
                  <div className="req-time">
                    <span className="big">{formatTime(r.time)}</span>
                    <span className={`req-countdown${cd.urgent ? " urgent" : ""}`}>{cd.label}</span>
                  </div>
                  <div className="req-what">
                    <div className="req-room">{r.roomName}</div>
                    <div className="req-where">
                      {r.location} · {formatDateLong(r.date)}
                    </div>
                  </div>
                </div>
                <div className="req-rows">
                  <div className="req-row">
                    <span className="req-label">Customer</span>
                    <span>
                      <strong>
                        {r.firstName} {r.lastName}
                      </strong>{" "}
                      · <a href={`tel:${r.phone}`}>{r.phone}</a>
                      {r.email && (
                        <>
                          {" "}
                          · <a href={`mailto:${r.email}`}>{r.email}</a>
                        </>
                      )}
                      {optedOut[r.id] && (
                        <>
                          <br />
                          <OptedOutWarning />
                        </>
                      )}
                    </span>
                  </div>
                  <div className="req-row">
                    <span className="req-label">Group</span>
                    <span>
                      {r.quantity} guest{r.quantity === 1 ? "" : "s"}
                      {remaining[r.id] != null && (
                        <span className="sub"> — {remaining[r.id]} spot(s) currently free</span>
                      )}
                    </span>
                  </div>
                  <div className="req-row">
                    <span className="req-label">Requested</span>
                    <span suppressHydrationWarning>
                      {formatTimestampTime(r.createdAt)}
                    </span>
                  </div>
                </div>
                <div className="req-actions">
                  <button type="button" className="btn" onClick={() => decide(r, "accept")} disabled={busyId === r.id}>
                    {busyId === r.id ? "Working…" : "Accept request"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline req-decline"
                    onClick={() => setDeclining(r)}
                    disabled={busyId === r.id}
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>

      {held.length > 0 && (
        <div className="mgr-card">
          <h2>Held — waiting for their reply</h2>
          <p className="card-sub">
            Each of these is booked and holding its slot, and is released automatically if the customer doesn&apos;t
            reply Y in time. If they confirm another way — they ring, or they&apos;re standing at the desk — confirm it
            here, or the hold will lapse and cancel the booking. Click a row for their contact details.
          </p>
          <ul className="mgr-notes" onKeyDown={(e) => e.key === "Escape" && setOpenId(null)}>
            {held.map((r) => (
              <li key={r.id} className="req-expandable">
                <div className="req-line">
                  <button
                    type="button"
                    className="req-reveal"
                    aria-expanded={openId === r.id}
                    onClick={() => setOpenId(openId === r.id ? null : r.id)}
                  >
                    <span className="req-reveal-name">
                      <strong>
                        {r.roomName} — {formatTime(r.time)}
                      </strong>{" "}
                      · {r.firstName} {r.lastName} · {r.quantity} guest{r.quantity === 1 ? "" : "s"}
                    </span>
                    <span className="sub">
                      {r.phone}
                      {texts[r.id]?.bad && <span className="req-stopped"> · {texts[r.id].text}</span>}
                      {optedOut[r.id] && (
                        <>
                          {" "}
                          · <OptedOutWarning />
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ flexShrink: 0 }}
                    onClick={() => decide(r, "confirm")}
                    disabled={busyId === r.id}
                  >
                    {busyId === r.id ? "Working…" : "They confirmed"}
                  </button>
                </div>
                {openId === r.id && <Contact r={r} />}
              </li>
            ))}
          </ul>
        </div>
      )}

      {decided.length > 0 && (
        <div className="mgr-card">
          <h2>Recent decisions</h2>
          <p className="card-sub">Click a row to see how to reach that person.</p>
          <ul className="mgr-notes" onKeyDown={(e) => e.key === "Escape" && setOpenId(null)}>
            {decided.map((r) => (
              <li key={r.id} className="req-expandable">
                <div className="req-line">
                  <button
                    type="button"
                    className="req-reveal"
                    aria-expanded={openId === r.id}
                    onClick={() => setOpenId(openId === r.id ? null : r.id)}
                  >
                    <span className="req-reveal-name">
                      <strong>
                        {r.roomName} — {formatTime(r.time)}
                      </strong>{" "}
                      · {r.firstName} {r.lastName} · {r.quantity} guest{r.quantity === 1 ? "" : "s"}
                    </span>
                  </button>
                  <span className={`mgr-pill${decisionLabel(r).good ? " on" : ""}`} style={{ flexShrink: 0 }}>
                    {decisionLabel(r).text}
                  </span>
                </div>
                {openId === r.id && <Contact r={r} />}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={declining !== null}
        title="Decline this request?"
        confirmLabel="Yes, decline"
        busy={busyId === declining?.id}
        onConfirm={() => declining && decide(declining, "decline")}
        onCancel={() => busyId === null && setDeclining(null)}
      >
        <p>
          <strong>
            {declining?.firstName} {declining?.lastName}
          </strong>{" "}
          asked for <strong>{declining?.roomName}</strong> at {declining ? formatTime(declining.time) : ""} for{" "}
          {declining?.quantity} guest{(declining?.quantity ?? 0) === 1 ? "" : "s"}.
        </p>
        <p style={{ marginTop: 10 }}>They&apos;ll be texted that the time doesn&apos;t work (when texting is configured).</p>
      </ConfirmDialog>
    </>
  );
}
