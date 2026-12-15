-- ADR-007: immediate cleanup for itinerary images; expense attachments retain
-- their existing eight-day cleanup lifecycle.
begin;

-- Remove historical itinerary-cover deferred requests from the expense-only
-- queue before narrowing its bucket constraint. Their original rows are retained
-- in private history for audit; they are never treated as Storage deletion proof.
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

delete from private.storage_deletion_requests where bucket_id = 'itinerary-covers';
alter table private.storage_deletion_requests
  drop constraint if exists storage_deletion_requests_bucket_id_check;
alter table private.storage_deletion_requests
  add constraint storage_deletion_requests_bucket_id_check
  check (bucket_id = 'expense-attachments');

create table if not exists private.itinerary_image_cleanup_intents (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null,
  object_name text not null,
  status text not null default 'pending'
    check (status in ('pending', 'blocked', 'unknown', 'completed')),
  requested_by uuid not null default auth.uid(),
  requested_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  last_error_code text,
  unique (trip_id, object_name)
);

create index if not exists itinerary_image_cleanup_intents_pending_idx
  on private.itinerary_image_cleanup_intents (trip_id, requested_at)
  where status in ('pending', 'blocked', 'unknown');

create unique index if not exists itinerary_image_cleanup_intents_path_active
  on private.itinerary_image_cleanup_intents (object_name)
  where status in ('pending', 'blocked', 'unknown', 'completed');

create table if not exists private.trip_itinerary_image_deletion_tasks (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null,
  requested_by uuid not null default auth.uid(),
  status text not null default 'prepared'
    check (status in ('prepared', 'cancelled', 'deleting', 'db_pending', 'completed', 'blocked')),
  manifest_revision bigint not null default 1 check (manifest_revision > 0),
  requested_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  last_error_code text
);

create unique index if not exists trip_itinerary_image_deletion_one_active_per_trip
  on private.trip_itinerary_image_deletion_tasks (trip_id)
  where status in ('prepared', 'deleting', 'db_pending', 'blocked');

create table if not exists private.trip_itinerary_image_deletion_items (
  task_id uuid not null references private.trip_itinerary_image_deletion_tasks(id) on delete restrict,
  object_name text not null,
  status text not null default 'pending'
    check (status in ('pending', 'succeeded', 'blocked', 'unknown')),
  requested_at timestamptz not null default clock_timestamp(),
  succeeded_at timestamptz,
  recorded_by uuid,
  primary key (task_id, object_name)
);

revoke all on table private.itinerary_image_cleanup_intents
  from public, anon, authenticated, service_role;
revoke all on table private.trip_itinerary_image_deletion_tasks
  from public, anon, authenticated, service_role;
revoke all on table private.trip_itinerary_image_deletion_items
  from public, anon, authenticated, service_role;

-- SECURITY DEFINER RPCs are owned by the migration role (postgres) and must
-- access these private tables under that owner. API roles receive schema USAGE
-- plus table DML only because trigger/RLS expressions and current client flows
-- cross this namespace; no direct table reads are exposed through the Data API.
grant usage on schema private to authenticated;
grant select, insert, update, delete on table
  private.itinerary_image_cleanup_intents,
  private.trip_itinerary_image_deletion_tasks,
  private.trip_itinerary_image_deletion_items
  to authenticated;

