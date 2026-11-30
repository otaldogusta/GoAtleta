import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";
import { ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Platform, View } from "react-native";
import { renderKeyboardAwareListScroll, TextInput } from "../../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../../src/ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";
import { Pressable } from "../../../src/ui/Pressable";

import type {
    AttendanceRecord,
    ClassGroup,
    Student,
} from "../../../src/core/models";
import {
  interpretAttendanceContext,
  type StudentContextSuggestion,
} from "../../../src/core/student-context-events";
import { useAuth } from "../../../src/auth/auth";
import {
    getAttendanceByDate,
    getAttendanceByClass,
    getClassById,
    getStudentsByClass,
    listActiveStudentContextsByClass,
    saveAttendanceRecords,
    saveConfirmedStudentContexts,
    type ActiveStudentContext,
} from "../../../src/db/seed";
import { isAuthError, isNetworkError } from "../../../src/db/client";
import { logAction } from "../../../src/observability/breadcrumbs";
import { measure } from "../../../src/observability/perf";
import { useAppTheme } from "../../../src/ui/app-theme";
import { radius } from "../../../src/theme/tokens";
import { Button } from "../../../src/ui/Button";
import { ClassGenderBadge } from "../../../src/ui/ClassGenderBadge";
import { DateInput } from "../../../src/ui/DateInput";
import { DatePickerModal } from "../../../src/ui/DatePickerModal";
import { ConfirmCloseOverlay } from "../../../src/ui/ConfirmCloseOverlay";
import { useSaveToast } from "../../../src/ui/save-toast";
import { ScreenLoadingState } from "../../../src/components/ui/ScreenLoadingState";
import { ResponsivePage } from "../../../src/components/ui/ResponsivePage";
import { BackTitleHeader } from "../../../src/components/ui/BackTitleHeader";
import { GoAtletaIcon } from "../../../src/ui/icon-registry";
import { FloatingSaveBar } from "../../../src/ui/FloatingSaveBar";
import { usePersistedState } from "../../../src/ui/use-persisted-state";
import { useIsOnline } from "../../../src/hooks/use-is-online";
import { getClassPalette } from "../../../src/ui/class-colors";
import { useResponsiveLayout } from "../../../src/ui/use-responsive-layout";
import { SyncStatusBadge } from "../../../src/ui/SyncStatusBadge";
import { navigateBackOrReplace } from "../../../src/navigation/safe-router";
import {
  resolveAttendanceSaveIndicator,
  type AttendanceSavePhase,
} from "../../../src/screens/attendance/attendance-save-feedback";
import { resolveInitialAttendanceDate } from "../../../src/screens/attendance/resolve-initial-attendance-date";
import { useAttendanceDateGuard } from "../../../src/screens/attendance/use-attendance-date-guard";
import {
  mergeAttendanceRecordsPreservingOpaque,
  resolveAttendanceStudentsForDate,
} from "../../../src/screens/attendance/attendance-roster";

const formatDate = (value: Date) => {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (value: string) => {
  const parts = value.split("-");
  if (parts.length !== 3) return value;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sab"];

const formatDays = (days: number[]) =>
  days.length ? days.map((day) => dayNames[day]).join(", ") : "";

const getDayIndex = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getDay();
};

const shiftIsoDate = (value: string, amount: number) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  const next = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  if (Number.isNaN(next.getTime())) return value;
  next.setDate(next.getDate() + amount);
  return formatDate(next);
};

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return `${first}${last}`.toUpperCase();
};

function StudentAvatar({ student, compact }: { student: Student; compact: boolean }) {
  const { colors } = useAppTheme();
  const size = compact ? 34 : 36;
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const photoFailed = Boolean(student.photoUrl && failedPhotoUrl === student.photoUrl);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.borderSubtle,
        flexShrink: 0,
      }}
    >
      {student.photoUrl && !photoFailed ? (
        <Image
          source={{ uri: student.photoUrl }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          onError={() => setFailedPhotoUrl(student.photoUrl ?? null)}
        />
      ) : (
        <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "900" }}>
          {getInitials(student.name)}
        </Text>
      )}
    </View>
  );
}

