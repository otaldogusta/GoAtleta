import createQrCode from "qrcode-generator";
import {
  attendanceSheetColumnWidths,
  attendanceSheetGrid,
  attendanceSheetPageCount,
  attendanceSheetPageRowCount,
  attendanceSheetQrBox,
  attendanceSheetRegistrationMarks,
  attendanceSheetRowsPerPage,
} from "../../core/attendance-sheet";
import { normalizeDisplayText } from "../../utils/text-normalization";
import type { AttendanceSheetPdfOptions, ClassRosterPdfData } from "./class-roster";

export const attendanceSheetFooterNote = "C = compareceu · F = faltou · Experimentais nas linhas livres.";
export { attendanceSheetPageSize } from "../../core/attendance-sheet";

function makeQr(url: string) {
  const code = createQrCode(0, "M");
  code.addData(url, "Byte");
  code.make();
  const modules = code.getModuleCount();
  const quietZone = attendanceSheetQrBox.quietZone;
  const path: string[] = [];
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules; column++) {
      if (code.isDark(row, column)) path.push(`M${column + quietZone} ${row + quietZone}h1v1h-1z`);
    }
  }
  return { viewBox: `0 0 ${modules + 2 * quietZone} ${modules + 2 * quietZone}`, path: path.join("") };
}

export function buildAttendanceSheet(data: ClassRosterPdfData, options: AttendanceSheetPdfOptions) {
  const widths = attendanceSheetColumnWidths(data.monthDays.length);
  const columns = ["Nº", "Nome", ...data.monthDays.map(day => String(day).padStart(2, "0")), "Observações"]
    .map((label, index) => ({ label, width: widths[index] }));
  const pageCount = attendanceSheetPageCount(data.rows.length);
  const pages = Array.from({ length: pageCount }, (_, pageIndex) => {
    const start = pageIndex * attendanceSheetRowsPerPage;
    const rows = Array.from({ length: attendanceSheetPageRowCount(data.rows.length, pageIndex) }, (_, index) => {
      const row = data.rows[start + index];
      const marks = data.monthDays.map(day => {
        const mark = data.includeAttendance !== false ? row?.attendance?.[day] : undefined;
        return mark === "P" ? "C" : mark === "F" ? "F" : "";
      });
      return [String(start + index + 1), row?.studentName ?? "", ...marks, ""];
    });
    return {
      rows,
      registrationMarks: options.photoCompatible ? attendanceSheetRegistrationMarks(pageIndex, pageCount > 1) : [],
      label: pageCount > 1 ? `Página ${pageIndex + 1} de ${pageCount}` : "",
    };
  });
  const professor = data.coachName.trim();
  const hours = data.timeLabel.trim().replace(/:00\b/g, "h").replace(" - ", " às ");
  const className = data.className.trim().replace(/^Turma\s+/i, "");
  const weekdays = data.daysLabel.replace(/\bSab\b/g, "Sábado");
  const includeWeekdays = weekdays && weekdays !== "-" && !className.toLocaleLowerCase("pt-BR").includes(weekdays.toLocaleLowerCase("pt-BR"));
  const institution = options.institutionLabel?.trim();
  const unit = data.unitLabel.trim();
  return {
    title: professor && professor !== "Professor não definido" ? `LISTA DE CHAMADA | PROF. ${professor.toLocaleUpperCase("pt-BR")}` : "LISTA DE CHAMADA",
    classLabel: `Turma: ${[includeWeekdays ? weekdays : "", className, hours !== "-" ? hours : ""].filter(Boolean).join(" · ")}`,
    monthLabel: `Mês: ${data.monthLabel}`,
    institutionLabel: institution ? `Instituição: ${institution}` : "",
    unitLabel: unit && unit !== "-" ? `Unidade: ${unit}` : "",
    columns,
    pages,
    qr: makeQr(options.qrUrl),
  };
}

const escape = (value: string) => normalizeDisplayText(value)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function attendanceSheetHtml(data: ClassRosterPdfData, options: AttendanceSheetPdfOptions) {
  const sheet = buildAttendanceSheet(data, options);
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4 landscape; margin: 0; }
    body { margin: 0; font: 8pt Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { position: relative; padding: ${attendanceSheetQrBox.y}pt ${attendanceSheetGrid.left}pt 12pt; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; }
    .marker { position: absolute; }
    header { height: ${attendanceSheetGrid.top - attendanceSheetQrBox.y}pt; text-align: center; position: relative; box-sizing: border-box; padding-top: 8pt; color: #142439; }
    .brand { font-weight: bold; font-size: 17pt; }
    h1 { font-size: 14pt; margin: 8pt auto 6pt; max-width: 75%; }
    h1, .meta span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta { display: flex; gap: 19pt; justify-content: center; line-height: 12pt; margin: 0 auto; max-width: 75%; }
    .meta span { min-width: 0; }
    .month { flex-shrink: 0; }
    .page-label { margin-top: 5pt; }
    .qr { position: absolute; top: 0; left: ${attendanceSheetQrBox.x - attendanceSheetGrid.left}pt; width: ${attendanceSheetQrBox.size}pt; }
    .qr svg { display: block; width: ${attendanceSheetQrBox.size}pt; height: ${attendanceSheetQrBox.size}pt; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: .55pt solid #000; height: ${attendanceSheetGrid.rowHeight}pt; padding: 0 1pt; box-sizing: border-box; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    th { background: #edf1f5; text-transform: uppercase; }
    td, th { text-align: center; }
    td:nth-child(2), th:nth-child(2) { text-align: left; padding-inline: 4pt; }
    footer { display: flex; align-items: flex-end; justify-content: space-between; margin-top: 18pt; font-size: 7pt; }
    .sheet.photo-compatible footer { margin-inline: 12pt; }
    .signature { border-top: .55pt solid #000; width: 232pt; padding-top: 3pt; text-align: center; }
  </style>
</head>
<body>
  ${sheet.pages.map(({ rows, registrationMarks, label }) => `<section class="sheet${registrationMarks.length ? " photo-compatible" : ""}">
    ${registrationMarks.map(({ x, y, size, fill }) =>
      `<span aria-hidden="true" class="marker" style="left:${x}pt;top:${y}pt;width:${size}pt;height:${size}pt;background:${fill}"></span>`).join("")}
    <header>
      <div class="brand">Go Atleta</div>
      <h1>${escape(sheet.title)}</h1>
      <div class="meta"><span>${escape(sheet.classLabel)}</span><span class="month">${escape(sheet.monthLabel)}</span></div>
      <div class="meta">${[sheet.institutionLabel, sheet.unitLabel].filter(Boolean).map(value => `<span>${escape(value)}</span>`).join("")}</div>
      ${label ? `<div class="page-label">${escape(label)}</div>` : ""}
      <div class="qr"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${sheet.qr.viewBox}" shape-rendering="crispEdges"><path d="${sheet.qr.path}" fill="#000" /></svg></div>
    </header>
    <table>
      <colgroup>${sheet.columns.map(column => `<col style="width:${column.width}%" />`).join("")}</colgroup>
      <thead><tr>${sheet.columns.map(column => `<th scope="col">${escape(column.label)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
    <footer><span>${attendanceSheetFooterNote}</span><span class="signature">Assinatura do professor</span></footer>
  </section>`).join("")}
</body>
</html>`;
}
