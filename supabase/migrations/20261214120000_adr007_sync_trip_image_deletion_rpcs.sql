-- ADR-007 forward alignment for databases that already recorded the original
-- migration before its function bodies were finalized in the repository.
-- This migration changes function definitions/ACLs only; it does not mutate
-- Trips, deletion tasks, Storage metadata, or Storage objects.
begin;

create or replace function private.tc_itinerary_image_path_is_referenced(
  target_object_name text,
  excluded_trip_id text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trips as trip
    where (excluded_trip_id is null or trip.id <> excluded_trip_id)
      and jsonb_path_exists(
        trip.content,
        '$.**.storagePath ? (@ == $path)',
        jsonb_build_object('path', to_jsonb(target_object_name))
      )
  );
$$;
alter function private.tc_itinerary_image_path_is_referenced(text, text) owner to postgres;
revoke all on function private.tc_itinerary_image_path_is_referenced(text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.tc_itinerary_image_path_is_referenced(text, text)
  to postgres;

create or replace function public.tc_prepare_trip_itinerary_image_deletion(target_trip_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_trip public.trips%rowtype;
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
  item_row record;
  blocked_count integer := 0;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can prepare Trip deletion';
  end if;
  if target_trip_id is null or btrim(target_trip_id) = '' then
    raise invalid_parameter_value using message = 'Trip ID is required';
  end if;
  if private.tc_is_protected_seed_trip_id(target_trip_id) then
    raise check_violation using message = 'Protected seed Trip cannot be deleted';
  end if;

  select * into target_trip from public.trips where id = target_trip_id for update;
  if not found then
    raise no_data_found using message = 'Trip does not exist';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || path, 0))
  from (
    select object_name as path from private.tc_itinerary_image_paths(target_trip_id)
    union
    select value #>> '{}' as path
    from jsonb_path_query(target_trip.content, '$.**.storagePath') as value
    where jsonb_typeof(value) = 'string'
      and value #>> '{}' ~ ('^' || public.tc_attachment_storage_scope(target_trip_id) || '/')
  ) as current_image_paths
  order by path;

  select * into task_row
  from private.trip_itinerary_image_deletion_tasks
  where trip_id = target_trip_id and status in ('prepared', 'deleting', 'db_pending', 'blocked')
  for update;

  if not found then
    insert into private.trip_itinerary_image_deletion_tasks(trip_id, requested_by, status)
    values (target_trip_id, auth.uid(), 'prepared')
    returning * into task_row;

    for item_row in
      select distinct path as object_name
      from (
        select object_name as path from private.tc_itinerary_image_paths(target_trip_id)
        union
        select value #>> '{}' as path
        from jsonb_path_query(target_trip.content, '$.**.storagePath') as value
        where jsonb_typeof(value) = 'string'
          and value #>> '{}' ~ ('^' || public.tc_attachment_storage_scope(target_trip_id) || '/')
      ) as image_paths
      order by object_name
    loop
      insert into private.trip_itinerary_image_deletion_items(task_id, object_name, status)
      values (
        task_row.id,
        item_row.object_name,
        case when private.tc_itinerary_image_path_is_referenced(item_row.object_name, target_trip_id)
          then 'blocked' else 'pending' end
      );
      if private.tc_itinerary_image_path_is_referenced(item_row.object_name, target_trip_id) then
        blocked_count := blocked_count + 1;
      end if;
    end loop;
    if blocked_count > 0 then
      update private.trip_itinerary_image_deletion_tasks
      set status = 'blocked', last_error_code = 'other_trip_reference'
      where id = task_row.id
      returning * into task_row;
    end if;
  end if;

  return jsonb_build_object(
    'task_id', task_row.id,
    'trip_id', task_row.trip_id,
    'status', task_row.status,
    'manifest_revision', task_row.manifest_revision,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('object_name', item.object_name, 'status', item.status) order by item.object_name)
      from private.trip_itinerary_image_deletion_items item where item.task_id = task_row.id
    ), '[]'::jsonb)
  );
