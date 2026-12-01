import { blockedKeysForDate, isBlocked } from "./blocks";
import { AVAILABILITY_TAG, cachedForVenue } from "./db-cache";
import { pinnedTenantId } from "./supabase";
import { overlappedBy, remainingSpots } from "./capacity";
import { bookedCount, bookedCountsForDate, busySessionsForDate } from "./db";
import { getExperience, listExperiences } from "./experiences";
import { minutesUntilSlot, nowMinutesInBusinessTZ, todayISO } from "./format";
import { getLocationHours, locationHoursMap } from "./hours";
import { getSiteSettings } from "./site-settings";
import { requestWindowFor } from "./request-window";
import { heldSeats, heldSeatsForDate } from "./requests";
import { startTimesFor } from "./schedule";
import type { Slot } from "./types";

// slotsForDate for showing to people: remembered for 30 seconds per venue, and
// cleared at once by any booking, request, block or room change (rest() →
// lib/db-cache.ts), so a slot never shows free after it's been taken. The 30
// seconds only covers what time alone changes — a start time passing, a hold
// lapsing — and booking re-checks everything live regardless.
export function shownSlotsForDate(date: string): Promise<Slot[]> {
  return cachedForVenue(pinnedTenantId(), ["slots", date], [AVAILABILITY_TAG], 30, () => slotsForDate(date));
}

export async function slotsForDate(date: string): Promise<Slot[]> {
  const isToday = date === todayISO();
  const nowMinutes = nowMinutesInBusinessTZ();
  const [experiences, booked, busy, hoursMap, blocked, held, site] = await Promise.all([
    listExperiences({ activeOnly: true }),
    bookedCountsForDate(date),
    busySessionsForDate(date),
    locationHoursMap(),
    blockedKeysForDate(date),
    // Seats a live request is holding — someone else is mid-request for this
    // slot, so it isn't anyone else's to take yet.
    heldSeatsForDate(date),
    getSiteSettings(),
  ]);

  const slots: Slot[] = [];
  for (const exp of experiences) {
    const times = startTimesFor(exp, date, hoursMap.get(exp.location) ?? null);
    for (const time of times) {
      if (isToday) {
        const [h, m] = time.split(":").map(Number);
        if (h * 60 + m <= nowMinutes) continue; // hide start times already passed
      }
      // Manager-blocked slots vanish from the site entirely (cleaner than
      // showing them sold out — no "why is 3pm full?" questions).
      if (blocked.has(`${exp.id}|${time}`)) continue;
      const window = requestWindowFor(site, date, time);
      const taken = booked.get(`${exp.id}|${time}`) ?? 0;
      const onHold = held.get(`${exp.id}|${time}`) ?? 0;
      // A game running through this start time takes the room with it, whatever
      // the slot's own count says. Shown sold out rather than hidden: the time
      // is on the schedule, it just isn't free.
      const clash = overlappedBy(busy.get(exp.id), time, exp.durationMinutes);
      slots.push({
        roomId: exp.id,
        roomName: exp.name,
        location: exp.location,
        tagline: exp.tagline,
        description: exp.description,
        date,
        time,
        durationMinutes: exp.durationMinutes,
        capacity: exp.capacity,
        // A held seat is not a sold seat, but it is not available either — and
        // in a private room any hold takes the whole room, as a booking would.
        remaining: clash ? 0 : remainingSpots(exp, taken + onHold),
        heldSeats: onHold,
        priceCents: exp.priceCents,
        minParty: exp.minParty,
        maxParty: Math.min(exp.maxParty, exp.capacity),
        isPrivate: exp.isPrivate,
        depositPercent: exp.depositPercent,
        badgeBg: exp.badgeBg,
        badgeFg: exp.badgeFg,
        imageUrl: exp.imageUrl,
        icon: exp.icon ?? null,
        // Starts soon → not self-serve; the customer sends a request instead.
        // The window is per venue, and can differ by weekday and time of day
        // (Settings → Booking site → Availability).
        requestOnly: window > 0 && minutesUntilSlot(date, time) <= window,
        requestWindowMinutes: window,
      });
    }
  }

  slots.sort((a, b) => (a.time === b.time ? a.roomName.localeCompare(b.roomName) : a.time.localeCompare(b.time)));
  return slots;
}

// ownHeldSeats: seats held by the request being looked at, which aren't taken
// from it — the Requests board showed a 6-guest request in a room for 6 as
// "0 spots free" because it was counting that request's own hold against it.
export async function slotRemaining(
  roomId: string,
  date: string,
  time: string,
  ownHeldSeats = 0
): Promise<number | null> {
  const exp = await getExperience(roomId);
  if (!exp || !exp.active) return null;
  const hours = exp.scheduleMode === "store" ? await getLocationHours(exp.location) : null;
  if (!startTimesFor(exp, date, hours).includes(time)) return null;
  if (await isBlocked(roomId, date, time)) return null; // out of service
  const busy = await busySessionsForDate(date);
  if (overlappedBy(busy.get(roomId), time, exp.durationMinutes)) return 0; // room is mid-game
  const taken = await bookedCount(roomId, date, time);
  const heldByOthers = Math.max(0, (await heldSeats(roomId, date, time)) - ownHeldSeats);
  return Math.max(0, remainingSpots(exp, taken) - heldByOthers);
}