-- Existing scheduled deletion is now strictly for expense attachments.
create or replace function public.tc_schedule_storage_deletion(
  target_bucket_id text,
  target_object_name text
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_trip_id text;
  scheduled_at timestamptz;
begin
  if (select auth.uid()) is null then
    raise insufficient_privilege using message = 'Authentication is required';
  end if;
  if target_bucket_id <> 'expense-attachments' then
    raise insufficient_privilege using
      message = 'Only expense attachments use the eight-day deletion schedule';
  end if;

  target_trip_id := private.tc_storage_object_trip_id(target_bucket_id, target_object_name);
  if target_trip_id is null or not public.tc_can_write_shared_trip(target_trip_id) then
    raise insufficient_privilege using message = 'Cannot schedule this storage object for deletion';
  end if;

  -- A receipt may be attached to multiple trips. Do not postpone its
  -- existing retention merely because a different trip is being deleted.
  insert into private.storage_deletion_requests (
    bucket_id, object_name, requested_at, eligible_at
  ) values (
    target_bucket_id, target_object_name, clock_timestamp(), clock_timestamp() + interval '8 days'
  )
  on conflict (bucket_id, object_name) do update
  set requested_at = least(private.storage_deletion_requests.requested_at, excluded.requested_at),
      eligible_at = least(private.storage_deletion_requests.eligible_at, excluded.eligible_at)
  returning eligible_at into scheduled_at;
  return scheduled_at;
end;
$$;

revoke all on function public.tc_schedule_storage_deletion(text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_schedule_storage_deletion(text, text) to authenticated;

-- The SQL cron must never purge itinerary images. Historical rows stay visible
-- only to privileged maintenance work and are not silently declared successful.
create or replace function private.tc_purge_due_storage_deletions(
  maximum_rows integer default 250
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row private.storage_deletion_requests%rowtype;
  removed_count integer := 0;
begin
  if maximum_rows < 1 or maximum_rows > 1000 then
    raise invalid_parameter_value using message = 'maximum_rows must be between 1 and 1000';
  end if;

  for request_row in
    select *
    from private.storage_deletion_requests
    where bucket_id = 'expense-attachments'
      and eligible_at <= clock_timestamp()
    order by eligible_at, object_name
    limit maximum_rows
    for update skip locked
  loop
    if private.tc_storage_object_is_referenced(request_row.bucket_id, request_row.object_name) then
      delete from private.storage_deletion_requests
      where bucket_id = request_row.bucket_id and object_name = request_row.object_name;
    else
      delete from storage.objects
      where bucket_id = request_row.bucket_id and name = request_row.object_name;
      delete from private.storage_deletion_requests
      where bucket_id = request_row.bucket_id and object_name = request_row.object_name;
      removed_count := removed_count + 1;
    end if;
  end loop;
  return removed_count;
end;
$$;

revoke all on function private.tc_purge_due_storage_deletions(integer)
  from public, anon, authenticated, service_role;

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
revoke all on function private.tc_itinerary_image_path_is_referenced(text, text)
  from public, anon, authenticated, service_role;
-- Only the trusted SECURITY DEFINER RPC owner may invoke this private helper.
-- API roles must not gain direct EXECUTE on the reference-check function.
grant execute on function private.tc_itinerary_image_path_is_referenced(text, text)
  to postgres;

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
        when private.tc_itinerary_image_cleanup_intents.status = 'completed' then 'completed'
        when private.tc_itinerary_image_cleanup_intents.status = 'blocked' then 'blocked'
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
revoke all on function public.tc_mark_itinerary_image_cleanup_unknown(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_mark_itinerary_image_cleanup_unknown(uuid, text, text) to authenticated;

create or replace function public.tc_get_itinerary_image_cleanup_intent(
  target_intent_id uuid,
  target_trip_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare intent_row private.itinerary_image_cleanup_intents%rowtype;
begin
  if (select auth.uid()) is null or not private.tc_can_write_shared_trip(target_trip_id) then
    raise insufficient_privilege using message = 'Cannot inspect this Trip image cleanup';
  end if;
  select * into intent_row
  from private.itinerary_image_cleanup_intents
  where id = target_intent_id and trip_id = target_trip_id;
  if not found then return null; end if;
  return intent_row.status;
end;
$$;
revoke all on function public.tc_get_itinerary_image_cleanup_intent(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_get_itinerary_image_cleanup_intent(uuid, text) to authenticated;

create or replace function public.tc_list_pending_itinerary_image_cleanup_intents(
  target_trip_id text
)
returns table (intent_id uuid, object_name text, status text, requested_at timestamptz, last_error_code text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.tc_can_write_shared_trip(target_trip_id) then
    raise insufficient_privilege using message = 'Cannot inspect this Trip image cleanup';
  end if;
  return query
  select intent.id, intent.object_name, intent.status, intent.requested_at, intent.last_error_code
  from private.itinerary_image_cleanup_intents as intent
  where intent.trip_id = target_trip_id and intent.status in ('pending', 'blocked', 'unknown')
  order by intent.requested_at;
end;
$$;
revoke all on function public.tc_list_pending_itinerary_image_cleanup_intents(text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_list_pending_itinerary_image_cleanup_intents(text) to authenticated;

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

revoke all on function public.tc_confirm_trip_itinerary_image_deletion(uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_confirm_trip_itinerary_image_deletion(uuid, bigint) to authenticated;

create or replace function public.tc_cancel_trip_itinerary_image_deletion(target_task_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can cancel Trip deletion';
  end if;
  select task.trip_id into task_row.trip_id
  from private.trip_itinerary_image_deletion_tasks as task
  where task.id = target_task_id;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;
  perform 1 from public.trips where id = task_row.trip_id for update;
  select * into task_row from private.trip_itinerary_image_deletion_tasks
  where id = target_task_id for update;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;
  if task_row.status = 'cancelled' then return true; end if;
  if task_row.status <> 'prepared' then
    raise check_violation using message = 'Deletion already started and cannot be cancelled';
  end if;
  update private.trip_itinerary_image_deletion_tasks
  set status = 'cancelled', updated_at = clock_timestamp()
  where id = task_row.id;
  return true;
end;
$$;
revoke all on function public.tc_cancel_trip_itinerary_image_deletion(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_cancel_trip_itinerary_image_deletion(uuid) to authenticated;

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
revoke all on function public.tc_record_trip_itinerary_image_deletion_success(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_record_trip_itinerary_image_deletion_success(uuid, text) to authenticated;

create or replace function public.tc_mark_trip_itinerary_image_deletion_pending(
  target_task_id uuid,
  target_object_name text,
  target_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_trip_id text;
  task_status text;
  item_status text;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin()
    or target_status not in ('pending', 'unknown', 'blocked')
  then
    raise insufficient_privilege using message = 'Only Super Admin can update Trip image deletion state';
  end if;
  select task.trip_id into task_trip_id
  from private.trip_itinerary_image_deletion_tasks task
  where task.id = target_task_id;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;
  perform 1 from public.trips where id = task_trip_id for update;
  select task.status into task_status
  from private.trip_itinerary_image_deletion_tasks task
  where task.id = target_task_id for update;
  if task_status <> 'deleting' then
    raise check_violation using message = 'Deletion task is not active';
  end if;
  select item.status into item_status
  from private.trip_itinerary_image_deletion_items item
  where item.task_id = target_task_id and item.object_name = target_object_name
  for update;
  if not found then raise no_data_found using message = 'Deletion item not found'; end if;
  if item_status = 'succeeded' then return true; end if;
  update private.trip_itinerary_image_deletion_items
  set status = target_status
  where task_id = target_task_id and object_name = target_object_name;
  return true;
end;
$$;
revoke all on function public.tc_mark_trip_itinerary_image_deletion_pending(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_mark_trip_itinerary_image_deletion_pending(uuid, text, text) to authenticated;

create or replace function public.tc_complete_trip_itinerary_image_deletion(target_task_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
  task_trip_id text;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can complete Trip image deletion';
  end if;
  select task.trip_id into task_trip_id
  from private.trip_itinerary_image_deletion_tasks as task
  where task.id = target_task_id;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;
  perform 1 from public.trips where id = task_trip_id for update;
  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || path, 0))
  from (
    select object_name as path from private.tc_itinerary_image_paths(task_trip_id)
    union
    select value #>> '{}' as path
    from jsonb_path_query((select content from public.trips where id = task_trip_id), '$.**.storagePath') as value
    where jsonb_typeof(value) = 'string'
      and value #>> '{}' ~ ('^' || public.tc_attachment_storage_scope(task_trip_id) || '/')
  ) as current_image_paths
  order by path;
  select * into task_row from private.trip_itinerary_image_deletion_tasks
  where id = target_task_id for update;
  if not found then raise no_data_found using message = 'Deletion task not found'; end if;
  if task_row.status = 'db_pending' or task_row.status = 'completed' then return true; end if;
  if task_row.status <> 'deleting' or exists (
    select 1 from private.trip_itinerary_image_deletion_items
    where task_id = target_task_id and status <> 'succeeded'
  ) then
    raise check_violation using message = 'Not all itinerary images have confirmed deletion';
  end if;
  update private.trip_itinerary_image_deletion_tasks
  set status = 'db_pending', updated_at = clock_timestamp(), last_error_code = null
  where id = target_task_id;
  return true;
end;
$$;
revoke all on function public.tc_complete_trip_itinerary_image_deletion(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_complete_trip_itinerary_image_deletion(uuid) to authenticated;

create or replace function public.tc_get_trip_itinerary_image_deletion(target_trip_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
  task_id uuid;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can inspect Trip deletion';
  end if;
  select task.id into task_id
  from private.trip_itinerary_image_deletion_tasks as task
  where task.trip_id = target_trip_id and task.status in ('prepared', 'deleting', 'db_pending', 'blocked');
  if not found then return null; end if;
  perform 1 from public.trips where id = target_trip_id for update;
  select * into task_row
  from private.trip_itinerary_image_deletion_tasks
  where id = task_id for update;
  if not found then return null; end if;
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
revoke all on function public.tc_get_trip_itinerary_image_deletion(text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_get_trip_itinerary_image_deletion(text) to authenticated;

-- While a whole-trip deletion is in progress, block new writes/references that
-- could reintroduce the reserved paths. During prepared, the Trip may still be
-- edited; the second confirmation will refresh and re-confirm the manifest.
create or replace function private.tc_guard_trip_itinerary_image_references()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reserved record;
  current_path text;
begin
  if tg_op = 'UPDATE' then
    select task.id, task.status into reserved
    from private.trip_itinerary_image_deletion_tasks task
    where task.trip_id = old.id
      and task.status in ('deleting', 'db_pending')
    for update;
    if found then
      for current_path in
        select distinct value #>> '{}'
        from jsonb_path_query(new.content, '$.**.storagePath') as value
        where jsonb_typeof(value) = 'string'
        order by 1
      loop
        perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || current_path, 0));
        if not exists (
          select 1 from private.trip_itinerary_image_deletion_items item
          where item.task_id = reserved.id and item.object_name = current_path
        ) then
          raise check_violation using message = 'Trip image deletion is in progress';
        end if;
      end loop;
    end if;
  end if;

  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    for current_path in
      select distinct value #>> '{}'
      from jsonb_path_query(new.content, '$.**.storagePath') as value
      where jsonb_typeof(value) = 'string'
      order by 1
    loop
      perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || current_path, 0));
      if exists (
        select 1
        from private.itinerary_image_cleanup_intents intent
        where intent.object_name = current_path
          and intent.status in ('pending', 'blocked', 'unknown', 'completed')
          and intent.trip_id <> new.id
      ) or exists (
        select 1
        from private.trip_itinerary_image_deletion_items item
        join private.trip_itinerary_image_deletion_tasks task on task.id = item.task_id
        where item.object_name = current_path
          and task.trip_id <> new.id
          and task.status in ('prepared', 'deleting', 'db_pending', 'completed', 'blocked')
      ) then
        raise check_violation using message = 'Image path is reserved for cleanup';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
revoke all on function private.tc_guard_trip_itinerary_image_references()
  from public, anon, authenticated, service_role;

drop trigger if exists trips_guard_itinerary_image_references on public.trips;
create trigger trips_guard_itinerary_image_references
before insert or update of content on public.trips
for each row execute function private.tc_guard_trip_itinerary_image_references();

-- Storage uploads share the Trip row lock with manifest confirmation.
create or replace function private.tc_guard_itinerary_image_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_trip_id text;
  task_status text;
begin
  if new.bucket_id <> 'itinerary-covers' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || new.name, 0));
  select trip.id into target_trip_id
  from public.trips as trip
  where public.tc_attachment_storage_scope(trip.id) = split_part(new.name, '/', 1)
  for update;
  if target_trip_id is null then
    raise insufficient_privilege using message = 'Image Trip does not exist';
  end if;
  select task.status into task_status
  from private.trip_itinerary_image_deletion_tasks task
  where task.trip_id = target_trip_id
    and task.status in ('prepared', 'deleting', 'db_pending', 'blocked')
  for update;
  if task_status in ('deleting', 'db_pending', 'blocked') then
    raise check_violation using message = 'Trip image deletion prevents new uploads';
  end if;
  return new;
end;
$$;
revoke all on function private.tc_guard_itinerary_image_upload()
  from public, anon, authenticated, service_role;

drop trigger if exists storage_guard_itinerary_image_upload on storage.objects;
create trigger storage_guard_itinerary_image_upload
before insert on storage.objects
for each row execute function private.tc_guard_itinerary_image_upload();

-- Existing itinerary storage SELECT remains scoped to public visibility or
-- current Trip editors; explicitly add only the sign and delete_many operations.
drop policy if exists itinerary_covers_select_v3926 on storage.objects;
drop policy if exists itinerary_covers_select_adr007 on storage.objects;
create policy itinerary_covers_select_adr007
on storage.objects
for select to anon, authenticated
using (
  bucket_id = 'itinerary-covers'
  and array_length(storage.foldername(name), 1) = 2
  and (
    storage.allow_any_operation(array['storage.object.sign', 'storage.object.delete_many'])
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
  )
);

create policy itinerary_covers_delete_adr007
on storage.objects
for delete to authenticated
using (
  bucket_id = 'itinerary-covers'
  and storage.allow_only_operation('storage.object.delete_many')
  and (
    exists (
      select 1
      from private.itinerary_image_cleanup_intents intent
      where intent.object_name = name
        and intent.status = 'pending'
        and (select public.tc_can_write_shared_trip(intent.trip_id))
        and not private.tc_itinerary_image_path_is_referenced(name, intent.trip_id)
    )
    or exists (
      select 1
      from private.trip_itinerary_image_deletion_items item
      join private.trip_itinerary_image_deletion_tasks task on task.id = item.task_id
      where task.trip_id = private.tc_storage_object_trip_id('itinerary-covers', name)
        and item.object_name = name
        and item.status in ('pending', 'unknown')
        and task.status = 'deleting'
        and private.tc_is_super_admin()
        and not private.tc_itinerary_image_path_is_referenced(name, task.trip_id)
    )
  )
);

-- Keep the existing INSERT policy, adding the task-state gate while prepared
-- continues to allow uploads that will be picked up on second confirmation.
drop policy if exists itinerary_covers_insert_v390 on storage.objects;
create policy itinerary_covers_insert_adr007
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'itinerary-covers'
  and array_length(storage.foldername(name), 1) = 2
  and name ~ '^s_[0-9a-f]+/s_[0-9a-f]+/[0-9a-f-]{36}\.webp$'
  and exists (
    select 1 from public.trips trip
    where public.tc_attachment_storage_scope(trip.id) = (storage.foldername(name))[1]
      and (select public.tc_can_write_shared_trip(trip.id))
      and not exists (
        select 1 from private.trip_itinerary_image_deletion_tasks task
        where task.trip_id = trip.id and task.status in ('deleting', 'db_pending', 'blocked')
      )
  )
);

-- Preserve the original expense attachment SELECT/INSERT/UPDATE policies and
-- explicitly enable only the operation required by the existing eight-day
-- deletion flow; no general bucket listing is added for itinerary images.

create or replace function public.tc_delete_trip(target_trip_id text)
returns table (
  deleted_trip_id text,
  deletion_revision bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_trip_id text;
  task_row private.trip_itinerary_image_deletion_tasks%rowtype;
begin
  if (select auth.uid()) is null or not private.tc_is_super_admin() then
    raise insufficient_privilege using message = 'Only super_admin can delete a Trip';
  end if;
  if target_trip_id is null or btrim(target_trip_id) = '' then
    raise invalid_parameter_value using message = 'Trip ID is required';
  end if;
  if private.tc_is_protected_seed_trip_id(target_trip_id) then
    raise exception using errcode = 'P0001',
      message = 'Protected seed Trip cannot be deleted', detail = target_trip_id;
  end if;

  -- Keep the established Trip -> task -> item lock order.
  perform 1 from public.trips where id = target_trip_id for update;
  if not found then raise no_data_found using message = 'Trip does not exist'; end if;

  perform pg_advisory_xact_lock(hashtextextended('itinerary-cover:' || path, 0))
  from (
    select object_name as path from private.tc_itinerary_image_paths(target_trip_id)
    union
    select value #>> '{}' as path
    from jsonb_path_query((select content from public.trips where id = target_trip_id), '$.**.storagePath') as value
    where jsonb_typeof(value) = 'string'
      and value #>> '{}' ~ ('^' || public.tc_attachment_storage_scope(target_trip_id) || '/')
  ) as current_image_paths
  order by path;

  select * into task_row
  from private.trip_itinerary_image_deletion_tasks
  where trip_id = target_trip_id and status = 'db_pending'
  for update;
  if not found or exists (
    select 1 from private.trip_itinerary_image_deletion_items
    where task_id = task_row.id and status <> 'succeeded'
  ) then
    raise check_violation using message = 'Trip images must be cleaned before deleting the Trip';
  end if;

  delete from public.checklists
  where trip_id = target_trip_id and scope = 'shared';
  delete from public.other_info_items where trip_id = target_trip_id;
  delete from public.exchange_purchases where trip_id = target_trip_id;
  delete from public.expenses where trip_id = target_trip_id;
  delete from public.admin_users where role = 'trip_editor' and trip_id = target_trip_id;

  delete from public.trips where id = target_trip_id returning id into removed_trip_id;
  if removed_trip_id is null then raise no_data_found using message = 'Trip deletion affected zero rows'; end if;

  update private.trip_itinerary_image_deletion_tasks
  set status = 'completed', completed_at = clock_timestamp(), updated_at = clock_timestamp()
  where id = task_row.id;

  return query
  select tombstone.trip_id, tombstone.deletion_revision
  from public.trip_deletion_tombstones as tombstone
  where tombstone.trip_id = removed_trip_id;
  if not found then raise data_exception using message = 'Trip tombstone was not created'; end if;
end;
$$;
revoke all on function public.tc_delete_trip(text)
  from public, anon, authenticated, service_role;
grant execute on function public.tc_delete_trip(text) to authenticated;

commit;
