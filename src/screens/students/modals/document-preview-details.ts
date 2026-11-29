import type { StudentImportPlannedRow, StudentImportRow } from "../../../api/student-import";

export const documentFieldLabels: Record<string, string> = {
  cpf: "CPF do atleta",
  rg: "RG do atleta",
  guardian: "CPF do responsável",
  legacy_rg: "Correção do campo RG",
};

export const documentReviewReasons: Record<string, string> = {
  DOCUMENT_INVALID: "Confira a data de nascimento, o formato e os dígitos dos documentos na planilha.",
  DOCUMENT_ROLE_CONFLICT: "O CPF aparece associado aos dois papéis na planilha ou no cadastro. Confira se pertence ao atleta ou ao responsável.",
  DOCUMENT_IDENTITY_REVIEW: "Os dados não confirmam uma única ficha do atleta. Confira nome, nascimento e identificação.",
  DOCUMENT_HOLDER_REVIEW: "Os nomes da planilha e da ficha não confirmam o mesmo responsável. Confira o nome completo em ambos.",
  DOCUMENT_VALUE_CONFLICT: "Há documentos divergentes. Compare os dados da planilha entre si e com os da ficha.",
  DUPLICATE_INPUT: "Mais de um registro aponta para a mesma ficha ou repete um documento do atleta. Confira as ocorrências na planilha.",
  NO_DOCUMENT: "Nenhum documento informado. Confira se há CPF ou RG do atleta ou CPF do responsável na planilha.",
};

export const reviewLabels: Record<string, string> = {
  DOCUMENT_INVALID: "Documento ou data inválida",
  DOCUMENT_ROLE_CONFLICT: "Titular do CPF",
  DOCUMENT_IDENTITY_REVIEW: "Identidade do atleta",
  DOCUMENT_HOLDER_REVIEW: "Identificação do responsável",
  DOCUMENT_VALUE_CONFLICT: "Documentos divergentes",
  DUPLICATE_INPUT: "Registro duplicado",
  NO_DOCUMENT: "Documento ausente",
};

// Called only for fields the server has already classified for an update.
// Keep the source transient; only the final two characters reach the view.
function maskedSource(source: StudentImportRow | undefined, field: "cpf" | "rg" | "guardian") {
  const mixed = [source?.athleteDocument, source?.rg];
  const candidates = field === "guardian" ? [source?.guardianCpf] : field === "cpf" ? [source?.athleteCpf, ...mixed] : mixed;
  const shape = field === "rg" ? /^\d{5,9}[\dX]$/ : /^\d{11}$/;
  const value = candidates.map((item) => item?.toUpperCase().replace(/[.\s/-]/g, "")).find((item) => item && shape.test(item));
  if (!value) return "Valor indisponível na prévia";
  return (field === "rg" ? "••••••" : "•••.•••.•••-") + value.slice(-2);
}

export function proposedChanges(row: StudentImportPlannedRow, source?: StudentImportRow) {
  const fields = row.fields ?? [];
  return fields.filter((field) => field !== "legacy_rg" || !fields.includes("rg")).map((field) => {
    const label = documentFieldLabels[field] ?? "Outro campo de documento";
    const cpfInRg = field === "legacy_rg" || (field === "rg" && fields.includes("legacy_rg"));
    if (cpfInRg) return { label, before: "CPF do atleta no campo RG", after: field === "legacy_rg" ? "Campo RG vazio" : maskedSource(source, "rg") };
    if (field === "cpf" || field === "rg" || field === "guardian") {
      return { label, before: field === "rg" ? "Sem RG identificado" : "Sem CPF identificado", after: maskedSource(source, field) };
    }
    return { label, before: "Valor atual indisponível", after: "Valor proposto indisponível" };
  });
}
