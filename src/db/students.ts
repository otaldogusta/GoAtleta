// ---------------------------------------------------------------------------
// Students + pre-registrations + athlete intakes + attendance + absence notices
// + weekly autopilot proposals domain module
// ---------------------------------------------------------------------------

import * as Sentry from "@sentry/react-native";
import { normalizeAgeBand, parseAgeBandRange } from "../core/age-band";
import {
    mapGoogleFormsRowToAthleteIntake,
    matchAthleteIntakeToStudents,
    type AthleteIntake,
} from "../core/athlete-intake";
import type {
  AbsenceNotice,
  AttendanceRecord,
  ClassGroup,
  Student,
  StudentOperationalEvent,
  StudentPreRegistration,
  StudentPreRegistrationStatus,
  WeeklyAutopilotKnowledgeReference,
  WeeklyAutopilotPlanReview,
  WeeklyAutopilotProposal,
} from "../core/models";
import { normalizeCpfDigits, validateCpf } from "../utils/cpf";
import { normalizeRg } from "../utils/document-normalization";
import { safeJsonParse } from "../utils/safe-json";
import { deriveRaStartYear, normalizeRaDigits } from "../utils/student-ra";
import { projectClassStudentRecord, projectStudentDirectoryRecord, type ClassStudentRecord, type StudentDirectoryRecord } from "../core/student-read-models";
import { readStudentFinancialStatuses } from "./student-financial-read";
import {
  assertSessionIdentity,
  getAccessToken,
  getSessionIdentity,
  getSessionUserId,
  SessionIdentityChangedError,
} from "../auth/session";
import { listClassHeadsByClassIds } from "../api/class-responsibles";
import { createNotification } from "../api/notifications";
import { getClassById, getClasses } from "./classes";
import {
    CACHE_KEYS,
    getActiveOrganizationId,
    getReadCacheGeneration,
    getScopedOrganizationId,
    isAuthError,
    isMissingColumnInSchemaCache,
    isMissingRelation,
    isNetworkError,
    isDeferredWriteError,
    readCache,
    supabaseDelete,
    supabaseGet,
    supabasePatch,
    supabasePost,
    writeCache,
} from "./client";
import { enqueueWrite } from "./pending-write-queue";
import { capturePendingWriteContext, type PendingWriteContext, type PendingWriteOrigin } from "./pending-write-identity";
import { getPendingAttendanceRecords } from "./pending-attendance";
import { resolveTrainingPlanForDate, syncTrainingSessionFromAttendance } from "./training-sessions";
import { getTrainingPlans } from "./training";
import type {
    AbsenceNoticeRow,
    AthleteIntakeRow,
    AttendanceRow,
    StudentClassEnrollmentRow,
    StudentFinancialEventRow,
    StudentFinancialStatusRow,
    StudentMembershipEventRow,
    StudentPreRegistrationRow,
    StudentRow,
} from "./row-types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LinkExistingStudentByIdentityResult = {
  status: "none" | "linked" | "already-linked";
  student: Student | null;
  matchedBy: "ra" | "email" | null;
};

export type SyncGoogleFormsAthleteIntakesResult = {
  total: number;
  created: number;
  updated: number;
  matchedStudents: number;
  linkedClasses: number;
  suggestedClasses: number;
  modalityMappedClasses: number;
};

type AbsenceNoticeInput = {
  studentId: string;
  classId: string;
  date: string;
  reason: string;
  note?: string;
  status?: AbsenceNotice["status"];
};

type WeeklyAutopilotProposalRow = {
  id: string;
  organization_id: string;
  class_id: string;
  week_start: string;
  summary: string;
  actions: string;
  proposed_plan_ids: string;
  status: WeeklyAutopilotProposal["status"];
  created_by: string;
  knowledge_base_version_id?: string | null;
  knowledge_base_version_label?: string | null;
  knowledge_domain?: string | null;
  knowledge_references?: string | null;
  knowledge_rule_highlights?: string | null;
  plan_review?: string | null;
  created_at: string;
  updated_at: string;
};

type AttendanceCacheStore = Record<
  string,
  Record<string, Record<string, AttendanceRecord[]>>
>;

export type AttendanceExportRecord = Pick<
  AttendanceRecord,
  "id" | "classId" | "studentId" | "date" | "status"
>;

export type AttendanceExportStudent = Pick<
  Student,
  "id" | "name" | "membershipStatus"
>;

export type StudentBirthdayCandidate = Pick<Student, "id" | "name" | "birthDate">;

// ---------------------------------------------------------------------------
// Row mappers / internal helpers
// ---------------------------------------------------------------------------

const buildStudentsCacheKey = (organizationId: string | null) =>
  organizationId ? `${CACHE_KEYS.students}_${organizationId}` : CACHE_KEYS.students;

const buildAttendanceCacheOrgKey = (organizationId: string | null | undefined) =>
  organizationId?.trim() || "__global__";

const EXPORT_PAGE_SIZE = 500;
const EXPORT_MAX_PAGE_REQUESTS = 1000;

type StudentReadContext = {
  identity: ReturnType<typeof getSessionIdentity>;
  assertCurrent: () => Promise<void>;
};
type StudentDirectoryTask<Row = Student> = {
  revision: number;
  base: Promise<Row[]>;
  financial?: Promise<Row[]>;
};
class StudentDirectoryChangedError extends Error {}
let studentDirectoryRevision = 0;
const pendingStudentDirectories = new Map<string, StudentDirectoryTask>();
const pendingDirectoryRecords = new Map<string, StudentDirectoryTask<StudentDirectoryRecord>>();
const pendingClassStudentRecords = new Map<string, StudentDirectoryTask<ClassStudentRecord>>();
const pendingDetailCacheWrites = new Map<string, Promise<void>>();
type StudentDetailCacheEntry = { kind: "full"; student: Student } | { kind: "invalidated" };

const persistStudentDetail = (cacheKey: string, studentId: string, entry: StudentDetailCacheEntry, context: StudentReadContext) => {
  const queueKey = JSON.stringify([context.identity.userId, cacheKey, studentId]);
  const previous = pendingDetailCacheWrites.get(queueKey) ?? Promise.resolve();
  const work = previous.catch(() => undefined).then(async () => {
    await context.assertCurrent();
    await writeCache(`${cacheKey}_detail_${encodeURIComponent(studentId)}`, entry);
    await context.assertCurrent();
  });
  const tracked = work.finally(() => { if (pendingDetailCacheWrites.get(queueKey) === tracked) pendingDetailCacheWrites.delete(queueKey); });
  pendingDetailCacheWrites.set(queueKey, tracked);
  return tracked;
};

const invalidateStudentDirectoryReads = async (organizationId: string | null, studentIds: readonly string[]) => {
  studentDirectoryRevision += 1;
  pendingStudentDirectories.clear();
  pendingDirectoryRecords.clear();
  pendingClassStudentRecords.clear();
  if (!organizationId) return;
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  const initialOrganization = getActiveOrganizationId();
  const context = { identity, assertCurrent: async () => {
    assertSessionIdentity(identity);
    const initialOrganizationId = await initialOrganization;
    const current = await getActiveOrganizationId();
    assertSessionIdentity(identity);
    if (generation !== getReadCacheGeneration() || current !== initialOrganizationId) throw new SessionIdentityChangedError();
  } };
  // Register every per-ID tombstone before any await; a later fresh read joins
  // after it, while an earlier in-flight commit must settle before it.
  const tombstones = [...new Set(studentIds)].map(id =>
    persistStudentDetail(buildStudentsCacheKey(organizationId), id, { kind: "invalidated" }, context));
  // Attach all rejection handlers before yielding, including identity changes.
  await Promise.all([...tombstones, (async () => {
    // Only these derived caches are invalidated; preserve the existing full cache.
    for (const suffix of ["directory", "class_avatars"]) {
      await context.assertCurrent();
      await writeCache(`${buildStudentsCacheKey(organizationId)}_${suffix}`, null);
    }
  })()]);
};

const studentDirectoryTask = <Row>(key: string, read: (revision: number) => Promise<Row[]>, pending: Map<string, StudentDirectoryTask<Row>>) => {
  const current = pending.get(key);
  if (current) return current;
  const task: StudentDirectoryTask<Row> = { revision: studentDirectoryRevision, base: read(studentDirectoryRevision) };
  task.base = task.base.finally(() => {
    if (pending.get(key) === task) pending.delete(key);
  });
  pending.set(key, task);
  return task;
};

const getAllStudentReadPages = async <Row extends { id: string }>(
  buildPath: (offset: number, limit: number) => string,
  label: string,
  context?: {
    identity: ReturnType<typeof getSessionIdentity>;
    assertCurrent: () => Promise<void>;
  },
) => {
  const rows: Row[] = [];
  const seenIds = new Set<string>();

  for (let request = 0; request < EXPORT_MAX_PAGE_REQUESTS; request += 1) {
    await context?.assertCurrent();
    const path = buildPath(rows.length, EXPORT_PAGE_SIZE);
    const page = context
      ? await supabaseGet<Row[]>(path, context.identity)
      : await supabaseGet<Row[]>(path);
    await context?.assertCurrent();
    if (page.length === 0) return rows;

    let added = 0;
    for (const row of page) {
      if (seenIds.has(row.id)) continue;
      seenIds.add(row.id);
      rows.push(row);
      added += 1;
    }
    if (added !== page.length) {
      throw new Error(`A paginação de ${label} retornou registros repetidos.`);
    }
  }

  throw new Error(`O volume de ${label} excedeu o limite seguro de leitura.`);
};

// Canonical students.name is NOT NULL. Let PostgreSQL compare names using its
// own collation; the id breaks ties without client-side sorting or OFFSET scans.
const getAllStudentNameReadPages = async <Row extends { id: string; name: string }>(
  basePath: string,
  label: string,
  context: {
    identity: ReturnType<typeof getSessionIdentity>;
    assertCurrent: () => Promise<void>;
  },
): Promise<Row[]> => {
  const rows: Row[] = [];
  const seenIds = new Set<string>();
  const quote = (value: string) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  let cursor: { name: string; id: string } | null = null;
  for (let request = 0; request < EXPORT_MAX_PAGE_REQUESTS; request += 1) {
    await context.assertCurrent();
    // A plain top-level bound is indexable. Only values inside the logical
    // expression use PostgREST quoting (outer quotes here would be literal data).
    const lowerBound: string = cursor ? `&name=gte.${encodeURIComponent(cursor.name)}` : "";
    const cursorFilter: string = cursor
      ? `&or=${encodeURIComponent(`(name.gt.${quote(cursor.name)},and(name.eq.${quote(cursor.name)},id.gt.${quote(cursor.id)}))`)}`
      : "";
    const page: Row[] = await supabaseGet<Row[]>(
      `${basePath}${lowerBound}${cursorFilter}&order=name.asc,id.asc&limit=${EXPORT_PAGE_SIZE}`,
      context.identity,
    );
    await context.assertCurrent();
    if (page.length === 0) return rows;
    for (const row of page) {
      if (typeof row.name !== "string") throw new Error(`A paginação de ${label} recebeu um nome inválido.`);
      if (seenIds.has(row.id)) throw new Error(`A paginação de ${label} retornou registros repetidos.`);
      seenIds.add(row.id);
      rows.push(row);
    }
    const last = page[page.length - 1];
    cursor = { name: last.name, id: last.id };
  }
  throw new Error(`O volume de ${label} excedeu o limite seguro de leitura.`);
};

const readAttendanceCacheStore = async () =>
  (await readCache<AttendanceCacheStore>(CACHE_KEYS.attendanceRecords)) ?? {};

const writeAttendanceCacheStore = async (store: AttendanceCacheStore) => {
  await writeCache(CACHE_KEYS.attendanceRecords, store);
};

const getCachedAttendanceByDate = async (
  classId: string,
  date: string,
  organizationId: string | null | undefined
) => {
  try {
    const store = await readAttendanceCacheStore();
    const orgKey = buildAttendanceCacheOrgKey(organizationId);
    const classStore = store[orgKey]?.[classId];
    return {
      found: Boolean(classStore && Object.prototype.hasOwnProperty.call(classStore, date)),
      records: classStore?.[date] ?? [],
    };
  } catch {
    return { found: false, records: [] as AttendanceRecord[] };
  }
};

const cacheAttendanceByDate = async (
  classId: string,
  date: string,
  records: AttendanceRecord[],
  organizationId: string | null | undefined,
  identity?: StudentReadContext["identity"],
) => {
  try {
    const store = await readAttendanceCacheStore();
    const orgKey = buildAttendanceCacheOrgKey(organizationId);
    const nextOrgStore = store[orgKey] ?? {};
    const nextClassStore = nextOrgStore[classId] ?? {};
    nextClassStore[date] = records;
    nextOrgStore[classId] = nextClassStore;
    store[orgKey] = nextOrgStore;
    if (identity) {
      const activeOrganizationId = await getActiveOrganizationId();
      assertSessionIdentity(identity);
      if (organizationId !== activeOrganizationId) return;
    }
    await writeAttendanceCacheStore(store);
  } catch {
    // ignore cache write failures
  }
};

const mapStudentRow = (
  row: StudentRow,
  activeOrganizationId?: string | null,
  financialStatus: Student["financialStatus"] = "unknown"
): Student => {
  const resolvedOrganizationId = row.organization_id ?? activeOrganizationId ?? "";
  return {
    id: row.id,
    name: row.name,
    organizationId: resolvedOrganizationId,
    studentUserId: row.student_user_id ?? null,
    photoUrl: row.photo_url ?? undefined,
    ra: row.ra ?? null,
    raStartYear: row.ra_start_year ?? null,
    externalId: row.external_id ?? null,
    cpfMasked: row.cpf_masked ?? null,
    cpfHmac: row.cpf_hmac ?? null,
    rg: row.rg ?? null,
    rgNormalized: row.rg_normalized ?? null,
    collegeCourse: row.college_course ?? null,
    isExperimental: Boolean(row.is_experimental),
    membershipStatus: row.membership_status === "inactive" ? "inactive" : "active",
    // The general students row intentionally carries only the non-sensitive
    // compatibility value `unknown`. Real financial state is hydrated from the
    // protected 1:1 table after its RLS policy authorizes the current member.
    financialStatus,
    inactivatedAt: row.inactivated_at ?? null,
    inactivatedBy: row.inactivated_by ?? null,
    inactivationReason: row.inactivation_reason ?? null,
    sourcePreRegistrationId: row.source_pre_registration_id ?? null,
    classId: row.classid ?? "",
    age: row.age,
    phone: row.phone,
    loginEmail: row.login_email ?? "",
    guardianName: row.guardian_name ?? "",
    guardianCpfLast4: row.guardian_cpf_last4 ?? null,
    guardianPhone: row.guardian_phone ?? "",
    guardianRelation: row.guardian_relation ?? "",
    address: row.address ?? "",
    genderIdentity: row.gender_identity ?? "",
    healthIssue: row.health_issue ?? false,
    healthIssueNotes: row.health_issue_notes ?? "",
    medicationUse: row.medication_use ?? false,
    medicationNotes: row.medication_notes ?? "",
    healthObservations: row.health_observations ?? "",
    positionPrimary: (row.position_primary as Student["positionPrimary"]) ?? "indefinido",
    positionSecondary: (row.position_secondary as Student["positionSecondary"]) ?? "indefinido",
    athleteObjective: (row.athlete_objective as Student["athleteObjective"]) ?? "base",
    learningStyle: (row.learning_style as Student["learningStyle"]) ?? "misto",
    birthDate: row.birthdate ?? "",
    createdAt: row.createdat,
  };
};

const buildStudentsInFilter = (ids: string[]) =>
  ids
    .map((id) => id.trim())
    .filter(Boolean)
    .map((id) => encodeURIComponent(id))
    .join(",");

