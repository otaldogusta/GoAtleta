import { applyAttendancePdfNames, attendanceSummaryHtml, type AttendanceSummaryPdfData } from "../attendance-summary";

const classInfo = { scheduleLabel: "18:00 - 19:00", daysLabel: "Qua, Sex", ageBandLabel: "09-11", levelLabel: "Iniciação", genderLabel: "Misto", trainingSpace: "Quadra 1" };
const data: AttendanceSummaryPdfData = {
  organizationName: "Org & Centro",
  periodLabel: "01/08/2026 a 31/08/2026",
  scopeLabel: "Centro · Águias · Professora Joana · Somente faltas",
  timeZone: "America/Sao_Paulo",
  exportedAt: "25/08/2026 09:30:00",
  totalRecords: 1,
  totalPresent: 0,
  totalAbsent: 1,
  attendanceRate: 0,
  rows: [
    {
      classInfo,
      unit: "Centro",
      className: "Águias",
      professorNames: "Professora Joana",
      sessions: 1,
      present: 0,
      absent: 1,
      attendanceRate: 0,
    },
  ],
  details: [
    {
      date: "2026-08-04",
      classInfo,
      unit: "Centro",
      className: "Águias",
      professorNames: "Professora Joana",
      studentName: "Ana <Silva>",
      membershipStatus: "Inativo",
      attendanceStatus: "Faltou",
    },
  ],
};

describe("attendance summary PDF template", () => {
  test("repeats the distinct printed units of the whole report and its period on every summary page", () => {
    const rows = Array.from({ length: 19 }, (_, index) => ({
      ...data.rows[0],
      classId: String(index),
      unit: index === 18 ? "Sede" : "Pinhais",
    }));
    const printed = applyAttendancePdfNames({ ...data, rows, details: [] }, {
      institutionName: "Rede Esportes",
      classNamesById: {},
      unitNamesByClassId: { "18": "Capão da Imbuia & região" },
    });
    const html = attendanceSummaryHtml(printed);
    const subtitles = [...html.matchAll(/<h1>Chamadas por turma<\/h1><div class="muted">([^<]+)<\/div>/g)];
    expect(subtitles.map(match => match[1])).toEqual(Array(2).fill(
      `Pinhais, Capão da Imbuia &amp; região · ${data.periodLabel}`,
    ));
  });

  test("prints names by class identity while preserving groups, order and original data", () => {
    const source = {
      ...data,
      rows: ["a", "b", "c"].map(classId => ({ ...data.rows[0], classId })),
      details: ["a", "b", "c"].map(classId => ({ ...data.details[0], classId })),
    };
    const printed = applyAttendancePdfNames(source, {
      institutionName: "  Instituto A&B  ",
      classNamesById: { a: "  Z <B>  ", b: "  ", c: "Z <B>" },
      unitNamesByClassId: { a: " Pinhais ", b: " ", c: "Capão da Imbuia" },
    });
    const html = attendanceSummaryHtml(printed);
    expect(printed.organizationName).toBe("Instituto A&B");
    expect(printed.rows.map(row => row.className)).toEqual(["Z <B>", "Águias", "Z <B>"]);
    expect(printed.rows.map(row => row.unit)).toEqual(["Pinhais", "Centro", "Capão da Imbuia"]);
    const pages = html.split('<section class="page">').slice(1);
    expect(pages).toHaveLength(4);
    for (const page of pages) {
      expect(page).toContain('<div class="brand">Go Atleta – Instituto A&amp;B');
      expect(page.match(/Instituto A&amp;B/g)).toHaveLength(1);
    }
    expect(pages[1]).toContain('<h1>Z &lt;B&gt;</h1><div class="muted">Pinhais</div>');
    expect(pages[3]).toContain('<h1>Z &lt;B&gt;</h1><div class="muted">Capão da Imbuia</div>');
    expect(html.match(/<h1>[^<]+<\/h1>/g)).toEqual([
      "<h1>Chamadas por turma</h1>", "<h1>Z &lt;B&gt;</h1>", "<h1>Águias</h1>", "<h1>Z &lt;B&gt;</h1>",
    ]);
    expect(printed.details).toBe(source.details);
    expect(source.rows.every(row => row.className === "Águias")).toBe(true);
    expect(applyAttendancePdfNames(source, { institutionName: "  ", classNamesById: {} }).organizationName)
      .toBe(source.organizationName);
  });

  test("renders the filtered detail rows and escapes user-provided text", () => {
    const html = attendanceSummaryHtml(data);

    expect(html).toContain("Chamadas por turma");
    expect(html).toContain("04/08");
    expect(html).toContain(">Estagiário</th>");
    expect(html).toContain("<td>Professora Joana</td><td>-</td>");
    const withIntern = attendanceSummaryHtml({ ...data, rows: [{ ...data.rows[0], internNames: "Ana & Bia" }] });
    expect(withIntern).toContain("<td>Professora Joana</td><td>Ana &amp; Bia</td>");
    expect(html).toContain("Ana &lt;Silva&gt;");
    expect(html).toContain("Org &amp; Centro");
    expect(html).toContain("Professora Joana");
    expect(html).toContain("Fuso: America/Sao_Paulo");
    expect(html).toContain("Inativo");
    expect(html).toContain("Faltou");
    expect(html).toContain("18:00 - 19:00");
    expect(html).toContain("09-11");
    expect(html).toContain("Iniciação");
  });

  test("does not introduce financial, note or pain columns", () => {
    const html = attendanceSummaryHtml(data);

    expect(html).not.toContain("Financeiro");
    expect(html).not.toContain("Observação");
    expect(html).not.toContain(">Dor<");
  });
});


test("renders class before month without interleaving another class", () => {
  const row = data.details[0];
  const html = attendanceSummaryHtml({ ...data, details: [
    { ...row, classId: "b", className: "B", date: "2026-08-01" },
    { ...row, classId: "a", className: "A", date: "2026-09-01" },
    { ...row, classId: "a", className: "A", date: "2026-08-02" },
  ] });
  const classA = html.indexOf("<h1>A</h1>");
  const august = html.indexOf("<h3>Agosto de 2026</h3>", classA);
  const september = html.indexOf("<h3>Setembro de 2026</h3>", august);
  const classB = html.indexOf("<h1>B</h1>");
  expect(classA).toBeGreaterThan(0);
  expect(august).toBeGreaterThan(classA);
  expect(september).toBeGreaterThan(august);
  expect(classB).toBeGreaterThan(september);
});
