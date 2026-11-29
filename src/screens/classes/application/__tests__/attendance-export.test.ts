import { buildAttendanceMonthlyPages, paginateAttendanceSummary, groupAttendanceExportDetails } from "../attendance-export-groups";
import type { AttendanceRecord, ClassGroup, Student } from "../../../../core/models";
import { buildClassDocumentPdfFileName } from "../../../../pdf/class-document-file-name";
import {
  buildAttendanceExportClassInfo,
  buildAttendanceExportData,
  buildAttendanceExportFileParts,
  buildClassRosterPdfFileName,
  canAccessAttendanceExport,
  resolveClassRosterExportStudents,
} from "../attendance-export";

const classGroup = (id: string, name: string, unit: string): ClassGroup =>
  ({ id, name, unit, organizationId: "org-1" } as ClassGroup);

const student = (
  id: string,
  name: string,
  membershipStatus: Student["membershipStatus"] = "active",
  financialStatus: Student["financialStatus"] = "regular"
): Student =>
  ({ id, name, membershipStatus, financialStatus } as Student);

const attendance = (
  id: string,
  classId: string,
  studentId: string,
  date: string,
  status: AttendanceRecord["status"]
): AttendanceRecord =>
  ({ id, classId, studentId, date, status, note: "", painScore: 0, createdAt: date } as AttendanceRecord);