const loadStudentFinancialStatusMap = async (
  studentIds: string[],
  organizationId: string | null | undefined,
  context?: StudentReadContext,
): Promise<Map<string, Student["financialStatus"]>> => {
  const normalizedStudentIds = Array.from(
    new Set(studentIds.map((id) => id.trim()).filter(Boolean))
  );
  if (!organizationId || normalizedStudentIds.length === 0) return new Map();

  try {
    await context?.assertCurrent();
    const projected = await readStudentFinancialStatuses(organizationId, normalizedStudentIds, context);
    if (projected !== null) return new Map(projected.map(row => [row.student_id, row.status]));
    const chunks: string[][] = [];
    for (let offset = 0; offset < normalizedStudentIds.length; offset += 100) {
      chunks.push(normalizedStudentIds.slice(offset, offset + 100));
    }
    const pages = await Promise.all(
      chunks.map((chunk) =>
        supabaseGet<Pick<StudentFinancialStatusRow, "student_id" | "status">[]>(
          `/student_financial_statuses?select=student_id,status&organization_id=eq.${encodeURIComponent(
            organizationId
          )}&student_id=in.(${buildStudentsInFilter(chunk)})`,
          context?.identity,
        )
      )
    );
    await context?.assertCurrent();
    return new Map(
      pages
        .flat()
        .map((row) => [row.student_id, row.status] as const)
    );
  } catch (error) {
    if (error instanceof StudentDirectoryChangedError || error instanceof SessionIdentityChangedError) throw error;
    // Safe rollout fallback: before the migration exists, or when the current
    // member has no readable financial rows, general athlete flows stay usable
    // and expose only `unknown`. Never fall back to the legacy column.
    if (
      isMissingRelation(error, "student_financial_statuses") ||
      isNetworkError(error) ||
      isAuthError(error)
    ) {
      return new Map();
    }
    Sentry.captureException(error);
    return new Map();
  }
};

const hydrateStudentFinancialStatuses = async <Row extends Pick<Student, "id" | "financialStatus">>(
  students: Row[],
  organizationId: string | null | undefined,
  includeFinancial = true,
  context?: StudentReadContext,
  task?: StudentDirectoryTask<Row>,
): Promise<Row[]> => {
  if (!includeFinancial) return students;
  if (task?.financial) return task.financial;
  const work = async () => {
    const statuses = await loadStudentFinancialStatusMap(students.map(student => student.id), organizationId, context);
    if (statuses.size === 0) return students;
    return students.map(student => ({ ...student, financialStatus: statuses.get(student.id) ?? "unknown" }));
  };
  const promise = work();
  if (task) task.financial = promise;
  return promise;
};

const sanitizeCachedStudentFinancialStatuses = (students: Student[]) =>
  students.map((student) => ({
    ...student,
    financialStatus: "unknown" as const,
  }));

const getExistingClassEnrollment = async (
  student: Student,
  classId: string,
  organizationId: string | null
): Promise<StudentClassEnrollmentRow | null> => {
  try {
    const rows = await supabaseGet<StudentClassEnrollmentRow[]>(
      organizationId
        ? `/student_class_enrollments?select=*&student_id=eq.${encodeURIComponent(student.id)}&class_id=eq.${encodeURIComponent(classId)}&organization_id=eq.${encodeURIComponent(organizationId)}&limit=1`
        : `/student_class_enrollments?select=*&student_id=eq.${encodeURIComponent(student.id)}&class_id=eq.${encodeURIComponent(classId)}&limit=1`
    );
    return rows[0] ?? null;
  } catch (error) {
    if (isMissingRelation(error, "student_class_enrollments")) return null;
    throw error;
  }
};

