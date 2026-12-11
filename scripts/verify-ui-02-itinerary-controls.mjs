import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const itinerary = read("src/components/ItineraryPage.tsx");
const editor = read("src/components/TripEditorModal.tsx");
const tripTypes = read("src/types/trip.ts");
const tripRepository = read("src/services/tripRepository.ts");
const dateUtils = read("src/utils/itineraryDate.ts");
const weekdayUtils = read("src/utils/itineraryWeekday.ts");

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

console.log("UI-02 itinerary controls and Japanese weekday regression checks passed.");
