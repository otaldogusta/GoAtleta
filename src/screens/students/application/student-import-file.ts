import type { StudentImportRow } from "../../../api/student-import";
import type { RedePlanRow } from "../../../api/rede-plan-import";
import { validateCpf } from "../../../utils/cpf";

export type ImportFileMode = "standard" | "documents" | "choice";
export type ParsedStudentImport = { rows: StudentImportRow[]; mode: ImportFileMode; planRows?: RedePlanRow[] };

const aliases: Partial<Record<keyof StudentImportRow, string[]>> = {
  externalId: ["externalid", "external id", "id externo", "id legado"],
  name: ["nome", "name", "aluno", "atleta", "nome aluno", "nome atleta", "nome completo", "nome completo aluno", "nome completo atleta"],
  ra: ["ra", "r a", "registro academico", "matricula", "matricula aluno"],
  birthDate: ["nascimento", "data nasc", "data nascimento", "dt nascimento", "birthdate", "birth date"],
  rg: ["rg", "rg aluno", "rg atleta"],
  athleteCpf: ["cpf", "cpf aluno", "cpf atleta", "athletecpf"],
  athleteDocument: ["doc", "documento", "documento aluno", "documento atleta", "cpf rg", "rg cpf", "cpf rg aluno", "rg cpf aluno", "cpf rg atleta", "rg cpf atleta", "athletedocument"],
  classId: ["classid", "class id", "id turma"],
  className: ["turma", "nome turma", "categoria", "classname", "class name"],
  unit: ["unidade", "polo", "local", "unit"],
  guardianName: ["responsavel", "nome responsavel", "guardianname", "guardian name"],
  guardianPhone: ["telefone responsavel", "fone responsavel", "celular responsavel", "guardianphone", "guardian phone"],
  guardianCpf: ["cpf responsavel", "cpf mae", "cpf pai", "guardiancpf", "guardian cpf"],
  phone: ["telefone", "celular", "phone"],
  loginEmail: ["email", "e mail", "email aluno", "loginemail", "login email"],
};

const headerKey = (value: string) => value.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").filter((word) => !["do", "da", "de"].includes(word)).join(" ");

type ColumnKey = Exclude<keyof StudentImportRow, "sourceRowNumber">;
const columns = new Map<string, ColumnKey>();
for (const [key, names] of Object.entries(aliases)) {
  for (const name of names) columns.set(name, key as ColumnKey);
}
const positionalKeys: ColumnKey[] = [
  "name", "ra", "birthDate", "rg", "className", "unit", "guardianName",
  "guardianPhone", "guardianCpf", "phone", "loginEmail",
];

const normalizeDate = (value: string) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return raw;
};

const detectCsvDelimiter = (value: string) => {
  const firstLine =
    value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? "";
  const semicolonCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  return semicolonCount > commaCount ? ";" : ",";
};

const parseDelimitedRows = (value: string, delimiter: "," | ";"): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (inQuotes) {
      if (char === '"' && value[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows;
};

export const parseCsvRows = (value: string): string[][] =>
  parseDelimitedRows(value.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), detectCsvDelimiter(value));

// Only conventional RG values may travel through the original create-or-update flow.
function needsDocumentReview(rg: string) {
  const compact = rg.replace(/[.\s-]/g, "").toUpperCase();
  return !/^\d{5,9}[\dX]$/.test(compact) || /^(.)\1+$/.test(compact) ||
    (/^\d+$/.test(compact) && validateCpf(compact.padStart(11, "0")));
}

export function parseStudentImportMatrix(matrix: string[][]): ParsedStudentImport {
  const nonempty = matrix.filter((row) => row.some((cell) => cell.trim()));
  if (!nonempty.length) return { mode: "standard", rows: [] };
  const headers = nonempty[0].map(headerKey);
  const found = headers.map((header) => columns.get(header));
  const usesHeader = found.includes("name") || found.filter(Boolean).length >= 2;
  const keys = usesHeader ? found : positionalKeys;
  if (usesHeader && !keys.includes("name")) throw new Error("Identifique a coluna com o nome do atleta.");
  if (usesHeader && new Set(found.filter(Boolean)).size !== found.filter(Boolean).length) {
    throw new Error("Mais de uma coluna corresponde ao mesmo campo. Confira os cabeçalhos da planilha.");
  }
  const rows: StudentImportRow[] = [];
  const planColumn = usesHeader ? headers.indexOf("plano escolhido") : -1;
  if (planColumn >= 0 && headers.lastIndexOf("plano escolhido") !== planColumn) {
    throw new Error("Mais de uma coluna de plano escolhido. Confira os cabeçalhos da planilha.");
  }
  const planRows: RedePlanRow[] = [];
  for (const [index, cells] of (usesHeader ? nonempty.slice(1) : nonempty).entries()) {
    const row: StudentImportRow = { sourceRowNumber: index + 1 };
    for (const [i, key] of keys.entries()) {
      const value = cells[i]?.trim();
      if (key && value) row[key] = key === "birthDate" ? normalizeDate(value) : value;
    }
    rows.push(row);
    if (planColumn >= 0) planRows.push({
      row: index + 1, name: row.name ?? "", birthDate: row.birthDate ?? "", plan: cells[planColumn]?.trim() ?? "",
    });
  }
  const isRedeExport = headers.includes("nome atleta") && headers.includes("data nascimento") &&
    headers.includes("cpf responsavel") && (headers.includes("plano escolhido") || headers.includes("data inicio contrato"));
  if (isRedeExport || (usesHeader && (keys.includes("athleteDocument") || keys.includes("athleteCpf"))) ||
      rows.some((r) => r.rg && needsDocumentReview(r.rg))) {
    return { mode: "documents", rows, ...(planRows.length ? { planRows } : {}) };
  }
  const hasDocuments = usesHeader ? keys.includes("rg") || keys.includes("guardianCpf")
    : rows.some((r) => r.rg || r.guardianCpf);
  return { mode: hasDocuments ? "choice" : "standard", rows: hasDocuments ? rows : rows.filter((row) => row.name),
    ...(planRows.length ? { planRows } : {}) };
}
