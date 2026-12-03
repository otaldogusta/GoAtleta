import createQrCode from "qrcode-generator";

import {
  attendanceSheetColumnWidths, attendanceSheetGrid, attendanceSheetPageCount, attendanceSheetPageRowCount,
  attendanceSheetPageSize, attendanceSheetQrBox, attendanceSheetRegistrationMarks, attendanceSheetRowsPerPage,
  buildAttendanceSheetMetadata,
} from "../../../../core/attendance-sheet";
import { buildMonthlyAttendanceUrl } from "../monthly-attendance-route";
import { matchesAttendancePhotoRoster, orderAttendancePhotoRoster, readAttendancePhotoCode } from "../attendance-photo";
import { readAttendancePhoto } from "../read-attendance-photo";

const classId = "c_turma_qa";
const organizationId = "organizacao-qa";
const month = "2026-10";
const days = [3, 10, 17, 24, 31];
const roster = ["a", "b", "c", "d", "e"];
const sheet = buildAttendanceSheetMetadata(classId, organizationId, month, days, roster);
const qrUrl = buildMonthlyAttendanceUrl(classId, organizationId, month, sheet);

test("validates the printed month, dates and order, without including student IDs", () => {
  const code = readAttendancePhotoCode(qrUrl);
  expect(code).toMatchObject({ classId, organizationId, month, days, rosterCount: 5 });
  expect(matchesAttendancePhotoRoster(code, roster)).toBe(true);
  expect(matchesAttendancePhotoRoster(code, ["b", "a", "c", "d", "e"])).toBe(false);
  expect(matchesAttendancePhotoRoster(code, ["a", "b", "z", "d", "e"])).toBe(false);
  expect(() => readAttendancePhotoCode(qrUrl.replace("goatleta.com", "other.example"))).toThrow("não identifica");
  expect(matchesAttendancePhotoRoster(readAttendancePhotoCode(qrUrl.replace(organizationId, "other-org")), roster)).toBe(false);
  expect(() => readAttendancePhotoCode(qrUrl.replace(organizationId, "other%2Forg"))).toThrow("não identifica");
  expect(() => readAttendancePhotoCode(qrUrl.replace("0310172431", "0310172440"))).toThrow("gere uma nova folha");
  expect(() => readAttendancePhotoCode(buildMonthlyAttendanceUrl(classId, organizationId, month))).toThrow("gere uma nova folha");
  expect(orderAttendancePhotoRoster([{ id: "2", name: "Ágata" }, { id: "1", name: "Agata" }]).map(item => item.id)).toEqual(["1", "2"]);
});

