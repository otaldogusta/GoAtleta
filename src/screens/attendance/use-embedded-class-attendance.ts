import { scheduleEffectTask } from "../../hooks/schedule-effect-task";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { rememberAttendanceResumeTarget } from "../../db/attendance-resume";

import { getStudentPhotoAccessUrl } from "../../api/student-photo-storage";
import type { AttendanceRecord } from "../../core/models";
import { smartSync } from "../../core/smart-sync";
import {
  applyAttendanceDraftEdits, attendanceDraftValue, clearAttendanceDraftIfCurrent, discardAttendanceDraft,
  getAttendanceDraft, onAttendanceDraftAcknowledged, sameAttendanceDraftValue, setAttendanceDraftEdit,
  type AttendanceDraft, type AttendanceDraftScope, type OwnedAttendanceDraft,
} from "../../db/attendance-draft";
import { saveReviewedAttendanceEdits } from "../../db/attendance-draft-sync";
import { useIsOnline } from "../../hooks/use-is-online";
import { useAttendanceDateGuard } from "./use-attendance-date-guard";
import { loadEmbeddedAttendance, saveAttendanceRecords, type AttendanceEditorStudent } from "../../db/seed";
import type { getCachedAttendanceEditor } from "../../db/students";
import {
  countMarkedAttendanceStudents,
  mergeAttendanceRecordsPreservingOpaque,
  resolveAttendanceStudentsForDate,
} from "./attendance-roster";

export type EmbeddedAttendanceStatus = "presente" | "faltou" | undefined;
export type EmbeddedAttendanceDetails = { note: string; painScore: number };
export type EmbeddedAttendanceStudent = AttendanceEditorStudent;
export type AttendancePhotoTarget = { classId: string; organizationId: string; userId: string; date: string };
export type AttendancePhotoStatus = { studentId: string; status: NonNullable<EmbeddedAttendanceStatus> };

type UseEmbeddedClassAttendanceParams = {
  classId: string;
  date: string;
  enabled: boolean;
  onGoToday?: (date: string) => void;
  localSnapshot?: NonNullable<Awaited<ReturnType<typeof getCachedAttendanceEditor>>>;
  localExpiresAt?: number;
};

// Keep just the latest local timing for each milestone in the Performance timeline.
function recordAttendanceTiming(name: string, start: number | undefined) {
  if (start === undefined || !globalThis.performance?.measure) return;
  try {
    performance.clearMeasures(name);
    performance.measure(name, { start, end: performance.now() });
  } catch {
    // Some native runtimes only support named marks.
  }
}

const emptyStatusMap = (students: EmbeddedAttendanceStudent[]) => Object.fromEntries(students.map((student) => [student.id, undefined])) as Record<string, EmbeddedAttendanceStatus>;

const emptyDetailsMap = (students: EmbeddedAttendanceStudent[]) => Object.fromEntries(students.map((student) => [student.id, { note: "", painScore: 0 }])) as Record<string, EmbeddedAttendanceDetails>;

export async function resolveEmbeddedAttendanceStudentPhotos<Student extends EmbeddedAttendanceStudent>(
  students: Student[],
  resolvePhotoAccessUrl: (photoUrl: string | null | undefined) => Promise<string | null> = getStudentPhotoAccessUrl,
) {
  return Promise.all(
    students.map(async (student) => {
      if (!student.photoUrl?.trim()) return student;
      try {
        const photoUrl = await resolvePhotoAccessUrl(student.photoUrl);
        return { ...student, photoUrl: photoUrl ?? undefined };
      } catch {
        return { ...student, photoUrl: undefined };
      }
    }),
  );
}

const sameStatusMap = (left: Record<string, EmbeddedAttendanceStatus>, right: Record<string, EmbeddedAttendanceStatus>) => {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if ((left[key] ?? undefined) !== (right[key] ?? undefined)) return false;
  }
  return true;
};

