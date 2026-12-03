export const attendanceSheetPageSize = { width: 842, height: 595 };
export const attendanceSheetRowsPerPage = 30;
export const attendanceSheetQrBox = { x: 747, y: 21, size: 70, quietZone: 4 };
export const attendanceSheetGrid = { left: 17, top: 132, width: 808, rowHeight: 13.55 };

export const attendanceSheetTargets = [
  { x: 21, y: 123 }, { x: 821, y: 123 }, { x: 821, y: 558 }, { x: 21, y: 558 },
] as const;
const targetLayers = [
  { size: 8, fill: "#000" }, { size: 5.6, fill: "#fff" }, { size: 3.2, fill: "#000" },
] as const;

const pageTagBits = 11;
const maxPagesWithTag = 2 ** pageTagBits;
const pageTagSize = 4.2;

export const attendanceSheetPageTagColumns = Array.from({ length: pageTagBits + 3 }, (_, index) => ({
  x: 748 + index * 5,
  top: 96,
  bottom: 102,
  size: pageTagSize,
}));

export function attendanceSheetRegistrationMarks(pageIndex: number, hasPageTag: boolean) {
  const targets = attendanceSheetTargets.flatMap(({ x, y }) => targetLayers.map(({ size, fill }) => ({
    x: x - size / 2, y: y - size / 2, size, fill,
  })));
  if (!hasPageTag) return targets;
  const bits = Array.from({ length: pageTagBits }, (_, index) => (pageIndex >> (pageTagBits - index - 1)) & 1);
  const parity = bits.reduce<number>((sum, bit) => sum ^ bit, 0);
  const tag = [1, ...bits, parity, 0];
  return [...targets, ...attendanceSheetPageTagColumns.flatMap(({ x, top, bottom, size }, index) => [
    { x, y: top, size, fill: tag[index] ? "#000" as const : "#fff" as const },
    { x, y: bottom, size, fill: tag[index] ? "#fff" as const : "#000" as const },
  ])];
}

export function decodeAttendanceSheetPageTag(tag: readonly (0 | 1)[]): number | null {
  if (tag.length !== attendanceSheetPageTagColumns.length || tag[0] !== 1 || tag.at(-1) !== 0) return null;
  const bits = tag.slice(1, -2);
  const parity = bits.reduce<number>((sum, bit) => sum ^ bit, 0);
  return parity === tag.at(-2) ? bits.reduce<number>((value, bit) => value * 2 + bit, 0) : null;
}

export function attendanceSheetColumnWidths(dayCount: number) {
  const daysWidth = dayCount ? Math.max(24.4, dayCount * 1.8) : 0;
  const nameWidth = daysWidth > 35 ? 27 : 35;
  return [2.8, nameWidth, ...Array.from({ length: dayCount }, () => daysWidth / dayCount),
    100 - 2.8 - nameWidth - daysWidth];
}

function attendanceSheetTotalRows(rosterCount: number) {
  return Math.max(29, rosterCount + 2);
}

export function attendanceSheetPageCount(rosterCount: number) {
  return Math.ceil(attendanceSheetTotalRows(rosterCount) / attendanceSheetRowsPerPage);
}

export function attendanceSheetPageRowCount(rosterCount: number, pageIndex: number) {
  return Math.max(0, Math.min(attendanceSheetRowsPerPage, attendanceSheetTotalRows(rosterCount) - pageIndex * attendanceSheetRowsPerPage));
}

export type AttendanceSheetMetadata = {
  version: 1 | 2;
  days: number[];
  rosterCount: number;
  fingerprint: string;
};

export function attendanceSheetRosterFingerprint(
  classId: string,
  organizationId: string,
  month: string,
  days: readonly number[],
  studentIds: readonly string[],
) {
  const payload = JSON.stringify([classId, organizationId, month, days, studentIds]);
  let hash = 2166136261;
  for (let index = 0; index < payload.length; index++) {
    hash = Math.imul(hash ^ payload.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildAttendanceSheetMetadata(
  classId: string,
  organizationId: string,
  month: string,
  days: readonly number[],
  studentIds: readonly string[],
) {
  const pageCount = attendanceSheetPageCount(studentIds.length);
  if (!days.length || !studentIds.length || pageCount > maxPagesWithTag) return null;
  const version = pageCount === 1 ? 1 : 2;
  const printedDays = days.map(day => String(day).padStart(2, "0")).join("");
  return `v${version}.${printedDays}.${studentIds.length}.${attendanceSheetRosterFingerprint(classId, organizationId, month, days, studentIds)}`;
}

export function parseAttendanceSheetMetadata(value: string, month: string): AttendanceSheetMetadata | null {
  const match = /^v([12])\.((?:\d{2}){1,31})\.([1-9]\d{0,4})\.([a-f0-9]{8})$/.exec(value);
  if (!match) return null;
  const version = match[1] === "1" ? 1 : 2;
  const days = match[2].match(/\d{2}/g)!.map(Number);
  const rosterCount = Number(match[3]);
  const [year, monthNumber] = month.split("-").map(Number);
  const monthLength = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const pageCount = attendanceSheetPageCount(rosterCount);
  if (!Number.isFinite(monthLength) ||
      (version === 1 ? rosterCount > attendanceSheetRowsPerPage : pageCount < 2 || pageCount > maxPagesWithTag) ||
      days.some((day, index) => day < 1 || day > monthLength || (index > 0 && day <= days[index - 1]))) return null;
  return { version, days, rosterCount, fingerprint: match[4] };
}