describe("attendance operational export", () => {
  test("exports all active students in the class roster", () => {
    const result = resolveClassRosterExportStudents([
      student("active", "Ana"), student("returned", "Bia"), student("inactive", "Caio", "inactive"),
    ]);
    expect(result.map((item) => item.id)).toEqual(["active", "returned"]);
  });

  test("includes the class weekdays alongside its name in the PDF filename", () => {
    expect(buildClassRosterPdfFileName({
      className: "Raposas",
      daysLabel: "Seg e Qua",
      monthLabel: "Outubro 2026",
      includeAttendance: true,
      startTime: "14:00",
    })).toBe("Chamada - Raposas - Seg e Qua - 14h - Outubro 2026.pdf");
  });

  test("shares the roster naming convention with daily reports, preserving accents and the lesson date", () => {
    expect(buildClassDocumentPdfFileName({
      documentLabel: "Relatório",
      className: "Hipopótamos",
      daysLabel: "Qua e Sex",
      startTime: "18:00",
      periodLabel: "07-10-2026",
    })).toBe("Relatório - Hipopótamos - Qua e Sex - 18h - 07-10-2026.pdf");
    expect(buildClassDocumentPdfFileName({
      documentLabel: "Relatório",
      className: "Turma / Iniciação",
      startTime: "18:30",
      periodLabel: "09-10-2026",
    })).toBe("Relatório - Turma Iniciação - 18h30 - 09-10-2026.pdf");
  });

  const classes = [
    classGroup("class-a", "Águias", "Centro"),
    classGroup("class-b", "Estrelas", "Norte"),
  ];
  const students = [
    student("student-a", "Ana"),
    student("student-b", "Bia", "inactive", "delinquent"),
  ];
  const records = [
    attendance("1", "class-a", "student-a", "2026-08-01", "presente"),
    attendance("2", "class-a", "student-b", "2026-08-01", "faltou"),
    attendance("3", "class-a", "student-a", "2026-08-03", "presente"),
    attendance("4", "class-b", "student-a", "2026-08-02", "presente"),
    attendance("5", "class-b", "student-a", "2026-07-31", "presente"),
  ];

  test("builds detailed records and summaries without dropping inactive history", () => {
    const result = buildAttendanceExportData({
      classes,
      students,
      records,
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });

    expect(result.totalRecords).toBe(4);
    expect(result.totalPresent).toBe(3);
    expect(result.totalAbsent).toBe(1);
    expect(result.attendanceRate).toBe(75);
    expect(result.details).toContainEqual(
      expect.objectContaining({
        studentName: "Bia",
        membershipStatus: "Inativo",
      })
    );
    expect(result.details[0]).not.toHaveProperty("financialStatus");
    expect(result.details[0]).not.toHaveProperty("note");
    expect(result.details[0]).not.toHaveProperty("painScore");
    expect(result.summary).toContainEqual(
      expect.objectContaining({ className: "Águias", sessions: 2, attendanceRate: 67 })
    );
  });

  test("filters by unit and class scope", () => {
    const result = buildAttendanceExportData({
      classes,
      students,
      records,
      startDate: "2026-08-01",
      endDate: "2026-08-31",
      unit: "Norte",
      classId: "class-b",
    });

    expect(result.totalRecords).toBe(1);
    expect(result.summary.map((row) => row.className)).toEqual(["Estrelas"]);
  });

  test("filters classes by assigned professor and keeps professor identity in rows", () => {
    const classStaffAssignments = [
      {
        classId: "class-a",
        userId: "professor-a",
        staffRole: "head" as const,
        displayName: "Professora Joana",
      },
      { classId: "class-a", userId: "auxiliar-a", staffRole: "assistant" as const, displayName: "Auxiliar da turma" },
      {
        classId: "class-b",
        userId: "professor-b",
        staffRole: "assistant" as const,
        displayName: "Professor Caio",
      },
      {
        classId: "class-a",
        userId: "intern-a",
        staffRole: "intern" as const,
        displayName: "Estagiária Lia",
      },
    ];
    const result = buildAttendanceExportData({
      classes,
      students,
      records,
      classStaffAssignments,
      professorId: "professor-a",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });

    expect(result.totalRecords).toBe(3);
    expect(result.summary).toEqual([
      expect.objectContaining({
        className: "Águias",
        professorNames: "Professora Joana",
        internNames: "Estagiária Lia",
      }),
    ]);
    expect(result.details.every((row) => row.professorNames === "Professora Joana")).toBe(true);
  });

  test("combines athlete, attendance and membership filters", () => {
    const result = buildAttendanceExportData({
      classes,
      students,
      records,
      startDate: "2026-08-01",
      endDate: "2026-08-31",
      studentId: "student-b",
      attendanceStatus: "faltou",
      membershipStatus: "inactive",
    });

    expect(result.totalRecords).toBe(1);
    expect(result.totalPresent).toBe(0);
    expect(result.totalAbsent).toBe(1);
    expect(result.attendanceRate).toBe(0);
    expect(result.details).toEqual([
      expect.objectContaining({
        date: "2026-08-01",
        studentName: "Bia",
        membershipStatus: "Inativo",
        attendanceStatus: "Faltou",
      }),
    ]);
  });

  test("keeps aggregate metrics independent from the presence detail filter", () => {
    const result = buildAttendanceExportData({
      classes,
      students,
      records,
      startDate: "2026-08-01",
      endDate: "2026-08-31",
      classId: "class-a",
      attendanceStatus: "faltou",
    });

    expect(result.details).toHaveLength(1);
    expect(result.totalRecords).toBe(1);
    expect(result.totalPresent).toBe(2);
    expect(result.totalAbsent).toBe(1);
    expect(result.attendanceRate).toBe(67);
    expect(result.summary).toContainEqual(
      expect.objectContaining({ className: "Águias", present: 2, absent: 1, attendanceRate: 67 }),
    );
  });

  test("keeps unknown historical identities explicit instead of assuming an active link", () => {
    const result = buildAttendanceExportData({
      classes,
      students: [],
      records: [attendance("missing", "class-a", "student-missing", "2026-08-04", "presente")],
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });

    expect(result.details).toEqual([
      expect.objectContaining({
        studentName: "Aluno não localizado",
        membershipStatus: "Não localizado",
      }),
    ]);
  });

  test("returns no rows when a current membership filter cannot be resolved", () => {
    const result = buildAttendanceExportData({
      classes,
      students: [],
      records: [attendance("missing", "class-a", "student-missing", "2026-08-04", "presente")],
      startDate: "2026-08-01",
      endDate: "2026-08-31",
      membershipStatus: "active",
    });

    expect(result.totalRecords).toBe(0);
  });

  test("requires reports permission for non-admin attendance export access", () => {
    expect(canAccessAttendanceExport({ roleLevel: 50, reportsAllowed: false, permissionsLoading: true })).toBe(true);
    expect(canAccessAttendanceExport({ roleLevel: 10, reportsAllowed: true, permissionsLoading: false })).toBe(true);
    expect(canAccessAttendanceExport({ roleLevel: 10, reportsAllowed: false, permissionsLoading: false })).toBe(false);
    expect(canAccessAttendanceExport({ roleLevel: 10, reportsAllowed: true, permissionsLoading: true })).toBe(false);
  });

  test("includes active export filters in the file name parts", () => {
    expect(buildAttendanceExportFileParts({
      scope: "Águias",
      professorName: "Professora Joana",
      studentName: "Ana Souza",
      attendanceStatus: "faltou",
      membershipStatus: "inactive",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    })).toEqual([
      "Chamadas",
      "Águias",
      "Professora Joana",
      "Ana Souza",
      "Faltas",
      "Inativos",
      "01.08.2026 a 31.08.2026",
    ]);
  });

  test("names the roster PDF with its class and selected month", () => {
    expect(buildClassRosterPdfFileName({
      className: "Hipopótamos Qua e Sex",
      monthLabel: "Setembro 2026",
      includeAttendance: true,
      startTime: "18:00",
    })).toBe("Chamada - Hipopótamos Qua e Sex - 18h - Setembro 2026.pdf");

    expect(buildClassRosterPdfFileName({
      className: "Turma / Iniciação",
      monthLabel: "Outubro 2026",
      includeAttendance: false,
      startTime: "18:30",
    })).toBe("Lista de chamada - Turma Iniciação - 18h30 - Outubro 2026.pdf");
  });
});


