import type { RosterMonthEntry } from "../../../core/periodization";
import { attendancePdfDates } from "./attendance-pdf-dates";
import { toLocalDateKey } from "./class-session-coverage";

export function rosterMonthBounds(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    first: month + "-01",
    last: toLocalDateKey(new Date(year, monthNumber, 0)),
    next: toLocalDateKey(new Date(year, monthNumber, 1)),
  };
}

export function rosterPdfMonthEntries(
  month: string,
  weekdays: readonly number[],
  calendar: { paused: ReadonlyMap<string, string>; makeupDates: readonly string[] },
  recordedDates: readonly string[] = [],
): RosterMonthEntry[] {
  const { first, last } = rosterMonthBounds(month);
  const extras = [...calendar.makeupDates.filter(date => !calendar.paused.has(date)), ...recordedDates];
  return attendancePdfDates(first, last, weekdays, new Set(calendar.paused.keys()), extras)
    .map(dateKey => {
      const date = new Date(dateKey + "T12:00:00");
      return { day: date.getDate(), weekday: date.getDay(), dateKey };
    });
}

export function resolveMonthlyAttendanceEntryDate(
  month: string,
  weekdays: readonly number[],
  calendar: { paused: ReadonlyMap<string, string>; makeupDates: readonly string[] },
  recordedDates: readonly string[],
  today: string,
) {
  const dates = rosterPdfMonthEntries(month, weekdays, calendar, recordedDates)
    .map(entry => entry.dateKey)
    .filter(date => !calendar.paused.has(date));
  return dates.findLast(date => date <= today) ?? dates[0] ?? null;
}

export function rosterPdfAttendance(days: readonly number[], marks?: Record<number, "P" | "F">) {
  const attendance: Record<number, "P" | "F" | "-"> = {};
  let total = 0;
  for (const day of days) {
    attendance[day] = marks?.[day] ?? "-";
    if (attendance[day] === "P") total++;
  }
  return { attendance, total };
}