function AttendanceAction({
  label,
  onPress,
  disabled = false,
  loading = false,
  compact = false,
  variant = "secondary",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  variant?: "secondary" | "success" | "text";
}) {
  const { colors } = useAppTheme();
  const isSuccess = variant === "success";
  const isText = variant === "text";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      suppressWebHoverFeedback={isText}
      style={({ pressed, hovered }) => ({
        minHeight: 44,
        minWidth: isText ? 0 : compact ? 128 : 142,
        paddingHorizontal: isText ? 0 : compact ? 14 : 18,
        borderRadius: isText ? 0 : 10,
        borderWidth: isText || isSuccess ? 0 : 1,
        borderColor: colors.borderSubtle,
        backgroundColor: isSuccess ? colors.success : "transparent",
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled || loading ? 0.55 : pressed ? 0.86 : 1,
        ...(isText && hovered ? { borderBottomWidth: 1, borderBottomColor: colors.textPrimary } : {}),
      })}
    >
      {loading ? (
        <ActivityIndicator size="small" color={isSuccess ? colors.backgroundSubtle : colors.textPrimary} />
      ) : (
        <Text
          style={{
            color: isSuccess ? colors.backgroundSubtle : colors.textPrimary,
            fontSize: compact ? 13 : 14,
            fontWeight: "900",
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

type StudentContextDecision = "confirmed" | "ignored";

function AttendanceContextSuggestion({
  suggestion,
  confirmed,
  onConfirm,
  onIgnore,
}: {
  suggestion: StudentContextSuggestion;
  confirmed: boolean;
  onConfirm: () => void;
  onIgnore: () => void;
}) {
  const { colors } = useAppTheme();
  const palette =
    suggestion.severity === "urgent"
      ? {
          background: colors.dangerBg,
          border: colors.dangerBorder,
          accent: colors.dangerText,
        }
      : suggestion.severity === "attention"
        ? {
            background: colors.warningBg,
            border: colors.warningBorder,
            accent: colors.warningText,
          }
        : {
            background: colors.infoBg,
            border: colors.borderStrong,
            accent: colors.infoText,
          };

  return (
    <View
      style={{
        gap: 10,
        padding: 12,
        borderRadius: radius.internal,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.background,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9 }}>
        <GoAtletaIcon
          name={suggestion.severity === "urgent" ? "warningCircle" : "sparkles"}
          size={18}
          color={palette.accent}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "900" }}>
            Contexto sugerido
          </Text>
          <Text style={{ color: colors.textPrimary, fontWeight: "900" }}>
            {suggestion.title}
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 19 }}>
            {suggestion.summary}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {suggestion.evidence}
          </Text>
        </View>
      </View>

      <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 17 }}>
        Só será compartilhado com a equipe depois de confirmar e salvar a chamada.
      </Text>

      {confirmed ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <GoAtletaIcon name="checkmarkCircle" size={16} color={colors.successText} />
            <Text style={{ color: colors.successText, fontWeight: "800" }}>
              Acompanhamento confirmado
            </Text>
          </View>
          <Button
            label="Remover confirmação"
            variant="secondary"
            onPress={onIgnore}
          />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Button label="Confirmar acompanhamento" variant="success" onPress={onConfirm} />
          <Button label="Ignorar sugestão" variant="ghost" onPress={onIgnore} />
        </View>
      )}
    </View>
  );
}

