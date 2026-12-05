import { assertSessionIdentity, getSessionIdentity } from "../auth/session";
import { maskCpfSafe } from "../utils/cpf";
import { safeJsonParse } from "../utils/safe-json";
import { supabaseRestRequest } from "./rest";

type StudentPersonalProfileRow = {
  cpf_masked: string | null;
  gender_identity: string | null;
};

export async function saveMyStudentPersonalProfile(
  studentId: string,
  { cpfInput, genderIdentity }: { cpfInput: string | null; genderIdentity: string | null },
) {
  const identity = getSessionIdentity();
  if (!identity.userId) throw new Error("Sessão expirada. Entre novamente.");

  let rows: StudentPersonalProfileRow[];
  try {
    rows = await supabaseRestRequest<StudentPersonalProfileRow[]>("/rpc/save_my_student_personal_profile", {
      method: "POST",
      body: { p_student_id: studentId, p_cpf_input: cpfInput, p_gender_identity: genderIdentity },
      prefer: "return=representation",
      assertContextCurrent: () => assertSessionIdentity(identity),
    });
  } catch (error) {
    const code = error instanceof Error ? safeJsonParse<{ code?: string } | null>(error.message, null)?.code : undefined;
    if (code === "23505" || code === "23P01") {
      throw new Error("Não foi possível salvar o CPF informado. Confira os dados ou fale com a coordenação.");
    }
    throw error;
  }

  const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  if (!row || (row.cpf_masked !== null && typeof row.cpf_masked !== "string") ||
      (row.gender_identity !== null && typeof row.gender_identity !== "string")) {
    throw new Error("O servidor não confirmou o salvamento dos dados pessoais.");
  }

  const cpfMasked = row.cpf_masked ?? "";
  const savedGenderIdentity = row.gender_identity ?? "";
  if ((cpfMasked && !/^\*\*\*\.\*\*\*\.\*\*\*-\d{2}$/.test(cpfMasked)) ||
      (cpfInput !== null && cpfMasked !== maskCpfSafe(cpfInput)) ||
      (genderIdentity !== null && savedGenderIdentity !== genderIdentity)) {
    throw new Error("O servidor não confirmou o salvamento dos dados pessoais.");
  }
  return { cpfMasked, genderIdentity: savedGenderIdentity };
}
