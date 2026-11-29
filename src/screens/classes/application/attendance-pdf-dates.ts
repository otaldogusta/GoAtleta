/** Civil dates only. Explicit sessions, including recorded off-schedule lessons, take precedence. */
export function attendancePdfDates(
  start: string, end: string, weekdays: readonly number[], paused: ReadonlySet<string>, extraDates: readonly string[],
) {
  const dates = new Set(extraDates.filter(date => date >= start && date <= end));
  const cursor = new Date(start + "T00:00:00Z");
  const last = Date.parse(end + "T00:00:00Z");
  if (weekdays.length) {
    while (cursor.getTime() <= last) {
      const date = cursor.toISOString().slice(0, 10);
      if (weekdays.includes(cursor.getUTCDay()) && !paused.has(date)) dates.add(date);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  return [...dates].sort();
}
