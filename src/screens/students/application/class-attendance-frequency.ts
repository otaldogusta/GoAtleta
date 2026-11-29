import type { AttendanceRecord } from "../../../core/models";

export type FrequencyRecord = Pick<AttendanceRecord, "id" | "studentId" | "classId" | "date" | "status" | "createdAt">;

export type StudentAttendanceFrequency = {
  group: "present" | "follow_up" | "no_records";
  presentCount: number;
  absentCount: number;
  consecutiveAbsences: number;
  lastPresentDate: string | null;
  latestDate: string | null;
  streakStartDate: string | null;
  detail: string;
};

export const EMPTY_ATTENDANCE_FREQUENCY: StudentAttendanceFrequency = {
  group: "no_records",
  presentCount: 0,
  absentCount: 0,
  consecutiveAbsences: 0,
  lastPresentDate: null,
  latestDate: null,
  streakStartDate: null,
  detail: "Sem chamada no período",
};

export function getAttendanceFrequencyPeriod(now = new Date()) {
  const dayKey = (offset: number) =>
    new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
      .toISOString().slice(0, 10);
  return { startIso: dayKey(-29), endIso: dayKey(1) };
}

function summarizeDays(days: Map<string, FrequencyRecord>): StudentAttendanceFrequency {
  const ordered = [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
  const presentDays = ordered.filter(record => record.status === "presente");
  const presentCount = presentDays.length;
  const absentCount = ordered.length - presentCount;
  const lastPresentDate = presentDays[0]?.date ?? null;
  const consecutiveAbsences = presentCount === 0
    ? absentCount
    : ordered.findIndex(record => record.status === "presente");
  const repeated = consecutiveAbsences >= 3;
  let detail = `${presentCount} ${presentCount === 1 ? "presença" : "presenças"} em ${ordered.length} ${ordered.length === 1 ? "chamada" : "chamadas"}`;
  if (repeated) detail = `${consecutiveAbsences} faltas seguidas`;
  else if (!presentCount) detail = absentCount === 1 ? "1 falta em 1 chamada" : `${absentCount} faltas em ${ordered.length} chamadas`;

  return {
    group: repeated || !presentCount ? "follow_up" : "present",
    presentCount, absentCount, consecutiveAbsences, lastPresentDate,
    latestDate: ordered[0].date,
    streakStartDate: consecutiveAbsences ? ordered[consecutiveAbsences - 1].date : null,
    detail,
  };
}

export function buildAttendanceFrequencyByClass(records: readonly FrequencyRecord[], now = new Date()) {
  const { startIso, endIso } = getAttendanceFrequencyPeriod(now);
  const byClass = new Map<string, Map<string, Map<string, FrequencyRecord>>>();
  for (const record of records) {
    if (!record.classId || !record.studentId || record.date < startIso || record.date >= endIso) continue;
    let students = byClass.get(record.classId);
    if (!students) byClass.set(record.classId, students = new Map());
    let days = students.get(record.studentId);
    if (!days) students.set(record.studentId, days = new Map());
    const previous = days.get(record.date);
    // Corrections for the same class, student and lesson date count only once.
    if (!previous || record.createdAt > previous.createdAt ||
        (record.createdAt === previous.createdAt && record.id > previous.id)) {
      days.set(record.date, record);
    }
  }
  const summaries = new Map<string, Map<string, StudentAttendanceFrequency>>();
  for (const [classId, students] of byClass) {
    summaries.set(classId, new Map([...students].map(([id, days]) => [id, summarizeDays(days)])));
  }
  return summaries;
}

export function deriveClassAttendanceFrequency(records: readonly FrequencyRecord[], classId: string, now = new Date()) {
  return buildAttendanceFrequencyByClass(records.filter(record => record.classId === classId), now)
    .get(classId) ?? new Map<string, StudentAttendanceFrequency>();
}
