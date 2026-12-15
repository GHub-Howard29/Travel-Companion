-- ADR-007 SQL regression tests.
-- Run only against the local Supabase database. All changes are rolled back.
begin;

create extension if not exists pgtap;
select plan(18);

select ok(
  (select pg_get_constraintdef(oid) like '%expense-attachments%'
   and pg_get_constraintdef(oid) not like '%itinerary-covers%'
   from pg_constraint
   where conrelid = 'private.storage_deletion_requests'::regclass
     and conname = 'storage_deletion_requests_bucket_id_check'),
  'storage deletion queue only accepts expense attachments'
);
select ok(
  not exists (
    select 1 from private.storage_deletion_requests
    where bucket_id = 'itinerary-covers'
  ),
  'legacy itinerary items are not in the live deferred deletion queue'
);
select ok(
  (select qual like '%storage.allow_any_operation%'
     and qual like '%storage.object.sign%'
     and qual like '%storage.object.delete_many%'
     and qual like '%tc_is_trip_editor%'
     and qual like '%tc_can_write_shared_trip%'
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'itinerary_covers_select_adr007'),
  'itinerary SELECT separates signed reads from authorized delete_many'
);
select ok(
  (select cardinality(roles) = 1
      and roles @> array['anon']::name[]
      and qual like '%is_public%'
      and qual not like '%tc_is_trip_editor%'
      and qual not like '%tc_is_super_admin%'
   from pg_policies
   where schemaname = 'public' and tablename = 'trips'
     and policyname = 'trips_select_public_anon'),
  'anonymous Trip SELECT policy exposes only explicitly public Trips without privileged helpers'
);
select ok(
  (select cardinality(roles) = 1
      and roles @> array['anon']::name[]
      and qual like '%storage.object.sign%'
      and qual like '%is_public%'
      and qual not like '%tc_is_trip_editor%'
      and qual not like '%tc_is_super_admin%'
      and qual not like '%delete_many%'
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'itinerary_covers_select_anon_public'),
  'anonymous cover signing is limited to public Trips and cannot enter delete_many authorization'
);
select ok(
  (select cardinality(roles) = 1 and roles @> array['authenticated']::name[]
      and qual like '%tc_is_trip_editor%'
   from pg_policies
   where schemaname = 'public' and tablename = 'trips'
     and policyname = 'trips_select_policy'),
  'authenticated Trip SELECT retains admin and trip-editor visibility'
);
select ok(
  (select cardinality(roles) = 1 and roles @> array['authenticated']::name[]
      and qual like '%tc_is_trip_editor%'
      and qual like '%storage.object.delete_many%'
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'itinerary_covers_select_adr007'),
  'authenticated cover policy retains editor visibility and delete_many authorization'
);
select ok(
  (select qual like '%storage.allow_only_operation%'
     and qual like '%storage.object.delete_many%'
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'itinerary_covers_delete_adr007'),
  'itinerary DELETE is limited to delete_many requests'
);
select ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'itinerary_covers_%'
      and coalesce(qual, '') like '%storage.object.list%'
  ),
  'no itinerary object listing policy was introduced'
);
select ok(
  (select prosecdef from pg_proc
   where oid = 'public.tc_prepare_trip_itinerary_image_deletion(text)'::regprocedure),
  'prepare deletion task is SECURITY DEFINER'
);
select ok(
  (select count(*) = 3 and bool_and(p.prosecdef)
      and bool_and(p.proowner = (select proowner from pg_proc where oid = 'private.tc_itinerary_image_path_is_referenced(text,text)'::regprocedure))
   from pg_proc p
   where p.oid in (
     'public.tc_prepare_trip_itinerary_image_deletion(text)'::regprocedure,
     'public.tc_confirm_trip_itinerary_image_deletion(uuid,bigint)'::regprocedure,
     'public.tc_record_trip_itinerary_image_deletion_success(uuid,text)'::regprocedure
   ))
  and pg_get_functiondef('public.tc_prepare_trip_itinerary_image_deletion(text)'::regprocedure) like '%pg_advisory_xact_lock%'
  and pg_get_functiondef('public.tc_confirm_trip_itinerary_image_deletion(uuid,bigint)'::regprocedure) like '%pg_advisory_xact_lock%'
  and pg_get_functiondef('public.tc_record_trip_itinerary_image_deletion_success(uuid,text)'::regprocedure) like '%pg_advisory_xact_lock%',
  'deletion RPCs share the trusted helper owner and serialize path checks'
);
select ok(
  pg_get_functiondef('public.tc_create_itinerary_image_cleanup_intent(text,text)'::regprocedure) like '%pg_advisory_xact_lock%'
  and pg_get_functiondef('public.tc_record_itinerary_image_cleanup_success(uuid,text)'::regprocedure) like '%pg_advisory_xact_lock%'
  and pg_get_functiondef('public.tc_mark_itinerary_image_cleanup_unknown(uuid,text,text)'::regprocedure) like '%pg_advisory_xact_lock%',
  'single-image cleanup RPCs serialize path checks'
);
select ok(
  has_function_privilege('postgres', 'private.tc_itinerary_image_path_is_referenced(text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'private.tc_itinerary_image_path_is_referenced(text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.tc_itinerary_image_path_is_referenced(text,text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'private.tc_itinerary_image_path_is_referenced(text,text)', 'EXECUTE')
  and has_function_privilege('postgres', 'private.tc_storage_object_trip_id(text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'private.tc_storage_object_trip_id(text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.tc_storage_object_trip_id(text,text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'private.tc_storage_object_trip_id(text,text)', 'EXECUTE'),
  'authenticated Storage RLS can execute private path helpers; anon and service_role cannot'
);
select ok(
  has_schema_privilege('anon', 'private', 'USAGE')
  and has_table_privilege('anon', 'private.itinerary_image_cleanup_intents', 'SELECT')
  and has_table_privilege('anon', 'private.trip_itinerary_image_deletion_tasks', 'SELECT')
  and has_table_privilege('anon', 'private.trip_itinerary_image_deletion_items', 'SELECT')
  and not has_function_privilege('anon', 'private.tc_is_trip_editor(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.tc_is_trip_editor(text)', 'EXECUTE'),
  'anon has private schema USAGE and SELECT only on cleanup metadata; both trip-editor helper EXECUTE grants are absent'
);
select ok(
  not has_function_privilege('anon','public.tc_prepare_trip_itinerary_image_deletion(text)','EXECUTE'),
  'anon cannot prepare a deletion task'
);
select ok(
  not has_function_privilege('anon','public.tc_confirm_trip_itinerary_image_deletion(uuid,bigint)','EXECUTE'),
  'anon cannot confirm a deletion task'
);
select ok(
  not has_function_privilege('anon','public.tc_delete_trip(text)','EXECUTE'),
  'anon cannot delete a Trip'
);
select ok(
  (select pg_get_functiondef('public.tc_delete_trip(text)'::regprocedure)
     like '%status = ''db_pending''%'
     and pg_get_functiondef('public.tc_delete_trip(text)'::regprocedure)
     like '%status <> ''succeeded''%'
     and pg_get_functiondef('public.tc_schedule_storage_deletion(text,text)'::regprocedure)
     like '%interval ''8 days''%'
     and pg_get_functiondef('private.tc_purge_due_storage_deletions(integer)'::regprocedure)
     like '%expense-attachments%'),
  'Trip deletion requires a completed manifest; expense receipts retain eight-day cleanup'
);

select * from finish();
rollback;
