import { ROOM_ICONS, RoomIcon } from "@/lib/room-icons";
import { roomInitials } from "@/lib/room-initials";

// A room's badge. On the customer site: its icon on the brand colour when it has
// one, else its initials on its own colour. In the staff portal the caller
// passes `label` (the room's short name) and its location's colour instead —
// see lib/portal-badges.ts — and no icon.
export default function RoomBadge({
  name,
  bg,
  fg,
  icon,
  label,
}: {
  name: string;
  bg: string;
  fg: string;
  icon?: string | null;
  label?: string;
}) {
  if (!label && icon && ROOM_ICONS[icon]) {
    return (
      <span className="room-badge room-badge-icon" aria-hidden="true">
        <RoomIcon name={icon} size={22} />
      </span>
    );
  }
  const text = label ?? roomInitials(name);
  return (
    <span className={`room-badge${text.length > 2 ? " room-badge-long" : ""}`} style={{ background: bg, color: fg }} aria-hidden="true">
      {text}
    </span>
  );
}
