-- Storage RLS evaluates both branches of the itinerary-covers DELETE policy.
-- The authenticated Storage API role therefore needs EXECUTE on this private
-- path-to-Trip resolver as well as the reference-check helper.
begin;

revoke all on function private.tc_storage_object_trip_id(text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.tc_storage_object_trip_id(text, text)
  to authenticated;

commit;
