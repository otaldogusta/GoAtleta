import { attendancePdfDates } from "./attendance-pdf-dates";
import { PROFILE_NAME_FALLBACK } from "../../../core/profile-name";
import { resolveClassDevelopmentLevelLabel } from "../../../core/class-development-level";
import type { AttendanceRecord, ClassGroup, Student } from "../../../core/models";
import { buildClassDocumentPdfFileName, sanitizeDocumentFilePart } from "../../../pdf/class-document-file-name";
import { resolveAttendanceStudentsForDate } from "../../attendance/attendance-roster";

const classNameOrder = new Intl.Collator("pt-BR");

export function resolveClassRosterExportStudents(students: Student[]) {
  return resolveAttendanceStudentsForDate(students, []);
}

export type AttendanceExportClassInfo = {
  scheduleLabel: string;
  daysLabel: string;
  ageBandLabel: string;
  levelLabel: string;
  genderLabel: string;
  trainingSpace: string;
};

export function buildAttendanceExportClassInfo(group: ClassGroup): AttendanceExportClassInfo {
  const match = group.startTime?.match(/^(\d{2}):(\d{2})$/);
  let scheduleLabel = "Horário não definido";
  if (match) {
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = start + (group.durationMinutes || 60);
    const endTime = `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
    scheduleLabel = `${group.startTime} - ${endTime}`;
  }
  return {
    scheduleLabel,
    daysLabel: (group.daysOfWeek ?? []).map((day) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][day]).filter(Boolean).join(", ") || "Dias não definidos",
    ageBandLabel: group.ageBand || "Faixa não definida",
    levelLabel: group.mvLevel || group.level ? resolveClassDevelopmentLevelLabel(group) : "Nível não definido",
    genderLabel: ({ masculino: "Masculino", feminino: "Feminino", misto: "Misto" })[group.gender] || "",
    trainingSpace: group.trainingSpace?.trim() || "",
  };
}

export type AttendanceExportDetailRow = {
  studentId?: string;
  classInfo?: AttendanceExportClassInfo;
  classId?: string;
  date: string;
  unit: string;
  className: string;
  professorNames: string;
  studentName: string;
  membershipStatus: "Ativo" | "Inativo" | "Não localizado";
  attendanceStatus: "Presente" | "Faltou";
};

export type AttendanceExportStatusFilter = AttendanceRecord["status"] | "all";
export type AttendanceExportMembershipFilter = Student["membershipStatus"] | "all";

type AttendanceExportSourceStudent = Pick<
  Student,
  "id" | "name" | "membershipStatus"
>;
type AttendanceExportSourceRecord = Pick<
  AttendanceRecord,
  "classId" | "studentId" | "date" | "status"
>;

export type AttendanceExportSummaryRow = {
  classId?: string;
  classInfo?: AttendanceExportClassInfo;
  unit: string;
  className: string;
  professorNames: string;
  internNames?: string;
  sessions: number;
  present: number;
  absent: number;
  attendanceRate: number;
};

export type AttendanceExportClassStaff = {
  classId: string;
  userId: string;
  staffRole: "head" | "assistant" | "intern";
  displayName?: string | null;
};

export type AttendancePdfScheduleInputs = {
  memberships: { classId: string; studentId: string; since: string }[];
  pauses: { classId: string; date: string }[];
  makeups: { classId: string; originalDate: string; date: string }[];
};

export type AttendancePdfCalendar = Pick<AttendanceExportSummaryRow, "className" | "unit" | "professorNames" | "classInfo"> & {
  classId: string;
  dates: string[];
  roster: { id: string; name: string; since: string }[];
  includeEmpty: boolean;
};

export type AttendanceExportData = {
  pdfCalendars?: AttendancePdfCalendar[];
  details: AttendanceExportDetailRow[];
  summary: AttendanceExportSummaryRow[];
  totalRecords: number;
  totalPresent: number;
  totalAbsent: number;
  attendanceRate: number;
};

type BuildAttendanceExportDataParams = {
  pdfSchedule?: AttendancePdfScheduleInputs;
  classes: ClassGroup[];
  students: AttendanceExportSourceStudent[];
  records: AttendanceExportSourceRecord[];
  classStaffAssignments?: AttendanceExportClassStaff[];
  startDate: string;
  endDate: string;
  unit?: string | null;
  classId?: string | null;
  professorId?: string | null;
  studentId?: string | null;
  attendanceStatus?: AttendanceExportStatusFilter | null;
  membershipStatus?: AttendanceExportMembershipFilter | null;
};

export function buildAttendanceExportData({
  classes,
  students,
  records,
  pdfSchedule,
  classStaffAssignments = [],
  startDate,
  endDate,
  unit,
  classId,
  professorId,
  studentId,
  attendanceStatus,
  membershipStatus,
}: BuildAttendanceExportDataParams): AttendanceExportData {
  const professorIdsByClass = new Map<string, Set<string>>();
  const professorNamesByClass = new Map<string, Set<string>>();
  const internNamesByClass = new Map<string, Set<string>>();
  for (const assignment of classStaffAssignments) {
    if (assignment.staffRole !== "intern") {
      const ids = professorIdsByClass.get(assignment.classId) ?? new Set<string>();
      ids.add(assignment.userId);
      professorIdsByClass.set(assignment.classId, ids);
    }
    if (assignment.staffRole === "assistant") continue;
    const displayName = assignment.displayName?.trim();
    if (!displayName || displayName === PROFILE_NAME_FALLBACK) continue;
    const namesByClass = assignment.staffRole === "head" ? professorNamesByClass : internNamesByClass;
    const names = namesByClass.get(assignment.classId) ?? new Set<string>();
    names.add(displayName);
    namesByClass.set(assignment.classId, names);
  }
  const formatNames = (names?: Set<string>) => Array.from(names ?? []).sort(classNameOrder.compare).join(", ");
  const scopedClasses = classes.filter((item) => {
    if (unit && item.unit !== unit) return false;
    if (classId && item.id !== classId) return false;
    if (professorId && !professorIdsByClass.get(item.id)?.has(professorId)) return false;
    return true;
  });
  const classById = new Map(scopedClasses.map((item) => [item.id, {
    classId: item.id,
    className: item.name,
    unit: item.unit,
    professorNames: formatNames(professorNamesByClass.get(item.id)) || "Professor não definido",
    internNames: formatNames(internNamesByClass.get(item.id)),
    classInfo: buildAttendanceExportClassInfo(item),
  }]));
  const studentById = new Map(students.map((item) => [item.id, item]));
  const metricsByClass = new Map<string, { dates: Set<string>; present: number; absent: number }>();
  let totalPresent = 0;
  const metricRecords = records
    .filter(
      (record) =>
        classById.has(record.classId) &&
        record.date >= startDate &&
        record.date <= endDate &&
        (!studentId || record.studentId === studentId) &&
        (!membershipStatus ||
          membershipStatus === "all" ||
          studentById.get(record.studentId)?.membershipStatus === membershipStatus)
    );
  for (const record of metricRecords) {
    let metrics = metricsByClass.get(record.classId);
    if (!metrics) {
      metrics = { dates: new Set(), present: 0, absent: 0 };
      metricsByClass.set(record.classId, metrics);
    }
    metrics.dates.add(record.date);
    if (record.status === "presente") {
      metrics.present++;
      totalPresent++;
    } else {
      metrics.absent++;
    }
  }
  const detailRecords = metricRecords
    .filter((record) => !attendanceStatus || attendanceStatus === "all" || record.status === attendanceStatus)
    .sort((left, right) => {
      const byDate = left.date.localeCompare(right.date);
      if (byDate !== 0) return byDate;
      const leftClass = classById.get(left.classId)!.className;
      const rightClass = classById.get(right.classId)!.className;
      return classNameOrder.compare(leftClass, rightClass);
    });

  const details = detailRecords.map<AttendanceExportDetailRow>((record) => {
    const classGroup = classById.get(record.classId)!;
    const student = studentById.get(record.studentId);
    return {
      studentId: record.studentId,
      ...classGroup,
      date: record.date,
      studentName: student?.name ?? "Aluno não localizado",
      membershipStatus: student
        ? student.membershipStatus === "inactive"
          ? "Inativo"
          : "Ativo"
        : "Não localizado",
      attendanceStatus: record.status === "presente" ? "Presente" : "Faltou",
    };
  });

  const summary = scopedClasses
    .filter((group) => metricsByClass.has(group.id))
    .map<AttendanceExportSummaryRow>((classGroup) => {
      const { present, absent, dates } = metricsByClass.get(classGroup.id)!;
      return {
        ...classById.get(classGroup.id)!,
        sessions: dates.size,
        present,
        absent,
        attendanceRate: Math.round((present / (present + absent)) * 100),
      };
    });

  const totalAbsent = metricRecords.length - totalPresent;

  const pdfCalendars = pdfSchedule && scopedClasses.map(group => {
    const paused = new Set(pdfSchedule.pauses.filter(p => p.classId === group.id).map(p => p.date));
    const makeups = pdfSchedule.makeups.filter(m => m.classId === group.id);
    for (const makeup of makeups) paused.add(makeup.originalDate);
    const firstDate = group.createdAt?.slice(0, 10) > startDate ? group.createdAt.slice(0, 10) : startDate;
    const dates = attendancePdfDates(firstDate, endDate, group.daysOfWeek ?? [], paused,
      makeups.map(m => m.date).filter(date => !paused.has(date)));
    const includeRoster = (!attendanceStatus || attendanceStatus === "all") && membershipStatus !== "inactive";
    const roster = includeRoster ? pdfSchedule.memberships.flatMap(link => {
      if (link.classId !== group.id || (studentId && link.studentId !== studentId)) return [];
      const student = studentById.get(link.studentId);
      return student && student.membershipStatus !== "inactive" ? [{ id: student.id, name: student.name, since: link.since }] : [];
    }) : [];
    return { ...classById.get(group.id)!, dates, roster,
      includeEmpty: firstDate <= endDate && !studentId && (!membershipStatus || membershipStatus === "all") && (!attendanceStatus || attendanceStatus === "all") };
  });
  for (const calendar of pdfCalendars ?? []) {
    const lastDate = calendar.dates[calendar.dates.length - 1];
    if (metricsByClass.has(calendar.classId)) continue;
    if (calendar.includeEmpty || (lastDate && calendar.roster.some(student => student.since <= lastDate))) {
      summary.push({ ...classById.get(calendar.classId)!, sessions: 0, present: 0, absent: 0, attendanceRate: 0 });
    }
  }
  summary.sort((left, right) => left.unit.localeCompare(right.unit, "pt-BR") || left.className.localeCompare(right.className, "pt-BR"));

  return {
    ...(pdfCalendars ? { pdfCalendars } : {}),
    details,
    summary,
    totalRecords: details.length,
    totalPresent,
    totalAbsent,
    attendanceRate: metricRecords.length
      ? Math.round((totalPresent / metricRecords.length) * 100)
      : 0,
  };
}

export function canAccessAttendanceExport(params: {
  roleLevel: number | null | undefined;
  reportsAllowed: boolean | null | undefined;
  permissionsLoading: boolean;
}) {
  if ((params.roleLevel ?? 0) >= 50) return true;
  return !params.permissionsLoading && params.reportsAllowed === true;
}

export function buildClassRosterPdfFileName(params: {
  className: string;
  monthLabel: string;
  includeAttendance: boolean;
  startTime?: string | null;
  daysLabel?: string | null;
}) {
  return buildClassDocumentPdfFileName({
    ...params,
    documentLabel: params.includeAttendance ? "Chamada" : "Lista de chamada",
    periodLabel: params.monthLabel,
  });
}

export function buildAttendanceExportFileParts(params: {
  scope: string;
  startDate: string;
  endDate: string;
  studentName?: string | null;
  professorName?: string | null;
  attendanceStatus?: AttendanceExportStatusFilter | null;
  membershipStatus?: AttendanceExportMembershipFilter | null;
}) {
  const first = params.startDate.split("-").reverse().join(".");
  const last = params.endDate.split("-").reverse().join(".");
  return [
    "Chamadas",
    params.scope,
    params.professorName?.trim() || null,
    params.studentName?.trim() || null,
    params.attendanceStatus === "presente"
      ? "Presenças"
      : params.attendanceStatus === "faltou"
        ? "Faltas"
        : null,
    params.membershipStatus === "active"
      ? "Ativos"
      : params.membershipStatus === "inactive"
        ? "Inativos"
        : null,
    first === last ? first : `${first} a ${last}`,
  ].filter((part): part is string => Boolean(part)).map(sanitizeDocumentFilePart).filter(Boolean);
}
