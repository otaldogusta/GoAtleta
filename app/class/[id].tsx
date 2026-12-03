import { compactUiMetrics, spacing } from "../../src/theme/tokens";
import { getSessionIdentity, isSessionIdentityCurrent } from "../../src/auth/session";
import { getReadCacheGeneration } from "../../src/db/client";
import { calendarReturnRoute } from "../../src/screens/calendar/application/calendar-return-route";
import { confirmPlanWithoutPeriodization } from "../../src/screens/classes/application/confirm-plan-without-periodization";
import { subscribeClassProfile } from "../../src/api/class-pedagogical-profile";
import { getFriendlyErrorMessage } from "../../src/ui/error-messages";
import { trainingHistoryTitle } from "../../src/core/training-history-title";
import { useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { navigateBackToCalendar, navigateToDetailRoute } from "../../src/navigation/primary-route-navigation";
import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Vibration, View, useWindowDimensions } from "react-native";
import { ScrollView, TextInput } from "../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../src/ui/OperationalText";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Pressable } from "../../src/ui/Pressable";

import { useAuth } from "../../src/auth/auth";
import { useContextualInsight } from "../../src/copilot/hooks/useContextualInsight";
import { resolveCopilotCompanionFabBottom } from "../../src/copilot/components/CopilotFab";

import { ClassNavigationFab } from "../../src/screens/classes/components/ClassNavigationFab";
import { ClassUnavailableState } from "../../src/screens/classes/components/ClassUnavailableState";
import { ClassReportHistory } from "../../src/screens/classes/components/ClassReportHistory";
import { useClassReportHistory } from "../../src/screens/classes/hooks/useClassReportHistory";
import { ScreenLoadingState } from "../../src/components/ui/ScreenLoadingState";
import { ScreenPageHeader } from "../../src/components/ui/ScreenPageHeader";
import { resolveResponsiveLayout } from "../../src/ui/responsive-layout";
import { useCopilotActions, useCopilotContext } from "../../src/copilot/CopilotProvider";
import type { CopilotAction, CopilotOperationalFact } from "../../src/copilot/types";
import { CLASS_MODALITY_OPTIONS } from "../../src/core/class-modality";
import { CLASS_DEVELOPMENT_LEVEL_OPTIONS } from "../../src/core/class-development-level";
import type { ClassGroup, SessionLog, TrainingPlan } from "../../src/core/models";
import { annualCycleOptions } from "../../src/core/periodization-basics";
import { normalizeUnitKey } from "../../src/core/unit-key";
import { smartSync } from "../../src/core/smart-sync";
import { createTrainingPlanVersion } from "../../src/core/training-plan-factory";
import { ROSTER_FUNDAMENTALS, buildRosterFundamentalsByDay, getBlockForToday, getSuggestedFundamentalsForClass, type RosterFundamental } from "../../src/core/periodization";
import { deleteClassCascade, deleteTrainingPlan, deleteTrainingPlansByClassAndDate, getAttendanceByClass, getClassById, getClassCalendarExceptions, getClassPlansByClass, getClasses, getDailyLessonPlanByWeekAndDate, getLatestTrainingPlanByClass, loadEmbeddedAttendance, getSessionLogByDate, getSessionLogsByClass, getClassContactRoster, getStudentsByClass, getTrainingPlans, saveTrainingPlan, updateClass, updateClassColor } from "../../src/db/seed";
import { navigateBackOrReplace } from "../../src/navigation/safe-router";
import { useTrainerRouteScope } from "../../src/navigation/use-trainer-route-scope";
import { logAction } from "../../src/observability/breadcrumbs";
import { markRender, measure, measureAsync } from "../../src/observability/perf";
import { exportPdf } from "../../src/pdf/export-pdf";
import { classRosterHtml } from "../../src/pdf/templates/class-roster";
import { ClassEditModalPickers, ModernClassEditModalBody } from "../../src/screens/classes/components/ClassEditModalBody";
import { ClassStaffHistoryPanel } from "../../src/screens/classes/components/ClassStaffHistoryPanel";
import { getClassEditChangeSet } from "../../src/screens/classes/application/class-edit-change-set";
import { planClassStaffRoleTransition } from "../../src/screens/classes/application/class-staff-role-transition";
import { getClassScheduleOverlapDays } from "../../src/screens/classes/application/class-schedule-conflicts";
import { toLocalDateKey } from "../../src/screens/classes/application/class-session-coverage";
import { buildAttendanceSheetMetadata } from "../../src/core/attendance-sheet";
import { getAttendanceExportRecords } from "../../src/db/students";
import { rosterMonthBounds, rosterPdfAttendance, rosterPdfMonthEntries } from "../../src/screens/classes/application/class-roster-pdf-month";
import { buildMonthlyAttendanceUrl } from "../../src/screens/classes/application/monthly-attendance-route";
import { matchesAttendancePhotoRoster, orderAttendancePhotoRoster, AttendancePhotoError, type AttendancePhotoCode } from "../../src/screens/classes/application/attendance-photo";
import { adjacentClassLesson, resolveAttendanceEntryDate } from "../../src/screens/classes/application/class-lesson-calendar";
import { useClassLessonCalendar } from "../../src/screens/classes/use-class-lesson-calendar";
import { ClassLessonDateNavigator } from "../../src/screens/classes/components/ClassLessonDateNavigator";
import { nationalHoliday } from "../../src/core/holidays";
import { HolidayMakeupSheet } from "../../src/screens/calendar/HolidayMakeupSheet";
import { isHolidayLesson } from "../../src/screens/calendar/application/holiday-makeup";
import { ClassContextStrip, ClassOperationsWorkspace, type ClassOperationalStatus, type ClassRecentTrainingSummary, type ClassWorkspaceSection } from "../../src/screens/classes/components/ClassOperationsWorkspace";
import { useCopilotLesson } from "../../src/copilot/lesson-context";
import { ClassAttendanceWorkspacePanel } from "../../src/screens/classes/components/ClassAttendanceWorkspacePanel";
import { FloatingSaveBar } from "../../src/ui/FloatingSaveBar";
import { useEmbeddedClassAttendance, type AttendancePhotoStatus } from "../../src/screens/attendance/use-embedded-class-attendance";
import { resolveAttendanceStudentsForDate } from "../../src/screens/attendance/attendance-roster";
import { loadOfflineAttendanceEditor } from "../../src/bootstrap/offline-attendance-target";
import { useStudentNfcBinding } from "../../src/screens/attendance/use-student-nfc-binding";
import { parseClassWorkspaceRouteDate, resolveClassSettingsSection, resolveClassWorkspaceLessonDate, resolveClassWorkspaceRouteSection } from "../../src/screens/classes/class-workspace-route";
import type { ClassPlanPeriodizationSource } from "../../src/screens/classes/components/ClassPlanPreviewModal";
import { useAppTheme } from "../../src/ui/app-theme";
import { Button } from "../../src/ui/Button";
import { GoAtletaIcon } from "../../src/ui/icon-registry";
import { getClassColorOptions } from "../../src/ui/class-colors";
import { ClassGenderBadge } from "../../src/ui/ClassGenderBadge";
import { useConfirmDialog } from "../../src/ui/confirm-dialog";
import { useConfirmUndo } from "../../src/ui/confirm-undo";
import { ConfirmCloseOverlay } from "../../src/ui/ConfirmCloseOverlay";
import { UnderlineTabs } from "../../src/ui/UnderlineTabs";
import { DatePickerModal } from "../../src/ui/DatePickerModal";
import { ModalSheet } from "../../src/ui/ModalSheet";
import { useSaveToast } from "../../src/ui/save-toast";
import { toRgba } from "../../src/ui/unit-colors";
import { useCollapsibleAnimation } from "../../src/ui/use-collapsible";
import { useModalCardStyle } from "../../src/ui/use-modal-card-style";
import { useWhatsAppSettings } from "../../src/ui/whatsapp-settings-context";
import { useOrganization } from "../../src/providers/organization-context";
import { listClassHeadsByClassIds, listClassStaffIdentitiesByClassIds, replaceClassStaffAssignments, type ClassStaffAssignment } from "../../src/api/class-responsibles";
import { resolveRosterProfessorNames } from "../../src/screens/classes/application/class-responsible-identity";
import {
  applyClassStaffAssignmentsWithHistory,
  cancelClassStaffSubstitution,
  correctClassStaffTenureDates,
  getClassStaffVersion,
  isClassStaffHistoryUnavailable,
  listClassStaffTimeline,
  registerClassStaffReturn,
  reviseClassTransitionSummary,
  scheduleClassStaffSubstitution,
  type ClassStaffSubstitution,
  type ClassStaffTenure,
  type ClassTransitionSummary,
} from "../../src/api/class-staff-history";
import { listOrgStaffCandidates, mergeOrgStaffCandidates, type OrgMember } from "../../src/api/members";
import { exportWorkbookXlsx, slugify } from "../../src/utils/export-xlsx";
import { buildWaMeLink, getContactPhone, getDefaultMessage, openWhatsApp } from "../../src/utils/whatsapp";
import { WHATSAPP_TEMPLATES, WhatsAppTemplateId, calculateCurrentOrNextClassDate, calculateNextClassDate, formatNextClassDate, getSuggestedTemplate, renderTemplate } from "../../src/utils/whatsapp-templates";
import { buildAutoPlanForCycleDay } from "../../src/screens/session/application/build-auto-plan-for-cycle-day";
import { buildClassRosterPdfFileName, resolveClassRosterExportStudents } from "../../src/screens/classes/application/attendance-export";
import { convertPedagogicalPackageToTrainingPlan } from "../../src/screens/session/application/convert-pedagogical-package-to-training-plan";
import { retrieveDocumentSupportForPlan } from "../../src/screens/session/application/retrieve-document-support-for-plan";
import { resolveClassPlanForSessionDate } from "../../src/screens/session/application/resolve-class-plan-for-session-date";
import { SessionScreen } from "./[id]/session";

let classPlanPreviewModalPromise: ReturnType<typeof importClassPlanPreviewModal> | null = null;

function importClassPlanPreviewModal() {
  return import("../../src/screens/classes/components/ClassPlanPreviewModal").then((module) => ({
    default: module.ClassPlanPreviewModal,
  }));
}

function preloadClassPlanPreviewModal() {
  classPlanPreviewModalPromise ??= importClassPlanPreviewModal();
  return classPlanPreviewModalPromise;
}

const ClassPlanPreviewModal = lazy(preloadClassPlanPreviewModal);
const AttendancePhotoModal = lazy(() => import("../../src/screens/classes/components/AttendancePhotoModal"));

type AvailableContact = {
  studentName: string;
  phone: string;
  source: "guardian" | "student";
};

type RosterExportOptions = {
  includeAttendance: boolean;
  includeBirthDate: boolean;
  includeCourse: boolean;
  includeContact: boolean;
  includeFundamentals: boolean;
};

type RosterPdfFormat = "default" | "qr";

type RosterFundamentalOverrides = Record<number, Partial<Record<RosterFundamental, boolean>>>;

const buildRosterExportOptions = (): RosterExportOptions => ({
  includeAttendance: true,
  includeBirthDate: true,
  includeCourse: false,
  includeContact: false,
  includeFundamentals: false,
});

const ROSTER_EXPORT_TABS = [
  { value: "lista", label: "Lista", id: "roster-export-tab-lista", panelId: "roster-export-panel-lista" },
  { value: "configuracoes", label: "Configurações", id: "roster-export-tab-configuracoes", panelId: "roster-export-panel-configuracoes" },
] as const;

const ROSTER_COLUMN_OPTIONS = [
  {
    key: "includeAttendance" as const,
    label: "Presenças",
    description: "Dias e total da chamada",
  },
  {
    key: "includeBirthDate" as const,
    label: "Nascimento",
    description: "Data de nascimento do aluno",
  },
  {
    key: "includeCourse" as const,
    label: "Curso",
    description: "Curso do aluno",
  },
  {
    key: "includeContact" as const,
    label: "Contato",
    description: "Telefone do aluno ou responsável",
  },
] as const;

