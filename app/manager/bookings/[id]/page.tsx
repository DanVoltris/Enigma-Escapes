import Link from "@/components/IntentLink";
import { canSeeLocation, hasPermission, requirePermission } from "@/lib/auth";
import { notFound } from "next/navigation";
import BookingActions from "@/components/manager/BookingActions";
import EditCustomer from "@/components/manager/EditCustomer";
import BookingNotes from "@/components/manager/BookingNotes";
import BookingTabs, { type PurchaseLine } from "@/components/manager/BookingTabs";
import GameResultForm from "@/components/manager/GameResultForm";
import NoShowToggle from "@/components/manager/NoShowToggle";
import { getBooking, getBookingsByIds, listPromos } from "@/lib/db";
import { getRewardCode, rewardForBooking } from "@/lib/reward-codes";
import { portalBadges } from "@/lib/portal-badges";
import { listExperiences } from "@/lib/experiences";
import { maxPerBooking } from "@/lib/capacity";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-methods";
import { lineCents, outstandingCents, paidPerPersonFor, promoMissesRooms, refundGoingBackCents } from "@/lib/pricing";
import { getPricingMode } from "@/lib/pricing-settings";
import { emailConfigured } from "@/lib/email";
import { cardEntryKey, stripeConfigured } from "@/lib/stripe";
import { activeTaxPercent, listTaxes } from "@/lib/taxes";
import { formatDateLong, formatMoney, formatTime, formatTimestamp } from "@/lib/format";
import { promoScopeOf } from "@/lib/promo-dates";

export const dynamic = "force-dynamic";

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || "?";
}

