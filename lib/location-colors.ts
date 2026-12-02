// Each location's colour in the staff portal (settings key "location_colors",
// { [location]: "#hex" }, edited in Settings → Store hours). Every room's badge
// in the portal is drawn on its location's colour, so staff can tell at a
// glance which building a session is in. A location with no colour saved gets
// one from PALETTE by its place in the list, so a new location is never blank.
import { getSetting, saveSetting } from "./settings";

export { LOCATION_PALETTE } from "./location-colors-palette";
import { LOCATION_PALETTE } from "./location-colors-palette";

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export async function getLocationColors(): Promise<Record<string, string>> {
  const { value } = await getSetting<Record<string, string>>("location_colors").catch(() => ({ value: null }));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value ?? {})) if (typeof v === "string" && HEX_RE.test(v)) out[k] = v;
  return out;
}

export async function saveLocationColors(colors: Record<string, string>): Promise<void> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(colors)) {
    if (typeof k === "string" && k.trim() && typeof v === "string" && HEX_RE.test(v)) clean[k.trim().slice(0, 80)] = v;
  }
  await saveSetting("location_colors", clean);
}

// The colour for a location: saved, else the palette by position.
export function colorForLocation(location: string, saved: Record<string, string>, allLocations: string[]): string {
  if (saved[location]) return saved[location];
  const i = allLocations.indexOf(location);
  return LOCATION_PALETTE[(i < 0 ? 0 : i) % LOCATION_PALETTE.length].hex;
}
