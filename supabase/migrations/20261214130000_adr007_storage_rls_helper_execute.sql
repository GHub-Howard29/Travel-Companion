-- Storage DELETE RLS policies execute as the requesting authenticated role.
-- The private reference helper must therefore be executable by authenticated,
-- while remaining unavailable to anon and service_role. The private schema is
-- not part of the exposed PostgREST schemas.
begin;

revoke all on function private.tc_itinerary_image_path_is_referenced(text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.tc_itinerary_image_path_is_referenced(text, text)
  to authenticated;

commit;