end;
$$;
alter function public.tc_prepare_trip_itinerary_image_deletion(text) owner to postgres;
revoke all on function public.tc_prepare_trip_itinerary_image_deletion(text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_prepare_trip_itinerary_image_deletion(text) to authenticated;

create or replace function public.tc_confirm_trip_itinerary_image_deletion(
  target_task_id uuid,
  expected_manifest_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
  target_trip public.trips%rowtype;
  task_trip_id text;
  current_paths text[];
  manifest_paths text[];
  blocked_count integer;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can confirm Trip deletion';
  end if;

  select task.trip_id into task_trip_id
  from private.trip_itinerary_image_deletion_tasks as task
  where task.id = target_task_id;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;

  select * into target_trip from public.trips where id = task_trip_id for update;
  if not found then raise no_data_found using message = 'Trip does not exist'; end if;

  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || path, 0))
  from (
    select object_name as path from private.tc_itinerary_image_paths(task_trip_id)
    union
    select value #>> '{}' as path
    from jsonb_path_query(target_trip.content, '$.**.storagePath') as value
    where jsonb_typeof(value) = 'string'
      and value #>> '{}' ~ ('^' || public.tc_attachment_storage_scope(task_trip_id) || '/')
  ) as current_image_paths
  order by path;

  select * into task_row from private.trip_itinerary_image_deletion_tasks
  where id = target_task_id for update;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;

  if task_row.status = 'deleting' or task_row.status = 'db_pending' then
    return jsonb_build_object('started', true, 'task_id', task_row.id,
      'trip_id', task_row.trip_id, 'status', task_row.status,
      'manifest_revision', task_row.manifest_revision,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('object_name', item.object_name, 'status', item.status) order by item.object_name)
        from private.trip_itinerary_image_deletion_items item where item.task_id = task_row.id
      ), '[]'::jsonb));
  end if;
  if task_row.status <> 'prepared' then
    raise check_violation using message = 'Deletion task is not prepared';
  end if;

  select array_agg(path order by path) into current_paths
  from (
    select object_name as path from private.tc_itinerary_image_paths(task_row.trip_id)
    union
    select value #>> '{}' as path
    from jsonb_path_query(
      target_trip.content,
      '$.**.storagePath'
    ) as value
    where jsonb_typeof(value) = 'string'
      and value #>> '{}' ~ ('^' || public.tc_attachment_storage_scope(task_row.trip_id) || '/')
  ) paths;

  select array_agg(object_name order by object_name) into manifest_paths
  from private.trip_itinerary_image_deletion_items where task_id = task_row.id;

  if current_paths is distinct from manifest_paths
    or task_row.manifest_revision <> expected_manifest_revision
  then
    delete from private.trip_itinerary_image_deletion_items where task_id = task_row.id;
    insert into private.trip_itinerary_image_deletion_items(task_id, object_name, status)
    select task_row.id, path,
      case when private.tc_itinerary_image_path_is_referenced(path, task_row.trip_id)
        then 'blocked' else 'pending' end
    from unnest(coalesce(current_paths, array[]::text[])) as path
    order by path;
    update private.trip_itinerary_image_deletion_tasks
    set manifest_revision = manifest_revision + 1,
        updated_at = clock_timestamp(),
        last_error_code = case when exists (
          select 1 from private.trip_itinerary_image_deletion_items
          where task_id = task_row.id and status = 'blocked'
        ) then 'other_trip_reference' else null end
    where id = task_row.id
    returning * into task_row;

    return jsonb_build_object('started', false, 'task_id', task_row.id,
      'trip_id', task_row.trip_id, 'status', task_row.status,
      'manifest_revision', task_row.manifest_revision,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('object_name', item.object_name, 'status', item.status) order by item.object_name)
        from private.trip_itinerary_image_deletion_items item where item.task_id = task_row.id
      ), '[]'::jsonb));
  end if;

  select count(*) into blocked_count
  from private.trip_itinerary_image_deletion_items
  where task_id = task_row.id and status = 'blocked';
  if blocked_count > 0 then
    update private.trip_itinerary_image_deletion_tasks
    set status = 'blocked', last_error_code = 'other_trip_reference', updated_at = clock_timestamp()
    where id = task_row.id
    returning * into task_row;
    return jsonb_build_object('started', false, 'task_id', task_row.id,
      'trip_id', task_row.trip_id, 'status', task_row.status,
      'manifest_revision', task_row.manifest_revision);
  end if;

  update private.trip_itinerary_image_deletion_tasks
  set status = 'deleting', updated_at = clock_timestamp(), last_error_code = null
  where id = task_row.id
  returning * into task_row;

  return jsonb_build_object('started', true, 'task_id', task_row.id,
    'trip_id', task_row.trip_id, 'status', task_row.status,
    'manifest_revision', task_row.manifest_revision,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('object_name', item.object_name, 'status', item.status) order by item.object_name)
      from private.trip_itinerary_image_deletion_items item where item.task_id = task_row.id
    ), '[]'::jsonb));
