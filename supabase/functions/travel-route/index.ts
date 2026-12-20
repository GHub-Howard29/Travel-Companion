import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";
import {
  isPlace,
  isRecord,
  isValidIsoDate,
  isValidTime,
  normalizeTransitVehicle,
  parseDurationSeconds,
  resolveSupabaseRuntimeKey,
} from "./validation.ts";
import {
  buildCommonsEligibleBatch,
  sortCommonsSearchPagesByRank,
  type CommonsBatchCandidate,
} from "./commonsCandidateBatch.ts";
import {
  getRouteDiagnosticCorrelationId,
  createRouteDiagnosticEdgeRequestId,
  recordRouteRequestReceived,
  recordRouteDiagnosticStage,
  requestRoute,
  hasTransitSegment,
  shouldUseTransitDaytimeFallback,
  type RouteProviderResultKind,
} from "./diagnostics.ts";
import { getReferenceDeparture, isGoogleRoutesTransitUnsupportedTimeZone } from "./routeTime.ts";
import { fetchPlaceCoordinates } from "./placeCoordinates.ts";

type TravelRouteSupabaseClient = SupabaseClient;

const GOOGLE_PLACES_AUTOCOMPLETE_URL =
  "https://places.googleapis.com/v1/places:autocomplete";
const GOOGLE_PLACE_DETAILS_URL = "https://places.googleapis.com/v1/places";
const COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php";
const ROUTE_DAILY_LIMIT = 100;
const PLACE_PHOTO_MONTHLY_LIMIT = 1_000;
const MAX_PLACE_PHOTO_CANDIDATES = 5;
const COMMONS_BATCH_SIZE = 24;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, x-travel-companion-client-id, x-travel-companion-regression-fixture",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const requiredEnv = (name: string, fallbackName?: string): string => {
  const value = Deno.env.get(name) ?? (fallbackName ? Deno.env.get(fallbackName) : undefined);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};

const getSupabaseRuntimeKeys = () => ({
  publishableKey: resolveSupabaseRuntimeKey(
    Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"),
    Deno.env.get("SUPABASE_ANON_KEY"),
    "SUPABASE_PUBLISHABLE_KEYS",
    "SUPABASE_ANON_KEY",
  ),
  secretKey: resolveSupabaseRuntimeKey(
    Deno.env.get("SUPABASE_SECRET_KEYS"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    "SUPABASE_SECRET_KEYS",
    "SUPABASE_SERVICE_ROLE_KEY",
  ),
});

const sha256 = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

type CommonsBatchSourceKind = "broad-search" | "category";

interface CommonsBatchSession<TCandidate extends CommonsBatchCandidate> {
  bufferedCandidates: TCandidate[];
  seenFileTitles: string[];
  rawCursor: number | string | null;
}

const isStoredCommonsCandidate = (value: unknown): value is CommonsBatchCandidate & Record<string, unknown> =>
  isRecord(value) && typeof value.fileTitle === "string" && value.fileTitle.startsWith("File:");

const createCommonsBatchSession = async <TCandidate extends CommonsBatchCandidate>(
  admin: TravelRouteSupabaseClient,
  input: {
    userId: string;
    tripId: string;
    sourceKind: CommonsBatchSourceKind;
    sourceKey: string;
    rawCursor: number | string | null;
    bufferedCandidates: TCandidate[];
    seenFileTitles: string[];
  },
): Promise<string> => {
  const token = crypto.randomUUID();
  const tokenHash = await sha256(token);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { error } = await admin.from("commons_candidate_batch_sessions").insert({
    token_hash: tokenHash,
    user_id: input.userId,
    trip_id: input.tripId,
    source_kind: input.sourceKind,
    source_key: input.sourceKey,
    raw_cursor: input.rawCursor,
    buffered_candidates: input.bufferedCandidates,
    seen_file_titles: input.seenFileTitles,
    expires_at: expiresAt,
  });
  if (error) throw error;
  return token;
};

const consumeCommonsBatchSession = async <TCandidate extends CommonsBatchCandidate>(
  admin: TravelRouteSupabaseClient,
  input: {
    token: string;
    userId: string;
    tripId: string;
    sourceKind: CommonsBatchSourceKind;
    sourceKey: string;
  },
): Promise<CommonsBatchSession<TCandidate> | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(input.token)) return null;
  const tokenHash = await sha256(input.token);
  const { data, error } = await admin
    .from("commons_candidate_batch_sessions")
    .select("token_hash, raw_cursor, buffered_candidates, seen_file_titles")
    .eq("token_hash", tokenHash)
    .eq("user_id", input.userId)
    .eq("trip_id", input.tripId)
    .eq("source_kind", input.sourceKind)
    .eq("source_key", input.sourceKey)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error || !data) return null;

  await admin.from("commons_candidate_batch_sessions").delete().eq("token_hash", tokenHash);

  const bufferedCandidates = Array.isArray(data.buffered_candidates)
    ? data.buffered_candidates.filter(isStoredCommonsCandidate) as TCandidate[]
    : [];
  const seenFileTitles = Array.isArray(data.seen_file_titles)
    ? data.seen_file_titles.filter((value): value is string => typeof value === "string" && value.startsWith("File:"))
    : [];
  const rawCursor = typeof data.raw_cursor === "number" || typeof data.raw_cursor === "string"
    ? data.raw_cursor
    : null;

  return { bufferedCandidates, seenFileTitles, rawCursor };
};

const getPlaceKey = (place: { placeId: string }) => `place:${place.placeId.trim()}`;

const cleanMetadataText = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  return text || undefined;
};

const metadataValue = (metadata: Record<string, unknown>, key: string): string | undefined => {
  const field = metadata[key];
  return isRecord(field) ? cleanMetadataText(field.value) : undefined;
};

const isAllowedCommonsLicense = (license: string): boolean =>
  /^(?:CC0(?: 1\.0)?|Public domain|CC BY(?:-SA)? (?:1\.0|2\.0|2\.5|3\.0|4\.0))$/i.test(license.trim());

const isHttpsUrl = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const normalizeCommonsThumbnailUrl = (value: string): string => {
  const url = new URL(value);
  if (url.hostname === "thumb.wikimedia.org") url.hostname = "upload.wikimedia.org";
  return url.toString();
};

const getCommonsDerivativeUrl = (value: string, width: number): string | undefined => {
  const normalized = normalizeCommonsThumbnailUrl(value);
  const url = new URL(normalized);
  if (url.hostname !== "upload.wikimedia.org" || !/\/\d+px-[^/]+$/.test(url.pathname)) return undefined;
  url.pathname = url.pathname.replace(/\/\d+px-([^/]+)$/, `/${width}px-$1`);
  return url.toString();
};

