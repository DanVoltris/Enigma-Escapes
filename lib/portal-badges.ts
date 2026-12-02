// How a room's badge looks in the staff portal: its short name (experiences.
// abbrev, migration 0025) or initials, in white on its location's colour.
// Staff asked for this back after the icons arrived (2026-12): at a glance the
// building matters more than the theme. The customer site keeps the icons.
import { listExperiences } from "./experiences";
import { listAllLocations } from "./hours";
import { colorForLocation, getLocationColors } from "./location-colors";
import { roomInitials } from "./room-initials";

export type PortalBadge = { bg: string; fg: string; label: string };

export async function portalBadges(): Promise<(roomId: string, roomName: string, location: string) => PortalBadge> {
  const [rooms, saved, hoursLocations] = await Promise.all([
    listExperiences().catch(() => []),
    getLocationColors(),
    listAllLocations().catch(() => [] as string[]),
  ]);
  // Every location the venue has, in a stable order, so fallback colours don't
  // shift when a room is switched off.
  const locations = [...hoursLocations];
  for (const r of rooms) if (!locations.includes(r.location)) locations.push(r.location);
  const abbrev = new Map(rooms.filter((r) => r.abbrev).map((r) => [r.id, r.abbrev as string]));
  return (roomId, roomName, location) => ({
    bg: colorForLocation(location, saved, locations),
    fg: "#FFFFFF",
    label: abbrev.get(roomId) ?? roomInitials(roomName),
  });
}
