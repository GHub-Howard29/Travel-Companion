-- Global travel knowledge shared by every trip.
-- Data is intentionally independent from trips and trip participants.

create table if not exists public.travel_knowledge_folders (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 40),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.travel_knowledge_items (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.travel_knowledge_folders(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  content text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists travel_knowledge_items_folder_order_idx
  on public.travel_knowledge_items (folder_id, sort_order, created_at);

create unique index if not exists travel_knowledge_folders_title_ci_uidx
  on public.travel_knowledge_folders (lower(title));

create or replace function public.tc_touch_travel_knowledge_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists travel_knowledge_folders_touch_updated_at on public.travel_knowledge_folders;
create trigger travel_knowledge_folders_touch_updated_at
before update on public.travel_knowledge_folders
for each row execute function public.tc_touch_travel_knowledge_updated_at();

drop trigger if exists travel_knowledge_items_touch_updated_at on public.travel_knowledge_items;
create trigger travel_knowledge_items_touch_updated_at
before update on public.travel_knowledge_items
for each row execute function public.tc_touch_travel_knowledge_updated_at();

alter table public.travel_knowledge_folders enable row level security;
alter table public.travel_knowledge_items enable row level security;

drop policy if exists travel_knowledge_folders_public_read on public.travel_knowledge_folders;
create policy travel_knowledge_folders_public_read
on public.travel_knowledge_folders for select to anon, authenticated
using (true);

drop policy if exists travel_knowledge_folders_super_admin_insert on public.travel_knowledge_folders;
create policy travel_knowledge_folders_super_admin_insert
on public.travel_knowledge_folders for insert to authenticated
with check (public.tc_is_super_admin());

drop policy if exists travel_knowledge_folders_super_admin_update on public.travel_knowledge_folders;
create policy travel_knowledge_folders_super_admin_update
on public.travel_knowledge_folders for update to authenticated
using (public.tc_is_super_admin())
with check (public.tc_is_super_admin());

drop policy if exists travel_knowledge_folders_super_admin_delete on public.travel_knowledge_folders;
create policy travel_knowledge_folders_super_admin_delete
on public.travel_knowledge_folders for delete to authenticated
using (public.tc_is_super_admin());

drop policy if exists travel_knowledge_items_public_read on public.travel_knowledge_items;
create policy travel_knowledge_items_public_read
on public.travel_knowledge_items for select to anon, authenticated
using (true);

drop policy if exists travel_knowledge_items_super_admin_insert on public.travel_knowledge_items;
create policy travel_knowledge_items_super_admin_insert
on public.travel_knowledge_items for insert to authenticated
with check (public.tc_is_super_admin());

drop policy if exists travel_knowledge_items_super_admin_update on public.travel_knowledge_items;
create policy travel_knowledge_items_super_admin_update
on public.travel_knowledge_items for update to authenticated
using (public.tc_is_super_admin())
with check (public.tc_is_super_admin());

drop policy if exists travel_knowledge_items_super_admin_delete on public.travel_knowledge_items;
create policy travel_knowledge_items_super_admin_delete
on public.travel_knowledge_items for delete to authenticated
using (public.tc_is_super_admin());

grant select on public.travel_knowledge_folders, public.travel_knowledge_items to anon, authenticated;
grant insert, update, delete on public.travel_knowledge_folders, public.travel_knowledge_items to authenticated;
grant execute on function public.tc_touch_travel_knowledge_updated_at() to authenticated;
