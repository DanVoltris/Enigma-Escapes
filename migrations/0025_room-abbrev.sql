-- A room's short name for the staff portal (e.g. 'SOS', 'BOC'): what staff
-- call it, drawn on its location's colour in every portal badge. Null = the
-- room's initials, as before. The customer site keeps its icon.
alter table experiences add column if not exists abbrev text;

notify pgrst, 'reload schema';
