// Only normalized, transient inputs reach the document reconciliation RPC.
// Neither the input records nor document hashes belong in audit logs or responses.
import { computeGuardianCpfHmac } from "./normalize.ts";

const documentText = (s: string) => s.toUpperCase().replace(/[.\s/-]/g, "");
export const isValidDocumentCpf = (digits: string): boolean => {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  for (const length of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(digits[length])) return false;
  }
  return true;
};

export function classifyAthleteDocument(raw: string): "cpf" | "rg" | "review" | "empty" {
  if (!raw.trim()) return "empty";
  const value = documentText(raw);
  if (isValidDocumentCpf(value)) return "cpf";
  if (!/^\d{5,9}[\dX]$/.test(value) || /^(\d)\1+$/.test(value) ||
      /^123456(?:7(?:8(?:9(?:0)?)?)?)?$/.test(value) ||
      isValidDocumentCpf(value.padStart(11, "0"))) return "review";
  return "rg";
}

const canonicalDate = (value: string) => {
  if (!value) return null;
  const iso = value.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(iso + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
};

export async function prepareDocumentRows(rows: Record<string, unknown>[], secret: string) {
  return await Promise.all(rows.map(async (row, index) => {
    const field = (key: string) => typeof row[key] === "string" ? (row[key] as string).trim() : "";
    const cpfRaw = documentText(field("athleteCpf")), guardian = documentText(field("guardianCpf"));
    const mixed = [field("athleteDocument"), field("rg")].filter(Boolean);
    const cpfs = new Set(cpfRaw ? [cpfRaw] : []), rgs = new Set<string>();
    let flag = "";
    if (cpfRaw && !isValidDocumentCpf(cpfRaw) || guardian && !isValidDocumentCpf(guardian)) flag = "DOCUMENT_INVALID";
    for (const raw of mixed) {
      const type = classifyAthleteDocument(raw);
      if (type === "cpf") cpfs.add(documentText(raw));
      else if (type === "rg") rgs.add(documentText(raw));
      else flag = "DOCUMENT_INVALID";
    }
    if (cpfs.size > 1 || rgs.size > 1) flag = "DOCUMENT_VALUE_CONFLICT";
    const cpf = [...cpfs][0] || null, rg = [...rgs][0] || null;
    if (cpf && cpf === guardian) flag = "DOCUMENT_ROLE_CONFLICT";
    if (field("birthDate") && !canonicalDate(field("birthDate"))) flag = "DOCUMENT_INVALID";
    if (["athleteCpf","guardianCpf","athleteDocument","rg","birthDate"].some(
      key => row[key] != null && typeof row[key] !== "string"
    )) flag = "DOCUMENT_INVALID";
    if (!flag && !cpf && !rg && !guardian) flag = "NO_DOCUMENT";
    return {
      n: row.sourceRowNumber ?? index + 1,
      name: field("name"), birth: canonicalDate(field("birthDate")), guardian_name: field("guardianName"),
      ra: field("ra") || null, external_id: field("externalId") || null,
      cpf: flag ? null : cpf, rg: flag ? null : rg, guardian_cpf: flag ? null : guardian || null,
      guardian_hmac: !flag && guardian ? await computeGuardianCpfHmac(guardian, secret) : null,
      athlete_as_guardian_hmac: !flag && cpf ? await computeGuardianCpfHmac(cpf, secret) : null,
      flag: flag || null,
    };
  }));
}