end;
$$;
alter function public.tc_confirm_trip_itinerary_image_deletion(uuid, bigint) owner to postgres;
revoke all on function public.tc_confirm_trip_itinerary_image_deletion(uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_confirm_trip_itinerary_image_deletion(uuid, bigint) to authenticated;

create or replace function public.tc_record_trip_itinerary_image_deletion_success(
  target_task_id uuid,
  target_object_name text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
  task_trip_id text;
  item_row private.trip_itinerary_image_deletion_items%rowtype;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can record Trip image deletion';
  end if;
  select task.trip_id into task_trip_id
  from private.trip_itinerary_image_deletion_tasks as task
  where task.id = target_task_id;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || target_object_name, 0));
  perform 1 from public.trips trip
  where trip.id = task_trip_id
     or jsonb_path_exists(
       trip.content,
       '$.**.storagePath ? (@ == $path)',
       jsonb_build_object('path', to_jsonb(target_object_name))
     )
  order by trip.id
  for update;
  select * into task_row from private.trip_itinerary_image_deletion_tasks
  where id = target_task_id for update;
  if not found or task_row.status <> 'deleting' then
    raise check_violation using message = 'Trip image deletion is not active';
  end if;
  select * into item_row from private.trip_itinerary_image_deletion_items
  where task_id = target_task_id and object_name = target_object_name for update;
  if not found or item_row.status not in ('pending', 'unknown') then
    if found and item_row.status = 'succeeded' then return true; end if;
    raise check_violation using message = 'Image is not a pending manifest item';
  end if;
  if private.tc_itinerary_image_path_is_referenced(target_object_name, task_row.trip_id) then
    update private.trip_itinerary_image_deletion_items
    set status = 'blocked'
    where task_id = target_task_id and object_name = target_object_name;
    update private.trip_itinerary_image_deletion_tasks
    set status = 'blocked', last_error_code = 'other_trip_reference', updated_at = clock_timestamp()
    where id = target_task_id;
    return false;
  end if;
  if exists (
    select 1 from storage.objects
    where bucket_id = 'itinerary-covers' and name = target_object_name
  ) then
    raise check_violation using message = 'Storage still reports the image object';
  end if;
  update private.trip_itinerary_image_deletion_items
  set status = 'succeeded', succeeded_at = clock_timestamp(), recorded_by = auth.uid()
  where task_id = target_task_id and object_name = target_object_name;
  return true;
end;
$$;
alter function public.tc_record_trip_itinerary_image_deletion_success(uuid, text) owner to postgres;
revoke all on function public.tc_record_trip_itinerary_image_deletion_success(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_record_trip_itinerary_image_deletion_success(uuid, text) to authenticated;

commit;
