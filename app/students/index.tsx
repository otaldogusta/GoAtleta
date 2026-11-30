import { scheduleEffectTask } from "../../src/hooks/schedule-effect-task";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useIsFocused, useNavigation, useLocalSearchParams, useRouter } from "expo-router";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect, useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, Animated, KeyboardAvoidingView, Platform, View, useWindowDimensions } from "react-native";
import { ScrollView } from "../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../src/ui/OperationalText";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { listOrganizationInvoices, listTuitionAgreements } from "../../src/api/finance";
import {
  removeStudentPhotoObject,
  uploadStudentPhoto,
} from "../../src/api/student-photo-storage";
import { ScreenPageHeader } from "../../src/components/ui/ScreenPageHeader";
import { sortClassesBySchedule } from "../../src/core/class-schedule-sort";
import { useEffectiveProfile } from "../../src/hooks/use-effective-profile";
import type {
  ClassGroup,
  Student,
  StudentOperationalEvent,
} from "../../src/core/models";
import { projectStudentDirectoryRecord, type StudentDirectoryRecord } from "../../src/core/student-read-models";
import { usePreventRemove } from "expo-router/react-navigation";
import { registerPendingEditsNavigation } from "../../src/navigation/pending-edits-navigation";
import { registerBrowserPendingEdits } from "../../src/navigation/browser-pending-edits";
import { useStudentProfileDetail } from "../../src/screens/students/hooks/useStudentProfileDetail";
import { getSessionIdentity } from "../../src/auth/session";
import { getReadCacheGeneration } from "../../src/db/client";
import {
  findPossibleExistingStudents,
  normalizeStudentLookupName,
} from "../../src/core/students/find-possible-existing-students";
import { isStudentBirthdayToday } from "../../src/core/students/student-birthday";
import { normalizeUnitKey } from "../../src/core/unit-key";
import {
  getClasses,
  getActiveAttendanceMemberships,
  getAttendanceSignalRecords,
  getStudentOperationalHistory,
  getStudentDirectoryRecords,
  getStudentById,
  revealStudentCpf,
  saveStudent,
  updateStudent,
  updateStudentOperationalStatus,
} from "../../src/db/seed";
import { navigateBackOrReplace } from "../../src/navigation/safe-router";
import { useTrainerRouteScope } from "../../src/navigation/use-trainer-route-scope";
import { useIsOnline } from "../../src/hooks/use-is-online";
import { useDebouncedValue } from "../../src/hooks/useDebouncedValue";
import { useStudentPhotoAccess } from "../../src/hooks/use-student-photo-access";
import { logAction } from "../../src/observability/breadcrumbs";
import {
  markRender,
  measure,
  measureAsync,
} from "../../src/observability/perf";
import { useOrganization } from "../../src/providers/organization-context";
import { compactUiMetrics, shadow } from "../../src/theme/tokens";
import {
  StudentClassDropdownPanel,
  type ClassModalityFilterValue,
} from "../../src/screens/students/components/StudentClassDropdownPanel";
import { StudentSelectOption } from "../../src/screens/students/components/StudentDropdownOptions";
import { StudentProfilePage } from "../../src/screens/students/StudentProfilePage";
import { resolveStudentProfile } from "../../src/screens/students/application/student-profile";
import { PageBreadcrumbHeader } from "../../src/components/ui/PageBreadcrumbHeader";
import { StudentPhotoViewerModal } from "../../src/screens/students/components/StudentPhotoViewerModal";
import { StudentsExportSyncMenu } from "../../src/screens/students/components/StudentsExportSyncMenu";
import {
  filterStudentsForList,
  hasActiveStudentSearch,
} from "../../src/screens/students/application/student-search";
import {
  buildStudentListGroups,
  groupStudentsByClassId,
} from "../../src/screens/students/application/student-list-selectors";
import {
  LOADING_ATTENDANCE_INDICATOR,
  LOADING_FINANCE_INDICATOR,
  UNAVAILABLE_ATTENDANCE_INDICATOR,
  UNAVAILABLE_FINANCE_INDICATOR,
  deriveStudentAttendanceIndicator,
  deriveStudentFinanceIndicator,
  deriveStudentFinanceSummary,
  type StudentFinanceSummary,
} from "../../src/screens/students/application/student-operational-indicators";
import { getAttendanceFrequencyPeriod } from "../../src/screens/students/application/class-attendance-frequency";
import {
  buildStudentOperationalHistoryScopeKey,
  isStudentOperationalHistoryScopeCurrent,
} from "../../src/screens/students/application/student-operational-history-request";
import { exportStudentsXlsx } from "../../src/screens/students/export/exportStudentsXlsx";
import { useBuildStudentMessage } from "../../src/screens/students/hooks/useBuildStudentMessage";
import { useOnEditStudent } from "../../src/screens/students/hooks/useOnEditStudent";
import { usePreRegistrationForm } from "../../src/screens/students/hooks/usePreRegistrationForm";
import { useStudentForm } from "../../src/screens/students/hooks/useStudentForm";
import { useStudentInvites } from "../../src/screens/students/hooks/useStudentInvites";
import { useWhatsAppModal } from "../../src/screens/students/hooks/useWhatsAppModal";
import { StudentEditModal } from "../../src/screens/students/modals/StudentEditModal";
import { StudentsFormsSyncModal } from "../../src/screens/students/modals/StudentsFormsSyncModal";
import { StudentsImportModal } from "../../src/screens/students/modals/StudentsImportModal";
import { WhatsAppModal } from "../../src/screens/students/modals/WhatsAppModal";
import { StudentsListTab } from "../../src/screens/students/StudentsListTab";
import { AnchoredDropdown as StudentsAnchoredDropdown } from "../../src/ui/AnchoredDropdown";
import { useAppTheme } from "../../src/ui/app-theme";
import { AppRefreshControl } from "../../src/ui/AppRefreshControl";
import { Button } from "../../src/ui/Button";
import { getClassPalette } from "../../src/ui/class-colors";
import { useConfirmDialog } from "../../src/ui/confirm-dialog";
import { ConfirmCloseOverlay } from "../../src/ui/ConfirmCloseOverlay";
import { DatePickerModal } from "../../src/ui/DatePickerModal";
import { ModalSheet } from "../../src/ui/ModalSheet";
import { Pressable } from "../../src/ui/Pressable";
import { useSaveToast } from "../../src/ui/save-toast";
import { useFormValidationFeedback } from "../../src/ui/form-validation-feedback";
import { ShimmerBlock } from "../../src/ui/Shimmer";
import { getUnitPalette } from "../../src/ui/unit-colors";
import { useCollapsibleAnimation } from "../../src/ui/use-collapsible";
import { useModalCardStyle } from "../../src/ui/use-modal-card-style";
import { usePersistedState } from "../../src/ui/use-persisted-state";
import { WebCameraCaptureModal } from "../../src/ui/WebCameraCaptureModal";
import { useWhatsAppSettings } from "../../src/ui/whatsapp-settings-context";
import {
  normalizeRaDigits,
  validateStudentRa,
} from "../../src/utils/student-ra";
import { getContactPhone } from "../../src/utils/whatsapp";
import { GoAtletaIcon } from "../../src/ui/icon-registry";
import {
  WHATSAPP_TEMPLATES,
  type WhatsAppTemplateId,
} from "../../src/utils/whatsapp-templates";

const createStudentId = () => `s_${Date.now()}`;



const parseIsoDate = (value: string) => {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const local = new Date(year, month - 1, day);
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const calculateAge = (iso: string) => {
  const date = parseIsoDate(iso);
  if (!date) return null;
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  const monthDiff = today.getMonth() - date.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < date.getDate())) {
    age -= 1;
  }
  return age;
};

const StudentRegistrationTab = lazy(() =>
  import("../../src/screens/students/StudentRegistrationTab").then(
    (module) => ({
      default: module.StudentRegistrationTab,
    }),
  ),
);

const weekdayShortLabels = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const athletePositionOptions = [
  "indefinido",
  "levantador",
  "oposto",
  "ponteiro",
  "central",
  "libero",
] as const;
const athleteObjectiveOptions = ["ludico", "base", "rendimento"] as const;
const athleteLearningStyleOptions = [
  "misto",
  "visual",
  "auditivo",
  "cinestesico",
] as const;
type StudentValidationField = "unitClass" | "name" | "birthDate" | "ra";

const formatStartTimeLabel = (value: string) => {
  const raw = value.trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return raw;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return raw;
  if (minute === 0) return `${hour}h`;
  return `${hour}h${String(minute).padStart(2, "0")}`;
};

const formatClassScheduleLabel = (cls: ClassGroup | null) => {
  if (!cls) return "";
  const days = (cls.daysOfWeek ?? [])
    .map((day) => weekdayShortLabels[day] ?? "")
    .filter(Boolean);
  const daysLabel = days.join(", ");
  const timeLabel = formatStartTimeLabel(cls.startTime);
  if (daysLabel && timeLabel) return `${daysLabel} ${timeLabel}`;
  return daysLabel || timeLabel;
};
type StudentsTab = "cadastro" | "alunos";

