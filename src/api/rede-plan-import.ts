import { requestSportParticipation } from "./student-participations";
export type RedePlanRow = { row: number; name: string; birthDate: string; plan: string };

export type RedePlanDecision = {
  row: number;
  plan: string;
  studentId: string | null;
  status: "ready" | "existing" | "identity" | "incomplete" | "ambiguous" | "inactive" | "unmapped" | "missing_plan" | "duplicate" | "plan_change";
  activities: { modality: string; category: string }[];
  classAssignment?: {
    status: "ready" | "review" | "unconfigured" | "existing";
    classId?: string;
    className?: string;
    days?: number[];
    startTime?: string;
    endTime?: string;
    unit?: string;
    reason?: "multiple_classes" | "incompatible_class" | "missing_schedule" | "ended_enrollment" | "manual_review";
  } | null;
};

export function reconcileRedePlans(organizationId: string, rows: RedePlanRow[], expected?: RedePlanDecision[]) {
  return requestSportParticipation<RedePlanDecision[]>(organizationId, "reconcile_rede_plan_import", {
    p_rows: rows, p_expected: expected ?? null,
  });
}