test("keeps each class together across months and years, including namesakes", () => {
  const result = buildAttendanceExportData({
    classes: [classGroup("a", "Águias", "Centro"), classGroup("b", "Águias", "Centro")],
    students: [student("s", "Ana")],
    records: [
      attendance("1", "b", "s", "2026-01-01", "presente"),
      attendance("2", "a", "s", "2026-01-02", "faltou"),
      attendance("3", "a", "s", "2025-12-10", "presente"),
      attendance("4", "a", "s", "2026-01-01", "presente"),
    ],
    startDate: "2025-12-01", endDate: "2026-01-31",
  });
  const original = [...result.details];
  const groups = groupAttendanceExportDetails(result.details);
  expect(groups.map((group) => group.key)).toEqual(["a", "b"]);
  expect(groups[0].months.map((month) => month.label)).toEqual(["Dezembro de 2025", "Janeiro de 2026"]);
  expect(groups[0].months[1].rows.map((row) => row.date)).toEqual(["2026-01-01", "2026-01-02"]);
  expect(groups.flatMap((group) => group.months.flatMap((month) => month.rows))).toHaveLength(4);
  expect(result.details).toEqual(original);
  expect(groupAttendanceExportDetails([])).toEqual([]);
});


test("exports the same current class identity, schedule and development labels as the class list", () => {
  const group = { ...classGroup("a", "Hipopótamos", "Centro"), startTime: "18:00", durationMinutes: 60, daysOfWeek: [3, 5], ageBand: "09-11", mvLevel: "MV2", level: 1, gender: "misto", trainingSpace: "Quadra 2" } as ClassGroup;
  const result = buildAttendanceExportData({ classes: [group], students: [student("s", "Ana")], records: [attendance("1", "a", "s", "2026-10-01", "presente")], startDate: "2026-10-01", endDate: "2026-10-31" });
  expect(result.details[0]).toMatchObject({ studentId: "s", classId: "a", classInfo: { scheduleLabel: "18:00 - 19:00", daysLabel: "Qua, Sex", ageBandLabel: "09-11", levelLabel: "Intermediário", genderLabel: "Misto", trainingSpace: "Quadra 2" } });
  expect(result.summary[0].classInfo).toEqual(result.details[0].classInfo);
  expect(buildAttendanceExportClassInfo(classGroup("empty", "Sem horário", "Centro"))).toMatchObject({ scheduleLabel: "Horário não definido", ageBandLabel: "Faixa não definida", levelLabel: "Nível não definido" });
});

test("monthly PDF pages preserve missing marks, namesakes and every record across row/date parts", () => {
  const records = Array.from({ length: 31 }, (_, day) => Array.from({ length: 35 }, (_, index) => attendance(`${day}-${index}`, "a", `s${index}`, `2026-10-${String(day + 1).padStart(2, "0")}`, index % 2 ? "presente" : "faltou"))).flat();
  records.pop(); // No record is never converted into a failure.
  const result = buildAttendanceExportData({ classes: [classGroup("a", "Hipopótamos", "Centro")], students: Array.from({ length: 35 }, (_, i) => student(`s${i}`, "Mesmo nome")), records, startDate: "2026-10-01", endDate: "2026-10-31" });
  const pages = buildAttendanceMonthlyPages(result.details);
  expect(pages).toHaveLength(9);
  const exportedMarks = pages.flatMap((page) => page.athletes.flatMap((athlete) => page.dates.flatMap((date) => athlete.statuses.get(date) ?? [])));
  expect(exportedMarks).toHaveLength(records.length);
  expect(exportedMarks.filter((mark) => mark === "F")).toHaveLength(result.totalAbsent);
  expect(pages.every((page) => page.dates.length <= 12 && page.athletes.length <= 17)).toBe(true);
  const missing = pages.find((page) => page.dates.includes("2026-10-31") && page.athletes.some((athlete) => athlete.key === "s34"))!;
  expect(missing.athletes.find((athlete) => athlete.key === "s34")!.statuses.has("2026-10-31")).toBe(false);
});


