import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.14";
import { getReferenceDeparture } from "./routeTime.ts";

Deno.test("Transit departure converts Japan wall-clock time to the correct RFC3339 instant", () => {
  const result = getReferenceDeparture(
    "2027-02-09",
    1,
    "08:30",
    false,
    "Asia/Tokyo",
    new Date("2026-12-04T14:20:08Z"),
  );
  assertEquals(result, "2026-11-30T23:30:00.000Z");
});

Deno.test("Transit fallback uses noon in the route location timezone", () => {
  const result = getReferenceDeparture(
    "2027-02-09",
    1,
    "08:30",
    true,
    "Asia/Tokyo",
    new Date("2026-12-04T14:20:08Z"),
  );
  assertEquals(result, "2026-12-01T03:00:00.000Z");
});

Deno.test("Transit departure conversion observes daylight-saving offset on the reference date", () => {
  const result = getReferenceDeparture(
    "2027-07-14",
    1,
    "08:30",
    false,
    "America/Los_Angeles",
    new Date("2026-06-04T14:20:08Z"),
  );
  assertEquals(result, "2026-06-03T15:30:00.000Z");
});

Deno.test("Transit departure rejects an unknown IANA timezone instead of falling back to UTC", () => {
  assertThrows(() =>
    getReferenceDeparture(
      "2027-02-09",
      1,
      "08:30",
      false,
      "Unknown/Place",
      new Date("2026-12-04T14:20:08Z"),
    )
  );
});
