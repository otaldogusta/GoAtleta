import type { FamilyStudentContext } from "./family-access";
import { supabaseRestRequest } from "./rest";

export type FamilyAthleteFields = {
  name: string;
  phone: string | null;
  photo_url: string | null;
  health_issue: boolean | null;
  health_issue_notes: string | null;
  medication_use: boolean | null;
  medication_notes: string | null;
  health_observations: string | null;
};

export type FamilyAthleteProfile = FamilyAthleteFields & {
  relationship_id: string;
  organization_id: string;
  student_id: string;
  can_manage_health: boolean;
};

export type FamilyAthleteScope = Pick<FamilyStudentContext, "relationshipId" | "organizationId" | "studentId">;
export type FamilyAthletePatch = Partial<FamilyAthleteFields>;

export class FamilyAthleteConflictError extends Error {}
export class FamilyAthleteAccessError extends Error {}

async function requestProfile(
  rpc: string,
  scope: FamilyAthleteScope,
  assertContextCurrent: () => void,
  data?: { p_patch: FamilyAthletePatch; p_expected: FamilyAthletePatch },
) {
  let profile: FamilyAthleteProfile;
  try {
    profile = await supabaseRestRequest<FamilyAthleteProfile>(`/rpc/${rpc}`, {
      method: "POST",
      body: { p_relationship_id: scope.relationshipId, ...data },
      assertContextCurrent,
    });
  } catch (error) {
    let code: unknown;
    if (error instanceof Error) {
      try { code = JSON.parse(error.message)?.code; } catch { /* Non-PostgREST failures retain their type. */ }
    }
    if (code === "40001") throw new FamilyAthleteConflictError();
    if (code === "42501") throw new FamilyAthleteAccessError();
    throw error;
  }
  if (profile?.relationship_id !== scope.relationshipId || profile.organization_id !== scope.organizationId ||
    profile.student_id !== scope.studentId) throw new FamilyAthleteAccessError();
  return profile;
}

export const getFamilyAthleteProfile = (scope: FamilyAthleteScope, assertCurrent: () => void) =>
  requestProfile("get_my_family_athlete_profile_v1", scope, assertCurrent);

export const updateFamilyAthleteProfile = (
  scope: FamilyAthleteScope,
  patch: FamilyAthletePatch,
  expected: FamilyAthletePatch,
  assertCurrent: () => void,
) => requestProfile("update_my_family_athlete_profile_v1", scope, assertCurrent, { p_patch: patch, p_expected: expected });
