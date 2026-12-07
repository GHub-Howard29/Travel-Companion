import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.14";
import { getReferenceDeparture, isGoogleRoutesTransitUnsupportedTimeZone } from "./routeTime.ts";

Deno.test("Google Routes Transit marks Japan timezone as unsupported without classifying other regions", () => {
  assertEquals(isGoogleRoutesTransitUnsupportedTimeZone("Asia/Tokyo"), true);
  assertEquals(isGoogleRoutesTransitUnsupportedTimeZone("Asia/Taipei"), false);
  assertEquals(isGoogleRoutesTransitUnsupportedTimeZone("America/Los_Angeles"), false);
});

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

Deno.test("Transit reference date advances one week when the local departure time has already passed", () => {
  const result = getReferenceDeparture(
    "2027-02-09",
    5,
    "08:30",
    false,
    "Asia/Tokyo",
    new Date("2026-12-05T04:35:23Z"),
  );
  assertEquals(result, "2026-12-11T23:30:00.000Z");
});

Deno.test("Transit reference date keeps the current weekday when local departure time is still ahead", () => {
  const result = getReferenceDeparture(
    "2027-02-09",
    5,
    "10:00",
    false,
    "Asia/Tokyo",
    new Date("2026-12-05T00:00:00Z"),
  );
  assertEquals(result, "2026-12-05T01:00:00.000Z");
});

Deno.test("Transit reference date advances when local departure time equals the current instant", () => {
  const result = getReferenceDeparture(
    "2027-02-09",
    5,
    "13:35",
    false,
    "Asia/Tokyo",
    new Date("2026-12-05T04:35:00Z"),
  );
  assertEquals(result, "2026-12-12T04:35:00.000Z");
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

Deno.test("Transit daytime fallback advances one week when local noon has already passed", () => {
  const result = getReferenceDeparture(
    "2027-02-09",
    5,
    "08:30",
    true,
    "Asia/Tokyo",
    new Date("2026-12-05T04:35:23Z"),
  );
  assertEquals(result, "2026-12-12T03:00:00.000Z");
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