// perf-check: ignore-render
// perf-check: ignore-measure
export default function AttendanceScreen() {
  const { colors } = useAppTheme();
  const responsiveLayout = useResponsiveLayout("content");
  const isMobile = responsiveLayout.isMobile;
  const { signOut } = useAuth();
  const { id, date: dateParam } = useLocalSearchParams<{
    id: string;
    date: string;
  }>();
  const router = useRouter();
  const navigation = useNavigation();
  const [cls, setCls] = useState<ClassGroup | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [allClassStudents, setAllClassStudents] = useState<Student[]>([]);
  const [historicalStudents, setHistoricalStudents] = useState<Student[]>([]);
  const [rosterClassId, setRosterClassId] = useState<string | null>(null);
  const [initialAttendanceHistory, setInitialAttendanceHistory] = useState<
    AttendanceRecord[]
  >([]);
  const [loadedAttendanceRecords, setLoadedAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [initialAttendanceHistoryClassId, setInitialAttendanceHistoryClassId] =
    useState<string | null>(null);
  const [date, setDate] = useState(formatDate(new Date()));
  const [statusById, setStatusById] = useState<Record<string, "presente" | "faltou" | undefined>>({});
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [painById, setPainById] = useState<Record<string, number | undefined>>({});
  const [contextDecisionById, setContextDecisionById] = useState<
    Record<string, StudentContextDecision | undefined>
  >({});
  const [activeContextsByStudentId, setActiveContextsByStudentId] = useState<
    Record<string, ActiveStudentContext[]>
  >({});
  const [loadMessage, setLoadMessage] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [canRetryLoad, setCanRetryLoad] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const [isLoadingDate, setIsLoadingDate] = useState(false);
  const [isSavingAttendance, setIsSavingAttendance] = useState(false);
  const attendanceSaveInFlight = useRef(false);
  const [savePhase, setSavePhase] = useState<AttendanceSavePhase>("idle");
  const [baseline, setBaseline] = useState<{
    status: Record<string, "presente" | "faltou" | undefined>;
    note: Record<string, string>;
    pain: Record<string, number>;
  }>({ status: {}, note: {}, pain: {} });
  const [expandedById, setExpandedById] = usePersistedState<
    Record<string, boolean>
  >(id ? `attendance_${id}_expanded_v1` : null, {});
  const [showCalendar, setShowCalendar] = useState(false);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const loadMessageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialLoadKey = useRef<string | null>(null);
  const manuallySelectedDateClassId = useRef<string | null>(null);
  const loadRequestId = useRef(0);
  const pendingProtectedAction = useRef<(() => void) | null>(null);
  const allowNavigation = useRef(false);
  const allowNavigationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { showSaveToast } = useSaveToast();
  const isOnline = useIsOnline();
  const parseTime = (value: string) => {
    if (!value) return null;
    const match = value.match(/^(\d{2}):(\d{2})$/);
    if (!match) return null;
    return { hour: Number(match[1]), minute: Number(match[2]) };
  };
  const formatRange = (hour: number, minute: number, durationMinutes: number) => {
    const start = String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
    const endTotal = hour * 60 + minute + durationMinutes;
    const endHour = Math.floor(endTotal / 60) % 24;
    const endMinute = endTotal % 60;
    const end = String(endHour).padStart(2, "0") + ":" + String(endMinute).padStart(2, "0");
    return start + " - " + end;
  };

  const refreshActiveContexts = useCallback(async (classId: string) => {
    try {
      const contexts = await listActiveStudentContextsByClass(classId);
      const grouped = contexts.reduce<Record<string, ActiveStudentContext[]>>(
        (result, context) => {
          const current = result[context.studentId] ?? [];
          if (!current.some((item) => item.category === context.category)) {
            result[context.studentId] = [...current, context];
          }
          return result;
        },
        {}
      );
      setActiveContextsByStudentId(grouped);
    } catch {
      // Attendance remains available if context history cannot be loaded.
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const data = await getClassById(id);
      if (alive) setCls(data);
      if (data) {
        const attendanceHistoryPromise = getAttendanceByClass(data.id).catch(
          () => [] as AttendanceRecord[]
        );
        const list = await getStudentsByClass(data.id, { includeInactive: true });
        if (alive) {
          setAllClassStudents(list);
          setStudents(resolveAttendanceStudentsForDate(list, []));
          setHistoricalStudents([]);
          setLoadedAttendanceRecords([]);
          setIsLoadingDate(false);
          setRosterClassId(data.id);
        }
        const attendanceHistory = await attendanceHistoryPromise;
        if (alive) {
          setInitialAttendanceHistory(attendanceHistory);
          setInitialAttendanceHistoryClassId(data.id);
        }
        // Contextual alerts enrich attendance, but must never delay the roster.
        void refreshActiveContexts(data.id);
      } else if (alive) {
        setStudents([]);
        setAllClassStudents([]);
        setHistoricalStudents([]);
        setLoadedAttendanceRecords([]);
        setIsLoadingDate(false);
        setInitialAttendanceHistory([]);
        setRosterClassId(null);
        setInitialAttendanceHistoryClassId(null);
      }
    })();
    return () => {
      alive = false;
      loadRequestId.current += 1;
    };
  }, [id, refreshActiveContexts]);

  useEffect(() => {
    const initialStatus: Record<string, "presente" | "faltou" | undefined> = {};
    const initialNotes: Record<string, string> = {};
    const initialPain: Record<string, number> = {};
    students.forEach((student) => {
      initialStatus[student.id] = undefined;
      initialNotes[student.id] = "";
      initialPain[student.id] = 0;
    });
    Promise.resolve().then(() => {
      setStatusById(initialStatus);
    });
    Promise.resolve().then(() => {
      setNoteById(initialNotes);
    });
    Promise.resolve().then(() => {
      setPainById(initialPain);
    });
    Promise.resolve().then(() => {
      setBaseline({ status: initialStatus, note: initialNotes, pain: initialPain });
    });
  }, [students]);

  const attendanceStudents = useMemo(
    () => [...students, ...historicalStudents].sort((left, right) => left.name.localeCompare(right.name, "pt-BR")),
    [historicalStudents, students]
  );

  const items = useMemo(
    () =>
      attendanceStudents.map((student) => ({
        student,
        status: statusById[student.id],
        note: noteById[student.id] ?? "",
        pain: painById[student.id] ?? 0,
        activeContexts: activeContextsByStudentId[student.id] ?? [],
        suggestion: interpretAttendanceContext({
          note: noteById[student.id] ?? "",
          attendanceStatus: statusById[student.id],
          painScore: painById[student.id] ?? 0,
        }),
      })),
    [activeContextsByStudentId, attendanceStudents, statusById, noteById, painById]
  );

  const resetContextDecision = useCallback((studentId: string) => {
    setContextDecisionById((prev) => ({ ...prev, [studentId]: undefined }));
  }, []);

  const classDays = useMemo(() => cls?.daysOfWeek ?? [], [cls?.daysOfWeek]);
  const isClassDay = useMemo(() => {
    if (!classDays.length) return true;
    const dayIndex = getDayIndex(date);
    if (dayIndex === null) return true;
    return classDays.includes(dayIndex);
  }, [classDays, date]);

  const buildBaseMaps = useCallback((roster: Student[] = attendanceStudents) => {
    const baseStatus: Record<string, "presente" | "faltou" | undefined> = {};
    const baseNotes: Record<string, string> = {};
    const basePain: Record<string, number> = {};
    roster.forEach((student) => {
      baseStatus[student.id] = undefined;
      baseNotes[student.id] = "";
      basePain[student.id] = 0;
    });
    return { baseStatus, baseNotes, basePain };
  }, [attendanceStudents]);

  const loadDate = useCallback(
    async (value: string) => {
      if (!cls) return;
      const requestId = loadRequestId.current + 1;
      loadRequestId.current = requestId;
      setSavePhase("idle");
      setDate(value);
      setIsLoadingDate(true);
      setLoadMessage("");
      setLoadFailed(false);
      setCanRetryLoad(false);
      setContextDecisionById({});
      if (loadMessageTimer.current) {
        clearTimeout(loadMessageTimer.current);
        loadMessageTimer.current = null;
      }
      if (classDays.length) {
        const dayIndex = getDayIndex(value);
        if (dayIndex !== null && !classDays.includes(dayIndex)) {
          const { baseStatus, baseNotes, basePain } = buildBaseMaps(students);
          setHistoricalStudents([]);
          setLoadedAttendanceRecords([]);
          setStatusById(baseStatus);
          setNoteById(baseNotes);
          setPainById(basePain);
          setBaseline({ status: baseStatus, note: baseNotes, pain: basePain });
          setHasSaved(false);
          setIsLoadingDate(false);
          setLoadMessage(
            `Essa turma treina em ${formatDays(classDays)}. Selecione um desses dias.`
          );
          loadMessageTimer.current = setTimeout(() => {
            setLoadMessage("");
            loadMessageTimer.current = null;
          }, 2500);
          return;
        }
      }
      let records: AttendanceRecord[] = [];
      try {
        records = await getAttendanceByDate(cls.id, value);
      } catch (error) {
        if (loadRequestId.current !== requestId) return;
        const authenticationFailed = isAuthError(error);
        if (authenticationFailed) {
          setLoadMessage("Sessão expirada. Faça login novamente.");
        } else if (isNetworkError(error)) {
          setLoadMessage("Sem conexão. Mantendo os dados já carregados.");
        } else {
          setLoadMessage("Não foi possível carregar a data agora.");
        }
        setLoadFailed(true);
        setCanRetryLoad(!authenticationFailed);
        setIsLoadingDate(false);
        return;
      }
      if (loadRequestId.current !== requestId) return;
      if (!records.length) {
        const { baseStatus, baseNotes, basePain } = buildBaseMaps(students);
        setHistoricalStudents([]);
        setLoadedAttendanceRecords([]);
        setStatusById(baseStatus);
        setNoteById(baseNotes);
        setPainById(basePain);
        setBaseline({ status: baseStatus, note: baseNotes, pain: basePain });
        setHasSaved(false);
        setIsLoadingDate(false);
        setLoadMessage("Sem registros para essa data.");
        loadMessageTimer.current = setTimeout(() => {
          setLoadMessage("");
          loadMessageTimer.current = null;
        }, 2500);
        return;
      }
      const attendanceRoster = resolveAttendanceStudentsForDate(allClassStudents, records);
      const currentStudentIds = new Set(students.map((student) => student.id));
      const historicalRoster = attendanceRoster.filter((student) => !currentStudentIds.has(student.id));
      const { baseStatus, baseNotes, basePain } = buildBaseMaps(attendanceRoster);
      setHistoricalStudents(historicalRoster);
      setLoadedAttendanceRecords(records);
      const nextStatus: Record<string, "presente" | "faltou"> = {};
      const nextNotes: Record<string, string> = {};
      const nextPain: Record<string, number> = {};
      records.forEach((record) => {
        nextStatus[record.studentId] = record.status;
        nextNotes[record.studentId] = record.note;
        nextPain[record.studentId] = record.painScore ?? 0;
      });
      const finalStatus = { ...baseStatus, ...nextStatus };
      const finalNotes = { ...baseNotes, ...nextNotes };
      const finalPain = { ...basePain, ...nextPain };
      setStatusById(finalStatus);
      setNoteById(finalNotes);
      setPainById(finalPain);
      setBaseline({ status: finalStatus, note: finalNotes, pain: finalPain });
      setHasSaved(true);
      setIsLoadingDate(false);
      setLoadMessage("Histórico carregado para essa data.");
      loadMessageTimer.current = setTimeout(() => {
        setLoadMessage("");
        loadMessageTimer.current = null;
      }, 2000);
    },
    [allClassStudents, buildBaseMaps, classDays, cls, students]
  );

  useEffect(() => {
    if (!cls) return;
    if (cls.id !== id) return;
    if (rosterClassId !== cls.id) return;
    const hasExplicitDate =
      typeof dateParam === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(dateParam) &&
      getDayIndex(dateParam) !== null;
    const loadKey = `${cls.id}:${hasExplicitDate ? dateParam : "automatic"}`;
    if (initialLoadKey.current === loadKey) return;

    if (hasExplicitDate) {
      initialLoadKey.current = loadKey;
      Promise.resolve().then(() => {
        void loadDate(dateParam);
      });
      return;
    }
    if (initialAttendanceHistoryClassId !== cls.id) return;
    if (manuallySelectedDateClassId.current === cls.id) {
      initialLoadKey.current = loadKey;
      return;
    }

    initialLoadKey.current = loadKey;
    const initialDate = resolveInitialAttendanceDate({
      today: new Date(),
      classDays,
      classCreatedAt: cls.createdAt,
      students,
      records: initialAttendanceHistory,
    });
    Promise.resolve().then(() => {
      void loadDate(initialDate);
    });
  }, [
    classDays,
    cls,
    dateParam,
    id,
    initialAttendanceHistory,
    initialAttendanceHistoryClassId,
    loadDate,
    rosterClassId,
    students,
  ]);

  const handleSave = async () => {
    if (!cls) return;
    if (loadFailed) return;
    if (isLoadingDate) return;
    if (attendanceSaveInFlight.current) return;
    attendanceSaveInFlight.current = true;
    const savedLoadRequestId = loadRequestId.current;
    setIsSavingAttendance(true);
    setSavePhase("saving");
    try {
      const createdAt = new Date().toISOString();
      const existingByStudentId = new Map(
        loadedAttendanceRecords.map((record) => [record.studentId, record]),
      );
      const visibleRecords = items
        .filter(
          (item): item is (typeof item & { status: "presente" | "faltou" }) =>
            item.status === "presente" || item.status === "faltou"
        )
        .map((item) => {
          const existing = existingByStudentId.get(item.student.id);
          return {
            id: existing?.id ?? `${cls.id}_${item.student.id}_${date}`,
            classId: cls.id,
            studentId: item.student.id,
            date,
            status: item.status,
            note: item.note.trim(),
            painScore: item.pain,
            createdAt: existing?.createdAt ?? createdAt,
          };
        });
      const records = mergeAttendanceRecordsPreservingOpaque(
        attendanceStudents.map((student) => student.id),
        visibleRecords,
        loadedAttendanceRecords,
      );

      const nextStatus: Record<string, "presente" | "faltou" | undefined> = {};
      const nextNotes: Record<string, string> = {};
      const nextPain: Record<string, number> = {};
      attendanceStudents.forEach((student) => {
        const status = statusById[student.id];
        nextStatus[student.id] = status;
        nextNotes[student.id] = status ? (noteById[student.id] ?? "").trim() : "";
        nextPain[student.id] = status ? painById[student.id] ?? 0 : 0;
      });

      const saveResult = await measure("saveAttendanceRecords", () =>
        saveAttendanceRecords(cls.id, date, records)
      );
      const confirmedContexts = items.flatMap((item) => {
        if (
          !item.status ||
          !item.suggestion ||
          contextDecisionById[item.student.id] !== "confirmed"
        ) {
          return [];
        }
        return [
          {
            attendanceRecordId: `${cls.id}_${item.student.id}_${date}`,
            classId: cls.id,
            className: cls.name,
            studentId: item.student.id,
            studentName: item.student.name,
            date,
            rawNote: item.note,
            suggestion: item.suggestion,
          },
        ];
      });
      let contextSaveWarning = false;
      let confirmedContextCount = 0;
      if (saveResult.status !== "queued" && confirmedContexts.length) {
        try {
          const contextResult = await saveConfirmedStudentContexts(confirmedContexts);
          confirmedContextCount = contextResult.savedCount;
          contextSaveWarning = contextResult.notificationFailures > 0;
        } catch {
          contextSaveWarning = true;
        }
      }
      if (loadRequestId.current !== savedLoadRequestId) return;
      setStatusById(nextStatus);
      setNoteById(nextNotes);
      setPainById(nextPain);
      setBaseline({ status: nextStatus, note: nextNotes, pain: nextPain });
      setLoadedAttendanceRecords(records);
      logAction("Salvar chamada", {
        classId: cls.id,
        date,
        total: records.length,
      });
      if (saveResult.status === "queued") {
        setSavePhase("saved_local");
        showSaveToast({
          message: confirmedContexts.length
            ? "Chamada salva no dispositivo. O acompanhamento ainda precisa ser confirmado online."
            : "Chamada salva no dispositivo. Será enviada quando a internet voltar.",
          variant: "warning",
          durationMs: 6500,
        });
      } else {
        setSavePhase("synced");
        showSaveToast({
          message: contextSaveWarning
            ? "Chamada sincronizada. O acompanhamento não pôde ser compartilhado agora."
            : confirmedContextCount > 0
              ? `Chamada sincronizada e ${confirmedContextCount} acompanhamento(s) confirmado(s).`
              : "Chamada sincronizada.",
          variant: contextSaveWarning ? "warning" : "success",
          ...(contextSaveWarning ? { durationMs: 6500 } : {}),
        });
        if (!contextSaveWarning) {
          setContextDecisionById({});
          if (confirmedContextCount > 0) {
            await refreshActiveContexts(cls.id);
          }
        }
      }
      setHasSaved(records.length > 0);
    } catch (error) {
      if (loadRequestId.current !== savedLoadRequestId) return;
      setSavePhase("error");
      if (isAuthError(error)) {
        showSaveToast({
          message: "Sessão expirada. Entre novamente.",
          variant: "error",
          actionLabel: "Login",
          onAction: async () => {
            await signOut();
            router.replace("/login");
          },
          durationMs: 6000,
        });
        return;
      }
      if (isNetworkError(error)) {
        showSaveToast({
          message: "Sem conexão. Não foi possível salvar no dispositivo.",
          variant: "error",
        });
        return;
      }
      showSaveToast({
        error,
        variant: "error",
      });
    } finally {
      attendanceSaveInFlight.current = false;
      setIsSavingAttendance(false);
    }
  };

  const applyDateChange = useCallback((value: string) => {
    if (attendanceSaveInFlight.current) return;
    setSavePhase("idle");
    if (cls) {
      manuallySelectedDateClassId.current = cls.id;
      setHasSaved(false);
      void loadDate(value);
    } else {
      setDate(value);
      setLoadMessage("");
    }
  }, [cls, loadDate]);

  const hasChanges = useMemo(() => {
    if (Object.values(contextDecisionById).includes("confirmed")) {
      return true;
    }
    const statusKeys = new Set([
      ...Object.keys(baseline.status),
      ...Object.keys(statusById),
    ]);
    for (const key of statusKeys) {
      if ((baseline.status[key] ?? undefined) !== (statusById[key] ?? undefined)) {
        return true;
      }
    }
    const noteKeys = new Set([
      ...Object.keys(baseline.note),
      ...Object.keys(noteById),
    ]);
    for (const key of noteKeys) {
      if ((baseline.note[key] ?? "") !== (noteById[key] ?? "")) {
        return true;
      }
    }
    const painKeys = new Set([
      ...Object.keys(baseline.pain),
      ...Object.keys(painById),
    ]);
    for (const key of painKeys) {
      if ((baseline.pain[key] ?? 0) !== (painById[key] ?? 0)) {
        return true;
      }
    }
    return false;
  }, [baseline, contextDecisionById, noteById, painById, statusById]);

  const releaseNavigationGuard = useCallback(() => {
    if (allowNavigationTimer.current) {
      clearTimeout(allowNavigationTimer.current);
    }
    allowNavigationTimer.current = setTimeout(() => {
      allowNavigation.current = false;
      allowNavigationTimer.current = null;
    }, 0);
  }, []);

  const runPendingProtectedAction = useCallback(() => {
    const action = pendingProtectedAction.current;
    pendingProtectedAction.current = null;
    setShowUnsavedConfirm(false);
    if (!action) return;
    allowNavigation.current = true;
    action();
    releaseNavigationGuard();
  }, [releaseNavigationGuard]);

  const requestProtectedAction = useCallback(
    (action: () => void) => {
      if (attendanceSaveInFlight.current) return;
      if (!hasChanges || allowNavigation.current) {
        action();
        return;
      }
      pendingProtectedAction.current = action;
      setShowUnsavedConfirm(true);
    },
    [hasChanges]
  );

  const cancelProtectedAction = useCallback(() => {
    pendingProtectedAction.current = null;
    setShowUnsavedConfirm(false);
  }, []);

  const handleDateChange = useCallback(
    (value: string) => {
      if (value === date) return;
      requestProtectedAction(() => applyDateChange(value));
    },
    [applyDateChange, date, requestProtectedAction]
  );

  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (event) => {
      if (attendanceSaveInFlight.current) {
        event.preventDefault();
        return;
      }
      if (!hasChanges || allowNavigation.current) return;
      event.preventDefault();
      pendingProtectedAction.current = () => navigation.dispatch(event.data.action);
      setShowUnsavedConfirm(true);
    });
    return unsubscribe;
  }, [hasChanges, navigation]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !hasChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasChanges]);

  useEffect(
    () => () => {
      if (allowNavigationTimer.current) {
        clearTimeout(allowNavigationTimer.current);
      }
    },
    []
  );

  useEffect(() => {
    if (hasChanges && !isSavingAttendance && savePhase !== "idle") {
      Promise.resolve().then(() => {
        setSavePhase("idle");
      });
    }
  }, [hasChanges, isSavingAttendance, savePhase]);

  const saveIndicator = resolveAttendanceSaveIndicator({
    phase: savePhase,
    isOnline,
  });

  const guardAttendanceDate = useAttendanceDateGuard(String(id ?? ""), date, true, handleDateChange);

  if (!cls) {
    return <ScreenLoadingState />;
  }
  const dateLabel = formatDisplayDate(date);
  const parsedStart = parseTime(cls.startTime);
  const timeLabel =
    parsedStart && cls.durationMinutes
      ? formatRange(parsedStart.hour, parsedStart.minute, cls.durationMinutes)
      : "";
  const classPalette = getClassPalette(cls.colorKey, colors, cls.unit ?? "");
  const markedCount = items.filter(
    (item) => item.status === "presente" || item.status === "faltou"
  ).length;
  const canOpenReport = isClassDay && hasSaved && !isLoadingDate && !isSavingAttendance && !loadFailed;
  const canSave = isClassDay && hasChanges && !isLoadingDate && !isSavingAttendance && !loadFailed;

  const openReport = () => {
    if (!canOpenReport) return;
    requestProtectedAction(() => {
      router.push({
        pathname: "/class/[id]/session",
        params: {
          id: cls.id,
          date,
          tab: "relatorio",
        },
      });
    });
  };

  const changeDay = (amount: number) => {
    handleDateChange(shiftIsoDate(date, amount));
  };

  const toggleStatus = (studentId: string, status: "presente" | "faltou") => { void guardAttendanceDate(() => {
    resetContextDecision(studentId);
    setStatusById((current) => ({
      ...current,
      [studentId]: current[studentId] === status ? undefined : status,
    }));
  }); };

  const attendanceEmptyState = !isClassDay ? (
    <View
      style={{
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderSubtle,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: "700" }}>
        Dia sem aula para essa turma.
      </Text>
      <Text style={{ color: colors.muted, marginTop: 6 }}>
        Dias da turma: {formatDays(classDays)}.
      </Text>
    </View>
  ) : items.length === 0 ? (
    <View
      style={{
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderSubtle,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: "700" }}>
        Nenhum aluno cadastrado nesta turma.
      </Text>
    </View>
  ) : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ResponsivePage
          variant="content"
          gap={0}
          style={{
            flex: 1,
            minHeight: 0,
            paddingTop: isMobile ? 8 : 14,
            paddingBottom: isMobile ? 0 : 12,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 14,
              minHeight: isMobile ? 72 : 78,
              paddingBottom: 14,
              borderBottomWidth: 1,
              borderBottomColor: colors.borderSubtle,
            }}
          >
            <BackTitleHeader
              title="Chamada"
              onBack={() =>
                requestProtectedAction(() =>
                  navigateBackOrReplace({
                    router,
                    fallback: { pathname: "/class/[id]", params: { id: cls.id } },
                  })
                )
              }
              style={{ marginBottom: 0, flexShrink: 1 }}
            />

            <View style={{ alignItems: "flex-end", gap: 5, minWidth: 0, maxWidth: isMobile ? "55%" : 360 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 7, minWidth: 0 }}>
                {saveIndicator ? (
                  <SyncStatusBadge
                    status={saveIndicator.status}
                    message={saveIndicator.message}
                    size="sm"
                    iconOnly
                  />
                ) : null}
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: isOnline ? classPalette.bg : colors.borderStrong,
                    flexShrink: 0,
                  }}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    color: colors.textPrimary,
                    fontSize: isMobile ? 14 : 17,
                    fontWeight: "900",
                    minWidth: 0,
                    flexShrink: 1,
                  }}
                >
                  {cls.name}
                </Text>
                <ClassGenderBadge gender={cls.gender} />
              </View>
              {timeLabel ? (
                <Text style={{ color: colors.textSecondary, fontSize: isMobile ? 12 : 14, fontWeight: "600" }}>
                  {timeLabel}
                </Text>
              ) : null}
            </View>
          </View>

          <View
            style={{
              gap: isMobile ? 10 : 12,
              paddingVertical: isMobile ? 10 : 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.borderSubtle,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 14,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  ...(isMobile ? { flex: 1, minWidth: 0 } : {}),
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dia anterior"
                  disabled={isSavingAttendance}
                  onPress={() => changeDay(-1)}
                  style={({ pressed }) => ({
                    width: isMobile ? 50 : 48,
                    height: 46,
                    borderRadius: 10,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: pressed ? colors.surfaceElevated : colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  })}
                >
                  <GoAtletaIcon name="chevronBack" size={20} color={colors.textPrimary} />
                </Pressable>
                <View pointerEvents={isSavingAttendance ? "none" : "auto"} style={isMobile ? { flex: 1, minWidth: 0 } : { width: 188, flexShrink: 0 }}>
                  <DateInput
                    value={date}
                    onChange={handleDateChange}
                    placeholder="Selecione a data"
                    onOpenCalendar={() => setShowCalendar(true)}
                    accessibilityLabel={`Data da chamada: ${dateLabel}`}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Próximo dia"
                  disabled={isSavingAttendance}
                  onPress={() => changeDay(1)}
                  style={({ pressed }) => ({
                    width: isMobile ? 50 : 48,
                    height: 46,
                    borderRadius: 10,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: pressed ? colors.surfaceElevated : colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  })}
                >
                  <GoAtletaIcon name="chevronForward" size={20} color={colors.textPrimary} />
                </Pressable>
              </View>

              {!isMobile ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                    <Text style={{ color: markedCount ? colors.success : colors.textPrimary, fontWeight: "900" }}>
                      {markedCount}
                    </Text>{" "}
                    de {items.length} marcados
                  </Text>
                  <View style={{ width: 1, height: 28, backgroundColor: colors.borderSubtle }} />
                  <AttendanceAction label="Abrir relatório" onPress={openReport} disabled={!canOpenReport} />
                  {Platform.OS !== "web" ? (
                    <AttendanceAction
                      label={isSavingAttendance ? "Salvando..." : "Salvar chamada"}
                      onPress={handleSave}
                      disabled={!canSave}
                      loading={isSavingAttendance}
                      variant="success"
                    />
                  ) : null}
                </View>
              ) : null}
            </View>

            {isMobile ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  <Text style={{ color: markedCount ? colors.success : colors.textPrimary, fontWeight: "900" }}>
                    {markedCount}
                  </Text>{" "}
                  de {items.length} marcados
                </Text>
                <AttendanceAction
                  label="Abrir relatório"
                  onPress={openReport}
                  disabled={!canOpenReport}
                  compact
                  variant="text"
                />
              </View>
            ) : null}

            {loadMessage ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <View style={{ minWidth: 0, flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <GoAtletaIcon name="warningCircle" size={14} color={colors.warningText} />
                  <Text numberOfLines={2} style={{ flex: 1, color: colors.warningText, fontSize: 12 }}>
                    {loadMessage}
                  </Text>
                </View>
                {canRetryLoad ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Tentar carregar a chamada novamente"
                    onPress={() => void loadDate(date)}
                    style={({ pressed }) => ({
                      minHeight: 44,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: pressed ? colors.surfaceElevated : colors.surface,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                    })}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "900" }}>Tentar novamente</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>

          {!isMobile && isClassDay && items.length ? (
            <View
              style={{
                minHeight: 42,
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 12,
                borderBottomWidth: 1,
                borderBottomColor: colors.borderSubtle,
              }}
            >
              <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 12, fontWeight: "900" }}>
                Aluno(a)
              </Text>
              <Text style={{ width: 248, color: colors.textSecondary, fontSize: 12, fontWeight: "900" }}>
                Status
              </Text>
              <View style={{ width: 30 }} />
            </View>
          ) : null}

          <FlatList
            renderScrollComponent={Platform.OS === "android" ? renderKeyboardAwareListScroll : undefined}
            style={{ flex: 1, minHeight: 0 }}
            data={isClassDay ? items : []}
            keyExtractor={(item) => item.student.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingBottom: Platform.OS === "web" && hasChanges ? 104 : isMobile ? 12 : 20,
            }}
            renderItem={({ item }) => (
              <View
                style={{
                  paddingVertical: isMobile ? 8 : 7,
                  paddingHorizontal: isMobile ? 2 : 12,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.borderSubtle,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: isMobile ? 8 : 10, minHeight: isMobile ? 46 : 48 }}>
                  <StudentAvatar student={item.student} compact={isMobile} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <Text
                        numberOfLines={isMobile ? 2 : 1}
                        style={{
                          color: colors.textPrimary,
                          fontSize: isMobile ? 13 : 14,
                          lineHeight: isMobile ? 17 : 20,
                          fontWeight: "800",
                          flexShrink: 1,
                        }}
                      >
                        {item.student.name}
                      </Text>
                      {item.activeContexts.length ? (
                        <GoAtletaIcon
                          name="warningCircle"
                          size={14}
                          color={item.activeContexts[0].severity === "urgent" ? colors.dangerText : colors.warningText}
                        />
                      ) : null}
                    </View>
                    {item.student.isExperimental || item.student.membershipStatus === "inactive" ? (
                      <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                        {[
                          item.student.isExperimental ? "Experimental" : null,
                          item.student.membershipStatus === "inactive" ? "Inativo no vínculo atual" : null,
                        ].filter(Boolean).join(" · ")}
                      </Text>
                    ) : null}
                  </View>

                  <View
                    accessibilityRole="radiogroup"
                    style={{
                      width: isMobile ? 140 : 248,
                      flexDirection: "row",
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                      borderRadius: 9,
                      overflow: "hidden",
                    }}
                  >
                    {(["presente", "faltou"] as const).map((status) => {
                      const selected = item.status === status;
                      const backgroundColor = selected
                        ? status === "presente"
                          ? colors.success
                          : colors.danger
                        : "transparent";
                      return (
                        <Pressable
                          key={status}
                          accessibilityRole="radio"
                          accessibilityLabel={`${status === "presente" ? "Presente" : "Faltou"}: ${item.student.name}`}
                          accessibilityState={{ checked: selected, disabled: isLoadingDate || loadFailed || isSavingAttendance }}
                          disabled={isLoadingDate || loadFailed || isSavingAttendance}
                          onPress={() => toggleStatus(item.student.id, status)}
                          style={({ pressed }) => ({
                            flex: 1,
                            minHeight: 44,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor,
                            borderRightWidth: status === "presente" ? 1 : 0,
                            borderRightColor: colors.borderSubtle,
                            opacity: isLoadingDate || loadFailed || isSavingAttendance ? 0.55 : pressed ? 0.84 : 1,
                          })}
                        >
                          <Text
                            style={{
                              color: selected ? colors.backgroundSubtle : colors.textPrimary,
                              fontSize: isMobile ? 11 : 12,
                              fontWeight: "900",
                            }}
                          >
                            {status === "presente" ? "Presente" : "Faltou"}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${expandedById[item.student.id] ? "Fechar" : "Abrir"} detalhes de ${item.student.name}`}
                    onPress={() =>
                      setExpandedById((current) => ({
                        ...current,
                        [item.student.id]: !current[item.student.id],
                      }))
                    }
                    style={({ pressed }) => ({
                      width: 44,
                      height: 44,
                      borderRadius: 8,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: pressed ? colors.surfaceElevated : "transparent",
                    })}
                  >
                    <GoAtletaIcon
                      name={expandedById[item.student.id] ? "chevronDown" : "chevronForward"}
                      size={18}
                      color={colors.textMuted}
                    />
                  </Pressable>
                </View>

                {expandedById[item.student.id] ? (
                  <View
                    style={{
                      marginTop: 10,
                      marginLeft: isMobile ? 0 : 46,
                      gap: 8,
                      padding: 12,
                      borderRadius: radius.internal,
                      backgroundColor: colors.backgroundSubtle,
                    }}
                  >
                <Text style={{ color: colors.textSecondary }}>
                  Idade: {item.student.age} | Tel: {item.student.phone}
                </Text>
                {item.activeContexts.map((context) => (
                  <View
                    key={context.id}
                    style={{
                      gap: 4,
                      padding: 11,
                      borderRadius: radius.internal,
                      borderWidth: 1,
                      borderColor:
                        context.severity === "urgent"
                          ? colors.dangerBorder
                          : colors.warningBorder,
                      backgroundColor:
                        context.severity === "urgent" ? colors.dangerBg : colors.warningBg,
                    }}
                  >
                    <Text
                      style={{
                        color:
                          context.severity === "urgent"
                            ? colors.dangerText
                            : colors.warningText,
                        fontWeight: "900",
                      }}
                    >
                      {context.title}
                    </Text>
                    <Text style={{ color: colors.textSecondary, lineHeight: 19 }}>
                      {context.rawText || context.summary}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      Confirmado em {context.eventDate.split("-").reverse().join("/")}
                    </Text>
                  </View>
                ))}
                <TextInput
                  placeholder="Observação (opcional)"
                  value={item.note}
                  onChangeText={(text) => {
                    resetContextDecision(item.student.id);
                    setNoteById((prev) => ({
                      ...prev,
                      [item.student.id]: text,
                    }));
                  }}
                  placeholderTextColor={colors.placeholder}
                  editable={!isLoadingDate && !loadFailed && !isSavingAttendance}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    padding: 10,
                    borderRadius: radius.internal,
                    backgroundColor: colors.inputBg,
                    color: colors.textPrimary,
                  }}
                />
                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.text }}>Dor (0-3)</Text>
                  <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                    {[0, 1, 2, 3].map((value) => (
                      <Button
                        key={value}
                        label={String(value)}
                        variant={item.pain === value ? "primary" : "secondary"}
                        disabled={isLoadingDate || loadFailed || isSavingAttendance}
                        onPress={() => {
                          resetContextDecision(item.student.id);
                          setPainById((prev) => ({
                            ...prev,
                            [item.student.id]: value,
                          }));
                        }}
                      />
                    ))}
                  </View>
                </View>
                {!isLoadingDate && !loadFailed && item.suggestion &&
                contextDecisionById[item.student.id] !== "ignored" ? (
                  <AttendanceContextSuggestion
                    suggestion={item.suggestion}
                    confirmed={contextDecisionById[item.student.id] === "confirmed"}
                    onConfirm={() =>
                      setContextDecisionById((prev) => ({
                        ...prev,
                        [item.student.id]: "confirmed",
                      }))
                    }
                    onIgnore={() =>
                      setContextDecisionById((prev) => ({
                        ...prev,
                        [item.student.id]: "ignored",
                      }))
                    }
                  />
                ) : null}
                  </View>
                ) : null}
              </View>
            )}
            ListEmptyComponent={attendanceEmptyState}
          />

          {isMobile && Platform.OS !== "web" ? (
            <View
              style={{
                paddingTop: 10,
                paddingBottom: 10,
                borderTopWidth: 1,
                borderTopColor: colors.borderSubtle,
                backgroundColor: colors.background,
              }}
            >
              <AttendanceAction
                label={isSavingAttendance ? "Salvando chamada..." : "Salvar chamada"}
                onPress={handleSave}
                disabled={!canSave}
                loading={isSavingAttendance}
                compact
                variant="success"
              />
            </View>
          ) : null}
        </ResponsivePage>

        <FloatingSaveBar
          visible={Platform.OS === "web" && hasChanges}
          label={isSavingAttendance ? "Salvando chamada..." : "Salvar chamada"}
          onPress={handleSave}
          disabled={!canSave}
          loading={isSavingAttendance}
          loadingLabel="Salvando chamada..."
        />

        <DatePickerModal
          visible={showCalendar}
          value={date}
          onChange={handleDateChange}
          onClose={() => setShowCalendar(false)}
          closeOnSelect
        />
        <ConfirmCloseOverlay
          visible={showUnsavedConfirm}
          title="Chamada não salva"
          message="Descarte as alterações ou continue editando."
          cancelLabel="Continuar editando"
          discardLabel="Descartar"
          showConfirmAction={false}
          onConfirm={runPendingProtectedAction}
          onCancel={cancelProtectedAction}
          onDiscard={runPendingProtectedAction}
          overlayZIndex={90}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
