import { ROOM_ICONS, RoomIcon } from "@/lib/room-icons";

function initials(name: string): string {
  return name
    .split(" ")
    .filter((w) => /^[A-Z0-9]/i.test(w) && !["the", "of", "from", "a", "an"].includes(w.toLowerCase()))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

// A room's badge: its icon on the venue's brand colour when it has one (the
// same as the booking list), else its initials on its own colour.
export default function RoomBadge({ name, bg, fg, icon }: { name: string; bg: string; fg: string; icon?: string | null }) {
  if (icon && ROOM_ICONS[icon]) {
    return (
      <span className="room-badge room-badge-icon" aria-hidden="true">
        <RoomIcon name={icon} size={22} />
      </span>
    );
  }
  return (
    <span className="room-badge" style={{ background: bg, color: fg }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
