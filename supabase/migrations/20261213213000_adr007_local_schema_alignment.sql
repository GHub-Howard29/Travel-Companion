-- ADR-007 follow-up: align existing local/CI databases with the final
-- immediate itinerary image cleanup contract. Safe to apply after 20261213090000.
begin;

create table if not exists private.itinerary_image_cleanup_legacy_queue_history (
  bucket_id text not null,
  object_name text not null,
  requested_at timestamptz not null,
  eligible_at timestamptz not null,
  archived_at timestamptz not null default clock_timestamp(),
  primary key (bucket_id, object_name)
);
revoke all on table private.itinerary_image_cleanup_legacy_queue_history
  from public, anon, authenticated, service_role;

insert into private.itinerary_image_cleanup_legacy_queue_history (
  bucket_id, object_name, requested_at, eligible_at
)
select bucket_id, object_name, requested_at, eligible_at
from private.storage_deletion_requests
where bucket_id = 'itinerary-covers'
on conflict (bucket_id, object_name) do nothing;

-- The legacy queue is audit history only; never allow its due-date cron to run.
delete from private.storage_deletion_requests where bucket_id = 'itinerary-covers';
alter table private.storage_deletion_requests
  drop constraint if exists storage_deletion_requests_bucket_id_check;
alter table private.storage_deletion_requests
  add constraint storage_deletion_requests_bucket_id_check
  check (bucket_id = 'expense-attachments');

create or replace function private.tc_itinerary_image_paths(target_trip_id text)
returns table (object_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct objects.name
  from storage.objects as objects
  where objects.bucket_id = 'itinerary-covers'
    and split_part(objects.name, '/', 1) = public.tc_attachment_storage_scope(target_trip_id)
    and array_length(storage.foldername(objects.name), 1) = 2
    and objects.name ~ ('^' || public.tc_attachment_storage_scope(target_trip_id) || '/s_[0-9a-f]+/[0-9a-f-]{36}[.]webp$');
$$;
revoke all on function private.tc_itinerary_image_paths(text)
  from public, anon, authenticated, service_role;

-- The exact signed-URL/read scope and delete_many scope must remain separate.
drop policy if exists itinerary_covers_select_adr007 on storage.objects;
create policy itinerary_covers_select_adr007
on storage.objects
for select to anon, authenticated
using (
  bucket_id = 'itinerary-covers'
  and array_length(storage.foldername(name), 1) = 2
  and storage.allow_any_operation(array['storage.object.sign', 'storage.object.delete_many'])
  and exists (
    select 1
    from public.trips trip
    where public.tc_attachment_storage_scope(trip.id) = (storage.foldername(name))[1]
      and (
        (
          coalesce(storage.operation() = 'storage.object.sign', false)
          and (trip.is_public or private.tc_is_super_admin() or private.tc_is_trip_editor(trip.id))
        )
        or (
          storage.operation() = 'storage.object.delete_many'
          and (
            exists (
              select 1
              from private.itinerary_image_cleanup_intents intent
              where intent.trip_id = trip.id
                and intent.object_name = name
                and intent.status = 'pending'
                and (select public.tc_can_write_shared_trip(trip.id))
            )
            or exists (
              select 1
              from private.trip_itinerary_image_deletion_items item
              join private.trip_itinerary_image_deletion_tasks task on task.id = item.task_id
              where task.trip_id = trip.id
                and item.object_name = name
                and item.status in ('pending', 'unknown')
                and task.status = 'deleting'
                and private.tc_is_super_admin()
            )
          )
        )
      )
  )
);

commit;