const WhatsAppContactRow = memo(function WhatsAppContactRow({ contact, index, isSelected, onSelect, colors, borderColor, mutedColor }: { contact: AvailableContact; index: number; isSelected: boolean; onSelect: (index: number) => void; colors: ReturnType<typeof useAppTheme>["colors"]; borderColor: string; mutedColor: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${contact.studentName}, ${contact.source === "guardian" ? "Responsável" : "Aluno"}, ${contact.phone}`}
      accessibilityState={{ selected: isSelected }}
      {...(Platform.OS === "web" ? { "aria-pressed": isSelected } : {})}
      onPress={() => onSelect(index)}
      style={{
        minHeight: 44,
        paddingVertical: 5,
        paddingHorizontal: 10,
        borderRadius: 4,
        backgroundColor: isSelected ? colors.successBg : "transparent",
        borderBottomWidth: 1,
        borderColor: isSelected ? colors.successBorder : borderColor,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text
          style={{
            fontSize: 13,
            fontWeight: "700",
            color: isSelected ? colors.successText : colors.text,
          }}
        >
          {contact.studentName}
        </Text>
        <Text
          style={{
            fontSize: 11,
            color: isSelected ? colors.successText : mutedColor,
            marginTop: 2,
          }}
        >
          {contact.source === "guardian" ? "Responsável" : "Aluno"} • {contact.phone.replace(/^55/, "").replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")}
        </Text>
      </View>
      <GoAtletaIcon name={isSelected ? "checkmarkCircle" : "circleOutline"} size={18} color={isSelected ? colors.successText : mutedColor} />
    </Pressable>
  );
});

export default function ClassDetails() {
  markRender("screen.classDetails.render.root");

  const { id, section, date, settings, settingsSection, calendarSource, calendarDate, calendarUnit, calendarOriginKey } = useLocalSearchParams<{ id: string; section?: string; date?: string; settings?: string; settingsSection?: string; calendarSource?: string; calendarDate?: string; calendarUnit?: string; calendarOriginKey?: string }>();
  const requestedSettingsSection = resolveClassSettingsSection(settingsSection);
  const settingsScrollRef = useRef<ScrollView | null>(null);
  const classRouteFocused = useIsFocused();
  const router = useRouter();
  const navigation = useNavigation();
  const scopedRoutes = useTrainerRouteScope();
  const { width: windowWidth } = useWindowDimensions();
  const { colors, mode } = useAppTheme();
  const { session, loading: authLoading } = useAuth();
  const { activeOrganization, isLoading: organizationLoading } = useOrganization();
  const detailIdentity = getSessionIdentity();
  const detailDataScope = JSON.stringify([
    detailIdentity.userId, detailIdentity.generation, getReadCacheGeneration(), activeOrganization?.id, id,
  ]);
  const { showSaveToast } = useSaveToast();
  const insets = useSafeAreaInsets();
  const { confirm: confirmDialog } = useConfirmDialog();
  const { confirm } = useConfirmUndo();
  const { defaultMessageEnabled, setDefaultMessageEnabled, coachName, coachNameByClass, setCoachNameForClass, groupInviteLinks } = useWhatsAppSettings();
  const whatsappModalCardStyle = useModalCardStyle({
    maxHeight: "92%",
    maxWidth: 520,
    padding: 0,
  });
  const rosterModalCardStyle = useModalCardStyle({
    maxHeight: Platform.OS === "web" ? "90%" : "94%",
    maxWidth: 820,
    padding: 16,
    radius: 18,
  });

  const stackRosterExportActions = windowWidth < 620;
  const isCompactEditModal = windowWidth <= 760;
  const editModalCardStyle = useModalCardStyle({
    maxHeight: Platform.OS === "web" ? "92%" : "96%",
    maxWidth: isCompactEditModal ? 700 : 960,
    padding: 16,
    radius: 16,
  });
  const reportModalCardStyle = useModalCardStyle({
    maxHeight: Platform.OS === "web" ? "90%" : "96%",
    maxWidth: 760,
    padding: 0,
    radius: 16,
  });
  const splitPlanPreviewLayout = Platform.OS === "web" && windowWidth >= 980;
  const planPreviewLoadingCardStyle = useModalCardStyle({
    maxHeight: splitPlanPreviewLayout ? "90%" : "100%",
    maxWidth: splitPlanPreviewLayout ? 1200 : undefined,
    padding: 0,
    radius: splitPlanPreviewLayout ? 18 : 0,
    fullWidth: !splitPlanPreviewLayout,
    flushBottom: !splitPlanPreviewLayout,
  });
  const [showWhatsAppSettingsModal, setShowWhatsAppSettingsModal] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<WhatsAppTemplateId | null>(null);
  const [classWhatsAppTemplatesOpen, setClassWhatsAppTemplatesOpen] = useState(false);
  const [customWhatsAppMessage, setCustomWhatsAppMessage] = useState("");
  const [customFields, setCustomFields] = useState<Record<string, string>>({});
  const [availableContacts, setAvailableContacts] = useState<AvailableContact[]>([]);
  const [selectedContactIndex, setSelectedContactIndex] = useState(-1);
  const [contactSearch, setContactSearch] = useState("");
  const whatsappContactSearchRef = useRef<TextInput>(null);
  const whatsappSelectedBg = mode === "dark" ? toRgba(colors.successBg, 0.28) : toRgba(colors.successBg, 0.18);
  const whatsappSelectedBorder = mode === "dark" ? toRgba(colors.successBg, 0.7) : toRgba(colors.successBg, 0.55);
  const whatsappSelectedText = mode === "dark" ? colors.text : colors.successText;

  const whatsappModalSubtleSurface = mode === "dark" ? "#121c30" : colors.inputBg;
  const whatsappModalBorder = colors.border;
  const whatsappModalMuted = mode === "light" ? toRgba(colors.text, 0.72) : colors.muted;
  const whatsappContactStyles = useMemo(() => ({
    results: { maxHeight: 150 },
    emptyResults: { paddingVertical: 8, color: whatsappModalMuted, fontSize: 12 },
    selectedContact: { color: colors.text, fontSize: 12, paddingHorizontal: 2 },
    noContacts: { color: whatsappModalMuted, fontSize: 13 },
  }), [colors.text, whatsappModalMuted]);
  const [rosterMonthValue, setRosterMonthValue] = useState(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}-01`;
  });
  const [rosterExportOptions, setRosterExportOptions] = useState<RosterExportOptions>(() => buildRosterExportOptions());
  const [rosterPlans, setRosterPlans] = useState<TrainingPlan[]>([]);
  const [rosterFundamentalOverrides, setRosterFundamentalOverrides] = useState<RosterFundamentalOverrides>({});
  const [rosterFundamentalLabels, setRosterFundamentalLabels] = useState<string[]>(() => [...ROSTER_FUNDAMENTALS]);
  const [editingRosterFundamentalIndex, setEditingRosterFundamentalIndex] = useState<number | null>(null);
  const [editingRosterFundamentalValue, setEditingRosterFundamentalValue] = useState("");
  const [showRosterMonthPicker, setShowRosterMonthPicker] = useState(false);
  const rosterRouteContext = useMemo(() => ({
    key: detailDataScope, identity: getSessionIdentity(), cacheGeneration: getReadCacheGeneration(),
  }), [detailDataScope]);
  const currentRosterContext = useRef<typeof rosterRouteContext | null>(null);
  const [openedRosterContext, setOpenedRosterContext] = useState<typeof rosterRouteContext | null>(null);
  const showRosterExportModal = classRouteFocused && openedRosterContext === rosterRouteContext;
  useLayoutEffect(() => {
    currentRosterContext.current = classRouteFocused ? rosterRouteContext : null;
    return () => { currentRosterContext.current = null; };
  }, [rosterRouteContext, classRouteFocused]);
  if (openedRosterContext && !showRosterExportModal) {
    setOpenedRosterContext(null);
  }
  const isRosterExportCurrent = () => openedRosterContext === rosterRouteContext &&
    currentRosterContext.current === rosterRouteContext && isSessionIdentityCurrent(rosterRouteContext.identity) &&
    getReadCacheGeneration() === rosterRouteContext.cacheGeneration;
  const [rosterExportTab, setRosterExportTab] = useState<"lista" | "configuracoes">("lista");
  const [rosterPdfClassName, setRosterPdfClassName] = useState("");
  const [rosterPdfUnitLabel, setRosterPdfUnitLabel] = useState("");
  const [rosterPdfBusy, setRosterPdfBusy] = useState<RosterPdfFormat | null>(null);
  const [rosterSettingsScope, setRosterSettingsScope] = useState(detailDataScope);
  if (rosterSettingsScope !== detailDataScope) {
    setRosterSettingsScope(detailDataScope);
    setRosterFundamentalLabels([...ROSTER_FUNDAMENTALS]);
    setRosterFundamentalOverrides({});
    setEditingRosterFundamentalIndex(null);
    setEditingRosterFundamentalValue("");
    setShowRosterMonthPicker(false);
    setRosterPlans([]);
    setRosterPdfClassName("");
    setRosterPdfUnitLabel("");
  }
  const [cls, setCls] = useState<ClassGroup | null>(null);
  const [loadedDetailDataScope, setLoadedDetailDataScope] = useState<string | null>(null);
  const [makeupSheetScope, setMakeupSheetScope] = useState<string | null>(null);
  useEffect(() => subscribeClassProfile(profile => {
    setCls(current => current?.id === profile.class_id && current.organizationId === profile.organization_id ? { ...current, pedagogicalProfile: profile } : current);
  }), []);
  const [loading, setLoading] = useState(true);
  const [classLoadError, setClassLoadError] = useState(false);
  const [detailLoadAttempt, setDetailLoadAttempt] = useState(0);
  const [studentCount, setStudentCount] = useState<number | null>(null);
  const [missingContactCount, setMissingContactCount] = useState<number | null>(null);
  const [appliedPlan, setAppliedPlan] = useState<TrainingPlan | null>(null);
  const [lessonDate, setLessonDate] = useState<Date | null>(null);
  const [showLessonDatePicker, setShowLessonDatePicker] = useState(false);
  const [isLoadingLessonPlan, setIsLoadingLessonPlan] = useState(false);
  const [showPlanPreviewModal, setShowPlanPreviewModal] = useState(false);
  const [planPreviewMode, setPlanPreviewMode] = useState<"preview" | "edit">("preview");
  const [showReportModal, setShowReportModal] = useState(false);
  const reportReturnFocusRef = useRef<HTMLElement | null>(null);
  const [reportHistoryScope, setReportHistoryScope] = useState<string | null>(null);
  const [historyReportDate, setHistoryReportDate] = useState<string | null>(null);
  const reportHistoryScopeKey = `${session?.user?.id ?? ""}:${activeOrganization?.id ?? ""}:${id}`;
  const showReportHistory = reportHistoryScope === reportHistoryScopeKey && cls?.id === String(id) && !!activeOrganization?.id && cls.organizationId === activeOrganization.id;
  const [previousReportHistoryScopeKey, setPreviousReportHistoryScopeKey] = useState(reportHistoryScopeKey);
  if (previousReportHistoryScopeKey !== reportHistoryScopeKey) {
    setPreviousReportHistoryScopeKey(reportHistoryScopeKey);
    setReportHistoryScope(null);
    setHistoryReportDate(null);
  }
  const reportHistory = useClassReportHistory({
    enabled: showReportHistory,
    classId: String(id ?? ""),
    organizationId: activeOrganization?.id ?? "",
    userId: session?.user?.id ?? "",
  });
  const requestedWorkspaceSection = resolveClassWorkspaceRouteSection(section);
  const requestedLessonDate = useMemo(() => parseClassWorkspaceRouteDate(date), [date]);
  const [workspaceSection, setWorkspaceSection] = useState<ClassWorkspaceSection>(() => requestedWorkspaceSection);
  const [classNavigationOpen, setClassNavigationOpen] = useState(false);
  const [showAttendanceCloseConfirm, setShowAttendanceCloseConfirm] = useState(false);
  const [attendancePhotoScope, setAttendancePhotoScope] = useState<string | null>(null);
  const pendingAttendanceAction = useRef<(() => void) | null>(null);
  const allowAttendanceNavigation = useRef(false);
  const lessonOperationalLoadRequestId = useRef(0);
  const [attendanceSaveRevision, setAttendanceSaveRevision] = useState(0);
  const recentTrainingLoadRequestId = useRef(0);
  const [lessonOperationalSnapshot, setLessonOperationalSnapshot] = useState<{
    dateKey: string;
    classId: string;
    organizationId: string;
    eligibleStudentCount: number;
    markedStudentCount: number;
    hasReport: boolean;
  } | null>(null);
  const [lessonOperationalLoading, setLessonOperationalLoading] = useState(true);
  const [lessonOperationalUnavailable, setLessonOperationalUnavailable] = useState(false);
  const [recentSessionLogs, setRecentSessionLogs] = useState<SessionLog[] | null>(null);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const autoOpenedSettingsForClassRef = useRef<string | null>(null);
  const [showEditActionsMenu, setShowEditActionsMenu] = useState(false);
  const [editStaff, setEditStaff] = useState<ClassStaffAssignment[]>([]);
  const [editStaffBaseline, setEditStaffBaseline] = useState<ClassStaffAssignment[]>([]);
  const [editStaffCandidates, setEditStaffCandidates] = useState<OrgMember[]>([]);
  const [editStaffLoading, setEditStaffLoading] = useState(false);
  const [editStaffHistoryLoading, setEditStaffHistoryLoading] = useState(false);
  const [editStaffHistoryAvailable, setEditStaffHistoryAvailable] = useState(true);
  const [editStaffVersion, setEditStaffVersion] = useState(0);
  const [editStaffTenures, setEditStaffTenures] = useState<ClassStaffTenure[]>([]);
  const [editStaffSubstitutions, setEditStaffSubstitutions] = useState<ClassStaffSubstitution[]>([]);
  const [editTransitionSummaries, setEditTransitionSummaries] = useState<ClassTransitionSummary[]>([]);
  const [showEditCloseConfirm, setShowEditCloseConfirm] = useState(false);
  const [showEditCycleLengthPicker, setShowEditCycleLengthPicker] = useState(false);
  const [showEditMvLevelPicker, setShowEditMvLevelPicker] = useState(false);
  const [showEditAgeBandPicker, setShowEditAgeBandPicker] = useState(false);
  const [showEditGenderPicker, setShowEditGenderPicker] = useState(false);
  const [showEditModalityPicker, setShowEditModalityPicker] = useState(false);
  const [showEditGoalPicker, setShowEditGoalPicker] = useState(false);
  const [showEditCycleCalendar, setShowEditCycleCalendar] = useState(false);
  const [editContainerWindow, setEditContainerWindow] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const editScrollRef = useRef<ScrollView | null>(null);
  const [editCycleLengthTriggerLayout, setEditCycleLengthTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [editMvLevelTriggerLayout, setEditMvLevelTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [editAgeBandTriggerLayout, setEditAgeBandTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [editGenderTriggerLayout, setEditGenderTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [editModalityTriggerLayout, setEditModalityTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [editGoalTriggerLayout, setEditGoalTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const editContainerRef = useRef<View>(null);
  const editCycleLengthTriggerRef = useRef<View>(null);
  const editMvLevelTriggerRef = useRef<View>(null);
  const editAgeBandTriggerRef = useRef<View>(null);
  const editGenderTriggerRef = useRef<View>(null);
  const editModalityTriggerRef = useRef<View>(null);
  const editGoalTriggerRef = useRef<View>(null);
  const [classColorKey, setClassColorKey] = useState<string | null>(null);
  const [classColorSaving, setClassColorSaving] = useState(false);
  const filteredContacts = useMemo(() => {
    const term = contactSearch.trim().toLowerCase();
    if (!term) {
      return [];
    }
    const phoneTerm = /^[\d\s()+.-]+$/.test(term) ? term.replace(/\D/g, "") : "";
    return availableContacts
      .map((contact, index) => ({ contact, index }))
      .filter(({ contact }) => {
        const name = contact.studentName.toLowerCase();
        const phone = contact.phone.replace(/\D/g, "");
        return name.includes(term) || (phoneTerm.length > 0 && phone.includes(phoneTerm));
      });
  }, [availableContacts, contactSearch]);
  const currentWhatsAppContact = availableContacts[selectedContactIndex];
  const handleSelectContact = useCallback((index: number) => {
    setSelectedContactIndex(index);
    setContactSearch("");
    if (Platform.OS === "web") whatsappContactSearchRef.current?.focus();
  }, []);
  const [name, setName] = useState("");
  const [coachNameOverride, setCoachNameOverride] = useState("");
  const [unit, setUnit] = useState("");
  const [trainingSpace, setTrainingSpace] = useState("");
  const [modality, setModality] = useState<ClassGroup["modality"]>("voleibol");
  const [ageBand, setAgeBand] = useState<ClassGroup["ageBand"]>("08-09");
  const [gender, setGender] = useState<ClassGroup["gender"]>("misto");
  const [startTime, setStartTime] = useState("14:00");
  const [endTime, setEndTime] = useState("15:00");
  const [duration, setDuration] = useState("60");
  const [mvLevel, setMvLevel] = useState("MV1");
  const [cycleStartDate, setCycleStartDate] = useState("");
  const [cycleLengthWeeks, setCycleLengthWeeks] = useState<number>(annualCycleOptions[annualCycleOptions.length - 1]);
  const [allClasses, setAllClasses] = useState<ClassGroup[]>([]);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [goal, setGoal] = useState<ClassGroup["goal"]>("Fundamentos");
  const [editCustomGoal, setEditCustomGoal] = useState("");
  const [showEditCustomGoal, setShowEditCustomGoal] = useState(false);
  const [editCustomAgeBand, setEditCustomAgeBand] = useState("");
  const [showEditCustomAgeBand, setShowEditCustomAgeBand] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  if (showWhatsAppSettingsModal) {
    markRender("screen.classDetails.render.whatsappModal");
  }
  const { animatedStyle: editCycleLengthPickerAnimStyle, isVisible: showEditCycleLengthPickerContent } = useCollapsibleAnimation(showEditCycleLengthPicker, { translateY: -6 });
  const { animatedStyle: editMvLevelPickerAnimStyle, isVisible: showEditMvLevelPickerContent } = useCollapsibleAnimation(showEditMvLevelPicker, { translateY: -6 });
  const { animatedStyle: editAgeBandPickerAnimStyle, isVisible: showEditAgeBandPickerContent } = useCollapsibleAnimation(showEditAgeBandPicker, { translateY: -6 });
  const { animatedStyle: editGenderPickerAnimStyle, isVisible: showEditGenderPickerContent } = useCollapsibleAnimation(showEditGenderPicker, { translateY: -6 });
  const { animatedStyle: editModalityPickerAnimStyle, isVisible: showEditModalityPickerContent } = useCollapsibleAnimation(showEditModalityPicker, { translateY: -6 });
  const { animatedStyle: editGoalPickerAnimStyle, isVisible: showEditGoalPickerContent } = useCollapsibleAnimation(showEditGoalPicker, { translateY: -6 });
  const dayNames = useMemo(() => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sab"], []);
  const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const ageBandOptions = useMemo(() => ["06-08", "08-09", "08-11", "09-11", "10-12", "12-14", "13-15", "16-18"], []);
  const goals = useMemo<ClassGroup["goal"][]>(() => ["Fundamentos", "Força Geral", "Potência/Agilidade", "Força+Potência", "Velocidade", "Agilidade", "Resistência", "Potência", "Mobilidade", "Coordenação", "Prevenção de lesões"], []);
  const genderOptions: ClassGroup["gender"][] = ["feminino", "masculino", "misto"];
  const DEFAULT_CLASS_CYCLE_LENGTH_WEEKS = annualCycleOptions[annualCycleOptions.length - 1];
  const cycleLengthOptions = useMemo(() => [...annualCycleOptions], []);
  const modalityOptions = [...CLASS_MODALITY_OPTIONS];
  const mvLevelOptions = [...CLASS_DEVELOPMENT_LEVEL_OPTIONS];
  const parseCycleLength = useCallback(
    (value: number) => {
    if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
      return cycleLengthOptions.includes(value as (typeof annualCycleOptions)[number]) ? value : null;
    },
    [cycleLengthOptions],
  );
  const formatDays = (days: number[]) => (days.length ? days.map((day) => dayNames[day]).join(", ") : "-");
  const chipBaseStyle = useMemo(
    () => ({
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 999,
    }),
    [],
  );
  const chipTextBaseStyle = useMemo(
    () => ({
      fontWeight: "600" as const,
      fontSize: 12,
    }),
    [],
  );
  const chipInactiveStyle = useMemo(() => ({ backgroundColor: colors.secondaryBg }), [colors.secondaryBg]);
  const chipInactiveTextStyle = useMemo(() => ({ color: colors.text }), [colors.text]);
  useCallback((active: boolean, palette?: { bg: string; text: string }) => [chipBaseStyle, active ? { backgroundColor: palette?.bg ?? colors.primaryBg } : chipInactiveStyle], [chipBaseStyle, chipInactiveStyle, colors.primaryBg]);
  useCallback((active: boolean, palette?: { bg: string; text: string }) => [chipTextBaseStyle, active ? { color: palette?.text ?? colors.primaryText } : chipInactiveTextStyle], [chipInactiveTextStyle, chipTextBaseStyle, colors.primaryText]);
  useMemo(
    () => ({
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "space-between" as const,
      gap: 8,
    }),
    [colors.border, colors.inputBg],
  );
  const normalizeTimeInput = (value: string) => {
    const digits = value.replace(/[^\d]/g, "").slice(0, 4);
    if (digits.length <= 2) return digits;
    return digits.slice(0, 2) + ":" + digits.slice(2);
  };
  const isValidTime = useCallback((value: string) => {
    const match = value.match(/^(\d{2}):(\d{2})$/);
    if (!match) return false;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
  }, []);

  const parseTime = (value: string) => {
    const match = value.match(/^(\d{2}):(\d{2})$/);
    if (!match) return null;
    return { hour: Number(match[1]), minute: Number(match[2]) };
  };
  const formatTimeRange = (hour: number, minute: number, durationMinutes: number) => {
    const start = hour * 60 + minute;
    const end = start + durationMinutes;
    const endHour = Math.floor(end / 60) % 24;
    const endMinute = end % 60;
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${pad(hour)}:${pad(minute)} - ${pad(endHour)}:${pad(endMinute)}`;
  };
  const formatShortDate = (value: string) => (value.includes("-") ? value.split("-").reverse().join("/") : value);

  // Proactive AI contextual insight — silent request after screen loads
  const classSnapshotForInsight = useMemo(
    () =>
      cls
        ? {
            name: cls.name,
            ageBand: cls.ageBand,
            modality: cls.modality,
            goal: cls.goal,
            daysOfWeek: cls.daysOfWeek,
            mvLevel: cls.mvLevel,
          }
        : null,
    [cls],
  );
  const { insight: contextualInsight } = useContextualInsight(cls?.organizationId, cls?.id, classSnapshotForInsight);
  const classCopilotFacts = useMemo<CopilotOperationalFact[]>(() => {
    const facts: CopilotOperationalFact[] = [];
    if (missingContactCount) {
      facts.push({
        key: "class_missing_contacts",
        label: "Alunos sem contato",
        value: missingContactCount,
        status: "attention",
        details: ["Atualize o telefone do aluno ou responsável antes da próxima aula."],
      });
    }
    if (contextualInsight?.insight) {
      facts.push({
        key: "class_contextual_insight",
        label: "Atenção da turma",
        value: contextualInsight.insight,
        status: "info",
        details: contextualInsight.based_on,
      });
    }
    return facts;
  }, [contextualInsight, missingContactCount]);

  useCopilotContext(
    useMemo(
      () => ({
        screen: "class_detail",
        title: cls?.name?.trim() || "Detalhes da turma",
        subtitle: cls?.unit?.trim() || "Turma",
        operationalFacts: classCopilotFacts,
      }),
      [classCopilotFacts, cls?.name, cls?.unit],
    ),
  );

  const classCopilotActions = useMemo<CopilotAction[]>(() => {
    if (!missingContactCount) return [];
    return [
      {
        id: "class_update_missing_contacts",
        title: "Atualizar contatos pendentes",
        description: `${missingContactCount} ${missingContactCount === 1 ? "aluno sem contato" : "alunos sem contato"}`,
        run: () => {
          router.push({ pathname: "/class/[id]/students", params: { id } });
          return { message: "Abrindo a lista de alunos para atualizar os contatos pendentes." };
        },
      },
    ];
  }, [id, missingContactCount, router]);
  useCopilotActions(classCopilotActions);
  const parseIsoDate = (value?: string) => {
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
  const formatMonthLabel = (value: string) => {
    const date = parseIsoDate(value) ?? new Date();
    return `${monthNames[date.getMonth()]} ${date.getFullYear()}`;
  };
  const formatBirthDate = (value?: string | null) => (value ? formatShortDate(value) : "-");
  const formatMonthKey = (value: string) => {
    const date = parseIsoDate(value) ?? new Date();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${date.getFullYear()}-${month}`;
  };
  const formatPhoneDisplay = (digits: string) => {
    if (!digits) return "-";
    let cleaned = String(digits).replace(/\D/g, "");
    if (cleaned.startsWith("55")) cleaned = cleaned.slice(2);
    if (cleaned.length < 10) return digits;
    const ddd = cleaned.slice(0, 2);
    const rest = cleaned.slice(2);
    if (rest.length === 8) {
      return `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`;
    }
    if (rest.length === 9) {
      return `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`;
    }
    return `(${ddd}) ${rest}`;
  };
  const toMinutes = useCallback(
    (value: string) => {
    if (!isValidTime(value)) return null;
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
    },
    [isValidTime],
  );
  const computeEndTimeFromDuration = useCallback(
    (value: string, durationMinutes: number) => {
    const start = toMinutes(value.trim());
    if (start === null) return "";
    const total = start + durationMinutes;
    const endHour = Math.floor(total / 60) % 24;
    const endMinute = total % 60;
    return `${String(endHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")}`;
    },
    [toMinutes],
  );
  const parseDurationFromTimeRange = useCallback(
    (startValue: string, endValue: string) => {
    const start = toMinutes(startValue.trim());
    const end = toMinutes(endValue.trim());
    if (start === null || end === null) return null;
    const durationMinutes = end - start;
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return null;
    return durationMinutes;
    },
    [toMinutes],
  );
  const resolveEndTime = useCallback((startValue: string, endValue: string | undefined, durationMinutes: number) => (endValue && isValidTime(endValue) ? endValue : computeEndTimeFromDuration(startValue, durationMinutes)), [computeEndTimeFromDuration, isValidTime]);
  const normalizeDaysKey = (days: number[]) => JSON.stringify([...days].sort((a, b) => a - b));

  useEffect(() => {
    const durationMinutes = parseDurationFromTimeRange(startTime, endTime);
    Promise.resolve().then(() => {
      setDuration(durationMinutes ? String(durationMinutes) : "");
    });
  }, [endTime, parseDurationFromTimeRange, startTime]);

  const operationalClassId = cls?.id ?? String(id ?? "");
  const operationalOrganizationId = activeOrganization?.id ?? null;
  const lessonCalendar = useClassLessonCalendar(detailDataScope, operationalOrganizationId, operationalClassId,
    classRouteFocused && Boolean(cls) && loadedDetailDataScope === detailDataScope);
  const rosterMonthKey = formatMonthKey(rosterMonthValue);
  const rosterMonthEntries = useMemo(() => cls ? rosterPdfMonthEntries(rosterMonthKey, cls.daysOfWeek, {
    paused: lessonCalendar.paused, makeupDates: lessonCalendar.makeupDates,
  }) : [], [cls, rosterMonthKey, lessonCalendar.paused, lessonCalendar.makeupDates]);
  const rosterPreviewDays = useMemo(() => rosterMonthEntries.map((entry) => entry.day), [rosterMonthEntries]);

  const rosterAutoFundamentalsByDay = useMemo(
    () =>
      cls
        ? buildRosterFundamentalsByDay({
            classId: cls.id,
            monthEntries: rosterMonthEntries,
            plans: rosterPlans,
            fallback: [],
          })
        : {},
    [cls, rosterMonthEntries, rosterPlans],
  );
  const rosterFundamentalsByDay = useMemo(
    () =>
      cls
        ? rosterPreviewDays.reduce<Record<number, RosterFundamental[]>>((acc, day) => {
            const auto = rosterAutoFundamentalsByDay[day] ?? [];
            const overrides = rosterFundamentalOverrides[day] ?? {};
            const selected = new Set<RosterFundamental>(auto as RosterFundamental[]);
            (Object.entries(overrides) as [RosterFundamental, boolean][]).forEach(([fundamental, value]) => {
                if (value) {
                  selected.add(fundamental);
                } else {
                  selected.delete(fundamental);
                }
            });
            acc[day] = Array.from(selected);
            return acc;
          }, {})
        : {},
    [cls, rosterAutoFundamentalsByDay, rosterFundamentalOverrides, rosterPreviewDays],
  );
  const hasRosterFundamentalOverrides = useMemo(() => Object.keys(rosterFundamentalOverrides).length > 0, [rosterFundamentalOverrides]);
  const clsId = cls?.id ?? "";
  const clsUnit = cls?.unit ?? "";
  const currentUnit = unit.trim() || clsUnit || "Sem unidade";
  const unitLabel = clsUnit || "Sem unidade";
  const className = cls?.name || "Turma";
  const classAgeBand = cls?.ageBand || ageBand;
  const classGender = cls?.gender || gender;
  const classDays = useMemo(() => cls?.daysOfWeek ?? [], [cls]);
  const classStartTime = cls?.startTime || "-";
  const activeAttendancePhotoScope = cls && session?.user?.id && classRouteFocused && workspaceSection === "attendance" &&
    cls.organizationId === activeOrganization?.id ? detailDataScope : null;
  const currentAttendancePhotoScope = useRef(activeAttendancePhotoScope);
  useLayoutEffect(() => {
    currentAttendancePhotoScope.current = activeAttendancePhotoScope;
    return () => { currentAttendancePhotoScope.current = null; };
  }, [activeAttendancePhotoScope]);
  if (attendancePhotoScope && attendancePhotoScope !== activeAttendancePhotoScope) {
    setAttendancePhotoScope(null);
  }
  const classDuration = cls?.durationMinutes ?? 60;

  const classResponsiveLayout = resolveResponsiveLayout(windowWidth, "dashboard");
  const compactClassWorkspace = !classResponsiveLayout.supportsSplitView;
  const mobileClassWorkspace = classResponsiveLayout.isMobile;
  const scheduleDayLabels = classDays.map((day) => dayNames[day]).filter(Boolean);
  const scheduleDaysLabel = scheduleDayLabels.length <= 1 ? (scheduleDayLabels[0] ?? "Sem dias definidos") : `${scheduleDayLabels.slice(0, -1).join(", ")} e ${scheduleDayLabels.at(-1)}`;
  const scheduleLabel = `${scheduleDaysLabel} · ${classStartTime}`;
  const nextClassDate = useMemo(
    () => calculateCurrentOrNextClassDate(classDays, classStartTime, classDuration),
    [classDays, classDuration, classStartTime],
  );
  const nextClassLabel = nextClassDate ? formatNextClassDate(nextClassDate) : "Não definida";
  const todayLessonDateKey = toLocalDateKey(new Date());
  const defaultLessonDate = useMemo(() => parseClassWorkspaceRouteDate(todayLessonDateKey), [todayLessonDateKey]);
  const referenceLessonDate = resolveClassWorkspaceLessonDate(lessonDate, requestedLessonDate, defaultLessonDate);
  const explicitLessonDate = Boolean(lessonDate || requestedLessonDate);
  const selectedLessonDate = useMemo(() => workspaceSection === "attendance"
    ? resolveAttendanceEntryDate(referenceLessonDate, explicitLessonDate, classDays, lessonCalendar.paused,
      lessonCalendar.makeupDates, lessonCalendar.status === "ready")
    : referenceLessonDate, [classDays, explicitLessonDate, lessonCalendar.paused, lessonCalendar.makeupDates,
      lessonCalendar.status, referenceLessonDate, workspaceSection]);
  const selectedLessonDateKey = selectedLessonDate ? toLocalDateKey(selectedLessonDate) : "";
  useCopilotLesson(useMemo(() => cls?.organizationId && selectedLessonDateKey ? ({
    classId: cls.id, organizationId: cls.organizationId, date: selectedLessonDateKey,
    sport: cls.modality ?? "volleyball", className: cls.name,
    currentPlanId: appliedPlan?.id ?? null, onApplied: setAppliedPlan,
    disabled: isGeneratingPlan || isLoadingLessonPlan,
  }) : null, [cls, selectedLessonDateKey, appliedPlan?.id, isGeneratingPlan, isLoadingLessonPlan]));
  const selectedDatePaused = lessonCalendar.paused.has(selectedLessonDateKey);
  const regularOfflineDate = lessonCalendar.offline && selectedLessonDate && classDays.includes(selectedLessonDate.getDay())
    && !nationalHoliday(selectedLessonDateKey);
  const attendanceDateBlocked = !selectedLessonDate || selectedDatePaused || (!lessonCalendar.pausesAvailable && !regularOfflineDate);
  useEffect(() => {
    if (workspaceSection !== "attendance" || explicitLessonDate || attendanceDateBlocked || !selectedLessonDate ||
      !classRouteFocused || !cls || loadedDetailDataScope !== detailDataScope) return;
    router.setParams({ date: selectedLessonDateKey });
  }, [attendanceDateBlocked, classRouteFocused, cls, detailDataScope, explicitLessonDate, loadedDetailDataScope,
    router, selectedLessonDate, selectedLessonDateKey, workspaceSection]);
  const loadLessonOperationalSnapshot = useCallback(async () => {
    const requestId = lessonOperationalLoadRequestId.current + 1;
    lessonOperationalLoadRequestId.current = requestId;

    if (workspaceSection !== "overview" || !operationalClassId || !operationalOrganizationId || !selectedLessonDateKey) {
      setLessonOperationalSnapshot(null);
      setLessonOperationalLoading(false);
      setLessonOperationalUnavailable(false);
      return;
    }

    setLessonOperationalLoading(true);
    setLessonOperationalUnavailable(false);
    try {
      const [attendance, report] = await Promise.all([
        loadEmbeddedAttendance(operationalClassId, selectedLessonDateKey, resolveAttendanceStudentsForDate),
        getSessionLogByDate(operationalClassId, selectedLessonDateKey, { organizationId: operationalOrganizationId }),
      ]);
      await attendance.assertCurrent();
      if (lessonOperationalLoadRequestId.current !== requestId) return;
      if (attendance.origin.organizationId !== operationalOrganizationId) throw new Error("Organização alterada.");
      const markedStudentIds = new Set(attendance.records.map((record) => record.studentId));
      setLessonOperationalSnapshot({
        dateKey: selectedLessonDateKey,
        classId: operationalClassId,
        organizationId: operationalOrganizationId,
        eligibleStudentCount: attendance.students.length,
        markedStudentCount: attendance.students.filter((student) => markedStudentIds.has(student.id)).length,
        hasReport: Boolean(report),
      });
    } catch {
      if (lessonOperationalLoadRequestId.current !== requestId) return;
      setLessonOperationalSnapshot(null);
      setLessonOperationalUnavailable(true);
    } finally {
      if (lessonOperationalLoadRequestId.current === requestId) {
        setLessonOperationalLoading(false);
      }
    }
  }, [operationalClassId, operationalOrganizationId, selectedLessonDateKey, workspaceSection]);

  const loadRecentTrainingHistory = useCallback(async () => {
    const requestId = recentTrainingLoadRequestId.current + 1;
    recentTrainingLoadRequestId.current = requestId;
    if (workspaceSection !== "overview" || !operationalClassId) {
      setRecentSessionLogs(null);
      return;
    }

    try {
      const logs = await getSessionLogsByClass(operationalClassId, {
        organizationId: operationalOrganizationId,
        limit: 12,
      });
      if (recentTrainingLoadRequestId.current === requestId) {
        setRecentSessionLogs(logs);
      }
    } catch {
      if (recentTrainingLoadRequestId.current === requestId) {
        setRecentSessionLogs([]);
      }
    }
  }, [operationalClassId, operationalOrganizationId, workspaceSection]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return loadLessonOperationalSnapshot();
      return undefined;
    });
    return () => {
      cancelled = true;
      lessonOperationalLoadRequestId.current += 1;
    };
  }, [attendanceSaveRevision, loadLessonOperationalSnapshot]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return loadRecentTrainingHistory();
      return undefined;
    });
    return () => {
      cancelled = true;
      recentTrainingLoadRequestId.current += 1;
    };
  }, [loadRecentTrainingHistory]);

  const embeddedAttendance = useEmbeddedClassAttendance({
    classId: cls?.id ?? String(id ?? ""),
    date: selectedLessonDateKey,
    enabled: workspaceSection === "attendance" && !attendanceDateBlocked && Boolean(cls) && loadedDetailDataScope === detailDataScope,
    onGoToday: (value) => handleLessonDateChange(value),
  });
  useEffect(() => {
    if (Platform.OS === "web" && cls && workspaceSection === "attendance" &&
      loadedDetailDataScope === detailDataScope && !embeddedAttendance.isLoading && !embeddedAttendance.loadFailed) {
      void loadOfflineAttendanceEditor().catch(() => undefined);
    }
  }, [cls, detailDataScope, embeddedAttendance.isLoading, embeddedAttendance.loadFailed, loadedDetailDataScope, workspaceSection]);
  const canManageStudentNfc = (activeOrganization?.role_level ?? 0) >= 50;
  const studentNfcBinding = useStudentNfcBinding({
    organizationId: activeOrganization?.id,
    userId: session?.user?.id,
    canManage: canManageStudentNfc,
  });
  const attendanceHasUnstoredChanges = embeddedAttendance.hasChanges && !embeddedAttendance.isDraftDurable;
  const requestAttendanceAction = useCallback(
    (action: () => void) => {
      if (workspaceSection === "attendance" && attendanceHasUnstoredChanges) {
      pendingAttendanceAction.current = action;
      setShowAttendanceCloseConfirm(true);
      return;
    }
    action();
    },
    [attendanceHasUnstoredChanges, workspaceSection],
  );
  const discardAttendanceChanges = embeddedAttendance.discardChanges;
  const discardAttendanceAndContinue = useCallback(() => {
    const action = pendingAttendanceAction.current;
    pendingAttendanceAction.current = null;
    setShowAttendanceCloseConfirm(false);
    discardAttendanceChanges();
    allowAttendanceNavigation.current = true;
    action?.();
    setTimeout(() => {
      allowAttendanceNavigation.current = false;
    }, 0);
  }, [discardAttendanceChanges]);
  const keepEditingAttendance = useCallback(() => {
    pendingAttendanceAction.current = null;
    setShowAttendanceCloseConfirm(false);
  }, []);

  useEffect(() => {
    if (workspaceSection !== "attendance" || !attendanceHasUnstoredChanges) return;
    const unsubscribe = navigation.addListener("beforeRemove", (event: any) => {
      if (allowAttendanceNavigation.current) return;
      event.preventDefault();
      pendingAttendanceAction.current = () => navigation.dispatch(event.data.action);
      setShowAttendanceCloseConfirm(true);
    });
    return unsubscribe;
  }, [attendanceHasUnstoredChanges, navigation, workspaceSection]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || workspaceSection !== "attendance" || !attendanceHasUnstoredChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [attendanceHasUnstoredChanges, workspaceSection]);
  const selectedLessonWeekday = selectedLessonDate ? (selectedLessonDate.getDay() === 0 ? 7 : selectedLessonDate.getDay()) : undefined;
  const lessonDateLabel = selectedLessonDate ? `${String(selectedLessonDate.getDate()).padStart(2, "0")}/${String(selectedLessonDate.getMonth() + 1).padStart(2, "0")}/${selectedLessonDate.getFullYear()}` : "Próxima aula";
  const currentLessonOperationalSnapshot =
    lessonOperationalSnapshot?.dateKey === selectedLessonDateKey &&
    lessonOperationalSnapshot.classId === operationalClassId &&
    lessonOperationalSnapshot.organizationId === operationalOrganizationId
      ? lessonOperationalSnapshot
      : null;
  const isScheduledLessonDay = selectedLessonDate !== null && (classDays.includes(selectedLessonDate.getDay()) ||
    lessonCalendar.makeupDates.includes(selectedLessonDateKey));
  const showSelectedLesson = !selectedDatePaused && (isScheduledLessonDay || Boolean(appliedPlan) ||
    Boolean(currentLessonOperationalSnapshot?.markedStudentCount || currentLessonOperationalSnapshot?.hasReport));
  const attendanceOperationalStatus = useMemo<ClassOperationalStatus>(() => {
    if (!selectedLessonDateKey) {
      return { state: "pending", label: "Pendente", detail: "Selecione a data da aula." };
    }
    if (lessonOperationalUnavailable) {
      return { state: "unavailable", label: "Não verificada", detail: "Não foi possível verificar a chamada." };
    }
    if (lessonOperationalLoading || !currentLessonOperationalSnapshot) {
      return { state: "loading", label: "Verificando", detail: "Consultando os registros da aula." };
    }
    if (currentLessonOperationalSnapshot.eligibleStudentCount === 0) {
      return { state: "pending", label: "Pendente", detail: "Sem atletas para registrar nesta chamada." };
    }
    if (
      currentLessonOperationalSnapshot.markedStudentCount ===
      currentLessonOperationalSnapshot.eligibleStudentCount
    ) {
      return {
        state: "completed",
        label: "Concluída",
      };
    }
    const remaining =
      currentLessonOperationalSnapshot.eligibleStudentCount -
      currentLessonOperationalSnapshot.markedStudentCount;
    return {
      state: "pending",
      label: "Pendente",
      detail: `${remaining} ${remaining === 1 ? "atleta ainda está" : "atletas ainda estão"} sem registro.`,
    };
  }, [
    currentLessonOperationalSnapshot,
    lessonOperationalLoading,
    lessonOperationalUnavailable,
    selectedLessonDateKey,
  ]);
  const reportOperationalStatus = useMemo<ClassOperationalStatus>(() => {
    if (!selectedLessonDateKey) {
      return { state: "pending", label: "Pendente", detail: "Selecione a data da aula." };
    }
    if (lessonOperationalUnavailable) {
      return { state: "unavailable", label: "Não verificado", detail: "Não foi possível verificar o relatório." };
    }
    if (lessonOperationalLoading || !currentLessonOperationalSnapshot) {
      return { state: "loading", label: "Verificando", detail: "Consultando os registros da aula." };
    }
    return currentLessonOperationalSnapshot.hasReport
      ? { state: "completed", label: "Concluído", detail: "Relatório desta aula registrado." }
      : { state: "pending", label: "Pendente", detail: "Registre o treino realizado." };
  }, [
    currentLessonOperationalSnapshot,
    lessonOperationalLoading,
    lessonOperationalUnavailable,
    selectedLessonDateKey,
  ]);
  const recentTrainingSummaries = useMemo<ClassRecentTrainingSummary[] | null>(() => {
    if (recentSessionLogs === null) return null;
    const seenDates = new Set<string>();
    const summaries: ClassRecentTrainingSummary[] = [];
    recentSessionLogs.forEach((log, index) => {
      const dateKey = String(log.createdAt ?? "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || seenDates.has(dateKey)) return;
      seenDates.add(dateKey);
      summaries.push({
        id: log.id ?? log.clientId ?? `${dateKey}-${index}`,
        dateKey,
        dateLabel: formatShortDate(dateKey),
        title: trainingHistoryTitle(log.activity, log.conclusion),
      });
    });
    return summaries.slice(0, 3);
  }, [recentSessionLogs]);
  const selectLessonDate = useCallback((nextDate: Date) => {
    setIsLoadingLessonPlan(true);
    setLessonDate(nextDate);
    if (Platform.OS === "web" && workspaceSection === "attendance") {
      router.setParams({ date: toLocalDateKey(nextDate) });
    }
  }, [router, workspaceSection]);
  const handleShiftLessonDate = useCallback(
    (direction: -1 | 1) => {
      requestAttendanceAction(() => {
        const baseDate = selectedLessonDate;
        if (!baseDate) return;
        const nextDate = adjacentClassLesson(classDays, baseDate, direction, lessonCalendar.paused, lessonCalendar.makeupDates);
        if (nextDate) selectLessonDate(nextDate);
      });
    },
    [classDays, lessonCalendar.paused, lessonCalendar.makeupDates, requestAttendanceAction, selectedLessonDate, selectLessonDate],
  );
  const handleLessonDateChange = (value: string) => {
    requestAttendanceAction(() => {
      const nextDate = parseIsoDate(value);
      if (nextDate) selectLessonDate(nextDate);
    });
  };
  const classCoachName = clsId ? (coachNameByClass[clsId] ?? "") : "";
  const resolvedCoachName = classCoachName || coachName;

  const colorOptions = useMemo(() => getClassColorOptions(colors, currentUnit), [colors, currentUnit]);
  useMemo(() => {
    if (!clsId) return [];
    const durationValue = parseDurationFromTimeRange(startTime, endTime);
    if (!durationValue) return [];
    const editedSchedule = {
      unit: currentUnit,
      trainingSpace,
      startTime: startTime.trim(),
      durationMinutes: durationValue,
      daysOfWeek,
    };
    return allClasses
      .filter((item) => item.id !== clsId)
      .map((item) => ({
        item,
        sharedDays: getClassScheduleOverlapDays(editedSchedule, item),
      }))
      .filter(({ sharedDays }) => sharedDays.length > 0)
      .map(({ item, sharedDays }) => {
        return `${item.name} (${sharedDays.map((day) => dayNames[day]).join(", ")})`;
      });
  }, [allClasses, clsId, currentUnit, dayNames, daysOfWeek, endTime, parseDurationFromTimeRange, startTime, trainingSpace]);
  const goalSuggestions = useMemo(() => {
    if (!clsUnit) return [];
    const matches = allClasses.filter((item) => item.unit === clsUnit);
    const counts = new Map<string, number>();
    matches.forEach((item) => {
      counts.set(item.goal, (counts.get(item.goal) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([goal]) => goal)
      .filter((goal) => goal && !goals.includes(goal))
      .slice(0, 4);
  }, [allClasses, clsUnit, goals]);
  const goalOptions = useMemo(() => {
    const merged = [...goals, ...goalSuggestions];
    return Array.from(new Set(merged));
  }, [goalSuggestions, goals]);

  useEffect(() => {
    let alive = true;
    const identity = getSessionIdentity();
    const cacheGeneration = getReadCacheGeneration();
    const isCurrent = () => alive && isSessionIdentityCurrent(identity) && cacheGeneration === getReadCacheGeneration();
    (async () => {
      if (authLoading || organizationLoading) { setLoading(true); return; }
      if (!session?.user?.id || !activeOrganization?.id) { if (isCurrent()) { setCls(null); setLoadedDetailDataScope(detailDataScope); setLoading(false); } return; }
      setLoading(true);
      setClassLoadError(false);
      try {
        const dataResult = await measureAsync("screen.classDetails.load.initial", () => getClassById(id, { organizationId: activeOrganization.id }), { screen: "classDetails", classId: id });
        if (isCurrent()) {
          const data = dataResult;
          const nextStartTime = data?.startTime ?? "14:00";
          const nextDuration = data?.durationMinutes ?? 60;
          const nextEndTime = resolveEndTime(nextStartTime, data?.endTime, nextDuration);
          setCls(data);
          setLessonDate(null);
          setAppliedPlan(null);
          setIsLoadingLessonPlan(false);
          setIsGeneratingPlan(false);
          setName(data?.name ?? "");
          setUnit(data?.unit ?? "");
          setTrainingSpace(data?.trainingSpace ?? "");
          setModality(data?.modality ?? "voleibol");
          setAgeBand(data?.ageBand ?? "08-09");
          setGender(data?.gender ?? "misto");
          setStartTime(nextStartTime);
          setEndTime(nextEndTime);
          setDuration(String(parseDurationFromTimeRange(nextStartTime, nextEndTime) ?? nextDuration));
          setDaysOfWeek(data?.daysOfWeek ?? []);
          setGoal(data?.goal ?? "Fundamentos");
          setMvLevel(data?.mvLevel ?? "MV1");
          setCycleStartDate(data?.cycleStartDate ?? "");
          setCycleLengthWeeks(parseCycleLength(data?.cycleLengthWeeks ?? Number.NaN) ?? DEFAULT_CLASS_CYCLE_LENGTH_WEEKS);
          setClassColorKey(data?.colorKey ?? null);
          setCoachNameOverride(data?.id ? (coachNameByClass[data.id] ?? "") : "");
          setLoading(false);
        }
        if (!isCurrent() || !dataResult) return;
        void getClassContactRoster(id, activeOrganization.id).catch(() => []).then((students) => {
          if (!isCurrent()) return;
          setStudentCount(students.length);
          setMissingContactCount(students.filter((student) => getContactPhone(student).status !== "ok").length);
        });
      } catch {
        if (!isCurrent()) return;
        setCls(null);
        setClassLoadError(true);
      } finally {
        if (isCurrent()) {
          setLoadedDetailDataScope(detailDataScope);
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [DEFAULT_CLASS_CYCLE_LENGTH_WEEKS, authLoading, organizationLoading, coachNameByClass, activeOrganization?.id, detailDataScope, detailLoadAttempt, id, parseCycleLength, parseDurationFromTimeRange, resolveEndTime, session?.user?.id]);

  useEffect(() => {
    if (!id || !selectedLessonDateKey) {
      Promise.resolve().then(() => {
        setAppliedPlan(null);
      });
      Promise.resolve().then(() => {
        setIsLoadingLessonPlan(false);
      });
      return;
    }
    let alive = true;
    Promise.resolve().then(() => {
      setIsLoadingLessonPlan(true);
    });
    (async () => {
      try {
        const byDate = await getTrainingPlans({
          classId: id,
          status: "final",
          applyDate: selectedLessonDateKey,
          orderBy: "version_desc",
          limit: 1,
        });
        let plan = byDate[0] ?? null;
        if (!plan && selectedLessonWeekday) {
          const byWeekday = await getTrainingPlans({
            classId: id,
            status: "final",
            applyWeekday: selectedLessonWeekday,
            orderBy: "version_desc",
            limit: 40,
          });
          // A recurring plan has no date of its own. Plans generated/applied
          // for a specific lesson must stay scoped to that lesson date.
          const recurringPlan = byWeekday.find((candidate) => !candidate.applyDate);
          if (recurringPlan) plan = recurringPlan;
        }
        if (alive) setAppliedPlan(plan);
      } catch {
        if (alive) setAppliedPlan(null);
      } finally {
        if (alive) setIsLoadingLessonPlan(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, selectedLessonDateKey, selectedLessonWeekday]);

  const reloadClassStaffHistory = useCallback(async () => {
    const organizationId = cls?.organizationId || activeOrganization?.id || "";
    if (!organizationId || !cls?.id) return;
    setEditStaffHistoryLoading(true);
    try {
      const [timeline, version] = await Promise.all([
        listClassStaffTimeline(organizationId, cls.id),
        getClassStaffVersion(organizationId, cls.id),
      ]);
      setEditStaffTenures(timeline.tenures);
      setEditStaffSubstitutions(timeline.substitutions);
      setEditTransitionSummaries(timeline.summaries);
      setEditStaffVersion(version);
      setEditStaffHistoryAvailable(true);
    } catch (error) {
      if (!isClassStaffHistoryUnavailable(error)) throw error;
      setEditStaffHistoryAvailable(false);
      setEditStaffTenures([]);
      setEditStaffSubstitutions([]);
      setEditTransitionSummaries([]);
    } finally {
      setEditStaffHistoryLoading(false);
    }
  }, [activeOrganization, cls, setEditStaffHistoryAvailable, setEditStaffHistoryLoading, setEditStaffSubstitutions, setEditStaffTenures, setEditStaffVersion, setEditTransitionSummaries]);

  useEffect(() => {
    if (!showEditModal) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (alive) setEditStaffLoading(true);
    });
    (async () => {
      try {
        const organizationId = cls?.organizationId || activeOrganization?.id || "";
        const list = await getClasses();
        const [organizationStaff, directoryMembers] = await Promise.all([
          organizationId && cls?.id
            ? listClassStaffIdentitiesByClassIds({ organizationId, classIds: list.filter((item) => item.organizationId === organizationId).map((item) => item.id) })
            : Promise.resolve([] as ClassStaffAssignment[]),
          organizationId ? listOrgStaffCandidates(organizationId) : Promise.resolve([] as OrgMember[]),
        ]);
        const staff = organizationStaff.filter((assignment) => assignment.classId === cls?.id);
        const members = mergeOrgStaffCandidates(organizationId, directoryMembers, organizationStaff);
        if (alive) {
          const membersById = new Map(members.map((member) => [member.userId, member]));
          const hydratedStaff = staff.map((assignment) => {
            const member = membersById.get(assignment.userId);
            return {
              ...assignment,
              displayName: assignment.displayName?.trim() || member?.displayName || assignment.displayName,
            };
          });
          setAllClasses(list);
          setEditStaff(hydratedStaff);
          setEditStaffBaseline(hydratedStaff);
          setEditStaffCandidates(members.filter((member) => member.roleLevel >= 10));
        }
        await reloadClassStaffHistory().catch(() => undefined);
      } catch {
        if (alive) {
          setAllClasses([]);
          setEditStaff([]);
          setEditStaffBaseline([]);
          setEditStaffCandidates([]);
        }
      } finally {
        if (alive) setEditStaffLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [activeOrganization, cls, reloadClassStaffHistory, showEditModal]);

  useEffect(() => {
    if (!showRosterExportModal || !cls) return;
    let alive = true;
    (async () => {
      try {
        const plans = await getTrainingPlans({ classId: id, organizationId: cls.organizationId });
        if (alive && currentRosterContext.current === rosterRouteContext) {
          setRosterPlans(plans);
        }
      } catch {
        if (alive) {
          setRosterPlans([]);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [cls, id, showRosterExportModal, rosterRouteContext]);

  const resetEditFields = useCallback(() => {
    if (!cls) return;
    const nextStartTime = cls.startTime ?? "14:00";
    const nextDuration = cls.durationMinutes ?? 60;
    const nextEndTime = resolveEndTime(nextStartTime, cls.endTime, nextDuration);
    setName(cls.name ?? "");
    setCoachNameOverride(classCoachName);
    setUnit(cls.unit ?? "");
    setTrainingSpace(cls.trainingSpace ?? "");
    setModality(cls.modality ?? "voleibol");
    setAgeBand(cls.ageBand ?? "08-09");
    setGender(cls.gender ?? "misto");
    setStartTime(nextStartTime);
    setEndTime(nextEndTime);
    setDuration(String(parseDurationFromTimeRange(nextStartTime, nextEndTime) ?? nextDuration));
    setDaysOfWeek(cls.daysOfWeek ?? []);
    setMvLevel(cls.mvLevel ?? "MV1");
    setCycleStartDate(cls.cycleStartDate ?? "");
    setCycleLengthWeeks(parseCycleLength(cls.cycleLengthWeeks ?? Number.NaN) ?? DEFAULT_CLASS_CYCLE_LENGTH_WEEKS);
    const nextAgeBand = cls.ageBand ?? "08-09";
    const nextGoal = cls.goal ?? "Fundamentos";
    const customAgeBandSelected = nextAgeBand.trim().length > 0 && !ageBandOptions.includes(nextAgeBand);
    setAgeBand(nextAgeBand as ClassGroup["ageBand"]);
    setEditCustomAgeBand(customAgeBandSelected ? nextAgeBand : "");
    setShowEditCustomAgeBand(customAgeBandSelected);
    const customGoalSelected = nextGoal.trim().length > 0 && !goalOptions.includes(nextGoal);
    setGoal(nextGoal);
    setEditCustomGoal(customGoalSelected ? nextGoal : "");
    setShowEditCustomGoal(customGoalSelected);
    setEditStaff(editStaffBaseline);
    setFormError("");
  }, [DEFAULT_CLASS_CYCLE_LENGTH_WEEKS, ageBandOptions, classCoachName, cls, editStaffBaseline, goalOptions, parseCycleLength, parseDurationFromTimeRange, resolveEndTime, setName, setCoachNameOverride, setUnit, setTrainingSpace, setModality, setAgeBand, setGender, setStartTime, setEndTime, setDuration, setDaysOfWeek, setMvLevel, setCycleStartDate, setCycleLengthWeeks, setEditCustomAgeBand, setShowEditCustomAgeBand, setGoal, setEditCustomGoal, setShowEditCustomGoal, setFormError, setEditStaff]);

  useEffect(() => {
    if (!classRouteFocused || settings !== "1") { autoOpenedSettingsForClassRef.current = null; return; }
    const requestKey = cls ? `${cls.id}:${requestedSettingsSection}` : null;
    if (!requestKey || autoOpenedSettingsForClassRef.current === requestKey) return;
    autoOpenedSettingsForClassRef.current = requestKey;
    // A route request initializes a closed form; returning must preserve an open draft.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!showEditModal) resetEditFields();
    setShowEditModal(true);
  }, [classRouteFocused, cls, requestedSettingsSection, resetEditFields, settings, showEditModal]);

  const closeEditPickers = useCallback(() => {
    setShowEditCycleLengthPicker(false);
    setShowEditMvLevelPicker(false);
    setShowEditAgeBandPicker(false);
    setShowEditGenderPicker(false);
    setShowEditModalityPicker(false);
    setShowEditGoalPicker(false);
  }, [setShowEditCycleLengthPicker, setShowEditMvLevelPicker, setShowEditAgeBandPicker, setShowEditGenderPicker, setShowEditModalityPicker, setShowEditGoalPicker]);

  const openEditPicker = useCallback(
    (target: "cycle" | "level" | "age" | "gender" | "modality" | "goal") => {
      closeEditPickers();

      const measureAndOpen = (attempt = 0) => {
        const measureRef = target === "cycle" ? editCycleLengthTriggerRef.current : target === "level" ? editMvLevelTriggerRef.current : target === "age" ? editAgeBandTriggerRef.current : target === "gender" ? editGenderTriggerRef.current : target === "modality" ? editModalityTriggerRef.current : editGoalTriggerRef.current;

        measureRef?.measureInWindow((x, y, width, height) => {
          const isReady = width > 0 && height > 0;
          if (isReady) {
            if (target === "cycle") {
              setEditCycleLengthTriggerLayout({ x, y, width, height });
              setShowEditCycleLengthPicker(true);
            } else if (target === "level") {
              setEditMvLevelTriggerLayout({ x, y, width, height });
              setShowEditMvLevelPicker(true);
            } else if (target === "age") {
              setEditAgeBandTriggerLayout({ x, y, width, height });
              setShowEditAgeBandPicker(true);
            } else if (target === "gender") {
              setEditGenderTriggerLayout({ x, y, width, height });
              setShowEditGenderPicker(true);
            } else if (target === "modality") {
              setEditModalityTriggerLayout({ x, y, width, height });
              setShowEditModalityPicker(true);
            } else {
              setEditGoalTriggerLayout({ x, y, width, height });
              setShowEditGoalPicker(true);
            }
            return;
          }

          if (attempt < 3) {
            requestAnimationFrame(() => measureAndOpen(attempt + 1));
          }
        });
      };

      requestAnimationFrame(() => requestAnimationFrame(() => measureAndOpen()));
    },
    [closeEditPickers, editCycleLengthTriggerRef, editMvLevelTriggerRef, editAgeBandTriggerRef, editGenderTriggerRef, editModalityTriggerRef, editGoalTriggerRef],
  );

  const toggleEditPicker = useCallback(
    (target: "cycle" | "level" | "age" | "gender" | "modality" | "goal") => {
      const isOpen = (target === "cycle" && showEditCycleLengthPicker) || (target === "level" && showEditMvLevelPicker) || (target === "age" && showEditAgeBandPicker) || (target === "gender" && showEditGenderPicker) || (target === "modality" && showEditModalityPicker) || (target === "goal" && showEditGoalPicker);

      if (isOpen) {
        closeEditPickers();
        return;
      }

      openEditPicker(target);
    },
    [closeEditPickers, openEditPicker, showEditCycleLengthPicker, showEditMvLevelPicker, showEditAgeBandPicker, showEditGenderPicker, showEditModalityPicker, showEditGoalPicker],
  );

  const handleEditSelectCycleLength = useCallback(
    (value: string | number) => {
    const parsed = typeof value === "number" ? value : Number(value);
    const nextCycleLength = parseCycleLength(parsed);
    if (nextCycleLength) setCycleLengthWeeks(nextCycleLength);
    closeEditPickers();
    },
    [closeEditPickers, parseCycleLength, setCycleLengthWeeks],
  );

  const handleEditSelectMvLevel = useCallback(
    (value: string | number) => {
    setMvLevel(String(value));
    closeEditPickers();
    },
    [closeEditPickers, setMvLevel],
  );

  const handleEditSelectModality = useCallback(
    (value: string | number) => {
    setModality(String(value) as ClassGroup["modality"]);
    closeEditPickers();
    },
    [closeEditPickers, setModality],
  );

  const editBaselineSnapshot = useMemo(() => {
    if (!cls) return null;
    const baselineStartTime = cls.startTime ?? "14:00";
    const baselineDuration = cls.durationMinutes ?? 60;
    const baselineEndTime = resolveEndTime(baselineStartTime, cls.endTime, baselineDuration);
    return {
      ageBand: cls.ageBand ?? "08-09",
      coachName: classCoachName.trim(),
      cycleLengthWeeks: parseCycleLength(cls.cycleLengthWeeks ?? Number.NaN) ?? DEFAULT_CLASS_CYCLE_LENGTH_WEEKS,
      cycleStartDate: cls.cycleStartDate ?? "",
      daysOfWeek: normalizeDaysKey(cls.daysOfWeek ?? []),
      duration: String(parseDurationFromTimeRange(baselineStartTime, baselineEndTime) ?? baselineDuration),
      endTime: baselineEndTime,
      gender: cls.gender ?? "misto",
      goal: cls.goal ?? "Fundamentos",
      modality: cls.modality ?? "voleibol",
      mvLevel: cls.mvLevel ?? "MV1",
      name: cls.name ?? "",
      startTime: baselineStartTime,
      trainingSpace: cls.trainingSpace ?? "",
      unit: cls.unit ?? "",
    };
  }, [DEFAULT_CLASS_CYCLE_LENGTH_WEEKS, classCoachName, cls, parseCycleLength, parseDurationFromTimeRange, resolveEndTime]);

  const editCurrentSnapshot = useMemo(
    () => ({
      ageBand: showEditCustomAgeBand ? editCustomAgeBand.trim() : ageBand,
      coachName: coachNameOverride.trim(),
      cycleLengthWeeks,
      cycleStartDate,
      daysOfWeek: normalizeDaysKey(daysOfWeek),
      duration,
      endTime,
      gender,
      goal: showEditCustomGoal ? editCustomGoal.trim() : goal,
      modality,
      mvLevel,
      name,
      startTime,
      trainingSpace,
      unit,
    }),
    [ageBand, coachNameOverride, cycleLengthWeeks, cycleStartDate, daysOfWeek, duration, editCustomAgeBand, editCustomGoal, endTime, gender, goal, modality, mvLevel, name, showEditCustomAgeBand, showEditCustomGoal, startTime, trainingSpace, unit],
  );

  const editChangeSet = useMemo(() => getClassEditChangeSet({
    baseline: editBaselineSnapshot,
    current: editCurrentSnapshot,
    baselineStaff: editStaffBaseline,
    currentStaff: editStaff,
  }), [editBaselineSnapshot, editCurrentSnapshot, editStaff, editStaffBaseline]);
  const isEditDirty = editChangeSet.dirty;

  const addEditStaff = useCallback((member: OrgMember) => {
    setEditStaff((current) => current.some((assignment) => assignment.userId === member.userId) ? current : [...current, {
      classId: cls?.id ?? id,
      userId: member.userId,
      staffProfileId: member.staffProfileId,
      isPlaceholder: member.isPlaceholder,
      staffRole: "intern",
      displayName: member.displayName,
      photoUrl: null,
    }]);
  }, [cls, id, setEditStaff]);

  const addPlaceholderEditStaff = useCallback((displayName: string, staffRole: ClassStaffAssignment["staffRole"]) => {
    const normalizedName = displayName.trim();
    if (!normalizedName) return;
    const apply = () => setEditStaff((current) => [
      ...current.map((assignment) => staffRole === "head" && assignment.staffRole === "head" ? { ...assignment, staffRole: "assistant" as const } : assignment),
      {
        classId: cls?.id ?? id,
        userId: `draft-staff:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        staffProfileId: null,
        isPlaceholder: true,
        staffRole,
        displayName: normalizedName,
        photoUrl: null,
      },
    ]);
    const currentHead = editStaff.find((assignment) => assignment.staffRole === "head");
    if (staffRole !== "head" || !currentHead) return apply();
    void confirmDialog({ title: "Trocar professor responsável?", message: `${currentHead.displayName || "O responsável atual"} passará para Auxiliar e ${normalizedName} será o novo professor responsável.`, confirmLabel: "Confirmar troca", cancelLabel: "Cancelar", tone: "default", onConfirm: apply });
  }, [cls, confirmDialog, editStaff, id, setEditStaff]);

  const removeEditStaff = useCallback((userId: string) => {
    const member = editStaff.find((assignment) => assignment.userId === userId);
    if (!member) return;
    const displayName = member.displayName?.trim() || "este profissional";
    const roleLabel = member.staffRole === "head"
      ? "professor responsável"
      : member.staffRole === "assistant"
        ? "auxiliar"
        : "estagiário(a)";
    void confirmDialog({
      title: `Encerrar vínculo de ${displayName}?`,
      message: `${displayName} deixará de constar como ${roleLabel} atual. O período anterior será preservado no histórico quando você salvar.`,
      confirmLabel: "Encerrar vínculo",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: () => {
        setEditStaff((current) => current.filter((assignment) => assignment.userId !== userId));
      },
    });
  }, [confirmDialog, editStaff, setEditStaff]);

  const changeEditStaffRole = useCallback((userId: string, role: ClassStaffAssignment["staffRole"]) => {
    const transition = planClassStaffRoleTransition({ assignments: editStaff, userId, nextRole: role });
    if (!transition.changed) return;
    const apply = () => setEditStaff(transition.nextAssignments);
    if (!transition.requiresConfirmation) return apply();
    void confirmDialog({ title: transition.confirmationTitle, message: transition.confirmationMessage, confirmLabel: "Confirmar troca", cancelLabel: "Cancelar", tone: "default", onConfirm: apply });
  }, [confirmDialog, editStaff, setEditStaff]);

  useEffect(() => {
    if (!showEditModal) return;
    requestAnimationFrame(() => {
      if (editContainerRef.current) {
        editContainerRef.current.measureInWindow((x, y) => {
          setEditContainerWindow({ x, y });
        });
      }
      if (editCycleLengthTriggerRef.current) {
        editCycleLengthTriggerRef.current.measureInWindow((x, y, width, height) => {
          setEditCycleLengthTriggerLayout({ x, y, width, height });
        });
      }
      if (editMvLevelTriggerRef.current) {
        editMvLevelTriggerRef.current.measureInWindow((x, y, width, height) => {
          setEditMvLevelTriggerLayout({ x, y, width, height });
        });
      }
      if (editAgeBandTriggerRef.current) {
        editAgeBandTriggerRef.current.measureInWindow((x, y, width, height) => {
          setEditAgeBandTriggerLayout({ x, y, width, height });
        });
      }
      if (editGenderTriggerRef.current) {
        editGenderTriggerRef.current.measureInWindow((x, y, width, height) => {
          setEditGenderTriggerLayout({ x, y, width, height });
        });
      }
      if (editModalityTriggerRef.current) {
        editModalityTriggerRef.current.measureInWindow((x, y, width, height) => {
          setEditModalityTriggerLayout({ x, y, width, height });
        });
      }
      if (editGoalTriggerRef.current) {
        editGoalTriggerRef.current.measureInWindow((x, y, width, height) => {
          setEditGoalTriggerLayout({ x, y, width, height });
        });
      }
    });
  }, [showEditModal]);

  useEffect(() => {
    if (Platform.OS !== "web" || !showEditModal) return;

    let cancelled = false;
    let rafId = 0;
    let cleanupStyles: (() => void) | null = null;

    const applyScrollbarStyles = () => {
      if (cancelled) return;

      const scrollNode = (
        editScrollRef.current as unknown as {
          getScrollableNode?: () => unknown;
        } | null
      )?.getScrollableNode?.();
      const element = (scrollNode ?? editScrollRef.current) as unknown as HTMLElement | null;

      if (!element || typeof element.addEventListener !== "function") {
        rafId = requestAnimationFrame(applyScrollbarStyles);
        return;
      }

      const style = element.style as CSSStyleDeclaration & {
        scrollbarGutter?: string;
      };
      const previous = {
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        scrollbarWidth: style.scrollbarWidth,
        scrollbarColor: style.scrollbarColor,
        scrollbarGutter: style.scrollbarGutter ?? "",
      };

      style.overflowX = "hidden";
      style.overflowY = "scroll";
      style.scrollbarWidth = "thin";
      style.scrollbarColor = `${colors.border} transparent`;
      style.scrollbarGutter = "stable";

      cleanupStyles = () => {
        style.overflowX = previous.overflowX;
        style.overflowY = previous.overflowY;
        style.scrollbarWidth = previous.scrollbarWidth;
        style.scrollbarColor = previous.scrollbarColor;
        style.scrollbarGutter = previous.scrollbarGutter;
      };
    };

    applyScrollbarStyles();

    return () => {
      cancelled = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      cleanupStyles?.();
    };
  }, [colors.border, showEditModal, editContainerWindow]);

  const toggleDay = (value: number) => {
    setDaysOfWeek((prev) => (prev.includes(value) ? prev.filter((day) => day !== value) : [...prev, value]));
  };

  const saveUnit = useCallback(async (): Promise<boolean> => {
    if (!cls) return false;
    const timeValue = startTime.trim();
    if (!isValidTime(timeValue)) {
      setFormError("Horário inválido. Use HH:MM.");
      Vibration.vibrate(40);
      return false;
    }
    const endTimeValue = endTime.trim();
    if (!isValidTime(endTimeValue)) {
      setFormError("Horário de término inválido. Use HH:MM.");
      Vibration.vibrate(40);
      return false;
    }
    const durationValue = parseDurationFromTimeRange(timeValue, endTimeValue);
    if (!durationValue) {
      setFormError("O horário de término deve ser maior que o horário de início.");
      Vibration.vibrate(40);
      return false;
    }
    if (durationValue < 30 || durationValue > 180) {
      setFormError("A duração calculada deve ficar entre 30 e 180 minutos.");
      Vibration.vibrate(40);
      return false;
    }
    const cycleValue = parseCycleLength(cycleLengthWeeks);
    if (!cycleValue) {
      setFormError("Macrociclo inválido. Selecione 36, 40, 44, 48 ou 52 semanas.");
      Vibration.vibrate(40);
      return false;
    }
    setFormError("");
    setSaving(true);
    try {
      if (editChangeSet.detailsChanged) {
        await updateClass(cls.id, {
          name: name.trim() || cls.name,
          unit: unit.trim() || "Rede Esperança",
          unitId: normalizeUnitKey(unit) === normalizeUnitKey(cls.unit) ? cls.unitId : undefined,
          trainingSpace: trainingSpace.trim(),
          modality,
          daysOfWeek,
          goal: showEditCustomGoal ? editCustomGoal.trim() || goal : goal,
          ageBand: (showEditCustomAgeBand ? editCustomAgeBand.trim() || ageBand : ageBand).trim() || cls.ageBand,
          gender,
          startTime: timeValue,
          durationMinutes: durationValue,
          mvLevel,
          cycleStartDate: cycleStartDate || undefined,
          cycleLengthWeeks: cycleValue,
        });
      }
      const organizationId = cls.organizationId || activeOrganization?.id || "";
      const assignments = editStaff.map((member) => ({
        userId: member.userId,
        staffProfileId: member.staffProfileId,
        isPlaceholder: member.isPlaceholder,
        displayName: member.displayName,
        staffRole: member.staffRole,
      }));
      if (editChangeSet.staffChanged && editStaffHistoryAvailable) {
        try {
          const receipt = await applyClassStaffAssignmentsWithHistory({
            organizationId,
            classId: cls.id,
            assignments,
            expectedVersion: editStaffVersion,
          });
          setEditStaffVersion(receipt.version);
        } catch (error) {
          if (!isClassStaffHistoryUnavailable(error)) throw error;
          setEditStaffHistoryAvailable(false);
          await replaceClassStaffAssignments({ organizationId, classId: cls.id, assignments });
        }
      } else if (editChangeSet.staffChanged) {
        await replaceClassStaffAssignments({ organizationId, classId: cls.id, assignments });
      }
      let savedStaff = editStaff;
      if (editChangeSet.staffChanged) {
        try {
          savedStaff = await listClassStaffIdentitiesByClassIds({
            organizationId,
            classIds: [cls.id],
          });
        } catch (error) {
          console.warn("[ClassDetails] Equipe salva, mas não foi possível recarregá-la agora.", error);
        }
      }
      if (editChangeSet.detailsChanged) await setCoachNameForClass(cls.id, coachNameOverride);
      Vibration.vibrate(60);
      const fresh = editChangeSet.detailsChanged ? await getClassById(cls.id) : cls;
      setCls(fresh);
      setClassColorKey(fresh?.colorKey ?? null);
      setEditStaff(savedStaff);
      setEditStaffBaseline(savedStaff);
      if (editChangeSet.staffChanged && editStaffHistoryAvailable) {
        try {
          await reloadClassStaffHistory();
        } catch (error) {
          console.warn("[ClassDetails] Histórico salvo, mas não foi possível recarregá-lo agora.", error);
        }
      }
      return true;
    } finally {
      setSaving(false);
    }
  }, [activeOrganization?.id, ageBand, cls, coachNameOverride, cycleLengthWeeks, cycleStartDate, daysOfWeek, editChangeSet.detailsChanged, editChangeSet.staffChanged, editCustomAgeBand, editCustomGoal, editStaff, editStaffHistoryAvailable, editStaffVersion, endTime, gender, goal, isValidTime, modality, mvLevel, name, parseCycleLength, parseDurationFromTimeRange, reloadClassStaffHistory, setCoachNameForClass, showEditCustomAgeBand, showEditCustomGoal, startTime, trainingSpace, unit]);

  const closeEditModal = useCallback(() => {
    setShowEditModal(false);
    setShowEditActionsMenu(false);
    setShowEditCloseConfirm(false);
    closeEditPickers();
    setShowEditCycleCalendar(false);
    setShowEditCustomAgeBand(false);
    setEditCustomAgeBand("");
    setShowEditCustomGoal(false);
    setEditCustomGoal("");
    resetEditFields();
    if (settings === "1") router.setParams({ settings: undefined, settingsSection: undefined });
  }, [closeEditPickers, resetEditFields, router, settings, setShowEditModal, setShowEditActionsMenu, setShowEditCloseConfirm, setShowEditCycleCalendar, setShowEditCustomAgeBand, setEditCustomAgeBand, setShowEditCustomGoal, setEditCustomGoal]);

  const requestCloseEditModal = useCallback(() => {
    if (isEditDirty) {
      setShowEditCloseConfirm(true);
      return;
    }
    closeEditModal();
  }, [closeEditModal, isEditDirty, setShowEditCloseConfirm]);

  const handleSaveEdit = useCallback(async () => {
    try {
      const saved = await saveUnit();
      if (saved) {
        setShowEditModal(false);
        if (settings === "1") router.setParams({ settings: undefined, settingsSection: undefined });
      }
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error, "Não foi possível salvar as alterações da turma."));
    }
  }, [router, saveUnit, settings, setFormError, setShowEditModal]);

  const handleScheduleStaffSubstitution = useCallback(async (input: {
    absentTenureId: string;
    replacementUserId: string;
    startsOn: string;
    endsOn: string;
    reason: string;
    notes: string;
  }) => {
    const organizationId = cls?.organizationId || activeOrganization?.id || "";
    if (!organizationId || !cls?.id) throw new Error("Turma ou organização inválida.");
    await scheduleClassStaffSubstitution({
      organizationId,
      classId: cls.id,
      absentTenureId: input.absentTenureId,
      replacementUserId: input.replacementUserId,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      reason: input.reason,
      notes: input.notes,
    });
    await reloadClassStaffHistory();
  }, [activeOrganization, cls, reloadClassStaffHistory]);

  const handleRegisterStaffReturn = useCallback(async (substitutionId: string) => {
    const organizationId = cls?.organizationId || activeOrganization?.id || "";
    if (!organizationId) return;
    await registerClassStaffReturn({ organizationId, substitutionId });
    await reloadClassStaffHistory();
  }, [activeOrganization, cls, reloadClassStaffHistory]);

  const handleCancelStaffSubstitution = useCallback(async (substitutionId: string, reason: string) => {
    const organizationId = cls?.organizationId || activeOrganization?.id || "";
    if (!organizationId) return;
    await cancelClassStaffSubstitution({ organizationId, substitutionId, reason });
    await reloadClassStaffHistory();
  }, [activeOrganization, cls, reloadClassStaffHistory]);

  const handleReviseTransitionSummary = useCallback(async (summaryId: string, revisedSummary: string, reason: string) => {
    await reviseClassTransitionSummary({ summaryId, revisedSummary, reason });
    await reloadClassStaffHistory();
  }, [reloadClassStaffHistory]);

  const handleCorrectStaffTenureDates = useCallback(async (tenureId: string, startsOn: string, endsOn: string | null, reason: string) => {
    const organizationId = cls?.organizationId || activeOrganization?.id || "";
    if (!organizationId) return;
    await correctClassStaffTenureDates({ organizationId, tenureId, startsOn, endsOn, datePrecision: "exact", reason });
    await reloadClassStaffHistory();
  }, [activeOrganization, cls, reloadClassStaffHistory]);

  const toggleRosterBooleanOption = useCallback((key: "includeAttendance" | "includeBirthDate" | "includeCourse" | "includeContact") => {
      setRosterExportOptions((prev) => ({
        ...prev,
        [key]: !prev[key],
      }));
  }, []);

  const toggleRosterFundamentalsExport = useCallback(() => {
    setRosterExportOptions((prev) => {
      const nextEnabled = !prev.includeFundamentals;
      if (!nextEnabled) {
        setEditingRosterFundamentalIndex(null);
        setEditingRosterFundamentalValue("");
      }

      return {
        ...prev,
        includeFundamentals: nextEnabled,
      };
    });
  }, []);

  const closeRosterExportModal = useCallback(() => {
    setOpenedRosterContext(null);
  }, []);

  const openRosterMonthPicker = () => {
    setShowRosterMonthPicker(true);
  };

  const toggleRosterFundamentalCell = useCallback(
    (day: number, fundamental: RosterFundamental) => {
      setRosterFundamentalOverrides((prev) => {
        const current = rosterFundamentalsByDay[day]?.includes(fundamental) ?? false;
        const auto = rosterAutoFundamentalsByDay[day]?.includes(fundamental) ?? false;
        const next = !current;
        const dayOverrides = { ...(prev[day] ?? {}) };

        if (next === auto) {
          delete dayOverrides[fundamental];
        } else {
          dayOverrides[fundamental] = next;
        }

        const nextState = { ...prev };
        if (Object.keys(dayOverrides).length) {
          nextState[day] = dayOverrides;
        } else {
          delete nextState[day];
        }
        return nextState;
      });
    },
    [rosterAutoFundamentalsByDay, rosterFundamentalsByDay],
  );
  const beginRosterFundamentalEdit = useCallback(
    (index: number) => {
      setEditingRosterFundamentalIndex(index);
      setEditingRosterFundamentalValue(rosterFundamentalLabels[index] ?? ROSTER_FUNDAMENTALS[index] ?? "");
    },
    [rosterFundamentalLabels],
  );
  const saveRosterFundamentalLabel = useCallback(() => {
    if (editingRosterFundamentalIndex === null) return;
    const targetIndex = editingRosterFundamentalIndex;
    const fallback = ROSTER_FUNDAMENTALS[targetIndex] ?? rosterFundamentalLabels[targetIndex] ?? "";
    const nextValue = editingRosterFundamentalValue.trim() || fallback;
    setRosterFundamentalLabels((prev) => {
      const next = [...prev];
      next[targetIndex] = nextValue;
      return next;
    });
    setEditingRosterFundamentalIndex(null);
    setEditingRosterFundamentalValue("");
  }, [editingRosterFundamentalIndex, editingRosterFundamentalValue, rosterFundamentalLabels]);
  const cancelRosterFundamentalLabelEdit = useCallback(() => {
    setEditingRosterFundamentalIndex(null);
    setEditingRosterFundamentalValue("");
  }, []);
  const clearRosterFundamentalOverrides = useCallback(() => {
    setRosterFundamentalOverrides({});
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      setRosterFundamentalOverrides({});
    });
  }, [rosterMonthValue]);

  useEffect(() => {
    if (!showRosterExportModal) {
      Promise.resolve().then(() => {
        cancelRosterFundamentalLabelEdit();
      });
    }
  }, [cancelRosterFundamentalLabelEdit, showRosterExportModal]);

  useEffect(() => {
    if (!appliedPlan) return;
    void preloadClassPlanPreviewModal();
  }, [appliedPlan]);

  const handleViewAppliedPlan = useCallback(() => {
    if (!appliedPlan) return;
    void preloadClassPlanPreviewModal();
    setPlanPreviewMode("edit");
    setShowPlanPreviewModal(true);
  }, [appliedPlan]);

  const appliedPlanPeriodizationSource = useMemo<ClassPlanPeriodizationSource | undefined>(() => {
    const periodization = appliedPlan?.pedagogy?.periodization;
    if (!periodization) return undefined;

    return {
      weekLabel: periodization.weekNumber ? `Semana ${periodization.weekNumber}` : "Semana do ciclo",
      phaseLabel: periodization.phase || "Fase do ciclo",
      focusLabel: periodization.technicalFocus || periodization.theme || appliedPlan?.pedagogy?.sessionObjective || "Foco da semana",
      loadLabel: periodization.rpeTarget || "Carga não informada",
      roleLabel: "Aula planejada",
      classLevelLabel: cls ? ({ 1: "Iniciante", 2: "Intermediária", 3: "Avançada" } as const)[cls.level] : undefined,
      objectiveLabel: cls?.goal || undefined,
      beforeLabel: cls ? `${({ 1: "Iniciante", 2: "Intermediária", 3: "Avançada" } as const)[cls.level]} · ${cls.goal || "Objetivo não definido"}` : undefined,
      nowLabel: `${periodization.phase || "Fase do ciclo"} · ${periodization.technicalFocus || periodization.theme || "Foco da semana"}`,
      afterLabel: "Edições confirmadas e relatórios orientarão as próximas aulas sem alterar o histórico concluído.",
    };
  }, [appliedPlan, cls]);

  const handleSaveAppliedPlan = useCallback(
    async (draft: TrainingPlan) => {
      if (!cls || !selectedLessonDateKey) {
        throw new Error("Turma ou data da aula indisponível.");
      }
      const latestPlan = await getLatestTrainingPlanByClass(cls.id, {
        organizationId: cls.organizationId ?? null,
      });
      const nowIso = new Date().toISOString();
      const nextPlan = createTrainingPlanVersion({
        classId: cls.id,
        version: Math.max(draft.version ?? 0, latestPlan?.version ?? 0) + 1,
        origin: draft.origin === "auto" ? "edited_auto" : "manual",
        draft: {
          title: draft.title,
          tags: draft.tags,
          warmup: draft.warmup,
          main: draft.main,
          cooldown: draft.cooldown,
          warmupTime: draft.warmupTime,
          mainTime: draft.mainTime,
          cooldownTime: draft.cooldownTime,
        },
        applyDays: [],
        applyDate: selectedLessonDateKey,
        inputHash: draft.inputHash,
        nowIso,
        idPrefix: "plan_edit",
        status: "final",
        generatedAt: draft.generatedAt,
        finalizedAt: nowIso,
        parentPlanId: draft.parentPlanId ?? draft.id,
        previousVersionId: draft.id,
        pedagogy: draft.pedagogy,
      });
      await saveTrainingPlan(nextPlan, {
        organizationId: cls.organizationId ?? undefined,
      });
      setAppliedPlan(nextPlan);
      return nextPlan;
    },
    [cls, selectedLessonDateKey],
  );

  const handleRemoveAppliedPlan = useCallback(async () => {
    if (!cls || !appliedPlan || !selectedLessonDateKey) return;
    if (appliedPlan.applyDate) {
      await deleteTrainingPlansByClassAndDate(cls.id, selectedLessonDateKey, {
        organizationId: cls.organizationId ?? null,
      });
    } else {
      await deleteTrainingPlan(appliedPlan.id, {
        organizationId: cls.organizationId ?? null,
      });
    }
    setAppliedPlan(null);
  }, [appliedPlan, cls, selectedLessonDateKey]);

  const handleOpenPlanning = useCallback(() => {
    const targetClassId = cls?.id ?? id;
    router.push({
      pathname: "/class/[id]/periodization",
      params: {
        id: targetClassId,
        classId: targetClassId,
        month: selectedLessonDateKey?.slice(0, 7),
        unit: cls?.unit ?? "",
        backTo: targetClassId ? `/class/${targetClassId}` : "",
      },
    });
  }, [cls, id, router, selectedLessonDateKey]);

  const handleGeneratePlan = useCallback(async () => {
    if (!cls || !selectedLessonDateKey || isGeneratingPlan) return;
    setIsGeneratingPlan(true);
    try {
      const classPlans = await getClassPlansByClass(cls.id, {
        organizationId: cls.organizationId ?? null,
      });
      const currentClassPlan = resolveClassPlanForSessionDate(classPlans, selectedLessonDateKey);
      const shouldGenerate = await confirmPlanWithoutPeriodization({
        hasPeriodization: Boolean(currentClassPlan),
        confirm: confirmDialog,
        onConfigure: handleOpenPlanning,
      });
      if (!shouldGenerate) return;
      void preloadClassPlanPreviewModal();

      const [students, recentPlans, calendarExceptions] = await Promise.all([
        getStudentsByClass(cls.id),
        getTrainingPlans({
          classId: cls.id,
          status: "final",
          orderBy: "createdat_desc",
          limit: 12,
        }),
        getClassCalendarExceptions(cls.id, {
          organizationId: cls.organizationId ?? null,
        }),
      ]);
      const currentDailyLessonPlan = currentClassPlan ? await getDailyLessonPlanByWeekAndDate(currentClassPlan.id, selectedLessonDateKey) : null;
      const documentSupport = await retrieveDocumentSupportForPlan({
        classGroup: cls,
        sessionDate: selectedLessonDateKey,
        classPlan: currentClassPlan,
        dailyLessonPlan: currentDailyLessonPlan,
      });
      const autoPlanResult = buildAutoPlanForCycleDay({
        classGroup: cls,
        classPlan: currentClassPlan,
        dailyLessonPlan: currentDailyLessonPlan,
        students,
        sessionDate: selectedLessonDateKey,
        recentPlans,
        documentSupport,
        calendarExceptions,
      });
      const latestVersion = recentPlans.reduce((max, plan) => Math.max(max, plan.version ?? 0), 0);
      const generatedPlan = {
        ...convertPedagogicalPackageToTrainingPlan({
          pkg: autoPlanResult.package,
          classId: cls.id,
          sessionDate: selectedLessonDateKey,
          existingPlan: null,
          version: latestVersion + 1,
          pedagogy: {
            decisionTrace: autoPlanResult.decisionTrace,
            sessionPlanningContext: autoPlanResult.sessionPlanningContext,
            readinessState: autoPlanResult.readinessState,
            adaptiveEnvelope: autoPlanResult.adaptiveEnvelope,
            coachGuidance: autoPlanResult.coachGuidance,
            periodization: currentClassPlan
              ? {
                  phase: currentClassPlan.phase,
                  theme: currentClassPlan.theme,
                  technicalFocus: currentClassPlan.technicalFocus,
                  physicalFocus: currentClassPlan.physicalFocus,
                  constraints: currentClassPlan.constraints,
                  rpeTarget: currentClassPlan.rpeTarget,
                  weekNumber: currentClassPlan.weekNumber,
                  startDate: currentClassPlan.startDate,
                }
              : undefined,
          },
        }),
        // Auto-generated plans belong to this lesson only. Repeating them on
        // every class day would make different dates show the same plan.
        applyDays: [],
      };
      await saveTrainingPlan(generatedPlan, {
        organizationId: cls.organizationId ?? undefined,
      });
      setAppliedPlan(generatedPlan);
      setPlanPreviewMode("edit");
      setShowPlanPreviewModal(true);
      showSaveToast({
        message: "Plano preparado para esta aula.",
        variant: "success",
      });
    } catch (error) {
      showSaveToast({
        error,
        message: "Não foi possível preparar o plano agora.",
        variant: "error",
      });
    } finally {
      setIsGeneratingPlan(false);
    }
  }, [cls, confirmDialog, handleOpenPlanning, isGeneratingPlan, selectedLessonDateKey, showSaveToast, setIsGeneratingPlan]);

  if (authLoading || organizationLoading || loading || loadedDetailDataScope !== detailDataScope) {
    return <ScreenLoadingState />;
  }

  if (!cls) {
    return (
      <ClassUnavailableState
        kind={!session?.user?.id || !activeOrganization?.id ? "context" : classLoadError ? "error" : "unavailable"}
        organizationName={activeOrganization?.name}
        onBack={() => router.replace(scopedRoutes.classes)}
        onRetry={() => { setLoading(true); setDetailLoadAttempt(value => value + 1); }}
      />
    );
  }

  const onDelete = async () => {
    if (!cls) return;
    const targetClassId = cls.id;
    try {
      const linkedStudents = await measure("deleteClassStudentPreflight", () =>
        getStudentsByClass(targetClassId, { includeInactive: true })
      );
      if (linkedStudents.length > 0) {
        showSaveToast({
          variant: "error",
          message: `${linkedStudents.length} atleta(s) permanecem vinculados. Mova-os para outra turma ou mantenha esta turma como histórico.`,
        });
        return;
      }
    } catch (error) {
      showSaveToast({
        error,
        variant: "error",
        message: "Não foi possível confirmar se a turma está vazia.",
      });
      return;
    }
    Vibration.vibrate([0, 80, 60, 80]);
    setShowEditModal(false);
    setShowEditCloseConfirm(false);
    confirm({
      title: "Excluir turma vazia?",
      message:
        "Isso remove planejamentos e chamadas da turma. Cadastros de atletas não são apagados por esta ação.",
      confirmLabel: "Excluir",
      cancelLabel: "Cancelar",
      undoLabel: "Desfazer",
      undoMessage: "Sua turma será apagada em {seconds}...",
      delayMs: 8000,
      onOptimistic: () => {
        // Keep state unchanged; deletion is committed only after undo window.
      },
      onConfirm: async () => {
        try {
          await measure("deleteClassCascade", () => deleteClassCascade(targetClassId));
          logAction("Excluir turma", { classId: targetClassId });
          router.replace(scopedRoutes.classes);
        } catch (error) {
          showSaveToast({
            error,
            variant: "error",
            message: "Não foi possível excluir a turma.",
          });
        }
      },
      onUndo: async () => {
        // Nothing to revert locally because removal happens after the undo window.
      },
    });
  };

  const handleExportRoster = () => {
    if (!cls || cls.id !== id || cls.organizationId !== activeOrganization?.id ||
        loadedDetailDataScope !== detailDataScope || currentRosterContext.current !== rosterRouteContext) return;
    setRosterPlans([]);
    setRosterExportOptions(buildRosterExportOptions());
    setRosterPdfClassName(className);
    setRosterPdfUnitLabel(unitLabel);
    setRosterExportTab("lista");
    setOpenedRosterContext(rosterRouteContext);
  };

  const handleSelectClassColor = async (value: string | null) => {
    if (!cls || classColorSaving) return;
    const previous = classColorKey;
    setClassColorKey(value);
    setClassColorSaving(true);
    try {
      await updateClassColor(cls.id, value);
      setCls((prev) => (prev ? { ...prev, colorKey: value ?? "" } : prev));
    } catch {
      setClassColorKey(previous ?? null);
      Alert.alert("Falha ao atualizar cor", "Tente novamente.");
    } finally {
      setClassColorSaving(false);
    }
  };

  const exportRosterPdf = async (format: RosterPdfFormat) => {
    const useQr = format === "qr";
    if (!cls || !isRosterExportCurrent()) return;
    if (lessonCalendar.status !== "ready") {
      if (lessonCalendar.status === "error") lessonCalendar.retry();
      showSaveToast({ message: "Consultando o calendário da turma. Tente novamente em instantes." });
      return;
    }
    try {
      const options = rosterExportOptions;
      const includeAttendance = options.includeAttendance;
      const monthKey = formatMonthKey(rosterMonthValue);
      const { first, next } = rosterMonthBounds(monthKey);
      const staffScope = { organizationId: cls.organizationId, classIds: [cls.id] };
      const [allStudents, records, heads, staff] = await Promise.all([
        getStudentsByClass(cls.id, { organizationId: cls.organizationId, includeInactive: true }),
        (useQr || includeAttendance)
          ? getAttendanceExportRecords({ organizationId: cls.organizationId, classIds: [cls.id], startIso: first, endIso: next })
          : [],
        listClassHeadsByClassIds(staffScope),
        listClassStaffIdentitiesByClassIds(staffScope),
      ]);
      if (!isRosterExportCurrent()) return;
      const eligibleStudents = resolveClassRosterExportStudents(allStudents);
      const list = useQr ? orderAttendancePhotoRoster(eligibleStudents) : eligibleStudents;
      const exportDate = new Date().toLocaleDateString("pt-BR");
      const timeParts = parseTime(classStartTime);
      const timeLabel = timeParts ? formatTimeRange(timeParts.hour, timeParts.minute, classDuration) : classStartTime;
      const monthLabel = formatMonthLabel(rosterMonthValue);
      const monthEntries = rosterPdfMonthEntries(monthKey, classDays, lessonCalendar, records.map(record => record.date));
      const monthDays = monthEntries.map(entry => entry.day);
      const attendanceByStudent = new Map<string, Record<number, "P" | "F">>();
      for (const record of records) {
        const marks = attendanceByStudent.get(record.studentId) ?? {};
        marks[Number(record.date.slice(-2))] = record.status === "presente" ? "P" : "F";
        attendanceByStudent.set(record.studentId, marks);
      }
      const periodizationLabel = getBlockForToday(cls);
      const plans = useQr || rosterPlans.length ? rosterPlans : await getTrainingPlans({ classId: cls.id, organizationId: cls.organizationId });
      if (!isRosterExportCurrent()) return;
      if (!useQr && !rosterPlans.length) {
        setRosterPlans(plans);
      }
      const fundamentals = [...rosterFundamentalLabels];
      const autoFundamentalsByDay = buildRosterFundamentalsByDay({
        classId: cls.id,
        monthEntries,
        plans,
        fallback: getSuggestedFundamentalsForClass(cls),
      });
      const fundamentalsByDay = monthEntries.reduce<Record<number, RosterFundamental[]>>((acc, entry) => {
        const auto = autoFundamentalsByDay[entry.day] ?? [];
        const overrides = rosterFundamentalOverrides[entry.day] ?? {};
        const selected = new Set<RosterFundamental>(auto as RosterFundamental[]);
        (Object.entries(overrides) as [RosterFundamental, boolean][]).forEach(([fundamental, value]) => {
          if (value) {
            selected.add(fundamental);
          } else {
            selected.delete(fundamental);
          }
        });
        acc[entry.day] = Array.from(selected);
        return acc;
      }, {});
      const rows = list.map((student, index) => {
        const contact = getContactPhone(student);
        const contactLabel = contact.status === "ok" ? (contact.source === "guardian" ? "Resp." : "Aluno") : contact.status === "missing" ? "Sem tel" : "Telefone inválido";
        const contactPhone = contact.status === "ok" ? formatPhoneDisplay(contact.phoneDigits) : "";
        return {
          index: index + 1,
          studentName: student.name,
          birthDate: useQr ? "" : formatBirthDate(student.birthDate),
          collegeCourse: options.includeCourse ? (student.collegeCourse ?? "") : "",
          contactLabel: options.includeContact ? contactLabel : "",
          contactPhone: options.includeContact ? contactPhone : "",
          ...(includeAttendance ? rosterPdfAttendance(monthDays, attendanceByStudent.get(student.id)) : {}),
        };
      });

      const photoMetadata = useQr ? buildAttendanceSheetMetadata(cls.id, cls.organizationId, monthKey, monthDays, list.map(student => student.id)) : null;
      const attendanceSheet = useQr ? {
        qrUrl: buildMonthlyAttendanceUrl(cls.id, cls.organizationId, monthKey, photoMetadata),
        photoCompatible: Boolean(photoMetadata),
        institutionLabel: activeOrganization?.name,
      } : undefined;
      if (!isRosterExportCurrent()) return;
      const data = {
        title: "Lista de chamada",
        className: rosterPdfClassName.trim() || className,
        ageBand: classAgeBand,
        unitLabel: rosterPdfUnitLabel.trim() || unitLabel,
        daysLabel: formatDays(classDays),
        timeLabel,
        monthLabel,
        exportDate,
        mode: "full" as const,
        includeAttendance,
        totalStudents: list.length,
        monthDays,
        fundamentals,
        fundamentalKeys: [...ROSTER_FUNDAMENTALS],
        fundamentalsByDay,
        includeBirthDate: options.includeBirthDate,
        includeCourse: options.includeCourse,
        includeContact: options.includeContact,
        includeFundamentals: options.includeFundamentals,
        periodizationLabel,
        coachName: resolveRosterProfessorNames(cls, heads, staff),
        rows,
        attendanceSheet,
      };

      const fileName = (useQr ? "QR - " : "") + buildClassRosterPdfFileName({
        className,
        monthLabel,
        includeAttendance,
        startTime: classStartTime,
        daysLabel: classDays.map((day) => dayNames[day]).filter(Boolean).join(" e "),
      });

      const webDocument = Platform.OS === "web"
        ? await import("../../src/pdf/pdf-runtime").then(({ ClassRosterDocument }) => <ClassRosterDocument data={data} />)
        : undefined;
      const printTemplate = attendanceSheet && !webDocument ? await import("../../src/pdf/templates/attendance-sheet") : null;
      if (!isRosterExportCurrent()) return;
      await exportPdf({
        html: webDocument ? "" : attendanceSheet && printTemplate ? printTemplate.attendanceSheetHtml(data, attendanceSheet) : classRosterHtml(data),
        fileName,
        webDocument,
        printSize: printTemplate?.attendanceSheetPageSize,
      });
      if (!isRosterExportCurrent()) return;
      logAction("Exportar lista da turma", {
        classId: cls.id,
        month: monthKey,
        includeAttendance,
      });
    } catch {
      if (isRosterExportCurrent()) Alert.alert("Falha ao exportar lista", "Tente novamente.");
    }
  };

  const downloadRosterPdf = async (format: RosterPdfFormat) => {
    setRosterPdfBusy(format);
    try {
      await exportRosterPdf(format);
    } finally {
      setRosterPdfBusy(null);
    }
  };

  const exportAttendancePeriodXlsx = async (monthValue = rosterMonthValue) => {
    if (!cls || !isRosterExportCurrent()) return;
    try {
      const monthKey = formatMonthKey(monthValue);
      const [list, records] = await Promise.all([
        getStudentsByClass(cls.id, { organizationId: cls.organizationId, includeInactive: true }),
        getAttendanceByClass(cls.id, { organizationId: cls.organizationId }),
      ]);
      if (!isRosterExportCurrent()) return;
      const studentById = new Map(list.map((student) => [student.id, student]));
      const periodRows = records
        .filter((record) => record.date.startsWith(monthKey))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((record) => {
          const student = studentById.get(record.studentId);
          return [record.date.split("-").reverse().join("/"), cls.name, student?.name ?? "Aluno não localizado", student ? (student.membershipStatus === "inactive" ? "Inativo" : "Ativo") : "Não localizado", record.status === "presente" ? "Presente" : "Faltou"];
        });

      const fileName = `chamada-${slugify(cls.name)}-${monthKey}.xlsx`;
      await exportWorkbookXlsx({
        fileName,
        dialogTitle: "Exportar chamadas do período",
        sheets: [
          {
            name: "Chamadas",
            rows: [["Data", "Turma", "Atleta", "Situação", "Presença"], ...periodRows],
            options: {
              freezeHeaderRow: true,
              autoFilterHeaderRow: true,
              columnWidths: [13, 24, 28, 16, 14],
            },
          },
        ],
      });
      if (!isRosterExportCurrent()) return;
      showSaveToast({
        message: `${periodRows.length} registro(s) exportado(s) em XLSX.`,
        variant: "success",
      });
    } catch (error) {
      if (!isRosterExportCurrent()) return;
      showSaveToast({
        error,
        message: "Não foi possível exportar as chamadas em XLSX.",
        variant: "error",
      });
    }
  };

  const handleRosterMonthChange = (value: string) => {
    setRosterMonthValue(value);
  };

  const shiftRosterMonth = (direction: -1 | 1) => {
    setRosterMonthValue((current) => {
      const date = parseIsoDate(current) ?? new Date();
      const next = new Date(date.getFullYear(), date.getMonth() + direction, 1);
      const year = next.getFullYear();
      const month = String(next.getMonth() + 1).padStart(2, "0");
      return `${year}-${month}-01`;
    });
  };

  const handleWhatsAppGroup = async () => {
    if (!cls) return;
    const list = await getStudentsByClass(cls.id);
    const validContacts = list
      .map((student) => {
        const contact = getContactPhone(student);
        return { student, contact };
      })
      .filter((item) => item.contact.status === "ok")
      .map((item) => ({
        studentName: item.student.name,
        phone: item.contact.phoneDigits,
        source: item.contact.source as "guardian" | "student",
      }));

    if (validContacts.length === 0) {
      Alert.alert("Nenhum telefone válido encontrado", "Adicione telefones dos responsáveis ou alunos (com DDD) para usar o WhatsApp.");
      return;
    }

    setAvailableContacts(validContacts);
    setSelectedContactIndex(-1);
    setContactSearch("");

    // Suggest template based on context
    const suggestedTemplate = getSuggestedTemplate({ screen: "class" });
    setSelectedTemplateId(suggestedTemplate);

    // Generate template message if enabled
    if (defaultMessageEnabled) {
      const nextClassDate = calculateNextClassDate(daysOfWeek);
      const message = renderTemplate(suggestedTemplate, {
        coachName: resolvedCoachName,
        className: name || cls.name,
        unitLabel,
        dateLabel: new Date().toLocaleDateString("pt-BR"),
        nextClassDate: nextClassDate ? formatNextClassDate(nextClassDate) : "",
        nextClassTime: startTime,
        groupInviteLink: groupInviteLinks[cls.id] || "",
      });
      setCustomWhatsAppMessage(message);
    } else {
      setCustomWhatsAppMessage("");
    }

    setCustomFields({});
    setClassWhatsAppTemplatesOpen(false);
    setShowWhatsAppSettingsModal(true);
  };

  const sendWhatsAppMessage = async () => {
    if (availableContacts.length === 0 || selectedContactIndex < 0) {
      Alert.alert("Selecione um contato", "Por favor, escolha um contato para enviar a mensagem.");
      return;
    }
    const selectedContact = availableContacts[selectedContactIndex];
    if (!selectedContact) return;

    // Usar mensagem customizada se fornecida, se não usar padrão
    let messageText = customWhatsAppMessage.trim();
    if (!messageText) {
      messageText = getDefaultMessage("global", {
        className,
        unitLabel,
        enabledOverride: defaultMessageEnabled,
      });
    }

    const url = buildWaMeLink(selectedContact.phone, messageText);
    await openWhatsApp(url);
    setShowWhatsAppSettingsModal(false);
    setCustomWhatsAppMessage(""); // Limpar a mensagem customizada após envio
  };

  const handleOpenSession = () => {
    requestAttendanceAction(() => {
      if (appliedPlan) {
        setPlanPreviewMode("edit");
        setShowPlanPreviewModal(true);
        return;
      }
      router.push({ pathname: "/class/[id]/planning", params: { id } });
    });
  };

  const handleSelectWorkspaceSection = (section: ClassWorkspaceSection) => {
    if (section === workspaceSection) return;
    requestAttendanceAction(() => {
      // Leave an implicit entry unresolved until the scoped schedule confirms the date.
      const attendanceDate = explicitLessonDate || showSelectedLesson || selectedDatePaused ? selectedLessonDate : null;
      setLessonDate(section === "overview" ? null : attendanceDate);
      setWorkspaceSection(section);
      router.setParams({ section, date: section === "attendance" && attendanceDate ? toLocalDateKey(attendanceDate) : undefined });
    });
  };

  const handleOpenAttendance = () => handleSelectWorkspaceSection("attendance");

  const handleOpenReport = () => {
    if (Platform.OS === "web" && typeof document !== "undefined" && typeof HTMLElement !== "undefined" && document.activeElement instanceof HTMLElement) reportReturnFocusRef.current = document.activeElement;
    requestAttendanceAction(() => setShowReportModal(true));
  };

  const handleOpenReportHistory = () => {
    requestAttendanceAction(() => {
      setHistoryReportDate(null);
      setReportHistoryScope(reportHistoryScopeKey);
    });
  };

  const handleCloseReportHistory = () => {
    setReportHistoryScope(null);
    setHistoryReportDate(null);
    void loadLessonOperationalSnapshot();
    void loadRecentTrainingHistory();
  };

  const handleBackToReportHistory = () => {
    setHistoryReportDate(null);
    reportHistory.reload();
  };

  const handleCloseReport = () => {
    setShowReportModal(false);
    void loadLessonOperationalSnapshot();
    void loadRecentTrainingHistory();
  };

  const restoreReportFocus = () => {
    const target = reportReturnFocusRef.current;
    reportReturnFocusRef.current = null;
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    requestAnimationFrame(() => {
      if (document.activeElement === document.body && target?.isConnected && target.getClientRects().length && !target.closest('[inert], [aria-hidden="true"]')) target.focus({ preventScroll: true });
    });
  };

  const handleOpenRecentTraining = (dateKey: string) => {
    if (Platform.OS === "web" && typeof document !== "undefined" && typeof HTMLElement !== "undefined" && document.activeElement instanceof HTMLElement) reportReturnFocusRef.current = document.activeElement;
    requestAttendanceAction(() => {
      const trainingDate = parseIsoDate(dateKey);
      if (!trainingDate) return;
      setLessonDate(trainingDate);
      setShowReportModal(true);
    });
  };

  const handleSaveEmbeddedAttendance = async () => {
    try {
      const result = await embeddedAttendance.save();
      if (!result) return;
      if (result.status === "queued") smartSync.scheduleSyncAfterWrite();
      setAttendanceSaveRevision(revision => revision + 1);
      showSaveToast({
        message: result.status === "queued" ? "Chamada salva no dispositivo. Será enviada quando a internet voltar." : "Chamada sincronizada.",
        variant: result.status === "queued" ? "warning" : "success",
      });
    } catch (error) {
      showSaveToast({ error, variant: "error" });
    }
  };

  const openAttendancePhoto = activeAttendancePhotoScope ? () => setAttendancePhotoScope(activeAttendancePhotoScope) : undefined;
  const readAttendancePhotoRoster = async (code: AttendancePhotoCode) => {
    if (code.classId !== cls.id || code.organizationId !== cls.organizationId) {
      throw new AttendancePhotoError("A folha é de outra turma.");
    }
    const identity = getSessionIdentity();
    const isCurrent = () => isSessionIdentityCurrent(identity) && currentAttendancePhotoScope.current === activeAttendancePhotoScope;
    if (!identity.userId || !activeAttendancePhotoScope || !isCurrent()) throw new AttendancePhotoError("Abra a chamada da turma novamente.");
    const students = await getStudentsByClass(code.classId, { organizationId: code.organizationId, includeInactive: true });
    if (!isCurrent()) throw new AttendancePhotoError("Abra a chamada da turma novamente.");
    const roster = orderAttendancePhotoRoster(resolveClassRosterExportStudents(students));
    if (!matchesAttendancePhotoRoster(code, roster.map(student => student.id))) {
      throw new AttendancePhotoError("A lista da turma mudou desde a impressão. Gere um novo PDF para identificar as linhas com segurança.");
    }
    return roster.map(({ id, name }) => ({ id, name }));
  };

  const openAttendancePhotoDate = (dateKey: string) => {
    if (dateKey === selectedLessonDateKey) return true;
    const nextDate = parseClassWorkspaceRouteDate(dateKey);
    if (!nextDate || attendanceHasUnstoredChanges || embeddedAttendance.isSaving) return false;
    selectLessonDate(nextDate);
    return true;
  };

  const applyAttendancePhoto = async (dateKey: string, marks: readonly AttendancePhotoStatus[], isReviewCurrent: () => boolean) => {
    if (!session?.user?.id || !activeAttendancePhotoScope || lessonCalendar.paused.has(dateKey) || dateKey > todayLessonDateKey) return null;
    const applied = await embeddedAttendance.stagePhotoStatuses({
      classId: cls.id, organizationId: cls.organizationId, userId: session.user.id, date: dateKey,
    }, marks, () => currentAttendancePhotoScope.current === activeAttendancePhotoScope && isReviewCurrent());
    if (applied) showSaveToast({ message: "Marcações preenchidas. Confira e salve a chamada." });
    return applied;
  };

  const handleOpenVisualTech = () => {
    if (!cls) return;
    router.push({
      pathname: "/class/[id]/visual-tech",
      params: { id: cls.id, date: selectedLessonDateKey, plan: appliedPlan?.id ?? "" },
    });
  };

  const handleOpenScouting = () => {
    if (!cls) return;
    navigateToDetailRoute({ router, navigationState: () => navigation.getState(), href: { pathname: "/class/[id]/scouting", params: { id: cls.id } } });
  };

  const handleOpenStudents = () => {
    router.push({ pathname: "/class/[id]/students", params: { id } });
  };

  const makeupFromDate = lessonCalendar.makeups.find(row => row.originalDate === selectedLessonDateKey);
  const makeupOnDate = lessonCalendar.makeups.find(row => row.date === selectedLessonDateKey);
  const canScheduleMakeup = (activeOrganization?.role_level ?? 0) >= 50 && Boolean(activeOrganization?.id)
    && lessonCalendar.status === "ready" && (Boolean(makeupFromDate) || isHolidayLesson(cls, selectedLessonDateKey, selectedDatePaused
      ? { class_id: cls.id, date: selectedLessonDateKey, reason: lessonCalendar.paused.get(selectedLessonDateKey) } : undefined));
  const sheetScope = detailDataScope + selectedLessonDateKey;
  const makeupDetail = makeupOnDate
    ? <Text style={{ color: colors.muted }}>Reposição de {formatShortDate(makeupOnDate.originalDate)} · {makeupOnDate.startTime}</Text>
    : makeupFromDate || canScheduleMakeup ? (
      <View style={{ gap: spacing.xs, alignItems: "flex-start" }}>
        {makeupFromDate ? <Text style={{ color: colors.muted }}>Feriado · Reposição em {formatShortDate(makeupFromDate.date)} às {makeupFromDate.startTime}</Text> : null}
        {canScheduleMakeup ? <Button variant="outline" label={makeupFromDate ? "Ver reposição" : "Agendar reposição"}
          onPress={() => setMakeupSheetScope(sheetScope)} /> : null}
      </View>
    ) : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      {canScheduleMakeup && activeOrganization && classRouteFocused && makeupSheetScope === sheetScope ?
        <HolidayMakeupSheet key={sheetScope} organizationId={activeOrganization.id} classes={[cls]} initialClassId={cls.id}
          originalDate={selectedLessonDateKey} onClose={() => setMakeupSheetScope(null)}
          onSaved={() => { setMakeupSheetScope(null); lessonCalendar.retry(); showSaveToast({ message: "Reposição agendada.", variant: "success" }); }}
          onOpenAttendance={row => {
            setMakeupSheetScope(null);
            requestAttendanceAction(() => {
              setLessonDate(parseClassWorkspaceRouteDate(row.date));
              setWorkspaceSection("attendance");
              router.setParams({ section: "attendance", date: row.date });
            });
          }} /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScreenPageHeader
          title={className}
          onBreadcrumbNavigate={requestAttendanceAction}
          titleAccessory={<ClassGenderBadge gender={classGender} size="md" />}
          onBack={() => requestAttendanceAction(() => {
            const calendar = calendarReturnRoute(calendarSource, calendarDate, calendarUnit);
            if (calendar) navigateBackToCalendar({ router, href: calendar, navigationState: navigation.getState(), originKey: calendarOriginKey });
            else navigateBackOrReplace({ router, fallback: scopedRoutes.classes });
          })}
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Editar turma"
              onPress={() => {
                resetEditFields();
                setShowEditModal(true);
              }}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: colors.secondaryBg,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <GoAtletaIcon name="pencil" size={18} color={colors.text} />
            </Pressable>
            </View>
          }
          contentStyle={{
            paddingTop: mobileClassWorkspace ? 8 : 16,
            paddingBottom: mobileClassWorkspace ? 6 : 8,
          }}
        >
          <ClassContextStrip colors={colors} compact={compactClassWorkspace} mobile={mobileClassWorkspace} unitLabel={unitLabel} scheduleLabel={scheduleLabel} studentCount={studentCount} nextClassLabel={nextClassLabel} />
        </ScreenPageHeader>

      <ScrollView
        ref={editScrollRef}
        contentContainerStyle={{
          gap: mobileClassWorkspace ? 10 : 16,
            paddingBottom: mobileClassWorkspace ? Math.max(insets.bottom + 132, 148) : Math.max(insets.bottom + 220, 236),
          paddingHorizontal: 16,
          paddingTop: 0,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <ClassOperationsWorkspace
          colors={colors}
          compact={compactClassWorkspace}
          compactNavigationOpen={classNavigationOpen}
          onCompactNavigationOpenChange={setClassNavigationOpen}
          showCompactNavigationFab={false}
          activeSection={workspaceSection}
          onSelectSection={handleSelectWorkspaceSection}
          attendanceContent={({ dense }) => attendanceDateBlocked ? (
            <View style={{ gap: spacing.md }}>
              <ClassLessonDateNavigator colors={colors} dateLabel={lessonDateLabel}
                onPrevious={() => handleShiftLessonDate(-1)} onNext={() => handleShiftLessonDate(1)}
                onOpenCalendar={() => setShowLessonDatePicker(true)} calendarAccessibilityLabel="Selecionar data da chamada" />
              <Text style={{ color: colors.muted }} accessibilityLiveRegion="polite">
                {selectedDatePaused || lessonCalendar.status === "ready" ? "Sem aula nesta data." : lessonCalendar.status === "error" ? "Não foi possível consultar o calendário da turma." : "Consultando calendário…"}
              </Text>
              {!selectedDatePaused && lessonCalendar.status === "error" ? <Button label="Tentar novamente" onPress={lessonCalendar.retry} /> : null}
              {openAttendancePhoto ? <Button variant="outline" label="Importar chamada" onPress={openAttendancePhoto} /> : null}
              {makeupDetail}
            </View>
          ) : (
            <ClassAttendanceWorkspacePanel
              colors={colors}
              compact={compactClassWorkspace}
              mobile={mobileClassWorkspace}
              dense={dense}
              dateLabel={lessonDateLabel}
              students={embeddedAttendance.students}
              statusById={embeddedAttendance.statusById}
              detailsById={embeddedAttendance.detailsById}
              markedCount={embeddedAttendance.markedCount}
              hasPersistedAttendance={embeddedAttendance.hasPersistedAttendance}
              hasChanges={embeddedAttendance.hasChanges}
              isLoading={embeddedAttendance.isLoading}
              isSaving={embeddedAttendance.isSaving}
              loadFailed={embeddedAttendance.loadFailed}
              error={embeddedAttendance.error}
              draftStatus="Rascunho salvo neste dispositivo"
              draftStatusVisible={embeddedAttendance.hasChanges && embeddedAttendance.isDraftDurable}
              onRetry={embeddedAttendance.loadFailed ? () => void embeddedAttendance.reload() : undefined}
              onDiscardDraft={embeddedAttendance.draftConflict ? discardAttendanceChanges : undefined}
              onPrevious={() => handleShiftLessonDate(-1)}
              onNext={() => handleShiftLessonDate(1)}
              onOpenCalendar={() => setShowLessonDatePicker(true)}
              onOpenReport={handleOpenReport}
              onImportPhoto={openAttendancePhoto}
              onSetStatus={embeddedAttendance.setStudentStatus}
              onSetDetails={embeddedAttendance.setStudentDetails}
              onSave={() => void handleSaveEmbeddedAttendance()}
              onBindStudentNfc={canManageStudentNfc ? studentNfcBinding.bindStudentTag : undefined}
              nfcBindingStudentId={studentNfcBinding.scanningStudentId}
            />
          )}
          scheduleLabel={scheduleLabel}
          lessonDateLabel={lessonDateLabel}
          lessonCalendarDetail={makeupDetail}
          isPastLessonDate={Boolean(selectedLessonDateKey) && selectedLessonDateKey < todayLessonDateKey}
          showSelectedLesson={showSelectedLesson}
          showLessonOperations={selectedLessonDateKey <= todayLessonDateKey}
          appliedPlan={appliedPlan}
          isLoadingLessonPlan={isLoadingLessonPlan}
          onPreviousLesson={() => handleShiftLessonDate(-1)}
          onNextLesson={() => handleShiftLessonDate(1)}
          onOpenLessonCalendar={() => setShowLessonDatePicker(true)}
          onViewPlan={handleViewAppliedPlan}
          onGeneratePlan={handleGeneratePlan}
          isGeneratingPlan={isGeneratingPlan}
          attendanceStatus={attendanceOperationalStatus}
          hasActiveStudents={currentLessonOperationalSnapshot?.eligibleStudentCount !== 0}
          reportStatus={reportOperationalStatus}
          recentTrainings={recentTrainingSummaries}
          onOpenSession={handleOpenSession}
          onOpenAttendance={handleOpenAttendance}
          onOpenReport={handleOpenReport}
          onOpenReportHistory={handleOpenReportHistory}
          onOpenRecentTraining={handleOpenRecentTraining}
          onOpenPlanning={handleOpenPlanning}
          onOpenVisualTech={handleOpenVisualTech}
          onOpenScouting={handleOpenScouting}
          onOpenStudents={handleOpenStudents}
          onExportRoster={handleExportRoster}
          onOpenWhatsApp={handleWhatsAppGroup}
        />
      </ScrollView>

        <FloatingSaveBar
          visible={workspaceSection === "attendance" && !attendanceDateBlocked && embeddedAttendance.hasChanges && !embeddedAttendance.draftPendingSync}
          label="Salvar chamada"
          loading={embeddedAttendance.isSaving}
          loadingLabel="Salvando chamada..."
          disabled={embeddedAttendance.isLoading || embeddedAttendance.isSaving || embeddedAttendance.loadFailed || embeddedAttendance.draftConflict}
          onPress={() => void handleSaveEmbeddedAttendance()}
          bottom={insets.bottom + 18}
        />

        {compactClassWorkspace && !classNavigationOpen && !showReportModal && !showReportHistory && !showEditModal && !showRosterExportModal && !showWhatsAppSettingsModal && !attendancePhotoScope ? (
          <ClassNavigationFab
            colors={colors}
            bottom={resolveCopilotCompanionFabBottom(insets.bottom)}
            onPress={() => setClassNavigationOpen(true)}
          />
        ) : null}

        <ConfirmCloseOverlay visible={showAttendanceCloseConfirm} title="Chamada não salva" message="Descarte as alterações ou continue editando." cancelLabel="Continuar editando" discardLabel="Descartar" showConfirmAction={false} onConfirm={discardAttendanceAndContinue} onDiscard={discardAttendanceAndContinue} onCancel={keepEditingAttendance} />

        {activeAttendancePhotoScope && attendancePhotoScope === activeAttendancePhotoScope ? (
          <Suspense fallback={null}>
            <AttendancePhotoModal key={attendancePhotoScope} className={cls.name} currentDate={selectedLessonDateKey}
              today={todayLessonDateKey} paused={lessonCalendar.paused}
              attendanceLoading={embeddedAttendance.isLoading || lessonCalendar.status === "loading"}
              photoReady={embeddedAttendance.photoReady && !attendanceDateBlocked && lessonCalendar.status === "ready"}
              statusById={embeddedAttendance.statusById} onReadRoster={readAttendancePhotoRoster} onOpenDate={openAttendancePhotoDate}
              onApply={applyAttendancePhoto} onClose={() => setAttendancePhotoScope(null)} />
          </Suspense>
        ) : null}

      <ModalSheet
        visible={showReportModal}
        onClose={handleCloseReport}
        dialogLabel="Relatório da aula"
        onExited={restoreReportFocus}
        position="center"
        cardStyle={[
          reportModalCardStyle,
          {
            height: compactClassWorkspace ? "94%" : "88%",
            overflow: "hidden",
          },
        ]}
      >
          {showReportModal ? <SessionScreen embeddedReport embeddedDate={selectedLessonDateKey} onCloseEmbeddedReport={handleCloseReport} /> : null}
      </ModalSheet>

      <ModalSheet visible={showReportHistory} onClose={handleCloseReportHistory} position="center"
        cardStyle={[reportModalCardStyle, { height: mobileClassWorkspace ? "94%" : 660, overflow: "hidden" }]}>
        {showReportHistory ? <View key={reportHistoryScopeKey} style={{ flex: 1, minHeight: 0 }}>
          <View style={{ flex: 1, minHeight: 0, display: historyReportDate ? "none" : "flex" }}>
            <ClassReportHistory colors={colors} inputBackground={mode === "dark" ? "#121c30" : colors.inputBg}
              compact={mobileClassWorkspace} className={className} active={!historyReportDate}
              entries={reportHistory.entries} loading={reportHistory.loading} error={reportHistory.error}
              onRetry={reportHistory.reload} onOpenReport={setHistoryReportDate} onClose={handleCloseReportHistory} />
          </View>
          {historyReportDate ? <SessionScreen key={historyReportDate} embeddedReport embeddedDate={historyReportDate}
            onBackEmbeddedReport={handleBackToReportHistory} onCloseEmbeddedReport={handleCloseReportHistory} /> : null}
        </View> : null}
      </ModalSheet>

      {appliedPlan && cls ? (
        <Suspense
          fallback={
            <ModalSheet
              visible={showPlanPreviewModal}
              onClose={() => setShowPlanPreviewModal(false)}
              position="center"
              containerPadding={splitPlanPreviewLayout ? 8 : 0}
              cardStyle={[
                planPreviewLoadingCardStyle,
                {
                  width: splitPlanPreviewLayout ? "94%" : "100%",
                  maxWidth: splitPlanPreviewLayout ? 1200 : "100%",
                  height: splitPlanPreviewLayout ? "90%" : "100%",
                  maxHeight: splitPlanPreviewLayout ? 840 : "100%",
                  borderRadius: splitPlanPreviewLayout ? 18 : 0,
                  borderWidth: splitPlanPreviewLayout ? 1 : 0,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                  paddingBottom: 0,
                  marginBottom: 0,
                  gap: 0,
                },
              ]}
            >
              <View
                style={{
                  minHeight: 56,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                  <Text
                    style={{
                      flex: 1,
                      color: colors.text,
                      fontSize: compactUiMetrics.titleFontSize,
                      fontWeight: "800",
                    }}
                  >
                  Plano da aula
                </Text>
                <Pressable
                  onPress={() => setShowPlanPreviewModal(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Fechar plano"
                  style={({ pressed }) => ({
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    borderWidth: 1,
                    borderColor: colors.border,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: pressed ? 0.72 : 1,
                  })}
                >
                  <GoAtletaIcon name="close" size={20} color={colors.text} />
                </Pressable>
              </View>
              <View
                accessibilityLiveRegion="polite"
                accessibilityRole="progressbar"
                style={{
                  flex: 1,
                  minHeight: 0,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.backgroundSubtle,
                  gap: 10,
                  padding: 24,
                }}
              >
                <ActivityIndicator size="small" color={colors.primaryBg} />
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 15,
                      fontWeight: "800",
                    }}
                  >
                  Abrindo plano…
                </Text>
              </View>
            </ModalSheet>
          }
        >
            <ClassPlanPreviewModal visible={showPlanPreviewModal} onClose={() => setShowPlanPreviewModal(false)} plan={appliedPlan} classGroup={cls} lessonDate={selectedLessonDateKey} coachName={resolvedCoachName} initialMode={planPreviewMode} periodizationSource={appliedPlanPeriodizationSource} onSavePlan={handleSaveAppliedPlan} onRemovePlan={handleRemoveAppliedPlan} />
        </Suspense>
      ) : null}
      </KeyboardAvoidingView>

      <ModalSheet visible={showEditModal} onClose={requestCloseEditModal} position="center" cardStyle={[editModalCardStyle, { height: Platform.OS === "web" ? "92%" : "96%" }]}>
        <View
          ref={editContainerRef}
          onLayout={() => {
            editContainerRef.current?.measureInWindow((x, y) => {
              setEditContainerWindow({ x, y });
            });
          }}
          style={{ flex: 1, minHeight: 0, gap: 12, position: "relative" }}
        >
          <ConfirmCloseOverlay visible={showEditCloseConfirm} onCancel={() => setShowEditCloseConfirm(false)} onConfirm={closeEditModal} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border, zIndex: 20 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ fontSize: compactUiMetrics.titleFontSize, lineHeight: compactUiMetrics.titleLineHeight, fontWeight: "800", color: colors.text }}>Editar turma</Text>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <Text style={{ color: colors.muted, fontSize: 13 }}>{`${cls?.name || "Turma"}${cls?.unit ? ` · ${cls.unit}` : ""}`}</Text>
                {gender ? <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.secondaryBg }}><Text style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>{gender === "feminino" ? "Feminino" : gender === "masculino" ? "Masculino" : "Misto"}</Text></View> : null}
              </View>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Mais ações da turma" onPress={() => setShowEditActionsMenu((current) => !current)} style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg, borderWidth: 1, borderColor: colors.border }}>
                <GoAtletaIcon name="ellipsisHorizontal" size={19} color={colors.text} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Fechar edição da turma" onPress={requestCloseEditModal} style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg, borderWidth: 1, borderColor: colors.border }}>
                <GoAtletaIcon name="close" size={20} color={colors.text} />
              </Pressable>
            </View>
            {showEditActionsMenu ? (
              <View style={{ position: "absolute", right: 46, top: 44, minWidth: 170, padding: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, zIndex: 30, shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10 }}>
                <Pressable accessibilityRole="button" onPress={() => { setShowEditActionsMenu(false); void onDelete(); }} style={{ minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 9 }}>
                  <GoAtletaIcon name="trash" size={18} color={colors.dangerText} />
                  <Text style={{ color: colors.dangerText, fontSize: 13, fontWeight: "700" }}>Excluir turma</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          <View style={{ flex: 1, minHeight: 0, position: "relative" }}>
            <ScrollView
              ref={settingsScrollRef}
              style={[
                { width: "100%", flex: 1 },
                Platform.OS === "web"
                  ? ({
                      overflowX: "hidden",
                      overflowY: "scroll",
                      scrollbarWidth: "thin",
                      scrollbarColor: `${colors.border} transparent`,
                      scrollbarGutter: "stable",
                    } as any)
                  : null,
              ]}
              contentContainerStyle={{
                gap: 10,
                paddingBottom: 24,
                paddingRight: 8,
              }}
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={closeEditPickers}
              showsVerticalScrollIndicator
            >
              <ModernClassEditModalBody
                initialSection={settings === "1" ? requestedSettingsSection : "basics"}
                onInitialSectionLayout={y => settingsScrollRef.current?.scrollTo({ y, animated: false })}
                renderPickers={false}
                leftColumnFooter={editStaffHistoryAvailable ? (
                  <ClassStaffHistoryPanel
                    loading={editStaffHistoryLoading}
                    tenures={editStaffTenures}
                    substitutions={editStaffSubstitutions}
                    summaries={editTransitionSummaries}
                    candidates={editStaffCandidates}
                    onSchedule={handleScheduleStaffSubstitution}
                    onReturn={handleRegisterStaffReturn}
                    onCancel={handleCancelStaffSubstitution}
                    onReviseSummary={handleReviseTransitionSummary}
                    onCorrectDates={handleCorrectStaffTenureDates}
                  />
                ) : null}
              editContainerRef={editContainerRef}
              editCycleLengthTriggerRef={editCycleLengthTriggerRef}
              editMvLevelTriggerRef={editMvLevelTriggerRef}
              editAgeBandTriggerRef={editAgeBandTriggerRef}
              editGenderTriggerRef={editGenderTriggerRef}
              editModalityTriggerRef={editModalityTriggerRef}
              editGoalTriggerRef={editGoalTriggerRef}
              layouts={{
                editContainerWindow,
                editCycleLengthTriggerLayout,
                editMvLevelTriggerLayout,
                editAgeBandTriggerLayout,
                editGenderTriggerLayout,
                editModalityTriggerLayout,
                editGoalTriggerLayout,
              }}
              pickers={{
                showEditCycleLengthPicker,
                showEditMvLevelPicker,
                showEditAgeBandPicker,
                showEditGenderPicker,
                showEditModalityPicker,
                showEditGoalPicker,
                showEditCycleLengthPickerContent,
                showEditMvLevelPickerContent,
                showEditAgeBandPickerContent,
                showEditGenderPickerContent,
                showEditModalityPickerContent,
                showEditGoalPickerContent,
                editCycleLengthPickerAnimStyle,
                editMvLevelPickerAnimStyle,
                editAgeBandPickerAnimStyle,
                editGenderPickerAnimStyle,
                editModalityPickerAnimStyle,
                editGoalPickerAnimStyle,
                showEditCycleCalendar,
              }}
              fields={{
                editName: name,
                setEditName: setName,
                editUnit: unit,
                setEditUnit: setUnit,
                editTrainingSpace: trainingSpace,
                setEditTrainingSpace: setTrainingSpace,
                editColorOptions: colorOptions,
                editColorKey: classColorKey,
                handleSelectEditColor: handleSelectClassColor,
                editStartTime: startTime,
                setEditStartTime: setStartTime,
                normalizeTimeInput,
                editEndTime: endTime,
                setEditEndTime: setEndTime,
                editDuration: duration,
                editCycleStartDate: cycleStartDate,
                setEditCycleStartDate: setCycleStartDate,
                editCycleLengthWeeks: cycleLengthWeeks,
                editMvLevel: mvLevel,
                editAgeBand: ageBand,
                setEditAgeBand: setAgeBand,
                editShowCustomAgeBand: showEditCustomAgeBand,
                editCustomAgeBand,
                setEditCustomAgeBand,
                editGender: gender,
                editModality: modality,
                editGoal: goal,
                editCustomGoal,
                setEditCustomGoal,
                setEditGoal: setGoal,
                editDays: daysOfWeek,
                toggleEditDay: toggleDay,
                editFormError: formError,
                editSaving: saving,
                isEditDirty,
                editStaff,
                editStaffBaseline,
                editStaffCandidates,
                editStaffLoading,
                editShowCustomGoal: showEditCustomGoal,
              }}
              options={{
                dayNames,
                cycleLengthOptions,
                ageBandOptions,
                genderOptions: genderOptions.map((value) => ({
                  value,
                    label: value === "misto" ? "Misto" : value === "feminino" ? "Feminino" : "Masculino",
                })),
                modalityOptions,
                mvLevelOptions,
                goalOptions,
                classNameOptions: allClasses.filter((item) => item.id !== cls?.id).map((item) => item.name),
                unitOptions: allClasses.map((item) => item.unit),
                organizationId: activeOrganization?.id,
                trainingSpaceOptions: allClasses.map((item) => item.trainingSpace ?? ""),
                  customOptionLabel: "Personalizar",
              }}
              actions={{
                closeAllPickers: closeEditPickers,
                toggleEditPicker,
                handleEditSelectCycleLength,
                handleEditSelectMvLevel,
                handleEditSelectAgeBand: (value) => {
                  const selected = String(value);
                  if (selected === "Personalizar") {
                    setShowEditCustomAgeBand(true);
                    setEditCustomAgeBand(ageBandOptions.includes(ageBand) ? "" : ageBand);
                  } else {
                    setShowEditCustomAgeBand(false);
                    setEditCustomAgeBand(selected);
                    setAgeBand(selected as ClassGroup["ageBand"]);
                  }
                  closeEditPickers();
                },
                handleEditSelectGender: (value) => {
                    setGender(String(value) as ClassGroup["gender"]);
                  closeEditPickers();
                },
                handleEditSelectModality,
                addEditStaff,
                addPlaceholderEditStaff,
                removeEditStaff,
                changeEditStaffRole,
                handleEditSelectGoal: (value) => {
                  const selected = String(value);
                  if (selected === "Personalizar") {
                    setShowEditCustomGoal(true);
                    setEditCustomGoal(goal && goalOptions.includes(goal) ? "" : goal);
                  } else {
                    setShowEditCustomGoal(false);
                    setEditCustomGoal(selected);
                    setGoal(selected);
                  }
                  closeEditPickers();
                },
                saveEditClass: handleSaveEdit,
                handleDeleteClass: onDelete,
                setShowEditCycleCalendar,
              }}
            />
            </ScrollView>
          </View>

          <View style={{ paddingTop: 12, paddingBottom: 4, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: isCompactEditModal ? "column-reverse" : "row", alignItems: isCompactEditModal ? "stretch" : "center", justifyContent: "space-between", gap: 10 }}>
            <Pressable accessibilityRole="button" onPress={resetEditFields} disabled={!isEditDirty || saving} style={{ minHeight: 42, justifyContent: "center", paddingHorizontal: 6, opacity: isEditDirty && !saving ? 1 : 0.45 }}>
              <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" }}>Descartar alterações</Text>
            </Pressable>
            <View style={{ width: isCompactEditModal ? "100%" : 250 }}>
              <Button label={saving ? "Salvando..." : "Salvar alterações"} onPress={handleSaveEdit} disabled={saving || !name.trim() || !isEditDirty} loading={saving} />
            </View>
          </View>

          <ClassEditModalPickers
            editContainerRef={editContainerRef}
            editCycleLengthTriggerRef={editCycleLengthTriggerRef}
            editMvLevelTriggerRef={editMvLevelTriggerRef}
            editAgeBandTriggerRef={editAgeBandTriggerRef}
            editGenderTriggerRef={editGenderTriggerRef}
            editModalityTriggerRef={editModalityTriggerRef}
            editGoalTriggerRef={editGoalTriggerRef}
            layouts={{
              editContainerWindow,
              editCycleLengthTriggerLayout,
              editMvLevelTriggerLayout,
              editAgeBandTriggerLayout,
              editGenderTriggerLayout,
              editModalityTriggerLayout,
              editGoalTriggerLayout,
            }}
            pickers={{
              showEditCycleLengthPicker,
              showEditMvLevelPicker,
              showEditAgeBandPicker,
              showEditGenderPicker,
              showEditModalityPicker,
              showEditGoalPicker,
              showEditCycleLengthPickerContent,
              showEditMvLevelPickerContent,
              showEditAgeBandPickerContent,
              showEditGenderPickerContent,
              showEditModalityPickerContent,
              showEditGoalPickerContent,
              editCycleLengthPickerAnimStyle,
              editMvLevelPickerAnimStyle,
              editAgeBandPickerAnimStyle,
              editGenderPickerAnimStyle,
              editModalityPickerAnimStyle,
              editGoalPickerAnimStyle,
              showEditCycleCalendar,
            }}
            fields={{
              editName: name,
              setEditName: setName,
              editUnit: unit,
              setEditUnit: setUnit,
              editTrainingSpace: trainingSpace,
              setEditTrainingSpace: setTrainingSpace,
              editColorOptions: colorOptions,
              editColorKey: classColorKey,
              handleSelectEditColor: handleSelectClassColor,
              editStartTime: startTime,
              setEditStartTime: setStartTime,
              normalizeTimeInput,
              editEndTime: endTime,
              setEditEndTime: setEndTime,
              editDuration: duration,
              editCycleStartDate: cycleStartDate,
              setEditCycleStartDate: setCycleStartDate,
              editCycleLengthWeeks: cycleLengthWeeks,
              editMvLevel: mvLevel,
              editAgeBand: ageBand,
              setEditAgeBand: setAgeBand,
              editShowCustomAgeBand: showEditCustomAgeBand,
              editCustomAgeBand,
              setEditCustomAgeBand,
              editGender: gender,
              editModality: modality,
              editGoal: goal,
              editCustomGoal,
              setEditCustomGoal,
              setEditGoal: setGoal,
              editDays: daysOfWeek,
              toggleEditDay: toggleDay,
              editFormError: formError,
              editSaving: saving,
              isEditDirty,
              editStaff,
              editStaffBaseline,
              editStaffCandidates,
              editStaffLoading,
              editShowCustomGoal: showEditCustomGoal,
            }}
            options={{
              dayNames,
              cycleLengthOptions,
              ageBandOptions,
              genderOptions: genderOptions.map((value) => ({
                value,
                label: value === "misto" ? "Misto" : value === "feminino" ? "Feminino" : "Masculino",
              })),
              modalityOptions,
              mvLevelOptions,
              goalOptions,
              trainingSpaceOptions: allClasses.map((item) => item.trainingSpace ?? ""),
              customOptionLabel: "Personalizar",
            }}
            actions={{
              closeAllPickers: closeEditPickers,
              toggleEditPicker,
              handleEditSelectCycleLength,
              handleEditSelectMvLevel,
              handleEditSelectAgeBand: (value) => {
                const selected = String(value);
                if (selected === "Personalizar") {
                  setShowEditCustomAgeBand(true);
                  setEditCustomAgeBand(ageBandOptions.includes(ageBand) ? "" : ageBand);
                } else {
                  setShowEditCustomAgeBand(false);
                  setEditCustomAgeBand(selected);
                  setAgeBand(selected as ClassGroup["ageBand"]);
                }
                closeEditPickers();
              },
              handleEditSelectGender: (value) => {
                setGender(String(value) as ClassGroup["gender"]);
                closeEditPickers();
              },
              handleEditSelectModality,
              addEditStaff,
              addPlaceholderEditStaff,
              removeEditStaff,
              changeEditStaffRole,
              handleEditSelectGoal: (value) => {
                const selected = String(value);
                if (selected === "Personalizar") {
                  setShowEditCustomGoal(true);
                  setEditCustomGoal(goal && goalOptions.includes(goal) ? "" : goal);
                } else {
                  setShowEditCustomGoal(false);
                  setEditCustomGoal(selected);
                  setGoal(selected);
                }
                closeEditPickers();
              },
              saveEditClass: handleSaveEdit,
              handleDeleteClass: onDelete,
              setShowEditCycleCalendar,
            }}
          />
        </View>
      </ModalSheet>

      <DatePickerModal visible={showLessonDatePicker} value={selectedLessonDateKey} onChange={handleLessonDateChange} onClose={() => setShowLessonDatePicker(false)} closeOnSelect initialViewMode="day" />

      <DatePickerModal visible={showEditCycleCalendar} value={cycleStartDate} onChange={(value) => setCycleStartDate(value)} onClose={() => setShowEditCycleCalendar(false)} closeOnSelect={false} initialViewMode="day" />

      <ModalSheet
        visible={showRosterExportModal}
        onClose={closeRosterExportModal}
        dialogLabel="Exportar lista de chamada"
        onExited={() => {
          if (Platform.OS === "web" && classRouteFocused && compactClassWorkspace) {
            document.getElementById("class-navigation-fab")?.focus({ preventScroll: true });
          }
        }}
        position="center"
        cardStyle={[rosterModalCardStyle, { overflow: "hidden" }]}
      >
        <View style={{ flexShrink: 1, minHeight: 0 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Exportar lista de chamada</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>

              <Pressable
                onPress={closeRosterExportModal}
                accessibilityRole="button"
                accessibilityLabel="Fechar exportação da lista"
                style={{
                  height: 38,
                  width: 38,
                  borderRadius: 19,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.secondaryBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <GoAtletaIcon name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>

          <UnderlineTabs
            accessibilityLabel="Seções da exportação"
            items={ROSTER_EXPORT_TABS}
            value={rosterExportTab}
            onChange={value => setRosterExportTab(value === "configuracoes" ? "configuracoes" : "lista")}
          />
          <ScrollView
            key={rosterExportTab}
            nativeID={`roster-export-panel-${rosterExportTab}`}
            role="tabpanel"
            aria-labelledby={`roster-export-tab-${rosterExportTab}`}
            style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
            contentContainerStyle={{
              gap: 14,
              paddingBottom: 18,
              paddingTop: 14,
            }}
          >
          {rosterExportTab === "lista" ? <>
          <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12, color: colors.muted, fontWeight: "600" }}>Mês da lista</Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Pressable
                onPress={() => shiftRosterMonth(-1)}
                accessibilityRole="button"
                accessibilityLabel="Mês anterior"
                hitSlop={8}
                style={{
                  width: 44,
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 12,
                  backgroundColor: colors.inputBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <GoAtletaIcon name="chevronBack" size={20} color={colors.muted} />
              </Pressable>
              <Pressable
                onPress={openRosterMonthPicker}
                accessibilityRole="button"
                accessibilityLabel="Escolher mês da lista"
                style={{
                  flex: 1,
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 10,
                  borderRadius: 12,
                  backgroundColor: colors.inputBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                  <Text
                    style={{
                      color: colors.text,
                      fontWeight: "700",
                      textAlign: "center",
                    }}
                  >
                  {formatMonthLabel(rosterMonthValue)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => shiftRosterMonth(1)}
                accessibilityRole="button"
                accessibilityLabel="Próximo mês"
                hitSlop={8}
                style={{
                  width: 44,
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 12,
                  backgroundColor: colors.inputBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <GoAtletaIcon name="chevronForward" size={20} color={colors.muted} />
              </Pressable>
            </View>
          </View>

          {rosterExportOptions.includeFundamentals && hasRosterFundamentalOverrides ? (
            <View style={{ alignItems: "flex-end" }}>
              <Pressable
                onPress={clearRosterFundamentalOverrides}
                style={{
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 999,
                  backgroundColor: colors.secondaryBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 11,
                      fontWeight: "700",
                    }}
                  >
                  Limpar ajustes
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
              padding: 10,
              gap: 8,
              backgroundColor: colors.inputBg,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                  Matriz de fundamentos
                </Text>
                  <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>{rosterExportOptions.includeFundamentals ? "Vai para o PDF e pode ser editada." : "Fora do PDF e bloqueada para edição."}</Text>
              </View>
              <Pressable
                onPress={toggleRosterFundamentalsExport}
                accessibilityRole="switch"
                aria-checked={rosterExportOptions.includeFundamentals}
                accessibilityState={{ checked: rosterExportOptions.includeFundamentals }}
                accessibilityLabel="Incluir matriz de fundamentos no PDF"
                style={{
                  width: 54,
                  height: 30,
                  alignItems: rosterExportOptions.includeFundamentals ? "flex-end" : "flex-start",
                  justifyContent: "center",
                  padding: 3,
                  borderRadius: 999,
                    backgroundColor: rosterExportOptions.includeFundamentals ? colors.primaryBg : colors.secondaryBg,
                  borderWidth: 1,
                    borderColor: rosterExportOptions.includeFundamentals ? colors.primaryBg : colors.border,
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                      backgroundColor: rosterExportOptions.includeFundamentals ? colors.primaryText : colors.muted,
                  }}
                />
              </Pressable>
            </View>
            <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator
              contentContainerStyle={{ flexGrow: 1 }}
              style={{ opacity: rosterExportOptions.includeFundamentals ? 1 : 0.42 }}>
              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  overflow: "hidden",
                  backgroundColor: colors.card,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: colors.secondaryBg,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  }}
                >
                  <Text
                    style={{
                      width: 132,
                      paddingVertical: 8,
                      paddingHorizontal: 8,
                      fontSize: 10,
                      fontWeight: "700",
                      color: colors.text,
                      borderRightWidth: 1,
                      borderRightColor: colors.border,
                    }}
                  >
                    Fundamento
                  </Text>
                  {rosterPreviewDays.map((day) => (
                    <Text
                      key={`matrix-head-${day}`}
                      style={{
                        width: 28,
                        paddingVertical: 8,
                        textAlign: "center",
                        fontSize: 10,
                        fontWeight: "700",
                        color: colors.text,
                        borderRightWidth: 1,
                        borderRightColor: colors.border,
                      }}
                    >
                      {day}
                    </Text>
                  ))}
                </View>

                {rosterFundamentalLabels.map((fundamentalLabel, index) => {
                  const fundamentalKey = ROSTER_FUNDAMENTALS[index] ?? fundamentalLabel;
                    const isEditing = rosterExportOptions.includeFundamentals && editingRosterFundamentalIndex === index;
                  return (
                    <View
                      key={`matrix-row-${fundamentalKey}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                          borderBottomWidth: index === rosterFundamentalLabels.length - 1 ? 0 : 1,
                        borderBottomColor: colors.border,
                      }}
                    >
                      {isEditing ? (
                        <View
                          style={{
                            width: 132,
                            paddingVertical: 7,
                            paddingHorizontal: 8,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 6,
                            borderRightWidth: 1,
                            borderRightColor: colors.border,
                            backgroundColor: colors.card,
                          }}
                        >
                          <TextInput
                            autoFocus
                            value={editingRosterFundamentalValue}
                            onChangeText={setEditingRosterFundamentalValue}
                            onSubmitEditing={saveRosterFundamentalLabel}
                            onBlur={saveRosterFundamentalLabel}
                            blurOnSubmit
                            placeholder="Nome do fundamento"
                            placeholderTextColor={colors.muted}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              padding: 0,
                              margin: 0,
                              fontSize: 10,
                              color: colors.text,
                            }}
                          />
                        </View>
                      ) : (
                        <Pressable
                          disabled={!rosterExportOptions.includeFundamentals}
                          onPress={() => beginRosterFundamentalEdit(index)}
                          style={{
                            width: 132,
                            paddingVertical: 7,
                            paddingHorizontal: 8,
                            borderRightWidth: 1,
                            borderRightColor: colors.border,
                            backgroundColor: colors.card,
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: 10,
                              color: colors.text,
                            }}
                          >
                            {fundamentalLabel}
                          </Text>
                        </Pressable>
                      )}
                      {rosterPreviewDays.map((day) => {
                        const active = rosterFundamentalsByDay[day]?.includes(fundamentalKey) ?? false;
                        return (
                          <Pressable
                            key={`matrix-${fundamentalKey}-${day}`}
                            disabled={!rosterExportOptions.includeFundamentals}
                            onPress={() => toggleRosterFundamentalCell(day, fundamentalKey)}
                            accessibilityRole="checkbox"
                            aria-checked={active}
                            accessibilityLabel={`${fundamentalLabel}, dia ${day}`}
                            accessibilityState={{
                              checked: active,
                              disabled: !rosterExportOptions.includeFundamentals,
                            }}
                            style={{
                              width: 28,
                              minHeight: 28,
                              alignItems: "center",
                              justifyContent: "center",
                              borderRightWidth: 1,
                              borderRightColor: colors.border,
                              backgroundColor: active ? colors.primaryBg : colors.card,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: "800",
                                color: active ? colors.primaryText : colors.muted,
                              }}
                            >
                              {active ? "X" : ""}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
          </> : <>
            <View style={{ flexDirection: windowWidth < 620 ? "column" : "row", gap: 12 }}>
              {[
                { label: "Nome da turma no PDF", value: rosterPdfClassName, change: setRosterPdfClassName, placeholder: className },
                { label: "Unidade no PDF", value: rosterPdfUnitLabel, change: setRosterPdfUnitLabel, placeholder: unitLabel },
              ].map(field => (
                <View key={field.label} style={{ flexGrow: 1, flexBasis: windowWidth < 620 ? "auto" : 0, minWidth: 0, gap: 4 }}>
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>{field.label}</Text>
                  <View style={{ justifyContent: "center", minHeight: 50, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg }}>
                    <TextInput accessibilityLabel={field.label} value={field.value} onChangeText={field.change}
                      placeholder={field.placeholder} placeholderTextColor={colors.placeholder}
                      style={{ color: colors.text, borderRadius: 0, fontSize: 14, padding: 0, minHeight: 44 }} />
                  </View>
                </View>
              ))}
            </View>
            <View style={{ gap: 2 }}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: "700", marginBottom: 4 }}>Colunas do PDF</Text>
              {ROSTER_COLUMN_OPTIONS.map(option => {
                const active = rosterExportOptions[option.key];
                return (
                  <Pressable key={option.key} accessibilityRole="checkbox" accessibilityLabel={option.label}
                    aria-checked={active} accessibilityState={{ checked: active }} onPress={() => toggleRosterBooleanOption(option.key)}
                    style={({ hovered, pressed }) => ({
                      flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 8, borderRadius: 8,
                      backgroundColor: hovered || pressed ? colors.secondaryBg : "transparent",
                    })}>
                    <GoAtletaIcon name={active ? "checkbox" : "square"} size={18} color={active ? colors.primaryBg : colors.muted} />
                    <Text style={{ color: colors.text, fontSize: 13 }}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>}
        </ScrollView>
        <View
          style={{
            paddingTop: 12,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            flexDirection: stackRosterExportActions ? "column" : "row",
            alignItems: "stretch",
            flexShrink: 0,
            gap: 10,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="PDF com QR"
            accessibilityState={{ busy: rosterPdfBusy === "qr", disabled: Boolean(rosterPdfBusy) }}
            disabled={Boolean(rosterPdfBusy)}
            onPress={() => void downloadRosterPdf("qr")}
            style={{
              opacity: rosterPdfBusy ? 0.55 : 1,
              flex: stackRosterExportActions ? undefined : 1,
              minHeight: 48,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 12,
              backgroundColor: colors.primaryBg,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <GoAtletaIcon name="download" size={17} color={colors.primaryText} />
            <Text style={{ color: colors.primaryText, fontWeight: "700", fontSize: 14 }}>
              {rosterPdfBusy === "qr" ? "Gerando PDF…" : "PDF com QR"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Baixar PDF"
            accessibilityState={{ busy: rosterPdfBusy === "default", disabled: Boolean(rosterPdfBusy) }}
            disabled={Boolean(rosterPdfBusy)}
            onPress={() => void downloadRosterPdf("default")}
            style={{
              opacity: rosterPdfBusy ? 0.55 : 1,
              flex: stackRosterExportActions ? undefined : 1,
              minHeight: 48,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 12,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.primaryBg,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <GoAtletaIcon name="download" size={17} color={colors.text} />
              <Text
                style={{
                  color: colors.text,
                  fontWeight: "700",
                  fontSize: 14,
                }}
              >
              {rosterPdfBusy === "default" ? "Gerando PDF…" : "Baixar PDF"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Baixar XLSX"
            onPress={() => {
              closeRosterExportModal();
              void exportAttendancePeriodXlsx(rosterMonthValue);
            }}
            style={{
              flex: stackRosterExportActions ? undefined : 1,
              minHeight: 48,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.primaryBg,
              backgroundColor: colors.card,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <GoAtletaIcon name="download" size={17} color={colors.successText} />
              <Text
                style={{
                  color: colors.successText,
                  fontWeight: "700",
                  fontSize: 14,
                }}
              >
              Baixar XLSX
            </Text>
          </Pressable>
        </View>

        </View>
      </ModalSheet>

      <ModalSheet
        visible={showWhatsAppSettingsModal}
        onClose={() => setShowWhatsAppSettingsModal(false)}
        dialogLabel="Configurar WhatsApp"
        onExited={() => {
          if (Platform.OS === "web" && classRouteFocused && compactClassWorkspace) {
            document.getElementById("class-navigation-fab")?.focus({ preventScroll: true });
          }
        }}
        cardStyle={[
          whatsappModalCardStyle,
          {
            overflow: "hidden",
          },
        ]}
        position="center"
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: 1, borderColor: whatsappModalBorder }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>Configurar WhatsApp</Text>
            <Text style={{ fontSize: 12, color: whatsappModalMuted }}>{className}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar WhatsApp"
            onPress={() => setShowWhatsAppSettingsModal(false)}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <GoAtletaIcon name="close" size={20} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView style={{ flexShrink: 1, minHeight: 0 }} contentContainerStyle={{ gap: 12, padding: 14 }} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">

          {/* Template Selector */}
          <View style={{ gap: 6 }}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: whatsappModalMuted,
              }}
            >
              Modelo de mensagem
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Escolher modelo de mensagem"
              nativeID="class-whatsapp-model"
              accessibilityState={{ expanded: classWhatsAppTemplatesOpen }}
              {...(Platform.OS === "web" ? { "aria-expanded": classWhatsAppTemplatesOpen } : {})}
              onPress={() => setClassWhatsAppTemplatesOpen((current) => !current)}
              style={{ minHeight: 39, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: whatsappModalBorder, backgroundColor: whatsappModalSubtleSurface, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}
            >
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: "600" }}>
                {selectedTemplateId ? WHATSAPP_TEMPLATES[selectedTemplateId].title : "Escolher modelo"}
              </Text>
              <GoAtletaIcon name={classWhatsAppTemplatesOpen ? "chevronUp" : "chevronDown"} size={16} color={whatsappModalMuted} />
            </Pressable>
            {classWhatsAppTemplatesOpen ? (
              <View style={{ gap: 4 }}>
                {Object.values(WHATSAPP_TEMPLATES)
                  .filter((template) => template.id !== "student_invite")
                  .map((template) => {
                  const isSelected = selectedTemplateId === template.id;
                  const nextClassDate = calculateNextClassDate(daysOfWeek);

                  let canUse = true;
                  let missingRequirement = "";

                  if (template.requires) {
                    for (const req of template.requires) {
                      if ((req === "nextClassDate" || req === "nextClassTime") && !nextClassDate) {
                        canUse = false;
                        missingRequirement = "Dias da semana não configurados";
                        break;
                      }
                      if (req === "groupInviteLink" && !groupInviteLinks[cls?.id || ""]) {
                        canUse = false;
                        missingRequirement = "Link do grupo não configurado";
                        break;
                      }
                    }
                  }

                  return (
                    <Pressable
                      key={template.id}
                      accessibilityRole="button"
                      accessibilityLabel={template.title}
                      accessibilityState={{ selected: isSelected, disabled: !canUse }}
                      {...(Platform.OS === "web" ? { "aria-pressed": isSelected } : {})}
                      disabled={!canUse}
                      onPress={() => {
                        setSelectedTemplateId(template.id);
                        setClassWhatsAppTemplatesOpen(false);
                        if (Platform.OS === "web") document.getElementById("class-whatsapp-model")?.focus({ preventScroll: true });
                        if (defaultMessageEnabled) {
                          const message = renderTemplate(template.id, {
                            coachName,
                            className: name || cls?.name || "",
                            unitLabel,
                            dateLabel: new Date().toLocaleDateString("pt-BR"),
                            studentName: selectedContactIndex >= 0 ? availableContacts[selectedContactIndex]?.studentName : "",
                            nextClassDate: nextClassDate ? formatNextClassDate(nextClassDate) : "",
                            nextClassTime: startTime,
                            groupInviteLink: groupInviteLinks[cls?.id || ""] || "",
                            ...customFields,
                          });
                          setCustomWhatsAppMessage(message);
                        }
                      }}
                      style={{
                        paddingVertical: 8,
                        paddingHorizontal: 12,
                        borderRadius: 8,
                        backgroundColor: isSelected ? whatsappSelectedBg : whatsappModalSubtleSurface,
                        borderWidth: 1,
                        borderColor: isSelected ? whatsappSelectedBorder : whatsappModalBorder,
                        minHeight: 44,
                        justifyContent: "center",

                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "600", color: isSelected ? whatsappSelectedText : colors.text }}>
                        {template.title}
                      </Text>
                      {!canUse ? (
                        <Text style={{ fontSize: 11, color: whatsappModalMuted, marginTop: 2 }}>
                          {missingRequirement}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* Custom Fields for Templates */}
          {selectedTemplateId && WHATSAPP_TEMPLATES[selectedTemplateId].requires && (
            <View style={{ gap: 6 }}>
              {WHATSAPP_TEMPLATES[selectedTemplateId].requires?.map((field) => {
                if (field === "nextClassDate" || field === "nextClassTime" || field === "groupInviteLink") return null;

                const labels: Record<string, string> = {
                  highlightNote: "Destaque (opcional):",
                  customText: "Mensagem do aviso:",
                };

                return (
                  <View key={field}>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: whatsappModalMuted,
                        marginBottom: 4,
                      }}
                    >
                      {labels[field] || field}
                    </Text>
                    <TextInput
                      accessibilityLabel={labels[field] || field}
                      placeholder={field === "highlightNote" ? "Ex.: evolução na técnica" : "Digite sua mensagem..."}
                      placeholderTextColor={whatsappModalMuted}
                      value={customFields[field] || ""}
                      onChangeText={(text) => {
                        const updated = { ...customFields, [field]: text };
                        setCustomFields(updated);
                        if (defaultMessageEnabled && selectedTemplateId) {
                          const nextClassDate = calculateNextClassDate(daysOfWeek);
                          const message = renderTemplate(selectedTemplateId, {
                            coachName,
                            className: name || cls?.name || "",
                            unitLabel,
                            dateLabel: new Date().toLocaleDateString("pt-BR"),
                            studentName: selectedContactIndex >= 0 ? availableContacts[selectedContactIndex]?.studentName : "",
                            nextClassDate: nextClassDate ? formatNextClassDate(nextClassDate) : "",
                            nextClassTime: startTime,
                            groupInviteLink: groupInviteLinks[cls?.id || ""] || "",
                            ...updated,
                          });
                          setCustomWhatsAppMessage(message);
                        }
                      }}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        backgroundColor: whatsappModalSubtleSurface,
                        borderWidth: 1,
                        borderColor: whatsappModalBorder,
                        color: colors.text,
                        fontSize: 12,
                      }}
                    />
                  </View>
                );
              })}
            </View>
          )}

          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>Destinatário</Text>
            {availableContacts.length > 0 ? (
              <>
                <TextInput
                  ref={whatsappContactSearchRef}
                  accessibilityLabel="Buscar contato da turma"
                  placeholder={currentWhatsAppContact ? "Buscar outro contato" : "Buscar por nome ou telefone"}
                  placeholderTextColor={whatsappModalMuted}
                  value={contactSearch}
                  onChangeText={setContactSearch}
                  style={{
                    minHeight: 39,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    backgroundColor: whatsappModalSubtleSurface,
                    borderWidth: 1,
                    borderColor: whatsappModalBorder,
                    color: colors.text,
                    fontSize: 13,
                  }}
                />
                {contactSearch.trim() ? (
                  <FlatList
                    accessibilityLabel="Resultados da busca de destinatários"
                    data={filteredContacts}
                    keyExtractor={({ index }) => String(index)}
                    style={whatsappContactStyles.results}
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    ListEmptyComponent={
                      <Text accessibilityLiveRegion="polite" style={whatsappContactStyles.emptyResults}>
                        Nenhum contato encontrado.
                      </Text>
                    }
                    renderItem={({ item: { contact, index } }) => (
                      <WhatsAppContactRow
                        contact={contact}
                        index={index}
                        isSelected={selectedContactIndex === index}
                        onSelect={handleSelectContact}
                        colors={colors}
                        borderColor={whatsappModalBorder}
                        mutedColor={whatsappModalMuted}
                      />
                    )}
                  />
                ) : currentWhatsAppContact ? (
                  <Text accessibilityLiveRegion="polite" style={whatsappContactStyles.selectedContact}>
                    {currentWhatsAppContact.studentName} · {currentWhatsAppContact.source === "guardian" ? "Responsável" : "Aluno"} · {formatPhoneDisplay(currentWhatsAppContact.phone)}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={whatsappContactStyles.noContacts}>Nenhum contato com telefone válido nesta turma.</Text>
            )}
          </View>

          {/* Toggle */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }}>Mensagem padrão</Text>
            </View>
            <Pressable
              accessibilityRole={Platform.OS === "web" ? "button" : "switch"}
              accessibilityLabel="Mensagem padrão"
              accessibilityState={{ checked: defaultMessageEnabled }}
              {...(Platform.OS === "web" ? { "aria-pressed": defaultMessageEnabled } : {})}
              hitSlop={8}
              onPress={() => setDefaultMessageEnabled(!defaultMessageEnabled)}
              style={{
                width: 50,
                height: 28,
                borderRadius: 14,
                backgroundColor: defaultMessageEnabled ? colors.successBg : colors.secondaryBg,
                justifyContent: "center",
                paddingHorizontal: 2,
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: colors.card,
                  marginLeft: defaultMessageEnabled ? 22 : 2,
                  position: "absolute",
                }}
              />
            </Pressable>
          </View>

          {/* Message Input */}
          <View style={{ gap: 6, marginTop: 4 }}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: whatsappModalMuted,
              }}
            >
              Mensagem
            </Text>
            <TextInput
              accessibilityLabel="Mensagem"
              placeholder={defaultMessageEnabled ? "Em branco, usa a mensagem padrão" : "Digite sua mensagem"}
              placeholderTextColor={whatsappModalMuted}
              value={customWhatsAppMessage}
              onChangeText={setCustomWhatsAppMessage}
              multiline
              numberOfLines={3}
              style={{
                minHeight: 84,
                padding: 12,
                borderRadius: 12,
                backgroundColor: whatsappModalSubtleSurface,
                borderWidth: 1,
                borderColor: whatsappModalBorder,
                color: colors.text,
                fontSize: 12,
                textAlignVertical: "top",
              }}
            />
          </View>

        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderColor: whatsappModalBorder }}>
          <Button
            label="Abrir WhatsApp"
            disabled={selectedContactIndex < 0}
            onPress={sendWhatsAppMessage}
          />
        </View>
      </ModalSheet>
      <DatePickerModal
        visible={showRosterMonthPicker}
        value={rosterMonthValue}
        onChange={handleRosterMonthChange}
        onClose={() => {
          setShowRosterMonthPicker(false);
        }}
        closeOnSelect
        initialViewMode="month"
      />
    </SafeAreaView>
  );
}
