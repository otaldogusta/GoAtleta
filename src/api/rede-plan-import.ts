import { requestSportParticipation } from "./student-participations";
export type RedePlanRow = { row: number; name: string; birthDate: string; plan: string };

export type RedePlanDecision = {
  row: number;
  plan: string;
  studentId: string | null;
  status: "ready" | "existing" | "identity" | "incomplete" | "ambiguous" | "inactive" | "unmapped" | "missing_plan" | "duplicate" | "plan_change";
  activities: { modality: string; category: string }[];
};

export function reconcileRedePlans(organizationId: string, rows: RedePlanRow[], expected?: RedePlanDecision[]) {
  return requestSportParticipation<RedePlanDecision[]>(organizationId, "reconcile_rede_plan_import", {
    p_rows: rows, p_expected: expected ?? null,
  });
}