export default function StudentsScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const isCompactForm = Platform.OS !== "web" && windowWidth <= 760;
  const router = useRouter();
  const navigation = useNavigation();
  const { studentProfile, editProfile, fromClass } = useLocalSearchParams<{
    studentProfile?: string; editProfile?: string; fromClass?: string;
  }>();
  const scopedRoutes = useTrainerRouteScope();
  const insets = useSafeAreaInsets();
  const effectiveProfile = useEffectiveProfile();
  const isOnline = useIsOnline();
  const canRevealCpf =
    scopedRoutes.scope === "coord" && effectiveProfile === "admin";
  const { colors, mode } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const { activeOrganization, memberPermissions, permissionsLoading } =
    useOrganization();
  const canManageFinancialStatus =
    !permissionsLoading &&
    ((activeOrganization?.role_level ?? 0) >= 50 ||
      memberPermissions.financial === true);
  const { coachName, groupInviteLinks } = useWhatsAppSettings();
  const { confirm: confirmDialog } = useConfirmDialog();
  const emptyDropdownTextStyle = useMemo(
    () => ({
      color: colors.muted,
      fontSize: 12,
      padding: 10,
    }),
    [colors.muted],
  );
  const selectFieldStyle = {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  };
  const editModalCardStyle = useModalCardStyle({
    maxHeight: Platform.OS === "web" ? "92%" : "90%",
    maxWidth: isCompactForm ? 700 : 960,
    padding: 16,
    radius: 16,
  });
  const whatsappModalCardStyle = useModalCardStyle({
    maxHeight: "70%",
    maxWidth: 440,
  });
  const photoSheetCardStyle = useModalCardStyle({
    maxHeight: "55%",
    maxWidth: 320,
  });
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [students, setStudents] = useState<StudentDirectoryRecord[]>([]);
  const [editingStudentFull, setEditingStudentFull] = useState<{ scope: string; student: Student } | null>(null);
  const studentIdentity = getSessionIdentity();
  const studentScope = JSON.stringify([studentIdentity.userId, studentIdentity.generation, getReadCacheGeneration(), activeOrganization?.id]);
  const editSelectionEpoch = useRef(0);
  const editSelectionScope = useRef(studentScope);
  useLayoutEffect(() => {
    editSelectionScope.current = studentScope;
    editSelectionEpoch.current++;
    return () => { editSelectionScope.current = ""; };
  }, [studentScope]);
  const isFocused = useIsFocused();
  const classById = useMemo(() => new Map(classes.map(item => [item.id, item] as const)), [classes]);
  const profileTarget = resolveStudentProfile(studentProfile, activeOrganization?.id, students, classById);
  const profileDetail = useStudentProfileDetail(profileTarget?.student.id ?? null, activeOrganization?.id ?? null, isFocused);
  const replaceProfileDetail = profileDetail.replace;
  const [visiblePhotoStudentIds, setVisiblePhotoStudentIds] = useState<string[]>([]);
  const onVisiblePhotoStudentsChange = useCallback((ids: string[]) => {
    setVisiblePhotoStudentIds((current) => current.length === ids.length && current.every((id, index) => id === ids[index]) ? current : ids);
  }, []);
  const [loading, setLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState(false);
  const [directoryLoadAttempt, setDirectoryLoadAttempt] = useState(0);
  const [directoryReadScope, setDirectoryReadScope] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const isMountedRef = useRef(true);
  const [showForm, setShowForm] = usePersistedState<boolean>(
    "students_show_form_v1",
    false,
  );
  const [studentsTab, setStudentsTab] = useState<StudentsTab>("alunos");
  const isCadastroTab = studentsTab === "cadastro";
  const [showStudentsFormsSyncModal, setShowStudentsFormsSyncModal] =
    useState(false);
  const [showStudentsImportModal, setShowStudentsImportModal] = useState(false);
  const [studentsExportBusy, setStudentsExportBusy] = useState(false);
  const [operationalStatusSaving, setOperationalStatusSaving] = useState(false);
  const [operationalHistory, setOperationalHistory] = useState<
    StudentOperationalEvent[]
  >([]);
  const [operationalHistoryLoading, setOperationalHistoryLoading] =
    useState(false);
  const [operationalHistoryError, setOperationalHistoryError] = useState("");
  const operationalHistoryRequestIdRef = useRef(0);
  const operationalHistoryScopeKeyRef = useRef("");
  const operationalIndicatorsRequestIdRef = useRef(0);
  const [financeIndicator, setFinanceIndicator] = useState(
    LOADING_FINANCE_INDICATOR,
  );
  const [studentFinanceSummary, setStudentFinanceSummary] = useState<StudentFinanceSummary | null>(null);
  const [attendanceIndicator, setAttendanceIndicator] = useState(
    LOADING_ATTENDANCE_INDICATOR,
  );
  const [showStudentsTabConfirm, setShowStudentsTabConfirm] = useState(false);
  const [pendingStudentsTab, setPendingStudentsTab] =
    useState<StudentsTab | null>(null);
  const [requestedStudentsUnitFilter, setStudentsUnitFilter] = useState("Todas");
  const studentsUnitFilter = scopedRoutes.scope === "coord" ? "Todas" : requestedStudentsUnitFilter;
  const [studentsSearch, setStudentsSearch] = useState("");
  const [dismissedExistingStudentProbe, setDismissedExistingStudentProbe] =
    useState("");
  const debouncedStudentsSearch = useDebouncedValue(studentsSearch, 250);

  useFocusEffect(
    useCallback(() => {
      setStudentsTab("alunos");
    }, [setStudentsTab]),
  );

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") {
      return undefined;
    }
    const openStudentsList = () => setStudentsTab("alunos");
    window.addEventListener("goatleta:open-students-list", openStudentsList);
    return () =>
      window.removeEventListener(
        "goatleta:open-students-list",
        openStudentsList,
      );
  }, []);
  // --- Formulário de aluno (42 campos → useReducer) ---
  const {
    form,
    setUnit,
    setAgeBand,
    setCustomAgeBand,
    setClassId,
    setName,
    setPhotoUrl,
    setPhotoMimeType,
    setBirthDate,
    setAgeNumber,
    setPhone,
    setCpfDisplay,
    setCpfMaskedOriginal,
    setCpfRevealedValue,
    setIsCpfVisible,
    setCpfRevealUnavailable,
    setRevealCpfBusy,
    setRgDocument,
    setRa,
    setLoginEmail,
    setGuardianName,
    setGuardianPhone,
    setGuardianRelation,
    setPositionPrimary,
    setPositionSecondary,
    setAthleteObjective,
    setLearningStyle,
    setHealthIssue,
    setHealthIssueNotes,
    setMedicationUse,
    setMedicationNotes,
    setHealthObservations,
    setIsExperimental,
    setCollegeCourse,
    setEditingId,
    setEditingCreatedAt,
    setOpenCreateSection,
    setOpenEditSection,
    setStudentFormError,
    setStudentDocumentsError,
    setEditSnapshot,
    resetForm,
  } = useStudentForm();

  const {
    unit,
    ageBand,
    customAgeBand,
    classId,
    name,
    collegeCourse,
    photoUrl,
    photoMimeType,
    birthDate,
    ageNumber,
    phone,
    cpfDisplay,
    cpfMaskedOriginal,
    cpfRevealedValue,
    isCpfVisible,
    cpfRevealUnavailable,
    revealCpfBusy,
    rgDocument,
    ra,
    loginEmail,
    guardianName,
    guardianPhone,
    guardianRelation,
    positionPrimary,
    positionSecondary,
    athleteObjective,
    learningStyle,
    healthIssue,
    healthIssueNotes,
    medicationUse,
    medicationNotes,
    healthObservations,
    isExperimental,
    editingId,
    editingCreatedAt,
    openCreateSection,
    openEditSection,
    formError: studentFormError,
    documentsError: studentDocumentsError,
    editSnapshot,
  } = form;
  const {
    issue: studentValidationIssue,
    showValidationError: showStudentValidationError,
    clearValidationError: clearStudentValidationError,
  } = useFormValidationFeedback<StudentValidationField>();
  const debouncedExistingStudentName = useDebouncedValue(name, 400);

  // --- Pr?-cadastro (useReducer) ---
  const { resetPreRegistrationForm } = usePreRegistrationForm();

  // --- Modal WhatsApp (useReducer) ---
  const {
    waModal,
    setShowWhatsAppModal,
    setWhatsappNotice,
    setShowRevokeConfirm,
    setSelectedStudentId,
    setSelectedContactType,
    setSelectedTemplateId,
    setSelectedTemplateLabel,
    setCustomFields,
    setCustomStudentMessage,
    setShowTemplateList,
    setWhatsappContainerWindow,
    setTemplateTriggerLayout,
  } = useWhatsAppModal();

  const {
    showWhatsAppModal,
    whatsappNotice,
    showRevokeConfirm,
    selectedStudentId,
    selectedContactType,
    selectedTemplateId,
    selectedTemplateLabel,
    customFields,
    customStudentMessage,
    showTemplateList,
    whatsappContainerWindow,
    templateTriggerLayout,
  } = waModal;

  // --- Estados de UI que permanecem locais (não pertencem ao Formulário) ---
  const [showCalendar, setShowCalendar] = useState(false);
  const [showUnitPicker, setShowUnitPicker] = useState(false);
  const [showClassPicker, setShowClassPicker] = useState(false);
  const [classModalityFilter, setClassModalityFilter] =
    useState<ClassModalityFilterValue>("all");
  const [showGuardianRelationPicker, setShowGuardianRelationPicker] =
    useState(false);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [showEditUnitPicker, setShowEditUnitPicker] = useState(false);
  const [showEditClassPicker, setShowEditClassPicker] = useState(false);
  const [showEditGuardianRelationPicker, setShowEditGuardianRelationPicker] =
    useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editUnitFilters, setEditUnitFilters] = useState<string[]>([]);
  const [showEditCloseConfirm, setShowEditCloseConfirm] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [showPhotoSheet, setShowPhotoSheet] = useState(false);
  const [showCameraCapture, setShowCameraCapture] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<{
    studentId: string;
    sourceUrl: string | null;
    name: string;
  } | null>(null);
  markRender("screen.students.render.root");
  const [saveNotice, setSaveNotice] = useState("");
  const [studentInviteBusy, setStudentInviteBusy] = useState(false);
  const [pendingStudentInviteBusyId, setPendingStudentInviteBusyId] = useState<
    string | null
  >(null);
  const saveNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const whatsappNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [saveNoticeAnim] = useState(() => new Animated.Value(0));
  const [expandedUnits, setExpandedUnits] = usePersistedState<
    Record<string, boolean>
  >("students_units_expanded_v1", {});
  const [expandedClasses, setExpandedClasses] = usePersistedState<
    Record<string, boolean>
  >("students_classes_expanded_v1", {});
  const [containerWindow, setContainerWindow] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [unitTriggerLayout, setUnitTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [classTriggerLayout, setClassTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [guardianRelationTriggerLayout, setGuardianRelationTriggerLayout] =
    useState<{
      x: number;
      y: number;
      width: number;
      height: number;
    } | null>(null);
  const [typeTriggerLayout, setTypeTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [editContainerWindow, _setEditContainerWindow] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const setEditContainerWindow = useCallback(
    (value: { x: number; y: number } | null) => {
      _setEditContainerWindow((current) => {
        if (
          current &&
          value &&
          current.x === value.x &&
          current.y === value.y
        ) {
          return current;
        }
        if (!current && !value) return current;
        return value;
      });
    },
    [],
  );
  const [
    editGuardianRelationTriggerLayout,
    setEditGuardianRelationTriggerLayout,
  ] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const containerRef = useRef<View>(null);
  const unitTriggerRef = useRef<View>(null);
  const classTriggerRef = useRef<View>(null);
  const guardianRelationTriggerRef = useRef<View>(null);
  const typeTriggerRef = useRef<View>(null);
  const editModalRef = useRef<View>(null);
  const editUnitTriggerRef = useRef<View>(null);
  const editClassTriggerRef = useRef<View>(null);
  const editGuardianRelationTriggerRef = useRef<View>(null);
  const whatsappContainerRef = useRef<View>(null);
  const templateTriggerRef = useRef<View>(null);
  const {
    animatedStyle: unitPickerAnimStyle,
    isVisible: showUnitPickerContent,
  } = useCollapsibleAnimation(showUnitPicker);
  const {
    animatedStyle: classPickerAnimStyle,
    isVisible: showClassPickerContent,
  } = useCollapsibleAnimation(showClassPicker);
  const {
    animatedStyle: guardianRelationPickerAnimStyle,
    isVisible: showGuardianRelationPickerContent,
  } = useCollapsibleAnimation(showGuardianRelationPicker);
  const {
    animatedStyle: typePickerAnimStyle,
    isVisible: showTypePickerContent,
  } = useCollapsibleAnimation(showTypePicker);
  const {
    animatedStyle: editUnitPickerAnimStyle,
    isVisible: showEditUnitPickerContent,
  } = useCollapsibleAnimation(showEditUnitPicker);
  const {
    animatedStyle: editClassPickerAnimStyle,
    isVisible: showEditClassPickerContent,
  } = useCollapsibleAnimation(showEditClassPicker);
  const {
    animatedStyle: editGuardianRelationPickerAnimStyle,
    isVisible: showEditGuardianRelationPickerContent,
  } = useCollapsibleAnimation(showEditGuardianRelationPicker);
  const {
    animatedStyle: templateListAnimStyle,
    isVisible: showTemplateListContent,
  } = useCollapsibleAnimation(showTemplateList, { translateY: -6 });
  const accordionAnimOptions = useMemo(
    () => ({ durationIn: 160, durationOut: 120, translateY: -3 }),
    [],
  );
  const createSectionTransitionRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const createStudentDataAnim = useCollapsibleAnimation(
    openCreateSection === "studentData",
    accordionAnimOptions,
  );
  const createAcademicAnim = useCollapsibleAnimation(
    openCreateSection === "academic",
    accordionAnimOptions,
  );
  const createDocumentsAnim = useCollapsibleAnimation(
    openCreateSection === "documents",
    accordionAnimOptions,
  );
  const createSportAnim = useCollapsibleAnimation(
    openCreateSection === "sportProfile",
    accordionAnimOptions,
  );
  const createHealthAnim = useCollapsibleAnimation(
    openCreateSection === "health",
    accordionAnimOptions,
  );
  const createGuardianAnim = useCollapsibleAnimation(
    openCreateSection === "guardian",
    accordionAnimOptions,
  );
  useEffect(
    () => () => {
      if (createSectionTransitionRef.current)
        clearTimeout(createSectionTransitionRef.current);
    },
    [],
  );

  useEffect(() => {
    const alive = { current: true };
    void Promise.resolve().then(async () => {
      if (!alive.current) return;
      setLoading(true);
      setDirectoryError(false);
      try {
        const [classList, studentList] = await measureAsync(
          "screen.students.load.critical",
          () =>
            Promise.all([
              getClasses({ organizationId: activeOrganization?.id }),
              getStudentDirectoryRecords({ organizationId: activeOrganization?.id }),
            ]),
          { hasOrganization: activeOrganization?.id ? 1 : 0 },
        );
        if (!alive.current) return;
        setClasses(classList);
        setStudents(studentList);
        setDirectoryReadScope(studentScope);
      } catch (error) {
        if (!alive.current) return;
        setClasses([]);
        setStudents([]);
        setDirectoryReadScope(studentScope);
        setDirectoryError(true);
        console.warn("StudentsScreen initial load failed", error);
      } finally {
        if (alive.current) setLoading(false);
      }
    });
    return () => {
      alive.current = false;
    };
  }, [activeOrganization?.id, directoryLoadAttempt, studentScope]);

  const reload = useCallback(async () => {
    try {
      const [studentList] = await Promise.all([
        getStudentDirectoryRecords({ organizationId: activeOrganization?.id }),
      ]);
      if (editSelectionScope.current !== studentScope) return;
      setStudents(studentList);
      setDirectoryReadScope(studentScope);
      setDirectoryError(false);
    } catch (error) {
      if (editSelectionScope.current !== studentScope) return;
      setDirectoryError(true);
      console.warn("StudentsScreen reload failed", error);
    }
  }, [activeOrganization, studentScope]);

  const operationalStudent = useMemo(
    () => editingStudentFull?.scope === studentScope && editingStudentFull.student.id === editingId && editingStudentFull.student.organizationId === activeOrganization?.id ? editingStudentFull.student : null,
    [editingId, editingStudentFull, studentScope, activeOrganization?.id],
  );
  const operationalStudentId = operationalStudent?.id ?? null;
  const operationalOrganizationId = activeOrganization?.id ?? null;
  const operationalHistoryScopeKey = buildStudentOperationalHistoryScopeKey({
    organizationId: operationalOrganizationId,
    studentId: operationalStudentId,
    includeFinancial: canManageFinancialStatus,
  });
  useLayoutEffect(() => {
    operationalHistoryScopeKeyRef.current = operationalHistoryScopeKey;
  }, [operationalHistoryScopeKey]);

  const refreshOperationalHistory = useCallback(async () => {
    const requestScopeKey = operationalHistoryScopeKey;
    if (
      !isStudentOperationalHistoryScopeCurrent(
        requestScopeKey,
        operationalHistoryScopeKeyRef.current,
      )
    ) {
      return;
    }
    const requestId = operationalHistoryRequestIdRef.current + 1;
    operationalHistoryRequestIdRef.current = requestId;
    if (!operationalStudentId || !operationalOrganizationId) {
      setOperationalHistory([]);
      setOperationalHistoryLoading(false);
      setOperationalHistoryError("");
      return;
    }
    setOperationalHistory([]);
    setOperationalHistoryLoading(true);
    setOperationalHistoryError("");
    try {
      const history = await getStudentOperationalHistory(operationalStudentId, {
        organizationId: operationalOrganizationId,
        includeFinancial: canManageFinancialStatus,
      });
      if (
        requestId !== operationalHistoryRequestIdRef.current ||
        !isStudentOperationalHistoryScopeCurrent(
          requestScopeKey,
          operationalHistoryScopeKeyRef.current,
        )
      ) {
        return;
      }
      setOperationalHistory(history);
    } catch (error) {
      if (
        requestId !== operationalHistoryRequestIdRef.current ||
        !isStudentOperationalHistoryScopeCurrent(
          requestScopeKey,
          operationalHistoryScopeKeyRef.current,
        )
      ) {
        return;
      }
      console.warn("StudentsScreen operational history failed", error);
      setOperationalHistory([]);
      setOperationalHistoryError("Não foi possível carregar o histórico.");
    } finally {
      if (
        requestId === operationalHistoryRequestIdRef.current &&
        isStudentOperationalHistoryScopeCurrent(
          requestScopeKey,
          operationalHistoryScopeKeyRef.current,
        )
      ) {
        setOperationalHistoryLoading(false);
      }
    }
  }, [
    canManageFinancialStatus,
    operationalHistoryScopeKey,
    operationalOrganizationId,
    operationalStudentId,
  ]);

  useEffect(() => {
    const cancelStart = scheduleEffectTask(() => { void refreshOperationalHistory(); });
    return () => {
      cancelStart();
      operationalHistoryRequestIdRef.current += 1;
    };
  }, [refreshOperationalHistory]);

  const indicatorsContext = JSON.stringify([studentScope, showEditModal, operationalStudentId, operationalOrganizationId, canManageFinancialStatus]);
  const [previousIndicatorsContext, setPreviousIndicatorsContext] = useState<string | null>(null);
  const [contractedPlans, setContractedPlans] = useState<string[] | null | undefined>(null);
  if (previousIndicatorsContext !== indicatorsContext) {
    setPreviousIndicatorsContext(indicatorsContext);
    setContractedPlans(null);
    setStudentFinanceSummary(null);
    setFinanceIndicator(LOADING_FINANCE_INDICATOR);
    setAttendanceIndicator(LOADING_ATTENDANCE_INDICATOR);
  }
  useEffect(() => {
    const requestId = operationalIndicatorsRequestIdRef.current + 1;
    operationalIndicatorsRequestIdRef.current = requestId;
    if (!showEditModal || !operationalStudentId || !operationalOrganizationId) {
      return undefined;
    }

    const analysisDate = new Date();
    void Promise.allSettled([
      canManageFinancialStatus
        ? listOrganizationInvoices(operationalOrganizationId)
        : Promise.resolve(null),
      Promise.all([
        getAttendanceSignalRecords({
          organizationId: operationalOrganizationId,
          studentId: operationalStudentId,
          ...getAttendanceFrequencyPeriod(analysisDate),
        }),
        getActiveAttendanceMemberships(operationalOrganizationId, [operationalStudentId]),
      ]),
    ]).then(([invoiceResult, attendanceResult]) => {
      if (requestId !== operationalIndicatorsRequestIdRef.current) return;

      if (invoiceResult.status === "fulfilled") {
        const studentInvoices = invoiceResult.value?.filter(
          (invoice) => invoice.studentId === operationalStudentId,
        );
        setFinanceIndicator(studentInvoices
          ? deriveStudentFinanceIndicator(studentInvoices)
          : UNAVAILABLE_FINANCE_INDICATOR);
        setStudentFinanceSummary(studentInvoices
          ? deriveStudentFinanceSummary(studentInvoices)
          : null);
      } else {
        console.warn("StudentsScreen finance indicator failed");
        setFinanceIndicator(UNAVAILABLE_FINANCE_INDICATOR);
      }

      if (attendanceResult.status === "fulfilled") {
        const [records, memberships] = attendanceResult.value;
        const activeClasses = memberships.get(operationalStudentId)?.classIds ?? new Set<string>();
        setAttendanceIndicator(deriveStudentAttendanceIndicator(records, analysisDate, classById, activeClasses));
      } else {
        console.warn("StudentsScreen attendance indicator failed");
        setAttendanceIndicator(UNAVAILABLE_ATTENDANCE_INDICATOR);
      }
    });

    return () => {
      operationalIndicatorsRequestIdRef.current += 1;
    };
  }, [
    canManageFinancialStatus,
    classById,
    operationalOrganizationId,
    operationalStudentId,
    showEditModal,
  ]);


  useEffect(() => {
    if (!showEditModal || openEditSection !== "links" || !canManageFinancialStatus ||
        !operationalOrganizationId || !operationalStudentId) return;

    let active = true;
    void listTuitionAgreements(operationalOrganizationId).then(agreements => {
      if (!active || editSelectionScope.current !== studentScope) return;
      const plans = agreements.filter(agreement => agreement.studentId === operationalStudentId &&
        (agreement.status === "active" || agreement.status === "paused"));
      setContractedPlans([...new Set(plans.map(agreement => agreement.planName))]);
    }).catch(() => {
      if (active && editSelectionScope.current === studentScope) setContractedPlans(undefined);
    });

    return () => { active = false; };
  }, [canManageFinancialStatus, openEditSection, operationalOrganizationId, operationalStudentId, showEditModal, studentScope]);

  const handleUpdateOperationalStatus = useCallback(
    async (patch: {
      membershipStatus?: Student["membershipStatus"];
      inactivationReason?: string | null;
    }) => {
      if (!operationalStudent || operationalStatusSaving) return false;
      const epoch = editSelectionEpoch.current;
      const isCurrent = () => epoch === editSelectionEpoch.current && editSelectionScope.current === studentScope;
      const nextMembership = patch.membershipStatus;
      if (nextMembership === "active") {
        const confirmed = await confirmDialog({
          title: "Reativar aluno?",
          message:
            "O aluno voltará a aparecer nas chamadas das turmas vinculadas.",
          confirmLabel: "Reativar",
          cancelLabel: "Cancelar",
          tone: "default",
          onConfirm: () => undefined,
        });
        if (!confirmed || !isCurrent()) return false;
      }

      setOperationalStatusSaving(true);
      try {
        const updatedStudent = await updateStudentOperationalStatus(
          operationalStudent.id,
          patch,
          {
            organizationId: operationalOrganizationId,
          },
        );
        if (!isCurrent() || !replaceProfileDetail(updatedStudent)) return false;
        setStudents((current) =>
          current.map((student) =>
            student.id === updatedStudent.id ? projectStudentDirectoryRecord(updatedStudent) : student,
          ),
        );
        setEditingStudentFull({ scope: studentScope, student: updatedStudent });
        await refreshOperationalHistory();
        if (!isCurrent()) return false;
        showSaveToast({
          message:
            patch.membershipStatus === "inactive"
              ? "Aluno inativado. O histórico foi preservado."
              : "Aluno reativado.",
          variant: "success",
        });
        return true;
      } catch (error) {
        if (!isCurrent()) return false;
        showSaveToast({
          error,
          message: "Não foi possível atualizar a situação do aluno.",
          variant: "error",
        });
        return false;
      } finally {
        if (isCurrent()) setOperationalStatusSaving(false);
      }
    },
    [
      confirmDialog,
      operationalOrganizationId,
      operationalStatusSaving,
      operationalStudent,
      replaceProfileDetail,
      studentScope,
      refreshOperationalHistory,
      showSaveToast,
    ],
  );

  if ((studentsTab as string) === "importar") setStudentsTab("alunos");

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleExportStudents = async () => {
    const organizationId = activeOrganization?.id ?? null;
    if (!organizationId) {
      Alert.alert("Alunos", "Selecione uma organização ativa.");
      return;
    }
    setStudentsExportBusy(true);
    try {
      const result = await exportStudentsXlsx({
        organizationId,
        organizationName: activeOrganization?.name ?? null,
      });
      Alert.alert(
        "Exportação concluída",
        `Arquivo ${result.fileName} com ${result.totalStudents} aluno(s).`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Falha ao exportar XLSX de alunos.";
      Alert.alert("Alunos", message);
    } finally {
      setStudentsExportBusy(false);
    }
  };
  const unitLabel = useCallback(
    (value: string) => (value && value.trim() ? value.trim() : "Sem unidade"),
    [],
  );

  const closeAllPickers = useCallback(() => {
    setShowUnitPicker(false);
    setShowClassPicker(false);
    setShowGuardianRelationPicker(false);
    setShowTypePicker(false);
    setShowTemplateList(false);
  }, [setShowTemplateList]);
  const closeAllEditPickers = useCallback(() => {
    setShowEditUnitPicker(false);
    setShowEditClassPicker(false);
    setShowEditGuardianRelationPicker(false);
  }, []);

  const toggleFormPicker = useCallback(
    (target: "unit" | "class" | "guardianRelation" | "type") => {
      setShowUnitPicker((prev) => (target === "unit" ? !prev : false));
      setShowClassPicker((prev) => (target === "class" ? !prev : false));
      setShowGuardianRelationPicker((prev) =>
        target === "guardianRelation" ? !prev : false,
      );
      setShowTypePicker((prev) => (target === "type" ? !prev : false));
    },
    [],
  );
  const toggleEditPicker = useCallback(
    (target: "unit" | "class" | "guardianRelation") => {
      setShowEditUnitPicker((prev) => (target === "unit" ? !prev : false));
      setShowEditClassPicker((prev) => (target === "class" ? !prev : false));
      setShowEditGuardianRelationPicker((prev) =>
        target === "guardianRelation" ? !prev : false,
      );
    },
    [],
  );

  const toggleCreateSection = useCallback(
    (
      section:
        | "studentData"
        | "academic"
        | "documents"
        | "sportProfile"
        | "health"
        | "guardian",
    ) => {
      if (createSectionTransitionRef.current)
        clearTimeout(createSectionTransitionRef.current);
      if (openCreateSection && openCreateSection !== section) {
        setOpenCreateSection(null);
        createSectionTransitionRef.current = setTimeout(() => {
          setOpenCreateSection(section);
          createSectionTransitionRef.current = null;
        }, 120);
        return;
      }
      setOpenCreateSection(openCreateSection === section ? null : section);
    },
    [openCreateSection, setOpenCreateSection],
  );


  const handleSelectUnit = useCallback(
    (value: string) => {
      setUnit(value);
      setShowUnitPicker(false);
    },
    [setUnit],
  );

  const handleSelectClass = useCallback(
    (value: ClassGroup) => {
      setClassId(value.id);
      setUnit(unitLabel(value.unit));
      setAgeBand(value.ageBand);
      setCustomAgeBand("");
      setShowClassPicker(false);
    },
    [setAgeBand, setClassId, setCustomAgeBand, setUnit, unitLabel],
  );

  const handleSelectGuardianRelation = useCallback(
    (value: string) => {
      setGuardianRelation(value);
      setShowGuardianRelationPicker(false);
    },
    [setGuardianRelation],
  );

  const handleSelectType = useCallback(
    (value: string) => {
      setIsExperimental(value === "experimental");
      setShowTypePicker(false);
    },
    [setIsExperimental],
  );

  const handleToggleEditUnitFilter = useCallback((value: string) => {
    setEditUnitFilters((current) => {
      if (current.includes(value)) {
        return current.filter((item) => item !== value);
      }
      return [...current, value];
    });
  }, []);

  const handleSelectEditClass = useCallback(
    (value: ClassGroup) => {
      const nextUnit = unitLabel(value.unit);
      setClassId(value.id);
      setUnit(nextUnit);
      setEditUnitFilters((current) =>
        current.includes(nextUnit) ? current : [...current, nextUnit],
      );
      setAgeBand(value.ageBand);
      setCustomAgeBand("");
      setShowEditClassPicker(false);
    },
    [setAgeBand, setClassId, setCustomAgeBand, setUnit, unitLabel],
  );

  const handleSelectEditGuardianRelation = useCallback(
    (value: string) => {
      setGuardianRelation(value);
      setShowEditGuardianRelationPicker(false);
    },
    [setGuardianRelation],
  );

  const syncPickerLayouts = useCallback(() => {
    const hasPickerOpen =
      showUnitPicker ||
      showClassPicker ||
      showGuardianRelationPicker ||
      showTypePicker;
    if (!hasPickerOpen) return;
    requestAnimationFrame(() => {
      if (showUnitPicker) {
        unitTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setUnitTriggerLayout({ x, y, width, height });
        });
      }
      if (showClassPicker) {
        classTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setClassTriggerLayout({ x, y, width, height });
        });
      }
      if (showGuardianRelationPicker) {
        guardianRelationTriggerRef.current?.measureInWindow(
          (x, y, width, height) => {
            setGuardianRelationTriggerLayout({ x, y, width, height });
          },
        );
      }
      if (showTypePicker) {
        typeTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setTypeTriggerLayout({ x, y, width, height });
        });
      }
      containerRef.current?.measureInWindow((x, y) => {
        setContainerWindow({ x, y });
      });
    });
  }, [
    showClassPicker,
    showGuardianRelationPicker,
    showUnitPicker,
    showTypePicker,
  ]);

  const syncEditPickerLayouts = useCallback(() => {
    const hasPickerOpen = showEditGuardianRelationPicker;
    if (!hasPickerOpen) return;
    requestAnimationFrame(() => {
      if (showEditGuardianRelationPicker) {
        editGuardianRelationTriggerRef.current?.measureInWindow(
          (x, y, width, height) => {
            setEditGuardianRelationTriggerLayout({ x, y, width, height });
          },
        );
      }
      editModalRef.current?.measureInWindow((x, y) => {
        setEditContainerWindow({ x, y });
      });
    });
  }, [setEditContainerWindow, showEditGuardianRelationPicker]);

  const syncTemplateLayout = useCallback(() => {
    requestAnimationFrame(() => {
      templateTriggerRef.current?.measureInWindow((x, y, width, height) => {
        setTemplateTriggerLayout({ x, y, width, height });
      });
      whatsappContainerRef.current?.measureInWindow((x, y) => {
        setWhatsappContainerWindow({ x, y });
      });
    });
  }, [setTemplateTriggerLayout, setWhatsappContainerWindow]);

  const unitOptions = useMemo(() => {
    const map = new Map<string, string>();
    const upperScore = (value: string) => (value.match(/[A-Z]/g) ?? []).length;
    const preferLabel = (current: string, next: string) => {
      const currentScore = upperScore(current);
      const nextScore = upperScore(next);
      if (nextScore > currentScore) return next;
      if (nextScore < currentScore) return current;
      return next.length > current.length ? next : current;
    };
    classes.forEach((item) => {
      const label = unitLabel(item.unit);
      const key = normalizeUnitKey(label);
      if (!key) return;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, label);
      } else {
        map.set(key, preferLabel(existing, label));
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [classes, unitLabel]);

  const ageBandOptions = useMemo(() => {
    const set = new Set<ClassGroup["ageBand"]>();
    classes.forEach((item) => {
      if (item.ageBand) set.add(item.ageBand);
    });
    const parse = (value: string) => {
      const [startRaw, endRaw] = value.split("-");
      const start = Number(startRaw);
      const end = Number(endRaw);
      return {
        start: Number.isFinite(start) ? start : Number.POSITIVE_INFINITY,
        end: Number.isFinite(end) ? end : Number.POSITIVE_INFINITY,
        label: value,
      };
    };
    return Array.from(set).sort((a, b) => {
      const aParsed = parse(a);
      const bParsed = parse(b);
      if (aParsed.start !== bParsed.start) return aParsed.start - bParsed.start;
      if (aParsed.end !== bParsed.end) return aParsed.end - bParsed.end;
      return aParsed.label.localeCompare(bParsed.label);
    });
  }, [classes]);
  const guardianRelationOptions = useMemo(
    () => ["Pai", "Mãe", "Tia", "Avó", "Irmão", "Irmã", "Outro"],
    [],
  );
  useEffect(() => {
    syncPickerLayouts();
  }, [
    showUnitPicker,
    showClassPicker,
    showGuardianRelationPicker,
    syncPickerLayouts,
  ]);

  useEffect(() => {
    if (showEditModal) syncEditPickerLayouts();
  }, [showEditModal, showEditGuardianRelationPicker, syncEditPickerLayouts]);

  useEffect(() => {
    if (showWhatsAppModal && showTemplateList) {
      syncTemplateLayout();
    }
  }, [showTemplateList, showWhatsAppModal, syncTemplateLayout]);

  useEffect(() => {
    if (!showForm)
      Promise.resolve().then(() => {
        closeAllPickers();
      });
  }, [closeAllPickers, showForm]);
  useEffect(() => {
    if (!showEditModal)
      Promise.resolve().then(() => {
        closeAllEditPickers();
      });
  }, [closeAllEditPickers, showEditModal]);

  useEffect(() => {
    if (!classes.length) return;
    if (!unit) {
      setClassId("");
      return;
    }
    const matching = classes
      .filter((item) => unitLabel(item.unit) === unit)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!matching.length) {
      setClassId("");
      return;
    }
    if (matching.some((item) => item.id === classId)) return;
    // Removido auto-seleção: usuário deve escolher turma manualmente
    // setClassId(matching[0].id);
  }, [classId, classes, setClassId, unit, unitLabel]);

  const pickStudentPhoto = async (source: "camera" | "library" | "remove") => {
    try {
      if (source === "remove") {
        setPhotoUrl(null);
        setPhotoMimeType(null);
        return;
      }
      if (source === "camera") {
        setShowPhotoSheet(false);
        setShowCameraCapture(true);
        return;
      }
      if (Platform.OS !== "web") {
        const permission =
          await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (permission.status !== "granted") {
          Alert.alert(
            "Permissão necessária",
            "Ative a galeria para escolher uma foto.",
          );
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        allowsEditing: true,
        aspect: [1, 1],
        base64: false,
      });
      const asset = result.assets?.[0];
      if (!result.canceled && asset?.uri) {
        setPhotoUrl(asset.uri);
        setPhotoMimeType(asset.mimeType ?? null);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      Alert.alert("Erro", detail);
    } finally {
      setShowPhotoSheet(false);
    }
  };

  const photoStudents = useMemo(() => {
    const ids = new Set(studentProfile || isCadastroTab ? [] : visiblePhotoStudentIds);
    if (studentProfile) ids.add(studentProfile);
    if (editingId) ids.add(editingId);
    if (photoPreview) ids.add(photoPreview.studentId);
    return students.filter((student) => ids.has(student.id));
  }, [students, visiblePhotoStudentIds, studentProfile, isCadastroTab, editingId, photoPreview]);
  const { resolvePhotoUrl: resolveStudentPhotoUrl, isPhotoResolving: isStudentPhotoResolving } =
    useStudentPhotoAccess(photoStudents, activeOrganization?.id);

  const editStudentPhotoDisplayUrl = useMemo(() => {
    const formPhotoUrl = photoUrl?.trim() || null;
    if (!operationalStudent) return formPhotoUrl;

    const storedPhotoUrl = operationalStudent.photoUrl?.trim() || null;
    if (formPhotoUrl !== storedPhotoUrl) return formPhotoUrl;

    return resolveStudentPhotoUrl(operationalStudent);
  }, [operationalStudent, photoUrl, resolveStudentPhotoUrl]);

  const openPhotoPreview = (student: StudentDirectoryRecord) => {
    setPhotoPreview({
      studentId: student.id,
      sourceUrl: student.photoUrl ?? null,
      name: student.name,
    });
  };

  const reportStudentValidation = (
    field: StudentValidationField,
    message: string,
  ) => {
    setStudentFormError("");
    showStudentValidationError(field, message);
    if (editingId) {
      setOpenEditSection(
        field === "ra"
          ? "academic"
          : field === "unitClass"
            ? "links"
            : "studentData",
      );
    } else {
      setOpenCreateSection(field === "ra" ? "academic" : "studentData");
    }
  };

  const onSave = async () => {
    const wasEditing = !!editingId;
    if (wasEditing && !operationalStudent) return false;
    const saveEpoch = editSelectionEpoch.current;
    const isSaveCurrent = () => editSelectionEpoch.current === saveEpoch && editSelectionScope.current === studentScope;
    setStudentDocumentsError({});
    if (!unit || !classId) {
      reportStudentValidation("unitClass", "Selecione a unidade e a turma.");
      return false;
    }
    clearStudentValidationError("unitClass");
    if (!classId || !name.trim()) {
      reportStudentValidation("name", "Informe o nome do aluno.");
      return false;
    }
    clearStudentValidationError("name");
    if (!isOnline) {
      setStudentFormError("Conecte-se ? internet para salvar o aluno.");
      return false;
    }
    setStudentFormError("");
    const resolvedAge = ageNumber
      ? birthDate
        ? calculateAge(birthDate)
        : null
      : null;
    if (resolvedAge === null || Number.isNaN(resolvedAge)) {
      reportStudentValidation("birthDate", "Informe a data de nascimento.");
      return false;
    }
    clearStudentValidationError("birthDate");
    const nowIso = new Date().toISOString();
    const studentId = editingId || createStudentId();
    const resolvedOrganizationId =
      classById.get(classId)?.organizationId ?? activeOrganization?.id ?? "";

    try {
      const raValidation = validateStudentRa(ra);
      if (raValidation) {
        setStudentDocumentsError((prev) => ({ ...prev, ra: raValidation }));
        reportStudentValidation("ra", raValidation);
        return false;
      }
      clearStudentValidationError();
      let resolvedPhotoUrl: string | undefined = photoUrl || undefined;
      const isRemotePhoto = /^https?:\/\//i.test(photoUrl ?? "");

      if (photoUrl && !isRemotePhoto) {
        resolvedPhotoUrl = await uploadStudentPhoto({
          organizationId: resolvedOrganizationId,
          studentId,
          uri: photoUrl,
          contentType: photoMimeType,
        });
      }

      if (!photoUrl && editingId && editSnapshot?.photoUrl) {
        await removeStudentPhotoObject({
          organizationId: resolvedOrganizationId,
          studentId,
        });
      }

      const student: Student = {
        ...(operationalStudent ?? {}),
        id: studentId,
        name: name.trim(),
        organizationId: resolvedOrganizationId,
        photoUrl: resolvedPhotoUrl || undefined,
        classId,
        age: resolvedAge,
        phone: phone.trim(),
        ra: normalizeRaDigits(ra) || null,
        cpfMasked: cpfDisplay.trim() || null,
        rg: rgDocument.trim() || null,
        collegeCourse: collegeCourse.trim() || null,
        loginEmail: loginEmail.trim() ? formatEmail(loginEmail) : "",
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        guardianRelation: guardianRelation.trim(),
        positionPrimary,
        positionSecondary,
        athleteObjective,
        learningStyle,
        isExperimental,
        healthIssue,
        healthIssueNotes: healthIssue ? healthIssueNotes.trim() : "",
        medicationUse,
        medicationNotes: medicationUse ? medicationNotes.trim() : "",
        healthObservations: healthObservations.trim(),
        birthDate: birthDate || "",
        membershipStatus: operationalStudent?.membershipStatus ?? "active",
        financialStatus: operationalStudent?.financialStatus ?? "unknown",
        inactivatedAt: operationalStudent?.inactivatedAt ?? null,
        createdAt: editingCreatedAt ? editingCreatedAt : nowIso,
      };

      if (editingId) {
        await measure("updateStudent", () => updateStudent(student, operationalStudent ?? undefined));
      } else {
        await measure("saveStudent", () => saveStudent(student));
      }
      if (!isSaveCurrent()) return false;
      if (wasEditing) {
        try {
          const refreshed = await getStudentById(student.id, { organizationId: resolvedOrganizationId, allowCached: false });
          if (!isSaveCurrent()) return false;
          if (!refreshed || refreshed.id !== student.id || refreshed.organizationId !== resolvedOrganizationId) throw new Error("Atleta indisponível nesta organização.");
          if (!replaceProfileDetail(refreshed)) return false;
        } catch {
          if (!isSaveCurrent()) return false;
          profileDetail.invalidate("Alterações salvas. Conecte-se à internet para atualizar a ficha.");
        }
      }
      logAction(wasEditing ? "Editar aluno" : "Cadastrar aluno", {
        studentId: student.id,
        classId,
      });

      doResetForm();
      const resetEpoch = editSelectionEpoch.current;
      await reload();
      if (resetEpoch !== editSelectionEpoch.current || editSelectionScope.current !== studentScope) return false;
      showSaveNotice(wasEditing ? "alterações salvas." : "Aluno cadastrado.");
      if (!wasEditing) {
        showSaveToast({
          message: `${name.trim()} foi cadastrado com sucesso.`,
          variant: "success",
          actionLabel: "Ver alunos",
          onAction: () => setStudentsTab("alunos"),
        });
      }
      return true;
    } catch (error) {
      if (!isSaveCurrent()) return false;
      const detail =
        error instanceof Error ? error.message : "Erro ao salvar aluno.";
      if (detail.toLowerCase().includes("cpf")) {
        setStudentDocumentsError({ cpf: detail });
        if (wasEditing) setOpenEditSection("studentData");
      }
      setStudentFormError(detail);
      return false;
    }
  };

  const isFormDirty =
    unit.trim() ||
    classId.trim() ||
    name.trim() ||
    collegeCourse.trim() ||
    photoUrl ||
    birthDate.trim() ||
    phone.trim() ||
    cpfDisplay.trim() ||
    rgDocument.trim() ||
    ra.trim() ||
    loginEmail.trim() ||
    guardianName.trim() ||
    guardianPhone.trim() ||
    guardianRelation.trim() ||
    positionPrimary !== "indefinido" ||
    positionSecondary !== "indefinido" ||
    athleteObjective !== "base" ||
    learningStyle !== "misto" ||
    isExperimental ||
    healthIssue ||
    medicationUse ||
    healthIssueNotes.trim() ||
    medicationNotes.trim() ||
    healthObservations.trim() ||
    editingId;

  const canSaveStudent = true;

  const isEditDirty = useMemo(() => {
    if (!editingId || !editSnapshot) return false;
    return (
      editSnapshot.unit !== unit ||
      editSnapshot.ageBand !== ageBand ||
      editSnapshot.customAgeBand !== customAgeBand ||
      editSnapshot.classId !== classId ||
      editSnapshot.name !== name ||
      editSnapshot.collegeCourse !== collegeCourse ||
      editSnapshot.photoUrl !== photoUrl ||
      editSnapshot.birthDate !== birthDate ||
      editSnapshot.phone !== phone ||
      editSnapshot.cpfDisplay !== cpfDisplay ||
      editSnapshot.rgDocument !== rgDocument ||
      editSnapshot.ra !== ra ||
      editSnapshot.loginEmail !== loginEmail ||
      editSnapshot.guardianName !== guardianName ||
      editSnapshot.guardianPhone !== guardianPhone ||
      editSnapshot.guardianRelation !== guardianRelation ||
      editSnapshot.positionPrimary !== positionPrimary ||
      editSnapshot.positionSecondary !== positionSecondary ||
      editSnapshot.athleteObjective !== athleteObjective ||
      editSnapshot.learningStyle !== learningStyle ||
      editSnapshot.isExperimental !== isExperimental ||
      editSnapshot.healthIssue !== healthIssue ||
      editSnapshot.healthIssueNotes !== healthIssueNotes ||
      editSnapshot.medicationUse !== medicationUse ||
      editSnapshot.medicationNotes !== medicationNotes ||
      editSnapshot.healthObservations !== healthObservations
    );
  }, [
    ageBand,
    birthDate,
    classId,
    cpfDisplay,
    customAgeBand,
    collegeCourse,
    athleteObjective,
    editSnapshot,
    editingId,
    guardianName,
    guardianPhone,
    guardianRelation,
    healthIssue,
    healthIssueNotes,
    medicationUse,
    medicationNotes,
    rgDocument,
    learningStyle,
    isExperimental,
    healthObservations,
    loginEmail,
    name,
    positionPrimary,
    positionSecondary,
    photoUrl,
    phone,
    ra,
    unit,
  ]);

  // Wrappers que combinam reset do Formulário (hook) com efeitos de UI locais
  const doResetForm = useCallback(() => {
    editSelectionEpoch.current++;
    setOperationalStatusSaving(false);
    closeAllPickers();
    setShowForm(false);
    clearStudentValidationError();
    resetForm();
    setEditingStudentFull(null);
  }, [clearStudentValidationError, closeAllPickers, resetForm, setShowForm]);

  const requestSwitchStudentsTab = (nextTab: StudentsTab) => {
    if (nextTab === studentsTab) return;
    if (studentsTab === "cadastro" && isFormDirty) {
      setPendingStudentsTab(nextTab);
      setShowStudentsTabConfirm(true);
      return;
    }
    if (studentsTab === "cadastro" && !isFormDirty) {
      doResetForm();
      resetPreRegistrationForm();
    }
    if (nextTab === "cadastro") {
      setShowForm(true);
    }
    setStudentsTab(nextTab);
  };

  const showSaveNotice = (message: string) => {
    setSaveNotice(message);
    if (saveNoticeTimer.current) {
      clearTimeout(saveNoticeTimer.current);
    }
    saveNoticeAnim.setValue(0);
    Animated.timing(saveNoticeAnim, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
    saveNoticeTimer.current = setTimeout(() => {
      Animated.timing(saveNoticeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(() => {
        setSaveNotice("");
        saveNoticeTimer.current = null;
      });
    }, 2200);
  };

  const showWhatsAppNotice = useCallback(
    (message: string) => {
      setWhatsappNotice(message);
      if (whatsappNoticeTimer.current) {
        clearTimeout(whatsappNoticeTimer.current);
      }
      whatsappNoticeTimer.current = setTimeout(() => {
        setWhatsappNotice("");
        whatsappNoticeTimer.current = null;
      }, 2200);
    },
    [setWhatsappNotice],
  );

  const editingProfileInline = Boolean(studentProfile && showEditModal && operationalStudent?.id === studentProfile);
  const pendingProfileNavigation = useRef<(() => void) | null>(null);
  const queueProfileNavigation = useCallback((navigate: () => void) => {
    if (editSaving) return;
    pendingProfileNavigation.current = navigate;
    setShowEditCloseConfirm(true);
  }, [editSaving, setShowEditCloseConfirm]);
  const protectProfileDraft = isFocused && editingProfileInline && (isEditDirty || editSaving);
  usePreventRemove(protectProfileDraft, ({ data }) => queueProfileNavigation(() => navigation.dispatch(data.action)));
  useEffect(() => {
    if (!protectProfileDraft) return;
    const releaseApp = registerPendingEditsNavigation(queueProfileNavigation);
    const releaseBrowser = registerBrowserPendingEdits(queueProfileNavigation);
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    if (Platform.OS === "web") window.addEventListener("beforeunload", beforeUnload);
    return () => {
      releaseApp();
      releaseBrowser();
      if (Platform.OS === "web") window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [protectProfileDraft, queueProfileNavigation]);
  const closeEditModal = () => {
    pendingProfileNavigation.current = null;
    setShowEditModal(false);
    setShowEditCloseConfirm(false);
    setEditUnitFilters([]);
    closeAllEditPickers();
    doResetForm();
  };

  const requestCloseEditModal = () => {
    if (editSaving) return;
    if (isEditDirty) {
      setShowEditCloseConfirm(true);
      return;
    }
    closeEditModal();
  };

  const openOperationalStudentFinance = () => {
    if (!operationalStudent || !canManageFinancialStatus) return;
    const targetStudent = operationalStudent;
    void (async () => {
      if (isEditDirty) {
        const confirmed = await confirmDialog({
          title: "Abrir financeiro?",
          message: "As alterações não salvas deste cadastro serão descartadas.",
          confirmLabel: "Continuar",
          cancelLabel: "Cancelar",
          tone: "default",
          onConfirm: () => undefined,
        });
        if (!confirmed) return;
      }
      closeEditModal();
      router.push({
        pathname: "/coord/finance",
        params: {
          section: "charges",
          studentId: targetStudent.id,
          studentName: targetStudent.name,
        },
      });
    })();
  };

  const handleRevealEditingCpf = useCallback(async () => {
    if (!editingId || !canRevealCpf) return;
    if (cpfRevealUnavailable) return;
    setStudentDocumentsError((prev) => ({ ...prev, cpf: undefined }));
    if (isCpfVisible) {
      setCpfDisplay(cpfMaskedOriginal);
      setIsCpfVisible(false);
      return;
    }
    if (cpfRevealedValue) {
      setCpfDisplay(cpfRevealedValue);
      setIsCpfVisible(true);
      return;
    }
    setRevealCpfBusy(true);
    try {
      const cpf = await revealStudentCpf(editingId, {
        reason: "edicao_aluno",
        legalBasis: "consentimento_app",
      });
      setCpfRevealedValue(cpf);
      setCpfDisplay(cpf);
      setIsCpfVisible(true);
    } catch (error) {
      const detail =
        error instanceof Error
          ? error.message
          : "não foi possível revelar o CPF.";
      if (detail.toLowerCase().includes("indisponivel")) {
        setCpfRevealUnavailable(true);
      }
      setStudentDocumentsError((prev) => ({ ...prev, cpf: detail }));
      Alert.alert("CPF", detail);
    } finally {
      setRevealCpfBusy(false);
    }
  }, [
    canRevealCpf,
    cpfMaskedOriginal,
    cpfRevealUnavailable,
    cpfRevealedValue,
    editingId,
    isCpfVisible,
    setCpfDisplay,
    setCpfRevealUnavailable,
    setCpfRevealedValue,
    setIsCpfVisible,
    setRevealCpfBusy,
    setStudentDocumentsError,
  ]);

  const selectedClassName = useMemo(
    () => classById.get(classId)?.name ?? "",
    [classById, classId],
  );
  const existingStudentProbeKey = useMemo(
    () =>
      `${normalizeStudentLookupName(debouncedExistingStudentName)}::${String(
        birthDate ?? "",
      ).trim()}`,
    [birthDate, debouncedExistingStudentName],
  );
  const existingStudentMatches = useMemo(() => {
    if (editingId) return [];
    if (!showForm || studentsTab !== "cadastro") return [];
    if (!debouncedExistingStudentName.trim()) return [];
    if (dismissedExistingStudentProbe === existingStudentProbeKey) return [];

    return findPossibleExistingStudents({
      name: debouncedExistingStudentName,
      birthDate,
      currentClassId: classId,
      editingStudentId: editingId,
      students,
      classesById: classById,
    });
  }, [
    birthDate,
    classById,
    classId,
    debouncedExistingStudentName,
    dismissedExistingStudentProbe,
    editingId,
    existingStudentProbeKey,
    showForm,
    students,
    studentsTab,
  ]);
  const reviewExistingStudents = useCallback(() => {
    const focusName = existingStudentMatches[0]?.studentName ?? name.trim();
    setStudentsTab("alunos");
    setStudentsSearch(focusName);
    setShowForm(true);
  }, [existingStudentMatches, name, setStudentsTab, setStudentsSearch, setShowForm]);
  const selectedClassLabel = useMemo(() => {
    const cls = classById.get(classId) ?? null;
    if (!cls) return "";
    const genderLabel =
      cls.gender === "masculino"
        ? "Masculino"
        : cls.gender === "feminino"
          ? "Feminino"
          : "Misto";
    return `${cls.name} (${genderLabel})`;
  }, [classById, classId]);
  useEffect(() => {
    if (!birthDate) {
      setAgeNumber(null);
      return;
    }
    setAgeNumber(calculateAge(birthDate));
  }, [birthDate, setAgeNumber]);

  const { onEdit: onEditForm } = useOnEditStudent({
    ageBandOptions,
    athleteLearningStyleOptions,
    athleteObjectiveOptions,
    athletePositionOptions,
    classById,
    closeAllPickers,
    unitLabel,
    calculateAge,
    setShowForm,
    setStudentFormError,
    setStudentDocumentsError,
    setShowEditModal,
    setEditUnitFilters,
    setUnit,
    setAgeBand,
    setCustomAgeBand,
    setClassId,
    setEditingId,
    setEditingCreatedAt,
    setName,
    setCollegeCourse,
    setPhotoUrl,
    setPhotoMimeType,
    setEditSnapshot,
    setBirthDate,
    setAgeNumber,
    setPhone,
    setCpfDisplay,
    setCpfMaskedOriginal,
    setCpfRevealedValue,
    setIsCpfVisible,
    setCpfRevealUnavailable,
    setRgDocument,
    setRa,
    setLoginEmail,
    setGuardianName,
    setGuardianPhone,
    setGuardianRelation,
    setPositionPrimary,
    setPositionSecondary,
    setAthleteObjective,
    setLearningStyle,
    setIsExperimental,
    setHealthIssue,
    setHealthIssueNotes,
    setMedicationUse,
    setMedicationNotes,
    setHealthObservations,
    setOpenEditSection,
  });

  const onEdit = useCallback((student: Student) => {
    if (!isFocused || student.organizationId !== activeOrganization?.id || !students.some(row => row.id === student.id && row.organizationId === student.organizationId)) return false;
    const currentIdentity = getSessionIdentity();
    if (currentIdentity.userId !== studentIdentity.userId || currentIdentity.generation !== studentIdentity.generation) return false;
    editSelectionEpoch.current++;
    setEditingStudentFull({ scope: studentScope, student });
    onEditForm(student);
    return true;
  }, [isFocused, activeOrganization?.id, students, studentIdentity.userId, studentIdentity.generation, studentScope, onEditForm]);

  const consumedEditRequest = useRef("");
  useEffect(() => {
    if (editProfile !== "1") {
      consumedEditRequest.current = "";
      return;
    }
    const target = profileDetail.student;
    if (!target || target.id !== studentProfile || directoryReadScope !== studentScope || !isFocused) return;
    const request = JSON.stringify([studentScope, target.id]);
    if (consumedEditRequest.current === request || !onEdit(target)) return;
    consumedEditRequest.current = request;
    router.setParams({ editProfile: "" });
  }, [editProfile, profileDetail.student, studentProfile, directoryReadScope, studentScope, isFocused, onEdit, router]);



  const formatPhone = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 11);
    if (digits.length <= 2) return digits;
    if (digits.length <= 7) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    }
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  };

  const formatEmail = (value: string) => value.trim().toLowerCase();

  const { buildStudentMessage } = useBuildStudentMessage({
    coachName,
    groupInviteLinks,
    unitLabel,
  });

  const openStudentWhatsApp = useCallback(
    (student: StudentDirectoryRecord) => {
      const contact = getContactPhone(student);
      if (contact.status === "missing") {
        Alert.alert(
          "Sem telefone",
          "Adicione o telefone do aluno ou Responsável para usar o WhatsApp.",
        );
        return;
      }
      if (contact.status === "invalid") {
        Alert.alert("Telefone inválido", "Informe um telefone com DDD.");
        return;
      }
      const cls = classById.get(student.classId) ?? null;
      const hasReminder =
        !!cls?.daysOfWeek?.length && Boolean((cls?.startTime ?? "").trim());
      const suggested: WhatsAppTemplateId = hasReminder
        ? "class_reminder"
        : "quick_notice";
      const fields: Record<string, string> = {};
      setSelectedTemplateId(suggested);
      setSelectedTemplateLabel(WHATSAPP_TEMPLATES[suggested].title);
      setCustomFields(fields);
      setSelectedContactType(
        contact.source === "student" ? "student" : "guardian",
      );
      setCustomStudentMessage(
        buildStudentMessage(student, cls, suggested, fields),
      );
      setSelectedStudentId(student.id);
      setShowWhatsAppModal(true);
    },
    [
      buildStudentMessage,
      classById,
      setCustomFields,
      setCustomStudentMessage,
      setSelectedContactType,
      setSelectedStudentId,
      setSelectedTemplateId,
      setSelectedTemplateLabel,
      setShowWhatsAppModal,
    ],
  );

  const closeWhatsAppModal = useCallback(() => {
    setShowWhatsAppModal(false);
    setSelectedStudentId(null);
    setSelectedTemplateId(null);
    setSelectedTemplateLabel(null);
    setCustomFields({});
    setCustomStudentMessage("");
    setSelectedContactType("guardian");
    setShowTemplateList(false);
    setStudentInviteBusy(false);
    setWhatsappNotice("");
    setShowRevokeConfirm(false);
    if (whatsappNoticeTimer.current) {
      clearTimeout(whatsappNoticeTimer.current);
      whatsappNoticeTimer.current = null;
    }
  }, [
    setCustomFields,
    setCustomStudentMessage,
    setSelectedContactType,
    setSelectedStudentId,
    setSelectedTemplateId,
    setSelectedTemplateLabel,
    setShowRevokeConfirm,
    setShowTemplateList,
    setShowWhatsAppModal,
    setWhatsappNotice,
  ]);

  const { applyStudentInviteTemplate } =
    useStudentInvites({
      classes,
      studentInviteBusy,
      pendingStudentInviteBusyId,
      buildStudentMessage,
      showWhatsAppNotice,
      reload,
      setStudentInviteBusy,
      setSelectedTemplateId,
      setSelectedTemplateLabel,
      setCustomFields,
      setCustomStudentMessage,
      setPendingStudentInviteBusyId,
    });

  const formatName = (value: string) => {
    const particles = new Set(["da", "de", "do", "das", "dos", "e"]);
    const hasTrailingSpace = /\s$/.test(value);
    const words = value.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const formatted = words
      .map((word, index) => {
        const lower = word.toLowerCase();
        if (index > 0 && particles.has(lower)) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(" ");
    return hasTrailingSpace ? formatted + " " : formatted;
  };

  const classOptions = useMemo(() => {
    if (!classes.length) return [];
    if (unit) {
      return sortClassesBySchedule(
        classes.filter((item) => unitLabel(item.unit) === unit),
      );
    }
    return sortClassesBySchedule(classes);
  }, [classes, unit, unitLabel]);
  const editClassOptions = useMemo(() => {
    if (!classes.length) return [];
    if (!editUnitFilters.length) return sortClassesBySchedule(classes);
    const selectedUnits = new Set(editUnitFilters);
    return sortClassesBySchedule(
      classes.filter((item) => selectedUnits.has(unitLabel(item.unit))),
    );
  }, [classes, editUnitFilters, unitLabel]);
  const selectedClassModality = useMemo(
    () => classById.get(classId)?.modality ?? null,
    [classById, classId],
  );
  const classModalities = useMemo(
    () => Array.from(new Set(classOptions.map((item) => item.modality))),
    [classOptions],
  );
  const filteredClassOptions = useMemo(
    () =>
      classModalityFilter === "all"
        ? classOptions
        : classOptions.filter((item) => item.modality === classModalityFilter),
    [classModalityFilter, classOptions],
  );

  useEffect(() => {
    if (!showClassPicker) return;
    Promise.resolve().then(() => {
      setClassModalityFilter(selectedClassModality ?? "all");
    });
  }, [selectedClassModality, showClassPicker]);

  useEffect(() => {
    if (!showClassPicker) return;
    if (classModalityFilter === "all") return;
    if (!classModalities.includes(classModalityFilter)) {
      Promise.resolve().then(() => {
        setClassModalityFilter(selectedClassModality ?? "all");
      });
    }
  }, [
    classModalities,
    classModalityFilter,
    selectedClassModality,
    showClassPicker,
  ]);

  const today = useMemo(() => new Date(), []);
  const studentsUnitOptions = useMemo(
    () => ["Todas", ...unitOptions],
    [unitOptions],
  );
  const studentsFiltered = useMemo(() => {
    return filterStudentsForList({
      students,
      classById,
      unitFilter: studentsUnitFilter,
      unitLabel,
      query: debouncedStudentsSearch,
    });
  }, [
    studentsUnitFilter,
    classById,
    students,
    unitLabel,
    debouncedStudentsSearch,
  ]);
  const hasActiveStudentsSearch = hasActiveStudentSearch(
    debouncedStudentsSearch,
  );
  const studentsByClassId = useMemo(() => {
    return groupStudentsByClassId(studentsFiltered);
  }, [studentsFiltered]);
  const toggleUnitExpanded = useCallback(
    (unitName: string) => {
      setExpandedUnits((prev) => ({
        ...prev,
        [unitName]: !prev[unitName],
      }));
    },
    [setExpandedUnits],
  );
  const toggleClassExpanded = useCallback(
    (classIdValue: string) => {
      setExpandedClasses((prev) => ({
        ...prev,
        [classIdValue]: !prev[classIdValue],
      }));
    },
    [setExpandedClasses],
  );
  const studentsGrouped = useMemo(() => {
    return buildStudentListGroups({
      classes,
      classById,
      studentsByClassId,
      unitFilter: studentsUnitFilter,
      unitLabel,
      hasActiveSearch: hasActiveStudentsSearch,
      fallbackPalette: {
        bg: colors.primaryBg,
        text: colors.primaryText,
      },
      resolveClassPalette: (cls, unitName) =>
        getClassPalette(cls.colorKey, colors, unitName),
      resolveUnitPalette: (unitName) => getUnitPalette(unitName, colors),
      formatClassScheduleLabel,
    });
  }, [
    classById,
    classes,
    colors,
    hasActiveStudentsSearch,
    studentsByClassId,
    studentsUnitFilter,
    unitLabel,
  ]);
  const birthdayTodayAll = useMemo(() => {
    return students.filter((student) =>
      isStudentBirthdayToday(student.birthDate, today),
    );
  }, [students, today]);
  const birthdayStudentIds = useMemo(
    () => new Set(birthdayTodayAll.map((student) => student.id)),
    [birthdayTodayAll],
  );
  if ((studentsTab as string) === "experimentais") setStudentsTab("cadastro");

  useEffect(() => {
    return () => {
      if (saveNoticeTimer.current) {
        clearTimeout(saveNoticeTimer.current);
      }
    };
  }, []);

  const goBackFromStudents = useCallback(() => {
    navigateBackOrReplace({
      router,
      fallback: scopedRoutes.home,
    });
  }, [router, scopedRoutes.home]);

  const profile = profileTarget && profileDetail.student ? { ...profileTarget, student: profileDetail.student } : null;
  const closeProfile = () => {
    if (fromClass && activeOrganization?.id && classById.get(fromClass)?.organizationId === activeOrganization.id) {
      navigateBackOrReplace({ router, fallback: { pathname: "/class/[id]/students", params: { id: fromClass } } });
      return;
    }
    router.setParams({ studentProfile: "", editProfile: "", fromClass: "" });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {studentProfile && !editingProfileInline ? profile ? (
          <StudentProfilePage
            key={`${activeOrganization?.id}:${profile.student.id}`}
            student={profile.student}
            classGroup={profile.classGroup}
            visibleClasses={classes}
            organizationName={activeOrganization?.name ?? ""}
            organizationId={activeOrganization?.id ?? ""}
            canViewFinance={canManageFinancialStatus}
            showParticipations={!showEditModal && !permissionsLoading && ((activeOrganization?.role_level ?? 0) >= 50 || memberPermissions.students === true)}
            photoUri={resolveStudentPhotoUrl(profile.student)}
            onBack={closeProfile}
            onEdit={() => onEdit(profile.student)}
            onEditPhoto={() => { onEdit(profile.student); setShowPhotoSheet(true); }}
            onMessage={() => openStudentWhatsApp(profile.student)}
            onManageClass={() => { onEdit(profile.student); setOpenEditSection("links"); }}
            onOpenFinance={scopedRoutes.scope === "coord" ? () => router.push({ pathname: "/coord/finance", params: { section: "charges", studentId: profile.student.id, studentName: profile.student.name } }) : undefined}
          />
        ) : (
          <View style={{ flex: 1, padding: 16, gap: 12 }}>
            <PageBreadcrumbHeader title="Perfil" context="Atletas" onBack={closeProfile} />
            <Text style={{ color: colors.muted }}>{loading || profileDetail.loading ? "Carregando perfil..." : profileDetail.error || "Atleta indisponível nesta organização."}</Text>
            {profileTarget && profileDetail.error ? <Button label="Tentar novamente" onPress={profileDetail.retry} /> : null}
          </View>
        ) : null}
        <View
          ref={containerRef}
          style={{ flex: 1, position: "relative", overflow: "visible", display: studentProfile ? "none" : "flex" }}
        >
          <ScreenPageHeader
            title={scopedRoutes.scope === "coord" ? "Atletas" : "Alunos"}
            onBack={goBackFromStudents}
            right={
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <StudentsExportSyncMenu
                  colors={colors}
                  compact={windowWidth < 1040}
                  disabled={!activeOrganization?.id}
                  exportBusy={studentsExportBusy}
                  onExportPress={() => {
                    void handleExportStudents();
                  }}
                  onImportPress={() => setShowStudentsImportModal(true)}
                  onSyncFormsPress={() => setShowStudentsFormsSyncModal(true)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    scopedRoutes.scope === "coord"
                      ? "Adicionar atleta"
                      : "Adicionar aluno"
                  }
                  onPress={() => requestSwitchStudentsTab("cadastro")}
                  style={{
                    height: 40,
                    paddingHorizontal: windowWidth < 1040 ? 11 : 13,
                    borderRadius: 12,
                    backgroundColor: colors.primaryBg,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <GoAtletaIcon
                    name="add"
                    size={16}
                    color={colors.primaryText}
                  />
                  {windowWidth >= 1040 ? (
                    <Text
                      style={{
                        color: colors.primaryText,
                        fontSize: 12,
                        fontWeight: "900",
                      }}
                    >
                      {scopedRoutes.scope === "coord"
                        ? "Adicionar atleta"
                        : "Adicionar aluno"}
                    </Text>
                  ) : null}
                </Pressable>
              </View>
            }
            contentStyle={{ paddingBottom: 8 }}
          />

          <ConfirmCloseOverlay
            visible={showStudentsTabConfirm}
            onCancel={() => {
              setShowStudentsTabConfirm(false);
              setPendingStudentsTab(null);
            }}
            onConfirm={() => {
              setShowStudentsTabConfirm(false);
              doResetForm();
              resetPreRegistrationForm();
              setStudentsTab(pendingStudentsTab ?? "alunos");
              setPendingStudentsTab(null);
            }}
          />

          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            scrollEnabled={windowWidth < 1040}
            contentContainerStyle={{
              ...(windowWidth >= 1040
                ? {
                    height: "100%",
                    maxHeight: "100%",
                    minHeight: 0,
                    overflow: "hidden" as const,
                  }
                : { flexGrow: 0 }),
              paddingBottom: isCadastroTab
                ? Math.max(insets.bottom + 104, 120)
                : windowWidth >= 1040
                  ? 0
                  : 24,
              gap: 16,
              paddingHorizontal: 16,
              paddingTop: 12,
            }}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={closeAllPickers}
            refreshControl={
              <AppRefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true);
                  try {
                    await reload();
                  } finally {
                    setRefreshing(false);
                  }
                }}
                tintColor={colors.text}
                colors={[colors.text]}
              />
            }
          >
            {isCadastroTab && (
              <ModalSheet
                visible={isCadastroTab}
                onClose={() => requestSwitchStudentsTab("alunos")}
                position={windowWidth < 720 ? "center" : "right"}
                slideOffset={560}
                containerPadding={windowWidth < 720 ? 8 : 0}
                backdropOpacity={0.7}
                cardStyle={{
                  width: windowWidth < 720 ? "100%" : "42%",
                  minWidth: windowWidth < 720 ? 0 : 480,
                  maxWidth: 560,
                  height: windowWidth < 720 ? "90%" : "100%",
                  maxHeight: windowWidth < 720 ? "90%" : "100%",
                  alignSelf: windowWidth < 720 ? "center" : "flex-end",
                  marginBottom: 0,
                  borderRadius: windowWidth < 720 ? 18 : 0,
                  padding: 0,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    paddingHorizontal: windowWidth < 720 ? 14 : 20,
                    paddingVertical: windowWidth < 720 ? 10 : 16,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: compactUiMetrics.titleFontSize,
                      fontWeight: "900",
                    }}
                  >
                    {editingId
                      ? scopedRoutes.scope === "coord"
                        ? "Editar atleta"
                        : "Editar aluno"
                      : scopedRoutes.scope === "coord"
                        ? "Adicionar atleta"
                        : "Adicionar aluno"}
                  </Text>
                  <Pressable
                    onPress={() => requestSwitchStudentsTab("alunos")}
                    style={{
                      width: 38,
                      height: 38,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 19,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <GoAtletaIcon name="close" size={19} color={colors.text} />
                  </Pressable>
                </View>
                <ScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={{
                    padding: 12,
                    paddingBottom: windowWidth < 720 ? 20 : 28,
                  }}
                  keyboardShouldPersistTaps="handled"
                  automaticallyAdjustKeyboardInsets
                >
                  <Suspense
                    fallback={
                      <View style={{ gap: 12 }}>
                        <ShimmerBlock
                          style={{ height: 120, borderRadius: 16 }}
                        />
                        <ShimmerBlock
                          style={{ height: 220, borderRadius: 16 }}
                        />
                      </View>
                    }
                  >
                    <StudentRegistrationTab
                      colors={colors}
                      selectFieldStyle={selectFieldStyle}
                      photoUrl={photoUrl}
                      setShowPhotoSheet={setShowPhotoSheet}
                      isExperimental={isExperimental}
                      showTypePicker={showTypePicker}
                      typeTriggerRef={typeTriggerRef}
                      toggleFormPicker={toggleFormPicker}
                      openCreateSection={openCreateSection}
                      toggleCreateSection={toggleCreateSection}
                      createStudentDataAnim={createStudentDataAnim}
                      createAcademicAnim={createAcademicAnim}
                      createDocumentsAnim={createDocumentsAnim}
                      createSportAnim={createSportAnim}
                      createHealthAnim={createHealthAnim}
                      createGuardianAnim={createGuardianAnim}
                      name={name}
                      setName={setName}
                      formatName={formatName}
                      unit={unit}
                      showUnitPicker={showUnitPicker}
                      unitTriggerRef={unitTriggerRef}
                      selectedClassName={selectedClassName}
                      showClassPicker={showClassPicker}
                      classTriggerRef={classTriggerRef}
                      studentFormError={studentFormError}
                      validationIssue={studentValidationIssue}
                      onClearValidation={clearStudentValidationError}
                      existingStudentMatches={existingStudentMatches}
                      onReviewExistingStudents={reviewExistingStudents}
                      onDismissExistingStudentWarning={() =>
                        setDismissedExistingStudentProbe(
                          existingStudentProbeKey,
                        )
                      }
                      birthDate={birthDate}
                      setBirthDate={setBirthDate}
                      setShowCalendar={setShowCalendar}
                      ageNumber={ageNumber}
                      phone={phone}
                      setPhone={setPhone}
                      formatPhone={formatPhone}
                      ra={ra}
                      setRa={setRa}
                      collegeCourse={collegeCourse}
                      setCollegeCourse={setCollegeCourse}
                      setStudentDocumentsError={setStudentDocumentsError}
                      cpfDisplay={cpfDisplay}
                      setCpfDisplay={setCpfDisplay}
                      setIsCpfVisible={setIsCpfVisible}
                      setCpfRevealedValue={setCpfRevealedValue}
                      setCpfRevealUnavailable={setCpfRevealUnavailable}
                      rgDocument={rgDocument}
                      setRgDocument={setRgDocument}
                      editingId={editingId}
                      canRevealCpf={canRevealCpf}
                      isCpfVisible={isCpfVisible}
                      revealCpfBusy={revealCpfBusy}
                      handleRevealEditingCpf={handleRevealEditingCpf}
                      studentDocumentsError={studentDocumentsError}
                      loginEmail={loginEmail}
                      setLoginEmail={setLoginEmail}
                      formatEmail={formatEmail}
                      positionPrimary={positionPrimary}
                      setPositionPrimary={setPositionPrimary}
                      positionSecondary={positionSecondary}
                      setPositionSecondary={setPositionSecondary}
                      athleteObjective={athleteObjective}
                      setAthleteObjective={setAthleteObjective}
                      learningStyle={learningStyle}
                      setLearningStyle={setLearningStyle}
                      healthIssue={healthIssue}
                      setHealthIssue={setHealthIssue}
                      healthIssueNotes={healthIssueNotes}
                      setHealthIssueNotes={setHealthIssueNotes}
                      medicationUse={medicationUse}
                      setMedicationUse={setMedicationUse}
                      medicationNotes={medicationNotes}
                      setMedicationNotes={setMedicationNotes}
                      healthObservations={healthObservations}
                      setHealthObservations={setHealthObservations}
                      guardianName={guardianName}
                      setGuardianName={setGuardianName}
                      guardianPhone={guardianPhone}
                      setGuardianPhone={setGuardianPhone}
                      guardianRelation={guardianRelation}
                      showGuardianRelationPicker={showGuardianRelationPicker}
                      guardianRelationTriggerRef={guardianRelationTriggerRef}
                      canSaveStudent={canSaveStudent}
                      onSave={onSave}
                      showInlineSaveButton={false}
                      continuousMode
                      isFormDirty={isFormDirty}
                      doResetForm={doResetForm}
                      confirmDialog={confirmDialog}
                    />
                  </Suspense>
                </ScrollView>
                <View
                  style={{
                    padding: windowWidth < 720 ? 10 : 16,
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    gap: 12,
                  }}
                >
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Pressable
                      onPress={() => requestSwitchStudentsTab("alunos")}
                      style={{
                        minHeight: 42,
                        paddingHorizontal: 18,
                        borderRadius: 11,
                        borderWidth: 1,
                        borderColor: colors.border,
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ color: colors.text, fontWeight: "800" }}>
                        Cancelar
                      </Text>
                    </Pressable>
                    <Button
                      label={
                        editingId
                          ? "Salvar alterações"
                          : scopedRoutes.scope === "coord"
                            ? "Salvar atleta"
                            : "Salvar aluno"
                      }
                      onPress={onSave}
                      disabled={!canSaveStudent}
                    />
                  </View>
                </View>
              </ModalSheet>
            )}

            <StudentsListTab
              studentsUnitOptions={studentsUnitOptions}
              studentsUnitFilter={studentsUnitFilter}
              setStudentsUnitFilter={setStudentsUnitFilter}
              studentsSearch={studentsSearch}
              setStudentsSearch={setStudentsSearch}
              students={directoryReadScope === studentScope ? students : []}
              studentsFiltered={studentsFiltered}
              studentsGrouped={studentsGrouped}
              classById={classById}
              unitLabel={unitLabel}
              expandedUnits={expandedUnits}
              expandedClasses={expandedClasses}
              toggleUnitExpanded={toggleUnitExpanded}
              toggleClassExpanded={toggleClassExpanded}
              onStudentPress={(student) => router.setParams({ studentProfile: student.id })}
              onPhotoPress={openPhotoPreview}
              resolveStudentPhotoUrl={resolveStudentPhotoUrl}
              onVisiblePhotoStudentsChange={onVisiblePhotoStudentsChange}
              onStudentWhatsApp={openStudentWhatsApp}
              birthdayStudentIds={birthdayStudentIds}
              loading={loading || directoryReadScope !== studentScope}
              loadError={directoryError}
              onRetry={() => setDirectoryLoadAttempt((value) => value + 1)}
              canViewFinancialStatus={canManageFinancialStatus}
              organizationId={activeOrganization?.id ?? null}
              canManageFamilyAccess={scopedRoutes.scope === "coord"}
            />
          </ScrollView>

          {false ? (
            <View
              style={{
                ...(Platform.OS === "web"
                  ? ({
                      position: "fixed",
                      left: 12,
                      right: 12,
                      bottom: Math.max(insets.bottom + 10, 14),
                    } as any)
                  : {
                      position: "absolute" as const,
                      left: 12,
                      right: 12,
                      bottom: Math.max(insets.bottom + 10, 14),
                    }),
                zIndex: 3150,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor:
                  Platform.OS === "web"
                    ? mode === "dark"
                      ? "rgba(17, 27, 48, 0.94)"
                      : "rgba(255,255,255,0.94)"
                    : colors.card,
                padding: 12,
                ...(Platform.OS === "web"
                  ? {
                      backdropFilter: "blur(18px) saturate(165%)",
                      WebkitBackdropFilter: "blur(18px) saturate(165%)",
                      backgroundImage:
                        mode === "dark"
                          ? "linear-gradient(180deg, rgba(24,34,55,0.98) 0%, rgba(13,21,37,0.94) 100%)"
                          : "linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(248,250,252,0.92) 100%)",
                    }
                  : {}),
                ...shadow.elevated,
              }}
            >
              <Button
                label={
                  editingId
                    ? "Salvar alterações"
                    : scopedRoutes.scope === "coord"
                      ? "Adicionar atleta"
                      : "Adicionar aluno"
                }
                onPress={onSave}
                disabled={!canSaveStudent}
              />
            </View>
          ) : null}

          <StudentsFormsSyncModal
            visible={showStudentsFormsSyncModal}
            organizationId={activeOrganization?.id ?? null}
            classes={classes}
            classesRoute={scopedRoutes.classes}
            onClose={() => setShowStudentsFormsSyncModal(false)}
            onImportApplied={() => {
              void reload();
            }}
          />

          <StudentsImportModal
            visible={showStudentsImportModal}
            organizationId={activeOrganization?.id ?? null}
            classes={classes}
            onClose={() => setShowStudentsImportModal(false)}
            onImportApplied={() => {
              void reload();
            }}
          />

          <StudentsAnchoredDropdown
            visible={showUnitPickerContent}
            layout={unitTriggerLayout}
            container={containerWindow}
            animationStyle={unitPickerAnimStyle}
            zIndex={320}
            maxHeight={220}
            nestedScrollEnabled
            onRequestClose={closeAllPickers}
            interactiveRefs={[unitTriggerRef]}
            scrollContentStyle={{ padding: 8, gap: 6 }}
          >
            {unitOptions.length ? (
              unitOptions.map((item, index) => (
                <StudentSelectOption
                  key={item}
                  label={item}
                  value={item}
                  active={item === unit}
                  onSelect={handleSelectUnit}
                  isFirst={index === 0}
                />
              ))
            ) : (
              <Text style={emptyDropdownTextStyle}>
                Nenhuma unidade cadastrada.
              </Text>
            )}
          </StudentsAnchoredDropdown>

          <StudentsAnchoredDropdown
            visible={showClassPickerContent}
            layout={classTriggerLayout}
            container={containerWindow}
            animationStyle={classPickerAnimStyle}
            zIndex={320}
            maxHeight={240}
            nestedScrollEnabled
            onRequestClose={closeAllPickers}
            interactiveRefs={[classTriggerRef]}
            scrollContentStyle={{ padding: 8, gap: 6 }}
          >
            <StudentClassDropdownPanel
              colors={colors}
              classOptions={classOptions}
              filteredClassOptions={filteredClassOptions}
              classModalities={classModalities}
              selectedClassId={classId}
              modalityFilter={classModalityFilter}
              onModalityFilterChange={setClassModalityFilter}
              onSelectClass={handleSelectClass}
            />
          </StudentsAnchoredDropdown>
          <StudentsAnchoredDropdown
            visible={showGuardianRelationPickerContent}
            layout={guardianRelationTriggerLayout}
            container={containerWindow}
            animationStyle={guardianRelationPickerAnimStyle}
            zIndex={320}
            maxHeight={220}
            nestedScrollEnabled
            onRequestClose={closeAllPickers}
            interactiveRefs={[guardianRelationTriggerRef]}
            scrollContentStyle={{ padding: 8, gap: 6 }}
          >
            {guardianRelationOptions.map((item, index) => (
              <StudentSelectOption
                key={item}
                label={item}
                value={item}
                active={item === guardianRelation}
                onSelect={handleSelectGuardianRelation}
                isFirst={index === 0}
              />
            ))}
          </StudentsAnchoredDropdown>
          <StudentsAnchoredDropdown
            visible={showTypePickerContent}
            layout={typeTriggerLayout}
            container={containerWindow}
            animationStyle={typePickerAnimStyle}
            zIndex={320}
            maxHeight={120}
            nestedScrollEnabled
            onRequestClose={closeAllPickers}
            interactiveRefs={[typeTriggerRef]}
            scrollContentStyle={{ padding: 8, gap: 6 }}
          >
            {(
              [
                { label: "Aluno regular", value: "regular" },
                { label: "Experimental", value: "experimental" },
              ] as const
            ).map((item, index) => (
              <StudentSelectOption
                key={item.value}
                label={item.label}
                value={item.value}
                active={(item.value === "experimental") === isExperimental}
                onSelect={handleSelectType}
                isFirst={index === 0}
              />
            ))}
          </StudentsAnchoredDropdown>
        </View>
        {saveNotice ? (
          <Animated.View
            style={{
              position: "absolute",
              left: 16,
              right: 16,
              bottom: 24,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 14,
              backgroundColor: colors.successBg,
              borderWidth: 1,
              borderColor: colors.successBg,
              ...shadow.elevated,
              alignItems: "center",
              opacity: saveNoticeAnim,
              transform: [
                {
                  translateY: saveNoticeAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [8, 0],
                  }),
                },
              ],
            }}
          >
            <Text style={{ color: colors.successText, fontWeight: "700" }}>
              {saveNotice}
            </Text>
          </Animated.View>
        ) : null}
        <StudentEditModal
          inline={Boolean(studentProfile)}
          showEditModal={showEditModal && operationalStudent !== null && (!studentProfile || editingProfileInline)}
          requestCloseEditModal={requestCloseEditModal}
          editModalCardStyle={editModalCardStyle}
          showEditCloseConfirm={showEditCloseConfirm}
          onCancelDiscard={() => { pendingProfileNavigation.current = null; setShowEditCloseConfirm(false); }}
          onConfirmDiscard={() => {
            const navigate = pendingProfileNavigation.current;
            closeEditModal();
            navigate?.();
          }}
          closeEditModal={closeEditModal}
          editModalRef={editModalRef}
          setEditContainerWindow={setEditContainerWindow}
          photoUrl={photoUrl}
          photoDisplayUrl={editStudentPhotoDisplayUrl}
          setShowPhotoSheet={setShowPhotoSheet}
          pickStudentPhoto={pickStudentPhoto}
          openEditSection={openEditSection}
          selectEditSection={setOpenEditSection}
          name={name}
          setName={setName}
          collegeCourse={collegeCourse}
          setCollegeCourse={setCollegeCourse}
          loginEmail={loginEmail}
          setLoginEmail={setLoginEmail}
          birthDate={birthDate}
          setBirthDate={setBirthDate}
          phone={phone}
          setPhone={setPhone}
          studentFormError={studentFormError}
          validationIssue={studentValidationIssue}
          onClearValidation={clearStudentValidationError}
          setShowCalendar={setShowCalendar}
          formatName={formatName}
          formatEmail={formatEmail}
          formatPhone={formatPhone}
          ra={ra}
          setRa={setRa}
          cpfDisplay={cpfDisplay}
          setCpfDisplay={setCpfDisplay}
          rgDocument={rgDocument}
          setRgDocument={setRgDocument}
          editingId={editingId}
          studentDocumentsError={studentDocumentsError}
          setIsCpfVisible={setIsCpfVisible}
          setCpfRevealedValue={setCpfRevealedValue}
          setCpfRevealUnavailable={setCpfRevealUnavailable}
          setStudentDocumentsError={setStudentDocumentsError}
          positionPrimary={positionPrimary}
          setPositionPrimary={setPositionPrimary}
          positionSecondary={positionSecondary}
          setPositionSecondary={setPositionSecondary}
          athleteObjective={athleteObjective}
          setAthleteObjective={setAthleteObjective}
          learningStyle={learningStyle}
          setLearningStyle={setLearningStyle}
          healthIssue={healthIssue}
          setHealthIssue={setHealthIssue}
          healthIssueNotes={healthIssueNotes}
          setHealthIssueNotes={setHealthIssueNotes}
          medicationUse={medicationUse}
          setMedicationUse={setMedicationUse}
          medicationNotes={medicationNotes}
          setMedicationNotes={setMedicationNotes}
          healthObservations={healthObservations}
          setHealthObservations={setHealthObservations}
          guardianName={guardianName}
          setGuardianName={setGuardianName}
          guardianPhone={guardianPhone}
          setGuardianPhone={setGuardianPhone}
          guardianRelation={guardianRelation}
          editGuardianRelationTriggerRef={editGuardianRelationTriggerRef}
          toggleEditPicker={toggleEditPicker}
          showEditGuardianRelationPicker={showEditGuardianRelationPicker}
          guardianRelationOptions={guardianRelationOptions}
          showEditGuardianRelationPickerContent={
            showEditGuardianRelationPickerContent
          }
          editGuardianRelationTriggerLayout={editGuardianRelationTriggerLayout}
          editGuardianRelationPickerAnimStyle={
            editGuardianRelationPickerAnimStyle
          }
          handleSelectEditGuardianRelation={handleSelectEditGuardianRelation}
          editUnitTriggerRef={editUnitTriggerRef}
          showEditUnitPicker={showEditUnitPicker}
          selectedClassName={selectedClassLabel}
          editClassTriggerRef={editClassTriggerRef}
          showEditClassPicker={showEditClassPicker}
          unitOptions={unitOptions}
          showEditUnitPickerContent={showEditUnitPickerContent}
          editContainerWindow={editContainerWindow}
          editUnitPickerAnimStyle={editUnitPickerAnimStyle}
          selectedUnitFilters={editUnitFilters}
          handleToggleEditUnitFilter={handleToggleEditUnitFilter}
          classOptions={editClassOptions}
          participationClasses={classes}
          classId={classId}
          showEditClassPickerContent={showEditClassPickerContent}
          editClassPickerAnimStyle={editClassPickerAnimStyle}
          handleSelectEditClass={handleSelectEditClass}
          closeAllEditPickers={closeAllEditPickers}
          operationalStudent={operationalStudent}
          canManageParticipations={!permissionsLoading && (activeOrganization?.role_level ?? 0) >= 50}
          canManageGuardians={!permissionsLoading && ((activeOrganization?.role_level ?? 0) >= 50 || memberPermissions.students === true)}
          canRevealGuardianCpf={canRevealCpf && !permissionsLoading && (activeOrganization?.role_level ?? 0) >= 50}
          operationalStatusSaving={operationalStatusSaving}
          canManageFinancialStatus={canManageFinancialStatus}
          financeIndicator={financeIndicator}
          financeSummary={studentFinanceSummary}
          contractedPlans={canManageFinancialStatus ? contractedPlans : undefined}
          attendanceIndicator={attendanceIndicator}
          operationalHistory={operationalHistory}
          operationalHistoryLoading={operationalHistoryLoading}
          operationalHistoryError={operationalHistoryError}
          onRetryOperationalHistory={refreshOperationalHistory}
          onUpdateOperationalStatus={handleUpdateOperationalStatus}
          onOpenFinance={openOperationalStudentFinance}
          editSaving={editSaving}
          setEditSaving={setEditSaving}
          onSave={onSave}
          isEditDirty={isEditDirty}
          selectFieldStyle={selectFieldStyle}
          colors={colors}
          SelectOption={StudentSelectOption}
        />
        <WhatsAppModal
          visible={showWhatsAppModal}
          onClose={closeWhatsAppModal}
          cardStyle={whatsappModalCardStyle}
          selectedStudentId={selectedStudentId}
          students={students}
          classById={classById}
          selectedContactType={selectedContactType}
          setSelectedContactType={setSelectedContactType}
          selectedTemplateId={selectedTemplateId}
          selectedTemplateLabel={selectedTemplateLabel}
          setSelectedTemplateId={setSelectedTemplateId}
          setSelectedTemplateLabel={setSelectedTemplateLabel}
          customFields={customFields}
          setCustomFields={setCustomFields}
          customStudentMessage={customStudentMessage}
          setCustomStudentMessage={setCustomStudentMessage}
          studentInviteBusy={studentInviteBusy}
          showRevokeConfirm={showRevokeConfirm}
          setShowRevokeConfirm={setShowRevokeConfirm}
          applyStudentInviteTemplate={applyStudentInviteTemplate}
          whatsappNotice={whatsappNotice}
          showTemplateList={showTemplateList}
          setShowTemplateList={setShowTemplateList}
          showTemplateListContent={showTemplateListContent}
          templateTriggerLayout={templateTriggerLayout}
          whatsappContainerWindow={whatsappContainerWindow}
          templateListAnimStyle={templateListAnimStyle}
          syncTemplateLayout={syncTemplateLayout}
          closeAllPickers={closeAllPickers}
          whatsappContainerRef={whatsappContainerRef}
          templateTriggerRef={templateTriggerRef}
          groupInviteLinks={groupInviteLinks}
          colors={colors}
          buildStudentMessage={buildStudentMessage}
        />
        <ModalSheet
          visible={showPhotoSheet}
          onClose={() => setShowPhotoSheet(false)}
          cardStyle={photoSheetCardStyle}
          position="center"
          backdropOpacity={0.7}
        >
          <View style={{ gap: 12 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={{ width: 36, height: 36 }} />
              <Text
                style={{ fontSize: 15, fontWeight: "800", color: colors.text }}
              >
                Foto do aluno
              </Text>
              <Pressable
                accessibilityLabel="Fechar foto do aluno"
                onPress={() => setShowPhotoSheet(false)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: colors.secondaryBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
            <View
              style={{
                width: "100%",
                aspectRatio: 1,
                position: "relative",
                overflow: "hidden",
                borderRadius: 16,
                backgroundColor: colors.secondaryBg,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {(editingId ? editStudentPhotoDisplayUrl : photoUrl?.trim()) ? (
                <Image
                  source={{
                    uri:
                      (editingId
                        ? editStudentPhotoDisplayUrl
                        : photoUrl?.trim()) ?? undefined,
                  }}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              ) : (
                <GoAtletaIcon
                  name="personSolid"
                  size={72}
                  color={colors.muted}
                />
              )}
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                }}
              >
                {(
                  [
                    {
                      label: "Usar câmera",
                      icon: "camera",
                      source: "camera",
                      danger: false,
                    },
                    {
                      label: "Escolher da galeria",
                      icon: "gallery",
                      source: "library",
                      danger: false,
                    },
                    ...(photoUrl
                      ? ([
                          {
                            label: "Remover foto",
                            icon: "trash",
                            source: "remove",
                            danger: true,
                          },
                        ] as const)
                      : []),
                  ] as const
                ).map((action) => (
                  <Pressable
                    key={action.source}
                    accessibilityLabel={action.label}
                    onPress={() => pickStudentPhoto(action.source)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: action.danger
                        ? colors.dangerSolidBg
                        : "rgba(7, 16, 31, 0.82)",
                      borderWidth: 1,
                      borderColor: action.danger
                        ? colors.dangerSolidBg
                        : "rgba(255,255,255,0.32)",
                    }}
                  >
                    <GoAtletaIcon
                      name={action.icon}
                      size={20}
                      color={action.danger ? colors.dangerSolidText : "#FFFFFF"}
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </ModalSheet>
        <WebCameraCaptureModal
          visible={showCameraCapture}
          initialFacing="back"
          captureQuality={0.85}
          onClose={() => setShowCameraCapture(false)}
          onCapture={({ uri, mimeType }) => {
            setPhotoUrl(uri);
            setPhotoMimeType(mimeType);
          }}
        />
        <StudentPhotoViewerModal
          visible={photoPreview !== null}
          name={photoPreview?.name}
          uri={
            photoPreview
              ? resolveStudentPhotoUrl({
                  id: photoPreview.studentId,
                  photoUrl: photoPreview.sourceUrl ?? undefined,
                })
              : null
          }
          loading={
            photoPreview
              ? isStudentPhotoResolving({
                  id: photoPreview.studentId,
                  photoUrl: photoPreview.sourceUrl ?? undefined,
                })
              : false
          }
          onClose={() => setPhotoPreview(null)}
        />
        <DatePickerModal
          visible={showCalendar}
          value={birthDate}
          onChange={setBirthDate}
          onClose={() => setShowCalendar(false)}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
