import { attendanceSheetPageCount } from "../../../core/attendance-sheet";
import { AttendancePhotoError } from "./attendance-photo";
import type { readAttendancePhoto } from "./read-attendance-photo";

export const attendancePdfMaxBytes = 20 * 1024 * 1024;
export type AttendancePageRead = ReturnType<typeof readAttendancePhoto>;
export type AttendancePdfScanResult = { pages: AttendancePageRead[] } | { error: string };

export function combineAttendancePages(pages: readonly AttendancePageRead[]) {
  const ordered = [...pages].sort((left, right) => left.pageIndex - right.pageIndex);
  const first = ordered[0];
  if (!first) throw new AttendancePhotoError("O arquivo não tem páginas de chamada para importar.");

  const sheetKey = ({ classId, organizationId, month, days, version, fingerprint, rosterCount }: AttendancePageRead["code"]) =>
    JSON.stringify([classId, organizationId, month, days, version, fingerprint, rosterCount]);
  const key = sheetKey(first.code);
  if (ordered.some(page => sheetKey(page.code) !== key)) {
    throw new AttendancePhotoError("O PDF tem folhas de chamadas diferentes. Use um PDF da turma e do mês que quer importar.");
  }
  const pageIndices = ordered.map(page => page.pageIndex);
  if (new Set(pageIndices).size !== ordered.length) {
    throw new AttendancePhotoError("O PDF contém páginas repetidas. Exporte a folha novamente.");
  }

  return {
    code: first.code,
    pageIndices,
    pageCount: first.code.version === 2 ? attendanceSheetPageCount(first.code.rosterCount) : 1,
    rosterIndices: ordered.flatMap(page => page.dates[0].marks.map((_, index) => page.rowStart + index)),
    dates: first.dates.map(({ date }, index) => ({
      date,
      marks: ordered.flatMap(page => page.dates[index].marks),
      freeRows: ordered.flatMap(page => page.dates[index].freeRows),
    })),
  };
}
