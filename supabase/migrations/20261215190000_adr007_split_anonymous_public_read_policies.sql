-- ADR-007: keep anonymous public-read authorization separate from authenticated helpers.
-- Anonymous callers may read explicitly public Trips and sign their cover objects only.
-- Authenticated callers retain the existing admin/editor visibility and delete_many rules.
begin;

-- The prior combined policy caused PostgreSQL to evaluate privileged role helpers
-- for anon requests, even when the Trip was public. Keep each role on its own policy.
drop policy if exists trips_select_policy on public.trips;
drop policy if exists trips_select_public_anon on public.trips;

create policy trips_select_public_anon
on public.trips
for select to anon
using (is_public);

create policy trips_select_policy
on public.trips
for select to authenticated
using (
  is_public
  or (select public.tc_is_super_admin())
  or (select public.tc_is_trip_editor(id))
);

-- Keep signing and delete_many on the authenticated policy. Anonymous signing
-- is limited to objects belonging to Trips explicitly marked public.
drop policy if exists itinerary_covers_select_adr007 on storage.objects;
drop policy if exists itinerary_covers_select_anon_public on storage.objects;

create policy itinerary_covers_select_anon_public
on storage.objects
for select to anon
using (
  bucket_id = 'itinerary-covers'
  and array_length(storage.foldername(name), 1) = 2
  and storage.allow_any_operation(array['storage.object.sign'])
  and exists (
    select 1
    from public.trips trip
    where public.tc_attachment_storage_scope(trip.id) = (storage.foldername(name))[1]
      and trip.is_public
  )
);

create policy itinerary_covers_select_adr007
on storage.objects
for select to authenticated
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