const toCommonsPhotoCandidate = (page: unknown) => {
  if (!isRecord(page) || typeof page.title !== "string" || !page.title.startsWith("File:") ||
    !Array.isArray(page.imageinfo) || !isRecord(page.imageinfo[0])) return null;
  const info = page.imageinfo[0];
  const metadata = isRecord(info.extmetadata) ? info.extmetadata : {};
  const license = metadataValue(metadata, "LicenseShortName") ?? metadataValue(metadata, "UsageTerms");
  const creator = metadataValue(metadata, "Artist");
  const credit = metadataValue(metadata, "Credit")?.slice(0, 500);
  const restrictions = metadataValue(metadata, "Restrictions");
  const licenseUrl = metadataValue(metadata, "LicenseUrl");
  const isPublicDomain = license?.toLowerCase() === "public domain" || license?.toLowerCase().startsWith("cc0");
  const requiresAttribution = /^CC BY(?:-SA)? (?:1\.0|2\.0|2\.5|3\.0|4\.0)$/i.test(license ?? "");
  const cropImageUrl = typeof info.thumburl === "string" ? getCommonsDerivativeUrl(info.thumburl, 1280) : undefined;
  if (info.mediatype !== "BITMAP" || !["image/jpeg", "image/png", "image/webp"].includes(String(info.thumbmime)) ||
    !license || !creator || !isAllowedCommonsLicense(license) || restrictions ||
    !isHttpsUrl(info.thumburl) || !cropImageUrl || !isHttpsUrl(info.descriptionurl) ||
    (!isPublicDomain && !isHttpsUrl(licenseUrl)) || (requiresAttribution && !credit)) return null;
  return {
    fileTitle: page.title,
    thumbnailUrl: normalizeCommonsThumbnailUrl(info.thumburl),
    cropImageUrl,
    thumbnailMime: info.thumbmime,
    sourcePageUrl: info.descriptionurl,
    creator: creator.slice(0, 500),
    credit,
    license: license.slice(0, 100),
    licenseUrl: isHttpsUrl(licenseUrl) ? licenseUrl : undefined,
    sourceSha1: typeof info.sha1 === "string" ? info.sha1 : undefined,
    sourceRevisionAt: typeof info.timestamp === "string" ? info.timestamp : undefined,
    width: typeof info.width === "number" ? info.width : 0,
    height: typeof info.height === "number" ? info.height : 0,
  };
};

const getCommonsImageInfo = async (titles: string[]) => {
  if (titles.length === 0) return [];
  const params = new URLSearchParams({
    action: "query", titles: titles.join("|"), prop: "imageinfo",
    iiprop: "url|mime|thumbmime|mediatype|size|sha1|timestamp|extmetadata",
    iiurlwidth: "640", iiextmetadatalanguage: "en",
    iiextmetadatafilter: "Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|Restrictions",
    format: "json", origin: "*",
  });
  const response = await fetch(`${COMMONS_API_URL}?${params}`, {
    headers: { "User-Agent": "Travel-Companion/3.9.14 (Wikimedia Commons photo selector)" }, signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 429) throw new Error("照片來源目前忙碌，請稍後再試。");
  if (!response.ok) throw new Error("照片搜尋暫時無法使用。");
  const payload = await response.json();
  const pages = isRecord(payload) && isRecord(payload.query) && isRecord(payload.query.pages)
    ? Object.values(payload.query.pages) : [];
  const byTitle = new Map(pages.map((page) => {
    const candidate = toCommonsPhotoCandidate(page);
    return candidate ? [candidate.fileTitle, candidate] : ["", null];
  }));
  return titles.flatMap((title) => {
    const candidate = byTitle.get(title);
    return candidate ? [candidate] : [];
  });
};

type CommonsPhotoCandidateRecord = NonNullable<ReturnType<typeof toCommonsPhotoCandidate>>;

const fetchCommonsBroadRawPage = async (
  query: string,
  offset: number,
): Promise<{ candidates: CommonsPhotoCandidateRecord[]; nextCursor: number | null }> => {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap|drawing`,
    gsrnamespace: "6",
    gsrlimit: String(COMMONS_BATCH_SIZE),
    prop: "imageinfo",
    iiprop: "url|mime|thumbmime|mediatype|size|sha1|timestamp|extmetadata",
    iiurlwidth: "640",
    iiextmetadatalanguage: "en",
    iiextmetadatafilter: "Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|Restrictions",
    format: "json",
    origin: "*",
  });
  if (offset > 0) {
    params.set("continue", "gsroffset||");
    params.set("gsroffset", String(offset));
  }
  const response = await fetch(`${COMMONS_API_URL}?${params}`, {
    headers: { "User-Agent": "Travel-Companion/3.9.14 (Wikimedia Commons photo selector)" },
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 429) throw new Error("照片來源目前忙碌，請稍後再試。");
  if (!response.ok) throw new Error("照片搜尋暫時無法使用。");
  const payload = await response.json();
  const pages = isRecord(payload) && isRecord(payload.query) && isRecord(payload.query.pages)
    ? sortCommonsSearchPagesByRank(Object.values(payload.query.pages))
    : [];
  const candidates = pages.flatMap((page) => {
    const candidate = toCommonsPhotoCandidate(page);
    return candidate ? [candidate] : [];
  });
  const rawNextOffset = isRecord(payload) && isRecord(payload.continue)
    ? payload.continue.gsroffset
    : null;
  const parsedNextOffset = (typeof rawNextOffset === "number" || typeof rawNextOffset === "string") &&
      Number.isInteger(Number(rawNextOffset)) && Number(rawNextOffset) >= 0
    ? Number(rawNextOffset)
    : null;
  return { candidates, nextCursor: parsedNextOffset };
};

const fetchCommonsCategoryRawPage = async (
  category: string,
  continuation: string | null,
): Promise<{ candidates: CommonsPhotoCandidateRecord[]; nextCursor: string | null }> => {
  const params = new URLSearchParams({
    action: "query",
    list: "categorymembers",
    cmtitle: `Category:${category.replace(/^Category:/i, "")}`,
    cmtype: "file",
    cmlimit: String(COMMONS_BATCH_SIZE),
    format: "json",
    origin: "*",
  });
  if (continuation) params.set("cmcontinue", continuation);
  const response = await fetch(`${COMMONS_API_URL}?${params}`, {
    headers: { "User-Agent": "Travel-Companion/3.9.14 (Wikimedia Commons category selector)" },
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 429) throw new Error("照片來源目前忙碌，請稍後再試。");
  if (!response.ok) throw new Error("類別照片暫時無法使用。");
  const payload = await response.json();
  const members = isRecord(payload) && isRecord(payload.query) && Array.isArray(payload.query.categorymembers)
    ? payload.query.categorymembers
    : [];
  const titles = members.flatMap((member) =>
    isRecord(member) && typeof member.title === "string" && member.title.startsWith("File:")
      ? [member.title]
      : []
  );
  const candidates = await getCommonsImageInfo(titles);
  const rawContinuation = isRecord(payload) && isRecord(payload.continue)
    ? payload.continue.cmcontinue
    : null;
  return {
    candidates,
    nextCursor: typeof rawContinuation === "string" ? rawContinuation : null,
  };
};

type CategoryChineseLabel = {
  label: string;
  source: "wikidata" | "google-nmt";
};

const decodeTranslationText = (value: string): string =>
  value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

const cacheCategoryChineseLabels = async (
  admin: TravelRouteSupabaseClient,
  entries: Array<{ name: string; label: string; source: CategoryChineseLabel["source"] }>,
) => {
  if (entries.length === 0) return;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await admin
    .from("commons_category_translation_cache")
    .upsert(entries.map((entry) => ({
      category_name: entry.name,
      target_language: "zh-TW",
      translated_text: entry.label,
      source: entry.source,
      succeeded_at: now.toISOString(),
      expires_at: expiresAt,
      updated_at: now.toISOString(),
    })), { onConflict: "category_name,target_language" });
  if (error) console.warn("Commons category translation cache write failed.", error.message);
};

const getCategoryChineseLabels = async (
  admin: TravelRouteSupabaseClient,
  userId: string,
  names: string[],
): Promise<Map<string, CategoryChineseLabel>> => {
  const uniqueNames = [...new Set(names)].slice(0, 80);
  const labels = new Map<string, CategoryChineseLabel>();
  if (uniqueNames.length === 0) return labels;

  try {
    const pagesParams = new URLSearchParams({
      action: "query",
      titles: uniqueNames.map((name) => `Category:${name}`).join("|"),
      prop: "pageprops",
      format: "json",
      origin: "*",
    });
    const pagesResponse = await fetch(`${COMMONS_API_URL}?${pagesParams}`, {
      signal: AbortSignal.timeout(12_000),
    });
    if (pagesResponse.ok) {
      const pagesPayload = await pagesResponse.json();
      const pageEntries = isRecord(pagesPayload) && isRecord(pagesPayload.query) && isRecord(pagesPayload.query.pages)
        ? Object.values(pagesPayload.query.pages) : [];
      const qidByName = new Map<string, string>();
      for (const page of pageEntries) {
        if (!isRecord(page) || typeof page.title !== "string" || !isRecord(page.pageprops) || typeof page.pageprops.wikibase_item !== "string") continue;
        qidByName.set(page.title.replace(/^Category:/i, ""), page.pageprops.wikibase_item);
      }
      const qids = [...new Set(qidByName.values())];
      if (qids.length > 0) {
        const labelsParams = new URLSearchParams({
          action: "wbgetentities",
          ids: qids.join("|"),
          props: "labels",
          languages: "zh-hant|zh",
          format: "json",
          origin: "*",
        });
        const labelsResponse = await fetch(`https://www.wikidata.org/w/api.php?${labelsParams}`, {
          signal: AbortSignal.timeout(12_000),
        });
        if (labelsResponse.ok) {
          const labelsPayload = await labelsResponse.json();
          const entities = isRecord(labelsPayload) && isRecord(labelsPayload.entities) ? labelsPayload.entities : {};
          const labelByQid = new Map<string, string>();
          for (const [qid, entity] of Object.entries(entities)) {
            if (!isRecord(entity) || !isRecord(entity.labels)) continue;
            const label = entity.labels["zh-hant"] ?? entity.labels.zh;
            if (isRecord(label) && typeof label.value === "string" && label.value.trim()) {
              labelByQid.set(qid, label.value.trim());
            }
          }
          const wikidataEntries = [...qidByName].flatMap(([name, qid]) => {
            const label = labelByQid.get(qid);
            if (!label) return [];
            labels.set(name, { label, source: "wikidata" });
            return [{ name, label, source: "wikidata" as const }];
          });
          await cacheCategoryChineseLabels(admin, wikidataEntries);
        }
      }
    }
  } catch (error) {
    console.warn("Commons category Wikidata labels unavailable.", error);
  }

  const unresolvedAfterWikidata = uniqueNames.filter((name) => !labels.has(name));
  if (unresolvedAfterWikidata.length === 0) return labels;

  try {
    const { data: cachedRows, error } = await admin
      .from("commons_category_translation_cache")
      .select("category_name, translated_text, source, expires_at")
      .eq("target_language", "zh-TW")
      .in("category_name", unresolvedAfterWikidata)
      .gt("expires_at", new Date().toISOString());
    if (error) throw error;
    for (const row of cachedRows ?? []) {
      if (
        typeof row.category_name === "string" &&
        typeof row.translated_text === "string" &&
        (row.source === "wikidata" || row.source === "google-nmt")
      ) {
        labels.set(row.category_name, {
          label: row.translated_text,
          source: row.source,
        });
      }
    }
  } catch (error) {
    console.warn("Commons category translation cache read failed.", error);
  }

  const toTranslate = uniqueNames.filter((name) => !labels.has(name));
  if (toTranslate.length === 0) return labels;

  const apiKey = Deno.env.get("GOOGLE_CLOUD_TRANSLATE_API_KEY");
  if (!apiKey) return labels;

  const requestedChars = toTranslate.reduce((sum, name) => sum + name.length, 0);
  try {
    const { data: claimed, error: claimError } = await admin.rpc(
      "tc_claim_commons_translation_slots",
      {
        target_user_id: userId,
        requested_items: toTranslate.length,
        requested_chars: requestedChars,
        maximum_items: 80,
        maximum_chars: 12_000,
      },
    );
    if (claimError || claimed !== true) return labels;

    const endpoint = new URL("https://translation.googleapis.com/language/translate/v2");
    endpoint.searchParams.set("key", apiKey);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: toTranslate,
        target: "zh-TW",
        format: "text",
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return labels;
    const payload = await response.json();
    const translations = isRecord(payload) && isRecord(payload.data) && Array.isArray(payload.data.translations)
      ? payload.data.translations
      : [];
    const translatedEntries: Array<{ name: string; label: string; source: "google-nmt" }> = [];
    toTranslate.forEach((name, index) => {
      const translation = translations[index];
      if (!isRecord(translation) || typeof translation.translatedText !== "string") return;
      const label = decodeTranslationText(translation.translatedText);
      if (!label) return;
      labels.set(name, { label, source: "google-nmt" });
      translatedEntries.push({ name, label, source: "google-nmt" });
    });
    await cacheCategoryChineseLabels(admin, translatedEntries);
  } catch (error) {
    console.warn("Commons category Translation fallback unavailable.", error);
  }

  return labels;
};