const createStudentClassEnrollment = async (
  studentId: string,
  classId: string,
  modality: string | null,
  organizationId: string | null
) => {
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    id: `sce_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    student_id: studentId,
    class_id: classId,
    modality: modality ?? null,
    status: "active",
    created_at: now,
    updated_at: now,
  };
  if (organizationId) {
    payload.organization_id = organizationId;
  }

  try {
    await supabasePost("/student_class_enrollments", [payload]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isMissingRelation(error, "student_class_enrollments")) return;
    if (message.toLowerCase().includes("duplicate key")) return;
    throw error;
  }
};

const mapAbsenceNotice = (row: AbsenceNoticeRow): AbsenceNotice => ({
  id: row.id,
  studentId: row.student_id,
  classId: row.class_id,
  date: row.session_date,
  reason: row.reason,
  note: row.note ?? "",
  status:
    row.status === "confirmed"
      ? "confirmed"
      : row.status === "ignored"
      ? "ignored"
      : "pending",
  createdAt: row.created_at,
});

const formatAbsenceNotificationDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("pt-BR");
};

const getAbsenceNoticeById = async (
  id: string,
  organizationId: string | null | undefined
) => {
  const rows = await supabaseGet<AbsenceNoticeRow[]>(
    organizationId
      ? `/absence_notices?select=*&id=eq.${encodeURIComponent(
          id
        )}&organization_id=eq.${encodeURIComponent(organizationId)}&limit=1`
      : `/absence_notices?select=*&id=eq.${encodeURIComponent(id)}&limit=1`
  );
  const row = rows?.[0];
  return row ? mapAbsenceNotice(row) : null;
};

const resolveAbsenceNotificationContext = async (
  notice: Pick<AbsenceNotice, "studentId" | "classId" | "date">,
  organizationId: string | null | undefined
) => {
  const [students, classes] = await Promise.all([
    getStudents({ organizationId }),
    getClasses({ organizationId }),
  ]);
  const studentName =
    students.find((student) => student.id === notice.studentId)?.name ?? "Aluno";
  const cls = classes.find((item) => item.id === notice.classId);
  const className = cls?.name ?? "Turma";
  const classLabel = cls?.unit ? `${cls.unit} • ${className}` : className;
  return {
    studentName,
    className,
    classLabel,
    dateLabel: formatAbsenceNotificationDate(notice.date),
  };
};

const notifyAbsenceNoticeRecipients = async (params: {
  notice: AbsenceNotice;
  organizationId: string | null | undefined;
  type: "absence_notice_created" | "absence_notice_status_changed";
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  skipUserId?: string | null;
}) => {
  const organizationId = String(params.organizationId ?? "").trim();
  if (!organizationId) return;

  try {
    const heads = await listClassHeadsByClassIds({
      organizationId,
      classIds: [params.notice.classId],
    });
    const notified = new Set<string>();
    await Promise.all(
      heads
        .filter((head) => {
          if (!head.userId || head.userId === params.skipUserId || notified.has(head.userId)) {
            return false;
          }
          notified.add(head.userId);
          return true;
        })
        .map((head) =>
          createNotification({
            organizationId,
            recipientUserId: head.userId,
            inboxScope: "prof",
            type: params.type,
            title: params.title,
            body: params.body,
            actionUrl: "/prof/absence-notices",
            sourceType: "absence_notice",
            sourceId: params.notice.id,
            metadata: params.metadata,
            sendPush: true,
            dedupe: true,
          }).catch(() => null)
        )
    );
  } catch {
    // Notification/push is best-effort and must not block absence workflows.
  }
};

const normalizeStudentPreRegistrationStatus = (
  value: string | null | undefined
): StudentPreRegistrationStatus => {
  const normalized = String(value ?? "").trim();
  if (normalized === "trial_scheduled") return "trial_scheduled";
  if (normalized === "trial_done") return "trial_done";
  if (normalized === "converted") return "converted";
  if (normalized === "lost") return "lost";
  return "lead";
};

const parseJsonArrayLike = (value: unknown) => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    const parsed = safeJsonParse<unknown>(value, []);
    return Array.isArray(parsed) ? parsed : [];
  }
  return [];
};

const parseJsonObjectLike = <T>(value: unknown, fallback: T): T => {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as T;
  if (typeof value === "string") {
    const parsed = safeJsonParse<unknown>(value, fallback);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as T;
    }
  }
  return fallback;
};

const mapWeeklyAutopilotProposal = (
  row: WeeklyAutopilotProposalRow
): WeeklyAutopilotProposal => ({
  id: row.id,
  organizationId: row.organization_id,
  classId: row.class_id,
  weekStart: row.week_start,
  summary: row.summary,
  actions: (() => {
    const parsed = parseJsonArrayLike(row.actions);
    return parsed.map(String);
  })(),
  proposedPlanIds: (() => {
    const parsed = parseJsonArrayLike(row.proposed_plan_ids);
    return parsed.map(String);
  })(),
  status: row.status,
  createdBy: row.created_by,
  knowledgeBaseVersionId: String(row.knowledge_base_version_id ?? "").trim() || null,
  knowledgeBaseVersionLabel: String(row.knowledge_base_version_label ?? "").trim() || null,
  knowledgeDomain: (() => {
    const value = String(row.knowledge_domain ?? "").trim();
    return value ? (value as WeeklyAutopilotProposal["knowledgeDomain"]) : null;
  })(),
  knowledgeReferences: (() => {
    const parsed = parseJsonArrayLike(row.knowledge_references);
    return parsed
      .map((item) => item as Partial<WeeklyAutopilotKnowledgeReference>)
      .map((item) => ({
        sourceId: String(item.sourceId ?? ""),
        title: String(item.title ?? ""),
        authors: String(item.authors ?? ""),
        sourceYear:
          typeof item.sourceYear === "number" && Number.isFinite(item.sourceYear)
            ? item.sourceYear
            : null,
        sourceType:
          (String(item.sourceType ?? "") as WeeklyAutopilotKnowledgeReference["sourceType"]) ||
          "other",
        citationText: String(item.citationText ?? ""),
        url: String(item.url ?? ""),
      }))
      .filter((item) => Boolean(item.sourceId || item.title));
  })(),
  knowledgeRuleHighlights: (() => {
    const parsed = parseJsonArrayLike(row.knowledge_rule_highlights);
    return parsed.map(String).filter(Boolean);
  })(),
  planReview: (() => {
    const parsed = parseJsonObjectLike<WeeklyAutopilotPlanReview | null>(row.plan_review, null);
    if (!parsed) return null;
    return {
      ok: Boolean(parsed.ok),
      versionLabel: String(parsed.versionLabel ?? ""),
      domain: (String(parsed.domain ?? "") as WeeklyAutopilotPlanReview["domain"]) || "general",
      diffs: Array.isArray(parsed.diffs)
        ? parsed.diffs.map((diff) => ({
            weekStart: String((diff as { weekStart?: unknown }).weekStart ?? ""),
            changes: Array.isArray((diff as { changes?: unknown }).changes)
              ? ((diff as { changes?: unknown }).changes as Record<string, unknown>[]).map(
                  (change) => ({
                    field: String(change.field ?? ""),
                    before: change.before,
                    after: change.after,
                  })
                )
              : [],
          }))
        : [],
      issues: Array.isArray(parsed.issues)
        ? parsed.issues.map((issue) => ({
            weekStart: String((issue as { weekStart?: unknown }).weekStart ?? ""),
            code: String((issue as { code?: unknown }).code ?? ""),
            message: String((issue as { message?: unknown }).message ?? ""),
            severity:
              (String((issue as { severity?: unknown }).severity ?? "") as
                WeeklyAutopilotPlanReview["issues"][number]["severity"]) || "warning",
            reference:
              typeof (issue as { reference?: unknown }).reference === "string"
                ? String((issue as { reference?: unknown }).reference)
                : null,
            ruleId:
              typeof (issue as { ruleId?: unknown }).ruleId === "string"
                ? String((issue as { ruleId?: unknown }).ruleId)
                : null,
            ruleType:
              typeof (issue as { ruleType?: unknown }).ruleType === "string"
                ? ((String((issue as { ruleType?: unknown }).ruleType) as
                    WeeklyAutopilotPlanReview["issues"][number]["ruleType"]) || null)
                : null,
            priority:
              typeof (issue as { priority?: unknown }).priority === "number"
                ? Number((issue as { priority?: unknown }).priority)
                : null,
            autoCorrected: Boolean((issue as { autoCorrected?: unknown }).autoCorrected),
          }))
        : [],
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String).filter(Boolean) : [],
      citations: Array.isArray(parsed.citations) ? parsed.citations.map(String).filter(Boolean) : [],
    };
  })(),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// ---------------------------------------------------------------------------
// Athlete intake helpers (internal)
// ---------------------------------------------------------------------------

const parseArrayField = (value: string[] | string | null | undefined) => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? "").trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    const parsed = safeJsonParse<unknown>(value, value);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item ?? "").trim()).filter(Boolean);
    }
    return value
      .split(/,|;|\|/g)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

const normalizeAthleteIntakeLookup = (value: string | null | undefined) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const matchAthleteIntakeHeaderToken = (normalizedHeader: string, token: string) => {
  const normalizedToken = normalizeAthleteIntakeLookup(token);
  if (!normalizedToken) return false;
  if (normalizedHeader === normalizedToken) return true;
  if (normalizedToken.length <= 2) {
    return normalizedHeader.split(" ").includes(normalizedToken);
  }
  return normalizedHeader.includes(normalizedToken);
};

const findAthleteIntakeRawValue = (row: Record<string, string>, includes: string[]) => {
  const entries = Object.entries(row);
  for (const [header, value] of entries) {
    const normalizedHeader = normalizeAthleteIntakeLookup(header);
    if (includes.some((token) => matchAthleteIntakeHeaderToken(normalizedHeader, token))) {
      return String(value ?? "").trim();
    }
  }
  return "";
};

const buildAthleteIntakeNameBirthKey = (
  name: string | null | undefined,
  birthDate: string | null | undefined
) => {
  const normalizedName = normalizeAthleteIntakeLookup(name);
  const normalizedBirthDate = String(birthDate ?? "").trim();
  if (!normalizedName || !normalizedBirthDate) return "";
  return `${normalizedName}::${normalizedBirthDate}`;
};

const buildAthleteIntakeClassLookup = (classes: ClassGroup[]) => {
  const byName = new Map<string, ClassGroup[]>();
  for (const item of classes) {
    const key = normalizeAthleteIntakeLookup(item.name);
    const bucket = byName.get(key) ?? [];
    bucket.push(item);
    byName.set(key, bucket);
  }
  return byName;
};

const hasVolleyballModality = (modalities: string[]) =>
  modalities.some((item) => {
    const normalized = normalizeAthleteIntakeLookup(item);
    return normalized.includes("volei") || normalized.includes("voleibol");
  });

const toAgeFromBirthDate = (value: string | null | undefined) => {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDelta = today.getMonth() + 1 - month;
  if (monthDelta < 0 || (monthDelta === 0 && today.getDate() < day)) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
};

const scoreAgeBandFit = (ageBand: string, age: number | null) => {
  if (age === null) return { score: 0, matched: false };
  const normalized = normalizeAgeBand(ageBand);
  const range = parseAgeBandRange(normalized);
  if (!range) return { score: 0, matched: false };
  if (age < range.start || age > range.end) return { score: -100, matched: false };
  const center = (range.start + range.end) / 2;
  const distance = Math.abs(age - center);
  return { score: 25 - Math.min(20, distance * 2), matched: true };
};

const suggestAthleteIntakeClassId = (params: {
  row: Record<string, string>;
  intake: AthleteIntake;
  classes: ClassGroup[];
}) => {
  if (!params.classes.length) return null;

  const normalizedUnitName = normalizeAthleteIntakeLookup(
    findAthleteIntakeRawValue(params.row, ["unidade", "polo", "campus", "local"])
  );
  const wantsVolleyball = hasVolleyballModality(params.intake.modalities);
  const age = toAgeFromBirthDate(params.intake.birthDate);

  const candidates = params.classes
    .map((item) => {
      let score = 0;
      if (normalizedUnitName) {
        const classUnit = normalizeAthleteIntakeLookup(item.unit);
        if (classUnit === normalizedUnitName) {
          score += 40;
        } else {
          score -= 10;
        }
      }

      if (wantsVolleyball) {
        score += item.modality === "voleibol" ? 28 : -8;
      }

      const ageFit = scoreAgeBandFit(item.ageBand, age);
      score += ageFit.score;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  const best = candidates[0] ?? null;
  if (!best || best.score < 20) return null;
  return best.item.id;
};

const resolveAthleteIntakeClassId = (params: {
  row: Record<string, string>;
  intake: AthleteIntake;
  fallbackClassId?: string | null;
  modalityClassMap?: Record<string, string | null>;
  classes: ClassGroup[];
}) => {
  if (params.fallbackClassId?.trim()) {
    return { classId: params.fallbackClassId, source: "student" as const };
  }

  const mappedClassId = params.intake.modalities
    .map((item) => normalizeAthleteIntakeLookup(item))
    .map((item) => params.modalityClassMap?.[item] ?? null)
    .find((item) => Boolean(item?.trim()));
  if (mappedClassId?.trim()) {
    return { classId: mappedClassId, source: "modality" as const };
  }

  const className = findAthleteIntakeRawValue(params.row, ["turma", "categoria", "grupo"]);
  if (!className) {
    const suggested = suggestAthleteIntakeClassId({
      row: params.row,
      intake: params.intake,
      classes: params.classes,
    });
    return suggested ? { classId: suggested, source: "suggested" as const } : { classId: null, source: "none" as const };
  }

  const byName = buildAthleteIntakeClassLookup(params.classes);
  const candidates = byName.get(normalizeAthleteIntakeLookup(className)) ?? [];
  if (!candidates.length) {
    const suggested = suggestAthleteIntakeClassId({
      row: params.row,
      intake: params.intake,
      classes: params.classes,
    });
    return suggested ? { classId: suggested, source: "suggested" as const } : { classId: null, source: "none" as const };
  }
  if (candidates.length === 1) return { classId: candidates[0].id, source: "explicit" as const };

  const unitName = findAthleteIntakeRawValue(params.row, ["unidade", "polo", "campus", "local"]);
  if (unitName) {
    const normalizedUnitName = normalizeAthleteIntakeLookup(unitName);
    const filtered = candidates.filter(
      (item) => normalizeAthleteIntakeLookup(item.unit) === normalizedUnitName
    );
    if (filtered.length === 1) {
      return { classId: filtered[0].id, source: "explicit" as const };
    }
  }

  const suggested = suggestAthleteIntakeClassId({
    row: params.row,
    intake: params.intake,
    classes: params.classes,
  });
  return suggested ? { classId: suggested, source: "suggested" as const } : { classId: null, source: "none" as const };
};

const mapAthleteIntakeRow = (row: AthleteIntakeRow): AthleteIntake => {
  const sex = row.sex === "masculino" || row.sex === "feminino" || row.sex === "outro" ? row.sex : null;
  const riskStatus =
    row.risk_status === "revisar" || row.risk_status === "atencao" || row.risk_status === "apto"
      ? row.risk_status
      : "apto";
  return {
    id: row.id,
    classId: row.class_id ?? null,
    studentId: row.student_id ?? null,
    fullName: row.full_name ?? "",
    ra: row.ra ?? null,
    sex,
    birthDate: row.birth_date ?? null,
    email: row.email ?? null,
    modalities: parseArrayField(row.modalities),
    parqPositive: Boolean(row.parq_positive),
    cardioRisk: Boolean(row.cardio_risk),
    orthoRisk: Boolean(row.ortho_risk),
    currentInjury: Boolean(row.current_injury),
    smoker: Boolean(row.smoker),
    allergies: Boolean(row.allergies),
    majorSurgery: Boolean(row.major_surgery),
    familyHistoryRisk: Boolean(row.family_history_risk),
    dizzinessOrSyncope: Boolean(row.dizziness_or_syncope),
    needsMedicalClearance: Boolean(row.needs_medical_clearance),
    needsIndividualAttention: Boolean(row.needs_individual_attention),
    jumpRestriction: row.jump_restriction === "avaliar" ? "avaliar" : "nenhuma",
    riskStatus,
    tags: parseArrayField(row.tags),
    notes: row.notes ?? null,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
  };
};

// ---------------------------------------------------------------------------
// Students
// ---------------------------------------------------------------------------

export async function linkExistingStudentByIdentity(params: {
  classId: string;
  organizationId?: string | null;
  modality?: string | null;
  ra?: string | null;
  email?: string | null;
}): Promise<LinkExistingStudentByIdentityResult> {
  const organizationId =
    params.organizationId ?? (await getActiveOrganizationId());
  if (!organizationId) {
    return { status: "none", student: null, matchedBy: null };
  }

  const ra = normalizeRaDigits(params.ra ?? "");
  const email = (params.email ?? "").trim().toLowerCase();

  let matchedBy: "ra" | "email" | null = null;
  let row: StudentRow | null = null;

  if (ra) {
    const raRows = await supabaseGet<StudentRow[]>(
      `/students?select=*&organization_id=eq.${encodeURIComponent(
        organizationId
      )}&ra=eq.${encodeURIComponent(ra)}&limit=1`
    );
    row = raRows[0] ?? null;
    matchedBy = row ? "ra" : null;
  }

  if (!row && email) {
    const emailRows = await supabaseGet<StudentRow[]>(
      `/students?select=*&organization_id=eq.${encodeURIComponent(
        organizationId
      )}&login_email=eq.${encodeURIComponent(email)}&limit=1`
    );
    row = emailRows[0] ?? null;
    matchedBy = row ? "email" : null;
  }

  if (!row) {
    return { status: "none", student: null, matchedBy: null };
  }

  const [student] = await hydrateStudentFinancialStatuses(
    [mapStudentRow(row, organizationId)],
    organizationId
  );
  const existingEnrollment = await getExistingClassEnrollment(
    student,
    params.classId,
    organizationId
  );
  if (existingEnrollment?.status === "active") {
    return { status: "already-linked", student, matchedBy };
  }

  if (existingEnrollment) {
    await supabasePatch(
      organizationId
        ? `/student_class_enrollments?id=eq.${encodeURIComponent(existingEnrollment.id)}&organization_id=eq.${encodeURIComponent(organizationId)}`
        : `/student_class_enrollments?id=eq.${encodeURIComponent(existingEnrollment.id)}`,
      {
        status: "active",
        modality: params.modality?.trim() || existingEnrollment.modality || null,
        updated_at: new Date().toISOString(),
      },
    );
    return { status: "linked", student, matchedBy };
  }

  await createStudentClassEnrollment(
    student.id,
    params.classId,
    params.modality?.trim() || null,
    organizationId
  );
  return { status: "linked", student, matchedBy };
}

export async function getStudents(
  options: { organizationId?: string | null; includeFinancial?: boolean } = {}
): Promise<Student[]> {
  const startedAt = Date.now();
  const identity = getSessionIdentity();
  const accessToken = getAccessToken();
  const cacheGeneration = getReadCacheGeneration();
  // Student/family inboxes can explicitly read their authorized organization
  // while the professional workspace points elsewhere. Preserve that scope;
  // only a change to the starting workspace invalidates this compound read.
  const initialActiveOrganizationId = await getActiveOrganizationId();
  const activeOrganizationId = await getScopedOrganizationId(
    options.organizationId,
    "getStudents",
  );
  if (!activeOrganizationId) return [];
  if (!identity.userId) throw new Error("Sessão expirada. Entre novamente.");
  const assertContext = async () => {
    assertSessionIdentity(identity);
    if (cacheGeneration !== getReadCacheGeneration()) throw new SessionIdentityChangedError();
    const currentOrganizationId = await getActiveOrganizationId();
    assertSessionIdentity(identity);
    if (cacheGeneration !== getReadCacheGeneration() || currentOrganizationId !== initialActiveOrganizationId) {
      throw new SessionIdentityChangedError();
    }
  };
  const cacheKey = buildStudentsCacheKey(activeOrganizationId);
  const taskKey = JSON.stringify([identity.userId, identity.generation, cacheGeneration,
    accessToken, initialActiveOrganizationId, activeOrganizationId, "full-students"]);
  const assertRevision = async (revision: number) => {
    await assertContext();
    if (revision !== studentDirectoryRevision) throw new StudentDirectoryChangedError();
  };
  const readBase = async (revision: number) => {
    const context = { identity, assertCurrent: () => assertRevision(revision) };
    const rows = await getAllStudentNameReadPages<StudentRow>(
      `/students?select=*&organization_id=eq.${encodeURIComponent(activeOrganizationId)}`,
      "atletas", context,
    );
    const safeMapped = rows.map(row => mapStudentRow(row, activeOrganizationId));
    // Shared directory storage never contains authorized financial state.
    await writeCache(cacheKey, safeMapped);
    await context.assertCurrent();
    await writeCache(`${cacheKey}_birthdays`, null);
    await context.assertCurrent();
    for (const suffix of ["directory", "class_avatars"]) {
      await writeCache(`${cacheKey}_${suffix}`, null);
      await context.assertCurrent();
    }
    return safeMapped;
  };
  let recoveries = 0;
  for (;;) {
    await assertContext();
    const task = studentDirectoryTask(taskKey, readBase, pendingStudentDirectories);
    try {
      const safeMapped = await task.base;
      const context = { identity, assertCurrent: () => assertRevision(task.revision) };
      await context.assertCurrent();
      const mapped = await hydrateStudentFinancialStatuses(
        safeMapped, activeOrganizationId, options.includeFinancial !== false, context, task,
      );
      await context.assertCurrent();
      Sentry.addBreadcrumb({ category: "sqlite-query", message: "getStudents", level: "info",
        data: { ms: Date.now() - startedAt, rows: mapped.length } });
      // Student is a flat model. Each consumer owns its array and editable objects.
      return mapped.map(student => ({ ...student }));
    } catch (error) {
      try {
        // Recheck the same revision on rejected GETs and every offline storage boundary.
        await assertRevision(task.revision);
        if (isNetworkError(error)) {
          const cached = await readCache<Student[]>(cacheKey);
          await assertRevision(task.revision);
          if (cached) {
            const safeCached = sanitizeCachedStudentFinancialStatuses(cached);
            await writeCache(cacheKey, safeCached);
            await assertRevision(task.revision);
            return safeCached;
          }
          return [];
        }
      } catch (changed) {
        if (!(changed instanceof StudentDirectoryChangedError)) throw changed;
        if (recoveries >= 3) throw new Error("Os dados dos atletas estão mudando durante a leitura. Tente novamente.");
        recoveries += 1;
        continue;
      }
      throw error;
    }
  }
}

const captureStudentReadContext = async (organizationId: string | null | undefined, feature: string) => {
  const identity = getSessionIdentity();
  const token = getAccessToken();
  const generation = getReadCacheGeneration();
  const initialOrganizationId = await getActiveOrganizationId();
  const resolvedOrganizationId = await getScopedOrganizationId(organizationId, feature);
  if (!resolvedOrganizationId) return null;
  if (!identity.userId) throw new Error("Sessão expirada. Entre novamente.");
  const assertCurrent = async () => {
    assertSessionIdentity(identity);
    const current = await getActiveOrganizationId();
    assertSessionIdentity(identity);
    if (generation !== getReadCacheGeneration() || current !== initialOrganizationId) throw new SessionIdentityChangedError();
  };
  await assertCurrent();
  return { identity, organizationId: resolvedOrganizationId, assertCurrent,
    key: JSON.stringify([identity.userId, identity.generation, token, generation, initialOrganizationId, resolvedOrganizationId]) };
};

const readStudentProjection = async <Row extends { id: string; name: string }, DatabaseRow extends { id: string; name: string }>(
  organizationId: string | null | undefined,
  projection: {
    suffix: string; columns: string; map: (row: DatabaseRow, organizationId: string) => Row;
    fromFull: (student: Student) => Row; sanitize: (row: Row) => Row;
    pending: Map<string, StudentDirectoryTask<Row>>;
    hydrate?: (rows: Row[], context: StudentReadContext, task: StudentDirectoryTask<Row>, organizationId: string) => Promise<Row[]>;
  },
): Promise<Row[]> => {
  const captured = await captureStudentReadContext(organizationId, projection.suffix);
  if (!captured) return [];
  const key = `${buildStudentsCacheKey(captured.organizationId)}_${projection.suffix}`;
  const assertRevision = async (revision: number) => {
    await captured.assertCurrent();
    if (revision !== studentDirectoryRevision) throw new StudentDirectoryChangedError();
  };
  const read = async (revision: number) => {
    const context = { identity: captured.identity, assertCurrent: () => assertRevision(revision) };
    const rows = await getAllStudentNameReadPages<DatabaseRow>(
      `/students?select=${projection.columns}&organization_id=eq.${encodeURIComponent(captured.organizationId)}`,
      "atletas", context,
    );
    const mapped = rows.map(row => projection.map(row, captured.organizationId));
    await context.assertCurrent();
    await writeCache(key, mapped);
    await context.assertCurrent();
    return mapped;
  };
  let recoveries = 0;
  for (;;) {
    await captured.assertCurrent();
    const task = studentDirectoryTask(`${captured.key}:${projection.suffix}`, read, projection.pending);
    try {
      const rows = await task.base;
      const context = { identity: captured.identity, assertCurrent: () => assertRevision(task.revision) };
      await context.assertCurrent();
      const result = projection.hydrate ? await projection.hydrate(rows, context, task, captured.organizationId) : rows;
      await context.assertCurrent();
      return result.map(row => ({ ...row }));
    } catch (error) {
      try {
        await assertRevision(task.revision);
        if (isNetworkError(error)) {
          const cached = await readCache<Row[]>(key);
          await assertRevision(task.revision);
          if (cached) return cached.map(projection.sanitize);
          const full = await readCache<Student[]>(buildStudentsCacheKey(captured.organizationId));
          await assertRevision(task.revision);
          return full?.map(projection.fromFull) ?? [];
        }
      } catch (changed) {
        if (!(changed instanceof StudentDirectoryChangedError)) throw changed;
        if (recoveries >= 3) throw new Error("Os dados dos atletas estão mudando durante a leitura. Tente novamente.");
        recoveries++;
        continue;
      }
      throw error;
    }
  }
};

export async function getStudentDirectoryRecords(
  options: { organizationId?: string | null; includeFinancial?: boolean } = {},
): Promise<StudentDirectoryRecord[]> {
  type DirectoryRow = Pick<StudentRow, "id" | "name" | "organization_id" | "student_user_id" | "photo_url" | "ra" | "is_experimental" | "membership_status" | "classid" | "age" | "phone" | "login_email" | "guardian_name" | "guardian_phone" | "guardian_relation" | "birthdate">;
  return readStudentProjection<StudentDirectoryRecord, DirectoryRow>(options.organizationId, {
    suffix: "directory",
    columns: "id,name,organization_id,student_user_id,photo_url,ra,is_experimental,membership_status,classid,age,phone,login_email,guardian_name,guardian_phone,guardian_relation,birthdate",
    pending: pendingDirectoryRecords,
    map: (row, organizationId) => ({ id: row.id, name: row.name, organizationId: row.organization_id ?? organizationId,
      studentUserId: row.student_user_id ?? null, photoUrl: row.photo_url ?? undefined,
      ra: row.ra ?? null, isExperimental: Boolean(row.is_experimental),
      membershipStatus: row.membership_status === "inactive" ? "inactive" : "active", financialStatus: "unknown",
      classId: row.classid ?? "", age: row.age, phone: row.phone,
      loginEmail: row.login_email ?? "", guardianName: row.guardian_name ?? "",
      guardianPhone: row.guardian_phone ?? "", guardianRelation: row.guardian_relation ?? "", birthDate: row.birthdate ?? "" }),
    fromFull: row => projectStudentDirectoryRecord({ ...row, financialStatus: "unknown" }),
    sanitize: row => projectStudentDirectoryRecord({ ...row, financialStatus: "unknown" }),
    hydrate: (rows, context, task, organizationId) => hydrateStudentFinancialStatuses(rows, organizationId, options.includeFinancial !== false, context, task),
  });
}

export async function getClassStudentRecords(options: { organizationId?: string | null } = {}): Promise<ClassStudentRecord[]> {
  type AvatarRow = Pick<StudentRow, "id" | "name" | "organization_id" | "classid" | "photo_url">;
  return readStudentProjection<ClassStudentRecord, AvatarRow>(options.organizationId, {
    suffix: "class_avatars", columns: "id,name,organization_id,classid,photo_url", pending: pendingClassStudentRecords,
    map: (row, organizationId) => ({ id: row.id, name: row.name, organizationId: row.organization_id ?? organizationId,
      classId: row.classid ?? "", photoUrl: row.photo_url ?? undefined }),
    fromFull: projectClassStudentRecord, sanitize: projectClassStudentRecord,
  });
}

// Global birthday checks need no profile, medical or financial hydration. Keep
// their small cache separate so a partial projection never replaces the directory.
export async function getStudentBirthdayCandidates(
  options: { organizationId?: string | null } = {},
): Promise<StudentBirthdayCandidate[]> {
  const identity = getSessionIdentity();
  const cacheGeneration = getReadCacheGeneration();
  const organizationId = await getScopedOrganizationId(
    options.organizationId,
    "getStudentBirthdayCandidates",
  );
  if (!organizationId) return [];
  if (!identity.userId) throw new Error("Sessão expirada. Entre novamente.");

  const assertIdentity = () => {
    assertSessionIdentity(identity);
    if (cacheGeneration !== getReadCacheGeneration()) throw new SessionIdentityChangedError();
  };
  const assertContext = async () => {
    assertIdentity();
    const activeOrganizationId = await getActiveOrganizationId();
    assertIdentity();
    if (activeOrganizationId !== organizationId) throw new SessionIdentityChangedError();
  };
  await assertContext();
  const cacheKey = `${buildStudentsCacheKey(organizationId)}_birthdays`;
  const projectCandidate = (student: StudentBirthdayCandidate): StudentBirthdayCandidate => ({
    id: student.id,
    name: student.name,
    birthDate: student.birthDate ?? "",
  });

  try {
    type BirthdayRow = Pick<StudentRow, "id" | "name" | "birthdate">;
    const rows = await getAllStudentNameReadPages<BirthdayRow>(
      `/students?select=id,name,birthdate&organization_id=eq.${encodeURIComponent(organizationId)}`,
      "aniversários",
      { identity, assertCurrent: assertContext },
    );
    await assertContext();
    const candidates = rows.map((row) => projectCandidate({
      id: row.id, name: row.name, birthDate: row.birthdate ?? "",
    }));
    assertIdentity();
    await writeCache(cacheKey, candidates);
    await assertContext();
    return candidates;
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    await assertContext();
    const cachedCandidates = await readCache<StudentBirthdayCandidate[]>(cacheKey);
    await assertContext();
    if (cachedCandidates) return cachedCandidates.map(projectCandidate);
    // Before this projection was loaded, retain the previous directory fallback.
    const cachedStudents = await readCache<StudentBirthdayCandidate[]>(buildStudentsCacheKey(organizationId));
    await assertContext();
    return cachedStudents?.map(projectCandidate) ?? [];
  }
}

export async function getAttendanceExportStudents(
  options: { organizationId?: string | null; classId?: string; orderByName?: boolean } = {},
): Promise<AttendanceExportStudent[]> {
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  const initialActiveOrganizationId = await getActiveOrganizationId();
  const organizationId = await getScopedOrganizationId(
    options.organizationId,
    "getAttendanceExportStudents",
  );
  if (!organizationId) return [];
  if (!identity.userId) throw new Error("Sessão expirada. Entre novamente.");
  if (options.classId === "") return [];
  const assertCurrent = async () => {
    assertSessionIdentity(identity);
    const currentOrganizationId = await getActiveOrganizationId();
    assertSessionIdentity(identity);
    if (generation !== getReadCacheGeneration() || currentOrganizationId !== initialActiveOrganizationId) throw new SessionIdentityChangedError();
  };
  const context = { identity, assertCurrent };
  const classFilter = options.classId === undefined ? "" : `&classid=eq.${encodeURIComponent(options.classId)}`;
  const basePath = `/students?select=id,name,membership_status&organization_id=eq.${encodeURIComponent(organizationId)}${classFilter}`;

  type ExportStudentRow = Pick<StudentRow, "id" | "name" | "membership_status">;
  const rows = options.orderByName
    ? await getAllStudentNameReadPages<ExportStudentRow>(basePath, "atletas", context)
    : await getAllStudentReadPages<ExportStudentRow>(
      (offset, limit) => `${basePath}&order=id.asc&limit=${limit}&offset=${offset}`,
      "atletas", context,
    );
  await assertCurrent();

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    membershipStatus: row.membership_status === "inactive" ? "inactive" : "active",
  }));
}

/** Sources for blank PDF cells; the attendance record reader stays independent. */
export async function getAttendancePdfScheduleInputs(
  organizationId: string, classIds: string[], start: string, end: string,
) {
  const context = await captureStudentReadContext(organizationId, "getAttendancePdfScheduleInputs");
  if (!context) throw new Error("Organização indisponível.");
  const memberships: { classId: string; studentId: string; since: string }[] = [];
  const pauses: { classId: string; date: string }[] = [];
  const org = `organization_id=eq.${encodeURIComponent(context.organizationId)}`;
  type Link = Pick<StudentClassEnrollmentRow, "id" | "student_id" | "class_id" | "created_at" | "status">;
  type Legacy = Pick<StudentRow, "id" | "classid" | "createdat">;
  for (let offset = 0; offset < classIds.length; offset += 100) {
    const ids = buildStudentsInFilter(classIds.slice(offset, offset + 100));
    const read = <T extends { id: string }>(query: string) => getAllStudentReadPages<T>(
      (from, limit) => `${query}&order=id.asc&offset=${from}&limit=${limit}`, "grade de chamada", context,
    );
    const [links, legacy, exceptions] = await Promise.all([
      read<Link>(`/student_class_enrollments?select=id,student_id,class_id,created_at,status&${org}&class_id=in.(${ids})`).catch(error => {
        if (isMissingRelation(error, "student_class_enrollments")) return [];
        throw error;
      }),
      read<Legacy>(`/students?select=id,classid,createdat&${org}&classid=in.(${ids})`),
      read<{ id: string; class_id: string; date: string }>(`/class_calendar_exceptions?select=id,class_id,date&${org}&class_id=in.(${ids})&date=gte.${encodeURIComponent(start)}&date=lte.${encodeURIComponent(end)}`).catch(error => {
        if (isMissingRelation(error, "class_calendar_exceptions")) return [];
        throw error;
      }),
    ]);
    const linked = new Set(links.map(link => JSON.stringify([link.student_id, link.class_id])));
    for (const link of links) {
      if (link.status === "active") memberships.push({ classId: link.class_id, studentId: link.student_id, since: link.created_at?.slice(0, 10) ?? "" });
    }
    for (const row of legacy) {
      if (row.classid && !linked.has(JSON.stringify([row.id, row.classid]))) memberships.push({ classId: row.classid, studentId: row.id, since: row.createdat?.slice(0, 10) ?? "" });
    }
    pauses.push(...exceptions.map(row => ({ classId: row.class_id, date: row.date })));
  }
  await context.assertCurrent();
  return { memberships, pauses };
}

const missingEnrollmentTable = (error: unknown) => {
  const message = error instanceof Error ? error.message.replace(/\\"/g, '"') : "";
  const missingTable = /relation "(?:public\.)?student_class_enrollments" does not exist|could not find the table 'public\.student_class_enrollments'/i;
  return missingTable.test(message);
};

/** Current memberships for attendance follow-up, restricted to candidate students. */
export async function getActiveAttendanceMemberships(organizationId: string, studentIds: string[]) {
  const result = new Map<string, { name: string; classIds: Set<string> }>();
  const ids = [...new Set(studentIds.filter(Boolean))];
  if (!ids.length) return result;
  const context = await captureStudentReadContext(organizationId, "getActiveAttendanceMemberships");
  if (!context) return result;
  const org = encodeURIComponent(context.organizationId);
  for (let index = 0; index < ids.length; index += 100) {
    const chunk = ids.slice(index, index + 100);
    const inList = chunk.map(id => encodeURIComponent(`"${id.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)).join(",");
    const page = (offset: number, limit: number) => `&order=id.asc&offset=${offset}&limit=${limit}`;
    const [students, links] = await Promise.all([
      getAllStudentReadPages<Pick<StudentRow, "id" | "name" | "classid" | "membership_status">>(
        (offset, limit) => `/students?select=id,name,classid,membership_status&organization_id=eq.${org}&id=in.(${inList})${page(offset, limit)}`,
        "alunos para acompanhamento", context,
      ),
      getAllStudentReadPages<Pick<StudentClassEnrollmentRow, "id" | "student_id" | "class_id">>(
        (offset, limit) => `/student_class_enrollments?select=id,student_id,class_id&organization_id=eq.${org}&status=eq.active&student_id=in.(${inList})${page(offset, limit)}`,
        "matrículas para acompanhamento", context,
      ).catch(error => {
        if (missingEnrollmentTable(error)) return [];
        throw error;
      }),
    ]);
    for (const student of students) {
      if (student.membership_status !== "inactive") {
        result.set(student.id, { name: student.name, classIds: new Set(student.classid ? [student.classid] : []) });
      }
    }
    for (const link of links) result.get(link.student_id)?.classIds.add(link.class_id);
  }
  await context.assertCurrent();
  return result;
}

