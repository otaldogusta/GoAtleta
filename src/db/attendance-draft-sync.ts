import { clearAttendanceDraftIfCurrent, listOfflineAttendanceDrafts, markAttendanceDraftConflict } from "./attendance-draft";
import type { AttendanceDraftEdit, AttendanceDraftScope } from "./attendance-draft";
import { supabasePost } from "./client";
import { getPendingAttendanceRecords } from "./pending-attendance";
import { capturePendingWriteContext } from "./pending-write-identity";
import type { PendingWriteContext } from "./pending-write-identity";
import { refreshSessionFromSyncedAttendance } from "./students";

function applyAttendanceEdits(scope: AttendanceDraftScope, edits: readonly Omit<AttendanceDraftEdit, "offline">[], context: PendingWriteContext) {
  return supabasePost("/rpc/apply_attendance_draft", {
    p_org_id: scope.origin.organizationId,
    p_class_id: scope.classId,
    p_date: scope.date,
    p_edits: edits.map(({ studentId, before, after }) => ({ studentId, before, after })),
  }, undefined, context.identity);
}

export async function saveReviewedAttendanceEdits(scope: AttendanceDraftScope, edits: readonly Omit<AttendanceDraftEdit, "offline">[]) {
  const context = await capturePendingWriteContext(undefined, scope.origin);
  if (await getPendingAttendanceRecords(scope.classId, scope.date)) {
    throw new Error("A chamada tem alterações aguardando sincronização. Tente novamente depois.");
  }
  if (edits.length) {
    await applyAttendanceEdits(scope, edits, context);
    await refreshSessionFromSyncedAttendance(scope.classId, scope.date, context).catch(() => undefined);
  }
  return { status: "synced" as const };
}

export async function flushOfflineAttendanceDrafts() {
  let flushed = 0;
  for (const draft of await listOfflineAttendanceDrafts()) {
    const context = await capturePendingWriteContext(undefined, draft.origin);
    if (await getPendingAttendanceRecords(draft.classId, draft.date)) continue;
    try {
      await applyAttendanceEdits(draft, draft.edits, context);
    } catch (error) {
      if (error instanceof Error && /^Supabase POST error: (400|403|409)\b/.test(error.message)) {
        await markAttendanceDraftConflict(draft);
        continue;
      }
      throw error;
    }
    await clearAttendanceDraftIfCurrent(draft);
    flushed += 1;
    await refreshSessionFromSyncedAttendance(draft.classId, draft.date, context).catch(() => undefined);
  }
  return flushed;
}
