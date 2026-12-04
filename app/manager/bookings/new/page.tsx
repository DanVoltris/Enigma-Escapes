import Link from "@/components/IntentLink";
import { requirePermission } from "@/lib/auth";
import WalkInWithShift, { type ShiftPerson } from "@/components/manager/WalkInWithShift";
import { listExperiences } from "@/lib/experiences";
import { getPricingMode } from "@/lib/pricing-settings";
import { listStaffMembers, openShifts } from "@/lib/staff-members";
import { shiftMinutes } from "@/lib/staff-types";

export const dynamic = "force-dynamic";

export default async function NewWalkInPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; date?: string; time?: string }>;
}) {
  await requirePermission("bookings.create", "/manager/bookings/new");
  const sp = await searchParams;

  // Who's on, with the rooms they can run — the form highlights them against
  // whichever experience is chosen.
  const [members, open, experiences, pricingMode] = await Promise.all([
    listStaffMembers(),
    openShifts(),
    listExperiences(),
    getPricingMode(),
  ]);
  const roomName = new Map(experiences.map((e) => [e.id, e.name]));
  // "Book now" on a Calendar session arrives with ?room=&date=&time=. Only a
  // real room and well-formed date and time are passed on; the form re-checks
  // the session itself, as it would one picked by hand.
  const preset =
    sp.room && roomName.has(sp.room) && /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") && /^\d{2}:\d{2}$/.test(sp.time ?? "")
      ? { roomId: sp.room, date: sp.date as string, time: sp.time as string }
      : null;
  const now = new Date();
  const people: ShiftPerson[] = open.map((s) => {
    const m = members.find((x) => x.id === s.memberId);
    return {
      memberId: s.memberId,
      name: s.memberName,
      location: s.location ?? "Unassigned",
      minutes: shiftMinutes(s, now),
      rooms: (m?.trainedRooms ?? [])
        .map((id) => ({ id, name: roomName.get(id) ?? "" }))
        .filter((r) => r.name),
    };
  });

  return (
    <>
      <p style={{ marginBottom: 16 }}>
        <Link href="/manager/bookings">← Back to all bookings</Link>
      </p>
      <h1 className="mgr-page-title">Book now</h1>
      <p className="mgr-page-sub">
        Record a booking taken in person or over the phone. It&apos;s tagged as in-person so you can see the
        split against online bookings on the dashboard.
      </p>
      <WalkInWithShift
        preset={preset}
        people={people}
        corporateFeeCents={pricingMode.corporateFeeCents}
        minChargedGuests={pricingMode.minChargedGuests}
      />
    </>
  );
}
