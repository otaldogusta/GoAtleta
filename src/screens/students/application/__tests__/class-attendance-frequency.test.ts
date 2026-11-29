import {
  deriveClassAttendanceFrequency, EMPTY_ATTENDANCE_FREQUENCY, getAttendanceFrequencyPeriod,
  type FrequencyRecord,
} from "../class-attendance-frequency";

const now = new Date(2026, 0, 3, 12);
const record = (date: string, status: FrequencyRecord["status"], overrides: Partial<FrequencyRecord> = {}): FrequencyRecord => ({
  date, status, classId: "turma", studentId: "aluno", id: date, createdAt: date + "T12:00:00Z", ...overrides,
});
const frequency = (records: FrequencyRecord[]) =>
  deriveClassAttendanceFrequency(records, "turma", now).get("aluno") ?? EMPTY_ATTENDANCE_FREQUENCY;

test("uses today's civil date and the preceding 29 dates, including across year boundaries", () => {
  expect(getAttendanceFrequencyPeriod(now)).toEqual({ startIso: "2025-12-05", endIso: "2026-01-04" });
  expect(frequency([record("2025-12-04", "presente"), record("2026-01-04", "faltou")]).group).toBe("no_records");
  expect(frequency([record("2025-12-05", "presente"), record("2026-01-03", "faltou")])).toMatchObject({
    group: "present", presentCount: 1, absentCount: 1, lastPresentDate: "2025-12-05",
  });
});

test("counts only the latest revision of a class lesson and clears its alert on return", () => {
  const history = ["2025-12-12", "2025-12-19", "2025-12-26"].map(date => record(date, "faltou"));
  const correction = record("2025-12-26", "presente", { createdAt: "2025-12-26T13:00:00Z" });
  expect(frequency(history)).toMatchObject({ group: "follow_up", consecutiveAbsences: 3 });
  expect(frequency([correction, ...history])).toMatchObject({
    group: "present", presentCount: 1, absentCount: 2, consecutiveAbsences: 0, lastPresentDate: "2025-12-26",
  });
});

test("does not count unmarked lessons, other students or other classes", () => {
  const oneAbsence = record("2026-01-02", "faltou");
  expect(frequency([
    oneAbsence, record("2026-01-03", "presente", { classId: "outra" }),
    record("2026-01-03", "presente", { studentId: "outro" }),
  ])).toMatchObject({ group: "follow_up", absentCount: 1, presentCount: 0, detail: "1 falta em 1 chamada" });
  expect(frequency([])).toMatchObject({ group: "no_records", absentCount: 0, presentCount: 0 });
});
