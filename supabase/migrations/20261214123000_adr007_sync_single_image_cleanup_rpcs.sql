-- ADR-007 forward alignment for single-image cleanup RPCs.
-- Function definitions and ACLs only; no Trip or Storage rows are changed.
begin;

create or replace function public.tc_create_itinerary_image_cleanup_intent(
  target_trip_id text,
  target_object_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  intent_id uuid;
  intent_status text;
  target_trip public.trips%rowtype;
begin
  if (select auth.uid()) is null or target_trip_id is null or btrim(target_trip_id) = '' then
    raise insufficient_privilege using message = 'Authentication and Trip access are required';
  end if;

  -- Acquire affected Trip row locks first, then lock/recheck under the path key.
  perform 1 from public.trips where id = target_trip_id for update;
  if not found then raise no_data_found using message = 'Trip does not exist'; end if;
  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || target_object_name, 0));
  perform 1 from public.trips trip
  where jsonb_path_exists(
    trip.content,
    '$.**.storagePath ? (@ == $path)',
    jsonb_build_object('path', to_jsonb(target_object_name))
  )
  order by trip.id
  for update;

  select * into target_trip
  from public.trips
  where id = target_trip_id;
  if not found or not private.tc_can_write_shared_trip(target_trip_id) then
    raise insufficient_privilege using message = 'Cannot clean up this Trip image';
  end if;

  if target_object_name !~ ('^' || public.tc_attachment_storage_scope(target_trip_id) || '/s_[0-9a-f]+/[0-9a-f-]{36}\.webp$') then
    raise invalid_parameter_value using message = 'Image path does not belong to this Trip';
  end if;

  if jsonb_path_exists(
    target_trip.content,
    '$.**.storagePath ? (@ == $path)',
    jsonb_build_object('path', to_jsonb(target_object_name))
  ) then
    raise check_violation using message = 'Image is still used by the saved Trip';
  end if;

  if exists (
    select 1 from private.itinerary_image_cleanup_intents intent
    where intent.object_name = target_object_name and intent.trip_id <> target_trip_id
      and intent.status in ('pending', 'blocked', 'unknown', 'completed')
  ) or exists (
    select 1 from private.trip_itinerary_image_deletion_items item
    join private.trip_itinerary_image_deletion_tasks task on task.id = item.task_id
    where item.object_name = target_object_name and task.trip_id <> target_trip_id
      and task.status in ('prepared', 'deleting', 'db_pending', 'completed', 'blocked')
  ) then
    raise check_violation using message = 'Image path is already reserved by another Trip';
  end if;

  insert into private.itinerary_image_cleanup_intents (
    trip_id, object_name, status, requested_by, requested_at
  ) values (
    target_trip_id,
    target_object_name,
    case when private.tc_itinerary_image_path_is_referenced(target_object_name, target_trip_id)
      then 'blocked' else 'pending' end,
    auth.uid(),
    clock_timestamp()
  )
  on conflict (trip_id, object_name) do update
  set status = case
        when private.itinerary_image_cleanup_intents.status = 'unknown' then 'unknown'
        when private.itinerary_image_cleanup_intents.status = 'completed' then 'completed'
        when private.itinerary_image_cleanup_intents.status = 'blocked' then 'blocked'
        when private.tc_itinerary_image_path_is_referenced(target_object_name, target_trip_id) then 'blocked'
        else 'pending' end,
      requested_by = excluded.requested_by,
      requested_at = excluded.requested_at,
      last_error_code = case
        when private.itinerary_image_cleanup_intents.status in ('unknown', 'blocked', 'completed')
          then private.itinerary_image_cleanup_intents.last_error_code
        else null end
  returning id, status into intent_id, intent_status;

  return jsonb_build_object('intent_id', intent_id, 'status', intent_status);
