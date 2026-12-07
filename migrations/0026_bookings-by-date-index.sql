-- Finding the bookings on a date used to read every booking.
--
-- Availability, the Calendar, Today and checkout ask "which bookings have a
-- session on this day?" as `items @> '[{"date":"…"}]'`, and the Dashboard and
-- Reports ask the same over a range through bookings_in_window. Nothing
-- indexed `items`, so each question scanned the whole table: on Enigma (31k
-- bookings, mostly imported history) 0.6–1 s on average and up to the 8 s
-- statement timeout, which a dozen requests a day hit and failed — including
-- the booking page's availability (found 2026-12-07).
--
-- A GIN index on items answers a containment in about a millisecond, and
-- bookings_in_window now asks one containment per day of its window instead
-- of unpacking every booking's items (396 ms -> 4 ms for three days; a
-- two-year window is ~100 ms). Item dates are always YYYY-MM-DD, so an exact
-- date match returns the same rows the old range comparison did (checked on
-- Enigma: 1,128 bookings either way for Nov 1–Dec 7).
--
-- On a large live table build the index by hand first, without pausing
-- writes (it can't run inside this file's transaction):
--   create index concurrently if not exists bookings_items_path_idx
--     on public.bookings using gin (items jsonb_path_ops);
-- This file's create is then a no-op. Done that way on Enigma 2026-12-07.
create index if not exists bookings_items_path_idx
  on public.bookings using gin (items jsonb_path_ops);

create or replace function public.bookings_in_window(p_from date, p_to date)
returns setof bookings
language sql
stable
as $$
  select b.*
  from bookings b
  where b.id = any(array(
    select id from bookings
    where created_at >= p_from::timestamptz
      and created_at < (p_to + 1)::timestamptz
    union
    select x.id
    from generate_series(p_from, p_to, interval '1 day') d
    cross join lateral (
      select id from bookings
      where items @> jsonb_build_array(jsonb_build_object('date', to_char(d, 'YYYY-MM-DD')))
    ) x
  ))
$$;
revoke execute on function public.bookings_in_window(date, date)
  from public, anon, authenticated;
grant execute on function public.bookings_in_window(date, date) to tenant_app;

notify pgrst, 'reload schema';
