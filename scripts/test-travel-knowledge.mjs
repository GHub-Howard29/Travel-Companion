import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [
  app,
  itinerary,
  otherInfo,
  sidebar,
  registry,
  globalPage,
  globalService,
  globalTypes,
  migration,
  collapse,
  lifecycle,
] = await Promise.all([
  read("../src/App.tsx"),
  read("../src/components/ItineraryPage.tsx"),
  read("../src/components/OtherInfoPage.tsx"),
  read("../src/components/layout/AppSidebar.tsx"),
  read("../src/utils/travelToolRegistry.ts"),
  read("../src/components/TravelKnowledgePage.tsx"),
  read("../src/services/travelKnowledgeCloudService.ts"),
  read("../src/types/travelKnowledge.ts"),
  read("../supabase/migrations/20261230210000_global_travel_knowledge.sql"),
  read("../src/components/CollapsibleContent.tsx"),
  read("../src/utils/tripCoverLifecycle.ts"),
]);

assert.match(lifecycle, /export const getDaysUntilTripDeparture/);
assert.match(itinerary, /getDaysUntilTripDeparture\(trip\.departureDate, taipeiToday\) > 0/);
assert.match(itinerary, /getMillisecondsUntilNextTaipeiDay/);

assert.match(collapse, /line-clamp-3/);
assert.match(collapse, /scrollHeight > content\.clientHeight/);
assert.match(itinerary, /<CollapsibleContent/);
assert.match(otherInfo, /<CollapsibleContent/);
assert.match(otherInfo, /renderContentWithLinks\(item\.content\)/);

assert.match(registry, /TRAVEL_KNOWLEDGE_SCREEN_ID = "travel_knowledge"/);
assert.match(registry, /item\.type === "exchangeRate"/);
assert.match(registry, /TRAVEL_KNOWLEDGE_SIDEBAR_ITEM/);
assert.match(sidebar, /case "travelKnowledge":/);
assert.match(app, /currentScreenType === "travelKnowledge"/);
assert.match(app, /canManage=\{adminProfile\?\.role === ROLE\.SUPER_ADMIN\}/);
assert.match(app, /if \(currentScreenType === "travelKnowledge"\) return/);

assert.doesNotMatch(migration, /trip_id/i);
assert.doesNotMatch(globalTypes, /tripId|trip_id/);
assert.doesNotMatch(globalService, /tripId|trip_id/);
assert.match(migration, /alter table public\.travel_knowledge_folders enable row level security/i);
assert.match(migration, /alter table public\.travel_knowledge_items enable row level security/i);
assert.equal((migration.match(/public\.tc_is_super_admin\(\)/g) ?? []).length, 8);
assert.match(globalPage, /if \(!canManage \|\| !isOnline \|\| isSaving\) return/);
assert.match(globalPage, /{canManage &&/);
assert.match(globalPage, /<CollapsibleContent/);

console.log("Countdown, shared three-line card collapse, global travel knowledge and super-admin-only RLS contracts passed.");
