# Voltris Booking

Escape-room booking web app: browse availability → select slot & quantity → cart with 15-minute
hold → contact details → payment (full or 25% deposit) → confirmation. Plus a staff portal at
`/manager` (Dashboard, Calendar, Bookings, Requests, Customers, Experiences, Promo codes,
Checklists, Notes, Reports, Settings, Help).

The staff portal requires a login (`/login`). Accounts live in `staff_accounts`, sessions in
`staff_sessions` (scrypt passwords, SHA-256'd cookie tokens, revocable — `lib/staff.ts`).
Roles (admin / manager / clerk) are presets over 15 individual permissions
(`lib/permissions.ts`); admins tick them per account in Settings → Team, and can scope an
account to particular locations. Guards live in `lib/auth.ts`: pages call
`requirePermission(...)`, API routes call `apiGuard(...)` — every restricted surface re-checks
server-side, so hiding a nav tab is never the security boundary. With zero accounts, `/login`
becomes a one-time first-admin setup that closes permanently once an account exists.

Stack: Next.js (App Router) + TypeScript + React. Supabase (project ref `dvpqsqnnvfjcgvtatfzo`)
stores `bookings`, `experiences`, and `promo_codes`, accessed server-side only via the
PostgREST API with plain `fetch` — no Supabase SDK dependency. Route groups: `app/(site)` is
the customer flow (own layout with cart header), `app/manager` is the portal (own layout,
grouped sidebar — see Design rules).

## Run locally

```
npm install
npm run dev
```

Then open http://localhost:3000. Requires `.env.local` (gitignored) with either
`USE_LOCAL_DATA=true` (below) or a venue's tenant-mode settings:

```
SUPABASE_URL=https://dvpqsqnnvfjcgvtatfzo.supabase.co
SUPABASE_PUBLISHABLE_KEY=<sb_publishable_… — Supabase → Project Settings → API Keys>
SUPABASE_JWT_SECRET=<the venue's HS256 secret, 32+ characters>
SUPABASE_JWT_KID=<its Key ID>
VENUE_TENANT_ID=<the venue's row in tenants>
```

The same variables are set on each venue's Vercel project (see "Isolation between businesses"
below). With neither, database calls refuse to run rather than fall back. The service_role key
(`SUPABASE_SERVICE_ROLE_KEY`) is now only used by `lib/storage.ts` (photo uploads) and the
scripts; it bypasses row level security, so it stays server-side and is never committed.

### Local mock data (no Supabase)

To run with no database at all, add `USE_LOCAL_DATA=true` to `.env.local`. All data access is
then served by a local file-backed store (`lib/local-db.ts`) seeded with sample experiences, a
promo code (`WELCOME10`), taxes and one demo booking. Data persists to `.local-data.json` at the
project root (gitignored) — delete that file to reset to the seed. The flag is development-only:
Vercel doesn't set it, so production keeps using Supabase. Remove the line to switch back locally.

## How it works

- Experiences (rooms, prices, daily times, colors) live in the `experiences` table, managed
  from `/manager/experiences`. A room's usual times are permanent; **different times for some
  dates** (`time_periods`, migrations 0017–0018, `lib/time-periods.ts`) replace them for one day
  or a stretch and lapse by themselves — a day inside a stretch wins there. The room page and the
  Calendar's "Times for one day" edit the same list (the older `date_times` is still read but no
  longer written). A change that would drop a booked session is refused
  (`lib/schedule-guard.ts`). Closing sessions with a reason is Blocked hours' job, not this.
  Out of season beats all of it (`startTimesFor`, `npm run test:schedule`). Promo codes live in `promo_codes`, managed from
  `/manager/promos`. Both editable without deploys. A promo code can be marked
  **staff only** (`staff_only` column): it then works on walk-ins taken at the desk
  and is invisible to the website. Supabase needs: `alter table promo_codes add
  column if not exists staff_only boolean not null default false;` (the portal
  says so if a staff-only code is saved before the column exists; local mode
  needs nothing).
  A code can also be limited to **some rooms** (`room_ids`, migration 0019 — empty =
  every room; WELCOMEBACKSOS is School of Sorcery's). It then discounts only those
  rooms' sessions and never the corporate fee (`computeTotals`' last argument), and a
  booking with none of them is refused it (`promoMissesRooms`). The booking keeps its
  own copy in `pricing.promoRoomIds`, so a resize, a dropped room or a staff move to
  another room re-figures the discount the way it was sold. `npm run test:pricing`.
  The percentage takes up to two decimals (Enigma's $30.01 head is $25.00 at 16.69%). A
  code can instead be **dollars off the whole booking** (`amount_off_cents`, migration
  0020; `percent_off` is then 0): before tax like a percentage, the same sum whatever the
  group, never below zero. `computeTotals` takes a bare percentage or a `Discount`
  (`discountOf(promo)`); the booking keeps `pricing.promoAmountOffCents` so a resize
  doesn't re-read $20 as a rate. Show either kind with `promoOffLabel`. A dollar code can
  be **per person** instead (`amount_per_person`, migration 0021; `Discount.perPerson`,
  `pricing.promoAmountPerPerson`): that amount off each head charged for in the rooms it
  covers, so it does scale on a resize.
  A code can carry **dates** (migration 0022, `lib/promo-dates.ts`), two kinds, both optional
  and inclusive: `use_from`/`use_until` — the days it can be applied on the website (the desk
  may apply it any day) — and `play_from`/`play_until` — the game dates it discounts,
  which works exactly like a room limit (only those sessions, never the corporate fee, a
  booking with none refused; rooms and dates together must both match). The booking keeps
  `pricing.promoPlayFrom`/`promoPlayUntil`; a staff move of a discounted session outside
  them re-prices the booking without that session's discount (and notes it on the booking),
  while a customer's own reschedule out of the dates is refused ("give us a call"). `computeTotals`' last argument takes a room list or a
  `PromoScope`.
- Availability is served by `GET /api/availability?date=YYYY-MM-DD` from real bookings only
  (the old fake "seeded" availability was removed when the portal arrived — new slots start
  fully open). "Bookings on a date" is `items @> [{"date":…}]`, answered by a GIN index
  (`bookings_items_path_idx`, migration 0026), and `bookings_in_window` asks it once per day of
  the window. Before it every such read scanned all of Enigma's 31k bookings (0.6–1 s, some
  hitting the 8 s timeout, availability included). Keep new date lookups in that shape.
