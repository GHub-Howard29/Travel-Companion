import type { ItineraryItem } from "../types";

export const normalizeManualMapCodeInput = (value: string): string =>
  value.replace(/[０-９＊]/g, character => {
    if (character === "＊") return "*";
    return String.fromCharCode(character.charCodeAt(0) - 0xfee0);
  });

export const validateManualMapCode = (value: string): string | null => {
  if (value === "") return null;
  const match = /^(\d{1,4}) (\d{3}) (\d{3})(?:\*([0-8]{1,2}))?$/.exec(value);
  if (!match) return "請依 Zone Block Unit 三組格式輸入，組間使用一個半形空格；HR 尾碼限 *0～*8、最多兩位。";
  const zone = Number(match[1]);
  const block = Number(match[2]);
  const unit = Number(match[3]);
  if (zone > 1170) return "Zone 必須介於 0～1170。";
  if (block > 899) return "Block 必須介於 000～899。";
  if (unit > 899) return "Unit 必須介於 000～899。";
  return null;
};

export const buildMapionMapCodeSearchUrl = (mapCode: string): string => {
  const url = new URL("https://www.mapion.co.jp/m2/15.00/35.681045/139.767058/0/0");
  url.searchParams.set("q", `mapcode: ${mapCode}`);
  return url.toString();
};

export const isManualMapCode = (item: Pick<ItineraryItem, "mapCode" | "mapCodeSource">): boolean =>
  item.mapCodeSource === "manual" && typeof item.mapCode === "string" && item.mapCode.length > 0;
