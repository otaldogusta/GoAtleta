import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import type { Student } from "../../../core/models";
import { getAttendanceSignalRecords } from "../../../db/seed";
import { formatIsoDateToPtBr } from "../../../utils/date-time";
import {
  deriveClassAttendanceFrequency, EMPTY_ATTENDANCE_FREQUENCY,
  getAttendanceFrequencyPeriod, type StudentAttendanceFrequency,
} from "../application/class-attendance-frequency";

type Membership = "active" | "inactive";
type Frequency = StudentAttendanceFrequency["group"] | "all";
type Filters = { membership: Membership[]; frequency: Frequency };
const initialFilters: Filters = { membership: ["active", "inactive"], frequency: "all" };
const options: { value: Frequency; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "follow_up", label: "Acompanhar faltas" },
  { value: "present", label: "Com presença" },
  { value: "no_records", label: "Sem chamada" },
];

type Result = { status: "loading" | "error" } | {
  status: "ready"; byStudent: Map<string, StudentAttendanceFrequency>;
};

const loadingResult: Result = { status: "loading" };

export function selectRosterActionTargets<T extends { id: string }>(visible: T[], selectedIds: string[]) {
  const selected = new Set(selectedIds);
  return visible.filter(student => selected.has(student.id));
}

export function formatClassRosterFrequency(value: StudentAttendanceFrequency) {
  if (value.group === "no_records") return "Sem chamada nos últimos 30 dias";
  if (!value.presentCount) return value.detail + " · Nenhuma presença no período";
  const counts = `${value.presentCount} ${value.presentCount === 1 ? "presença" : "presenças"} · ${value.absentCount} ${value.absentCount === 1 ? "falta" : "faltas"}`;
  const reason = value.group === "follow_up" ? value.detail + " · " : "";
  const last = value.lastPresentDate ? ` · Última presença em ${formatIsoDateToPtBr(value.lastPresentDate)}` : "";
  return reason + counts + last;
}

export function useClassRosterFilters({ classId, organizationId, students, enabled }: {
  classId: string; organizationId: string; students: readonly Pick<Student, "id" | "membershipStatus">[]; enabled: boolean;
}) {
  const [applied, setApplied] = useState(initialFilters);
  const [draft, setDraft] = useState(initialFilters);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ attempt: number; result: Result }>({ attempt: 0, result: { status: "loading" } });
  const result: Result = read.attempt === attempt ? read.result : loadingResult;
  const needsFrequency = enabled && (open || applied.frequency !== "all");
  useFocusEffect(useCallback(() => {
    if (!needsFrequency) return;
    let current = true;
    const now = new Date();
    setRead({ attempt, result: { status: "loading" } });
    void getAttendanceSignalRecords({ organizationId, classId, ...getAttendanceFrequencyPeriod(now) })
      .then(records => {
        if (current) setRead({ attempt, result: { status: "ready", byStudent: deriveClassAttendanceFrequency(records, classId, now) } });
      })
      .catch(() => { if (current) setRead({ attempt, result: { status: "error" } }); });
    return () => { current = false; };
  }, [needsFrequency, classId, organizationId, attempt]));

  const frequencyOptions = useMemo(() => {
    if (result.status !== "ready") return options;
    const counts = { follow_up: 0, present: 0, no_records: 0 };
    for (const student of students) {
      if (student.membershipStatus !== "inactive") {
        counts[(result.byStudent.get(student.id) ?? EMPTY_ATTENDANCE_FREQUENCY).group]++;
      }
    }
    return options.map(option => option.value === "all" ? option :
      { ...option, label: `${option.label} (${counts[option.value]})` });
  }, [result, students]);

  const frequencyFor = useCallback((studentId: string) =>
    result.status === "ready" ? result.byStudent.get(studentId) ?? EMPTY_ATTENDANCE_FREQUENCY : null, [result]);
  const matches = useCallback((student: Pick<Student, "id" | "membershipStatus">) => {
    const membership = student.membershipStatus === "inactive" ? "inactive" : "active";
    return applied.membership.includes(membership) && (applied.frequency === "all" ||
      (membership === "active" && frequencyFor(student.id)?.group === applied.frequency));
  }, [applied, frequencyFor]);

  return {
    applied, draft, open, frequencyOptions, frequencyStatus: result.status, frequencyFor, matches,
    count: applied.frequency === "all" ? Number(applied.membership.length < 2) : 1,
    openModal: () => { setDraft(applied); setOpen(true); },
    closeModal: () => setOpen(false),
    apply: () => { setApplied(draft); setOpen(false); },
    clear: () => setDraft(initialFilters),
    retry: () => setAttempt(value => value + 1),
    toggleMembership: (value: Membership) => setDraft(current => {
      const membership = current.membership.includes(value)
        ? current.membership.filter(item => item !== value) : [...current.membership, value];
      return { membership, frequency: membership.length === 1 && membership[0] === "active" ? current.frequency : "all" };
    }),
    selectFrequency: (value: string) => {
      const selected = options.find(item => item.value === value);
      if (selected) setDraft(current => ({
        frequency: selected.value, membership: selected.value === "all" ? current.membership : ["active"],
      }));
    },
  };
}
