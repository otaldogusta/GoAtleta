import { classRosterHtml, type ClassRosterPdfData } from "../class-roster";
import { attendanceSheetRegistrationMarks } from "../../../core/attendance-sheet";
import { attendanceSheetHtml, buildAttendanceSheet } from "../attendance-sheet";

const roster: ClassRosterPdfData = {
  title: "Lista de chamada", className: "Projeto A & B", unitLabel: "Núcleo <Centro>",
  ageBand: "", daysLabel: "Quarta e sexta", timeLabel: "16h", monthLabel: "Novembro 2026",
  exportDate: "26/11/2026", mode: "full", totalStudents: 1, monthDays: [4],
  fundamentals: ["Passe"], periodizationLabel: "", coachName: "",
  rows: [{ index: 1, studentName: "Atleta de teste", birthDate: "07/08/2010",
    collegeCourse: "Curso de teste", contactLabel: "Resp.", contactPhone: "Telefone de teste",
    attendance: { 4: "P" }, total: 1 }],
};

test.each([true, false])("prints the chosen header and respects optional columns (%s)", enabled => {
  const html = classRosterHtml({
    ...roster, includeAttendance: enabled, includeBirthDate: enabled,
    includeCourse: enabled, includeContact: enabled, includeFundamentals: enabled,
  });
  expect(html).toContain("Projeto A &amp; B");
  expect(html).toContain("Núcleo &lt;Centro&gt;");
  expect(html).toContain("Atleta de teste");
  for (const text of ["07/08/2010", "Curso de teste", "Telefone de teste", ">Total</th>", ">Fundamentos trabalhados<"]) {
    expect(html.includes(text)).toBe(enabled);
  }
});

test("prints C/F marks, free rows and the same monthly QR on every page", () => {
  const data = {
    ...roster,
    className: "Turma Projeto A & B",
    coachName: "Thiago",
    monthDays: [3, 10, 17],
    rows: Array.from({ length: 33 }, (_, index) => ({
      ...roster.rows[0], index: index + 1, studentName: `Atleta <${index + 1}>`,
      attendance: { 3: "P", 10: "F", 17: "-" } as const,
    })),
  };
  const options = {
    institutionLabel: "Clube A & B",
    qrUrl: "https://goatleta.com/class/c_qa/attendance-month?month=2026-10&organizationId=qa-org",
    photoCompatible: true,
  };
  const sheet = buildAttendanceSheet(data, options);
  expect(sheet.columns.map(column => column.label)).toEqual(["Nº", "Nome", "03", "10", "17", "Observações"]);
  expect(sheet.pages[0].rows[0]).toEqual(["1", "Atleta <1>", "C", "F", "", ""]);
  expect(sheet.pages[1].rows[0]).toEqual(["31", "Atleta <31>", "C", "F", "", ""]);
  expect(sheet.pages[1].rows[4]).toEqual(["35", "", "", "", "", ""]);
  expect(sheet.pages.map(page => page.registrationMarks)).toEqual([
    attendanceSheetRegistrationMarks(0, true),
    attendanceSheetRegistrationMarks(1, true),
  ]);

  const html = attendanceSheetHtml(data, options);
  expect(html).toContain("Go Atleta");
  expect(html).toContain("LISTA DE CHAMADA | PROF. THIAGO");
  expect(html).toContain("Turma: Quarta e sexta · Projeto A &amp; B");
  expect(html).toContain("Instituição: Clube A &amp; B");
  expect(html).toContain("Unidade: Núcleo &lt;Centro&gt;");
  expect(html).toContain("Atleta &lt;33&gt;");
  expect(html).toContain("Página 1 de 2");
  expect(html).toContain("Página 2 de 2");
  expect(html).toContain("Assinatura do professor");
  expect(html).not.toContain("07/08/2010");
  expect(html).not.toContain("Telefone de teste");
  expect(html.match(/<path d="[^"]+"/g)).toEqual(Array(2).fill(`<path d="${sheet.qr.path}"`));
});

test("keeps the navigation QR and prints blank attendance cells", () => {
  const data = { ...roster, includeAttendance: false };
  const options = { qrUrl: "https://goatleta.com/class/c_qa/attendance-month?month=2026-11&organizationId=qa-org" };
  const sheet = buildAttendanceSheet(data, options);

  expect(sheet.pages[0].rows[0]).toEqual(["1", "Atleta de teste", "", ""]);
  expect(sheet.pages[0].registrationMarks).toEqual([]);
  expect(attendanceSheetHtml(data, options).match(/<svg\b/g)).toHaveLength(1);
  expect(buildAttendanceSheet(data, { ...options, photoCompatible: true }).pages[0].registrationMarks)
    .toEqual(attendanceSheetRegistrationMarks(0, false));
});
