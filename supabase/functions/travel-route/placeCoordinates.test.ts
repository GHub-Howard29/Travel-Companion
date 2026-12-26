import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fetchPlaceCoordinates, isValidWgs84Coordinate } from "./placeCoordinates.ts";

Deno.test("fetches only Place ID and WGS84 location and returns exact coordinates", async () => {
  const requestCapture: { url: string; headers: Headers | null } = {
    url: "",
    headers: null,
  };
  const result = await fetchPlaceCoordinates(
    "ChIJN1t_tDeuEmsRUsoyG83frY4",
    "test-google-key",
    async (input, init) => {
      requestCapture.url = String(input);
      requestCapture.headers = new Headers(init?.headers);
      return Response.json({
        id: "ChIJN1t_tDeuEmsRUsoyG83frY4",
        location: { latitude: -33.8688, longitude: 151.2093 },
        displayName: { text: "Sydney" },
      });
    },
  );

  assertEquals(requestCapture.url, "https://places.googleapis.com/v1/places/ChIJN1t_tDeuEmsRUsoyG83frY4");
  assertEquals(requestCapture.headers?.get("X-Goog-Api-Key"), "test-google-key");
  assertEquals(requestCapture.headers?.get("X-Goog-FieldMask"), "id,location");
  assertEquals(result, {
    placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4",
    latitude: -33.8688,
    longitude: 151.2093,
  });
});

Deno.test("accepts Google's refreshed Place ID while preserving the requested Place ID", async () => {
  const requestedPlaceId = "Ejrlj7DngaPoh7rljJfluILkv6HnvqnljYDopb_mnZHph4wxMDHlpKfmqJMy5qiT6YCj6YCa5aSp5qmLIi4qLAoUChIJ2dqZA7erQjQRt32a79aC-kESFAoSCWl9z3S3q0I0EQI4JV4T8JPM";
  const refreshedPlaceId = "ElcxMDFEYWxvdTJsb3VsaWFudG9uZ3RpYW4gQnJpZGdlLCBYaWN1biBWaWxsYWdlLCBYaW55aSBEaXN0cmljdCwgVGFpcGVpIENpdHksIFRhaXdhbiAxMTAiLiosChQKEgnZ2pkDt6tCNBG3fZrv1oL6QRIUChIJaX3PdLerQjQRAjglXhPwk8w";
  const result = await fetchPlaceCoordinates(
    requestedPlaceId,
    "test-key",
    async () => Response.json({
      id: refreshedPlaceId,
      location: { latitude: 25.0346445, longitude: 121.5648407 },
    }),
  );

  assertEquals(result, {
    placeId: requestedPlaceId,
    latitude: 25.0346445,
    longitude: 121.5648407,
  });
});

Deno.test("rejects missing Place ID, missing location, and invalid WGS84", async () => {
  const placeId = "ChIJN1t_tDeuEmsRUsoyG83frY4";
  for (const body of [
    { location: { latitude: 1, longitude: 2 } },
    { id: placeId },
    { id: placeId, location: { latitude: 90.00001, longitude: 2 } },
    { id: placeId, location: { latitude: 1, longitude: Number.NaN } },
  ]) {
    const result = await fetchPlaceCoordinates(placeId, "test-key", async () => Response.json(body));
    assertEquals(result, null);
  }
});

Deno.test("rejects malformed Place IDs and upstream failures without calling fetch", async () => {
  let fetchCalls = 0;
  const fakeFetch: typeof fetch = async () => {
    fetchCalls += 1;
    return new Response("upstream unavailable", { status: 503 });
  };
  assertEquals(await fetchPlaceCoordinates("invalid/id", "test-key", fakeFetch), null);
  assertEquals(fetchCalls, 0);
  assertEquals(
    await fetchPlaceCoordinates("ChIJN1t_tDeuEmsRUsoyG83frY4", "test-key", fakeFetch),
    null,
  );
  assertEquals(fetchCalls, 1);
});

Deno.test("WGS84 validator accepts worldwide boundaries and rejects non-finite or out-of-range values", () => {
  for (const [latitude, longitude] of [
    [-90, -180],
    [90, 180],
    [25.033, 121.5654],
    [37.5665, 126.978],
    [21.3069, -157.8583],
  ]) assertEquals(isValidWgs84Coordinate(latitude, longitude), true);

  for (const [latitude, longitude] of [
    [-90.000001, 0],
    [90.000001, 0],
    [0, -180.000001],
    [0, 180.000001],
    [Number.NaN, 0],
    [0, Number.POSITIVE_INFINITY],
    ["25", 121],
  ]) assertEquals(isValidWgs84Coordinate(latitude, longitude), false);
});