test("repeats bounded summary pages without losing classes", () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({ classId: String(index), unit: "Centro", className: `Turma ${index}`, professorNames: "Joana", sessions: 1, present: 1, absent: 0, attendanceRate: 100 }));
  const parts = paginateAttendanceSummary(rows);
  expect(parts.map((part) => part.length)).toEqual([18, 2]);
  expect(parts.flat()).toEqual(rows);
});

test("PDF calendar keeps blank scheduled lessons, recorded exceptions and entirely blank months", () => {
  const input = {
    classes: [{ ...classGroup("a", "Sub 13-15", "Centro"), daysOfWeek: [1], createdAt: "2026-10-05T10:00:00Z" }],
    students: [student("a", "Ana"), student("b", "Bia")],
    records: [attendance("r", "a", "a", "2026-10-14", "presente")],
    startDate: "2026-09-28", endDate: "2026-11-09",
    pdfSchedule: {
      memberships: [{ classId: "a", studentId: "a", since: "2026-10-01" }, { classId: "a", studentId: "b", since: "2026-11-01" }],
      pauses: [{ classId: "a", date: "2026-10-12" }],
      makeups: [{ classId: "a", originalDate: "2026-10-19", date: "2026-10-20" }],
    },
  };
  const data = buildAttendanceExportData(input);
  const [october, november] = buildAttendanceMonthlyPages(data.details, undefined, data.pdfCalendars);
  expect(october.dates).toEqual(["2026-10-05", "2026-10-14", "2026-10-20", "2026-10-26"]);
  expect(october.athletes.map(row => row.key)).toEqual(["a"]);
  expect(october.athletes[0].statuses.get("2026-10-05")).toBeUndefined();
  expect(october.athletes[0].statuses.get("2026-10-14")).toEqual(["P"]);
  expect(november).toMatchObject({ dates: ["2026-11-02", "2026-11-09"], recordCount: 0, present: 0, absent: 0 });
  expect(november.athletes.map(row => row.name)).toEqual(["Ana", "Bia"]);
  expect(data).toMatchObject({ totalRecords: 1, totalPresent: 1, totalAbsent: 0 });
  const blank = buildAttendanceExportData({ ...input, startDate: "2026-11-01", studentId: "b" });
  expect(blank.summary).toMatchObject([{ className: "Sub 13-15", sessions: 0 }]);
  expect(buildAttendanceMonthlyPages(blank.details, undefined, blank.pdfCalendars)[0].athletes.map(row => row.key)).toEqual(["b"]);
  for (const filtered of [{ studentId: "missing" }, { attendanceStatus: "faltou" as const }, { membershipStatus: "inactive" as const }]) {
    const data = buildAttendanceExportData({ ...input, ...filtered });
    expect(buildAttendanceMonthlyPages(data.details, undefined, data.pdfCalendars)).toEqual([]);
  }
  expect(buildAttendanceExportData({ ...input, startDate: "2026-11-01", pdfSchedule: undefined }).summary).toEqual([]);
});

test("lists scoped PDF classes with zero attendance and no dates during the period", () => {
  const input = {
    classes: [
      classGroup("a", "Sem grade", "Centro"),
      { ...classGroup("b", "Sábado", "Centro"), daysOfWeek: [6] },
      { ...classGroup("c", "Futura", "Centro"), createdAt: "2026-11-02T08:00:00Z" },
      classGroup("d", "Outra unidade", "Norte"),
    ],
    students: [], records: [],
    startDate: "2026-11-01", endDate: "2026-11-01", unit: "Centro",
    classStaffAssignments: [
      { classId: "a", userId: "lia", staffRole: "intern" as const, displayName: "Lia" },
      { classId: "a", userId: "bia", staffRole: "intern" as const, displayName: "Bia" },
    ],
    pdfSchedule: { memberships: [], pauses: [], makeups: [] },
  };
  const data = buildAttendanceExportData(input);
  expect(data.summary).toMatchObject([
    { classId: "b", sessions: 0, present: 0, absent: 0, internNames: "" },
    { classId: "a", sessions: 0, present: 0, absent: 0, internNames: "Bia, Lia" },
  ]);
  expect(data).toMatchObject({ totalRecords: 0, details: [] });
  for (const filter of [{ studentId: "missing" }, { professorId: "lia" }, { pdfSchedule: undefined }]) {
    expect(buildAttendanceExportData({ ...input, ...filter }).summary).toEqual([]);
  }
});
