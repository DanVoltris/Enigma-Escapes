-- A room's icon on the booking list: a key into the built-in set in
-- lib/room-icons.tsx (e.g. 'skull', 'anchor'), drawn in the room's badge
-- colours. Null = no icon, the colour block (or poster) as before.
alter table experiences add column if not exists icon text;

notify pgrst, 'reload schema';
