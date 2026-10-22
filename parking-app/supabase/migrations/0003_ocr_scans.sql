-- OCR scan history.
--
-- Every successful OCR read (registered or not) is stored automatically by the
-- guard scanner. This makes the "scan without typing details" flow auditable:
-- the plate number, detected plate format/type, inferred vehicle type,
-- confidence, raw OCR text and photo are all persisted.

create table if not exists public.ocr_scans (
  scan_id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  vehicle_id uuid references public.vehicles(vehicle_id) on delete set null,
  plate_number text not null,
  plate_format text,
  plate_type text,
  vehicle_type text,
  confidence text not null default 'low',
  confidence_score integer not null default 0,
  raw_text text,
  image_path text,
  matched boolean not null default false,
  action text not null default 'pending'
    check (action in ('pending', 'entry', 'exit', 'unregistered', 'registered')),
  parking_record_id uuid references public.parking_records(record_id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ocr_scans_plate on public.ocr_scans(plate_number);
create index if not exists idx_ocr_scans_created on public.ocr_scans(created_at desc);
create index if not exists idx_ocr_scans_action on public.ocr_scans(action);

alter table public.ocr_scans enable row level security;

-- Guards can insert their own scans and read the scan history.
drop policy if exists "ocr_scans_insert_own" on public.ocr_scans;
create policy "ocr_scans_insert_own" on public.ocr_scans
  for insert with check (user_id = auth.uid());

drop policy if exists "ocr_scans_read_all" on public.ocr_scans;
create policy "ocr_scans_read_all" on public.ocr_scans
  for select using (auth.uid() is not null);

-- The scanner updates the row after the guard confirms entry/exit.
drop policy if exists "ocr_scans_update_own_or_admin" on public.ocr_scans;
create policy "ocr_scans_update_own_or_admin" on public.ocr_scans
  for update using (user_id = auth.uid() or public.is_admin());

drop policy if exists "ocr_scans_delete_admin" on public.ocr_scans;
create policy "ocr_scans_delete_admin" on public.ocr_scans
  for delete using (public.is_admin());

-- Realtime updates for admin/guard scan history screens.
do $$ begin
  alter publication supabase_realtime add table public.ocr_scans;
exception when duplicate_object then null; end $$;
