import { normalizeDisplayText } from "../../utils/text-normalization";

export type AttendanceSheetPdfOptions = {
  qrUrl: string;
  photoCompatible?: boolean;
  institutionLabel?: string;
};

export type ClassRosterRow = {
  index: number;
  studentName: string;
  birthDate: string;
  collegeCourse?: string;
  contactLabel: string;
  contactPhone: string;
  attendance?: Record<number, "P" | "F" | "-" | "">;
  total?: number;
};

export type ClassRosterPdfData = {
  title: string;
  className: string;
  ageBand: string;
  unitLabel: string;
  daysLabel: string;
  timeLabel: string;
  monthLabel: string;
  exportDate: string;
  mode: "full" | "whatsapp";
  includeAttendance?: boolean;
  includeBirthDate?: boolean;
  includeCourse?: boolean;
  includeContact?: boolean;
  includeFundamentals?: boolean;
  totalStudents: number;
  monthDays: number[];
  fundamentals: string[];
  fundamentalKeys?: string[];
  fundamentalsByDay?: Record<number, string[]>;
  periodizationLabel: string;
  coachName: string;
  rows: ClassRosterRow[];
  attendanceSheet?: AttendanceSheetPdfOptions;
};

const asText = (value: unknown) => {
  if (typeof value === "string") return normalizeDisplayText(value);
  if (value === null || value === undefined) return "";
  return normalizeDisplayText(String(value));
};

