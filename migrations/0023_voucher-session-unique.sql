-- A gift voucher bought online is saved with
--   insert ... on conflict (stripe_session_id) do nothing
-- so the Stripe webhook and the return page can't both issue one. Postgres
-- only accepts that against a plain unique rule on stripe_session_id, which is
-- what schema.sql creates (`stripe_session_id text unique`).
--
-- Enigma's database had a partial one instead (`... where stripe_session_id is
-- not null`), which ON CONFLICT can't use, so every online voucher purchase
-- there was refused after Stripe had taken the money (found 2026-11-25).
-- A plain unique index already lets any number of rows have no session id
-- (nulls never clash), so nothing is lost by replacing it.
--
-- A no-op on a venue built from schema.sql: the index already exists under
-- this name.
create unique index if not exists gift_vouchers_stripe_session_id_key
  on public.gift_vouchers (stripe_session_id);
drop index if exists public.gift_vouchers_stripe_session_idx;

notify pgrst, 'reload schema';
