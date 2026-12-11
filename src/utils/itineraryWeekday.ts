/** 依西曆日期顯示中文星期，與日本星期顯示偏好完全獨立。 */
export const getGregorianWeekdayLabel = (gregorianDate: string): string | null => {
  const match = gregorianDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) return null;

  return `星期${["日", "一", "二", "三", "四", "五", "六"][date.getDay()]}`;
};
