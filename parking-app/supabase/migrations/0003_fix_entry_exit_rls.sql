-- 0003: Row-Level Security fixes for the entry/exit flow.
--
-- Problems this corrects:
--   1. `vehicles` only had an ADMIN update policy (0001) and 0002 added INSERT
--      only. A guard's `update vehicles set status ...` matched 0 rows and
--      PostgREST returned no error, so `vehicles.status` never changed. The
--      guard UI then kept predicting "this scan will log an ENTRY" forever.
--   2. `parking_records` could only be updated by the guard who opened the
--      record (`records_update_own_or_admin`), so a *different* guard closing a
--      vehicle hit a 0-row update -> `.single()` errored -> the error was
--      swallowed and the Confirm button silently did nothing.
--   3. `parking_records` had no DELETE policy at all, so the admin Delete
--      button deleted 0 rows, reported success, and wrote a false audit entry.

-- ── 1. Guards may update vehicles + parking records ───────────────────────
drop policy if exists "vehicles_authenticated_update" on public.vehicles;
create policy "vehicles_authenticated_update" on public.vehicles
  for update using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "records_authenticated_update" on public.parking_records;
create policy "records_authenticated_update" on public.parking_records
  for update using (auth.uid() is not null) with check (auth.uid() is not null);

-- ── 2. Admins may delete parking records (history stays admin-only) ───────
drop policy if exists "records_admin_delete" on public.parking_records;
create policy "records_admin_delete" on public.parking_records
  for delete using (public.is_admin());

-- ── 3. Column-level guards ────────────────────────────────────────────────
-- Opening the UPDATE policy above lets any signed-in user reach the row, so
-- these triggers stop a guard from rewriting identity columns. Admins are
-- unaffected.

create or replace function public.restrict_non_admin_vehicle_update()
returns trigger
language plpgsql
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.plate_number is distinct from old.plate_number
     or new.owner_id is distinct from old.owner_id
     or new.vehicle_type is distinct from old.vehicle_type
     or new.vehicle_id is distinct from old.vehicle_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Guards may only change a vehicle''s status.';
  end if;

  return new;
end;
$$;

drop trigger if exists vehicles_restrict_non_admin_update on public.vehicles;
create trigger vehicles_restrict_non_admin_update
  before update on public.vehicles
  for each row execute function public.restrict_non_admin_vehicle_update();

create or replace function public.restrict_non_admin_record_update()
returns trigger
language plpgsql
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.record_id is distinct from old.record_id
     or new.user_id is distinct from old.user_id
     or new.vehicle_id is distinct from old.vehicle_id
     or new.time_in is distinct from old.time_in
     or new.image_path is distinct from old.image_path then
    raise exception 'Guards may only close a parking record (time_out / status).';
  end if;

  return new;
end;
$$;

drop trigger if exists parking_records_restrict_non_admin_update on public.parking_records;
create trigger parking_records_restrict_non_admin_update
  before update on public.parking_records
  for each row execute function public.restrict_non_admin_record_update();