const sameDetailsMap = (left: Record<string, EmbeddedAttendanceDetails>, right: Record<string, EmbeddedAttendanceDetails>) => {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if ((left[key]?.note ?? "") !== (right[key]?.note ?? "")) return false;
    if ((left[key]?.painScore ?? 0) !== (right[key]?.painScore ?? 0)) return false;
  }
  return true;
};

const DRAFT_CONFLICT = "A chamada foi alterada no servidor. Revise o rascunho antes de salvar.";
const DRAFT_WRITE_FAILED = "Não foi possível guardar o rascunho no dispositivo.";

type AttendanceDraftWrite = {
  operation: Promise<AttendanceDraft | null>;
  offline: boolean;
};

type AttendanceEditorScope = AttendanceDraftScope & {
  assertCurrent: () => Promise<void>;
  visibleStudentIds: Set<string>;
  offline: boolean;
  draft: OwnedAttendanceDraft | null;
  latestWrite: Promise<AttendanceDraft | null> | null;
  discardInFlight?: Promise<AttendanceDraft | null>;
  unstoredWrites: Map<string, AttendanceDraftWrite>;
  hasPhotoReview: boolean;
  photoSaveConflict: boolean;
};

function hasAttendanceDraftConflict(draft: AttendanceDraft | null, records: Record<string, AttendanceRecord>) {
  return Boolean(draft?.conflicted || draft?.edits.some((edit) => {
    const current = attendanceDraftValue(records[edit.studentId]);
    return !sameAttendanceDraftValue(current, edit.before) && !sameAttendanceDraftValue(current, edit.after);
  }));
}

function buildEditorValues(students: EmbeddedAttendanceStudent[], records: AttendanceRecord[]) {
  const status = emptyStatusMap(students);
  const details = emptyDetailsMap(students);
  for (const record of records) {
    status[record.studentId] = record.status;
    details[record.studentId] = { note: record.note ?? "", painScore: record.painScore ?? 0 };
  }
  return { status, details };
}