- Bookings are created via `POST /api/bookings`, which revalidates availability, the promo
  code, and all prices server-side (client totals are never trusted). Minimum party size is 3
  (`MIN_PARTY_SIZE`).
- All tables have row level security. The app reaches the database as the `tenant_app` role
  with a short-lived token naming its business (`lib/supabase.ts`, `lib/tenant-token.ts`), so
  each venue only ever sees its own rows; the public keys can touch nothing on their own.
- Manager APIs live under `/api/manager/*`; every one checks the signed-in account's permission
  with `apiGuard(...)` (`lib/auth.ts`) and validates all input.
- Payment: simulated by default (card validated in the browser, nobody charged). With
  `STRIPE_SECRET_KEY` (+ `STRIPE_WEBHOOK_SECRET`) in the environment, checkout switches to
  Stripe-hosted Checkout Sessions: the booking is saved as `status: "pending"` (holds its spots
  for 30 min, then stops counting), and is finalized to `paid` on the redirect return AND by the
  `/api/stripe/webhook` endpoint (`checkout.session.completed`), idempotently. Stripe keys are
  env-only — never stored via the portal. On Supabase, `bookings` needs `status` +
  `pending_expires_at` columns first (SQL shown on Settings → Marketing & tracking). Promo code
  `WELCOME10` gives 10% off.
- Partner API (keys under settings key `partner_api_keys`, managed on Settings → Marketing &
  tracking, `lib/api-keys.ts`): `GET /api/partner/availability?date=…` serves live slots +
  booking deep links (e.g. Morty); `GET /api/partner/bookings?date=…` serves played sessions for
  photo partners (e.g. Fotaflo) — deliberately PII-free (no emails/phones), since a partner key isn't a staff login. A business-wide virtual-game meeting link (integrations `zoomUrl`) shows on
  confirmations when enabled.
- Gift vouchers are two things in two places. **Gift vouchers** (`/manager/vouchers`,
  `voucher_products`) is the catalogue, with a switch per product and per-product sales
  figures. The public shop no longer offers those amounts: customers type what the voucher
  is worth. The smallest is the price of one game including tax, rounded DOWN to a round
  five dollars (`lib/voucher-minimum.ts` — $30.01 at Enigma and $33.89 at Time Zone both
  give $30), the largest is $1,000, and the box says when an amount is less than the
  smallest booking the venue takes. Both ends are re-checked in `/api/vouchers/purchase`.
  Switching **every** amount off still closes the online shop, which is the only thing the
  catalogue now decides for customers. `npm run test:voucher`. **Promo codes**
  (`/manager/promos`) holds every code in circulation: percentage promos in
  `promo_codes`, plus every issued balance in `gift_vouchers` — bought by a customer
  (`kind: purchased`) or handed out by staff (`kind: comp`). The public shop at
  `/gift-vouchers` only offers products switched on in the catalogue, and the purchase
  API re-checks that server-side. A voucher with no balance left is forced inactive.
- Emailing a voucher (`lib/voucher-email.ts`): the code goes to the buyer, and to the person it's
  for when the buyer gave their email, as soon as the voucher is issued — sent only by whichever of
  the Stripe webhook or the return page actually created it (`fulfilVoucherSession`), so once. Before
  this the return page was the only place a buyer saw their code. Staff can send it again from the
  voucher's page ("Email the code"). Needs Resend (`RESEND_API_KEY`, `EMAIL_FROM`); without it the
  voucher is still issued and the page shows the code as before. `npm run test:voucher`.
  Migration 0023: Enigma's `gift_vouchers.stripe_session_id` unique index was partial, which ON
  CONFLICT can't use, so every online voucher there failed after Stripe had charged (fixed 2026-11-25).
