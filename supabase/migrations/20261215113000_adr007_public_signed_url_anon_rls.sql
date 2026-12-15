-- ADR-007: anonymous users may sign images for explicitly public Trips.
-- The Storage
-- SELECT policy's delete_many branch uses these relations only to authorize
-- authenticated callers; the sign branch uses public Trips visibility/admin
-- helpers and does not need anonymous table DML.
begin;

grant select on table
  private.itinerary_image_cleanup_intents,
  private.trip_itinerary_image_deletion_tasks,
  private.trip_itinerary_image_deletion_items
  to anon;

commit;