export function useEmbeddedClassAttendance({ classId, date, enabled, onGoToday, localSnapshot, localExpiresAt }: UseEmbeddedClassAttendanceParams) {
  const guardDate = useAttendanceDateGuard(classId, date, enabled, onGoToday);
  const isOnline = useIsOnline();
  const latestOnline = useRef(isOnline);
  const loadRequestId = useRef(0);
  const loadedScope = useRef<AttendanceEditorScope | null>(null);
  const photoController = useRef<AbortController | null>(null);
  const loadStarted = useRef<number | undefined>(undefined);
  const markStarted = useRef<number | undefined>(undefined);
  const editorValues = useRef<ReturnType<typeof buildEditorValues>>({ status: {}, details: {} });
  const stopDraftListener = useRef<() => void>(undefined);
  const saving = useRef(false);
  const [students, setStudents] = useState<EmbeddedAttendanceStudent[]>([]);
  const [statusById, setStatusById] = useState<Record<string, EmbeddedAttendanceStatus>>({});
  const [baselineStatusById, setBaselineStatusById] = useState<Record<string, EmbeddedAttendanceStatus>>({});
  const [detailsById, setDetailsById] = useState<Record<string, EmbeddedAttendanceDetails>>({});
  const [baselineDetailsById, setBaselineDetailsById] = useState<Record<string, EmbeddedAttendanceDetails>>({});
  const [recordByStudentId, setRecordByStudentId] = useState<Record<string, AttendanceRecord>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isDraftDurable, setIsDraftDurable] = useState(true);
  const photoDateKey = `${classId}/${date}`;
  const [loadedPhotoDateKey, setLoadedPhotoDateKey] = useState<string | null>(null);
  const [photoStaged, setPhotoStaged] = useState(false);
  const [draftConflict, setDraftConflict] = useState(false);
  const [draftPendingSync, setDraftPendingSync] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!loadedScope.current || isLoading) return;
    recordAttendanceTiming("attendance.roster.commit", loadStarted.current);
    loadStarted.current = undefined;
    recordAttendanceTiming("attendance.mark.commit", markStarted.current);
    markStarted.current = undefined;
  }, [students, statusById, isLoading]);

  const load = useCallback(async function loadAttendance(): Promise<void> {
    if (!enabled || !classId || !date) return;
    const requestId = loadRequestId.current + 1;
    loadRequestId.current = requestId;
    loadStarted.current = globalThis.performance?.now?.();
    markStarted.current = undefined;
    photoController.current?.abort();
    loadedScope.current = null;
    stopDraftListener.current?.();
    stopDraftListener.current = undefined;
    setIsLoading(true);
    setLoadFailed(false);
    setError(null);
    setLoadedPhotoDateKey(null);
    setPhotoStaged(false);

    try {
      if (localSnapshot && localSnapshot.date !== date) throw new Error("Data da cópia local inválida.");
      const snapshot = localSnapshot ? { ...localSnapshot, offline: true }
        : await loadEmbeddedAttendance(classId, date, resolveAttendanceStudentsForDate);
      if (loadRequestId.current !== requestId) return;
      const draftRead = await getAttendanceDraft(classId, date).then(
        (draft) => ({ draft, available: true }),
        () => ({ draft: null, available: false }),
      );
      await snapshot.assertCurrent();
      if (loadRequestId.current !== requestId) return;

      const { draft, available } = draftRead;
      if (Platform.OS === "android" && !snapshot.offline) {
        void rememberAttendanceResumeTarget({ classId, date, origin: snapshot.origin }).catch(() => undefined);
      }
      const roster = snapshot.students;
      const visibleStudentIds = new Set(roster.map(({ id }) => id));
      const activeDraft = draft && draft.origin.userId === snapshot.origin.userId &&
        draft.origin.organizationId === snapshot.origin.organizationId
        ? { ...draft, edits: draft.edits.filter(({ studentId }) => visibleStudentIds.has(studentId)) }
        : null;
      const baseline = buildEditorValues(roster, snapshot.records);
      const effective = activeDraft
        ? buildEditorValues(roster, applyAttendanceDraftEdits(snapshot.records, activeDraft))
        : baseline;
      const nextRecordByStudentId = Object.fromEntries(snapshot.records.map((record) => [record.studentId, record]));
      const scope: AttendanceEditorScope = {
        classId, date, origin: snapshot.origin, assertCurrent: snapshot.assertCurrent,
        visibleStudentIds, offline: snapshot.offline,
        draft: activeDraft ? draft : null,
        latestWrite: null,
        unstoredWrites: new Map(),
        hasPhotoReview: false,
        photoSaveConflict: false,
      };
      loadedScope.current = scope;
      if (!localSnapshot) {
        stopDraftListener.current = onAttendanceDraftAcknowledged(scope, () => {
          const write = scope.latestWrite;
          const refresh = () => {
            if (loadedScope.current === scope && scope.latestWrite === write &&
              !scope.unstoredWrites.size && !scope.hasPhotoReview && !scope.discardInFlight && !saving.current) void loadAttendance();
          };
          if (write) void write.then(refresh, () => undefined);
          else refresh();
        });
      }
      editorValues.current = effective;
      setIsDraftDurable(available);
      if (!snapshot.offline) setLoadedPhotoDateKey(photoDateKey);
      // Private storage references must never reach Image before authorization.
      setStudents(roster.map(({ id, name }) => ({ id, name })));
      if (!localSnapshot && roster.some(student => student.photoUrl?.trim())) {
        const controller = new AbortController();
        photoController.current = controller;
        void resolveEmbeddedAttendanceStudentPhotos(roster, url =>
          getStudentPhotoAccessUrl(url, { organizationId: snapshot.origin.organizationId, signal: controller.signal }),
        ).then(async (withPhotos) => {
          if (controller.signal.aborted) return;
          await snapshot.assertCurrent();
          if (loadedScope.current === scope && !controller.signal.aborted) setStudents(withPhotos);
        }).catch(() => { /* Keep initials if the session changed. */ });
      }
      setStatusById(effective.status);
      setBaselineStatusById(baseline.status);
      setDetailsById(effective.details);
      setBaselineDetailsById(baseline.details);
      setRecordByStudentId(nextRecordByStudentId);
      const hasConflict = hasAttendanceDraftConflict(activeDraft, nextRecordByStudentId);
      setDraftConflict(hasConflict);
      setDraftPendingSync(!hasConflict && Boolean(activeDraft?.edits.some((edit) => edit.offline)));
      if (hasConflict) setError(DRAFT_CONFLICT);
      else if (!available) setError("Não foi possível ler a última cópia do rascunho no dispositivo.");
    } catch {
      if (loadRequestId.current !== requestId) return;
      setStudents([]);
      setStatusById({});
      setBaselineStatusById({});
      setDetailsById({});
      setBaselineDetailsById({});
      setRecordByStudentId({});
      setDraftPendingSync(false);
      setLoadFailed(true);
      setError("Não foi possível carregar a chamada.");
    } finally {
      if (loadRequestId.current === requestId) setIsLoading(false);
    }
  }, [classId, date, enabled, localSnapshot, photoDateKey]);

  useEffect(() => {
    const cancelStart = scheduleEffectTask(() => { void load(); });
    return () => {
      cancelStart();
      photoController.current?.abort();
      loadRequestId.current += 1;
      loadedScope.current = null;
      stopDraftListener.current?.();
      stopDraftListener.current = undefined;
    };
  }, [load]);

  useEffect(() => {
    const reconnected = !latestOnline.current && isOnline;
    latestOnline.current = isOnline;
    if (reconnected) {
      smartSync.scheduleSyncAfterWrite();
      const scope = loadedScope.current;
      if (scope?.offline && !scope.unstoredWrites.size && !scope.discardInFlight && !localSnapshot && !saving.current) void load();
    }
  }, [isOnline, load, localSnapshot]);

  const hasChanges = useMemo(() => !sameStatusMap(statusById, baselineStatusById) || !sameDetailsMap(detailsById, baselineDetailsById), [baselineDetailsById, baselineStatusById, detailsById, statusById]);

  const markedCount = useMemo(
    () => countMarkedAttendanceStudents(students, statusById),
    [statusById, students],
  );
  const hasPersistedAttendance = Object.keys(recordByStudentId).length > 0;

  const editStudent = useCallback((
    studentId: string,
    status: EmbeddedAttendanceStatus,
    details: EmbeddedAttendanceDetails,
  ) => {
    const scope = loadedScope.current;
    if (!enabled || saving.current || !scope || scope.classId !== classId || scope.date !== date ||
      (localExpiresAt !== undefined && Date.now() >= localExpiresAt * 1000) ||
      !scope.visibleStudentIds.has(studentId)) return;
    const next = {
      status: { ...editorValues.current.status, [studentId]: status },
      details: { ...editorValues.current.details, [studentId]: details },
    };
    editorValues.current = next;
    setStatusById(next.status);
    setDetailsById(next.details);
    // Keep all edits made during photo review together until Salvar chamada.
    if (scope.hasPhotoReview) return;
    const offline = scope.offline || !isOnline || globalThis.navigator?.onLine === false ||
      scope.unstoredWrites.get(studentId)?.offline === true;
    setIsDraftDurable(false);
    const input = {
      ...scope, studentId, offline,
      before: attendanceDraftValue(recordByStudentId[studentId]),
      after: status ? { status, ...details } : null,
      rebase: draftConflict && !offline,
    };
    const write = () => setAttendanceDraftEdit(input);
    const operation = scope.discardInFlight ? scope.discardInFlight.then(write, write) : write();
    scope.latestWrite = operation;
    scope.unstoredWrites.set(studentId, { operation, offline });
    void operation.then((draft) => {
      scope.draft = draft && { ...draft, origin: scope.origin };
      if (scope.unstoredWrites.get(studentId)?.operation !== operation) return;
      scope.unstoredWrites.delete(studentId);
      const durable = scope.unstoredWrites.size === 0;
      const hasOfflineEdits = Boolean(draft?.edits.some((edit) => edit.offline));
      const hasConflict = scope.photoSaveConflict || hasAttendanceDraftConflict(draft, recordByStudentId);
      if (durable && hasOfflineEdits && !hasConflict && latestOnline.current &&
        globalThis.navigator?.onLine !== false) smartSync.scheduleSyncAfterWrite();
      if (loadedScope.current === scope) {
        setIsDraftDurable(durable);
        setDraftConflict(hasConflict);
        setDraftPendingSync(!hasConflict && hasOfflineEdits);
        if (durable) setError(hasConflict ? DRAFT_CONFLICT : null);
      }
    }, () => {
      if (loadedScope.current === scope && scope.unstoredWrites.get(studentId)?.operation === operation) {
        setError(DRAFT_WRITE_FAILED);
      }
    });
  }, [classId, date, draftConflict, enabled, isOnline, localExpiresAt, recordByStudentId]);

  const setStudentStatus = useCallback((studentId: string, status: Exclude<EmbeddedAttendanceStatus, undefined>) => {
    const next = editorValues.current.status[studentId] === status ? undefined : status;
    const details = next ? editorValues.current.details[studentId] : undefined;
    const previous = editorValues.current;
    const start = globalThis.performance?.now?.();
    editStudent(studentId, next, details ?? { note: "", painScore: 0 });
    if (editorValues.current !== previous) markStarted.current = start;
  }, [editStudent]);

  const setStudentDetails = useCallback((studentId: string, details: EmbeddedAttendanceDetails) => {
    const status = editorValues.current.status[studentId];
    if (status) editStudent(studentId, status, details);
  }, [editStudent]);

  const photoReady = enabled && loadedPhotoDateKey === photoDateKey && isOnline && isDraftDurable &&
    !isLoading && !isSaving && !loadFailed && !draftConflict && !draftPendingSync;
  const stagePhotoStatuses = useCallback(async (
    target: AttendancePhotoTarget,
    marks: readonly AttendancePhotoStatus[],
    isReviewCurrent: () => boolean,
  ) => {
    const scope = loadedScope.current;
    if (!photoReady || !scope || target.classId !== scope.classId || target.date !== scope.date ||
        target.organizationId !== scope.origin.organizationId || target.userId !== scope.origin.userId) return null;
    let applied: number | null = null;
    await guardDate(async () => {
      await scope.assertCurrent();
      if (scope !== loadedScope.current || saving.current || scope.discardInFlight || scope.unstoredWrites.size ||
          scope.draft?.edits.some(edit => edit.offline) ||
          !latestOnline.current || globalThis.navigator?.onLine === false || !isReviewCurrent()) return;
      if (marks.some(({ studentId }) => !scope.visibleStudentIds.has(studentId))) return;
      const next = { ...editorValues.current.status };
      applied = 0;
      for (const { studentId, status } of marks) {
        if (next[studentId]) continue;
        next[studentId] = status;
        applied++;
      }
      if (!applied) return;
      scope.hasPhotoReview = true;
      editorValues.current = { ...editorValues.current, status: next };
      setStatusById(next);
      setPhotoStaged(true);
    });
    return applied;
  }, [guardDate, photoReady]);

  const discardChanges = useCallback(() => {
    const scope = loadedScope.current;
    if (!scope || scope.discardInFlight) return;
    const previousWrite = scope.latestWrite;
    const refreshAfterDiscard = scope.photoSaveConflict;
    scope.hasPhotoReview = false;
    scope.photoSaveConflict = false;
    setPhotoStaged(false);
    scope.unstoredWrites.clear();
    const next = { status: { ...baselineStatusById }, details: { ...baselineDetailsById } };
    editorValues.current = next;
    setStatusById(next.status);
    setDetailsById(next.details);
    setIsDraftDurable(false);
    const discard = Promise.resolve(previousWrite).catch(() => null).then(async () => {
      const draft = scope.draft;
      return draft ? discardAttendanceDraft(draft) : null;
    });
    scope.discardInFlight = discard;
    void discard.then((remaining) => {
      scope.discardInFlight = undefined;
      scope.draft = remaining && { ...remaining, origin: scope.origin };
      if (loadedScope.current !== scope || scope.latestWrite !== previousWrite) return;
      const activeDraft = remaining && {
        ...remaining,
        edits: remaining.edits.filter(({ studentId }) => scope.visibleStudentIds.has(studentId)),
      };
      if (activeDraft) {
        const effective = buildEditorValues(students, applyAttendanceDraftEdits(Object.values(recordByStudentId), activeDraft));
        editorValues.current = effective;
        setStatusById(effective.status);
        setDetailsById(effective.details);
      }
      const hasConflict = hasAttendanceDraftConflict(activeDraft, recordByStudentId);
      setIsDraftDurable(true);
      setDraftConflict(hasConflict);
      setDraftPendingSync(!hasConflict && Boolean(activeDraft?.edits.some((edit) => edit.offline)));
      setError(remaining ? "O rascunho mudou enquanto você descartava. Confira as marcações." : null);
      if (refreshAfterDiscard) void load();
    }, () => {
      scope.discardInFlight = undefined;
      if (loadedScope.current === scope && scope.latestWrite === previousWrite) {
        setError("Não foi possível descartar o rascunho no dispositivo.");
      }
    });
  }, [baselineDetailsById, baselineStatusById, load, recordByStudentId, students]);

  const save = useCallback(async () => {
    const scope = loadedScope.current;
    if (!enabled || localSnapshot || !scope || scope.classId !== classId || scope.date !== date || isLoading || saving.current || loadFailed) return null;
    saving.current = true;
    const saveStarted = globalThis.performance?.now?.();
    setIsSaving(true);
    setError(null);
    try {
      await scope.latestWrite?.catch(() => null);
      await scope.discardInFlight?.catch(() => null);
      const draft = await getAttendanceDraft(classId, date).catch(() => null);
      await scope.assertCurrent();
      if (scope !== loadedScope.current) return null;
      if (draftConflict || hasAttendanceDraftConflict(draft, recordByStudentId)) {
        setDraftConflict(true);
        setError(DRAFT_CONFLICT);
        return null;
      }
      if ([...scope.unstoredWrites.values()].some(({ offline }) => offline)) {
        setError(DRAFT_WRITE_FAILED);
        return null;
      }
      if (draft?.edits.some((edit) => edit.offline) || (draftPendingSync && !draft)) {
        // The conditional draft RPC owns this version. The older whole-day
        // replacement cannot confirm it against a concurrently changed day.
        if (latestOnline.current && globalThis.navigator?.onLine !== false) smartSync.scheduleSyncAfterWrite();
        return null;
      }
      const { status: saveStatus, details: saveDetails } = editorValues.current;
      const createdAt = new Date().toISOString();
      const nextDetails = emptyDetailsMap(students);
      const visibleRecords = students.flatMap((student) => {
        const status = saveStatus[student.id];
        if (!status) return [];
        const existing = recordByStudentId[student.id];
        const details = saveDetails[student.id] ?? { note: "", painScore: 0 };
        nextDetails[student.id] = {
          note: details.note.trim(),
          painScore: details.painScore,
        };
        return [
          {
          id: existing?.id ?? `${classId}_${student.id}_${date}`,
          classId,
          studentId: student.id,
          date,
          status,
            note: details.note.trim(),
            painScore: details.painScore,
          createdAt: existing?.createdAt ?? createdAt,
          } satisfies AttendanceRecord,
        ];
      });
      const records = mergeAttendanceRecordsPreservingOpaque(
        students.map((student) => student.id),
        visibleRecords,
        Object.values(recordByStudentId),
      );
      const savePhotoReview = scope.hasPhotoReview;
      const result = savePhotoReview
        ? await saveReviewedAttendanceEdits(scope, students.flatMap(({ id: studentId }) => {
            const before = attendanceDraftValue(recordByStudentId[studentId]);
            const status = saveStatus[studentId];
            const current = status ? { status, ...(saveDetails[studentId] ?? { note: "", painScore: 0 }) } : null;
            if (sameAttendanceDraftValue(before, current)) return [];
            const after = current && { ...current, note: current.note.trim() };
            return sameAttendanceDraftValue(before, after) ? [] : [{ studentId, before, after }];
          }))
        : await saveAttendanceRecords(classId, date, records, { origin: scope.origin });
      if (scope !== loadedScope.current) return result;
      if (result.status === "synced") recordAttendanceTiming("attendance.save.confirmed", saveStarted);
      if (draft && draft.origin.userId === scope.origin.userId && draft.origin.organizationId === scope.origin.organizationId) {
        const savedByStudent = new Map(records.map((record) => [record.studentId, record]));
        const submitted = { ...draft, edits: draft.edits.filter(({ studentId, after }) =>
          scope.visibleStudentIds.has(studentId) && sameAttendanceDraftValue(
            attendanceDraftValue(savedByStudent.get(studentId)), after && { ...after, note: after.note.trim() },
          )) };
        await clearAttendanceDraftIfCurrent(submitted, false).catch(() => {
          if (scope === loadedScope.current) setError("Chamada salva, mas o rascunho ainda está no dispositivo.");
        });
      }
      if (scope !== loadedScope.current) return result;
      if (savePhotoReview) {
        await load();
        return result;
      }
      scope.unstoredWrites.clear();
      scope.draft = null;
      editorValues.current = { status: saveStatus, details: nextDetails };
      setIsDraftDurable(true);
      setDraftConflict(false);
      setDraftPendingSync(false);
      setBaselineStatusById({ ...saveStatus });
      setDetailsById(nextDetails);
      setBaselineDetailsById(nextDetails);
      setRecordByStudentId(Object.fromEntries(records.map((record) => [record.studentId, record])));
      return result;
    } catch (saveError) {
      if (scope.hasPhotoReview && saveError instanceof Error && /^Supabase POST error: 409\b/.test(saveError.message)) {
        const message = "A chamada mudou. Descarte a prévia para carregar os dados atualizados.";
        if (scope === loadedScope.current) {
          scope.photoSaveConflict = true;
          setDraftConflict(true);
          setError(message);
        }
        throw new Error(message);
      }
      setError("Não foi possível salvar a chamada.");
      throw saveError;
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }, [classId, date, draftConflict, draftPendingSync, enabled, isLoading, load, loadFailed, localSnapshot, recordByStudentId, students]);

  return {
    students,
    statusById,
    detailsById,
    markedCount,
    hasPersistedAttendance,
    hasChanges,
    isDraftDurable: isDraftDurable && !photoStaged,
    draftConflict,
    draftPendingSync,
    isLoading,
    isSaving,
    loadFailed,
    error,
    photoReady,
    stagePhotoStatuses,
    setStudentStatus: (studentId: string, status: Exclude<EmbeddedAttendanceStatus, undefined>) => { void guardDate(() => setStudentStatus(studentId, status)); },
    setStudentDetails: (studentId: string, details: EmbeddedAttendanceDetails) => { void guardDate(() => setStudentDetails(studentId, details)); },
    discardChanges,
    save,
    reload: load,
  };
}
