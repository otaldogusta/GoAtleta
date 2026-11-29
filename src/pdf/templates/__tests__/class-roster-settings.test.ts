import { classRosterHtml, type ClassRosterPdfData } from "../class-roster";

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