export default async function ManagerBookingDetail({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission("bookings.view", "/manager/bookings/[id]");
  const { id } = await params;
  const [booking, experiences, promos, taxes, pricingMode, taxPercent] = await Promise.all([
    getBooking(id),
    listExperiences(),
    listPromos(),
    listTaxes(),
    getPricingMode(),
    activeTaxPercent(),
  ]);
  if (!booking) notFound();
  const badge = await portalBadges();
  // Scoped accounts reach bookings by id from links elsewhere; the list only
  // shows bookings with a session in their locations, so neither does this.
  if (!booking.items.some((i) => canSeeLocation(staff, i.location))) notFound();

  const { customer, items, pricing } = booking;
  const emailReady = emailConfigured();
  const name = `${customer.firstName} ${customer.lastName}`.trim();
  const created = new Date(booking.createdAt);
  const expMap = new Map(experiences.map((e) => [e.id, e]));

  // Every room's list price added up — the denominator for working out what
  // one room of several is worth on this booking.
  const listedTotalCents = items.reduce((sum, i) => sum + lineCents(i), 0);
  const purchases: PurchaseLine[] = items.map((i) => ({
    roomName: i.roomName,
    // The portal shows a room as its short name on its location's colour.
    imageUrl: null,
    icon: null,
    badgeBg: badge(i.roomId, i.roomName, i.location).bg,
    badgeFg: badge(i.roomId, i.roomName, i.location).fg,
    label: badge(i.roomId, i.roomName, i.location).label,
    when: `${formatDateLong(i.date)} · ${formatTime(i.time)}`,
    duration: `${i.durationMinutes} min`,
    quantity: i.quantity,
    ...(i.chargedQuantity && i.chargedQuantity > i.quantity ? { chargedQuantity: i.chargedQuantity } : {}),
    amountCents: lineCents(i),
    paidPerPersonCents: paidPerPersonFor(i.priceCents, taxPercent, pricingMode),
    ...(i.staffPriceFromCents !== undefined
      ? { wasPaidPerPersonCents: paidPerPersonFor(i.staffPriceFromCents, taxPercent, pricingMode) }
      : {}),
  }));

  const outstanding = outstandingCents(booking);
  const manualPayments = pricing.payments ?? [];
  // A gift voucher counts inside paidCents, so it comes out here to be listed
  // on its own — otherwise it would silently inflate the card figure.
  const voucherPaidCents = pricing.voucherRedeemed ? (pricing.voucherCents ?? 0) : 0;
  const onlinePaidCents =
    pricing.paidCents - voucherPaidCents - manualPayments.reduce((s, p) => s + p.amountCents, 0);
  const participants = customer.participants ?? [];
  const appliedTo = Array.from(new Set(items.map((i) => i.roomName))).join(", ");

  // Both ends of the 20% reward: the code this booking earned (and where it
  // was spent), and the code it was booked with (and which booking issued it).
  const earned = await rewardForBooking(booking.id).catch(() => undefined);
  const spentWith = pricing.rewardCode ? await getRewardCode(pricing.rewardCode).catch(() => undefined) : undefined;
  const rewardLinks = await getBookingsByIds(
    [earned?.usedBooking, spentWith?.earnedBooking].filter((x): x is string => typeof x === "string")
  ).catch(() => new Map());
  const earnedSpentOn = earned?.usedBooking ? rewardLinks.get(earned.usedBooking) : undefined;
  const cameFrom = spentWith?.earnedBooking ? rewardLinks.get(spentWith.earnedBooking) : undefined;

  // Activity, newest first: manual payments (timestamped), then creation.
  const activity: { text: string; at: string }[] = [
    ...manualPayments.map((p) => ({
      text: `Payment of ${formatMoney(p.amountCents)} recorded (${
        PAYMENT_METHOD_LABEL[p.method]
      })${p.note ? ` — ${p.note}` : ""}`,
      at: p.at,
    })),
    ...participants.map((p) => ({ text: `Participant ${p.firstName} ${p.lastName} added`, at: p.addedAt })),
    {
      text: `${booking.source === "in_person" ? "Walk-in" : "Online"} booking created${
        booking.paymentOption === "deposit"
          ? " (deposit paid)"
          : booking.paymentOption === "none"
            ? " (nothing taken yet)"
            : ""
      }${booking.promoCode ? ` · promo ${booking.promoCode}` : ""}`,
      at: booking.createdAt,
    },
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <>
      <div className="cust-topbar">
        <Link href="/manager/bookings">← Back to all bookings</Link>
        <div className="bk-actions">
          <a href={`mailto:${customer.email}`}>Email customer</a>
          {/* A cancelled booking is not attending anything — no toggle, just the fact. */}
          {booking.status === "cancelled" ? (
            <span className="bk-status cancelled">Cancelled</span>
          ) : (
            <NoShowToggle id={booking.id} initial={booking.noShow} />
          )}
        </div>
      </div>

      <div className="cust-profile">
        <aside>
          <div className="cust-side">
            <div className="cust-avatar" aria-hidden="true">
              {initials(customer.firstName, customer.lastName)}
            </div>
            <h1 className="cust-name">{name}</h1>
            <p className="cust-since">
              <Link href={`/manager/customers/${encodeURIComponent(customer.email)}`}>View customer profile</Link>
            </p>

            <div className="cust-info">
              <h2>Booking {booking.reference}</h2>
              {booking.status === "cancelled" && (
                <p className="bk-cancelled-note">
                  <strong>This booking was cancelled.</strong> The spots are back on sale and nothing further is owed
                  {/* Owed is the whole refund and refunded the part already
                      back (lib/pricing.ts), so only the difference is unsettled. */}
                  {(pricing.refundOwedCents ?? 0) > (pricing.refundedCents ?? 0)
                    ? ` — a refund of ${formatMoney((pricing.refundOwedCents ?? 0) - (pricing.refundedCents ?? 0))} is still to be settled`
                    : ""}
                  .
                </p>
              )}
              {pricing.rewardVoidedAt && booking.status !== "cancelled" && (
                <p className="bk-alert-note">
                  <strong>Collect {formatMoney(pricing.rewardOwedCents ?? 0)} from this customer.</strong> Their{" "}
                  {pricing.rewardCode ? `${pricing.rewardCode} ` : ""}discount was cancelled along with the booking
                  that earned it, so this booking is back at full price. See the note below.
                </p>
              )}
              <p>
                Placed {formatTimestamp(created)}
                <br />
                {booking.source === "in_person" ? "In-person / walk-in" : "Booked online"}
                <br />
                <span className="sub">
                  {booking.paymentOption === "deposit"
                    ? "Deposit option"
                    : booking.paymentOption === "none"
                      ? "Nothing taken at the desk"
                      : "Full payment option"}
                </span>
                {earned && (
                  <>
                    <br />
                    <span className="sub">
                      Earned {earned.percentOff}% code <code>{earned.code}</code>
                      {earnedSpentOn ? (
                        <>
                          {" "}
                          — spent on <Link href={`/manager/bookings/${earnedSpentOn.id}`}>{earnedSpentOn.reference}</Link>
                        </>
                      ) : earned.status === "revoked" ? (
                        " — cancelled with this booking"
                      ) : (
                        " — not used yet"
                      )}
                    </span>
                  </>
                )}
                {spentWith && (
                  <>
                    <br />
                    <span className="sub">
                      Booked with {spentWith.percentOff}% code <code>{spentWith.code}</code>
                      {cameFrom ? (
                        <>
                          {" "}
                          — earned on <Link href={`/manager/bookings/${cameFrom.id}`}>{cameFrom.reference}</Link>
                        </>
                      ) : null}
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="cust-info">
              <h2>Information</h2>
              <p>
                <span className="cust-info-row">
                  <span className="ico" aria-hidden="true">✉</span>
                  <a href={`mailto:${customer.email}`}>{customer.email}</a>
                </span>
                <span className="cust-info-row">
                  <span className="ico" aria-hidden="true">☎</span>
                  <a href={`tel:${customer.phone}`}>{customer.phone}</a>
                </span>
                <span className="cust-info-row">
                  <span className="ico" aria-hidden="true">✦</span>
                  <span className="sub">
                    {customer.subscribe ? "Subscribed to marketing emails" : "Not subscribed to marketing emails"}
                  </span>
                </span>
              </p>
              {hasPermission(staff, "bookings.modify") && <EditCustomer bookingId={booking.id} />}
            </div>

            <GameResultForm bookingId={booking.id} initial={booking.gameResult} />

            {/* Every live booking, however many rooms are on it. It used to be
                single-session only, which left a two-room booking with no way to
                change a guest count at all. */}
            {booking.status !== "cancelled" && items.length > 0 && (
              <BookingActions
                bookingId={booking.id}
                paidCents={pricing.paidCents}
                stripeLive={stripeConfigured()}
                sessions={items.map((i) => ({
                  roomId: i.roomId,
                  roomName: i.roomName,
                  date: i.date,
                  time: i.time,
                  quantity: i.quantity,
                  // What the room is sold for, so the panel can say when staff
                  // go over it. A room since deleted leaves what's booked as
                  // the limit, which refuses nothing that is already there.
                  maxGuests: (() => {
                    const exp = experiences.find((e) => e.id === i.roomId);
                    return exp ? maxPerBooking(exp) : i.quantity;
                  })(),
                  // What to offer back if only this room is cancelled: its share
                  // of the booking's total, tax and any discount included, and
                  // never more than was actually paid. The server caps it again.
                  shareCents: Math.min(
                    pricing.paidCents,
                    listedTotalCents > 0
                      ? Math.round((pricing.totalCents * lineCents(i)) / listedTotalCents)
                      : 0
                  ),
                }))}
                rooms={experiences
                  .filter((e) => e.active)
                  .map((e) => ({ id: e.id, name: e.name, location: e.location }))}
              />
            )}
          </div>
        </aside>

        <div className="cust-main">
          <div className="mgr-card">
            <BookingTabs
              emailReady={emailReady}
              bookingId={booking.id}
              reference={booking.reference}
              purchases={purchases}
              promoCode={booking.promoCode}
              discountCents={pricing.discountCents}
              activePromos={promos
                // A code for one room or some game dates isn't offered on a
                // booking without them. (The days it can be used don't bind
                // the desk.)
                .filter((p) => p.active && !promoMissesRooms(promoScopeOf(p), booking.items))
                .map((p) => ({
                  code: p.code,
                  percentOff: p.percentOff,
                  amountOffCents: p.amountOffCents,
                  amountPerPerson: p.amountPerPerson,
                }))}
              customerName={name}
              customerEmail={customer.email}
              participants={participants}
              taxes={taxes.filter((t) => t.active).map((t) => ({ name: t.name, percent: t.percent }))}
              gstCents={pricing.gstCents}
              appliedTo={appliedTo}
              payments={manualPayments}
              onlinePaidCents={onlinePaidCents}
              voucherCode={pricing.voucherCode ?? null}
              voucherPaidCents={voucherPaidCents}
              balanceCents={pricing.balanceCents}
              cancelled={booking.status === "cancelled"}
              cardKey={cardEntryKey()}
              priceSettings={{
                taxPercent,
                taxInclusive: pricingMode.taxInclusive,
                canEdit: hasPermission(staff, "bookings.modify") && booking.status !== "cancelled",
              }}
            />

            <div className="cust-totals">
              <div>
                <div className="label">Subtotal</div>
                {/* Before the discount, so the column adds up. The stored
                    subtotal is already net of it, which read as
                    "$0.00 subtotal, −$921.60 discount" on a booking given
                    away — three figures that couldn't be reconciled. */}
                <div className="value">{formatMoney(pricing.subtotalCents + pricing.discountCents)}</div>
              </div>
              {(pricing.flatFeeCents ?? 0) > 0 && (
                <div>
                  {/* The fee is charged once for the booking, so it appears in
                      no room's line above — without this the subtotal is larger
                      than the sessions listed and nothing says why. */}
                  <div className="label">Corporate event</div>
                  <div className="value">{formatMoney(pricing.flatFeeCents ?? 0)}</div>
                </div>
              )}
              {pricing.discountCents > 0 && (
                <div>
                  <div className="label">Discount</div>
                  <div className="value">−{formatMoney(pricing.discountCents)}</div>
                </div>
              )}
              <div>
                <div className="label">Taxes</div>
                <div className="value">{formatMoney(pricing.gstCents)}</div>
              </div>
              <div>
                <div className="label">Total</div>
                <div className="value">{formatMoney(pricing.totalCents)}</div>
              </div>
              <div>
                <div className="label">Total paid</div>
                <div className="value">{formatMoney(pricing.paidCents)}</div>
              </div>
              {/* Shown whenever money is going back, so a refunded booking
                  can't read as settled. Without it the page said "paid $120.04,
                  nothing owing" on one refunded in full. */}
              {refundGoingBackCents(pricing) > 0 && (
                <div>
                  <div className="label">Refunded</div>
                  <div className="value">−{formatMoney(refundGoingBackCents(pricing))}</div>
                </div>
              )}
              <div>
                <div className="label">Total due</div>
                {/* Total less what the venue actually kept, so refunding a
                    deposit puts it back on the bill. A cancelled one is zero and
                    says so, or the figures look like they don't add up. */}
                <div className={`value${outstanding > 0 ? " due" : ""}`}>
                  {formatMoney(outstanding)}
                  {booking.status === "cancelled" && (
                    <>
                      <br />
                      <span className="sub" style={{ fontWeight: 400 }}>cancelled</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mgr-two-col">
            <div className="mgr-card">
              <h2>Activity</h2>
              <ul className="cust-activity">
                {activity.map((a, i) => (
                  <li key={i}>
                    <span className="dot" aria-hidden="true">
                      {initials(customer.firstName, customer.lastName)}
                    </span>
                    <div className="body">
                      <div>{a.text}</div>
                      <div className="when">
                        {formatTimestamp(a.at)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mgr-card">
              <h2>Notes</h2>
              <BookingNotes
                bookingId={booking.id}
                notes={booking.notes}
                canEdit={hasPermission(staff, "bookings.modify")}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
