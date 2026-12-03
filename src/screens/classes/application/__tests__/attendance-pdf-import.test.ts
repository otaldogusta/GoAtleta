import { combineAttendancePages, type AttendancePageRead } from "../attendance-pdf-import";

const code = {
  classId: "class-qa",
  organizationId: "org-qa",
  month: "2026-11",
  version: 2 as const,
  rosterCount: 34,
  fingerprint: "c0a7318f",
  days: [28],
};

function pageAt(pageIndex: number, marks: AttendancePageRead["dates"][number]["marks"]): AttendancePageRead {
  return {
    code,
    pageIndex,
    rowStart: pageIndex * 30,
    dates: [{ date: "2026-11-28", marks, freeRows: pageIndex === 1 ? [35] : [] }],
  };
}

test("uses the row locations printed on each PDF page, including partial exports", () => {
  const first = pageAt(0, ["C", "F"]);
  const second = pageAt(1, ["uncertain", "C"]);

  expect(combineAttendancePages([second, first])).toMatchObject({
    pageCount: 2,
    pageIndices: [0, 1],
    rosterIndices: [0, 1, 30, 31],
    dates: [{ date: "2026-11-28", marks: ["C", "F", "uncertain", "C"], freeRows: [35] }],
  });
  expect(combineAttendancePages([second]).rosterIndices).toEqual([30, 31]);
});

test("rejects duplicate pages and pages from another sheet before preparing the review", () => {
  const first = pageAt(0, ["C"]);
  const second = pageAt(1, ["F"]);

  expect(() => combineAttendancePages([first, first])).toThrow("páginas repetidas");
  expect(() => combineAttendancePages([first, { ...second, code: { ...code, organizationId: "another-org" } }]))
    .toThrow("chamadas diferentes");
});