type Options = { omitTarget?: boolean; omitPageTag?: boolean; quarterTurn?: boolean; pageIndex?: number; students?: readonly string[] };
function sampleSheet({ omitTarget = false, omitPageTag = false, quarterTurn = false, pageIndex = 0, students = roster }: Options = {}) {
  const pixelsPerPoint = 2;
  const width = (quarterTurn ? attendanceSheetPageSize.height : attendanceSheetPageSize.width) * pixelsPerPoint;
  const height = (quarterTurn ? attendanceSheetPageSize.width : attendanceSheetPageSize.height) * pixelsPerPoint;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function fill(x: number, y: number, w: number, h: number, level = 16) {
    for (let py = Math.round(y * pixelsPerPoint); py < Math.round((y + h) * pixelsPerPoint); py++) {
      for (let px = Math.round(x * pixelsPerPoint); px < Math.round((x + w) * pixelsPerPoint); px++) {
        const physicalX = quarterTurn ? width - 1 - py : px;
        const physicalY = quarterTurn ? px : py;
        const offset = (physicalY * width + physicalX) * 4;
        data.fill(level, offset, offset + 3);
      }
    }
  }
  const { left, top, rowHeight } = attendanceSheetGrid;
  const tableWidth = attendanceSheetGrid.width;
  const rowCount = attendanceSheetPageRowCount(students.length, pageIndex);
  const columns = attendanceSheetColumnWidths(days.length);
  const columnStarts = columns.map((_, index) => left + columns.slice(0, index).reduce((a, b) => a + b, 0) * tableWidth / 100);
  for (const x of [...columnStarts, left + tableWidth]) fill(x, top, 0.8, rowHeight * (rowCount + 1));
  for (let index = 0; index <= rowCount + 1; index++) fill(left, top + index * rowHeight, tableWidth, 0.8);

  const qr = createQrCode(0, "M");
  qr.addData(buildMonthlyAttendanceUrl(classId, organizationId, month, buildAttendanceSheetMetadata(classId, organizationId, month, days, students)), "Byte");
  qr.make();
  const count = qr.getModuleCount();
  const moduleSize = attendanceSheetQrBox.size / (count + 2 * attendanceSheetQrBox.quietZone);
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (qr.isDark(row, column)) fill(
        attendanceSheetQrBox.x + (column + attendanceSheetQrBox.quietZone) * moduleSize,
        attendanceSheetQrBox.y + (row + attendanceSheetQrBox.quietZone) * moduleSize, moduleSize, moduleSize, 0,
      );
    }
  }
  const pageCount = attendanceSheetPageCount(students.length);
  attendanceSheetRegistrationMarks(pageIndex, !omitPageTag && pageCount > 1).forEach(({ x, y, size, fill: color }, index) => {
    if (omitTarget && index >= 6 && index < 9) return;
    fill(x, y, size, size, color === "#000" ? 0 : 255);
  });

  function mark(col: number, row: number, paths: number[][][]) {
    const x = (columnStarts[col + 2] + columnStarts[col + 3]) / 2 - 3;
    const y = top + rowHeight * (row + 1) + 3;
    paths.forEach(path => path.slice(1).forEach(([nextX, nextY], i) => {
      const [startX, startY] = path[i];
      const steps = Math.ceil(Math.hypot(nextX - startX, nextY - startY) * 4);
      for (let step = 0; step <= steps; step++) {
        fill(x + startX + (nextX - startX) * step / steps, y + startY + (nextY - startY) * step / steps, 1.2, 1.2, 38);
      }
    }));
  }
  const c = [[[6, 0.8], [3.5, 0], [1.3, 1.1], [0.2, 3.19], [0.95, 5.56], [2.6, 6.9], [4.9, 7], [6.1, 6.3]]];
  const f = [[[0, 7], [0.5, 0.15], [5.8, 0]], [[0.33, 3.2], [4.5, 3.1]]];
  const x = [[[0, 0], [6, 7]], [[6, 0], [0, 7]]];
  const e = [...f, [[0, 7], [5.8, 7]]];
  mark(0, 0, c);
  mark(0, 1, f);
  mark(0, 2, x);
  if (students === roster) mark(0, 4, e);
  mark(1, 0, f);
  mark(1, 1, c);
  const studentRows = Math.min(rowCount, students.length - pageIndex * attendanceSheetRowsPerPage);
  if (studentRows < rowCount) mark(0, studentRows, f);
  return { width, height, data };
}

test.each([false, true])("reads only the marked cells in each date (quarter turn %s)", quarterTurn => {
  const result = readAttendancePhoto(sampleSheet({ quarterTurn }));
  expect(result.dates[0]).toEqual({ date: "2026-10-03", marks: ["C", "F", "uncertain", "blank", "uncertain"], freeRows: [6] });
  expect(result.dates[1]).toEqual({ date: "2026-10-10", marks: ["F", "C", "blank", "blank", "blank"], freeRows: [] });
});

test("shows the month of a readable QR when a sheet target is missing", () => {
  expect(() => readAttendancePhoto(sampleSheet({ omitTarget: true }))).toThrow(
    /O QR indica outubro de 2026.*PDF com QR.*quatro quadradinhos/,
  );
});

test("reads the second page against the corresponding rows of the same monthly QR", () => {
  const students = Array.from({ length: 34 }, (_, index) => `student-${index + 1}`);
  const first = readAttendancePhoto(sampleSheet({ students }));
  const second = readAttendancePhoto(sampleSheet({ students, pageIndex: 1, quarterTurn: true }));
  expect(second.code).toEqual(first.code);
  expect(second.code.version).toBe(2);
  expect(first.rowStart).toBe(0);
  expect(first.dates[0].marks).toHaveLength(30);
  expect(second).toMatchObject({ pageIndex: 1, rowStart: 30 });
  expect(second.dates[0]).toEqual({
    date: "2026-10-03", marks: ["C", "F", "uncertain", "blank"], freeRows: [35],
  });
});

test("does not guess the row offset if a multipage sheet loses its page tag", () => {
  const students = Array.from({ length: 34 }, (_, index) => `student-${index + 1}`);
  expect(() => readAttendancePhoto(sampleSheet({ students, pageIndex: 1, omitPageTag: true })))
    .toThrow("O número da página ficou ilegível");
});