const getTransitVehicle = (route: Record<string, unknown>): string => {
  const legs = Array.isArray(route.legs) ? route.legs : [];
  for (const leg of legs) {
    if (!isRecord(leg) || !Array.isArray(leg.steps)) continue;
    for (const step of leg.steps) {
      if (!isRecord(step) || !isRecord(step.transitDetails)) continue;
      const transitLine = step.transitDetails.transitLine;
      if (!isRecord(transitLine) || !isRecord(transitLine.vehicle)) continue;
      return normalizeTransitVehicle(transitLine.vehicle.type);
    }
  }
  return "other";
};

const resolvePlaceTimeZone = async (placeId: string, apiKey: string): Promise<string | null> => {
  try {
    const detailsResponse = await fetch(`${GOOGLE_PLACE_DETAILS_URL}/${encodeURIComponent(placeId)}`, {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "location",
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!detailsResponse.ok) return null;
    const details = await detailsResponse.json();
    if (!isRecord(details) || !isRecord(details.location) ||
      typeof details.location.latitude !== "number" || typeof details.location.longitude !== "number") {
      return null;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const query = new URLSearchParams({
      location: `${details.location.latitude},${details.location.longitude}`,
      timestamp: String(timestamp),
      key: apiKey,
    });
    const timeZoneResponse = await fetch(`https://maps.googleapis.com/maps/api/timezone/json?${query.toString()}`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!timeZoneResponse.ok) return null;
    const timeZonePayload = await timeZoneResponse.json();
    return isRecord(timeZonePayload) && timeZonePayload.status === "OK" &&
      typeof timeZonePayload.timeZoneId === "string" && timeZonePayload.timeZoneId
      ? timeZonePayload.timeZoneId
      : null;
  } catch {
    return null;
  }
};

const getAuthorizedClients = async (request: Request, tripId: string) => {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;

  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const { publishableKey, secretKey } = getSupabaseRuntimeKeys();
  const token = authorization.slice("Bearer ".length);
  const authClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  const email = userData.user?.email?.trim().toLowerCase();
  const userId = userData.user?.id;
  if (userError || !email || !userId) return null;

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false },
  });
  const { data: roles, error: roleError } = await admin
    .from("admin_users")
    .select("role, trip_id")
    .ilike("email", email);
  if (roleError) throw roleError;

  const isAuthorized = (roles ?? []).some((role) =>
    role.role === "super_admin" ||
    (role.role === "trip_editor" && role.trip_id === tripId)
  );
  return isAuthorized ? { admin, userId } : null;
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body: unknown = await request.json();
    const diagnosticCorrelationId = getRouteDiagnosticCorrelationId(body);
    const diagnosticEdgeRequestId = diagnosticCorrelationId ? createRouteDiagnosticEdgeRequestId() : null;
    if (!isRecord(body) || typeof body.tripId !== "string" ||
      body.tripId.trim().length < 1 || body.tripId.trim().length > 200) {
      return json({ error: "缺少旅程識別資訊。" }, 400);
    }

    const clients = await getAuthorizedClients(request, body.tripId);
    if (!clients) return json({ error: "只有本行程管理者可以查詢地圖服務。" }, 403);
    recordRouteRequestReceived(body, diagnosticCorrelationId, diagnosticEdgeRequestId);
    if (body.action === "placeAutocomplete") {
      const apiKey = requiredEnv("GOOGLE_MAPS_API_KEY");
      if (typeof body.input !== "string" || body.input.trim().length < 2 || body.input.trim().length > 120) {
        return json({ error: "請輸入至少 2 個字的地點名稱。" }, 400);
      }
      const response = await fetch(GOOGLE_PLACES_AUTOCOMPLETE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.secondaryText.text",
        },
        body: JSON.stringify({
          input: body.input.trim(),
          languageCode: "zh-TW",
          includeQueryPredictions: false,
        }),
      });
      if (!response.ok) return json({ error: "地點搜尋暫時無法使用。" }, 502);
      const payload = await response.json();
      const suggestions = isRecord(payload) && Array.isArray(payload.suggestions) ? payload.suggestions : [];
      const candidates = suggestions.flatMap((suggestion) => {
        if (!isRecord(suggestion) || !isRecord(suggestion.placePrediction)) return [];
        const prediction = suggestion.placePrediction;
        if (typeof prediction.placeId !== "string" || !isRecord(prediction.text) || typeof prediction.text.text !== "string") return [];
        const structured = isRecord(prediction.structuredFormat) ? prediction.structuredFormat : null;
        const secondary = structured && isRecord(structured.secondaryText) && typeof structured.secondaryText.text === "string"
          ? structured.secondaryText.text
          : undefined;
        return [{ placeId: prediction.placeId, displayName: prediction.text.text, address: secondary }];
      });
      return json({ candidates });
    }

    if (body.action === "placeCoordinates") {
      const placeId = typeof body.placeId === "string" ? body.placeId.trim() : "";
      if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) {
        return json({ error: "缺少有效的 Google Place ID。" }, 400);
      }

      const apiKey = requiredEnv("GOOGLE_MAPS_API_KEY");
      const coordinates = await fetchPlaceCoordinates(placeId, apiKey);
      if (!coordinates) {
        return json({ error: "目前無法取得與已確認地點相符的有效 WGS84 座標。" }, 502);
      }
      return json(coordinates);
    }

    if (body.action === "placePhotos") {
      const rawPlaceIds = Array.isArray(body.placeIds) ? body.placeIds : [];
      const placeIds = [...new Set(rawPlaceIds.filter((value): value is string =>
        typeof value === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(value)
      ))].slice(0, MAX_PLACE_PHOTO_CANDIDATES);
      if (placeIds.length === 0) return json({ photos: [] });

      const { data: claimed, error: claimError } = await clients.admin.rpc(
        "tc_claim_place_photo_slots",
        { requested_slots: placeIds.length, maximum_requests: PLACE_PHOTO_MONTHLY_LIMIT },
      );
      if (claimError) throw claimError;
      if (!claimed) return json({ photos: [], limitReached: true });

      const apiKey = requiredEnv("GOOGLE_MAPS_API_KEY");
      const photos = (await Promise.all(placeIds.map(async (placeId) => {
        try {
          const detailsResponse = await fetch(`${GOOGLE_PLACE_DETAILS_URL}/${encodeURIComponent(placeId)}`, {
            headers: {
              "X-Goog-Api-Key": apiKey,
              "X-Goog-FieldMask": "photos",
            },
            signal: AbortSignal.timeout(8_000),
          });
          if (!detailsResponse.ok) return null;
          const details = await detailsResponse.json();
          const photo = isRecord(details) && Array.isArray(details.photos) && isRecord(details.photos[0])
            ? details.photos[0]
            : null;
          if (!photo || typeof photo.name !== "string" ||
            !/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(photo.name)) return null;

          const mediaUrl = new URL(`https://places.googleapis.com/v1/${photo.name}/media`);
          mediaUrl.searchParams.set("maxWidthPx", "320");
          mediaUrl.searchParams.set("maxHeightPx", "180");
          mediaUrl.searchParams.set("skipHttpRedirect", "true");
          mediaUrl.searchParams.set("key", apiKey);
          const mediaResponse = await fetch(mediaUrl, { signal: AbortSignal.timeout(8_000) });
          if (!mediaResponse.ok) return null;
          const media = await mediaResponse.json();
          if (!isRecord(media) || !isHttpsUrl(media.photoUri)) return null;

          const authorAttributions = Array.isArray(photo.authorAttributions)
            ? photo.authorAttributions.flatMap((entry) => {
                if (!isRecord(entry) || typeof entry.displayName !== "string") return [];
                return [{
                  displayName: entry.displayName.slice(0, 200),
                  uri: isHttpsUrl(entry.uri) ? entry.uri : undefined,
                }];
              }).slice(0, 3)
            : [];
          return {
            placeId,
            photoUri: media.photoUri,
            authorAttributions,
          };
        } catch {
          return null;
        }
      }))).filter((photo) => photo !== null);
      return json({ photos, limitReached: false });
    }

    if (body.action === "commonsPhotoSearch") {
      if (typeof body.query !== "string" || body.query.trim().length < 2 || body.query.trim().length > 120) {
        return json({ error: "請輸入至少 2 個字的照片搜尋詞。" }, 400);
      }
      const query = body.query.normalize("NFKC").replace(/\s+/g, " ").trim();
      if (body.batchContractVersion === 2) {
        const batchToken = typeof body.batchToken === "string" ? body.batchToken : undefined;
        const session = batchToken
          ? await consumeCommonsBatchSession<CommonsPhotoCandidateRecord>(clients.admin, {
              token: batchToken,
              userId: clients.userId,
              tripId: body.tripId,
              sourceKind: "broad-search",
              sourceKey: query,
            })
          : null;
        if (batchToken && !session) {
          return json({ error: "照片搜尋 session 已失效，請重新搜尋。", state: "session-expired" }, 400);
        }
        if (!batchToken) {
          await clients.admin.rpc("tc_cleanup_v3913_commons_ephemeral");
        }
        const rawCursor = session
          ? (typeof session.rawCursor === "number" ? session.rawCursor : null)
          : 0;
        try {
          const batch = await buildCommonsEligibleBatch({
            bufferedCandidates: session?.bufferedCandidates ?? [],
            seenFileTitles: session?.seenFileTitles ?? [],
            rawCursor,
            fetchRawPage: (cursor) => fetchCommonsBroadRawPage(query, cursor ?? 0),
          });
          const nextBatchToken = batch.hasMoreEligibleCandidates
            ? await createCommonsBatchSession(clients.admin, {
                userId: clients.userId,
                tripId: body.tripId,
                sourceKind: "broad-search",
                sourceKey: query,
                rawCursor: batch.nextRawCursor,
                bufferedCandidates: batch.bufferedCandidates,
                seenFileTitles: batch.seenFileTitles,
              })
            : null;
          return json({
            candidates: batch.candidates,
            nextBatchToken,
            hasMoreEligibleCandidates: batch.hasMoreEligibleCandidates,
            reachedEnd: batch.reachedEnd,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "照片搜尋暫時無法使用。";
          const status = message.includes("忙碌") ? 429 : 502;
          return json({ error: message }, status);
        }
      }
      const offset = body.offset === undefined ? 0 : body.offset;
      if (!Number.isInteger(offset) || Number(offset) < 0 || Number(offset) > 10_000) {
        return json({ error: "照片搜尋分頁資訊無效。" }, 400);
      }
      const params = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: body.query.trim(),
        gsrnamespace: "6",
        gsrlimit: String(COMMONS_BATCH_SIZE),
        prop: "imageinfo",
        iiprop: "url|mime|thumbmime|mediatype|size|sha1|timestamp|extmetadata",
        iiurlwidth: "640",
        iiextmetadatalanguage: "en",
        iiextmetadatafilter: "Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|Restrictions",
        format: "json",
        origin: "*",
      });
      if (Number(offset) > 0) {
        params.set("continue", "gsroffset||");
        params.set("gsroffset", String(offset));
      }
      const response = await fetch(`${COMMONS_API_URL}?${params}`, {
        headers: { "User-Agent": "Travel-Companion/3.9.0 (Wikimedia Commons photo selector)" },
        signal: AbortSignal.timeout(12_000),
      });
      if (response.status === 429) return json({ error: "照片來源目前忙碌，請稍後再試。" }, 429);
      if (!response.ok) return json({ error: "照片搜尋暫時無法使用。" }, 502);
      const payload = await response.json();
      const pages = isRecord(payload) && isRecord(payload.query) && isRecord(payload.query.pages)
        ? Object.values(payload.query.pages)
        : [];
      const candidates = pages.flatMap((page) => {
        const candidate = toCommonsPhotoCandidate(page);
        return candidate ? [candidate] : [];
      }).slice(0, COMMONS_BATCH_SIZE);
      const rawNextOffset = isRecord(payload) && isRecord(payload.continue)
        ? payload.continue.gsroffset
        : null;
      const parsedNextOffset = (typeof rawNextOffset === "number" || typeof rawNextOffset === "string") &&
          Number.isInteger(Number(rawNextOffset)) && Number(rawNextOffset) >= 0
        ? Number(rawNextOffset)
        : null;
      const nextOffset = parsedNextOffset ?? (candidates.length === COMMONS_BATCH_SIZE && Number(offset) < 10_000
        ? Number(offset) + COMMONS_BATCH_SIZE
        : null);
      return json({ candidates, nextOffset });
    }

    if (body.action === "commonsPhotoCategories") {
      if (typeof body.fileTitle !== "string" || !/^File:.{1,240}$/u.test(body.fileTitle.trim())) {
        return json({ error: "照片識別資訊無效。" }, 400);
      }
      const params = new URLSearchParams({
        action: "query", titles: body.fileTitle.trim(), prop: "categories|pageprops",
        cllimit: "max", clshow: "!hidden", format: "json", origin: "*",
      });
      const response = await fetch(`${COMMONS_API_URL}?${params}`, {
        headers: { "User-Agent": "Travel-Companion/3.9.12 (Wikimedia Commons category selector)" }, signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) return json({ error: "照片類別暫時無法使用。" }, 502);
      const payload = await response.json();
      const pages = isRecord(payload) && isRecord(payload.query) && isRecord(payload.query.pages)
        ? Object.values(payload.query.pages) : [];
      const categories = pages.flatMap((page) => isRecord(page) && Array.isArray(page.categories)
        ? page.categories.flatMap((category) => isRecord(category) && typeof category.title === "string" && category.title.startsWith("Category:")
          ? [{ name: category.title.slice("Category:".length) }] : []) : []);
      const visibleCategories = categories.slice(0, 80);
      const chineseLabels = await getCategoryChineseLabels(
        clients.admin,
        clients.userId,
        visibleCategories.map((category) => category.name),
      );
      return json({
        categories: visibleCategories.map((category) => {
          const translated = chineseLabels.get(category.name);
          return {
            ...category,
            canonicalName: category.name,
            chineseLabel: translated?.label,
            displayChineseLabel: translated?.label,
            translationSource: translated?.source,
            translationStatus: translated ? "ready" : "unavailable",
          };
        }),
      });
    }

    if (body.action === "commonsCategoryPhotos") {
      if (typeof body.category !== "string" || body.category.trim().length < 1 || body.category.trim().length > 240) {
        return json({ error: "照片類別資訊無效。" }, 400);
      }
      const category = body.category.trim().replace(/^Category:/i, "");
      if (body.batchContractVersion === 2) {
        const batchToken = typeof body.batchToken === "string" ? body.batchToken : undefined;
        const session = batchToken
          ? await consumeCommonsBatchSession<CommonsPhotoCandidateRecord>(clients.admin, {
              token: batchToken,
              userId: clients.userId,
              tripId: body.tripId,
              sourceKind: "category",
              sourceKey: category,
            })
          : null;
        if (batchToken && !session) {
          return json({ error: "照片搜尋 session 已失效，請重新進入此類別。", state: "session-expired" }, 400);
        }
        if (!batchToken) {
          await clients.admin.rpc("tc_cleanup_v3913_commons_ephemeral");
        }
        const rawCursor = session
          ? (typeof session.rawCursor === "string" ? session.rawCursor : null)
          : "";
        try {
          const batch = await buildCommonsEligibleBatch({
            bufferedCandidates: session?.bufferedCandidates ?? [],
            seenFileTitles: session?.seenFileTitles ?? [],
            rawCursor,
            fetchRawPage: (cursor) => fetchCommonsCategoryRawPage(category, cursor || null),
          });
          const nextBatchToken = batch.hasMoreEligibleCandidates
            ? await createCommonsBatchSession(clients.admin, {
                userId: clients.userId,
                tripId: body.tripId,
                sourceKind: "category",
                sourceKey: category,
                rawCursor: batch.nextRawCursor,
                bufferedCandidates: batch.bufferedCandidates,
                seenFileTitles: batch.seenFileTitles,
              })
            : null;
          return json({
            candidates: batch.candidates,
            nextBatchToken,
            hasMoreEligibleCandidates: batch.hasMoreEligibleCandidates,
            reachedEnd: batch.reachedEnd,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "類別照片暫時無法使用。";
          const status = message.includes("忙碌") ? 429 : 502;
          return json({ error: message }, status);
        }
      }
      const continuation = typeof body.continuation === "string" && body.continuation.length <= 500
        ? body.continuation : undefined;
      const params = new URLSearchParams({
        action: "query", list: "categorymembers", cmtitle: `Category:${body.category.trim().replace(/^Category:/i, "")}`,
        cmtype: "file", cmlimit: String(COMMONS_BATCH_SIZE), format: "json", origin: "*",
      });
      if (continuation) params.set("cmcontinue", continuation);
      const response = await fetch(`${COMMONS_API_URL}?${params}`, {
        headers: { "User-Agent": "Travel-Companion/3.9.12 (Wikimedia Commons category selector)" }, signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) return json({ error: "類別照片暫時無法使用。" }, 502);
      const payload = await response.json();
      const members = isRecord(payload) && isRecord(payload.query) && Array.isArray(payload.query.categorymembers)
        ? payload.query.categorymembers : [];
      const titles = members.flatMap((member) => isRecord(member) && typeof member.title === "string" && member.title.startsWith("File:")
        ? [member.title] : []);
      const candidates = await getCommonsImageInfo(titles);
      const rawContinuation = isRecord(payload) && isRecord(payload.continue) ? payload.continue.cmcontinue : null;
      return json({ candidates, continuation: typeof rawContinuation === "string" ? rawContinuation : null });
    }

    if (body.action === "commonsPrecisionSearch") return json({ error: "精準自動篩選已停用，請使用三階段照片流程。" }, 410);
    /* 已由 V3.9.12 三階段流程取代的精準搜尋實作：
    if (body.action === "commonsPrecisionSearch") {
      if (typeof body.query !== "string" || body.query.trim().length < 2 || body.query.trim().length > 120) {
        return json({ error: "請輸入 2 至 120 個字的照片搜尋詞。" }, 400);
      }
      const language = typeof body.language === "string" && /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(body.language.trim())
        ? body.language.trim()
        : "zh-Hant";
      const query = body.query.normalize("NFKC").replace(/\s+/g, " ").trim();
      const regressionFixture = isLoopbackSupabaseRuntime(Deno.env.get("SUPABASE_URL") ?? "")
        ? getCommonsPrecisionRegressionFixture(
          request.headers.get(COMMONS_PRECISION_REGRESSION_FIXTURE_HEADER),
        )
        : null;
      if (regressionFixture) return json(regressionFixture);
      const queryHash = await sha256(query);
      const scopedQueryHash = queryHash;
      const adoptedQueryHash = await hashAdoptedCommonsQuery(query);
      const nextPageToken = typeof body.nextPageToken === "string" ? body.nextPageToken : undefined;
      if (body.nextPageToken !== undefined && (!nextPageToken || nextPageToken.length > 4096)) {
        return json({ error: "照片搜尋 session 已失效，請重新搜尋。", state: "session-expired" }, 400);
      }
      const candidateKey = createCommonsPrecisionCandidateCacheKey({ queryHash: scopedQueryHash, language });
      const noSuitableKey = createCommonsPrecisionNoSuitableCacheKey({ queryHash: scopedQueryHash, language });
      const lockKey = `lock:commons-precision-v2:${await sha256(`${scopedQueryHash}:${language.toLowerCase()}`)}`;
      const startedAtMs = Date.now();
      const cached = nextPageToken ? null : await readCommonsPrecisionCache<CommonsPrecisionPublicResponse>(clients.admin, candidateKey, "candidate-results");
      if (cached) {
        await recordCommonsPrecisionUsage(clients.admin, getCommonsPrecisionTaipeiDateKey(Date.now()), createCommonsPrecisionUsageDelta({
          state: "results", upstreamRequests: 0, durationMs: Math.min(20_000, Date.now() - startedAtMs), candidateCacheHit: true,
        }));
        return json(cached);
      }
      const cachedEmpty = nextPageToken ? null : await readCommonsPrecisionCache<CommonsPrecisionPublicResponse>(clients.admin, noSuitableKey, "no-suitable-image");
      if (cachedEmpty) {
        await recordCommonsPrecisionUsage(clients.admin, getCommonsPrecisionTaipeiDateKey(Date.now()), createCommonsPrecisionUsageDelta({
          state: "no-suitable-image", upstreamRequests: 0, durationMs: Math.min(20_000, Date.now() - startedAtMs), noSuitableCacheHit: true,
        }));
        return json(cachedEmpty);
      }
      if (!await acquireCommonsPrecisionOperationLock(clients.admin, lockKey)) {
        return json({ error: "精準照片搜尋正在處理中，請稍後由管理者重新操作。", state: "in-progress" }, 409);
      }
      try {
        const contactUrl = requiredEnv("WIKIMEDIA_CONTACT_URL");
        const tokenSecret = requiredEnv("COMMONS_PRECISION_TOKEN_SECRET");
        const tokenKey = await importCommonsPrecisionTokenKey(new TextEncoder().encode(tokenSecret));
        const transport = {
          request: async (plan) => {
            const token = crypto.randomUUID();
            if (!await acquireCommonsPrecisionUpstreamLock(clients.admin, token)) return { state: "in-progress" };
            try {
              if (!await claimCommonsPrecisionUpstreamSlot(clients.admin)) return { state: "project-quota-reached" };
              return await executeCommonsPrecisionRequest(plan, contactUrl);
            } finally {
              await releaseCommonsPrecisionUpstreamLock(clients.admin, token);
            }
          },
        };
        let result;
        if (nextPageToken) {
          const opened = await openCommonsPrecisionNextPageToken(nextPageToken, tokenKey, { nowMs: Date.now(), adoptedQueryHash });
          if (opened.status !== "valid") return json({ error: "照片搜尋 session 已失效，請重新搜尋。", state: "session-expired" }, 400);
          const entityEvidence = opened.session.qid
            ? await readCommonsPrecisionCache<WikidataEntityEvidence>(clients.admin, createCommonsPrecisionEntityCacheKey(opened.session.qid), "entity-evidence")
            : undefined;
          if (opened.session.qid && !entityEvidence) return json({ error: "照片搜尋 session 已失效，請重新搜尋。", state: "session-expired" }, 400);
          result = await runCommonsPrecisionContinuationEngine({
            query,
            entityEvidence,
            tier: opened.session.tier,
            layer: opened.session.layer,
            continuation: opened.session.continuation,
            seenPageIds: opened.session.seenPageIds,
            initialRequestCount: opened.session.requestCount,
            initialDurationMs: opened.session.durationMs,
          }, transport);
        } else {
          result = await runCommonsPrecisionEngine({ query, language }, transport);
          if (result.entityEvidence) {
            await writeCommonsPrecisionCache(clients.admin, {
              key: createCommonsPrecisionEntityCacheKey(result.entityEvidence.qid), kind: "entity-evidence", payload: result.entityEvidence,
              expiresAt: new Date(Date.now() + COMMONS_PRECISION_ENTITY_CACHE_TTL_MS),
            });
          }
        }
        const hasSessionBudget = result.sessionRequestCount < COMMONS_PRECISION_MAX_REQUESTS &&
          result.sessionDurationMs < COMMONS_PRECISION_MAX_DURATION_MS &&
          result.seenPageIds.length < COMMONS_PRECISION_MAX_INSPECTED;
        const sealedNextPageToken = hasSessionBudget && result.response.state === "results" &&
          result.response.candidates.length === 6 && result.continuation
          ? await sealCommonsPrecisionNextPageToken({
              ...(result.qid ? { qid: result.qid } : {}),
              tier: result.continuation.tier,
              adoptedQueryHash,
              layer: result.continuation.layer,
              continuation: result.continuation.value,
              seenPageIds: result.seenPageIds,
              requestCount: result.sessionRequestCount,
              durationMs: result.sessionDurationMs,
            }, tokenKey, Date.now())
          : undefined;
        const response = projectCommonsPrecisionResponse({
          ...result.response,
          nextPageToken: sealedNextPageToken,
        });
        if (!nextPageToken && !response.nextPageToken && response.state === "results") {
          await writeCommonsPrecisionCache(clients.admin, {
            key: candidateKey, kind: "candidate-results", payload: response,
            expiresAt: new Date(Date.now() + COMMONS_PRECISION_CANDIDATE_CACHE_TTL_MS),
          });
        } else if (!nextPageToken && response.state === "no-suitable-image" && !response.nextPageToken) {
          await writeCommonsPrecisionCache(clients.admin, {
            key: noSuitableKey, kind: "no-suitable-image", payload: response,
            expiresAt: new Date(Date.now() + COMMONS_PRECISION_CANDIDATE_CACHE_TTL_MS),
          });
        }
        await recordCommonsPrecisionUsage(clients.admin, getCommonsPrecisionTaipeiDateKey(Date.now()), createCommonsPrecisionUsageDelta({
          state: response.state,
          upstreamRequests: result.requestCount,
          durationMs: result.durationMs,
          allCandidatesRejected: result.allCandidatesRejected,
          upstreamStatus: result.upstreamStatus,
        }));
        if (response.state === "in-progress") return json({ error: "精準照片搜尋正在處理中，請稍後由管理者重新操作。", state: response.state }, 409);
        return json(response);
      } finally {
        await releaseCommonsPrecisionOperationLock(clients.admin, lockKey);
      }
    }

    */
    if (body.action !== "routeEstimate" || !isPlace(body.origin) || !isPlace(body.destination) ||
      !["drive", "walk", "transit"].includes(String(body.mode))) {
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        resultPresent: false,
        resultKind: "route_request_invalid",
      });
      return json({ error: "路線查詢資料格式不正確。", resultKind: "route_request_invalid" }, 400);
    }
    if (getPlaceKey(body.origin) === getPlaceKey(body.destination)) {
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        resultPresent: false,
        resultKind: "route_request_invalid",
      });
      return json({ error: "起點與終點不可為同一地點。", resultKind: "route_request_invalid" }, 400);
    }

    const mode = String(body.mode);
    if (diagnosticCorrelationId) console.info(JSON.stringify({ event: "diagnostic_route_estimate_started", schemaVersion: 2, domain: "route", correlationId: diagnosticCorrelationId, edgeRequestId: diagnosticEdgeRequestId, mode }));
    let providerAttemptIndex = 0;
    let lastProviderResultKind: RouteProviderResultKind | null = null;
    const diagnosticContext = {
      ...(diagnosticCorrelationId ? {
        correlationId: diagnosticCorrelationId,
        edgeRequestId: diagnosticEdgeRequestId ?? undefined,
      } : {}),
      nextAttempt: () => ++providerAttemptIndex,
      onResultKind: (resultKind: RouteProviderResultKind) => { lastProviderResultKind = resultKind; },
    };
    let apiKey: string;
    try {
      apiKey = requiredEnv("GOOGLE_MAPS_API_KEY");
    } catch {
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        resultPresent: false,
        resultKind: "provider_auth_or_quota",
      });
      return json({ error: "地圖服務目前無法提供路線估算。", resultKind: "provider_auth_or_quota" }, 503);
    }
    if (body.departureTime !== undefined && body.departureTime !== "" &&
      !isValidTime(body.departureTime)) {
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        resultPresent: false,
        resultKind: "route_request_invalid",
      });
      return json({ error: "出發時間格式不正確。", resultKind: "route_request_invalid" }, 400);
    }
    const departureTime = isValidTime(body.departureTime) ? body.departureTime : "12:00";
    const tripDepartureDate = isValidIsoDate(body.tripDepartureDate) ? body.tripDepartureDate : "";
    const activeDay = body.activeDay;
    if (!tripDepartureDate || typeof activeDay !== "number" ||
      !Number.isInteger(activeDay) || activeDay < 1 || activeDay > 366) {
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        resultPresent: false,
        resultKind: "route_request_invalid",
      });
      return json({ error: "旅程日期格式不正確。", resultKind: "route_request_invalid" }, 400);
    }
    const itineraryDate = new Date(`${tripDepartureDate}T00:00:00Z`);
    itineraryDate.setUTCDate(itineraryDate.getUTCDate() + activeDay - 1);
    const departureBucket = mode === "transit"
      ? `${itineraryDate.getUTCDay()}:${departureTime}`
      : null;
    const originKey = getPlaceKey(body.origin);
    const destinationKey = getPlaceKey(body.destination);
    const cacheKey = await sha256([body.tripId, originKey, destinationKey, mode, departureBucket ?? ""].join("|"));

    await clients.admin
      .from("route_estimate_cache")
      .delete()
      .eq("trip_id", body.tripId)
      .lte("expires_at", new Date().toISOString());

    const cacheLookupStartedAt = Date.now();
    const { data: cached } = await clients.admin
      .from("route_estimate_cache")
      .select("duration_seconds, distance_meters, transit_daytime_fallback, transit_vehicle, expires_at")
      .eq("cache_key", cacheKey)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "cache_lookup", {
      cacheHit: Boolean(cached),
      cacheRowPresent: Boolean(cached),
      durationMs: Date.now() - cacheLookupStartedAt,
    });
    if (cached) {
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        cacheHit: true,
        resultPresent: true,
        resultKind: "route_found",
      });
      return json({
        durationSeconds: cached.duration_seconds,
        distanceMeters: cached.distance_meters,
        transitDaytimeFallback: cached.transit_daytime_fallback,
        transitVehicle: cached.transit_vehicle ?? undefined,
        cached: true,
        expiresAt: cached.expires_at,
      });
    }

    const reservationOwner = crypto.randomUUID();
    const reservationTtlSeconds = 90;
    const waitDeadline = Date.now() + 30_000;
    let ownsReservation = false;
    let reservationAttempt = 0;

    try {
      while (Date.now() < waitDeadline) {
        reservationAttempt += 1;
        const { data: currentCache, error: cacheReadError } = await clients.admin
          .from("route_estimate_cache")
          .select("duration_seconds, distance_meters, transit_daytime_fallback, transit_vehicle, expires_at")
          .eq("cache_key", cacheKey)
          .gt("expires_at", new Date().toISOString())
          .maybeSingle();
        if (cacheReadError) throw cacheReadError;
        if (currentCache) {
          recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "cache_lookup", {
            cacheHit: true,
            cacheRowPresent: true,
          });
          recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
            cacheHit: true,
            resultPresent: true,
            resultKind: "route_found",
          });
          return json({
            durationSeconds: currentCache.duration_seconds,
            distanceMeters: currentCache.distance_meters,
            transitDaytimeFallback: currentCache.transit_daytime_fallback,
            transitVehicle: currentCache.transit_vehicle ?? undefined,
            cached: true,
            expiresAt: currentCache.expires_at,
          });
        }

        const { data: reservationClaimed, error: reservationError } = await clients.admin.rpc(
          "tc_claim_route_estimate_reservation",
          { p_cache_key: cacheKey, p_owner_token: reservationOwner, p_ttl_seconds: reservationTtlSeconds },
        );
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "reservation_claim", {
          reservationAcquired: Boolean(reservationClaimed),
          attemptIndex: reservationAttempt,
        });
        if (reservationError) throw reservationError;
        if (reservationClaimed) {
          ownsReservation = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }

      if (!ownsReservation) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "unknown",
        });
        return json({ error: "相同路線正在查詢，請稍後再試。", state: "in-progress" }, 409);
      }

      const routeTimeZone = mode === "transit"
        ? await resolvePlaceTimeZone(body.origin.placeId, apiKey)
        : null;
      if (mode === "transit" && !routeTimeZone) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "timezone_unavailable",
        });
        return json({ error: "無法確認路線所在地時區，暫時無法估算大眾運輸時間。", resultKind: "timezone_unavailable" }, 502);
      }
      if (mode === "transit" && routeTimeZone && isGoogleRoutesTransitUnsupportedTimeZone(routeTimeZone)) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "service_region_restricted",
        });
        return json({
          error: "Google Routes API 目前不支援日本的大眾運輸路線資料；仍可儲存交通方式，並使用 Google Maps 查看完整路線。",
          resultKind: "service_region_restricted",
        }, 422);
      }

      const { data: claimed, error: claimError } = await clients.admin.rpc(
        "tc_claim_route_query_slot",
        { maximum_requests: ROUTE_DAILY_LIMIT },
      );
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "query_slot", {
        querySlotGranted: Boolean(claimed),
      });
      if (claimError) throw claimError;
      if (!claimed) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "provider_auth_or_quota",
        });
        return json({ error: "今日路線查詢已達 100 次上限，請明日再試。", resultKind: "provider_auth_or_quota" }, 429);
      }

      let daytimeFallback = false;
      let referenceDeparture = mode === "transit"
        ? getReferenceDeparture(tripDepartureDate, activeDay, departureTime, false, routeTimeZone!)
        : undefined;
      if (diagnosticCorrelationId && mode === "transit") {
        console.info(JSON.stringify({
          event: "diagnostic_route_reference_departure",
          schemaVersion: 2,
          domain: "route",
          correlationId: diagnosticCorrelationId,
          edgeRequestId: diagnosticEdgeRequestId,
          tripDepartureDate,
          activeDay,
          requestedDepartureTime: departureTime,
          timeZone: routeTimeZone,
          attemptPurpose: "primary",
          providerDepartureTime: referenceDeparture ?? null,
        }));
      }
      let route: Record<string, unknown> | null = null;
      try {
        route = await requestRoute(apiKey, {
          origin: body.origin,
          destination: body.destination,
          mode,
          departureTime: referenceDeparture ?? undefined,
        }, { correlationId: diagnosticContext.correlationId, edgeRequestId: diagnosticContext.edgeRequestId, attemptIndex: diagnosticContext.nextAttempt(), attemptPurpose: "primary", onResultKind: diagnosticContext.onResultKind });
        if (route && mode === "transit" && !hasTransitSegment(route)) {
          route = null;
          lastProviderResultKind = "no_transit_segment";
        }
        const primaryResultKind = lastProviderResultKind as RouteProviderResultKind | null;
        if (!route && mode === "transit" && shouldUseTransitDaytimeFallback(primaryResultKind)) {
          daytimeFallback = true;
          referenceDeparture = getReferenceDeparture(tripDepartureDate, activeDay, departureTime, true, routeTimeZone!);
          if (diagnosticCorrelationId) {
            console.info(JSON.stringify({
              event: "diagnostic_route_reference_departure",
              schemaVersion: 2,
              domain: "route",
              correlationId: diagnosticCorrelationId,
              edgeRequestId: diagnosticEdgeRequestId,
              tripDepartureDate,
              activeDay,
              requestedDepartureTime: "12:00",
              timeZone: routeTimeZone,
              attemptPurpose: "daytime_fallback",
              providerDepartureTime: referenceDeparture ?? null,
            }));
          }
          route = await requestRoute(apiKey, {
            origin: body.origin,
            destination: body.destination,
            mode,
            departureTime: referenceDeparture ?? undefined,
          }, { correlationId: diagnosticContext.correlationId, edgeRequestId: diagnosticContext.edgeRequestId, attemptIndex: diagnosticContext.nextAttempt(), attemptPurpose: "daytime_fallback", onResultKind: diagnosticContext.onResultKind });
          if (route && mode === "transit" && !hasTransitSegment(route)) {
            route = null;
            lastProviderResultKind = "no_transit_segment";
          }
        }
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "ROUTE_PROVIDER_PARSE_FAILED") throw error;
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "provider_result", {
          resultPresent: false,
          resultKind: "parse_error",
        });
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "parse_error",
        });
        return json({ error: "路線服務回傳資料不完整。", resultKind: "parse_error" }, 502);
      }
      if (!route) {
        const resultKind = lastProviderResultKind ?? "provider_unavailable";
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "provider_result", {
          resultPresent: false,
          resultKind,
        });
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind,
        });
        return json({ error: "目前查不到可用的路線結果。", resultKind }, 502);
      }

      if (mode === "transit" && !hasTransitSegment(route)) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "provider_result", {
          resultPresent: false,
          resultKind: "no_transit_segment",
        });
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "no_transit_segment",
        });
        return json({ error: "目前沒有可用的大眾運輸路線。", resultKind: "no_transit_segment" }, 502);
      }

      const durationSeconds = parseDurationSeconds(route.duration);
      const distanceMeters = typeof route.distanceMeters === "number" ? Math.round(route.distanceMeters) : null;
      if (!durationSeconds || distanceMeters === null || distanceMeters < 0) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "provider_result", {
          resultPresent: false,
          resultKind: "malformed",
        });
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "malformed",
        });
        return json({ error: "路線服務回傳資料不完整。", resultKind: "malformed" }, 502);
      }
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "provider_result", {
        resultPresent: true,
        resultKind: "route_found",
      });
      const transitVehicle = mode === "transit" ? getTransitVehicle(route) : null;
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data: cacheStored, error: cacheError } = await clients.admin.rpc(
        "tc_store_route_estimate_if_owner",
        {
          p_cache_key: cacheKey,
          p_owner_token: reservationOwner,
          p_trip_id: body.tripId,
          p_travel_mode: mode,
          p_origin_key: originKey,
          p_destination_key: destinationKey,
          p_departure_bucket: departureBucket,
          p_duration_seconds: durationSeconds,
          p_distance_meters: distanceMeters,
          p_transit_daytime_fallback: daytimeFallback,
          p_transit_vehicle: transitVehicle,
          p_expires_at: expiresAt,
        },
      );
      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "cache_store", {
        storeSucceeded: !cacheError && cacheStored === true,
      });
      if (cacheError) throw cacheError;
      if (cacheStored !== true) {
        recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
          cacheHit: false,
          resultPresent: false,
          resultKind: "unknown",
        });
        return json({ error: "路線查詢處理時間過長，請重新查詢。", state: "reservation-expired", resultKind: "unknown" }, 409);
      }

      recordRouteDiagnosticStage(diagnosticCorrelationId, diagnosticEdgeRequestId, "response_emitted", {
        cacheHit: false,
        resultPresent: true,
        resultKind: "route_found",
      });
      return json({
        durationSeconds,
        distanceMeters,
        transitDaytimeFallback: daytimeFallback,
        transitVehicle: transitVehicle ?? undefined,
        cached: false,
        expiresAt,
      });
    } finally {
      if (ownsReservation) {
        const { error: releaseError } = await clients.admin.rpc(
          "tc_release_route_estimate_reservation",
          { p_cache_key: cacheKey, p_owner_token: reservationOwner },
        );
        if (releaseError) console.warn("Failed to release route estimate reservation", releaseError.message);
      }
    }
  } catch (error) {
    console.error("travel-route failed", error);
    return json({ error: "地圖服務暫時無法使用。", resultKind: "unknown" }, 500);
  }
});
