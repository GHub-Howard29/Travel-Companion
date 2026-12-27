import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const itinerary = read("src/components/ItineraryPage.tsx");
const editor = read("src/components/TripEditorModal.tsx");
const tripTypes = read("src/types/trip.ts");
const tripRepository = read("src/services/tripRepository.ts");
const dateUtils = read("src/utils/itineraryDate.ts");
const weekdayUtils = read("src/utils/itineraryWeekday.ts");

const manageButtonStart = itinerary.indexOf("{canManageItinerary && (", itinerary.indexOf("activeDayLunarDate &&"));
const manageButtonEnd = itinerary.indexOf("</button>", manageButtonStart);
assert.ok(manageButtonStart >= 0 && manageButtonEnd > manageButtonStart, "daily itinerary management entry should exist");
const manageButton = itinerary.slice(manageButtonStart, manageButtonEnd + "</button>".length);
assert.match(manageButton, /<button/);
assert.match(manageButton, /onClick=\{toggleManageMode\}/);
assert.match(manageButton, /\{isManageMode \? "退出" : "管理"\}/);
assert.doesNotMatch(manageButton, /disabled=\{!canManageItinerary/);

const toolbarStart = itinerary.indexOf('{(isManageMode || isTimeAdjustmentMode) && (');
const toolbarEnd = itinerary.indexOf('{!isSignedIn ?', toolbarStart);
assert.ok(toolbarStart >= 0 && toolbarEnd > toolbarStart, "daily itinerary management toolbar should exist");
const toolbar = itinerary.slice(toolbarStart, toolbarEnd);
const dayHeading = toolbar.indexOf("Day {activeDay} 行程管理");
const routeAction = toolbar.indexOf("重整路線");
const orderAction = toolbar.indexOf("調整順序");
const timeAction = toolbar.indexOf("調整時間");
const addAction = toolbar.indexOf("新增活動");
assert.ok(routeAction >= 0 && orderAction > routeAction && timeAction > orderAction && addAction > timeAction);
assert.ok(dayHeading > addAction, "Day heading must be shown below the four action buttons");
assert.match(toolbar, /flex flex-col gap-3/);
assert.match(toolbar, /flex flex-wrap justify-start gap-2/);

const footerStart = editor.indexOf('<div className="grid grid-cols-2 gap-2">');
const footerEnd = editor.indexOf('{mode === "edit" && onDelete', footerStart);
assert.ok(footerStart >= 0 && footerEnd > footerStart, "trip editor footer actions should exist");
const footer = editor.slice(footerStart, footerEnd);
assert.match(footer, /onClick=\{\(\) => \{\s*releaseFocusedControl\(\);\s*onClose\(\);\s*\}\}/);
assert.match(footer, /rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50/);
assert.match(footer, /<button\s+type="submit"/);
assert.match(footer, /儲存旅程/);

assert.match(tripTypes, /showJapaneseWeekday\?: boolean/);
assert.match(editor, /顯示農曆日期/);
assert.match(editor, /顯示日本星期表示/);
assert.match(editor, /const \[showLunarDate, setShowLunarDate\] = useState\(\s*mode === "create" \? false : tripDetail\?\.content\.showLunarDate !== false,\s*\);/);
assert.match(editor, /const \[showJapaneseWeekday, setShowJapaneseWeekday\] = useState\(\s*mode === "create" \? false : tripDetail\?\.content\.showJapaneseWeekday === true,\s*\);/);
assert.match(editor, /checked=\{showLunarDate\}/);
assert.match(editor, /checked=\{showJapaneseWeekday\}/);
assert.match(tripRepository, /showJapaneseWeekday: input\.showJapaneseWeekday/);
assert.match(dateUtils, /日.*月.*火.*水.*木.*金.*土/);
assert.match(weekdayUtils, /星期.*日.*一.*二.*三.*四.*五.*六/);
assert.match(weekdayUtils, /gregorianDate\.match\(\/\^\(\\d\{4\}\)-\(\\d\{2\}\)-\(\\d\{2\}\)\$\/\)/);
assert.match(weekdayUtils, /date\.getDate\(\) !== day/);
assert.match(dateUtils, /getItineraryDayDate\(gregorianDate, 1\) === null/);
assert.match(itinerary, /showJapaneseWeekday === true && dayDate/);
assert.match(itinerary, /activeDayWeekday = activeDayDate \? getGregorianWeekdayLabel\(activeDayDate\) : null/);
assert.match(itinerary, /<h2 className="truncate text-lg font-bold text-slate-900">\s*\{activeDayDate &&/);
const activeHeadingStart = itinerary.indexOf('<h2 className="truncate text-lg font-bold text-slate-900">', itinerary.indexOf("activeDayWeekday ="));
const activeHeadingEnd = itinerary.indexOf("</h2>", activeHeadingStart);
const activeHeading = itinerary.slice(activeHeadingStart, activeHeadingEnd);
assert.ok(activeHeadingStart >= 0 && activeHeadingEnd > activeHeadingStart);
assert.doesNotMatch(activeHeading, /D\\{activeDay\\}/, "day heading should not repeat Dx after the D1-D7 tabs");
assert.match(editor, /<details className="rounded-lg border border-slate-200 px-3 py-2.5">[\s\S]*?<summary className="cursor-pointer list-none text-sm font-bold text-slate-700">其他設定<\/summary>[\s\S]*?顯示農曆日期[\s\S]*?顯示日本星期表示[\s\S]*?公開行程/);
assert.doesNotMatch(itinerary, /activeDayJapaneseWeekday/);

const placeFieldValueIndex = itinerary.indexOf("value={placeInputDraft}");
const placeFieldStart = itinerary.lastIndexOf("<input", placeFieldValueIndex);
const placeFieldEnd = itinerary.indexOf('className="mt-1 flex min-h-8 items-center justify-between gap-2"', placeFieldStart);
assert.ok(placeFieldStart >= 0 && placeFieldEnd > placeFieldStart, "place search input controls should exist");
const placeField = itinerary.slice(placeFieldStart, placeFieldEnd);
assert.ok(!placeField.includes("onFocus="), "activity title must not automatically populate the place query on focus");
assert.ok(itinerary.includes("帶入活動標題"));
assert.ok(itinerary.includes("onClick={() => setPlaceInputDraft(draft.title.trim())}"));
assert.ok(itinerary.includes("disabled={!draft.title.trim()}"));
assert.ok(itinerary.includes("onClick={openPlaceSearch}"), "title fill must remain separate from place search/confirmation");
const placeHelperBlock = itinerary.slice(placeFieldEnd, itinerary.indexOf("{isConfirmedPlace(draft.place)", placeFieldEnd) + 500);
assert.match(placeHelperBlock, /flex min-h-8 items-center justify-between gap-2/);
assert.ok(placeHelperBlock.includes("可輸入地點並確認"));
const placeSearchSectionEnd = itinerary.indexOf("</section>\n        )}", placeFieldEnd);
const weatherToggleStart = itinerary.indexOf('className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600"', placeFieldEnd);
assert.ok(placeSearchSectionEnd >= 0 && weatherToggleStart > placeSearchSectionEnd,
  "show-weather checkbox must appear below the confirmed place selection panel");

const weatherReminderStart = itinerary.indexOf("{reminders.length > 0 && (");
const weatherReminderEnd = itinerary.indexOf("{(() => {", weatherReminderStart);
const weatherReminderBlock = itinerary.slice(weatherReminderStart, weatherReminderEnd);
assert.ok(weatherReminderStart >= 0 && weatherReminderEnd > weatherReminderStart);
assert.match(weatherReminderBlock, /<div className="w-full font-medium text-amber-800">/);
assert.match(weatherReminderBlock, /<details>\s*<summary className="cursor-pointer">還有多項提醒/);
assert.doesNotMatch(weatherReminderBlock, /<div className="mt-1 w-full|<details className="mt-1"/);

const weatherSourceRowStart = itinerary.indexOf("const weathernewsUrl = getWeathernewsForecastUrl(weather);");
const weatherSourceIndex = itinerary.indexOf('data-weather-source-disclosure', weatherSourceRowStart);
const weatherLinkIndex = itinerary.indexOf("Weathernews 預報", weatherSourceIndex);
assert.ok(weatherSourceRowStart >= 0 && weatherSourceIndex > weatherSourceRowStart && weatherLinkIndex > weatherSourceIndex,
  "Weathernews link should be placed beside the data source disclosure");
const weatherSourceRow = itinerary.slice(weatherSourceRowStart, itinerary.indexOf("})()}", weatherLinkIndex));
assert.ok(weatherSourceRow.includes('className="flex items-center gap-3"') && weatherSourceRow.includes("if (!forecast && !weathernewsUrl) return null;"),
  "Weathernews link should share a row with the source disclosure while remaining available when forecast data is absent");

console.log("UI-02 itinerary controls and Japanese weekday regression checks passed.");