end;
$$;
alter function public.tc_create_itinerary_image_cleanup_intent(text, text) owner to postgres;
revoke all on function public.tc_create_itinerary_image_cleanup_intent(text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_create_itinerary_image_cleanup_intent(text, text) to authenticated;

create or replace function public.tc_record_itinerary_image_cleanup_success(
  target_intent_id uuid,
  target_object_name text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  intent_row private.itinerary_image_cleanup_intents%rowtype;
begin
  select intent.trip_id, intent.id into intent_row.trip_id, intent_row.id
  from private.itinerary_image_cleanup_intents as intent
  where intent.id = target_intent_id;
  if not found then raise no_data_found using message = 'Image cleanup intent not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || target_object_name, 0));
  perform 1 from public.trips trip
  where trip.id = intent_row.trip_id
     or jsonb_path_exists(
       trip.content,
       '$.**.storagePath ? (@ == $path)',
       jsonb_build_object('path', to_jsonb(target_object_name))
     )
  order by trip.id
  for update;
  select * into intent_row
  from private.itinerary_image_cleanup_intents
  where id = target_intent_id
  for update;
  if not found or intent_row.object_name <> target_object_name
    or not private.tc_can_write_shared_trip(intent_row.trip_id)
  then
    raise insufficient_privilege using message = 'Invalid image cleanup intent';
  end if;
  if intent_row.status = 'completed' then return true; end if;
  if intent_row.status <> 'pending' then
    raise check_violation using message = 'Image cleanup result is unresolved and requires verification';
  end if;

  if private.tc_itinerary_image_path_is_referenced(target_object_name, intent_row.trip_id) then
    update private.itinerary_image_cleanup_intents
    set status = 'blocked', last_error_code = 'other_trip_reference'
    where id = target_intent_id;
    return false;
  end if;

  if exists (
    select 1 from storage.objects
    where bucket_id = 'itinerary-covers' and name = target_object_name
  ) then
    raise check_violation using message = 'Storage still reports the image object';
  end if;

  update private.itinerary_image_cleanup_intents
  set status = 'completed', completed_at = clock_timestamp(), last_error_code = null
  where id = target_intent_id;
  return true;
end;
$$;
alter function public.tc_record_itinerary_image_cleanup_success(uuid, text) owner to postgres;
revoke all on function public.tc_record_itinerary_image_cleanup_success(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_record_itinerary_image_cleanup_success(uuid, text) to authenticated;

create or replace function public.tc_mark_itinerary_image_cleanup_unknown(
  target_intent_id uuid,
  target_object_name text,
  target_error_code text default 'storage_result_unknown'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  intent_row private.itinerary_image_cleanup_intents%rowtype;
begin
  select intent.trip_id, intent.id into intent_row.trip_id, intent_row.id
  from private.itinerary_image_cleanup_intents as intent
  where intent.id = target_intent_id;
  if not found then raise no_data_found using message = 'Image cleanup intent not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || target_object_name, 0));
  perform 1 from public.trips trip
  where trip.id = intent_row.trip_id
     or jsonb_path_exists(
       trip.content,
       '$.**.storagePath ? (@ == $path)',
       jsonb_build_object('path', to_jsonb(target_object_name))
     )
  order by trip.id
  for update;
  select * into intent_row from private.itinerary_image_cleanup_intents where id = target_intent_id for update;
  if not found or intent_row.object_name <> target_object_name
    or not private.tc_can_write_shared_trip(intent_row.trip_id) then
    raise insufficient_privilege using message = 'Invalid image cleanup intent';
  end if;
  if intent_row.status = 'completed' then return true; end if;
  update private.itinerary_image_cleanup_intents
  set status = 'unknown', last_error_code = left(coalesce(target_error_code, 'storage_result_unknown'), 80)
  where id = target_intent_id;
  return true;
end;
$$;
alter function public.tc_mark_itinerary_image_cleanup_unknown(uuid, text, text) owner to postgres;
revoke all on function public.tc_mark_itinerary_image_cleanup_unknown(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_mark_itinerary_image_cleanup_unknown(uuid, text, text) to authenticated;

commit;