const esc = (value: string) =>
  asText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const classRosterHtml = (data: ClassRosterPdfData) => {
  const showAttendance = data.includeAttendance !== false;
  const showBirthDate = data.includeBirthDate !== false;
  const showCourse = data.includeCourse === true;
  const showContact = data.includeContact === true;
  const showFundamentals = data.includeFundamentals !== false;
  const fixedCols =
    22 +
    150 +
    (showBirthDate ? 56 : 0) +
    (showCourse ? 96 : 0) +
    (showContact ? 104 : 0) +
    (showAttendance ? 44 : 0);
  const dayCount = Math.max(1, data.monthDays.length);
  const emptyCols =
    2 +
    (showBirthDate ? 1 : 0) +
    (showCourse ? 1 : 0) +
    (showContact ? 1 : 0) +
    (showAttendance ? data.monthDays.length + 1 : 0);
  const dayHeaderCells = showAttendance
    ? data.monthDays.map((day) => `<th class="col-day">${day}</th>`).join("")
    : "";
  const headerCells = `
      <th class="col-index">#</th>
      <th class="col-name">Atletas</th>
      ${showBirthDate ? `<th class="col-birth">Nasc</th>` : ""}
      ${showCourse ? `<th class="col-course">Curso</th>` : ""}
      ${showContact ? `<th class="col-contact">Contato</th>` : ""}
      ${showAttendance ? `${dayHeaderCells}<th class="col-total">Total</th>` : ""}
    `;

  const minRows = 20;
  const paddedRows: ClassRosterRow[] =
    data.rows.length >= minRows
      ? data.rows
      : [
          ...data.rows,
          ...Array.from({ length: minRows - data.rows.length }, (_, idx) => ({
            index: data.rows.length + idx + 1,
            studentName: "",
            birthDate: "",
            collegeCourse: "",
            contactLabel: "",
            contactPhone: "",
            attendance: undefined,
            total: undefined,
          })),
        ];

  const rows = paddedRows
    .map((row, rowIndex) => {
      const isEmpty = !row.studentName;
      const dayCells = showAttendance
        ? data.monthDays
            .map((day) => {
              const value = row.attendance?.[day] ?? "";
              return `<td class="col-day">${value}</td>`;
            })
            .join("")
        : "";
      const totalCell = showAttendance && typeof row.total === "number" ? String(row.total) : "";
      const rowCells = [
        `<td class="col-index">${row.index}</td>`,
        `<td class="col-name">${esc(row.studentName)}</td>`,
        showBirthDate
          ? `<td class="col-birth">${isEmpty ? "" : esc(row.birthDate ?? "-")}</td>`
          : "",
        showCourse
          ? `<td class="col-course">${isEmpty ? "" : esc(row.collegeCourse ?? "-")}</td>`
          : "",
        showContact
          ? `<td class="col-contact">${
              isEmpty ? "" : `${esc(row.contactLabel ?? "-")} ${esc(row.contactPhone ?? "")}`.trim()
            }</td>`
          : "",
        showAttendance ? `${dayCells}<td class="col-total">${totalCell}</td>` : "",
      ].join("");

      return `
        <tr class="${rowIndex % 2 === 0 ? "row-alt" : ""}">
          ${rowCells}
        </tr>
      `;
    })
    .join("");

  const fundamentalsMatrix = showFundamentals
    ? data.fundamentals
        .map((fundamental, index) => {
          const key = data.fundamentalKeys?.[index] ?? fundamental;
          const dayCells = data.monthDays
            .map((day) => {
              const active = ((data.fundamentalsByDay ?? {})[day] ?? []).includes(key);
              return `<td class="fund-cell">${active ? "X" : ""}</td>`;
            })
            .join("");
          return `
            <tr class="fund-row">
              <td class="fund-label">${esc(fundamental)}</td>
              ${dayCells}
            </tr>
          `;
        })
        .join("")
    : "";

  return `
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        @page {
          size: A4 landscape;
          margin: 20px;
        }
        body {
          font-family: -apple-system, Arial, sans-serif;
          color: #111;
        }
        h1 {
          font-size: 15px;
          margin: 0;
        }
        .sub { color: #555; line-height: 1.35; font-size: 9px; }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 16px;
          margin-bottom: 10px;
          padding-bottom: 8px;
          border-bottom: 1px solid #e6e6e6;
        }
        .header-left { flex: 1; min-width: 0; }
        .header-title {
          display: flex;
          align-items: baseline;
          gap: 10px;
        }
        .header-tag {
          font-size: 8px;
          color: #666;
          background: #f4f4f4;
          border-radius: 999px;
          padding: 2px 8px;
        }
        .header-meta {
          margin-top: 6px;
          font-size: 9px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px 10px;
        }
        .meta-item {
          display: flex;
          gap: 4px;
          min-width: 0;
          max-width: 100%;
        }
        .meta-sep {
          color: #bbb;
          font-weight: 700;
        }
        .meta-label {
          color: #666;
          font-weight: 700;
          white-space: nowrap;
        }
        .meta-value { color: #555; min-width: 0; overflow-wrap: anywhere; }
        .header-right {
          width: 200px;
          text-align: right;
        }
        .badge {
          display: inline-block;
          padding: 4px 8px;
          border-radius: 999px;
          background: #f2f2f2;
          font-size: 8px;
        }
        .coach {
          margin-top: 6px;
          font-size: 9px;
          color: #444;
        }
        .layout {
          display: flex;
          gap: 26px;
          align-items: flex-start;
          width: 100%;
        }
        .left-column {
          flex: 1;
          min-width: 0;
        }
        .right-column {
          width: 250px;
          flex-shrink: 0;
        }

        table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        th, td {
          border: 1px solid #d9d9d9;
          padding: 3px 4px;
          font-size: 9px;
          vertical-align: middle;
          word-break: break-word;
        }
        .roster-table th.col-day {
          word-break: keep-all;
          white-space: nowrap;
        }
        th { background: #f2f2f2; text-align: center; }
        .col-index { width: 22px; text-align: center; }
        .col-birth { width: 56px; text-align: center; }
        .col-course { width: 96px; text-align: left; }
        .col-contact { width: 104px; }
        .col-total {
          width: 44px;
          text-align: center;
          white-space: nowrap;
          word-break: keep-all;
          hyphens: none;
        }
        .col-name { width: 150px; text-align: left; }
        .roster-table .col-day {
          text-align: center;
          width: calc((100% - var(--fixed-cols)) / var(--day-count));
          white-space: nowrap;
        }
        .row-alt { background: #fafafa; }

        .block {
          border: 1px solid #ddd;
          border-radius: 10px;
          padding: 12px;
          background: #fafafa;
        }
        .block-title {
          font-size: 12px;
          font-weight: 700;
          margin-bottom: 8px;
        }
        .fund-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          background: #fff;
          border: 1px solid #d9d9d9;
          border-radius: 8px;
          overflow: hidden;
        }
        .fund-table th,
        .fund-table td {
          border: 1px solid #d9d9d9;
          padding: 4px 5px;
          font-size: 9px;
          vertical-align: middle;
        }
        .fund-table thead th {
          background: #f2f2f2;
          font-weight: 700;
          text-align: center;
        }
        .fund-label {
          width: 108px;
          text-align: left;
          font-weight: 700;
        }
        .fund-day {
          width: calc((100% - 108px) / var(--fund-day-count));
          text-align: center;
          white-space: nowrap;
        }
        .fund-cell {
          text-align: center;
          font-weight: 700;
          letter-spacing: 0.25px;
        }
        .notes {
          margin-top: 18px;
          min-height: 140px;
          background: #fff;
        }
        .notes-line {
          border-bottom: 1px dashed #ddd;
          height: 18px;
        }

        .footer {
          margin-top: 14px;
          font-size: 10px;
          color: #666;
          display: flex;
          justify-content: space-between;
          border-top: 1px dashed #ddd;
          padding-top: 6px;
        }
      </style>
    </head>

    <body>
      <div class="header">
        <div class="header-left">
          <div class="header-title">
            <h1>${esc(data.title)}</h1>
            ${data.ageBand ? `<span class="header-tag">${esc(data.ageBand)}</span>` : ""}
          </div>
          <div class="header-meta">
            <div class="meta-item">
              <span class="meta-label">Turma:</span>
              <span class="meta-value">${esc(data.className)}</span>
            </div>
            <span class="meta-sep">|</span>
            <div class="meta-item">
              <span class="meta-label">Unidade:</span>
              <span class="meta-value">${esc(data.unitLabel ?? "-")}</span>
            </div>
            <span class="meta-sep">|</span>
            <div class="meta-item">
              <span class="meta-label">Dias:</span>
              <span class="meta-value">${esc(data.daysLabel ?? "-")}</span>
            </div>
            <span class="meta-sep">|</span>
            <div class="meta-item">
              <span class="meta-label">Horário:</span>
              <span class="meta-value">${esc(data.timeLabel ?? "-")}</span>
            </div>
            <span class="meta-sep">|</span>
            <div class="meta-item">
              <span class="meta-label">Mês:</span>
              <span class="meta-value">${esc(data.monthLabel)}</span>
            </div>
          </div>
        </div>
        <div class="header-right">
          ${data.periodizationLabel ? `<div class="badge">${esc(data.periodizationLabel)}</div>` : ""}
          ${data.coachName ? `<div class="coach"><strong>Professor:</strong> ${esc(data.coachName)}</div>` : ""}
        </div>
      </div>

      <div class="layout">
        <div class="left-column">
          <table class="roster-table" style="--day-count:${dayCount}; --fixed-cols:${fixedCols}px">
            <thead>
              <tr>
                ${headerCells}
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="${emptyCols}" class="sub"> </td></tr>`}
            </tbody>
          </table>
          <div class="footer">
            <div>Exportado em ${esc(data.exportDate)}</div>
            <div>Total de alunos: ${data.totalStudents}</div>
          </div>
        </div>

        <div class="right-column">
          ${showFundamentals ? `
          <div class="block">
            <div class="block-title">Fundamentos trabalhados</div>
            <table class="fund-table" style="--fund-day-count:${Math.max(1, data.monthDays.length)}">
              <thead>
                <tr>
                  <th class="fund-label">Fundamento</th>
                  ${data.monthDays
                    .map((day) => `<th class="fund-day">${day}</th>`)
                    .join("")}
                </tr>
              </thead>
              <tbody>
                ${fundamentalsMatrix ||
                  `<tr><td class="fund-label">Sem fundamentos</td>${data.monthDays
                    .map(() => `<td class="fund-cell"></td>`)
                    .join("")}</tr>`}
              </tbody>
            </table>
          </div>
          ` : ""}
          <div class="block notes">
            <div class="block-title">Observações</div>
            ${Array.from({ length: 8 }).map(() => `<div class="notes-line"></div>`).join("")}
          </div>
        </div>
      </div>
    </body>
  </html>
  `;
};