/** Merge the primary class and active additional enrollments under the same identity. */
async function readClassStudentRows<Row extends { id: string; name: string }>(
  classId: string,
  organizationId: string | null | undefined,
  identity: StudentReadContext["identity"] | undefined,
  readRows: (filter: string) => Promise<Row[]>,
  asEnrolled: (row: Row) => Row,
) {
  const orgFilter = organizationId ? `&organization_id=eq.${encodeURIComponent(organizationId)}` : "";
  const target = encodeURIComponent(classId);
  const direct = await readRows(`&classid=eq.${target}${orgFilter}&order=name.asc`);
  const byId = new Map(direct.map((row) => [row.id, row]));
  let enrollments: StudentClassEnrollmentRow[] = [];
  try {
    enrollments = await supabaseGet<StudentClassEnrollmentRow[]>(
      `/student_class_enrollments?select=student_id&class_id=eq.${target}${orgFilter}&status=eq.active`, identity,
    );
  } catch (error) {
    if (!missingEnrollmentTable(error)) throw error;
  }
  const missing = new Set(enrollments.map(row => row.student_id).filter(id => id && !byId.has(id)));
  const ids = buildStudentsInFilter([...missing]);
  if (ids) {
    const enrolled = await readRows(`${orgFilter}&id=in.(${ids})&order=name.asc`);
    for (const row of enrolled) byId.set(row.id, asEnrolled(row));
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function readClassStudentProjection<K extends keyof StudentRow>(
  classId: string,
  context: StudentReadContext & { organizationId: string },
  optionalColumns: K[],
) {
  type Row = Pick<StudentRow, "id" | "name"> & Partial<Pick<StudentRow, K>>;
  let columns: (keyof StudentRow)[] = ["id", "name", ...optionalColumns];
  return readClassStudentRows(
    classId, context.organizationId, context.identity,
    async filter => {
      while (true) {
        try {
          return await supabaseGet<Row[]>(`/students?select=${columns.join(",")}${filter}`, context.identity);
        } catch (error) {
          // Older installations may lack an optional roster column.
          const missing = optionalColumns.find(column => columns.includes(column) &&
            (isMissingColumnInSchemaCache(error, column) ||
             (error instanceof Error && error.message.toLowerCase().includes(`column students.${column} does not exist`))));
          if (!missing) throw error;
          await context.assertCurrent();
          columns = columns.filter(column => column !== missing);
        }
      }
    },
    row => row,
  );
}

export async function getClassContactRoster(classId: string, organizationId: string) {
  const context = await captureStudentReadContext(organizationId, "class-contact-summary");
  if (!context) return [];
  try {
    const rows = await readClassStudentProjection(classId, context, ["membership_status", "phone", "guardian_phone"]);
    await context.assertCurrent();
    return rows.filter(row => row.membership_status !== "inactive")
      .map(row => ({ phone: row.phone ?? "", guardianPhone: row.guardian_phone ?? "" }));
  } catch (error) {
    await context.assertCurrent();
    if (!isNetworkError(error)) throw error;
    const cached = await readCache<Student[]>(buildStudentsCacheKey(context.organizationId));
    await context.assertCurrent();
    return (cached ?? []).filter(row => row.classId === classId && row.membershipStatus !== "inactive")
      .map(({ phone, guardianPhone }) => ({ phone, guardianPhone }));
  }
}

export async function getStudentsByClass(
  classId: string,
  options: { organizationId?: string | null; includeInactive?: boolean; freshContext?: StudentReadContext } = {}
): Promise<Student[]> {
  try {
    const activeOrganizationId =
      options.organizationId ?? (await getActiveOrganizationId());
    const rows = await readClassStudentRows(
      classId, activeOrganizationId, options.freshContext?.identity,
      filter => supabaseGet<StudentRow[]>(`/students?select=*${filter}`, options.freshContext?.identity),
      row => ({ ...row, classid: classId }),
    );
    const filteredStudents = rows.map(row => mapStudentRow(row, activeOrganizationId))
      .filter(student => options.includeInactive || student.membershipStatus !== "inactive");
    if (options.freshContext) return filteredStudents;
    return hydrateStudentFinancialStatuses(
      filteredStudents,
      activeOrganizationId
    );
  } catch (error) {
    if (!options.freshContext && isNetworkError(error)) {
      const activeOrganizationId =
        options.organizationId ?? (await getActiveOrganizationId());
      const cacheKey = buildStudentsCacheKey(activeOrganizationId ?? null);
      const cached = await readCache<Student[]>(cacheKey);
      if (cached) {
        const safeCached = sanitizeCachedStudentFinancialStatuses(cached);
        await writeCache(cacheKey, safeCached);
        return safeCached.filter(
          (item) =>
            item.classId === classId &&
            (options.includeInactive || item.membershipStatus !== "inactive")
        );
      }
      return [];
    }
    throw error;
  }
}

export async function getStudentById(
  id: string,
  options: { organizationId?: string | null; allowCached?: boolean } = {}
): Promise<Student | null> {
  const captured = await captureStudentReadContext(options.organizationId, "getStudentById");
  if (!captured) return null;
  const revision = studentDirectoryRevision;
  const context = { identity: captured.identity, assertCurrent: async () => {
    await captured.assertCurrent();
    if (revision !== studentDirectoryRevision) throw new StudentDirectoryChangedError();
  } };
  const cacheKey = buildStudentsCacheKey(captured.organizationId);
  const isFull = (student: Student | undefined): student is Student => Boolean(student &&
    student.id === id && student.organizationId === captured.organizationId &&
    ["name", "phone", "loginEmail", "guardianName", "guardianPhone", "guardianRelation", "birthDate", "healthIssueNotes", "medicationNotes", "healthObservations", "positionPrimary", "positionSecondary", "athleteObjective", "learningStyle", "createdAt"].every(key => typeof student[key as keyof Student] === "string") &&
    typeof student.healthIssue === "boolean" && typeof student.medicationUse === "boolean" && typeof student.age === "number");
  try {
    await context.assertCurrent();
    const rows = await supabaseGet<StudentRow[]>(
      `/students?select=*&id=eq.${encodeURIComponent(id)}&organization_id=eq.${encodeURIComponent(captured.organizationId)}&limit=1`, captured.identity,
    );
    await context.assertCurrent();
    const row = rows[0];
    if (!row) return null;
    if (row.id !== id || row.organization_id !== captured.organizationId) throw new Error("A ficha recebida não corresponde ao atleta solicitado.");
    const mapped = mapStudentRow(row, captured.organizationId);
    await persistStudentDetail(cacheKey, id, { kind: "full", student: { ...mapped, financialStatus: "unknown" } }, context);
    const [student] = await hydrateStudentFinancialStatuses([mapped], captured.organizationId, true, context);
    await context.assertCurrent();
    return student ?? null;
  } catch (error) {
    await context.assertCurrent();
    if (!isNetworkError(error)) throw error;
    if (options.allowCached === false) throw error;
    const detail = await readCache<StudentDetailCacheEntry>(`${cacheKey}_detail_${encodeURIComponent(id)}`);
    await context.assertCurrent();
    if (detail?.kind === "invalidated") throw new Error("Conecte-se à internet para atualizar esta ficha.");
    if (detail?.kind === "full" && isFull(detail.student)) return { ...detail.student, financialStatus: "unknown" };
    const full = await readCache<Student[]>(cacheKey);
    await context.assertCurrent();
    const cached = full?.find(student => student.id === id);
    if (isFull(cached)) return { ...cached, financialStatus: "unknown" };
    throw new Error("Conecte-se à internet para carregar esta ficha pela primeira vez.");
  }
}

export async function getStudentOperationalHistory(
  studentId: string,
  options: {
    organizationId?: string | null;
    includeFinancial?: boolean;
  } = {},
): Promise<StudentOperationalEvent[]> {
  const organizationId = await getScopedOrganizationId(
    options.organizationId,
    "getStudentOperationalHistory",
  );
  if (!organizationId) return [];

  const membershipPromise = supabaseGet<StudentMembershipEventRow[]>(
    `/student_membership_events?select=*&student_id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(organizationId)}&order=changed_at.desc`,
  ).catch((error) => {
    if (isMissingRelation(error, "student_membership_events")) return [];
    throw error;
  });
  const financialPromise = options.includeFinancial
    ? supabaseGet<StudentFinancialEventRow[]>(
        `/student_financial_events?select=*&student_id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(organizationId)}&order=changed_at.desc`,
      ).catch((error) => {
        if (isMissingRelation(error, "student_financial_events")) return [];
        throw error;
      })
    : Promise.resolve([] as StudentFinancialEventRow[]);

  const [membershipRows, financialRows] = await Promise.all([
    membershipPromise,
    financialPromise,
  ]);

  return [
    ...membershipRows.map<StudentOperationalEvent>((row) => ({
      id: row.id,
      kind: "membership",
      previousStatus: row.previous_status ?? null,
      status: row.status,
      reason: row.reason ?? null,
      source: row.source,
      changedAt: row.changed_at,
      changedBy: row.changed_by ?? null,
    })),
    ...financialRows.map<StudentOperationalEvent>((row) => ({
      id: row.id,
      kind: "financial",
      previousStatus: row.previous_status ?? null,
      status: row.status,
      reason: null,
      source: row.source,
      changedAt: row.changed_at,
      changedBy: row.changed_by ?? null,
    })),
  ].sort((left, right) => right.changedAt.localeCompare(left.changedAt));
}

export async function saveStudent(student: Student) {
  const normalizedLoginEmail = student.loginEmail?.trim().toLowerCase() || null;
  const activeOrganizationId =
    student.organizationId || (await getActiveOrganizationId());
  const rgRaw = student.rg?.trim() || null;
  const rgNormalized = rgRaw ? normalizeRg(rgRaw) : null;
  const raDigits = normalizeRaDigits(student.ra);
  const raStartYear = deriveRaStartYear(raDigits);
  const cpfCandidate = String(student.cpfMasked ?? "").trim();
  const cpfDigits = normalizeCpfDigits(cpfCandidate);
  const shouldProcessCpf = Boolean(cpfCandidate) && !cpfCandidate.includes("*");
  if (shouldProcessCpf && cpfDigits && !validateCpf(cpfDigits)) {
    throw new Error("CPF inválido.");
  }
  const payload: Record<string, unknown> = {
    id: student.id,
    name: student.name,
    ra: raDigits || null,
    ra_start_year: raStartYear,
    external_id: student.externalId?.trim() || null,
    rg: rgRaw,
    rg_normalized: rgNormalized,
    college_course: student.collegeCourse?.trim() || null,
    is_experimental: Boolean(student.isExperimental),
    membership_status: student.membershipStatus ?? "active",
    // Compatibility facade only. Financial mutations use the dedicated RPC.
    financial_status: "unknown",
    inactivated_at: student.inactivatedAt ?? null,
    inactivated_by: student.inactivatedBy ?? null,
    inactivation_reason: student.inactivationReason?.trim() || null,
    source_pre_registration_id: student.sourcePreRegistrationId?.trim() || null,
    classid: student.classId,
    age: student.age,
    phone: student.phone,
    login_email: normalizedLoginEmail,
    guardian_name: student.guardianName?.trim() || null,
    guardian_phone: student.guardianPhone?.trim() || null,
    guardian_relation: student.guardianRelation?.trim() || null,
    address: student.address?.trim() || null,
    gender_identity: student.genderIdentity?.trim() || null,
    health_issue: student.healthIssue ?? false,
    health_issue_notes: student.healthIssue ? student.healthIssueNotes?.trim() || null : null,
    medication_use: student.medicationUse ?? false,
    medication_notes: student.medicationUse ? student.medicationNotes?.trim() || null : null,
    health_observations: student.healthObservations?.trim() || null,
    position_primary: student.positionPrimary ?? "indefinido",
    position_secondary: student.positionSecondary ?? "indefinido",
    athlete_objective: student.athleteObjective ?? "base",
    learning_style: student.learningStyle ?? "misto",
    birthdate: student.birthDate ? student.birthDate : null,
    createdat: student.createdAt,
  };
  if (shouldProcessCpf && cpfDigits) {
    payload.cpf_input = cpfDigits;
  }
  if (activeOrganizationId) {
    payload.organization_id = activeOrganizationId;
  }
  try {
    await supabasePost("/students", [payload]);
    await invalidateStudentDirectoryReads(activeOrganizationId, [student.id]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isMissingColumnInSchemaCache(error, "college_course")) {
      const fallbackPayload = { ...payload };
      delete fallbackPayload.college_course;
      await supabasePost("/students", [fallbackPayload]);
      await invalidateStudentDirectoryReads(activeOrganizationId, [student.id]);
      return;
    }
    if (message.includes("students_cpf_athlete_account_excl")) {
      throw new Error("Não foi possível vincular este CPF à conta. Procure a coordenação.");
    }
    if (message.includes("students_org_cpf_hmac_uidx")) {
      throw new Error("Já existe um aluno com este CPF nesta organização.");
    }
    if (message.includes("students_org_ra_uidx")) {
      throw new Error("Já existe um aluno com este RA nesta organização.");
    }
    throw error;
  }
}

export async function updateStudent(
  student: Student,
  healthBaseline?: Student,
  {
    requireWriteConfirmation = false,
    preserveCpfAndGender = false,
  }: { requireWriteConfirmation?: boolean; preserveCpfAndGender?: boolean } = {},
) {
  const normalizedLoginEmail = student.loginEmail?.trim().toLowerCase() || null;
  const writeContext = requireWriteConfirmation
    ? await captureStudentReadContext(student.organizationId, "updateStudent")
    : null;
  if (requireWriteConfirmation && !writeContext) throw new Error("Selecione uma organização ativa.");
  const activeOrganizationId =
    writeContext?.organizationId ?? (student.organizationId || (await getActiveOrganizationId()));
  const rgRaw = student.rg?.trim() || null;
  const rgNormalized = rgRaw ? normalizeRg(rgRaw) : null;
  const raDigits = normalizeRaDigits(student.ra);
  const raStartYear = deriveRaStartYear(raDigits);
  const cpfCandidate = String(student.cpfMasked ?? "").trim();
  const cpfDigits = normalizeCpfDigits(cpfCandidate);
  const shouldProcessCpf = !preserveCpfAndGender && Boolean(cpfCandidate) && !cpfCandidate.includes("*");
  if (shouldProcessCpf && cpfDigits && !validateCpf(cpfDigits)) {
    throw new Error("CPF inválido.");
  }
  const payload: Record<string, unknown> = {
    name: student.name,
    ra: raDigits || null,
    ra_start_year: raStartYear,
    external_id: student.externalId?.trim() || null,
    rg: rgRaw,
    rg_normalized: rgNormalized,
    college_course: student.collegeCourse?.trim() || null,
    is_experimental: Boolean(student.isExperimental),
    membership_status: student.membershipStatus ?? "active",
    // Compatibility facade only. Financial mutations use the dedicated RPC.
    financial_status: "unknown",
    inactivated_at: student.inactivatedAt ?? null,
    inactivated_by: student.inactivatedBy ?? null,
    inactivation_reason: student.inactivationReason?.trim() || null,
    source_pre_registration_id: student.sourcePreRegistrationId?.trim() || null,
    classid: student.classId,
    age: student.age,
    phone: student.phone,
    login_email: normalizedLoginEmail,
    guardian_name: student.guardianName?.trim() || null,
    guardian_phone: student.guardianPhone?.trim() || null,
    guardian_relation: student.guardianRelation?.trim() || null,
    address: student.address?.trim() || null,
    ...(!preserveCpfAndGender ? { gender_identity: student.genderIdentity?.trim() || null } : {}),
    position_primary: student.positionPrimary ?? "indefinido",
    position_secondary: student.positionSecondary ?? "indefinido",
    athlete_objective: student.athleteObjective ?? "base",
    learning_style: student.learningStyle ?? "misto",
    birthdate: student.birthDate ? student.birthDate : null,
    createdat: student.createdAt,
  };
  const healthIssue = student.healthIssue ?? false;
  const healthIssueNotes = healthIssue ? student.healthIssueNotes?.trim() || null : null;
  const medicationUse = student.medicationUse ?? false;
  const medicationNotes = medicationUse ? student.medicationNotes?.trim() || null : null;
  const healthObservations = student.healthObservations?.trim() || null;
  const baselineHealthIssue = healthBaseline?.healthIssue ?? false;
  const baselineMedicationUse = healthBaseline?.medicationUse ?? false;
  if (!healthBaseline || healthIssue !== baselineHealthIssue ||
      healthIssueNotes !== (baselineHealthIssue ? healthBaseline.healthIssueNotes?.trim() || null : null)) {
    payload.health_issue = healthIssue;
    payload.health_issue_notes = healthIssueNotes;
  }
  if (!healthBaseline || medicationUse !== baselineMedicationUse ||
      medicationNotes !== (baselineMedicationUse ? healthBaseline.medicationNotes?.trim() || null : null)) {
    payload.medication_use = medicationUse;
    payload.medication_notes = medicationNotes;
  }
  if (!healthBaseline || healthObservations !== (healthBaseline.healthObservations?.trim() || null)) {
    payload.health_observations = healthObservations;
  }
  if (shouldProcessCpf) {
    payload.cpf_input = cpfDigits;
  } else if (!preserveCpfAndGender && !cpfCandidate) {
    payload.cpf_input = "";
  }
  if (activeOrganizationId) {
    payload.organization_id = activeOrganizationId;
  }
  const path = `/students?id=eq.${encodeURIComponent(student.id)}${activeOrganizationId
    ? `&organization_id=eq.${encodeURIComponent(activeOrganizationId)}`
    : ""}`;
  const writeProfile = async (changes: Record<string, unknown>) => {
    if (!writeContext) {
      await supabasePatch(path, changes);
      return;
    }
    await writeContext.assertCurrent();
    const rows = await supabasePatch<{ id: string }[]>(
      `${path}&select=id`,
      changes,
      { Prefer: "return=representation" },
      writeContext.identity,
    );
    await writeContext.assertCurrent();
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.id !== student.id) {
      throw new Error("Não foi possível confirmar o salvamento da ficha. A coordenação pode atualizar esses dados.");
    }
  };
  try {
    await writeProfile(payload);
    await invalidateStudentDirectoryReads(activeOrganizationId, [student.id]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isMissingColumnInSchemaCache(error, "college_course")) {
      const fallbackPayload = { ...payload };
      delete fallbackPayload.college_course;
      await writeProfile(fallbackPayload);
      await invalidateStudentDirectoryReads(activeOrganizationId, [student.id]);
      return;
    }
    if (message.includes("students_cpf_athlete_account_excl")) {
      throw new Error("Não foi possível vincular este CPF à conta. Procure a coordenação.");
    }
    if (message.includes("students_org_cpf_hmac_uidx")) {
      throw new Error("Já existe um aluno com este CPF nesta organização.");
    }
    if (message.includes("students_org_ra_uidx")) {
      throw new Error("Já existe um aluno com este RA nesta organização.");
    }
    throw error;
  }
}

export async function revealStudentCpf(
  studentId: string,
  options: {
    reason: string;
    legalBasis?: string | null;
  }
) {
  const reason = options.reason.trim();
  if (!reason) {
    throw new Error("Motivo obrigatorio para revelar CPF.");
  }
  let rows: { cpf?: string | null }[] = [];
  try {
    rows = await supabasePost<{ cpf?: string | null }[]>(
      "/rpc/reveal_student_cpf",
      {
        p_student_id: studentId,
        p_reason: reason,
        p_legal_basis: options.legalBasis?.trim() || null,
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("CPF_NOT_AVAILABLE")) {
      throw new Error(
        "CPF completo indisponivel para este aluno. Salve o CPF novamente para habilitar a revelacao segura."
      );
    }
    if (message.includes("FORBIDDEN")) {
      throw new Error("Sem permissao para revelar CPF.");
    }
    if (message.includes("REASON_REQUIRED")) {
      throw new Error("Motivo obrigatorio para revelar CPF.");
    }
    throw error;
  }

  const first = Array.isArray(rows) ? rows[0] : null;
  const cpf = first?.cpf?.trim() || "";
  if (!cpf) {
    throw new Error("CPF indisponivel para este aluno.");
  }
  return cpf;
}

export async function updateStudentPhoto(studentId: string, photoUrl: string | null) {
  const activeOrganizationId = await getActiveOrganizationId();
  await supabasePatch(
    activeOrganizationId
      ? "/students?id=eq." +
          encodeURIComponent(studentId) +
          "&organization_id=eq." +
          encodeURIComponent(activeOrganizationId)
      : "/students?id=eq." + encodeURIComponent(studentId),
    {
      photo_url: photoUrl?.trim() || null,
    }
  );
  await invalidateStudentDirectoryReads(activeOrganizationId, [studentId]);
}

export async function updateStudentOperationalStatus(
  studentId: string,
  patch: {
    membershipStatus?: Student["membershipStatus"];
    financialStatus?: Student["financialStatus"];
    inactivationReason?: string | null;
  },
  options: { organizationId?: string | null } = {}
) {
  const captured = await captureStudentReadContext(options.organizationId, "updateStudentOperationalStatus");
  const activeOrganizationId = captured?.organizationId;
  if (!activeOrganizationId) {
    throw new Error("Selecione uma organização ativa.");
  }
  if (!captured) throw new Error("Selecione uma organização ativa.");

  if (patch.membershipStatus && patch.financialStatus) {
    throw new Error("Atualize o vínculo e o financeiro separadamente.");
  }

  const payload: Record<string, unknown> = {};
  if (patch.membershipStatus) {
    payload.membership_status = patch.membershipStatus;
    if (patch.membershipStatus === "inactive") {
      const inactivationReason = patch.inactivationReason?.trim() ?? "";
      if (!inactivationReason) {
        throw new Error("Informe o motivo da inativação.");
      }
      payload.inactivated_at = new Date().toISOString();
      payload.inactivated_by = (await getSessionUserId()) || null;
      payload.inactivation_reason = inactivationReason;
    } else {
      payload.inactivated_at = null;
      payload.inactivated_by = null;
      payload.inactivation_reason = null;
    }
  }
  if (Object.keys(payload).length === 0 && !patch.financialStatus) {
    throw new Error("Informe uma situação do aluno para atualizar.");
  }

  let updatedRow: StudentRow | null = null;
  if (Object.keys(payload).length > 0) {
    await captured.assertCurrent();
    const updatedRows = await supabasePatch<StudentRow[]>(
      `/students?id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(activeOrganizationId)}`,
      payload,
      { Prefer: "return=representation" }
    );
    await captured.assertCurrent();
    await invalidateStudentDirectoryReads(activeOrganizationId, [studentId]);
    updatedRow = updatedRows[0] ?? null;
    if (updatedRows.length !== 1 || !updatedRow) {
      throw new Error(
        "A situação do aluno não foi atualizada. Atualize a lista e tente novamente."
      );
    }

    const confirmedStudent = mapStudentRow(updatedRow, activeOrganizationId);
    if (
      patch.membershipStatus &&
      confirmedStudent.membershipStatus !== patch.membershipStatus
    ) {
      throw new Error(
        "O Supabase não confirmou a nova situação do aluno. Tente novamente."
      );
    }
  }

  let financialReceipt:
    | Pick<StudentFinancialStatusRow, "student_id" | "status">
    | null = null;
  if (patch.financialStatus) {
    await captured.assertCurrent();
    const financialRows = await supabasePost<StudentFinancialStatusRow[]>(
      "/rpc/set_student_financial_status",
      {
        p_org_id: activeOrganizationId,
        p_student_id: studentId,
        p_status: patch.financialStatus,
      }
    );
    await captured.assertCurrent();
    await invalidateStudentDirectoryReads(activeOrganizationId, [studentId]);
    financialReceipt = financialRows[0] ?? null;
    if (
      financialRows.length !== 1 ||
      !financialReceipt ||
      financialReceipt.student_id !== studentId ||
      financialReceipt.status !== patch.financialStatus
    ) {
      throw new Error(
        "O Supabase não confirmou a nova situação financeira. Tente novamente."
      );
    }
  }

  if (!updatedRow) {
    const rows = await supabaseGet<StudentRow[]>(
      `/students?select=*&id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(activeOrganizationId)}&limit=1`, captured.identity,
    );
    await captured.assertCurrent();
    updatedRow = rows[0] ?? null;
  }
  if (!updatedRow) {
    throw new Error("Aluno não encontrado nesta organização.");
  }

  const baseStudent = mapStudentRow(updatedRow, activeOrganizationId);
  if (baseStudent.id !== studentId || baseStudent.organizationId !== activeOrganizationId) throw new Error("A ficha recebida não corresponde ao atleta solicitado.");
  const revision = studentDirectoryRevision;
  const context = { identity: captured.identity, assertCurrent: async () => {
    await captured.assertCurrent();
    if (revision !== studentDirectoryRevision) throw new StudentDirectoryChangedError();
  } };
  await persistStudentDetail(buildStudentsCacheKey(activeOrganizationId), studentId, { kind: "full", student: { ...baseStudent, financialStatus: "unknown" } }, context);
  if (financialReceipt) {
    return { ...baseStudent, financialStatus: financialReceipt.status };
  }
  const [hydratedStudent] = await hydrateStudentFinancialStatuses(
    [baseStudent],
    activeOrganizationId, true, context,
  );
  return hydratedStudent ?? baseStudent;
}

export async function inactivateStudents(
  ids: string[],
  inactivationReason: string,
  options: { organizationId?: string | null } = {}
) {
  const studentIds = Array.from(
    new Set(ids.map((id) => id.trim()).filter(Boolean))
  );
  if (!studentIds.length) {
    throw new Error("Selecione pelo menos um aluno para inativar.");
  }

  const reason = inactivationReason.trim();
  if (!reason) {
    throw new Error("Informe o motivo da inativação.");
  }
  if (reason.length > 240) {
    throw new Error("O motivo da inativação deve ter no máximo 240 caracteres.");
  }

  const activeOrganizationId =
    options.organizationId ?? (await getActiveOrganizationId());
  if (!activeOrganizationId) {
    throw new Error("Selecione uma organização ativa.");
  }

  const inFilter = buildStudentsInFilter(studentIds);
  const inactivatedAt = new Date().toISOString();
  const updatedRows = await supabasePatch<StudentRow[]>(
    `/students?organization_id=eq.${encodeURIComponent(activeOrganizationId)}&id=in.(${inFilter})`,
    {
      membership_status: "inactive",
      inactivated_at: inactivatedAt,
      inactivated_by: (await getSessionUserId()) || null,
      inactivation_reason: reason,
    },
    { Prefer: "return=representation" }
  );

  await invalidateStudentDirectoryReads(activeOrganizationId, studentIds);
  const confirmedIds = new Set(updatedRows.map((row) => row.id));
  if (
    updatedRows.length !== studentIds.length ||
    studentIds.some((studentId) => !confirmedIds.has(studentId))
  ) {
    throw new Error(
      "O servidor não confirmou a inativação de todos os alunos. Atualize a lista e tente novamente."
    );
  }

  const updatedStudents = updatedRows.map((row) =>
    mapStudentRow(row, activeOrganizationId)
  );
  if (
    updatedStudents.some(
      (student) =>
        student.membershipStatus !== "inactive" ||
        student.inactivationReason !== reason
    )
  ) {
    throw new Error(
      "O Supabase não confirmou a inativação solicitada. Tente novamente."
    );
  }
  return hydrateStudentFinancialStatuses(
    updatedStudents,
    activeOrganizationId
  );
}

export async function reactivateStudents(ids: string[], { organizationId }: { organizationId: string }) {
  const studentIds = new Set(ids.map(id => id.trim()));
  if (!studentIds.size || studentIds.has("")) {
    throw new Error("Selecione os alunos inativos que deseja reativar.");
  }
  if (!organizationId?.trim()) {
    throw new Error("Selecione a organização da turma.");
  }
  const context = await captureStudentReadContext(organizationId, "reactivateStudents");
  if (!context || await getActiveOrganizationId() !== organizationId) {
    throw new Error("Selecione a organização da turma.");
  }

  const inFilter = [...studentIds].map(id => encodeURIComponent(JSON.stringify(id))).join(",");
  const columns = "id,organization_id,membership_status,inactivated_at,inactivated_by,inactivation_reason";
  type Receipt = Pick<StudentRow, "id" | "organization_id" | "membership_status" | "inactivated_at" | "inactivated_by" | "inactivation_reason">;
  await context.assertCurrent();
  const rows = await supabasePatch<Receipt[]>(
    `/students?organization_id=eq.${encodeURIComponent(organizationId)}&membership_status=eq.inactive&id=in.(${inFilter})&select=${columns}`,
    { membership_status: "active", inactivated_at: null, inactivated_by: null, inactivation_reason: null },
    { Prefer: "return=representation" },
    context.identity,
  );
  await context.assertCurrent();
  await invalidateStudentDirectoryReads(organizationId, [...studentIds]);
  await context.assertCurrent();

  const confirmedIds = new Set(rows.map(row => row.id));
  if (rows.length !== studentIds.size || confirmedIds.size !== studentIds.size ||
      rows.some(row => !studentIds.has(row.id) || row.organization_id !== organizationId ||
        row.membership_status !== "active" || row.inactivated_at !== null ||
        row.inactivated_by !== null || row.inactivation_reason !== null)) {
    throw new Error("O servidor não confirmou a reativação de todos os alunos. Atualize a lista.");
  }
  return rows.map(({ id }) => ({ id }));
}

// Permanent erasure is intentionally kept separate from operational lifecycle
// actions. Product screens must inactivate athletes instead of calling these
// helpers; explicit LGPD workflows may still need physical deletion.
export async function deleteStudent(id: string) {
  const activeOrganizationId = await getActiveOrganizationId();
  await supabaseDelete(
    activeOrganizationId
      ? "/students?id=eq." +
          encodeURIComponent(id) +
          "&organization_id=eq." +
          encodeURIComponent(activeOrganizationId)
      : "/students?id=eq." + encodeURIComponent(id)
  );
  await invalidateStudentDirectoryReads(activeOrganizationId, [id]);
}

export async function deleteStudents(ids: string[]) {
  const filteredIds = ids.map((id) => id.trim()).filter(Boolean);
  if (!filteredIds.length) return;
  const activeOrganizationId = await getActiveOrganizationId();
  const inFilter = buildStudentsInFilter(filteredIds);
  await supabaseDelete(
    activeOrganizationId
      ? "/students?organization_id=eq." +
          encodeURIComponent(activeOrganizationId) +
          "&id=in.(" +
          inFilter +
          ")"
      : "/students?id=in.(" + inFilter + ")"
  );
  await invalidateStudentDirectoryReads(activeOrganizationId, filteredIds);
}

export async function moveStudentsToClass(
  ids: string[],
  fromClassId: string,
  toClassId: string,
  organizationId?: string | null
) {
  const filteredIds = ids.map((id) => id.trim()).filter(Boolean);
  if (!filteredIds.length || fromClassId === toClassId) return;

  const activeOrganizationId = organizationId ?? (await getActiveOrganizationId());
  if (!activeOrganizationId) {
    throw new Error("Selecione uma organização ativa.");
  }

  const receiptRows = await supabasePost<{ moved_count: number }[]>(
    "/rpc/move_students_to_class",
    {
      p_org_id: activeOrganizationId,
      p_student_ids: filteredIds,
      p_from_class_id: fromClassId,
      p_to_class_id: toClassId,
    },
    { Prefer: "return=representation" },
  );
  await invalidateStudentDirectoryReads(activeOrganizationId, filteredIds);
  const movedCount = Number(receiptRows[0]?.moved_count ?? -1);
  if (movedCount !== new Set(filteredIds).size) {
    throw new Error(
      "O servidor não confirmou a movimentação de todos os alunos.",
    );
  }
}

export async function getProfileStudentEnrollments(studentId: string, organizationId: string) {
  const context = await captureStudentReadContext(organizationId, "getProfileStudentEnrollments");
  if (!context || !studentId) throw new Error("Aluno ou organização indisponível.");
  return getAllStudentReadPages<Pick<StudentClassEnrollmentRow, "id" | "class_id" | "status">>(
    (offset, limit) => `/student_class_enrollments?select=id,class_id,status&student_id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(context.organizationId)}&order=id.asc&offset=${offset}&limit=${limit}`,
    "matrículas do perfil", context,
  );
}

export async function getOwnStudentClassHistory(studentId: string, organizationId: string) {
  const context = await captureStudentReadContext(organizationId, "getOwnStudentClassHistory");
  if (!context || !studentId) throw new Error("Aluno ou organização indisponível.");
  const rows = await supabasePost<{ class_id: string; class_name: string; unit: string | null; status: string }[]>(
    "/rpc/get_my_student_class_history", { p_student_id: studentId, p_organization_id: context.organizationId },
    undefined, context.identity,
  );
  await context.assertCurrent();
  return rows;
}

export async function getStudentClassIds(
  studentId: string,
  options: { organizationId?: string | null } = {}
): Promise<string[]> {
  const organizationId = await getScopedOrganizationId(
    options.organizationId,
    "getStudentClassIds"
  );
  if (!organizationId) return [];
  const student = await getStudentById(studentId, { organizationId });
  if (!student) throw new Error("Aluno não encontrado nesta organização.");
  const rows = await supabaseGet<StudentClassEnrollmentRow[]>(
    `/student_class_enrollments?select=*&student_id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(organizationId)}&status=eq.active`
  ).catch((error) => {
    if (isMissingRelation(error, "student_class_enrollments")) return [];
    throw error;
  });
  return Array.from(
    new Set([student.classId, ...rows.map((row) => row.class_id)].filter(Boolean))
  );
}

export async function setStudentClassIds(
  studentId: string,
  requestedClassIds: string[],
  options: { organizationId?: string | null } = {}
): Promise<{ before: string[]; after: string[] }> {
  const organizationId = await getScopedOrganizationId(
    options.organizationId,
    "setStudentClassIds"
  );
  if (!organizationId) throw new Error("Organização ativa não encontrada.");
  const student = await getStudentById(studentId, { organizationId });
  if (!student) throw new Error("Aluno não encontrado nesta organização.");

  const availableClasses = await getClasses({ organizationId });
  const classById = new Map(availableClasses.map((item) => [item.id, item]));
  const after = Array.from(new Set(requestedClassIds.map((id) => id.trim()).filter(Boolean)));
  if (!after.length) throw new Error("O aluno precisa permanecer em pelo menos uma turma.");
  if (after.some((classId) => !classById.has(classId))) {
    throw new Error("Uma das turmas não pertence à organização ativa.");
  }

  const before = await getStudentClassIds(studentId, { organizationId });
  const nextPrimaryClassId = after.includes(student.classId) ? student.classId : after[0];
  const existingRows = await supabaseGet<StudentClassEnrollmentRow[]>(
    `/student_class_enrollments?select=*&student_id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(organizationId)}`
  ).catch((error) => {
    if (isMissingRelation(error, "student_class_enrollments")) return [];
    throw error;
  });
  const existingByClassId = new Map(existingRows.map((row) => [row.class_id, row]));

  for (const classId of after) {
    const targetClass = classById.get(classId)!;
    const existing = existingByClassId.get(classId);
    if (existing) {
      if (existing.status === "active" && existing.modality === targetClass.modality) continue;
      await supabasePatch(
        `/student_class_enrollments?id=eq.${encodeURIComponent(existing.id)}&organization_id=eq.${encodeURIComponent(organizationId)}`,
        { status: "active", modality: targetClass.modality, updated_at: new Date().toISOString() }
      );
      continue;
    }
    await createStudentClassEnrollment(
      studentId,
      classId,
      targetClass.modality,
      organizationId
    );
  }

  await supabasePatch(
    `/students?id=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(organizationId)}`,
    { classid: nextPrimaryClassId }
  );
  await invalidateStudentDirectoryReads(organizationId, [studentId]);

  for (const row of existingRows) {
    if (after.includes(row.class_id) || row.status === "inactive") continue;
    await supabasePatch(
      `/student_class_enrollments?id=eq.${encodeURIComponent(row.id)}&organization_id=eq.${encodeURIComponent(organizationId)}`
      ,
      { status: "inactive", updated_at: new Date().toISOString() }
    );
  }

  return { before, after };
}

// ---------------------------------------------------------------------------
// Pre-registrations
// ---------------------------------------------------------------------------

const mapStudentPreRegistrationRow = (
  row: StudentPreRegistrationRow
): StudentPreRegistration => ({
  id: row.id,
  organizationId: row.organization_id,
  childName: row.child_name,
  guardianName: row.guardian_name,
  guardianPhone: row.guardian_phone,
  ageOrBirth: row.age_or_birth ?? null,
  classInterest: row.class_interest ?? null,
  unitInterest: row.unit_interest ?? null,
  trialDate: row.trial_date ?? null,
  status: normalizeStudentPreRegistrationStatus(row.status),
  notes: row.notes ?? null,
  convertedStudentId: row.converted_student_id ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export async function getStudentPreRegistrations(
  options: {
    organizationId?: string | null;
    status?: StudentPreRegistrationStatus | null;
  } = {}
): Promise<StudentPreRegistration[]> {
  try {
    const organizationId = await getScopedOrganizationId(
      options.organizationId,
      "getStudentPreRegistrations"
    );
    if (!organizationId) return [];

    const statusFilter =
      options.status && options.status.trim()
        ? `&status=eq.${encodeURIComponent(options.status)}`
        : "";
    const rows = await supabaseGet<StudentPreRegistrationRow[]>(
      `/student_pre_registrations?select=*&organization_id=eq.${encodeURIComponent(
        organizationId
      )}${statusFilter}&order=created_at.desc`
    );
    return rows.map(mapStudentPreRegistrationRow);
  } catch (error) {
    if (isMissingRelation(error, "student_pre_registrations")) return [];
    if (isNetworkError(error) || isAuthError(error)) return [];
    throw error;
  }
}

export async function saveStudentPreRegistration(
  item: Omit<StudentPreRegistration, "createdAt" | "updatedAt">
) {
  const organizationId = await getScopedOrganizationId(
    item.organizationId,
    "saveStudentPreRegistration"
  );
  if (!organizationId) throw new Error("Organização ativa não encontrada.");
  const now = new Date().toISOString();
  await supabasePost("/student_pre_registrations", [
    {
      id: item.id,
      organization_id: organizationId,
      child_name: item.childName.trim(),
      guardian_name: item.guardianName.trim(),
      guardian_phone: item.guardianPhone.trim(),
      age_or_birth: item.ageOrBirth?.trim() || null,
      class_interest: item.classInterest?.trim() || null,
      unit_interest: item.unitInterest?.trim() || null,
      trial_date: item.trialDate?.trim() || null,
      status: item.status,
      notes: item.notes?.trim() || null,
      converted_student_id: item.convertedStudentId?.trim() || null,
      created_at: now,
      updated_at: now,
    },
  ]);
}

export async function updateStudentPreRegistration(
  item: Omit<StudentPreRegistration, "createdAt" | "updatedAt">
) {
  const organizationId = await getScopedOrganizationId(
    item.organizationId,
    "updateStudentPreRegistration"
  );
  if (!organizationId) throw new Error("Organização ativa não encontrada.");
  await supabasePatch(
    `/student_pre_registrations?id=eq.${encodeURIComponent(
      item.id
    )}&organization_id=eq.${encodeURIComponent(organizationId)}`,
    {
      child_name: item.childName.trim(),
      guardian_name: item.guardianName.trim(),
      guardian_phone: item.guardianPhone.trim(),
      age_or_birth: item.ageOrBirth?.trim() || null,
      class_interest: item.classInterest?.trim() || null,
      unit_interest: item.unitInterest?.trim() || null,
      trial_date: item.trialDate?.trim() || null,
      status: item.status,
      notes: item.notes?.trim() || null,
      converted_student_id: item.convertedStudentId?.trim() || null,
      updated_at: new Date().toISOString(),
    }
  );
}

export async function deleteStudentPreRegistration(id: string) {
  const organizationId = await getActiveOrganizationId();
  await supabaseDelete(
    organizationId
      ? `/student_pre_registrations?id=eq.${encodeURIComponent(
          id
        )}&organization_id=eq.${encodeURIComponent(organizationId)}`
      : `/student_pre_registrations?id=eq.${encodeURIComponent(id)}`
  );
}

export async function convertStudentPreRegistration(
  preRegistration: Omit<StudentPreRegistration, "createdAt" | "updatedAt">,
  studentPayload: Student
) {
  await saveStudent({
    ...studentPayload,
    isExperimental: true,
    sourcePreRegistrationId: preRegistration.id,
  });
  await updateStudentPreRegistration({
    ...preRegistration,
    status: "converted",
    convertedStudentId: studentPayload.id,
  });
}

// ---------------------------------------------------------------------------
// Athlete intakes
// ---------------------------------------------------------------------------

export async function getAthleteIntakesByClass(
  classId: string,
  options: { organizationId?: string | null } = {}
): Promise<AthleteIntake[]> {
  try {
    const activeOrganizationId =
      options.organizationId ?? (await getActiveOrganizationId());
    const rows = await supabaseGet<AthleteIntakeRow[]>(
      activeOrganizationId
        ? "/athlete_intakes?select=*&class_id=eq." +
            encodeURIComponent(classId) +
            "&organization_id=eq." +
            encodeURIComponent(activeOrganizationId) +
            "&order=updated_at.desc"
        : "/athlete_intakes?select=*&class_id=eq." + encodeURIComponent(classId) + "&order=updated_at.desc"
    );
    return rows.map(mapAthleteIntakeRow);
  } catch (error) {
    if (isMissingRelation(error, "athlete_intakes")) return [];
    if (isNetworkError(error) || isAuthError(error)) return [];
    throw error;
  }
}

export async function syncGoogleFormsAthleteIntakes(params: {
  rawRows: Record<string, string>[];
  organizationId?: string | null;
  classes?: ClassGroup[];
  modalityClassMap?: Record<string, string | null>;
}): Promise<SyncGoogleFormsAthleteIntakesResult> {
  const organizationId = await getScopedOrganizationId(
    params.organizationId,
    "syncGoogleFormsAthleteIntakes"
  );
  if (!organizationId) throw new Error("Organização ativa não encontrada.");

  const prepared = params.rawRows
    .map((row) => {
      const intake = mapGoogleFormsRowToAthleteIntake(row);
      if (!intake.fullName.trim()) return null;
      return { row, intake };
    })
    .filter((item): item is { row: Record<string, string>; intake: AthleteIntake } => Boolean(item));

  if (!prepared.length) {
    return {
      total: 0,
      created: 0,
      updated: 0,
      matchedStudents: 0,
      linkedClasses: 0,
      suggestedClasses: 0,
      modalityMappedClasses: 0,
    };
  }

  const [students, classes, existingRows] = await Promise.all([
    getStudents({ organizationId }),
    params.classes?.length
      ? Promise.resolve(params.classes.filter((item) => item.organizationId === organizationId))
      : getClasses({ organizationId }),
    (async () => {
      try {
        return await supabaseGet<AthleteIntakeRow[]>(
          `/athlete_intakes?select=*&organization_id=eq.${encodeURIComponent(
            organizationId
          )}&order=updated_at.desc`
        );
      } catch (error) {
        if (isMissingRelation(error, "athlete_intakes")) return [];
        throw error;
      }
    })(),
  ]);

  const existingIntakes = existingRows.map(mapAthleteIntakeRow);
  const existingByStudentId = new Map<string, AthleteIntake>();
  const existingByRa = new Map<string, AthleteIntake>();
  const existingByEmail = new Map<string, AthleteIntake>();
  const existingByNameBirth = new Map<string, AthleteIntake>();

  const registerExistingIntake = (intake: AthleteIntake) => {
    if (intake.studentId?.trim()) existingByStudentId.set(intake.studentId, intake);
    const normalizedRa = normalizeRaDigits(intake.ra);
    if (normalizedRa) existingByRa.set(normalizedRa, intake);
    const normalizedEmail = String(intake.email ?? "").trim().toLowerCase();
    if (normalizedEmail) existingByEmail.set(normalizedEmail, intake);
    const nameBirthKey = buildAthleteIntakeNameBirthKey(intake.fullName, intake.birthDate);
    if (nameBirthKey) existingByNameBirth.set(nameBirthKey, intake);
  };

  existingIntakes.forEach(registerExistingIntake);

  const studentById = new Map(students.map((student) => [student.id, student]));
  const matches = matchAthleteIntakeToStudents(
    prepared.map((item) => item.intake),
    students
  );
  const matchedStudentIdByIntakeId = new Map(
    matches.matches.map((match) => [match.intakeId, match.studentId])
  );

  const result: SyncGoogleFormsAthleteIntakesResult = {
    total: prepared.length,
    created: 0,
    updated: 0,
    matchedStudents: 0,
    linkedClasses: 0,
    suggestedClasses: 0,
    modalityMappedClasses: 0,
  };

  for (const item of prepared) {
    const matchedStudentId = matchedStudentIdByIntakeId.get(item.intake.id) ?? null;
    const matchedStudent = matchedStudentId ? studentById.get(matchedStudentId) ?? null : null;
    const resolvedClass = resolveAthleteIntakeClassId({
      row: item.row,
      intake: item.intake,
      fallbackClassId: matchedStudent?.classId ?? null,
      modalityClassMap: params.modalityClassMap,
      classes,
    });
    const resolvedClassId = resolvedClass.classId;

    const normalizedRa = normalizeRaDigits(item.intake.ra);
    const normalizedEmail = String(item.intake.email ?? "").trim().toLowerCase();
    const nameBirthKey = buildAthleteIntakeNameBirthKey(item.intake.fullName, item.intake.birthDate);

    const existing =
      (matchedStudentId ? existingByStudentId.get(matchedStudentId) : undefined) ??
      (normalizedRa ? existingByRa.get(normalizedRa) : undefined) ??
      (normalizedEmail ? existingByEmail.get(normalizedEmail) : undefined) ??
      (nameBirthKey ? existingByNameBirth.get(nameBirthKey) : undefined) ??
      null;

    const nowIso = new Date().toISOString();
    const payload = {
      organization_id: organizationId,
      class_id: resolvedClassId,
      student_id: matchedStudentId,
      full_name: item.intake.fullName,
      ra: normalizedRa || null,
      sex: item.intake.sex,
      birth_date: item.intake.birthDate,
      email: normalizedEmail || null,
      modalities: item.intake.modalities,
      parq_positive: item.intake.parqPositive,
      cardio_risk: item.intake.cardioRisk,
      ortho_risk: item.intake.orthoRisk,
      current_injury: item.intake.currentInjury,
      smoker: item.intake.smoker,
      allergies: item.intake.allergies,
      major_surgery: item.intake.majorSurgery,
      family_history_risk: item.intake.familyHistoryRisk,
      dizziness_or_syncope: item.intake.dizzinessOrSyncope,
      needs_medical_clearance: item.intake.needsMedicalClearance,
      needs_individual_attention: item.intake.needsIndividualAttention,
      jump_restriction: item.intake.jumpRestriction,
      risk_status: item.intake.riskStatus,
      tags: item.intake.tags,
      notes: item.intake.notes,
      updated_at: nowIso,
    };

    if (matchedStudentId) result.matchedStudents += 1;
    if (resolvedClassId) result.linkedClasses += 1;
    if (resolvedClass.source === "suggested" && resolvedClassId) result.suggestedClasses += 1;
    if (resolvedClass.source === "modality" && resolvedClassId) result.modalityMappedClasses += 1;

    if (existing) {
      await supabasePatch(
        `/athlete_intakes?id=eq.${encodeURIComponent(existing.id)}&organization_id=eq.${encodeURIComponent(
          organizationId
        )}`,
        payload
      );
      registerExistingIntake({
        ...existing,
        classId: resolvedClassId,
        studentId: matchedStudentId,
        fullName: item.intake.fullName,
        ra: normalizedRa || null,
        sex: item.intake.sex,
        birthDate: item.intake.birthDate,
        email: normalizedEmail || null,
        modalities: item.intake.modalities,
        parqPositive: item.intake.parqPositive,
        cardioRisk: item.intake.cardioRisk,
        orthoRisk: item.intake.orthoRisk,
        currentInjury: item.intake.currentInjury,
        smoker: item.intake.smoker,
        allergies: item.intake.allergies,
        majorSurgery: item.intake.majorSurgery,
        familyHistoryRisk: item.intake.familyHistoryRisk,
        dizzinessOrSyncope: item.intake.dizzinessOrSyncope,
        needsMedicalClearance: item.intake.needsMedicalClearance,
        needsIndividualAttention: item.intake.needsIndividualAttention,
        jumpRestriction: item.intake.jumpRestriction,
        riskStatus: item.intake.riskStatus,
        tags: item.intake.tags,
        notes: item.intake.notes,
        updatedAt: nowIso,
      });
      result.updated += 1;
      continue;
    }

    await supabasePost("/athlete_intakes", [
      {
        id: item.intake.id,
        ...payload,
        created_at: nowIso,
      },
    ]);
    registerExistingIntake({
      ...item.intake,
      classId: resolvedClassId,
      studentId: matchedStudentId,
      ra: normalizedRa || null,
      email: normalizedEmail || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    result.created += 1;
  }

  return result;
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

export async function saveAttendanceRecords(
  classId: string,
  date: string,
  records: AttendanceRecord[],
  options?: { allowQueue?: boolean; organizationId?: string; origin?: PendingWriteOrigin }
): Promise<{ status: "synced" | "queued" }> {
  const allowQueue = options?.allowQueue !== false;
  const context = await capturePendingWriteContext(options?.organizationId, options?.origin);
  const organizationId = context.origin.organizationId;
  const savePending = async () => {
    const now = Date.now();
    await enqueueWrite({
      id: "queue_att_" + now,
      kind: "attendance_records",
      origin: context.origin,
      payload: { classId, date, records },
      createdAt: new Date(now).toISOString(),
    });
    // The queue belongs to the captured owner, even if a session changed
    // during the request. Do not copy its records into the next owner's cache.
    await cacheAttendanceByDate(classId, date, records, organizationId, context.identity);
    return { status: "queued" as const };
  };
  // An edit of a queued attendance must replace the draft in the same stream.
  // Sending it directly would let the older pending payload overwrite it.
  if (allowQueue && options?.origin && await getPendingAttendanceRecords(classId, date)) {
    assertSessionIdentity(context.identity);
    return savePending();
  }
  try {
    const rows: AttendanceRow[] = records.map((record) => ({
      id: record.id,
      classid: record.classId,
      studentid: record.studentId,
      date: record.date,
      status: record.status,
      note: record.note,
      organization_id: organizationId ?? undefined,
      pain_score:
        typeof record.painScore === "number" && Number.isFinite(record.painScore)
          ? record.painScore
          : null,
      createdat: record.createdAt,
    }));

    const receipt = await supabasePost<{ saved_count: number }[]>(
      "/rpc/replace_attendance_records",
      { p_org_id: organizationId, p_class_id: classId, p_date: date, p_records: rows },
      undefined, context.identity,
    );
    if (receipt?.length !== 1 || receipt[0].saved_count !== rows.length) {
      throw new Error("O servidor não confirmou a chamada. Atualize a lista e tente novamente.");
    }

    await cacheAttendanceByDate(classId, date, records, organizationId, context.identity);

    try {
      const activeOrganizationId = await getActiveOrganizationId();
      assertSessionIdentity(context.identity);
      if (activeOrganizationId !== organizationId) return { status: "synced" };
      const [classInfo, plans] = await Promise.all([
        getClassById(classId, { organizationId }),
        getTrainingPlans({ organizationId, classId }),
      ]);
      if (classInfo) {
        await capturePendingWriteContext(undefined, context.origin);
        const plan = resolveTrainingPlanForDate(plans, classInfo.id, date);
        await syncTrainingSessionFromAttendance({
          classInfo,
          date,
          records,
          plan,
          organizationId,
          identity: context.identity,
        });
      }
    } catch {
      // best-effort compatibility layer; legacy attendance save already succeeded
    }
    return { status: "synced" };
  } catch (error) {
    if (allowQueue && isDeferredWriteError(error)) {
      return savePending();
    }
    throw error;
  }
}

export async function getAttendanceByClass(
  classId: string,
  options: { organizationId?: string | null; freshContext?: StudentReadContext } = {}
): Promise<AttendanceRecord[]> {
  const organizationId = options.organizationId ?? (await getActiveOrganizationId());
  const rows = await supabaseGet<AttendanceRow[]>(
    organizationId
      ? `/attendance_logs?select=*&classid=eq.${encodeURIComponent(classId)}&organization_id=eq.${encodeURIComponent(organizationId)}&order=date.desc`
      : `/attendance_logs?select=*&classid=eq.${encodeURIComponent(classId)}&order=date.desc`,
    options.freshContext?.identity,
  );
  return rows.map(mapAttendanceRecord);
}

const mapAttendanceRecord = (row: AttendanceRow): AttendanceRecord => ({
  id: row.id,
  classId: row.classid,
  studentId: row.studentid,
  date: row.date,
  status: row.status === "faltou" ? "faltou" : "presente",
  note: row.note ?? "",
  painScore: row.pain_score ?? 0,
  createdAt: row.createdat,
});

async function readAttendanceDay(
  classId: string, date: string, organizationId: string | null,
  identity?: StudentReadContext["identity"],
) {
  const query = `/attendance_logs?select=*&classid=eq.${encodeURIComponent(classId)}&date=eq.${encodeURIComponent(date)}`;
  const rows = await supabaseGet<AttendanceRow[]>(
    organizationId ? `${query}&organization_id=eq.${encodeURIComponent(organizationId)}` : query,
    identity,
  );
  return rows.map(mapAttendanceRecord);
}

export async function refreshSessionFromSyncedAttendance(classId: string, date: string, context: PendingWriteContext) {
  const { organizationId } = context.origin;
  const [classInfo, plans, records] = await Promise.all([
    getClassById(classId, { organizationId }),
    getTrainingPlans({ organizationId, classId }),
    readAttendanceDay(classId, date, organizationId, context.identity),
  ]);
  await capturePendingWriteContext(undefined, context.origin);
  assertSessionIdentity(context.identity);
  await cacheAttendanceByDate(classId, date, records, organizationId, context.identity);
  if (classInfo) {
    await capturePendingWriteContext(undefined, context.origin);
    const plan = resolveTrainingPlanForDate(plans, classInfo.id, date);
    await syncTrainingSessionFromAttendance({ classInfo, date, records, plan, organizationId, identity: context.identity });
  }
}

export type AttendanceEditorStudent = Pick<Student, "id" | "name" | "photoUrl">;

type AttendanceRosterStudent = AttendanceEditorStudent & Pick<Student, "membershipStatus">;
type ResolveAttendanceRoster = (students: AttendanceRosterStudent[], records: AttendanceRecord[]) => AttendanceRosterStudent[];

async function readAttendanceRoster(classId: string, context: StudentReadContext & { organizationId: string }) {
  const rows = await readClassStudentProjection(classId, context, ["membership_status", "photo_url"]);
  return rows.map((row): AttendanceRosterStudent => ({
    id: row.id, name: row.name, photoUrl: row.photo_url ?? undefined,
    membershipStatus: row.membership_status === "inactive" ? "inactive" : "active",
  }));
}
type CachedAttendanceEditor = { students: AttendanceEditorStudent[]; records: AttendanceRecord[] };
const attendanceEditorKey = (classId: string) => `${CACHE_KEYS.attendanceRecords}_editor_${encodeURIComponent(classId)}`;

export async function getCachedAttendanceEditor(classId: string, date?: string) {
  const context = await captureStudentReadContext(undefined, "attendance-editor-cache");
  if (!context) return null;
  const key = attendanceEditorKey(classId);
  const recent = date ?? await readCache<string>(`${key}_recent`);
  const pending = await getPendingAttendanceRecords(classId, recent ?? undefined);
  const editorDate = recent ?? pending?.date;
  if (!editorDate) return null;
  const cached = await readCache<CachedAttendanceEditor>(`${key}_${editorDate}`);
  await context.assertCurrent();
  if (!cached) return null;
  return {
    date: editorDate, students: cached.students, records: pending?.records ?? cached.records,
    origin: { userId: context.identity.userId, organizationId: context.organizationId },
    assertCurrent: context.assertCurrent,
  };
}

/** Load the entire editor before allowing an atomic replacement of the day. */
export async function loadEmbeddedAttendance(classId: string, date: string, resolveRoster: ResolveAttendanceRoster) {
  const context = await captureStudentReadContext(undefined, "attendance-editor");
  if (!context) throw new Error("Organização indisponível.");
  const { identity, organizationId, assertCurrent } = context;
  const origin = { userId: identity.userId, organizationId };
  const editorKey = attendanceEditorKey(classId);
  const key = `${editorKey}_${date}`;
  const pendingAtStart = await getPendingAttendanceRecords(classId, date);
  await assertCurrent();

  // Wait for all reads: a permission error must prevent use of the cache even
  // when another request fails first due to a network interruption.
  const [roster, day] = await Promise.allSettled([
    readAttendanceRoster(classId, context),
    readAttendanceDay(classId, date, organizationId, identity),
  ]);
  await assertCurrent();
  const pending = (await getPendingAttendanceRecords(classId, date)) ?? pendingAtStart;
  await assertCurrent();

  if (roster.status === "fulfilled" && day.status === "fulfilled") {
    const records = pending?.records ?? day.value;
    const students = resolveRoster(roster.value, records).map(({ id, name, photoUrl }) => ({ id, name, photoUrl }));
    await writeCache(key, { students: students.map(({ id, name }) => ({ id, name })), records: day.value });
    await assertCurrent();
    await writeCache(`${editorKey}_recent`, date);
    await assertCurrent();
    return { students, records, origin, assertCurrent, offline: false };
  }

  const failures = [roster, day].filter((result) => result.status === "rejected");
  const nonNetworkFailure = failures.find(({ reason }) => isAuthError(reason) || !isNetworkError(reason));
  if (nonNetworkFailure) {
    await writeCache(key, null);
    throw nonNetworkFailure.reason;
  }
  const cached = await readCache<CachedAttendanceEditor>(key);
  await assertCurrent();
  // A complete previously loaded day can be edited locally. An empty day is
  // a known baseline and is distinct from the absence of a snapshot.
  if (!cached) throw failures[0].reason;
  let students = cached.students;
  if (roster.status === "fulfilled") {
    students = resolveRoster(roster.value, pending?.records ?? cached.records).map(({ id, name }) => ({ id, name }));
    await writeCache(key, { ...cached, students });
    await assertCurrent();
  }
  return { students, records: pending?.records ?? cached.records, origin, assertCurrent, offline: true };
}

export async function getAttendanceByDate(
  classId: string,
  date: string,
  options: { organizationId?: string | null } = {}
): Promise<AttendanceRecord[]> {
  const organizationId = options.organizationId ?? (await getActiveOrganizationId());
  try {
    const records = await readAttendanceDay(classId, date, organizationId);
    await cacheAttendanceByDate(classId, date, records, organizationId);
    return records;
  } catch (error) {
    if (isMissingRelation(error, "attendance_logs")) return [];
    const cached = await getCachedAttendanceByDate(classId, date, organizationId);
    if (cached.found && isNetworkError(error)) {
      return cached.records;
    }
    if (cached.records.length > 0) return cached.records;
    throw error;
  }
}

export async function getAttendanceByStudent(
  studentId: string,
  options: { organizationId?: string | null } = {}
): Promise<AttendanceRecord[]> {
  try {
    const organizationId = options.organizationId ?? (await getActiveOrganizationId());
    const rows = await supabaseGet<AttendanceRow[]>(
      organizationId
        ? `/attendance_logs?select=*&studentid=eq.${encodeURIComponent(studentId)}&organization_id=eq.${encodeURIComponent(organizationId)}&order=date.desc`
        : `/attendance_logs?select=*&studentid=eq.${encodeURIComponent(studentId)}&order=date.desc`
    );
    return rows.map((row) => ({
      id: row.id,
      classId: row.classid,
      studentId: row.studentid,
      date: row.date,
      status: row.status === "faltou" ? "faltou" : "presente",
      note: row.note ?? "",
      painScore: row.pain_score ?? 0,
      createdAt: row.createdat,
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("22P02") || message.includes("invalid input syntax for type uuid")) return [];
    throw error;
  }
}

type AttendanceReadOptions = { organizationId?: string | null; startIso?: string; endIso?: string; classId?: string; studentId?: string };
export type AttendanceSignalRecord = Pick<AttendanceRecord, "id" | "classId" | "studentId" | "date" | "status" | "createdAt">;

async function readAttendanceRows<Row extends Pick<AttendanceRow, "id" | "date">>(
  options: AttendanceReadOptions,
  columns: string,
  feature: string,
): Promise<Row[]> {
  const identity = getSessionIdentity();
  const cacheGeneration = getReadCacheGeneration();
  const initialActiveOrganizationId = await getActiveOrganizationId();
  const organizationId = await getScopedOrganizationId(options.organizationId, feature);
  if (!organizationId) return [];
  if (!identity.userId) throw new Error("Sessão expirada. Entre novamente.");
  let failed = false;
  let firstError: unknown;
  const assertContext = async () => {
    if (failed) throw firstError;
    assertSessionIdentity(identity);
    if (cacheGeneration !== getReadCacheGeneration()) throw new SessionIdentityChangedError();
    const currentOrganizationId = await getActiveOrganizationId();
    if (failed) throw firstError;
    assertSessionIdentity(identity);
    if (cacheGeneration !== getReadCacheGeneration() || currentOrganizationId !== initialActiveOrganizationId) {
      throw new SessionIdentityChangedError();
    }
  };
  const startIso = options.startIso?.trim() || "";
  const endIso = options.endIso?.trim() || "";
  const classFilter = options.classId === undefined ? "" : `&classid=eq.${encodeURIComponent(options.classId)}`;
  const studentFilter = options.studentId === undefined ? "" : `&studentid=eq.${encodeURIComponent(options.studentId)}`;
  const pageSize = !startIso && !endIso ? 1000 : EXPORT_PAGE_SIZE;
  // The column is DATE: split civil dates, preserving the caller's original
  // timestamp bounds at the edges instead of partitioning hours/time zones.
  const dateDay = (value: string) => {
    const key = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value)?.[1];
    if (!key || !Number.isFinite(Date.parse(value))) return null;
    const day = Date.parse(`${key}T00:00:00.000Z`);
    return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === key ? day : null;
  };
  const startDay = dateDay(startIso);
  const endDay = dateDay(endIso);
  const days = startDay !== null && endDay !== null ? (endDay - startDay) / 86_400_000 : 0;
  const width = Math.ceil(days / 4);
  const ranges = days >= 8 && days <= 31 && startDay !== null
    ? Array.from({ length: Math.ceil(days / width) }, (_, index) => ({
      start: index === 0 ? startIso : new Date(startDay + index * width * 86_400_000).toISOString().slice(0, 10),
      end: (index + 1) * width >= days ? endIso : new Date(startDay + (index + 1) * width * 86_400_000).toISOString().slice(0, 10),
    }))
    : [{ start: startIso, end: endIso }];
  const seenIds = new Set<string>();
  let requests = 0;
  const quoteFilterValue = (value: string) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const readRange = async (range: { start: string; end: string }) => {
    const rangeRows: Row[] = [];
    let cursor: Pick<AttendanceRow, "date" | "id"> | null = null;
    try {
      for (;;) {
        await assertContext();
        if (failed) throw firstError;
        if (requests >= EXPORT_MAX_PAGE_REQUESTS) throw new Error("O volume de chamadas excedeu o limite seguro de leitura.");
        requests += 1;
        // Each disjoint range remains serial and indexed; one shared budget
        // and failure guard prevent runaway or partial multi-range reads.
        const lowerDate: string = cursor?.date ?? range.start;
        const cursorFilter: string = cursor
          ? `&or=${encodeURIComponent(`(date.gt.${quoteFilterValue(cursor.date)},and(date.eq.${quoteFilterValue(cursor.date)},id.gt.${quoteFilterValue(cursor.id)}))`)}`
          : "";
        const page: Row[] = await supabaseGet<Row[]>(
          `/attendance_logs?select=${columns}&organization_id=eq.${encodeURIComponent(organizationId)}${classFilter}${studentFilter}${
            lowerDate ? `&date=gte.${encodeURIComponent(lowerDate)}` : ""
          }${range.end ? `&date=lt.${encodeURIComponent(range.end)}` : ""}${cursorFilter}&order=date.asc,id.asc&limit=${pageSize}`,
          identity,
        );
        await assertContext();
        if (failed) throw firstError;
        if (!page.length) return rangeRows;
        for (const row of page) {
          if (!row.id || !row.date || seenIds.has(row.id)) throw new Error("A paginação de chamadas retornou registros inválidos ou repetidos.");
          seenIds.add(row.id);
          rangeRows.push(row);
        }
        cursor = page[page.length - 1];
      }
    } catch (error) {
      if (!failed) {
        firstError = error;
        failed = true;
      }
      throw firstError;
    }
  };
  const pages = await Promise.all(ranges.map(readRange));
  await assertContext();
  const rows = pages.flat();
  // Preserve the public newest-first order while reading forward efficiently.
  rows.reverse();
  return rows;
}

export async function getAttendanceAll(options: AttendanceReadOptions = {}): Promise<AttendanceRecord[]> {
  const rows = await readAttendanceRows<AttendanceRow>(
    options, "id,classid,studentid,date,status,note,pain_score,createdat", "getAttendanceAll",
  );
  return rows.map((row) => ({
    id: row.id,
    classId: row.classid,
    studentId: row.studentid,
    date: row.date,
    status: row.status === "faltou" ? "faltou" : "presente",
    note: row.note ?? "",
    painScore: row.pain_score ?? 0,
    createdAt: row.createdat,
  }));
}

export async function getAttendanceSignalRecords(
  options: AttendanceReadOptions = {},
): Promise<AttendanceSignalRecord[]> {
  type SignalRow = Pick<AttendanceRow, "id" | "classid" | "studentid" | "date" | "status" | "createdat">;
  const rows = await readAttendanceRows<SignalRow>(options, "id,classid,studentid,date,status,createdat", "getAttendanceSignalRecords");
  return rows.flatMap(row => row.status === "faltou" || row.status === "presente"
    ? [{ id: row.id, classId: row.classid, studentId: row.studentid, date: row.date, status: row.status, createdAt: row.createdat }]
    : []);
}

export async function getAttendanceExportRecords(
  options: {
    organizationId?: string | null;
    startIso?: string;
    endIso?: string;
    classIds?: string[];
    studentId?: string | null;
  } = {},
): Promise<AttendanceExportRecord[]> {
  const organizationId = await getScopedOrganizationId(
    options.organizationId,
    "getAttendanceExportRecords",
  );
  if (!organizationId) return [];

  const classIds = options.classIds
    ? Array.from(new Set(options.classIds.map((value) => value.trim()).filter(Boolean)))
    : null;
  if (classIds && classIds.length === 0) return [];

  const startIso = options.startIso?.trim() || "";
  const endIso = options.endIso?.trim() || "";
  const studentId = options.studentId?.trim() || "";
  const classFilter = classIds
    ? `&classid=in.(${buildStudentsInFilter(classIds)})`
    : "";
  type ExportAttendanceRow = Pick<
    AttendanceRow,
    "id" | "classid" | "studentid" | "date" | "status"
  >;
  const rows = await getAllStudentReadPages<ExportAttendanceRow>(
    (offset, limit) =>
      `/attendance_logs?select=id,classid,studentid,date,status&organization_id=eq.${encodeURIComponent(organizationId)}${
        startIso ? `&date=gte.${encodeURIComponent(startIso)}` : ""
      }${endIso ? `&date=lt.${encodeURIComponent(endIso)}` : ""}${classFilter}${
        studentId ? `&studentid=eq.${encodeURIComponent(studentId)}` : ""
      }&order=date.asc,classid.asc,studentid.asc,id.asc&limit=${limit}&offset=${offset}`,
    "chamadas",
  );

  return rows.map((row) => ({
    id: row.id,
    classId: row.classid,
    studentId: row.studentid,
    date: row.date,
    status: row.status === "faltou" ? "faltou" : "presente",
  }));
}

// ---------------------------------------------------------------------------
// Absence notices
// ---------------------------------------------------------------------------

export async function getAbsenceNotices(
  options: { organizationId?: string | null } = {}
): Promise<AbsenceNotice[]> {
  const organizationId = options.organizationId ?? (await getActiveOrganizationId());
  const rows = await supabaseGet<AbsenceNoticeRow[]>(
    organizationId
      ? `/absence_notices?select=*&organization_id=eq.${encodeURIComponent(organizationId)}&order=created_at.desc`
      : "/absence_notices?select=*&order=created_at.desc"
  );
  return rows.map(mapAbsenceNotice);
}

export async function createAbsenceNotice(notice: AbsenceNoticeInput, options?: { organizationId?: string }) {
  const organizationId = options?.organizationId ?? (await getActiveOrganizationId());
  const insertedRows = await supabasePost<AbsenceNoticeRow[]>("/absence_notices", [
    {
      student_id: notice.studentId,
      class_id: notice.classId,
      organization_id: organizationId ?? undefined,
      session_date: notice.date,
      reason: notice.reason,
      note: notice.note?.trim() || null,
      status: notice.status ?? "pending",
    },
  ], { Prefer: "return=representation" });
  const createdNotice = insertedRows?.[0] ? mapAbsenceNotice(insertedRows[0]) : null;
  if (!createdNotice) return;

  const [context, currentUserId] = await Promise.all([
    resolveAbsenceNotificationContext(createdNotice, organizationId),
    getSessionUserId(),
  ]);
  await notifyAbsenceNoticeRecipients({
    notice: createdNotice,
    organizationId,
    type: "absence_notice_created",
    title: "Novo aviso de ausência",
    body: `${context.studentName} avisou ausência em ${context.className} (${context.dateLabel}).`,
    metadata: {
      studentId: createdNotice.studentId,
      classId: createdNotice.classId,
      date: createdNotice.date,
      status: createdNotice.status,
    },
    skipUserId: currentUserId,
  });
}

export async function updateAbsenceNoticeStatus(
  id: string,
  status: AbsenceNotice["status"]
) {
  const organizationId = await getActiveOrganizationId();
  await supabasePatch(
    organizationId
      ? "/absence_notices?id=eq." +
          encodeURIComponent(id) +
          "&organization_id=eq." +
          encodeURIComponent(organizationId)
      : "/absence_notices?id=eq." + encodeURIComponent(id),
    {
      status,
    }
  );
  const updatedNotice = await getAbsenceNoticeById(id, organizationId);
  if (!updatedNotice) return;

  const [context, currentUserId] = await Promise.all([
    resolveAbsenceNotificationContext(updatedNotice, organizationId),
    getSessionUserId(),
  ]);
  await notifyAbsenceNoticeRecipients({
    notice: updatedNotice,
    organizationId,
    type: "absence_notice_status_changed",
    title: "Aviso de ausência atualizado",
    body:
      status === "confirmed"
        ? `${context.studentName} teve ausência confirmada em ${context.className} (${context.dateLabel}).`
        : `${context.studentName} teve ausência ignorada em ${context.className} (${context.dateLabel}).`,
    metadata: {
      studentId: updatedNotice.studentId,
      classId: updatedNotice.classId,
      date: updatedNotice.date,
      status,
    },
    skipUserId: currentUserId,
  });
}

// ---------------------------------------------------------------------------
// Weekly autopilot proposals
// ---------------------------------------------------------------------------

export async function listWeeklyAutopilotProposals(options: {
  classId?: string;
  organizationId?: string | null;
  limit?: number;
} = {}) {
  const organizationId = options.organizationId ?? (await getActiveOrganizationId());
  const limit = Math.max(1, options.limit ?? 12);

  const rows = await supabaseGet<WeeklyAutopilotProposalRow[]>(
    organizationId
      ? options.classId
        ? `/weekly_autopilot_proposals?select=*&organization_id=eq.${encodeURIComponent(
            organizationId
          )}&class_id=eq.${encodeURIComponent(options.classId)}&order=updated_at.desc&limit=${limit}`
        : `/weekly_autopilot_proposals?select=*&organization_id=eq.${encodeURIComponent(
            organizationId
          )}&order=updated_at.desc&limit=${limit}`
      : "/weekly_autopilot_proposals?select=*&order=updated_at.desc&limit=" + String(limit)
  );

  return rows.map(mapWeeklyAutopilotProposal);
}

export async function saveWeeklyAutopilotProposal(proposal: WeeklyAutopilotProposal) {
  await supabasePost("/weekly_autopilot_proposals", [
    {
      id: proposal.id,
      organization_id: proposal.organizationId,
      class_id: proposal.classId,
      week_start: proposal.weekStart,
      summary: proposal.summary,
      actions: JSON.stringify(proposal.actions ?? []),
      proposed_plan_ids: JSON.stringify(proposal.proposedPlanIds ?? []),
      status: proposal.status,
      created_by: proposal.createdBy,
      knowledge_base_version_id: proposal.knowledgeBaseVersionId ?? null,
      knowledge_base_version_label: proposal.knowledgeBaseVersionLabel ?? "",
      knowledge_domain: proposal.knowledgeDomain ?? "",
      knowledge_references: JSON.stringify(proposal.knowledgeReferences ?? []),
      knowledge_rule_highlights: JSON.stringify(proposal.knowledgeRuleHighlights ?? []),
      plan_review: JSON.stringify(proposal.planReview ?? null),
      created_at: proposal.createdAt,
      updated_at: proposal.updatedAt,
    },
  ]);
}

export async function updateWeeklyAutopilotProposalStatus(
  id: string,
  status: WeeklyAutopilotProposal["status"]
) {
  const organizationId = await getActiveOrganizationId();
  const nowIso = new Date().toISOString();
  await supabasePatch(
    organizationId
      ? "/weekly_autopilot_proposals?id=eq." +
          encodeURIComponent(id) +
          "&organization_id=eq." +
          encodeURIComponent(organizationId)
      : "/weekly_autopilot_proposals?id=eq." + encodeURIComponent(id),
    {
      status,
      updated_at: nowIso,
    }
  );
}
