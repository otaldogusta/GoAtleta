import { parseAttendanceSheetMetadata, attendanceSheetRosterFingerprint } from "../../../core/attendance-sheet";
import { monthlyAttendanceOrigin, parseMonthlyAttendanceMonth, parseMonthlyAttendanceOrganizationId, readMonthlyAttendanceClassId } from "./monthly-attendance-route";

export const attendancePhotoMaxDimension = 2400;

export type AttendancePhotoPixels = { width: number; height: number; data: Uint8ClampedArray };

export class AttendancePhotoError extends Error {}

export function readAttendancePhotoCode(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AttendancePhotoError("Use a foto da folha com o QR do Go Atleta.");
  }
  const classId = readMonthlyAttendanceClassId(url.pathname);
  const organizationId = parseMonthlyAttendanceOrganizationId(url.searchParams.get("organizationId"));
  const month = parseMonthlyAttendanceMonth(url.searchParams.get("month"));
  if (url.origin !== monthlyAttendanceOrigin || url.username || url.password || url.hash ||
      !classId || !organizationId || !month) {
    throw new AttendancePhotoError("O QR da foto não identifica uma folha de chamada do Go Atleta.");
  }
  const sheet = parseAttendanceSheetMetadata(url.searchParams.get("sheet") ?? "", month);
  if (!sheet) {
    throw new AttendancePhotoError("Para ler as marcações, gere uma nova folha em Exportar chamada → PDF com QR.");
  }
  return { classId, organizationId, month, ...sheet };
}

export type AttendancePhotoCode = ReturnType<typeof readAttendancePhotoCode>;

export function matchesAttendancePhotoRoster(code: AttendancePhotoCode, studentIds: readonly string[]) {
  return code.rosterCount === studentIds.length &&
    code.fingerprint === attendanceSheetRosterFingerprint(code.classId, code.organizationId, code.month, code.days, studentIds);
}

export function orderAttendancePhotoRoster<T extends { id: string; name: string }>(students: readonly T[]) {
  const keyed = students.map(student => ({
    student,
    name: student.name.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase(),
  }));
  return keyed.sort((left, right) => {
    if (left.name !== right.name) return left.name < right.name ? -1 : 1;
    return left.student.id < right.student.id ? -1 : left.student.id > right.student.id ? 1 : 0;
  }).map(({ student }) => student);
}

export function attendancePhotoSize(width: number, height: number) {
  const scale = Math.min(1, attendancePhotoMaxDimension / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
