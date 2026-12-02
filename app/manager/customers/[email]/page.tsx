import Link from "@/components/IntentLink";
import { lineCents } from "@/lib/pricing";
import { allowedLocations, hasPermission, requirePermission } from "@/lib/auth";
import EditCustomerProfile from "@/components/manager/EditCustomerProfile";
import { notFound } from "next/navigation";
import CustomerTabs, { type Payment, type Promo, type Purchase, type Tax } from "@/components/manager/CustomerTabs";
import { getManualCustomer, isImportedBooking, itemisedLegacy } from "@/lib/customers";
import { listBookingsForEmail } from "@/lib/db";
import { portalBadges } from "@/lib/portal-badges";
import { listExperiences } from "@/lib/experiences";
import { formatDateLong, formatMoney, formatTime, formatTimestamp } from "@/lib/format";

export const dynamic = "force-dynamic";

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || "?";
}

export default async function ManagerCustomerDetail({
  params,
}: {
  params: Promise<{ email: string }>;
}) {
  const staff = await requirePermission("customers.view", "/manager/customers/[email]");
  const { email: rawEmail } = await params;
  const email = decodeURIComponent(rawEmail).toLowerCase();

  // This person's bookings and stored record only — the page used to load
  // every booking and all 44k customer records to show one profile.
  const [everyBooking, experiences, record] = await Promise.all([
    listBookingsForEmail(email),
    listExperiences(),
    getManualCustomer(email),
  ]);
  const badge = await portalBadges();
  // A location-limited account sees this person's bookings at its own
  // locations only, the same cut the Customers list makes — every booking here
  // is a link to its page.
  const scope = allowedLocations(staff);
  const bookings = scope
    ? everyBooking.filter((b) => b.items.some((i) => scope.includes(i.location)))
    : everyBooking;

  if (bookings.length === 0 && !record) notFound();

  const expMap = new Map(experiences.map((e) => [e.id, e]));

  // Most recent booking holds the freshest contact details; failing that, the
  // stored record does.
  const latest = bookings[0] ?? null;
  const customer = latest
    ? latest.customer
    : {
        firstName: record!.firstName,
        lastName: record!.lastName,
        email: record!.email,
        phone: record!.phone,
        subscribe: record!.subscribe,
      };
  const imported = record?.imported ?? null;
  const name = `${customer.firstName} ${customer.lastName}`.trim();
  const since = (latest ? bookings[bookings.length - 1].createdAt : record!.createdAt).slice(0, 10);
  const guests = bookings.reduce((s, b) => s + b.items.reduce((t, i) => t + i.quantity, 0), 0);
  const num = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

  // Lifetime money totals across every booking (real pricing, incl. tax), plus
  // whatever the old system recorded. That export only carries per-customer
  // sums — no subtotal/tax split and no per-booking lines — so the legacy money
  // lands in the three bottom-line figures and the rest stays live-only.
  const sum = (f: (p: (typeof bookings)[number]["pricing"]) => number) =>
    bookings.reduce((s, b) => s + f(b.pricing), 0);
  // Sessions imported from the old system are itemised above *and* inside the
  // totals that system exported per customer, so the legacy figures are shown
  // net of what's already listed — otherwise this customer's history counts
  // twice.
  const itemised = itemisedLegacy(bookings);
  const itemisedValue = bookings
    .filter((b) => isImportedBooking(b.reference))
    .reduce((s, b) => s + b.pricing.totalCents, 0);
  const itemisedDue = bookings
    .filter((b) => isImportedBooking(b.reference))
    .reduce((s, b) => s + b.pricing.balanceCents, 0);
  const net = (legacyTotal: number, listed: number) => Math.max(0, legacyTotal - listed);
  const legacy = {
    total: net(num(imported?.bookingValueCents), itemisedValue),
    paid: net(num(imported?.paidCents), itemised.paidCents),
    due: net(num(imported?.unpaidCents), itemisedDue),
    bookings: net(num(imported?.bookings), itemised.sessions),
  };
  const hasLegacyMoney = legacy.total > 0 || legacy.paid > 0 || legacy.due > 0;
  const totals = {
    subtotal: sum((p) => p.subtotalCents),
    discount: sum((p) => p.discountCents),
    tax: sum((p) => p.gstCents),
    total: sum((p) => p.totalCents) + legacy.total,
    paid: sum((p) => p.paidCents) + legacy.paid,
    due: sum((p) => p.balanceCents) + legacy.due,
  };

  const purchases: Purchase[] = bookings.flatMap((b) =>
    b.items.map((i) => ({
      bookingId: b.id,
      reference: b.reference,
      roomName: i.roomName,
      imageUrl: null,
      icon: null,
      badgeBg: badge(i.roomId, i.roomName, i.location).bg,
      badgeFg: badge(i.roomId, i.roomName, i.location).fg,
      label: badge(i.roomId, i.roomName, i.location).label,
      when: `${formatDateLong(i.date)} · ${formatTime(i.time)}`,
      duration: `${i.durationMinutes} min`,
      quantity: i.quantity,
      amountCents: lineCents(i),
    }))
  );
  const payments: Payment[] = bookings.map((b) => ({
    bookingId: b.id,
    reference: b.reference,
    method:
      b.paymentOption === "deposit" ? "Deposit" : b.paymentOption === "none" ? "Nothing taken" : "Paid in full",
    totalCents: b.pricing.totalCents,
    paidCents: b.pricing.paidCents,
    balanceCents: b.pricing.balanceCents,
  }));
  const taxes: Tax[] = bookings.map((b) => ({
    bookingId: b.id,
    reference: b.reference,
    subtotalCents: b.pricing.subtotalCents,
    gstCents: b.pricing.gstCents,
  }));
  const promos: Promo[] = bookings
    .filter((b) => b.promoCode)
    .map((b) => ({ bookingId: b.id, reference: b.reference, code: b.promoCode as string }));

  return (
    <>
      <div className="cust-topbar">
        <Link href="/manager/customers">← Back to all customers</Link>
        <div className="cust-topbar-actions">
          <a href={`mailto:${customer.email}`} className="btn btn-outline">
            Email
          </a>
          <Link href="/manager/bookings/new" className="btn">
            + New booking
          </Link>
        </div>
      </div>

      <div className="cust-profile">
        <aside className="cust-side">
          <div className="cust-avatar" aria-hidden="true">
            {initials(customer.firstName, customer.lastName)}
          </div>
          <h1 className="cust-name">{name}</h1>
          <p className="cust-since">Customer since {formatDateLong(since)}</p>

          <dl className="cust-facts">
            <div>
              <dt>Bookings</dt>
              <dd>{bookings.length + legacy.bookings}</dd>
            </div>
            <div>
              <dt>Guests brought</dt>
              <dd>{guests || "—"}</dd>
            </div>
          </dl>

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
              {imported?.altPhone && (
                <span className="cust-info-row">
                  <span className="ico" aria-hidden="true">☎</span>
                  <a href={`tel:${imported.altPhone}`}>{imported.altPhone}</a>
                </span>
              )}
            </p>
            {hasPermission(staff, "bookings.modify") && (
              <EditCustomerProfile
                email={customer.email}
                firstName={customer.firstName}
                lastName={customer.lastName}
                phone={customer.phone}
                subscribe={customer.subscribe}
                bookings={bookings.length}
              />
            )}
          </div>

          {imported && (
            <div className="cust-info">
              <h2>Previous booking system</h2>
              <p>
                <span className="cust-info-row">
                  <span className="sub">
                    {legacy.bookings === 0 && legacy.paid === 0
                      ? "Everything it recorded for them is listed above."
                      : `${legacy.bookings} further booking${legacy.bookings === 1 ? "" : "s"} · ${formatMoney(legacy.paid)} paid`}
                  </span>
                </span>
                {legacy.due > 0 && (
                  <span className="cust-info-row">
                    <span className="sub">{formatMoney(legacy.due)} left unpaid</span>
                  </span>
                )}
                {num(imported.creditRemainingCents) > 0 && (
                  <span className="cust-info-row">
                    <span className="sub">
                      {formatMoney(num(imported.creditRemainingCents))} credit remaining
                    </span>
                  </span>
                )}
                {imported.lastAttended && (
                  <span className="cust-info-row">
                    <span className="sub">
                      Last played {imported.lastAttended}
                      {imported.lastItem ? ` — ${imported.lastItem}` : ""}
                    </span>
                  </span>
                )}
              </p>
            </div>
          )}
        </aside>

        <div className="cust-main">
          <div className="mgr-card">
            <CustomerTabs purchases={purchases} payments={payments} taxes={taxes} promos={promos} />

            <div className="cust-totals">
              {/* Subtotal and tax come from bookings made here; with none, they'd
                  read $0.00 next to real legacy money, so they're left out. */}
              {bookings.length > 0 && (
                <div>
                  <div className="label">Subtotal</div>
                  <div className="value">{formatMoney(totals.subtotal)}</div>
                </div>
              )}
              {totals.discount > 0 && (
                <div>
                  <div className="label">Discounts</div>
                  <div className="value">−{formatMoney(totals.discount)}</div>
                </div>
              )}
              {bookings.length > 0 && (
                <div>
                  <div className="label">Taxes</div>
                  <div className="value">{formatMoney(totals.tax)}</div>
                </div>
              )}
              <div>
                <div className="label">Total</div>
                <div className="value">{formatMoney(totals.total)}</div>
              </div>
              <div>
                <div className="label">Total paid</div>
                <div className="value">{formatMoney(totals.paid)}</div>
              </div>
              <div>
                <div className="label">Total due</div>
                <div className={`value${totals.due > 0 ? " due" : ""}`}>{formatMoney(totals.due)}</div>
              </div>
            </div>

            {hasLegacyMoney && (
              <p className="cust-totals-note">
                Includes {formatMoney(legacy.paid)} paid
                {legacy.due > 0 ? ` and ${formatMoney(legacy.due)} outstanding` : ""} from the previous
                booking system. That export recorded totals per customer only, so those sessions can&apos;t be
                listed individually above.
              </p>
            )}
          </div>

          <div className="mgr-two-col">
            <div className="mgr-card">
              <h2>Activity</h2>
              {bookings.length === 0 && (
                <p className="cust-empty">
                  {imported
                    ? "Nothing yet — this customer came over from the previous booking system, so their history isn't itemised here."
                    : "No bookings yet."}
                </p>
              )}
              <ul className="cust-activity">
                {bookings.map((b) => {
                  const created = new Date(b.createdAt);
                  const rooms = Array.from(new Set(b.items.map((i) => i.roomName))).join(", ");
                  return (
                    <li key={b.id}>
                      <span className="dot" aria-hidden="true">
                        {initials(customer.firstName, customer.lastName)}
                      </span>
                      <div className="body">
                        <div>
                          {b.source === "in_person" ? "Walk-in booking" : "Online booking"}{" "}
                          <Link href={`/manager/bookings/${b.id}`}>{b.reference}</Link> created for {rooms} —{" "}
                          {formatMoney(b.pricing.totalCents)}
                          {b.noShow ? " · marked no-show" : ""}
                        </div>
                        <div className="when">
                          {formatTimestamp(created)}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mgr-card">
              <h2>Notes</h2>
              <p className="cust-empty">No notes have been created yet.</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