- Spending a voucher: the single code box at checkout takes promo codes and gift vouchers
  alike (`GET /api/promo` looks in `promo_codes`, then `gift_vouchers`), and one of each can
  be used on the same booking — the promo percentage comes off first, then the voucher pays
  what's left. A voucher is payment, not a discount, so it applies to the tax-inclusive total
  and settles the deposit first: hold more voucher than the deposit and there's nothing to pay
  today, with the remainder due at the venue. `pricing.voucherCents` counts inside `paidCents`.
  The balance is only taken once the booking is actually paid (`takeVoucherFor` in lib/db.ts,
  guarded by `voucherRedeemed` so the Stripe webhook and the return page can't both spend it),
  moves under a compare-and-swap so two checkouts can't drain the same code (`spendVoucher`),
  and goes back on the voucher when the booking is cancelled.
- Customers: the Customers tab merges booking-derived people with manually added ones
  (`+ Add customer`, stored in a `customers` table keyed by email, `lib/customers.ts`; also
  suggested in the walk-in lookup). Supabase needs: `create table customers (email text primary
  key, first_name text not null, last_name text not null, phone text, subscribe boolean not null
  default false, created_at timestamptz not null default now()); alter table customers enable
  row level security;` plus `alter table customers add column if not exists imported jsonb;`
  (local mode needs nothing). Clicking a customer's name opens a summary popup
  (`CustomerQuickView`); clicking anywhere else in the row opens their full profile, which also
  works for people who have never booked here.
- Importing customers from the old booking system: `npm run import:customers -- <file.csv>`
  (add `--dry-run` for the summary without writing, `--show=<email>` to inspect one parsed row).
  Takes several files at once, maps columns by header name — the exports' column layout has
  already changed once — and upserts on email, so re-running a file is a no-op. Where the same
  legacy account appears in two exports the newer one wins, decided by the timestamp in the
  filename rather than argument order; two *different* legacy accounts sharing an email have
  their history added together. The old system's per-customer totals land in the `imported`
  jsonb column and show on the Customers tab alongside anything booked here. Walk-in placeholder
  accounts are left out and listed at the end of the run. With `USE_LOCAL_DATA=true` it writes
  to `.local-data.json` instead — the way to preview an import without touching production.
- Importing bookings from the old booking system: `npm run import:bookings -- <file.csv>`
  (`--dry-run`, `--show=<transaction id>`). Sessions sold over there then hold their slot here —
  every room is private, so one live booking makes the slot read "Sold out" — and hang off the
  customer's account by email. The export files one row per session; rows sharing a transaction
  id were one purchase, so they become one booking with several items. References are derived
  from the transaction id (`VB-L<transaction>`; the app only mints hex after `VB-`, so the L
  can't collide) and a re-run matches on them, which makes it an update rather than a duplicate
  and is what marks a booking as imported. Ids are NOT derived: a booking's id is the secret on
  its public pages (`/booking/<id>`, `/confirmation/<id>`, `/receipt/<id>`), so the database gives
  it a random one. Imported bookings once had ids derived from a formula in this (public) repo;
  `migrations/0002` re-issued them and `lib/legacy-booking-id.ts` keeps any derivable id's public
  pages closed. Rooms are matched by name — the old names carry the venue, e.g.
  "Shady Grove Sanatorium -Grant Park Shopping Centre" — and anything with no experience here
  (Hollywood Pizza, the party room) is skipped and listed at the end. Desk bookings filed under
  the old system's placeholder accounts keep the name typed at the desk but no email, so they
  never become customer accounts. Money comes from the export's own figures; a session that
  doesn't sit on the room's published start times still imports, and the grid slots it overlaps
  are blocked off (see below) so the room can't be sold twice.
- Legacy history is not counted twice: the customers export's per-customer totals already
  include any session since itemised as an imported booking, so the Customers tab and profile
  show those totals net of what's listed (`itemisedLegacy` in lib/customers.ts).
- Blocked hours: managers take sessions out of service on `/manager/blocks` (linked from
  Calendar) — per-slot rows in `slot_blocks`. Blocked slots are hidden from availability (site
  + partner feed) and refused by create-booking (walk-ins included) and the requests API.
  **Repeating blocks** on the same page close chosen rooms' start times on chosen weekdays, from a
  date until a date or until removed (`slot_block_rules`, migration 0016) — "no Monday mornings
  until we've hired" without blocking a date at a time. Never expanded into `slot_blocks`:
  `blockedKeysForDate` reads both, so every booking path, the calendar and the reports see them,
  and removing a rule reopens every session at once. `npm run test:blocks`.
- Self-service changes: the confirmation text and page link to `/booking/<id>` (the booking's
  UUID is the secret), where customers reschedule or cancel until
  `SELF_SERVICE_CUTOFF_MINUTES` (24h, lib/manage-booking.ts) before the session — enforced
  server-side, not just in the UI. Cancelling sets status `cancelled`, which frees the slot and
  drops it from revenue/capacity while staying visible on the Bookings list. Refunds go back
  through Stripe automatically when keys are configured (`pricing.stripePaymentIntent`, saved at
  payment time); otherwise the amount is recorded in `pricing.refundOwedCents` and shown as
  "Refund owed" for staff to settle.
- Staff can cancel or move any booking from its manager page (`BookingActions`,
  `cancelForStaff` / `rescheduleForStaff` in lib/manage-booking.ts). Unlike the
  customer's own link there is no 24-hour cutoff — the phone call an hour before
  is the case staff exist for. Cancelling asks how much to refund (all, part or
  nothing); with Stripe live it goes back automatically, otherwise the amount is
  recorded as owed. Moving can also switch experience, and carries the original
  price across rather than silently re-quoting.
  **Change price** on a session (Purchases tab, `setSessionPrice`, `PATCH
  /api/manager/bookings/[id]/price`) is the old system's per-person override: staff
  type what each person pays *with tax* ("$25") and it becomes the session's stored
  price (`storedPriceFor` — $23.81 at 5% GST), so a resize from 12 to 10 stays at $25 a
  head. `staffPriceFromCents` keeps the room's price for "was $30.01" and "Back to".
  Refused while a promo or reward code is on the booking (it would come off the $25 too).
  Tax-exclusive rounding can land 10+ people a cent over ($250.01), as any price does.
- Book now (`components/manager/WalkInForm.tsx`) guards the date: each room row starts with its
  date, the button names it ("Create booking for Fri, Nov 27 · 7:00 pm"), a booking for today asks
  "This booking is for TODAY — is that right?" once, and the form is kept on the device
  (localStorage, two hours, cleared on save) so a reloaded iPad tab comes back as it was rather than
  blank on today. Desk staff reported bookings landing on today instead of the picked date
  (2026-11-26); the cause wasn't pinned down, and the old drift check couldn't see a reload.
- The Calendar on a phone (<= 640px, `PhoneGrid` in `components/manager/CalendarView.tsx`, `.cal-phone`
  in globals.css): one location at a time, picked with buttons and remembered on the phone
  (localStorage), only the times that location runs, time column and room names pinned, any session
  tappable (the panel rises from the bottom, with "Book now" when there's room). On a phone the portal's
  sidebar folds into a Menu button. iPad and desktop render the table (`.cal-desktop-only`), also one
  location at a time since 2026-12 (see Design rules).
  On every screen any open session opens the same panel, whose **Book now** goes to
  `/manager/bookings/new?room=&date=&time=` and the form opens on that session (`WalkInForm`'s
  `preset`, which starts a fresh booking rather than restoring a saved draft; the date guard still
  applies). Laptop staff reported they could only book from the phone grid (2026-12). Book now shows only
  where the desk can book (`hasRoom`: a private room is taken by its first booking; not blocked) — it once
  showed on booked private sessions and the form quietly moved to another time. The form drops the query
  string once applied, so a reload restores what was typed, and says so if the session was taken meanwhile.
  The List tab on a phone (`PhoneList`, `.cal-plist`) shares that location choice: sessions grouped
  under pinned start-time headers, one tappable row each (badge, room, who's booked, status tag,
  count), All · Booked · Open to book, and on today the sessions already started fold behind
  "Show earlier" with a NOW line.
- Room limits are the website's, not the desk's: staff may book or resize a party up to
  `STAFF_OVER_LIMIT` (4) over a room's published maximum (`lib/capacity.ts`), after a
  confirmation that names the limit. Eleven in a room sold for ten is a squeeze, not a mistake,
  and the alternative was editing the room's capacity and remembering to put it back. The public
  site is unchanged, so nothing a customer can reach oversells a room. `npm run test:capacity`.
- Booking requests: sessions starting within 4 hours (`REQUEST_WINDOW_MINUTES`, lib/format.ts)
  aren't self-serve — the site collects a request (name + phone, no payment) into
  `booking_requests`; managers accept/decline on `/manager/requests` (accept texts a completion
  link `/request/<token>` that seeds the cart and passes `requestToken` through checkout, which
  create-booking requires for sub-4h slots; walk-ins exempt). Requests expire at session start.
  Clicking a request row on that page opens the customer's phone, email and what became of
  the text to them.
- Every service text is written down (`sms_messages`, migration 0011, `lib/sms-log.ts`): sending
  one only ever gets "queued" back, so each message carries a `StatusCallback` to
  `/api/sms/status` (Twilio-signed, like the inbound webhook) and the row is updated when the
  carrier reports back. Nothing to configure in the Twilio console — the callback URL is sent
  with each message, derived from `VERCEL_PROJECT_PRODUCTION_URL`. Marketing is not logged here;
  `campaign_recipients` already holds a row per number per campaign. **Marketing and booking
  texts share one Twilio number, so a STOP to a campaign silences that customer's booking
  confirmations too** — 525 numbers were in that position after the October 2026 campaign, and
  the Requests page flags them. A second number for marketing is the fix.
- What a campaign cost in customers: `sms_optouts.campaign_id` (migration 0012) records which
  campaign last texted someone before they replied STOP, so the Marketing list and each
  campaign's page show how many people it unsubscribed, and what share of those it reached.
  Set as the reply arrives (the inbound webhook), and backfilled for history. An opt-out
  Twilio reports by refusing a send (error 21610, `source: "carrier"`) is deliberately
  attributed to nothing — that person left earlier. `npm run test:unsubscribes` builds a real
  Postgres at 0011, gives it a venue's history and then applies 0012, which is the only honest
  way to check a backfill (shared harness: `tests/pg-harness.mjs`).
- The site header carries the cart, Gift vouchers, and the group-bookings link when the venue has
  written that page (its wording is `partiesLinkLabel`, default "Group bookings" — "Christmas
  parties" in season).
  "Back to home" is gone (the logo already goes home) and the portal link moved to the footer as
  "Staff" — customers outnumber staff on that page by thousands to one. `/parties` is a page the
  venue writes itself in Settings → Appearance & basket (`partiesHeading` / `partiesText`, blank
  lines between paragraphs): what the booking flow can't sell — a Christmas party, a corporate
  night — and who to ring about it. Both empty means no page and no link, which is how a venue
  opts out. The welcome block (`introHeading` / `introText`) shows on the front page only.
- Checklists: daily staff task lists at `/manager/checklists` (definitions + today's ticks in
  settings keys `checklists` / `checklist_state`; ticks reset at date rollover).
- Surveys: public post-game form at `/feedback` (linked with the reference from every
  confirmation), one response per booking, shown under Reports → Surveys. Supabase needs:
  `create table feedback (reference text primary key, rating int not null, comment text,
  name text, created_at timestamptz not null default now()); alter table feedback enable row
  level security;` (local mode needs nothing).
- Game results: staff log each session's outcome (escaped, minutes left, hints) on the manager
  booking page (`game_result` jsonb column — on Supabase run the ALTER TABLE shown on the
  Stripe integrations card); Reports → Games shows per-room escape rates.
- Marketing integrations (Meta Pixel, Google Tag Manager) are configured in Settings →
  Marketing & tracking (settings key `integrations`, ID fields only — never raw scripts). The
  customer site layout injects the snippets only when a validated ID is enabled, and the funnel
  fires AddToCart / InitiateCheckout / Purchase to the Pixel and the GTM dataLayer
  (`lib/tracking.ts`). The manager portal is never tracked.
- Cart state (items, customer info, hold timer) lives in React context persisted to
  localStorage (`lib/cart.tsx`).
- Function CPU (Vercel bills it): every page renders per request — the CSP nonce in `proxy.ts`
  requires it, so don't make pages static without replacing that. Instead, on deployments pinned
  with `VENUE_TENANT_ID`, `rest()` caches reads of rooms, hours, taxes, repeating blocks and an
  allow-list of display settings (`lib/db-cache.ts`, rules in `lib/db-cache-rules.ts`), and any
  write through `rest()` clears them at once; availability's computation is cached 30s per date
  and cleared by any booking/request/block/room write (`shownSlotsForDate`). Never cache a
  settings key used as a lock or timer. The platform deployment (no pinned venue) caches nothing.
  Icons and the staff manifest send cache headers (`lib/asset-cache.ts`), edge-cached only when
  pinned. Portal links and rarely-clicked site links load their page only when pointed at
  (`components/IntentLink.tsx`) — a prefetch is a full server render. `npm run test:cache`.

## Turning on Stripe

Three environment variables, set in Vercel (Project → Settings → Environment
Variables) and in `.env.local` for local testing. Nothing else changes — the
code already branches on whether the keys are present.

1. `STRIPE_SECRET_KEY` — Stripe Dashboard → Developers → API keys → Secret key.
   Use `sk_test_…` first; swap to `sk_live_…` when you're ready to take money.
2. `STRIPE_WEBHOOK_SECRET` — Developers → Webhooks → Add endpoint:
   URL `https://<your-domain>/api/stripe/webhook`, event
   `checkout.session.completed`. Copy the signing secret (`whsec_…`).
3. `STRIPE_PUBLISHABLE_KEY` — Developers → API keys → Publishable key
   (`pk_test_…` / `pk_live_…`, matching the secret key's mode). Only needed for
   **Charge a card** on a booking's Payments tab; without it that box is hidden.
4. Redeploy (Vercel → Deployments → Redeploy). Env vars are read at boot.

What flips on automatically:

- **Bookings** go through Stripe-hosted checkout. The booking saves as
  `pending` (holding its slots for 30 min) and is finalized to `paid` both on
  the customer's return and by the webhook, idempotently.
- **Gift vouchers** do the same: the code is only minted once Stripe confirms
  payment, by whichever of the webhook or return-page lands first (a unique
  index on the session id stops a double issue).
- **Refunds** on customer cancellations go back through Stripe instead of being
  recorded as "refund owed".
- **Terminal** (card reader) charging from the Today screen — see
  Settings → Payments to assign a reader per location.
- **Charge a card** on a booking's Payments tab (with the publishable key): a
  card read out over the phone is typed into Stripe's own card box (Stripe.js
  iframe, `components/manager/CardCharge.tsx`), so the number never reaches our
  server — only a PaymentMethod id does. `POST /api/manager/bookings/[id]/card`
  re-checks the balance and charges it (`lib/card-entry.ts`), flagged MOTO so
  banks don't demand a 3-D Secure approval nobody is there to give. Stripe must
  enable MOTO on the account (ask support); until then the charge retries
  without the flag and cards whose bank insists on approval are declined with
  that reason. Recorded like a reader payment (`intentId`), so it refunds to the
  card; Stripe-charged payments can't be "removed", only refunded. The page's
  CSP allows `js.stripe.com` / `hooks.stripe.com` frames for it (`proxy.ts`).

Verify with Stripe test cards: `4242 4242 4242 4242`, any future expiry, any
CVC. Check Stripe Dashboard → Payments, and the Webhooks page for delivery
attempts if a booking doesn't finalize.

## Phone notifications for staff

Staff can get lock-screen and banner notifications from the portal as a home-screen web app (no
App Store app), alongside the texts, never instead of them. Each person turns them on per phone and
picks which alerts they want at `/manager/notifications` (linked in the top bar). Alert types,
defaults and who may get each live in `lib/push-events.ts`; the wording (room, location, time and
party size, never a customer's name) in `lib/staff-push.ts`; sending, device records and the
reminder sweep in `lib/push.ts`. An alert only reaches someone with the permission for it and,
for location-scoped accounts, only for their locations.

- **iPhone** (iOS 16.4+): open the site in Safari → Share → Add to Home Screen → open the app from
  the home screen → Notifications → Turn on. Only the home-screen app can get notifications; an icon
  added before the manifest existed (`app/staff.webmanifest`) must be removed and added again.
  **Android**: Chrome, same page.
- A phone that hasn't opened the portal for 14 days gets one "open the app now and then"
  notification. If a push bounces (the phone's address is gone), the device is marked stopped,
  the person is texted once if their account has a phone number, and opening the portal on that
  phone reconnects it or shows a "Turn back on" banner. Settings → Team shows each person's
  devices, when each was last opened, and whether it's working.
- Needs migration `0005` and two environment variables per Vercel project (generate a key pair
  with `npx web-push generate-vapid-keys`; each venue gets its own): `VAPID_PUBLIC_KEY` and
  `VAPID_PRIVATE_KEY`, plus optionally `VAPID_SUBJECT` (a `mailto:` or `https:` contact; defaults to
  the project's production URL). Without the keys everything is a silent no-op and the page says
  notifications aren't set up. Changing a venue's keys cuts off every phone until each turns
  notifications on again.
- The app's home-screen and notification icon (`lib/venue-icon.tsx`) is the square **Staff app icon** uploaded in
  Settings → Booking site → Logo & colours, else the logo fitted on white, else the venue's initial. Phones keep
  the icon from when the app was added, so a change shows only after removing and re-adding it.
- `npm run test:push` checks who gets which alert (also run in CI).

## Running another venue

One codebase, one deployment per venue: the same repo and `main` branch, but its own Vercel
project and its own Supabase project (built with `scripts/schema.sql`). Time Zone Escapes
(Toronto) runs this way alongside Enigma. Anything that differs between venues lives in that
venue's database — rooms, prices, taxes, hours, copy, deposit and the corporate event fee
(Settings → Taxes & fees) — never in a branch.

- Live addresses: Enigma is https://enigmaescapes.voltrisbooking.com (staff portal at `/manager`);
  staging is https://voltris-staging.vercel.app.
- Staging comes first. A throwaway venue — Vercel project `voltris-staging`
  (https://voltris-staging.vercel.app), its own Supabase project, `.env.staging`, fake rooms from
  `scripts/venues/staging.json` — rehearses every change before a venue that takes money sees it.
  Its Vercel production branch is `staging`, not `main`: code goes to the `staging` branch first,
  is checked on the staging site, and only then merges to `main`, which deploys Enigma and Time
  Zone. Migrations follow the same order: staging, then Time Zone, then Enigma — heavy ones on
  Enigma while it is closed (all locations 10:00–22:30, Winnipeg). Staging's database holds
  ~29k synthetic Enigma-sized bookings for timing migrations; nothing on it is real.
- Isolation between businesses (migration 0004, `lib/tenant-token.ts`, `/api/health`). Every table with a
  `tenant_id` has a row level security policy for the `tenant_app` role. A venue in **tenant mode** signs each
  request with a one-minute HS256 JWT `{ role: "tenant_app", tenant_id }`, so a query that forgets to filter by
  business gets nothing. There is no other mode: a venue without those settings refuses its database calls rather than falling back to the
  service_role key, which only `lib/storage.ts` and the scripts still use. Since migration 0013 the old whole-table
  unique rules are gone too, so two businesses in one database can each have a `WELCOME10` or a `blackbeards-brig`
  (`npm run test:isolation` proves it on real Postgres). `npm run test:isolation`
  (also on every push, `.github/workflows/tenant-isolation.yml`) puts two businesses in every table and fails on
  any leak, or on a table added without `tenant_id`. Switching a venue to tenant mode, as done on staging
  2026-09-14:
  1. Supabase → Project Settings → API Keys: copy the **publishable** key (`sb_publishable_…`).
  2. Generate a secret into the venue's env file (never shown in chat), then Supabase → Project Settings → JWT
     Keys → create a **standby** key, type **HS256 (Shared Secret)**, importing that secret. Standby is enough —
     don't rotate, and never revoke the Previous/Legacy key (the service_role key is signed with it). The
     dashboard shows only the **Key ID** afterwards, never the secret; the Key ID goes in `SUPABASE_JWT_KID`,
     not in the secret (that mix-up happened once).
  3. Vercel → the venue's project → Environment Variables: `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_SECRET`,
     `VENUE_TENANT_ID` (its row in `tenants`), `SUPABASE_JWT_KID`; redeploy. All three of the first must be set,
     or the app refuses to start its database calls rather than fall back.
  4. `/api/health` must say `{"ok":true,"database":"tenant"}`. Undo: delete those variables and redeploy.
  `lib/storage.ts` (photo uploads) still uses the service_role key. Supabase deletes legacy `anon`/`service_role`
  keys by the end of 2026, so every venue has to move to the new API keys regardless.
- Which business a request is for (migration 0014, `lib/tenant-resolve.ts`, `proxy.ts`). A deployment with
  `VENUE_TENANT_ID` is pinned to one business and never looks anything up — Enigma and Time Zone today. Without
  it, `proxy.ts` resolves each request: by web address (`tenant_hosts`, e.g. `enigmaescapes.voltrisbooking.com`),
  else by the staff session cookie, else — for the sign-in request only — by the email being signed in with (if
  exactly one active account has it). The answer is stamped on the request as `x-tenant-id` (anything a client sent
  under that name is discarded first) and `lib/supabase.ts` signs that request's token with it. An address that
  names no business gets a plain 404 "No venue at this address"; only `/login`, `/api/staff/login`, `/api/health`
  and the manifest get through without one, which is how a future app (no web address) signs in. The three
  lookups are security-definer functions callable with a token that names no business; they return a tenant id and
  nothing else. Each business's `slug` is its subdomain label; `tenant_hosts` holds every address it answers at.
  `npm run test:isolation` covers all of it on real Postgres.
- Sign-up (migration 0015, `lib/signup.ts`, `/signup`). On the platform's own address a business creates itself:
  name, web address (`<slug>.voltrisbooking.com`, suggested from the name and checked live via
  `/api/signup/slug`), timezone, and the owner's name, email and password. `create_tenant` does it in one
  transaction — business, address in `tenant_hosts`, owner as admin, the settings the portal expects, one example
  room switched OFF — and refuses a taken address with nothing half-created. It runs before the business exists, so
  it goes straight to the database with a no-business token, never through `rest()`; the password is hashed in the
  app. Five sign-ups per connection per hour (per server instance). The owner then signs in at the new address.
  `PLATFORM_DOMAIN` (default `voltrisbooking.com`) is where new businesses live. Nothing yet deletes a business;
  on staging `remove-business.mjs` in the scratch folder did it for rehearsals (rows first, then the tenant).
- `VENUE_TIMEZONE` (e.g. `America/Toronto`) must be set on every venue's Vercel project
  outside Winnipeg. API routes never see the locale the root layout primes, so without it they
  tell the time in Winnipeg (the default) and sell sessions after they've started. When set,
  it overrides the portal's timezone setting, which then shows as fixed.
- Schema changes go in `migrations/` (numbered, idempotent .sql files) and are applied to each
  venue with `node --env-file=.env.<venue> scripts/migrate.mjs` (dry run; `--apply` to write,
  `--status` to see what a venue has had). This replaces pasting SQL into each project's
  dashboard by hand — with a database per venue, a change applied to one and forgotten in
  another is how venues drift apart. `scripts/schema.sql` stays the baseline (recorded as
  `0000`); the loose `scripts/*.sql` are history and shouldn't be added to. See
  `migrations/README.md`. The runner reaches DDL through a `_migrate_exec` function called
  over PostgREST with the service key; a database that predates it needs that function pasted
  in once (the script prints the SQL), and new venues get it from `schema.sql`.
- A new venue is built in this order: paste `scripts/schema.sql` into its SQL editor, run
  `node --env-file=.env.<venue> scripts/migrate.mjs --apply`, then load its rooms with
  `seed-venue.mjs` below. Seeding saves against each business plus its names (migration 0003), so
  it refuses to run until the migrations have, and it renames the "Unnamed venue" tenant 0001
  created to the company name in the venue file.
- Load a venue's rooms and settings from a JSON file:
  `node --env-file=.env.<venue> scripts/seed-venue.mjs scripts/venues/<venue>.json` is a dry
  run; add `--apply` to write. `.env.<venue>` holds that venue's two Supabase variables
  (gitignored). The script refuses a database holding rooms the file doesn't list — Enigma
  and Time Zone both have a `blackbeards-brig`, so a wrong env file would otherwise overwrite
  a live room. Re-runnable; photos and one-off dates added in the portal are never touched, and it
  refuses to overwrite any field staff changed in the portal since its last load (it records what it
  wrote in the `seed_snapshot` setting) — copy the portal's value into the file, or pass `--overwrite`.
- Importing a venue's old-system exports: never through `npm run import:*` — those load
  `.env.local`, which is Enigma. Run the scripts directly against the venue's own env file,
  e.g. `node --env-file=.env.timezone scripts/import-bookings.mjs <files…>` (its
  `VENUE_TIMEZONE` sets the clock purchase times are read on). Dates are read day-first or
  month-first as each file shows — Enigma's exports are day-first, Time Zone's month-first —
  with `--dates=mdy|dmy` to force an undatable one. Time Zone was imported this way on
  2026-09-11: 167 customers, 186 bookings, 19 promo codes (INFLUENCER2026 and BOGOGUEST33,
  both 100% off, are staff-only).

## Design rules

- White background, sharp corners (no border-radius anywhere), light sky blue accent
  (`--accent: #87cefa`, replaced by each venue's brand colour from Settings → Booking site), Manrope
  typeface on the customer site and the portal (`/login`, `/signup`, invoices and receipts still use the
  root layout's Source Sans 3). Tokens live in `app/globals.css`.
- The customer site (`.site-theme`) uses Manrope (`--font-manrope`, `app/layout.tsx`), solid grey fills
  (#f3f4f6 / #f7f8fa) instead of outlines and near-black ink #111827; since the B1 redesign the portal uses it too.
  The booking page (`components/BrowsePage.tsx`, `.bk-*` in globals.css, design "C · Sharp",
  2026-12) lists sessions **by start time** — customers know when they're free before they know which
  room — with a By room switch, a location panel, a 7-day strip (one sky-blue line under today, no
  busy dots) plus a month Calendar, and a dark bar to checkout once the cart holds something. The
  booking rules (minimum party, the 4-hour request rule, holds) are the same code as before.
  The strip holds fourteen days: a phone shows the first seven, a laptop (from 1024px) all of them across
  the full width, with title, view switch and location on one row above and the list full width below.
  Each room can carry an **icon** (`experiences.icon`, migration 0024): staff pick one from the built-in
  set in `lib/room-icons.tsx` on the room's page (Experiences → Poster → Icon, one of Icon · Colour block · Uploaded image), and the list draws it on the venue's
  brand colour (`--accent`, Settings → Booking site), ahead of any poster — and so do the checkout basket and the confirmation (`RoomBadge`'s `icon`; `roomIconMap()` for views built from booking items). Keys are stored, so never rename one — only add. Drawn here, one
  style, no outside artwork.
- The staff portal (design B1, 2026-12) has a light grey sidebar (`components/manager/ManagerNav.tsx`,
  `.mgr-side*` in globals.css) grouped Front desk · Sales · Running the place, the page you're on in
  black, Manrope like the booking site. Below 1024px it folds into a phone bar (+ Book, ☰ Menu) that
  slides the same sidebar over the page. B1 styling is scoped to `.mgr-shell`: grey fills instead of
  outlines, filter pills black when chosen, money tags `tag-paid` / `tag-due` / `tag-muted`. Today has
  a NOW line and phone cards. The Calendar grid on a computer shows one location at a time too (buttons:
  All locations + each, remembered per device under `voltris-cal-location-desk`, starting on the first
  location), only the times that location runs, room icons in the headers, and a NOW line.
  Portal tables (`.mgr-table`) read as grey rows with white gaps; the Bookings list (`.bk-list`) turns into a
  card per booking on a phone; a booking's page puts the rooms and money first on a phone. Note `.bk-row`
  exists on both the customer booking page and the staff booking page — the customer rules are scoped
  `.bk .bk-row`, keep them that way.
  Also in B1: sub-tabs (`.mgr-subtabs`) are one grey bar with the open one black; form boxes are grey and
  turn white while typing (white inside grey panels); number tiles are grey blocks; charts use the
  venue's colour (`--chart-*` remapped in `.mgr-shell`); Customers is a card per person on a phone.
  **Room badges in the portal** are the room's short name (`experiences.abbrev`, migration 0025, set on the
  room's page; blank = initials) in white on its **location's colour** (settings key `location_colors`,
  picked in Settings → Locations & hours, `lib/location-colors.ts`; a location without one gets the palette
  by position). Built server-side by `portalBadges()` (`lib/portal-badges.ts`) and passed to `RoomBadge` as
  `label` + `bg`. Staff asked for this back after the icons (2026-12): the building matters more at a glance.
  The customer site, checkout and confirmation keep the icons. Enigma: Grant Park denim, Lorimer olive,
  Keenleyside plum, St. Vital brick; Time Zone's Chelsea Hotel walnut.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
