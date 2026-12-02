import createQrCode from "qrcode-generator";
import { normalizeDisplayText } from "../../utils/text-normalization";
import type { ClassRosterPdfData, PromoonAttendancePdfOptions } from "./class-roster";

export const promoonPageSize = { width: 842, height: 595 };
export const promoonFooterNote = "C = compareceu · F = faltou · Experimentais nas linhas livres.";

const rowsPerPage = 30;

function makeQr(url: string) {
  const code = createQrCode(0, "M");
  code.addData(url, "Byte");
  code.make();
  const modules = code.getModuleCount();
  const quietZone = 4;
  const path: string[] = [];
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules; column++) {
      if (code.isDark(row, column)) path.push(`M${column + quietZone} ${row + quietZone}h1v1h-1z`);
    }
  }
  return { viewBox: `0 0 ${modules + 2 * quietZone} ${modules + 2 * quietZone}`, path: path.join("") };
}

export function buildPromoonAttendanceSheet(data: ClassRosterPdfData, options: PromoonAttendancePdfOptions) {
  const dayCount = data.monthDays.length;
  const daysWidth = dayCount ? Math.max(24.4, dayCount * 1.8) : 0;
  const nameWidth = daysWidth > 35 ? 27 : 35;
  const columns = [
    { label: "Nº", width: 2.8 },
    { label: "Nome", width: nameWidth },
    ...data.monthDays.map(day => ({ label: String(day).padStart(2, "0"), width: daysWidth / dayCount })),
    { label: "Observações", width: 100 - 2.8 - nameWidth - daysWidth },
  ];
  const rowCount = Math.max(29, data.rows.length + 2);
  const pages = Array.from({ length: Math.ceil(rowCount / rowsPerPage) }, (_, pageIndex) => {
    const start = pageIndex * rowsPerPage;
    return Array.from({ length: Math.min(rowsPerPage, rowCount - start) }, (_, index) => {
      const row = data.rows[start + index];
      const marks = data.monthDays.map(day => {
        const mark = row?.attendance?.[day];
        return mark === "P" ? "C" : mark === "F" ? "F" : "";
      });
      return [String(start + index + 1), row?.studentName ?? "", ...marks, ""];
    });
  });
  const professor = data.coachName.trim();
  const hours = data.timeLabel.replace(/:00\b/g, "h").replace(" - ", " às ");
  const className = data.className.replace(/^Turma\s+/i, "");
  const weekdays = data.daysLabel.replace(/\bSab\b/g, "Sábado");
  const includeWeekdays = weekdays && weekdays !== "-" && !className.toLocaleLowerCase("pt-BR").includes(weekdays.toLocaleLowerCase("pt-BR"));
  return {
    title: professor && professor !== "Professor não definido" ? `LISTA DE CHAMADA | PROF. ${professor.toLocaleUpperCase("pt-BR")}` : "LISTA DE CHAMADA",
    classLabel: `Turma: ${includeWeekdays ? weekdays + " · " : ""}${className} · ${hours}`,
    monthLabel: `Mês: ${data.monthLabel}`,
    institution: "Instituição: Promoon",
    location: "Local: Rua Nicácio Riquelme, 220 – Curitiba",
    columns,
    pages,
    qr: makeQr(options.qrUrl),
  };
}

const escape = (value: string) => normalizeDisplayText(value)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function promoonAttendanceSheetHtml(data: ClassRosterPdfData, options: PromoonAttendancePdfOptions) {
  const sheet = buildPromoonAttendanceSheet(data, options);
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4 landscape; margin: 0; }
    body { margin: 0; font: 8pt Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { padding: 21pt 17pt 12pt; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; }
    header { height: 111pt; text-align: center; position: relative; }
    .logo { display: block; width: 198pt; height: auto; margin: 0 auto; }
    h1 { color: #008785; font-size: 14pt; margin: 2pt 90pt 2pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta { display: flex; gap: 19pt; justify-content: center; line-height: 12pt; }
    .qr { position: absolute; top: 0; right: 8pt; width: 70pt; text-align: center; font-size: 7pt; }
    .qr svg { display: block; width: 70pt; height: 70pt; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: .55pt solid #000; height: 13.55pt; padding: 0 1pt; box-sizing: border-box; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    th { background: #d2eceb; text-transform: uppercase; }
    td, th { text-align: center; }
    td:nth-child(2), th:nth-child(2) { text-align: left; padding-inline: 4pt; }
    footer { display: flex; align-items: flex-end; justify-content: space-between; margin-top: 18pt; font-size: 7pt; }
    .signature { border-top: .55pt solid #000; width: 232pt; padding-top: 3pt; text-align: center; }
  </style>
</head>
<body>
  ${sheet.pages.map((rows, index) => `<section class="sheet">
    <header>
      <img class="logo" alt="Promoon Associação Esportiva" src="${escape(options.logoSource)}" />
      <h1>${escape(sheet.title)}</h1>
      <div class="meta"><span>${escape(sheet.classLabel)}</span><span>${escape(sheet.monthLabel)}</span></div>
      <div class="meta"><span>${escape(sheet.institution)}</span><span>${escape(sheet.location)}</span></div>
      ${index === 0 ? `<div class="qr"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${sheet.qr.viewBox}" shape-rendering="crispEdges"><path d="${sheet.qr.path}" fill="#000" /></svg>Abrir chamada</div>` : ""}
    </header>
    <table>
      <colgroup>${sheet.columns.map(column => `<col style="width:${column.width}%" />`).join("")}</colgroup>
      <thead><tr>${sheet.columns.map(column => `<th scope="col">${escape(column.label)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
    <footer><span>${promoonFooterNote}</span><span class="signature">Assinatura do professor</span></footer>
  </section>`).join("")}
</body>
</html>`;
}
