"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LOCATION_PALETTE } from "@/lib/location-colors-palette";

// One colour per location, for every room badge in the staff portal: a room
// shows as its short name in white on its building's colour.
export default function LocationColors({ locations, initial }: { locations: string[]; initial: Record<string, string> }) {
  const router = useRouter();
  const [colors, setColors] = useState<Record<string, string>>(initial);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setNote(null);
    const res = await fetch("/api/manager/settings/location-colors", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ colors }),
    }).catch(() => null);
    setSaving(false);
    if (res?.ok) {
      setNote("Saved.");
      router.refresh();
    } else {
      setNote("Couldn't save — try again.");
    }
  }

  if (locations.length === 0) return null;
  return (
    <div className="mgr-card">
      <h2>Location colours</h2>
      <p className="card-sub">
        Every room&apos;s badge in the portal is drawn on its location&apos;s colour, with the room&apos;s short name
        (set on each room&apos;s page under Experiences).
      </p>
      <div className="loc-colors">
        {locations.map((loc) => (
          <div key={loc} className="loc-color-row">
            <span className="loc-color-name">
              <span className="room-badge" style={{ background: colors[loc] ?? "#9aa3ad", color: "#fff" }} aria-hidden="true">
                {loc.slice(0, 2).toUpperCase()}
              </span>
              {loc}
            </span>
            <span className="loc-color-swatches" role="group" aria-label={`Colour for ${loc}`}>
              {LOCATION_PALETTE.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  className={`loc-swatch${colors[loc] === c.hex ? " on" : ""}`}
                  style={{ background: c.hex }}
                  title={c.name}
                  aria-label={c.name}
                  aria-pressed={colors[loc] === c.hex}
                  onClick={() => setColors((s) => ({ ...s, [loc]: c.hex }))}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
      <div className="form-actions" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save colours"}
        </button>
        {note && <span className="sub">{note}</span>}
      </div>
    </div>
  );
}
