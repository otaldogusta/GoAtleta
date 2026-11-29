import { supabaseRestRequest } from "./rest";
import { validateCpf } from "../utils/cpf";
import { getValidAccessToken } from "../auth/session";
import { getActiveOrganizationId } from "../db/client";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

type Scope = { organizationId: string; studentId: string };
export type AdditionalGuardian = { id: string; name: string; cpfSuffix: string };
export class GuardianAccessDenied extends Error {}
export class GuardianAlreadyRegistered extends Error {}

export const validAdditionalGuardianName = (value: string) =>
  value.trim().length <= 160 && /^\S+\s+\S/u.test(value.trim());

function guardianRow(value: unknown): AdditionalGuardian {
  const row = value as { id?: unknown; name?: unknown; cpf_last4?: unknown } | null;
  if (!row || typeof row.id !== "string" || !row.id || typeof row.name !== "string" ||
    typeof row.cpf_last4 !== "string" || !/^\d{4}$/.test(row.cpf_last4)) {
    throw new Error("Resposta de cadastro inválida.");
  }
  return { id: row.id, name: row.name, cpfSuffix: row.cpf_last4 };
}

async function assertOrganization(scope: Scope, assertCurrent: () => void) {
  assertCurrent();
  if (!scope.organizationId || !scope.studentId || await getActiveOrganizationId() !== scope.organizationId) throw new GuardianAccessDenied();
  assertCurrent();
}

export async function listAdditionalGuardians(scope: Scope, assertCurrent: () => void): Promise<AdditionalGuardian[]> {
  await assertOrganization(scope, assertCurrent);
  try {
    const rows = await supabaseRestRequest<unknown>("/rpc/list_student_additional_guardians", {
      method: "POST",
      body: { p_organization_id: scope.organizationId, p_student_id: scope.studentId },
      assertContextCurrent: assertCurrent,
    });
    assertCurrent();
    if (!Array.isArray(rows)) throw new Error("Resposta de cadastro inválida.");
    return rows.map(guardianRow);
  } catch (error) {
    let code: string | undefined;
    if (error instanceof Error) {
      try { code = JSON.parse(error.message)?.code; } catch { /* Non-PostgREST response. */ }
    }
    if (code === "42501") throw new GuardianAccessDenied();
    throw new Error("Não foi possível acessar o cadastro de responsáveis.");
  }
}

export async function addAdditionalGuardian(scope: Scope, name: string, cpf: string, assertCurrent: () => void) {
  const digits = cpf.replace(/[.\s-]/g, "");
  if (!validAdditionalGuardianName(name) || !/^\d{11}$/.test(digits) || !validateCpf(digits)) {
    throw new Error("Confira o nome completo e o CPF.");
  }
  await assertOrganization(scope, assertCurrent);
  const token = await getValidAccessToken();
  assertCurrent();
  if (!token) throw new GuardianAccessDenied();
  const response = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/student-additional-guardian`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ organizationId: scope.organizationId, studentId: scope.studentId, name: name.trim(), cpf: digits }),
  });
  const row = await response.json().catch(() => null);
  assertCurrent();
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new GuardianAccessDenied();
    if (row?.code === "23505") throw new GuardianAlreadyRegistered();
    throw new Error("Não foi possível salvar o responsável.");
  }
  return guardianRow(row);
}
