import { assertSessionIdentity, getSessionIdentity } from "../auth/session";
import { getActiveOrganizationId, getReadCacheGeneration } from "../db/client";
import { supabaseRestRequest } from "./rest";

export type SportParticipationKey = { modality: string; category: string };
export type StudentParticipation = SportParticipationKey & {
  source: "manual" | "plan";
  plans: string[];
};
export type StudentParticipations = {
  plans: string[];
  participations: StudentParticipation[];
  excluded: SportParticipationKey[];
};

export async function requestSportParticipation<T>(orgId: string, name: string, body: Record<string, unknown>): Promise<T> {
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  const assertContextCurrent = () => {
    assertSessionIdentity(identity);
    if (getReadCacheGeneration() !== generation) throw new Error("Selecione a instituição novamente.");
  };
  if (!orgId || await getActiveOrganizationId() !== orgId) {
    throw new Error("Selecione a instituição novamente.");
  }
  assertContextCurrent();
  return supabaseRestRequest<T>("/rpc/" + name, {
    method: "POST", body: { ...body, p_org: orgId }, assertContextCurrent,
  });
}

export const getStudentParticipations = (orgId: string, studentId: string) =>
  requestSportParticipation<StudentParticipations>(orgId, "get_student_participations", { p_student: studentId });

export const setStudentParticipation = (
  orgId: string, studentId: string, item: SportParticipationKey, mode: "include" | "exclude" | "automatic",
) => requestSportParticipation<void>(orgId, "set_student_participation", {
  p_student: studentId, p_modality: item.modality, p_category: item.category, p_mode: mode,
});

export const getRedePlanParticipations = (orgId: string, plan: string) =>
  requestSportParticipation<SportParticipationKey[]>(orgId, "get_rede_plan_participations", { p_plan: plan });

export const setRedePlanParticipations = (
  orgId: string, plan: string, items: SportParticipationKey[], expected: SportParticipationKey[],
) => requestSportParticipation<void>(orgId, "set_rede_plan_participations", { p_plan: plan, p_items: items, p_expected: expected });

export const removeStudentRedePlan = (orgId: string, studentId: string, plan: string) =>
  requestSportParticipation<void>(orgId, "remove_student_rede_plan", { p_student: studentId, p_plan: plan });

export const getRedePlanClassIds = (orgId: string, plan: string) =>
  requestSportParticipation<string[]>(orgId, "get_rede_plan_class_ids", { p_plan: plan });

export const setRedePlanClassIds = (orgId: string, plan: string, classIds: string[], expected: string[]) =>
  requestSportParticipation<void>(orgId, "set_rede_plan_class_ids", { p_plan: plan, p_class_ids: classIds, p_expected: expected });
