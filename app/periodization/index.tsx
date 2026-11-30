import { PlanningAssistantButton, PlanningAssistantProvider } from "../../src/screens/periodization/PlanningAssistant";
import { subscribeClassProfile } from "../../src/api/class-pedagogical-profile";
import { useFocusEffect, useLocalSearchParams, usePathname, useRouter } from "expo-router";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Alert, Animated, Dimensions, Platform, useWindowDimensions, View } from "react-native";
import { ScrollView } from "../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../src/ui/OperationalText";

import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { Pressable } from "../../src/ui/Pressable";
import { ScreenLoadingState } from "../../src/components/ui/ScreenLoadingState";
import { ScreenPageHeader } from "../../src/components/ui/ScreenPageHeader";

import {
  useCopilotActions,
  useCopilotContext,
} from "../../src/copilot/CopilotProvider";
import { usesPeriodizationAssistantButton } from "../../src/copilot/route-visibility";
import { normalizeAgeBand, parseAgeBandRange } from "../../src/core/age-band";
import { resolveWeeklyAutopilotKnowledgeDomain } from "../../src/core/autopilot/weekly-autopilot";
import {
  buildCompetitiveClassPlan,
  buildCompetitiveWeekMeta,
  isCompetitivePlanningMode,
  toCompetitiveClassPlans,
} from "../../src/core/competitive-periodization";
import {
  ageBands,
  annualCycleOptions,
  cycleOptions,
  isSupportedPlanningCycleLength,
  SHORT_PLANNING_CYCLE_WEEKS,
  getDemandIndexForModel,
  getLoadLabelForModel,
  getSportLabel,
  type PeriodizationModel,
  resolveSportProfile,
  sessionsOptions,
  splitSegmentLengths,
  type SportProfile,
  type VolumeLevel,
  volumeToRatio,
} from "../../src/core/periodization-basics";
import {
  buildClassPlan,
  getMvFormat,
  getPhysicalFocus,
  resolvePlanBand,
  validateAcwrLimits,
} from "../../src/core/periodization-generator";
import { formatPlannedLoad } from "../../src/core/periodization-load";
import {
  isClassPeriodizationConfigured,
  normalizePeriodizationPolicy,
  parsePeriodizationPolicy,
  serializePeriodizationPolicy,
} from "../../src/core/periodization-policy";
import {
  buildPlanDiff,
  buildPlanReviewSummary,
  toPlanningGraphFromClassPlans,
} from "../../src/core/plan-engine";
import { buildPeriodizationWeekSchedule } from "../../src/screens/periodization/application/build-auto-plan-for-cycle-day";
import { buildNextCycleDraft } from "../../src/screens/periodization/application/next-cycle-draft";
import { useAcwrState } from "../../src/screens/periodization/hooks/useAcwrState";
import { useClassPlansLoader } from "../../src/screens/periodization/hooks/useClassPlansLoader";
import {
  useGeneratePlansMode,
  type GenerationCycleIdentity,
} from "../../src/screens/periodization/hooks/useGeneratePlansMode";
import { useImportPlansFile } from "../../src/screens/periodization/hooks/useImportPlansFile";
import { usePeriodizationCopilotActions } from "../../src/screens/periodization/hooks/usePeriodizationCopilotActions";
import { usePickerLayout } from "../../src/screens/periodization/hooks/usePickerLayout";
import { buildEditedWeekPlan, type WeekPlanEdits } from "../../src/screens/periodization/application/edit-week-plan";
import { saveWeekPlan } from "../../src/screens/periodization/application/save-week-plan";
import { useWeekEditor } from "../../src/screens/periodization/hooks/useWeekEditor";
import {
  getPlansWithinCycle,
  useWeekPlans,
} from "../../src/screens/periodization/hooks/useWeekPlans";
import {
  buildMonthSegments,
  buildMonthWeekNumbers,
} from "../../src/screens/periodization/month-segments";
import { buildRecentSessionSummary } from "../../src/screens/session/application/build-recent-session-summary";
import { isRedeEsperancaEightToElevenClass } from "../../src/core/pedagogy/rede-esperanca-july-2026-alignment";
import { compactUiMetrics, shadow } from "../../src/theme/tokens";

import type {
  ClassCalendarException,
  ClassCompetitiveProfile,
  ClassGroup,
  ClassPlan,
  DailyLessonPlan,
  PeriodizationContext,
  PlanningCycle,
  RecentSessionSummary,
  WeeklyAutopilotKnowledgeContext,
  WeeklyAutopilotPlanReview,
} from "../../src/core/models";

import { normalizeUnitKey } from "../../src/core/unit-key";

import {
  deleteClassCalendarException,
  deleteClassCompetitiveProfile,
  deleteClassPlansByClass,
  getClassCalendarExceptions,
  getClassCompetitiveProfile,
  getClasses,
  getClassPlansByClass,
  getKnowledgeBaseSnapshot,
  getSessionLogsByClass,
  getTrainingPlans,
  getTrainingSessionEvidenceByClass,
  listRecentDailyLessonPlansByClass,
  saveClassCalendarException,
  saveClassCompetitiveProfile,
  updateClass,
  updateClassAcwrLimits,
} from "../../src/db/seed";
import { duplicateClassWithCurrentStaff } from "../../src/services/class-duplication-service";
import { navigateBackOrReplace } from "../../src/navigation/safe-router";
import { useTrainerRouteScope } from "../../src/navigation/use-trainer-route-scope";
import { useOptionalOrganization } from "../../src/providers/organization-context";

import {
  archivePlanningCycle,
  ensureActiveCycleForYear,
  getOrCreateInitialActivePlanningCycle,
  getPlanningCycles,
  upsertPlanningCycle,
} from "../../src/db/cycles";

import { logAction } from "../../src/observability/breadcrumbs";

import {
  markRender,
  measure,
  measureAsync,
} from "../../src/observability/perf";

import { exportPdf, safeFileName } from "../../src/pdf/export-pdf";


import { periodizationHtml } from "../../src/pdf/templates/periodization";
import { monthlyPlanHtml } from "../../src/pdf/templates/monthly-plan";

import { buildWeeklyPlanExportData } from "../../src/screens/planning/application/monthly-plan-export";
import { isMonthWithinPlanningCycle } from "../../src/screens/planning/application/planning-cycle-selection";

import { AnchoredDropdown } from "../../src/ui/AnchoredDropdown";

import { type ThemeColors, useAppTheme } from "../../src/ui/app-theme";
import { GoAtletaIcon } from "../../src/ui/icon-registry";

import { ClassGenderBadge } from "../../src/ui/ClassGenderBadge";
import { useConfirmDialog } from "../../src/ui/confirm-dialog";
import { useSaveToast } from "../../src/ui/save-toast";

import { CycleTab } from "../../src/screens/periodization/CycleTab";
import { WeekTab } from "../../src/screens/periodization/WeekTab";

import { getUnitPalette } from "../../src/ui/unit-colors";

import { useCollapsibleAnimation } from "../../src/ui/use-collapsible";

import { useModalCardStyle } from "../../src/ui/use-modal-card-style";
import { useResponsiveLayout } from "../../src/ui/use-responsive-layout";

import { getSectionCardStyle } from "../../src/ui/section-styles";
import { usePersistedState } from "../../src/ui/use-persisted-state";

import type {
  DriftFrequencyByClassItem,
  ObservabilityInsight,
  ObservabilityTrendByClass,
  PlanObservabilityRecord,
  UnstableObservabilityWeek,
} from "../../src/db/observability-summaries";
import {
  buildObservabilityInsightsFromRecords,
  computeDriftFrequencyFromRecords,
  computeObservabilityTrendFromRecords,
  computeRecentUnstableWeeksFromRecords,
  listPlanObservabilitySummariesByClass,
  upsertPlanObservabilitySummary,
} from "../../src/db/observability-summaries";
import { buildWeekSessionPreview } from "../../src/screens/periodization/application/build-week-session-preview";
import { buildWeeklyObservabilitySummary } from "../../src/screens/periodization/application/build-weekly-observability-summary";
import {
  formatWeeklyOperationalIntentForTeacher,
  parsePedagogicalDecisionSupportSnapshot,
  parseWeeklyOperationalStrategySnapshot,
} from "../../src/screens/periodization/application/format-weekly-operational-intent-for-teacher";
import { buildAutoWeekPlan } from "../../src/screens/periodization/build-auto-week-plan";
import { CompetitiveAgendaCard } from "../../src/screens/periodization/CompetitiveAgendaCard";
import { DayModal } from "../../src/screens/periodization/modals/DayModal";
import { WeekEditorModal } from "../../src/screens/periodization/modals/WeekEditorModal";
import { OverviewTab } from "../../src/screens/periodization/OverviewTab";
import {
  PeriodizationManagerSheet,
  type PeriodizationManagerDraft,
  type PeriodizationManagerSection,
} from "../../src/screens/periodization/PeriodizationManagerSheet";
import { PeriodizationSetupCard } from "../../src/screens/periodization/PeriodizationSetupCard";
import { UnifiedPlanningWorkspace, monthTitle } from "../../src/screens/periodization/UnifiedPlanningWorkspace";
import { hasRenderableWeekPlans } from "../../src/screens/periodization/has-renderable-week-plans";
import { resolvePeriodizationScreenContext } from "../../src/screens/periodization/resolve-periodization-screen-context";
import { AnchoredDropdownOption } from "../../src/ui/AnchoredDropdownOption";
import { DatePickerModal } from "../../src/ui/DatePickerModal";
import { Button } from "../../src/ui/Button";

const DEFAULT_ANNUAL_CYCLE_LENGTH =
  annualCycleOptions[annualCycleOptions.length - 1];
const EMPTY_RECENT_SESSION_SUMMARIES: RecentSessionSummary[] = [];

type WeekPlan = {
  week: number;

  title: string;

  focus: string;

  volume: VolumeLevel;

  notes: string[];

  dateRange?: string;

  sessionDatesLabel?: string;

  jumpTarget: string;

  PSETarget: string;

  plannedSessionLoad: number;

  plannedWeeklyLoad: number;

  source: "AUTO" | "MANUAL";
};

// WeekTemplate is imported from periodization-generator

const volumeToPSE: Record<VolumeLevel, string> = {
  baixo: "PSE 4-5",

  médio: "PSE 5-6",

  alto: "PSE 6-7",
};

const getSingleSearchParam = (value: string | string[] | undefined) => {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
};

const emptyWeek: WeekPlan = {
  week: 1,

  title: "Semana",

  focus: "Sem foco definido",

  volume: "baixo",

  notes: [],

  jumpTarget: "-",

  PSETarget: "PSE 4-5",

  plannedSessionLoad: 0,

  plannedWeeklyLoad: 0,

  source: "AUTO",
};

const formatPeriodizationContextModel = (
  value: PeriodizationContext["model"],
) => {
  if (value === "rendimento") return "Rendimento";
  if (value === "hibrido") return "Híbrido";
  return "Formação";
};

const formatPeriodizationContextLoad = (context: PeriodizationContext) => {
  if (!context.load) return null;
  const levelLabel =
    context.load.level === "alto"
      ? "Alta"
      : context.load.level === "medio"
        ? "Média"
        : "Baixa";
  const trendLabel =
    context.load.trend === "subindo"
      ? "subindo"
      : context.load.trend === "descendo"
        ? "descendo"
        : context.load.trend === "estavel"
          ? "estável"
          : "";
  return trendLabel ? `${levelLabel} (${trendLabel})` : levelLabel;
};

const parsePseTarget = (value: string | undefined) => {
  const match = String(value ?? "").match(/\d+/);
  if (!match) return 0;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : 0;
};

type SectionKey = "load" | "guides" | "cycle" | "week";

type PeriodizationTab = "geral" | "ciclo" | "semana";

const getVolumePalette = (level: VolumeLevel, colors: ThemeColors) => {
  if (level === "baixo") {
    return {
      bg: colors.successBg,

      text: colors.successText,

      border: colors.successBg,
    };
  }

  if (level === "médio") {
    return {
      bg: colors.warningBg,

      text: colors.warningText,

      border: colors.warningBg,
    };
  }

  return {
    bg: colors.dangerBg,

    text: colors.dangerText,

    border: colors.dangerBorder,
  };
};

const formatIsoDate = (value: Date) => {
  const y = value.getFullYear();

  const m = String(value.getMonth() + 1).padStart(2, "0");

  const d = String(value.getDate()).padStart(2, "0");

  return `${y}-${m}-${d}`;
};

const formatDateInputMask = (value: string) => {
  const digits = String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

const parseDateInputToIso = (value: string | null) => {
  if (!value) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;

  const match = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  const isValid =
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day;
  if (!isValid) return null;

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const formatDateForInput = (value: string | null) => {
  if (!value) return "";
  const iso = parseDateInputToIso(value);
  if (!iso) return value;
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
};

const nextDateForDayNumber = (dayNumber: number) => {
  const now = new Date();

  const diff = (dayNumber - now.getDay() + 7) % 7;

  const target = new Date(now);

  target.setDate(now.getDate() + diff);

  return target;
};

const parseIsoDate = (value: string | null) => {
  if (!value) return null;

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) return null;

  return parsed;
};

const decodeUnicodeEscapes = (value: string) => {
  let current = value;
  for (let i = 0; i < 3; i += 1) {
    const next = current
      .replace(/\\\\u([0-9a-fA-F]{4})/g, (_, code) =>
        String.fromCharCode(parseInt(code, 16)),
      )
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, code) =>
        String.fromCharCode(parseInt(code, 16)),
      )
      .replace(/\\\\U([0-9a-fA-F]{8})/g, (_, code) =>
        String.fromCharCode(parseInt(code, 16)),
      )
      .replace(/\\U([0-9a-fA-F]{8})/g, (_, code) =>
        String.fromCharCode(parseInt(code, 16)),
      );
    if (next === current) break;
    current = next;
  }
  return current;
};

const tryJsonDecode = (value: string) => {
  try {
    const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return JSON.parse(`"${escaped}"`) as string;
  } catch {
    return value;
  }
};

const normalizeText = (value: string) => {
  if (!value) return value;
  let current = String(value);
  for (let i = 0; i < 2; i += 1) {
    current = current.replace(/\\\\u/gi, "\\u").replace(/\\\\U/gi, "\\U");
  }
  for (let i = 0; i < 3; i += 1) {
    const decoded = decodeUnicodeEscapes(tryJsonDecode(current));
    if (decoded === current) break;
    current = decoded;
  }
  if (/\\u[0-9a-fA-F]{4}/.test(current) || /\\U[0-9a-fA-F]{8}/.test(current)) {
    current = decodeUnicodeEscapes(current);
  }
  if (!/[\uFFFD?]/.test(current)) return current;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      current = decodeURIComponent(escape(current));
    } catch {
      break;
    }
    if (!/[\uFFFD?]/.test(current)) break;
  }
  return current;
};

const isIsoDateValue = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value.trim());

function PlanningRegenerateDropdown({
  colors,
  isSaving,
  isMobile,
  selectedMonthLabel,
  cycleYearLabel,
  onRegenerateMonth,
  onRegenerateCycle,
}: {
  colors: ThemeColors;
  isSaving: boolean;
  isMobile: boolean;
  selectedMonthLabel?: string;
  cycleYearLabel?: string;
  onRegenerateMonth: () => void;
  onRegenerateCycle: () => void;
}) {
  const triggerRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [triggerLayout, setTriggerLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const toggle = useCallback(() => {
    if (open) {
      setOpen(false);
      return;
    }
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      const availableWidth = Math.max(240, Dimensions.get("window").width - 24);
      const menuWidth = isMobile
        ? Math.min(336, availableWidth)
        : Math.max(240, width);
      setTriggerLayout({
        x: isMobile ? 12 : Math.max(12, x + width - menuWidth),
        y,
        width: menuWidth,
        height,
      });
      setOpen(true);
    });
  }, [isMobile, open]);

  return (
    <>
      <View ref={triggerRef} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ações de recálculo e regeneração"
          accessibilityState={{ disabled: isSaving }}
          disabled={isSaving}
          onPress={toggle}
          style={{
            minHeight: 40,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: open ? colors.primary : colors.border,
            backgroundColor: colors.card,
            paddingHorizontal: isMobile ? 11 : 15,
            opacity: isSaving ? 0.58 : 1,
          }}
        >
          <GoAtletaIcon name="refresh" size={16} color={colors.text} />
          <Text style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "700" }}>
            {isSaving ? "Gerando..." : isMobile ? "Recalcular" : "Recalcular / Regerar"}
          </Text>
          <GoAtletaIcon name="chevronDown" size={13} color={colors.muted} />
        </Pressable>
      </View>
      <AnchoredDropdown
        visible={open}
        layout={triggerLayout}
        container={null}
        animationStyle={{}}
        zIndex={9200}
        maxHeight={220}
        nestedScrollEnabled
        portalToBodyOnWeb
        onRequestClose={() => setOpen(false)}
        interactiveRefs={[triggerRef]}
        density="compact"
        fitContent
      >
        <AnchoredDropdownOption
          active={false}
          density="compact"
          onPress={() => {
            setOpen(false);
            onRegenerateMonth();
          }}
        >
          <View style={{ gap: 2, paddingVertical: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <GoAtletaIcon name="calendar" size={14} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "800" }}>
                Recalcular mês atual {selectedMonthLabel ? `(${selectedMonthLabel})` : ""}
              </Text>
            </View>
            <Text style={{ color: colors.muted, fontSize: 10 }}>
              Recalcula apenas as aulas do mês ativo
            </Text>
          </View>
        </AnchoredDropdownOption>
        <AnchoredDropdownOption
          active={false}
          density="compact"
          onPress={() => {
            setOpen(false);
            onRegenerateCycle();
          }}
        >
          <View style={{ gap: 2, paddingVertical: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <GoAtletaIcon name="periodization" size={14} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "800" }}>
                Regerar ciclo completo {cycleYearLabel ? `(${cycleYearLabel})` : ""}
              </Text>
            </View>
            <Text style={{ color: colors.muted, fontSize: 10 }}>
              Recalcula todas as semanas do ano
            </Text>
          </View>
        </AnchoredDropdownOption>
      </AnchoredDropdown>
    </>
  );
}

export default function PeriodizationScreen() {
  markRender("screen.periodization.render.root");

  const router = useRouter();
  const pathname = usePathname();
  const { width: viewportWidth } = useWindowDimensions();
  const scopedRoutes = useTrainerRouteScope();
  const {
    classId: initialClassId,
    id: routeClassId,
    unit: initialUnit,
    backTo: initialBackTo,
    month: initialMonth,
  } = useLocalSearchParams<{
    classId?: string | string[];
    id?: string | string[];
    unit?: string | string[];
    backTo?: string | string[];
    month?: string | string[];
  }>();
  const initialClassParam =
    getSingleSearchParam(initialClassId).trim() ||
    getSingleSearchParam(routeClassId).trim();
  const initialUnitParam = getSingleSearchParam(initialUnit).trim();
  const initialBackToParam = getSingleSearchParam(initialBackTo).trim();
  const initialMonthParam = getSingleSearchParam(initialMonth).trim();
  const hasInitialClass = initialClassParam.length > 0;
  const { colors } = useAppTheme();
  const classPickerStyles = useMemo(() => ({
    options: { gap: 6 },
    label: { color: colors.text, fontSize: compactUiMetrics.bodyFontSize },
  }), [colors.text]);
  const responsiveLayout = useResponsiveLayout("dashboard");
  const insets = useSafeAreaInsets();
  const organization = useOptionalOrganization();
  const activeOrganization = organization?.activeOrganization ?? null;
  const isOrgAdmin =
    scopedRoutes.scope === "coord" && (activeOrganization?.role_level ?? 0) >= 50;

  const { confirm: confirmDialog } = useConfirmDialog();
  const { showSaveToast } = useSaveToast();

  const modalCardStyle = useModalCardStyle({ maxHeight: "100%" });

  const [activeTab, setActiveTab] = useState<PeriodizationTab>("geral");
  const [currentSelectedMonth, setCurrentSelectedMonth] = useState<string>(initialMonthParam || "");
  const [regenerateMonthSignal, setRegenerateMonthSignal] = useState<number>(0);
  const [showPeriodizationManager, setShowPeriodizationManager] =
    useState(false);
  const [periodizationManagerMode, setPeriodizationManagerMode] = useState<
    "manage" | "create-next"
  >("manage");
  const [periodizationManagerInitialView, setPeriodizationManagerInitialView] =
    useState<"settings" | "diagnostic">("settings");
  const [sectionOpen, setSectionOpen] = usePersistedState<
    Record<SectionKey, boolean>
  >(
    "periodization_sections_v1",

    {
      load: true,

      guides: false,

      cycle: false,

      week: true,
    },
  );
  const [customCycleTitles, setCustomCycleTitles] = usePersistedState<
    Record<string, string>
  >("periodization_cycle_titles_v1", {});
  const [isEditingCycleTitle, setIsEditingCycleTitle] = useState(false);
  const [cycleTitleDraft, setCycleTitleDraft] = useState("");

  const [ageBand, setAgeBand] = useState<(typeof ageBands)[number]>("09-11");

  const [cycleLength, setCycleLength] = useState<(typeof cycleOptions)[number]>(
    DEFAULT_ANNUAL_CYCLE_LENGTH,
  );

  const [sessionsPerWeek, setSessionsPerWeek] =
    useState<(typeof sessionsOptions)[number]>(2);

  const [periodizationGoal, setPeriodizationGoal] = useState("");
  const [periodizationMvLevel, setPeriodizationMvLevel] = useState("");
  const [periodizationCycleStartDate, setPeriodizationCycleStartDate] =
    useState("");
  const [periodizationSetupError, setPeriodizationSetupError] = useState("");
  const [isSavingPeriodizationSetup, setIsSavingPeriodizationSetup] =
    useState(false);
  const [showPeriodizationStartCalendar, setShowPeriodizationStartCalendar] =
    useState(false);

  const [classes, setClasses] = useState<ClassGroup[]>([]);
  useEffect(() => subscribeClassProfile(profile => {
    setClasses(current => current.map(cls => cls.id === profile.class_id && cls.organizationId === profile.organization_id ? { ...cls, pedagogicalProfile: profile } : cls));
  }), []);
  const [classesLoadState, setClassesLoadState] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [classesLoadAttempt, setClassesLoadAttempt] = useState(0);

  const [selectedUnit, setSelectedUnit] = useState("");

  const [selectedClassId, setSelectedClassId] = useState(initialClassParam);

  const [competitiveProfile, setCompetitiveProfile] =
    useState<ClassCompetitiveProfile | null>(null);
  const [savedCompetitiveProfile, setSavedCompetitiveProfile] =
    useState<ClassCompetitiveProfile | null>(null);
  const [calendarExceptions, setCalendarExceptions] = useState<
    ClassCalendarException[]
  >([]);
  const [isSavingCompetitiveProfile, setIsSavingCompetitiveProfile] =
    useState(false);
  const [isSavingCalendarException, setIsSavingCalendarException] =
    useState(false);
  const [exceptionDateInput, setExceptionDateInput] = useState("");
  const [exceptionReasonInput, setExceptionReasonInput] = useState("");
  const [competitiveTargetDateInput, setCompetitiveTargetDateInput] =
    useState("");
  const [competitiveCycleStartDateInput, setCompetitiveCycleStartDateInput] =
    useState("");

  const [allowEmptyClass, setAllowEmptyClass] = useState(false);

  const [didApplyParams, setDidApplyParams] = useState(false);

  const [unitMismatchWarning, setUnitMismatchWarning] = useState("");

  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);

  const [showDayModal, setShowDayModal] = useState(false);

  const [classPlans, setClassPlans] = useState<ClassPlan[]>([]);
  const [planningCycles, setPlanningCycles] = useState<PlanningCycle[]>([]);
  const [resolvedPlanningCyclesClassId, setResolvedPlanningCyclesClassId] =
    useState("");
  const [planningWorkspaceRefreshSignal, setPlanningWorkspaceRefreshSignal] =
    useState(0);
  const [recentDailyLessonPlans, setRecentDailyLessonPlans] = useState<
    DailyLessonPlan[]
  >([]);
  const [recentSessionHistory, setRecentSessionHistory] = useState<{
    classId: string;
    entries: RecentSessionSummary[];
  }>({ classId: "", entries: [] });
  const recentSessionHistoryRequest = useRef(0);
  const recentSessionSummaries = recentSessionHistory.classId === selectedClassId
    ? recentSessionHistory.entries
    : EMPTY_RECENT_SESSION_SUMMARIES;
  const [planObservabilityHistory, setPlanObservabilityHistory] = useState<
    PlanObservabilityRecord[]
  >([]);
  const [periodizationKnowledgeSnapshot, setPeriodizationKnowledgeSnapshot] =
    useState<WeeklyAutopilotKnowledgeContext | null>(null);
  const [isLoadingPeriodizationKnowledge, setIsLoadingPeriodizationKnowledge] =
    useState(false);

  const [isSavingPlans, setIsSavingPlans] = useState(false);

  const [showWeekEditor, setShowWeekEditor] = useState(false);
  const [agendaWeekNumber, setAgendaWeekNumber] = useState<number | null>(null);

  const {
    editor,
    setEditingWeek,
    setEditingPlanId,
    setEditPhase,
    setEditTheme,
    setEditPedagogicalRule,
    setEditTechnicalFocus,
    setEditPhysicalFocus,
    setEditConstraints,
    setEditMvFormat,
    setEditWarmupProfile,
    setEditJumpTarget,
    setEditPSETarget,
    setEditSource,
    setIsSavingWeek,
  } = useWeekEditor();
  const {
    editingWeek,
    editingPlanId,
    editPhase,
    editTheme,
    editPedagogicalRule,
    editTechnicalFocus,
    editPhysicalFocus,
    editConstraints,
    editMvFormat,
    editWarmupProfile,
    editJumpTarget,
    editPSETarget,
    isSavingWeek,
  } = editor;

  const [cycleFilter, setCycleFilter] = useState<"all" | "manual" | "auto">(
    "all",
  );

  const {
    acwr,
    setAcwrRatio,
    setAcwrMessage,
    setAcwrLimitError,
    setAcwrLimits,
    setPainAlert,
    setPainAlertDates,
  } = useAcwrState();
  const { acwrMessage, acwrLimitError, acwrLimits, painAlert, painAlertDates } =
    acwr;

  const acwrSavedRef = useRef({ high: "1.3", low: "0.8" });

  const {
    pickers,
    isPickerOpen,
    setShowUnitPicker,
    setShowClassPicker,
    setShowMesoPicker,
    setShowMicroPicker,
    setClassPickerTop,
    setUnitPickerTop,
    setClassTriggerLayout,
    setUnitTriggerLayout,
    setMesoTriggerLayout,
    setMicroTriggerLayout,
    setContainerWindow,
    closeAllPickers: closeAllPickersFromHook,
    togglePicker,
  } = usePickerLayout();
  const {
    showUnitPicker,
    showClassPicker,
    showMesoPicker,
    showMicroPicker,
    classTriggerLayout,
    unitTriggerLayout,
    mesoTriggerLayout,
    microTriggerLayout,
    containerWindow,
  } = pickers;
  const [isImportingPlansFile, setIsImportingPlansFile] = useState(false);
  const [showPlanFabMenu, setShowPlanFabMenu] = useState(false);
  const [planFabAnim] = useState(() => new Animated.Value(0));

  const containerRef = useRef<View>(null);

  const classTriggerRef = useRef<View>(null);
  const classOptionsRef = useRef<View>(null);

  const unitTriggerRef = useRef<View>(null);

  const mesoTriggerRef = useRef<View>(null);

  const microTriggerRef = useRef<View>(null);
  const toggleSection = useCallback(
    (key: SectionKey) => {
      setSectionOpen((prev) => ({ ...prev, [key]: !prev[key] }));
    },
    [setSectionOpen],
  );

  const { animatedStyle: loadAnimStyle, isVisible: showLoadContent } =
    useCollapsibleAnimation(sectionOpen.load);

  const { animatedStyle: guideAnimStyle, isVisible: showGuideContent } =
    useCollapsibleAnimation(sectionOpen.guides);

  const { animatedStyle: cycleAnimStyle, isVisible: showCycleContent } =
    useCollapsibleAnimation(sectionOpen.cycle);

  useCollapsibleAnimation(sectionOpen.week);

  const {
    animatedStyle: unitPickerAnimStyle,
    isVisible: showUnitPickerContent,
  } = useCollapsibleAnimation(showUnitPicker);

  const {
    animatedStyle: classPickerAnimStyle,
    isVisible: showClassPickerContent,
  } = useCollapsibleAnimation(showClassPicker);

  const isClassPickerReady = Boolean(showClassPicker && showClassPickerContent && classTriggerLayout);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !isClassPickerReady) return;
    (classOptionsRef.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>('[role="button"]')?.focus({ preventScroll: true });
  }, [isClassPickerReady]);

  const {
    animatedStyle: mesoPickerAnimStyle,
    isVisible: showMesoPickerContent,
  } = useCollapsibleAnimation(showMesoPicker);

  const {
    animatedStyle: microPickerAnimStyle,
    isVisible: showMicroPickerContent,
  } = useCollapsibleAnimation(showMicroPicker);

  useCallback(() => {
    if (!isPickerOpen) return;

    requestAnimationFrame(() => {
      if (showClassPicker) {
        classTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setClassTriggerLayout({ x, y, width, height });
        });
      }

      if (showUnitPicker) {
        unitTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setUnitTriggerLayout({ x, y, width, height });
        });
      }

      if (showMesoPicker) {
        mesoTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setMesoTriggerLayout({ x, y, width, height });
        });
      }

      if (showMicroPicker) {
        microTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setMicroTriggerLayout({ x, y, width, height });
        });
      }

      containerRef.current?.measureInWindow((x, y) => {
        setContainerWindow({ x, y });
      });
    });
  }, [
    isPickerOpen,
    showClassPicker,
    showUnitPicker,
    showMesoPicker,
    showMicroPicker,
    setClassTriggerLayout,
    setUnitTriggerLayout,
    setMesoTriggerLayout,
    setMicroTriggerLayout,
    setContainerWindow,
  ]);

  const closeAllPickers = closeAllPickersFromHook;
  const closeClassPicker = useCallback(() => {
    if (Platform.OS === "web" && (classOptionsRef.current as unknown as HTMLElement | null)?.contains(document.activeElement)) {
      (classTriggerRef.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>('[role="button"]')?.focus({ preventScroll: true });
    }
    setShowClassPicker(false);
  }, [setShowClassPicker]);

  useEffect(() => {
    if (!showClassPicker) return;

    requestAnimationFrame(() => {
      classTriggerRef.current?.measureInWindow((x, y, width, height) => {
        setClassTriggerLayout({ x, y, width, height });
      });
    });
  }, [setClassTriggerLayout, showClassPicker]);

  useEffect(() => {
    if (!showUnitPicker) return;

    requestAnimationFrame(() => {
      unitTriggerRef.current?.measureInWindow((x, y, width, height) => {
        setUnitTriggerLayout({ x, y, width, height });
      });
    });
  }, [setUnitTriggerLayout, showUnitPicker]);

  useEffect(() => {
    if (!showMesoPicker) return;

    requestAnimationFrame(() => {
      mesoTriggerRef.current?.measureInWindow((x, y, width, height) => {
        setMesoTriggerLayout({ x, y, width, height });
      });
    });
  }, [setMesoTriggerLayout, showMesoPicker]);

  useEffect(() => {
    if (!showMicroPicker) return;

    requestAnimationFrame(() => {
      microTriggerRef.current?.measureInWindow((x, y, width, height) => {
        setMicroTriggerLayout({ x, y, width, height });
      });
    });
  }, [setMicroTriggerLayout, showMicroPicker]);

  useEffect(() => {
    if (
      !showUnitPicker &&
      !showClassPicker &&
      !showMesoPicker &&
      !showMicroPicker
    )
      return;

    requestAnimationFrame(() => {
      containerRef.current?.measureInWindow((x, y) => {
        setContainerWindow({ x, y });
      });
    });
  }, [
    showUnitPicker,
    showClassPicker,
    showMesoPicker,
    showMicroPicker,
    setContainerWindow,
  ]);

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const data = await measureAsync(
          "screen.periodization.load.classes",
          () => getClasses(),
          { screen: "periodization" },
        );

        if (!alive) return;

        setClasses(data);
        setClassesLoadState("ready");
      } catch (error) {
        if (!alive) return;

        setClassesLoadState("error");
        logAction("periodization_classes_load_failed", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })();

    return () => {
      alive = false;
    };
  }, [classesLoadAttempt]);

  useEffect(() => {
    let alive = true;
    const currentClass =
      classes.find((item) => item.id === selectedClassId) ?? null;
    if (!currentClass?.id) {
      Promise.resolve().then(() => {
        setPlanningCycles([]);
        setResolvedPlanningCyclesClassId("");
      });
      return;
    }
    Promise.resolve().then(() => {
      if (alive) setResolvedPlanningCyclesClassId("");
    });
    (async () => {
      try {
        const configured = isClassPeriodizationConfigured(currentClass);
        const cycleYear =
          Number(currentClass.cycleStartDate.slice(0, 4)) ||
          new Date().getFullYear();
        const cycles = configured
          ? (
              await getOrCreateInitialActivePlanningCycle(
                currentClass.id,
                currentClass.organizationId,
                cycleYear,
                currentClass.cycleStartDate || null,
                currentClass.cycleLengthWeeks,
              )
            ).cycles
          : await getPlanningCycles(
              currentClass.id,
              currentClass.organizationId,
            );
        if (!alive) return;
        setPlanningCycles(cycles);
        setResolvedPlanningCyclesClassId(currentClass.id);
      } catch (error) {
        if (!alive) return;
        setPlanningCycles([]);
        setResolvedPlanningCyclesClassId(currentClass.id);
        logAction("periodization_cycles_load_failed", {
          classId: currentClass.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (didApplyParams) return;

    if (!classes.length) return;

    const classParam = initialClassParam;

    const unitParam = initialUnitParam;

    if (classParam) {
      const match = classes.find((item) => item.id === classParam);

      if (match) {
        Promise.resolve().then(() => {
          setSelectedUnit(match.unit || "Sem unidade");
        });

        Promise.resolve().then(() => {
          setSelectedClassId(match.id);
        });

        Promise.resolve().then(() => {
          setAllowEmptyClass(false);
        });

        Promise.resolve().then(() => {
          setDidApplyParams(true);
        });

        return;
      }

      Promise.resolve().then(() => {
        setDidApplyParams(true);
      });

      return;
    }

    if (unitParam) {
      Promise.resolve().then(() => {
        setSelectedUnit(unitParam);
      });
    }

    Promise.resolve().then(() => {
      setDidApplyParams(true);
    });
  }, [classes, didApplyParams, initialClassParam, initialUnitParam]);

  const unitOptions = useMemo(() => {
    const map = new Map<string, string>();

    classes.forEach((item) => {
      const label = (item.unit ?? "").trim() || "Sem unidade";

      const key = normalizeUnitKey(label);

      if (!map.has(key)) map.set(key, label);
    });

    return ["", ...Array.from(map.values()).sort((a, b) => a.localeCompare(b))];
  }, [classes]);

  const hasUnitSelected = selectedUnit.trim() !== "";

  const filteredClasses = useMemo(() => {
    const selectedKey = normalizeUnitKey(selectedUnit);

    if (!hasUnitSelected) return [];

    const list = classes.filter(
      (item) => normalizeUnitKey(item.unit || "Sem unidade") === selectedKey,
    );

    return [...list].sort((a, b) => {
      const aRange = parseAgeBandRange(a.ageBand || a.name);

      const bRange = parseAgeBandRange(b.ageBand || b.name);

      if (aRange.start !== bRange.start) return aRange.start - bRange.start;

      if (aRange.end !== bRange.end) return aRange.end - bRange.end;

      return aRange.label.localeCompare(bRange.label);
    });
  }, [classes, hasUnitSelected, selectedUnit]);

  const selectedClass = useMemo(
    () => classes.find((item) => item.id === selectedClassId) ?? null,

    [classes, selectedClassId],
  );

  useEffect(() => {
    Promise.resolve().then(() => {
      setPeriodizationGoal(selectedClass?.goal ?? "");
    });
    Promise.resolve().then(() => {
      setPeriodizationMvLevel(selectedClass?.mvLevel ?? "");
    });
    Promise.resolve().then(() => {
      setPeriodizationCycleStartDate(selectedClass?.cycleStartDate ?? "");
    });
    Promise.resolve().then(() => {
      setPeriodizationSetupError("");
    });
  }, [
    selectedClass?.cycleStartDate,
    selectedClass?.goal,
    selectedClass?.id,
    selectedClass?.mvLevel,
  ]);

  const isPeriodizationConfigured =
    isClassPeriodizationConfigured(selectedClass);

  const isPeriodizationSetupDirty = Boolean(
    selectedClass &&
    (periodizationGoal.trim() !== selectedClass.goal.trim() ||
      periodizationMvLevel !== selectedClass.mvLevel ||
      periodizationCycleStartDate !== selectedClass.cycleStartDate ||
      cycleLength !== selectedClass.cycleLengthWeeks),
  );
  const periodizationBackFallback = useMemo(() => {
    const explicitBackTo =
      initialBackToParam.startsWith("/") && !initialBackToParam.startsWith("//")
        ? initialBackToParam
        : "";

    if (explicitBackTo) return explicitBackTo;
    if (selectedClass?.id) return `/class/${selectedClass.id}`;

    const initialClass = initialClassParam;

    return initialClass ? `/class/${initialClass}` : scopedRoutes.home;
  }, [initialBackToParam, initialClassParam, scopedRoutes.home, selectedClass?.id]);
  const periodizationKnowledgeDomain = useMemo(
    () =>
      selectedClass
        ? resolveWeeklyAutopilotKnowledgeDomain(selectedClass)
        : null,
    [selectedClass],
  );
  const isCompetitiveMode = isCompetitivePlanningMode(
    competitiveProfile?.planningMode,
  );
  const activeCycleStartDateCandidate =
    competitiveProfile?.cycleStartDate?.trim() ||
    selectedClass?.cycleStartDate ||
    formatIsoDate(new Date());

  useEffect(() => {
    let alive = true;

    if (!selectedClass || !periodizationKnowledgeDomain) {
      Promise.resolve().then(() => {
        setPeriodizationKnowledgeSnapshot(null);
      });
      Promise.resolve().then(() => {
        setIsLoadingPeriodizationKnowledge(false);
      });
      return;
    }

    Promise.resolve().then(() => {
      setPeriodizationKnowledgeSnapshot(null);
    });
    Promise.resolve().then(() => {
      setIsLoadingPeriodizationKnowledge(true);
    });

    const timer = setTimeout(() => {
      (async () => {
        try {
          const snapshot = await measureAsync(
            "screen.periodization.load.knowledgeSnapshot",
            () =>
              getKnowledgeBaseSnapshot({
                organizationId: activeOrganization?.id ?? null,
                domain: periodizationKnowledgeDomain,
              }),
            {
              screen: "periodization",
              classId: selectedClass.id,
              domain: periodizationKnowledgeDomain,
            },
          );

          if (!alive) return;

          setPeriodizationKnowledgeSnapshot(snapshot);
        } finally {
          if (alive) setIsLoadingPeriodizationKnowledge(false);
        }
      })().catch(() => {
        if (!alive) return;
        setPeriodizationKnowledgeSnapshot(null);
        setIsLoadingPeriodizationKnowledge(false);
      });
    }, 0);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [activeOrganization?.id, periodizationKnowledgeDomain, selectedClass]);

  const plansFabBottom = Math.max(insets.bottom + 166, 182);
  const plansFabMenuBottom = plansFabBottom + 74;
  const plansFabRight = 16;
  const plansFabPositionStyle =
    Platform.OS === "web"
      ? ({
          position: "fixed",
          right: plansFabRight,
          bottom: plansFabBottom,
        } as any)
      : {
          position: "absolute" as const,
          right: plansFabRight,
          bottom: plansFabBottom,
        };
  const plansFabMenuPositionStyle =
    Platform.OS === "web"
      ? ({
          position: "fixed",
          right: plansFabRight,
          bottom: plansFabMenuBottom,
        } as any)
      : {
          position: "absolute" as const,
          right: plansFabRight,
          bottom: plansFabMenuBottom,
        };

  useEffect(() => {
    Animated.timing(planFabAnim, {
      toValue: showPlanFabMenu ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [planFabAnim, showPlanFabMenu]);

  const classNameLabel = normalizeText(selectedClass?.name ?? "Turma");
  const classGenderLabel = selectedClass?.gender ?? "misto";
  const classStartTimeLabel = selectedClass?.startTime
    ? normalizeText(`Horário ${selectedClass.startTime}`)
    : normalizeText("Horário indefinido");
  const sportProfile = useMemo<SportProfile>(
    () => resolveSportProfile(selectedClass?.modality ?? "voleibol"),
    [selectedClass?.modality],
  );
  const sportLabel = useMemo(() => getSportLabel(sportProfile), [sportProfile]);
  const weeklySessions = useMemo(() => {
    const classDays = selectedClass?.daysOfWeek?.length ?? 0;
    return Math.max(1, classDays || sessionsPerWeek || 2);
  }, [selectedClass, sessionsPerWeek]);

  const activeCycle = useMemo(
    () => planningCycles.find((c) => c.status === "active") ?? null,
    [planningCycles],
  );
  const isViewingActiveCycle = useMemo(() => {
    return Boolean(
      activeCycle &&
        (!currentSelectedMonth ||
          isMonthWithinPlanningCycle(activeCycle, currentSelectedMonth)),
    );
  }, [activeCycle, currentSelectedMonth]);
  const activePeriodizationPolicy = useMemo(
    () => parsePeriodizationPolicy(activeCycle?.periodizationPolicyJson),
    [activeCycle?.periodizationPolicyJson],
  );
  const effectiveCycleLength = useMemo(() => {
    const cycleStart = parseIsoDate(activeCycle?.startDate ?? null);
    const cycleEnd = parseIsoDate(activeCycle?.endDate ?? null);

    if (!cycleStart || !cycleEnd) return cycleLength;

    const startUtc = Date.UTC(
      cycleStart.getFullYear(),
      cycleStart.getMonth(),
      cycleStart.getDate(),
    );
    const endUtc = Date.UTC(
      cycleEnd.getFullYear(),
      cycleEnd.getMonth(),
      cycleEnd.getDate(),
    );

    if (endUtc < startUtc) return cycleLength;

    const daysInclusive =
      Math.floor((endUtc - startUtc) / (24 * 60 * 60 * 1000)) + 1;
    const weeks = Math.round(daysInclusive / 7);
    return Math.max(1, Math.min(52, weeks));
  }, [activeCycle?.endDate, activeCycle?.startDate, cycleLength]);

  const visibleClassPlans = useMemo(
    () => getPlansWithinCycle(classPlans, effectiveCycleLength),
    [classPlans, effectiveCycleLength],
  );

  const activeCycleStartDate =
    activeCycle?.startDate?.trim() || activeCycleStartDateCandidate;
  const historyCycles = useMemo(
    () => planningCycles.filter((c) => c.status === "archived"),
    [planningCycles],
  );
  const managerPeriodizationPolicy = useMemo(() => {
    if (activeCycle) return activePeriodizationPolicy;
    const latestArchivedCycle = [...historyCycles].sort((left, right) => {
      const dateOrder = right.endDate.localeCompare(left.endDate);
      return dateOrder || right.year - left.year;
    })[0];
    return parsePeriodizationPolicy(latestArchivedCycle?.periodizationPolicyJson);
  }, [activeCycle, activePeriodizationPolicy, historyCycles]);
  const managerBaseDraft = useMemo<PeriodizationManagerDraft>(
    () => ({
      goal: periodizationGoal || selectedClass?.goal || "",
      mvLevel: periodizationMvLevel || selectedClass?.mvLevel || "",
      daysOfWeek: selectedClass?.daysOfWeek ?? [],
      startTime: selectedClass?.startTime ?? "",
      durationMinutes: selectedClass?.durationMinutes ?? 60,
      cycleStartDate:
        periodizationCycleStartDate || selectedClass?.cycleStartDate || "",
      cycleLengthWeeks:
        cycleLength || selectedClass?.cycleLengthWeeks || 52,
      loadModel: managerPeriodizationPolicy.loadModel,
      recoveryWeeks: managerPeriodizationPolicy.recoveryWeeks,
      intensityMin: managerPeriodizationPolicy.intensityMin,
      intensityMax: managerPeriodizationPolicy.intensityMax,
      gameLevel: managerPeriodizationPolicy.classDiagnostic?.gameLevel ?? "3x3",
      netHeightMeters:
        managerPeriodizationPolicy.classDiagnostic?.netHeightMeters ?? 2.2,
      teacherContext:
        managerPeriodizationPolicy.classDiagnostic?.teacherContext ?? "",
    }),
    [
      cycleLength,
      managerPeriodizationPolicy,
      periodizationCycleStartDate,
      periodizationGoal,
      periodizationMvLevel,
      selectedClass,
    ],
  );
  const managerInitialDraft = useMemo(
    () =>
      periodizationManagerMode === "create-next"
        ? buildNextCycleDraft(managerBaseDraft, planningCycles)
        : managerBaseDraft,
    [managerBaseDraft, periodizationManagerMode, planningCycles],
  );

  const weekSessions = useMemo(() => {
    if (!editingWeek || !selectedClass || !activeCycleStartDate) return [];
    const existingPlan = visibleClassPlans.find(
      (p) => p.weekNumber === editingWeek,
    );
    const planStartDate =
      existingPlan?.startDate ??
      (() => {
        const base = new Date(`${activeCycleStartDate}T00:00:00`);
        base.setDate(base.getDate() + (editingWeek - 1) * 7);
        const y = base.getFullYear();
        const m = String(base.getMonth() + 1).padStart(2, "0");
        const d = String(base.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      })();
    return buildWeekSessionPreview({
      startDate: planStartDate,
      daysOfWeek: selectedClass.daysOfWeek ?? [],
      weeklySessions,
    });
  }, [
    activeCycleStartDate,
    editingWeek,
    selectedClass,
    visibleClassPlans,
    weeklySessions,
  ]);

  const periodizationKnowledgeGraph = useMemo(() => {
    if (!selectedClass || !periodizationKnowledgeSnapshot) return null;
    return toPlanningGraphFromClassPlans({
      classId: selectedClass.id,
      organizationId: selectedClass.organizationId,
      cycleStartDate: activeCycleStartDate,
      classPlans: visibleClassPlans,
      knowledgeSnapshot: periodizationKnowledgeSnapshot,
    });
  }, [
    activeCycleStartDate,
    visibleClassPlans,
    periodizationKnowledgeSnapshot,
    selectedClass,
  ]);

  const periodizationKnowledgeBaselineGraph = useMemo(() => {
    if (!selectedClass) return null;
    return toPlanningGraphFromClassPlans({
      classId: selectedClass.id,
      organizationId: selectedClass.organizationId,
      cycleStartDate: activeCycleStartDate,
      classPlans: visibleClassPlans,
      knowledgeSnapshot: null,
    });
  }, [activeCycleStartDate, selectedClass, visibleClassPlans]);

  const periodizationPlanReview = useMemo(() => {
    if (
      !periodizationKnowledgeGraph ||
      !periodizationKnowledgeSnapshot ||
      !periodizationKnowledgeBaselineGraph
    ) {
      return null;
    }

    const review = buildPlanReviewSummary(
      periodizationKnowledgeGraph,
      periodizationKnowledgeSnapshot,
    );
    const diffs = periodizationKnowledgeGraph.weeks
      .map((week, index) => {
        const baselineWeek = periodizationKnowledgeBaselineGraph.weeks[index];
        if (!baselineWeek) return null;
        const diff = buildPlanDiff(baselineWeek, week);
        return diff.changes.length > 0 ? diff : null;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .slice(0, 3);

    return {
      ...review,
      diffs,
      warnings: review.issues
        .filter((issue) => issue.severity !== "info")
        .map((issue) => issue.message),
    };
  }, [
    periodizationKnowledgeBaselineGraph,
    periodizationKnowledgeGraph,
    periodizationKnowledgeSnapshot,
  ]);

  const periodizationModel = useMemo<PeriodizationModel>(() => {
    if (isCompetitiveMode) return "competitivo";
    if (ageBand === "12-14") return "formacao";
    return "iniciacao";
  }, [ageBand, isCompetitiveMode]);
  const baseCyclePanelTitle = useMemo(() => {
    if (periodizationModel === "iniciacao") {
      return `Macrociclo — Desenvolvimento motor da ${classNameLabel}`;
    }
    if (periodizationModel === "formacao") {
      return `Macrociclo — Formação técnico-tática da ${classNameLabel}`;
    }
    const target = normalizeText(
      competitiveProfile?.targetCompetition ?? "",
    ).trim();
    if (target) return `Macrociclo — Preparação para ${target}`;
    return `Macrociclo — Preparação competitiva de ${sportLabel} da ${classNameLabel}`;
  }, [
    classNameLabel,
    competitiveProfile?.targetCompetition,
    periodizationModel,
    sportLabel,
  ]);
  const cyclePanelTitle = useMemo(() => {
    const custom = selectedClassId
      ? normalizeText(customCycleTitles[selectedClassId] ?? "").trim()
      : "";
    return custom || baseCyclePanelTitle;
  }, [baseCyclePanelTitle, customCycleTitles, selectedClassId]);

  const openCycleTitleEditor = useCallback(() => {
    if (!selectedClassId) return;
    setCycleTitleDraft(cyclePanelTitle);
    setIsEditingCycleTitle(true);
  }, [cyclePanelTitle, selectedClassId]);

  const cancelCycleTitleEditor = useCallback(() => {
    setCycleTitleDraft(cyclePanelTitle);
    setIsEditingCycleTitle(false);
  }, [cyclePanelTitle]);

  const saveCycleTitleEditor = useCallback(() => {
    if (!selectedClassId) {
      setIsEditingCycleTitle(false);
      return;
    }
    const next = normalizeText(cycleTitleDraft).trim();
    setCustomCycleTitles((prev) => {
      const copy = { ...prev };
      if (!next || next === baseCyclePanelTitle) {
        delete copy[selectedClassId];
      } else {
        copy[selectedClassId] = next;
      }
      return copy;
    });
    setIsEditingCycleTitle(false);
  }, [
    baseCyclePanelTitle,
    cycleTitleDraft,
    selectedClassId,
    setCustomCycleTitles,
  ]);

  useEffect(() => {
    if (!selectedClassId) {
      Promise.resolve().then(() => {
        setCompetitiveProfile(null);
        setSavedCompetitiveProfile(null);
      });
      Promise.resolve().then(() => {
        setCalendarExceptions([]);
      });
      Promise.resolve().then(() => {
        setExceptionDateInput("");
      });
      Promise.resolve().then(() => {
        setExceptionReasonInput("");
      });
      Promise.resolve().then(() => {
        setCompetitiveTargetDateInput("");
      });
      Promise.resolve().then(() => {
        setCompetitiveCycleStartDateInput("");
      });
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const [profile, exceptions] = await Promise.all([
          getClassCompetitiveProfile(selectedClassId, {
            organizationId: activeOrganization?.id ?? null,
          }),
          getClassCalendarExceptions(selectedClassId, {
            organizationId: activeOrganization?.id ?? null,
          }),
        ]);
        if (cancelled) return;
        setCompetitiveProfile(profile);
        setSavedCompetitiveProfile(profile);
        setCalendarExceptions(exceptions);
        setExceptionDateInput("");
        setExceptionReasonInput("");
      } catch (error) {
        if (cancelled) return;
        setCompetitiveProfile(null);
        setSavedCompetitiveProfile(null);
        setCalendarExceptions([]);
        logAction("periodization_competitive_load_failed", {
          classId: selectedClassId,
          organizationId: activeOrganization?.id ?? null,
          error: String(error),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeOrganization?.id, selectedClassId]);

  useEffect(() => {
    if (!selectedClass) {
      Promise.resolve().then(() => {
        setCompetitiveTargetDateInput("");
      });
      Promise.resolve().then(() => {
        setCompetitiveCycleStartDateInput("");
      });
      return;
    }

    Promise.resolve().then(() => {
      setCompetitiveTargetDateInput(
        formatDateForInput(competitiveProfile?.targetDate ?? ""),
      );
    });
    Promise.resolve().then(() => {
      setCompetitiveCycleStartDateInput(
        formatDateForInput(
          competitiveProfile?.cycleStartDate ??
            selectedClass.cycleStartDate ??
            formatIsoDate(new Date()),
        ),
      );
    });
  }, [
    competitiveProfile?.cycleStartDate,
    competitiveProfile?.targetDate,
    selectedClass,
  ]);

  const refreshRecentSessionSummaries = useCallback(async () => {
    const request = ++recentSessionHistoryRequest.current;
    if (!selectedClass) {
      setRecentSessionHistory({ classId: "", entries: [] });
      return null;
    }
    try {
      const [plans, sessionEvidence, sessionLogs] = await Promise.all([
          getTrainingPlans({
            organizationId:
              selectedClass.organizationId ?? activeOrganization?.id ?? null,
            classId: selectedClass.id,
            status: "final",
            orderBy: "createdat_desc",
            limit: 24,
          }),
          getTrainingSessionEvidenceByClass(selectedClass.id, {
            organizationId:
              selectedClass.organizationId ?? activeOrganization?.id ?? null,
          }),
          getSessionLogsByClass(selectedClass.id, {
            organizationId:
              selectedClass.organizationId ?? activeOrganization?.id ?? null,
            limit: 24,
          }),
      ]);
      if (request !== recentSessionHistoryRequest.current) return null;
      const summaries = buildRecentSessionSummary({
            classId: selectedClass.id,
            plans,
            sessions: sessionEvidence.sessions,
            attendance: sessionEvidence.attendance,
            sessionLogs,
            limit: 6,
      });
      setRecentSessionHistory({ classId: selectedClass.id, entries: summaries });
      return summaries;
    } catch (error) {
      if (request !== recentSessionHistoryRequest.current) return null;
      setRecentSessionHistory({ classId: selectedClass.id, entries: [] });
      logAction("periodization_recent_history_load_failed", {
          classId: selectedClass.id,
          organizationId:
            selectedClass.organizationId ?? activeOrganization?.id ?? null,
          error: String(error),
      });
      return null;
    }
  }, [activeOrganization, selectedClass]);

  useFocusEffect(
    useCallback(() => {
      void refreshRecentSessionSummaries();
    }, [refreshRecentSessionSummaries]),
  );

  useEffect(() => {
    if (hasInitialClass) return;

    if (!hasUnitSelected) {
      Promise.resolve().then(() => {
        setSelectedClassId("");
      });

      return;
    }

    if (!filteredClasses.length) {
      Promise.resolve().then(() => {
        setSelectedClassId("");
      });

      return;
    }

    if (allowEmptyClass && !selectedClassId) {
      return;
    }

    if (
      selectedClassId &&
      filteredClasses.some((item) => item.id === selectedClassId)
    ) {
      return;
    }

    Promise.resolve().then(() => {
      setSelectedClassId(filteredClasses[0].id);
    });
  }, [
    allowEmptyClass,
    filteredClasses,
    hasInitialClass,
    hasUnitSelected,
    selectedClassId,
  ]);

  useEffect(() => {
    if (!hasUnitSelected) {
      Promise.resolve().then(() => {
        setUnitMismatchWarning("");
      });

      return;
    }

    if (
      selectedClass &&
      normalizeUnitKey(selectedClass.unit || "Sem unidade") !== normalizeUnitKey(selectedUnit)
    ) {
      Promise.resolve().then(() => {
        setSelectedClassId("");
      });

      Promise.resolve().then(() => {
        setUnitMismatchWarning(
          "A turma selecionada pertence a outra unidade. Selecione uma turma desta unidade.",
        );
      });

      return;
    }

    Promise.resolve().then(() => {
      setUnitMismatchWarning("");
    });
  }, [hasUnitSelected, selectedClass, selectedUnit]);

  useEffect(() => {
    if (!selectedClass) return;

    const next = resolvePlanBand(normalizeAgeBand(selectedClass.ageBand));

    Promise.resolve().then(() => {
      setAgeBand(next);
    });

    if (typeof selectedClass.cycleLengthWeeks === "number") {
      const cycleValue =
        selectedClass.cycleLengthWeeks as (typeof cycleOptions)[number];

      if (isSupportedPlanningCycleLength(cycleValue)) {
        Promise.resolve().then(() => {
          setCycleLength(cycleValue);
        });
      } else {
        Promise.resolve().then(() => {
          setCycleLength(DEFAULT_ANNUAL_CYCLE_LENGTH);
        });
      }
    } else {
      Promise.resolve().then(() => {
        setCycleLength(DEFAULT_ANNUAL_CYCLE_LENGTH);
      });
    }

    if (selectedClass.daysOfWeek.length) {
      const nextSessions = selectedClass.daysOfWeek
        .length as (typeof sessionsOptions)[number];

      if (sessionsOptions.includes(nextSessions)) {
        Promise.resolve().then(() => {
          setSessionsPerWeek(nextSessions);
        });
      }
    }
  }, [selectedClass]);

  useEffect(() => {
    if (!selectedClass) {
      setAcwrLimits({ high: "1.3", low: "0.8" });

      acwrSavedRef.current = { high: "1.3", low: "0.8" };

      return;
    }

    const nextHigh =
      typeof selectedClass.acwrHigh === "number"
        ? String(selectedClass.acwrHigh)
        : "1.3";

    const nextLow =
      typeof selectedClass.acwrLow === "number"
        ? String(selectedClass.acwrLow)
        : "0.8";

    const next = { high: nextHigh, low: nextLow };

    setAcwrLimits(next);

    acwrSavedRef.current = next;
  }, [selectedClass, setAcwrLimits]);

  useEffect(() => {
    const validation = validateAcwrLimits(acwrLimits);

    setAcwrLimitError(validation.ok ? "" : validation.message);
  }, [acwrLimits, acwrLimits.high, acwrLimits.low, setAcwrLimitError]);

  const persistAcwrLimits = useCallback(
    async (next: { high: string; low: string }) => {
      if (!selectedClassId) return;

      const validation = validateAcwrLimits(next);

      if (!validation.ok) return;

      const { highValue, lowValue } = validation;

      if (
        acwrSavedRef.current.high === next.high &&
        acwrSavedRef.current.low === next.low
      ) {
        return;
      }

      try {
        await updateClassAcwrLimits(selectedClassId, {
          high: highValue,

          low: lowValue,
        });

        acwrSavedRef.current = { high: next.high, low: next.low };

        setClasses((prev) =>
          prev.map((item) =>
            item.id === selectedClassId
              ? { ...item, acwrHigh: highValue, acwrLow: lowValue }
              : item,
          ),
        );
      } catch {
        logAction("acwr_limits_save_failed", {
          classId: selectedClassId,

          high: next.high,

          low: next.low,
        });
      }
    },

    [selectedClassId],
  );

  useEffect(() => {
    if (!selectedClassId) return;

    const handle = setTimeout(() => {
      void persistAcwrLimits(acwrLimits);
    }, 600);

    return () => clearTimeout(handle);
  }, [
    acwrLimits,
    acwrLimits.high,
    acwrLimits.low,
    persistAcwrLimits,
    selectedClassId,
  ]);

  useClassPlansLoader({
    selectedClassId,
    selectedClass,
    activeCycle,
    activeCycleYear:
      activeCycle?.year ?? (Number(activeCycleStartDate.slice(0, 4)) || null),
    loadPlans: resolvedPlanningCyclesClassId === selectedClassId,
    loadAcwr: false,
    acwrLimits,
    setClassPlans,
    setCycleLength,
    setAcwrRatio,
    setAcwrMessage,
    setPainAlert,
    setPainAlertDates,
  });

  const competitivePreviewPlans = useMemo(() => {
    if (!selectedClass || !isCompetitiveMode) return [];
    return toCompetitiveClassPlans({
      classId: selectedClass.id,
      cycleLength: effectiveCycleLength,
      cycleStartDate: activeCycleStartDate,
      daysOfWeek: selectedClass.daysOfWeek,
      exceptions: calendarExceptions,
      profile: {
        planningMode: "adulto-competitivo",
        targetCompetition: competitiveProfile?.targetCompetition ?? "",
        tacticalSystem: competitiveProfile?.tacticalSystem ?? "5x1",
      },
    });
  }, [
    activeCycleStartDate,
    calendarExceptions,
    competitiveProfile?.targetCompetition,
    competitiveProfile?.tacticalSystem,
    effectiveCycleLength,
    isCompetitiveMode,
    selectedClass,
  ]);

  const weekPlans = useWeekPlans({
    activeCycleStartDate,
    ageBand,
    calendarExceptions,
    classPlans,
    competitivePreviewPlans,
    cycleLength: effectiveCycleLength,
    isCompetitiveMode,
    periodizationModel,
    sportProfile,
    selectedClass,
    weeklySessions,
  });

  const visibleCompetitivePreviewPlans = useMemo(
    () => getPlansWithinCycle(competitivePreviewPlans, effectiveCycleLength),
    [competitivePreviewPlans, effectiveCycleLength],
  );

  const hasWeekPlans = hasRenderableWeekPlans({
    persistedPlanCount: visibleClassPlans.length,
    computedWeekCount: weekPlans.length,
  });
  const displayedCyclePanelTitle = hasWeekPlans
    ? cyclePanelTitle
    : normalizeText("Painel do ciclo");

  const filteredWeekPlans = useMemo(() => {
    if (!hasWeekPlans) return [];

    if (cycleFilter === "all") return weekPlans;

    const target = cycleFilter === "manual" ? "MANUAL" : "AUTO";

    return weekPlans.filter((week) => week.source === target);
  }, [cycleFilter, hasWeekPlans, weekPlans]);

  const periodizationRows = useMemo(() => {
    if (!selectedClass) return [];

    const sourcePlans = visibleClassPlans.length
      ? visibleClassPlans
      : visibleCompetitivePreviewPlans;
    const sourcePlansByWeek = new Map(
      sourcePlans.map((plan) => [plan.weekNumber, plan]),
    );

    return weekPlans.map((week) => {
      const plan = sourcePlansByWeek.get(week.week);

      if (plan) {
        const meta = isCompetitiveMode
          ? buildCompetitiveWeekMeta({
              weekNumber: week.week,
              cycleStartDate: activeCycleStartDate,
              daysOfWeek: selectedClass.daysOfWeek,
              exceptions: calendarExceptions,
            })
          : null;

        return {
          week: week.week,
          dateRange: meta?.dateRangeLabel ?? week.dateRange ?? "",
          sessionDates: meta?.sessionDatesLabel ?? week.sessionDatesLabel ?? "",
          phase: normalizeText(plan.phase),
          theme: normalizeText(plan.theme),
          technicalFocus: normalizeText(plan.technicalFocus),
          physicalFocus: normalizeText(plan.physicalFocus),
          constraints: normalizeText(plan.constraints),
          mvFormat: normalizeText(plan.mvFormat),
          jumpTarget: normalizeText(plan.jumpTarget),
          rpeTarget: normalizeText(plan.rpeTarget),
          source: plan.source,
        };
      }

      return {
        week: week.week,
        dateRange: week.dateRange ?? "",
        sessionDates: week.sessionDatesLabel ?? "",
        phase: normalizeText(week.title),
        theme: normalizeText(week.focus),
        technicalFocus: normalizeText(week.focus),
        physicalFocus: normalizeText(getPhysicalFocus(ageBand)),
        constraints: normalizeText(week.notes.join(" | ")),
        mvFormat: normalizeText(getMvFormat(ageBand)),
        jumpTarget: normalizeText(week.jumpTarget),
        rpeTarget: normalizeText(week.PSETarget),
        source: week.source,
      };
    });
  }, [
    activeCycleStartDate,
    ageBand,
    calendarExceptions,
    isCompetitiveMode,
    selectedClass,
    visibleClassPlans,
    visibleCompetitivePreviewPlans,
    weekPlans,
  ]);

  const hasPeriodizationRows = periodizationRows.length > 0;
  const canExportPlans =
    Boolean(selectedClass) && hasPeriodizationRows && hasWeekPlans;

  const summary = (() => {
    if (isCompetitiveMode) {
      return [
        "Planejamento competitivo por turma com datas reais",
        `Sistema tatico: ${competitiveProfile?.tacticalSystem?.trim() || "5x1"}`,
        competitiveProfile?.targetCompetition?.trim()
          ? `Competicao-alvo: ${competitiveProfile.targetCompetition.trim()}`
          : "Sem competicao-alvo definida",
      ];
    }

    if (ageBand === "06-08") {
      return [
        "Foco em alfabetização motora e jogo",

        "Sessões curtas e lúdicas",

        "Sem cargas externas",
      ];
    }

    if (ageBand === "09-11") {
      return [
        "Fundamentos + tomada de decisão",

        "Controle de volume e saltos",

        "Aquecimento preventivo simples",
      ];
    }

    return [
      "Técnica eficiente + sistema de jogo",

      "Força moderada e pliometria controlada",

      "Monitorar PSE e recuperação",
    ];
  })();

  const progressBars = weekPlans.map((week) => volumeToRatio[week.volume]);

  const { currentWeek, periodizationContext } = useMemo(
    () =>
      resolvePeriodizationScreenContext({
        activeCycleStartDate,
        visibleClassPlans,
        weekPlans,
        competitiveProfile,
        periodizationModel,
        ageBand,
        selectedClassGoal: selectedClass?.goal ?? null,
        normalizeText,
        parsePseTarget,
      }),
    [
      activeCycleStartDate,
      ageBand,
      competitiveProfile,
      periodizationModel,
      selectedClass?.goal,
      visibleClassPlans,
      weekPlans,
    ],
  );

  const cyclePanelCellWidth = 64;
  const cyclePanelCellGap = 6;
  const cyclePanelLabelWidth = 100;
  const cyclePanelRowHeight = 32;
  const cyclePanelRowGap = 5;

  const cyclePanelScrollRef = useRef<ScrollView>(null);
  const [weekSwitchOpacity] = useState(() => new Animated.Value(1));
  const [weekSwitchTranslateX] = useState(() => new Animated.Value(0));
  const weekSwitchDirectionRef = useRef<-1 | 0 | 1>(1);
  const shouldRealignCurrentWeekRef = useRef(false);

  const monthSegments = useMemo(() => {
    return buildMonthSegments({
      weekCount: weekPlans.length,
      cycleStartDate:
        activeCycleStartDate || visibleClassPlans[0]?.startDate || null,
      plans: visibleClassPlans,
    });
  }, [activeCycleStartDate, visibleClassPlans, weekPlans.length]);

  const macroSegments = useMemo(() => {
    if (!weekPlans.length)
      return [] as { label: string; length: number }[];
    const lengths = splitSegmentLengths(weekPlans.length, 3);
    if (periodizationModel === "iniciacao") {
      return [
        {
          label: normalizeText("Período de Exploração Motora"),
          length: lengths[0] ?? 1,
        },
        {
          label: normalizeText("Período de Fundamentos Básicos"),
          length: lengths[1] ?? 1,
        },
        {
          label: normalizeText("Período de Consolidação Lúdica"),
          length: lengths[2] ?? 1,
        },
      ];
    }
    if (periodizationModel === "formacao") {
      return [
        {
          label: normalizeText("Período de Base Técnica"),
          length: lengths[0] ?? 1,
        },
        {
          label: normalizeText("Período de Desenvolvimento Técnico"),
          length: lengths[1] ?? 1,
        },
        {
          label: normalizeText("Período de Integração de Jogo"),
          length: lengths[2] ?? 1,
        },
      ];
    }
    return [
      {
        label: normalizeText("Período Preparatório Geral"),
        length: lengths[0] ?? 1,
      },
      {
        label: normalizeText("Período Preparatório Específico"),
        length: lengths[1] ?? 1,
      },
      { label: normalizeText("Período Competitivo"), length: lengths[2] ?? 1 },
    ];
  }, [periodizationModel, weekPlans.length]);

  const mesoSegments = useMemo(() => {
    if (!weekPlans.length)
      return [] as { label: string; length: number }[];
    const desiredBlocks = Math.min(
      4,
      Math.max(2, Math.ceil(weekPlans.length / 4)),
    );
    const baseSize = Math.floor(weekPlans.length / desiredBlocks);
    let remainder = weekPlans.length % desiredBlocks;
    const segments: { label: string; length: number }[] = [];

    for (let i = 0; i < desiredBlocks; i += 1) {
      const extra = remainder > 0 ? 1 : 0;
      remainder = Math.max(0, remainder - 1);
      const length = Math.max(1, baseSize + extra);
      segments.push({ label: `Meso ${i + 1}`, length });
    }

    return segments;
  }, [weekPlans.length]);

  const monthWeekNumbers = useMemo(() => {
    return buildMonthWeekNumbers({
      weekCount: weekPlans.length,
      cycleStartDate:
        activeCycleStartDate || visibleClassPlans[0]?.startDate || null,
      plans: visibleClassPlans,
    });
  }, [activeCycleStartDate, visibleClassPlans, weekPlans.length]);

  const dominantBlockSegments = useMemo(() => {
    if (!weekPlans.length)
      return [] as { label: string; length: number }[];

    if (periodizationModel === "iniciacao") {
      const lengths = splitSegmentLengths(weekPlans.length, 4);
      return [
        { label: normalizeText("Exploração motora"), length: lengths[0] ?? 1 },
        {
          label: normalizeText("Fundamentos básicos"),
          length: lengths[1] ?? 1,
        },
        { label: normalizeText("Jogos reduzidos"), length: lengths[2] ?? 1 },
        { label: normalizeText("Consolidação"), length: lengths[3] ?? 1 },
      ].filter((seg) => seg.length > 0);
    }

    if (periodizationModel === "formacao") {
      const lengths = splitSegmentLengths(weekPlans.length, 3);
      return [
        { label: normalizeText("Base técnica"), length: lengths[0] ?? 1 },
        {
          label: normalizeText("Desenvolvimento técnico"),
          length: lengths[1] ?? 1,
        },
        { label: normalizeText("Integração tática"), length: lengths[2] ?? 1 },
      ].filter((seg) => seg.length > 0);
    }

    const prepGeneral = macroSegments[0]?.length ?? 0;
    const prepSpecific = macroSegments[1]?.length ?? 0;
    const competitive = macroSegments[2]?.length ?? 0;

    const specificDev = Math.max(1, Math.round(prepSpecific * 0.5));
    const specificPower = Math.max(1, prepSpecific - specificDev);
    const compPre = Math.max(1, Math.round(competitive * 0.65));
    const compMain = Math.max(1, competitive - compPre);

    return [
      {
        label: normalizeText("Base estrutural"),
        length: Math.max(1, prepGeneral),
      },
      { label: normalizeText("Desenvolvimento"), length: specificDev },
      { label: normalizeText("Potência específica"), length: specificPower },
      { label: normalizeText("Pré-competitivo"), length: compPre },
      { label: normalizeText("Competitivo"), length: compMain },
    ].filter((seg) => seg.length > 0);
  }, [macroSegments, periodizationModel, weekPlans.length]);

  const periodizationCopilotSnapshot = useMemo(() => {
    const classLabel = normalizeText(selectedClass?.name ?? "Turma ativa");
    const periodSummary = macroSegments
      .map((seg) => `${seg.label} (${seg.length} sem)`)
      .join(" | ");
    const dominantSummary = dominantBlockSegments
      .map((seg) => `${seg.label} (${seg.length} sem)`)
      .join(" | ");
    const nextWeek =
      weekPlans.find((week) => week.week >= currentWeek) ??
      weekPlans[weekPlans.length - 1];
    const nextDemand = nextWeek
      ? `${getDemandIndexForModel(nextWeek.volume, periodizationModel, weeklySessions, sportProfile)}/10`
      : "sem dados";
    const durationMinutes = Math.max(
      15,
      Number(selectedClass?.durationMinutes ?? 60),
    );

    return {
      classLabel,
      model: periodizationModel,
      sport: sportProfile,
      sportLabel,
      durationMinutes,
      periodSummary,
      dominantSummary,
      weeks: weekPlans.length,
      currentWeek,
      nextWeekLabel: nextWeek ? `Semana ${nextWeek.week}` : "sem semana ativa",
      nextDemand,
      nextPse: nextWeek ? normalizeText(nextWeek.PSETarget) : "sem meta",
      nextPlannedLoad: nextWeek
        ? formatPlannedLoad(nextWeek.plannedWeeklyLoad)
        : "sem carga",
      nextLoad: nextWeek
        ? getLoadLabelForModel(nextWeek.volume, periodizationModel)
        : "Baixa",
      periodizationContext: {
        ...periodizationContext,
        constraints: periodizationContext.constraints ?? [],
      },
    };
  }, [
    currentWeek,
    dominantBlockSegments,
    macroSegments,
    periodizationModel,
    periodizationContext,
    selectedClass?.durationMinutes,
    selectedClass?.name,
    sportLabel,
    sportProfile,
    weekPlans,
    weeklySessions,
  ]);

  const periodizationCopilotContext = useMemo(
    () => ({
      screen: "periodization",
      title: selectedClass
        ? `Periodização · ${normalizeText(selectedClass.name)}`
        : "Periodização",
      subtitle: "Macrociclo, blocos dominantes e demanda semanal",
      operationalFacts: selectedClass
        ? [
            {
              key: "planning_class_id",
              label: "ID da turma ativa",
              value: selectedClass.id,
              status: "info" as const,
            },
            {
              key: "planning_class",
              label: "Turma ativa",
              value: normalizeText(selectedClass.name),
              status: "info" as const,
            },
            {
              key: "periodization_cycle",
              label: "Ciclo atual",
              value: `${periodizationCopilotSnapshot.weeks} semanas · semana atual ${periodizationCopilotSnapshot.currentWeek}`,
              status: "info" as const,
            },
            {
              key: "periodization_visible_weeks",
              label: "Semanas planejadas",
              value: visibleClassPlans.length,
              status: "info" as const,
              details: visibleClassPlans.map((plan) =>
                [
                  `Semana ${plan.weekNumber}`,
                  plan.startDate ? `início ${formatDisplayDate(plan.startDate)}` : "",
                  normalizeText(plan.theme || plan.phase || "sem foco definido"),
                  `fonte ${plan.source}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
            },
          ]
        : [],
    }),
    [
      periodizationCopilotSnapshot.currentWeek,
      periodizationCopilotSnapshot.weeks,
      selectedClass,
      visibleClassPlans,
    ],
  );

  useCopilotContext(periodizationCopilotContext);

  const periodizationCopilotActions = usePeriodizationCopilotActions({
    periodizationCopilotSnapshot,
    weekPlansLength: weekPlans.length,
  });

  useCopilotActions(periodizationCopilotActions);

  const scrollCyclePanelToWeek = useCallback(
    (weekNumber: number, animated = true) => {
      if (!hasWeekPlans) return;
      const clampedWeek = Math.max(1, Math.min(weekNumber, weekPlans.length));
      const scrollToX = Math.max(
        0,
        (clampedWeek - 1) * (cyclePanelCellWidth + cyclePanelCellGap),
      );
      cyclePanelScrollRef.current?.scrollTo({ x: scrollToX, animated });
    },
    [cyclePanelCellGap, cyclePanelCellWidth, hasWeekPlans, weekPlans.length],
  );

  const focusedWeekNumber = hasWeekPlans
    ? Math.max(1, Math.min(agendaWeekNumber ?? currentWeek, weekPlans.length))
    : currentWeek;

  useEffect(() => {
    if (!hasWeekPlans) return;
    const timer = setTimeout(() => {
      scrollCyclePanelToWeek(focusedWeekNumber, false);
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWeek, hasWeekPlans, scrollCyclePanelToWeek]);

  useFocusEffect(
    useCallback(() => {
      if (!hasWeekPlans) return undefined;

      const fallbackWeek = Math.max(1, Math.min(currentWeek, weekPlans.length));
      setAgendaWeekNumber(fallbackWeek);
      shouldRealignCurrentWeekRef.current = true;

      const timer = setTimeout(() => {
        scrollCyclePanelToWeek(fallbackWeek, false);
      }, 180);

      return () => clearTimeout(timer);
    }, [currentWeek, hasWeekPlans, scrollCyclePanelToWeek, weekPlans.length]),
  );

  useEffect(() => {
    if (
      !hasWeekPlans ||
      activeTab !== "ciclo" ||
      !shouldRealignCurrentWeekRef.current
    )
      return;

    const fallbackWeek = Math.max(
      1,
      Math.min(agendaWeekNumber ?? currentWeek, weekPlans.length),
    );
    let innerTimer: ReturnType<typeof setTimeout> | null = null;

    const outerTimer = setTimeout(() => {
      innerTimer = setTimeout(() => {
        scrollCyclePanelToWeek(fallbackWeek, false);
        shouldRealignCurrentWeekRef.current = false;
      }, 60);
    }, 0);

    return () => {
      clearTimeout(outerTimer);
      if (innerTimer) clearTimeout(innerTimer);
    };
  }, [
    activeTab,
    agendaWeekNumber,
    currentWeek,
    hasWeekPlans,
    scrollCyclePanelToWeek,
    weekPlans.length,
  ]);

  useEffect(() => {
    if (!hasWeekPlans || activeTab !== "semana") return;
    const fallbackWeek = Math.max(1, Math.min(currentWeek, weekPlans.length));
    Promise.resolve().then(() => {
      setAgendaWeekNumber((prev) => {
        if (prev == null) return fallbackWeek;
        return Math.max(1, Math.min(prev, weekPlans.length));
      });
    });
  }, [activeTab, currentWeek, hasWeekPlans, weekPlans.length]);

  const activeWeekIndex = hasWeekPlans
    ? Math.max(
        0,
        Math.min((agendaWeekNumber ?? currentWeek) - 1, weekPlans.length - 1),
      )
    : 0;

  const activeWeek = hasWeekPlans
    ? (weekPlans[activeWeekIndex] ?? emptyWeek)
    : emptyWeek;
  const activeClassPlan = hasWeekPlans
    ? (visibleClassPlans.find((plan) => plan.weekNumber === activeWeek.week) ??
      null)
    : null;

  const resolveSegmentLabelForWeek = useCallback(
    (
      segments: { label: string; length: number }[],
      weekNumber: number,
    ) => {
      let cursor = 0;
      for (const segment of segments) {
        cursor += segment.length;
        if (weekNumber <= cursor) return segment.label;
      }
      return segments[segments.length - 1]?.label ?? "";
    },
    [],
  );

  const activeMacroLabel = hasWeekPlans
    ? resolveSegmentLabelForWeek(macroSegments, activeWeek.week)
    : "";
  const activeMesoLabel = hasWeekPlans
    ? resolveSegmentLabelForWeek(mesoSegments, activeWeek.week)
    : "";
  const activeDominantBlockLabel = hasWeekPlans
    ? resolveSegmentLabelForWeek(dominantBlockSegments, activeWeek.week)
    : "";

  useEffect(() => {
    if (!hasWeekPlans) {
      Promise.resolve().then(() => {
        setAgendaWeekNumber(null);
      });
      return;
    }

    const fallbackWeek = Math.max(1, Math.min(currentWeek, weekPlans.length));
    Promise.resolve().then(() => {
      setAgendaWeekNumber((prev) => {
        if (prev == null) return fallbackWeek;
        return Math.max(1, Math.min(prev, weekPlans.length));
      });
    });
  }, [currentWeek, hasWeekPlans, weekPlans.length]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setSelectedDayIndex(null);
    });
  }, [activeWeek.week]);

  useEffect(() => {
    if (!hasWeekPlans) return;
    weekSwitchOpacity.setValue(0.65);
    weekSwitchTranslateX.setValue(weekSwitchDirectionRef.current * 12);
    Animated.parallel([
      Animated.timing(weekSwitchOpacity, {
        toValue: 1,
        duration: 190,
        useNativeDriver: true,
      }),
      Animated.timing(weekSwitchTranslateX, {
        toValue: 0,
        duration: 190,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeWeek.week, hasWeekPlans, weekSwitchOpacity, weekSwitchTranslateX]);

  const goToPreviousAgendaWeek = useCallback(() => {
    weekSwitchDirectionRef.current = -1;
    setAgendaWeekNumber((prev) => {
      if (!hasWeekPlans) return prev;
      const current = prev ?? currentWeek;
      return Math.max(1, current - 1);
    });
  }, [currentWeek, hasWeekPlans]);

  const goToNextAgendaWeek = useCallback(() => {
    weekSwitchDirectionRef.current = 1;
    setAgendaWeekNumber((prev) => {
      if (!hasWeekPlans) return prev;
      const current = prev ?? currentWeek;
      return Math.min(weekPlans.length, current + 1);
    });
  }, [currentWeek, hasWeekPlans, weekPlans.length]);

  const goToWeek = useCallback(
    (weekNumber: number) => {
      weekSwitchDirectionRef.current = 0;
      setAgendaWeekNumber(Math.max(1, Math.min(weekPlans.length, weekNumber)));
    },
    [weekPlans.length],
  );

  // Removido: criação automática de semanas ao entrar na tela.

  const highLoadStreak = useMemo(() => {
    let streak = 0;

    for (let i = 0; i < weekPlans.length; i += 1) {
      if (weekPlans[i].volume === "alto") {
        streak += 1;
      } else {
        streak = 0;
      }

      if (streak >= 2) return true;
    }

    return false;
  }, [weekPlans]);

  useMemo(() => {
    if (highLoadStreak) {
      return "Duas semanas seguidas em carga alta. Considere uma semana de recuperação.";
    }

    if (activeWeek.volume === "alto") {
      return "Semana atual com carga alta. Monitore recuperação e PSE.";
    }

    return "";
  }, [highLoadStreak, activeWeek.volume]);

  const openWeekEditor = useCallback(
    (weekNumber: number) => {
      if (!selectedClass) return;

      setAgendaWeekNumber(weekNumber);

      const existing = visibleClassPlans.find(
        (plan) => plan.weekNumber === weekNumber,
      );
      const plan: ClassPlan =
        existing ??
        (isCompetitiveMode
          ? buildCompetitiveClassPlan({
              classId: selectedClass.id,
              weekNumber,
              cycleLength: effectiveCycleLength,
              cycleStartDate: activeCycleStartDate,
              daysOfWeek: selectedClass.daysOfWeek ?? [],
              exceptions: calendarExceptions,
              profile: competitiveProfile,
              source: "AUTO",
            })
          : buildClassPlan({
              classId: selectedClass.id,
              ageBand,
              startDate: activeCycleStartDate,
              weekNumber,
              source: "AUTO",
              mvLevel: selectedClass.mvLevel,
              cycleLength: effectiveCycleLength,
              model: periodizationModel,
              sessionsPerWeek: weeklySessions,
              sport: sportProfile,
            }));

      setEditingWeek(weekNumber);

      setEditingPlanId(existing?.id ?? null);

      setEditPhase(normalizeText(plan.phase));

      setEditTheme(normalizeText(plan.theme));

      setEditPedagogicalRule(normalizeText(plan.pedagogicalRule ?? ""));

      setEditTechnicalFocus(normalizeText(plan.technicalFocus));

      setEditPhysicalFocus(normalizeText(plan.physicalFocus));

      setEditConstraints(normalizeText(plan.constraints));

      setEditMvFormat(plan.mvFormat);

      setEditWarmupProfile(normalizeText(plan.warmupProfile));

      setEditJumpTarget(normalizeText(plan.jumpTarget));

      setEditPSETarget(normalizeText(plan.rpeTarget));

      setEditSource(existing ? plan.source : "AUTO");

      setShowWeekEditor(true);
    },
    [
      selectedClass,
      visibleClassPlans,
      isCompetitiveMode,
      effectiveCycleLength,
      activeCycleStartDate,
      calendarExceptions,
      competitiveProfile,
      ageBand,
      periodizationModel,
      weeklySessions,
      sportProfile,
      setEditingWeek,
      setEditingPlanId,
      setEditPhase,
      setEditTheme,
      setEditPedagogicalRule,
      setEditTechnicalFocus,
      setEditPhysicalFocus,
      setEditConstraints,
      setEditMvFormat,
      setEditWarmupProfile,
      setEditJumpTarget,
      setEditPSETarget,
      setEditSource,
    ],
  );

  const buildAutoPlanForWeek = useCallback(
    (
      weekNumber: number,
      existing: ClassPlan | null = null,
      cycleOverride?: GenerationCycleIdentity,
    ) => {
      return buildAutoWeekPlan({
        selectedClass,
        weekNumber,
        existing,
        cycleLength: effectiveCycleLength,
        activeCycleStartDate: cycleOverride?.startDate ?? activeCycleStartDate,
        isCompetitiveMode,
        calendarExceptions,
        competitiveProfile,
        ageBand,
        periodizationModel,
        weeklySessions,
        sportProfile,
        recentDailyLessonPlans,
        recentSessionSummaries,
        periodizationPolicy: activePeriodizationPolicy,
        activeCycleId: cycleOverride?.id ?? activeCycle?.id,
        policyVersion: activeCycle?.policyVersion,
      });
    },

    [
      activeCycleStartDate,
      activeCycle?.id,
      activeCycle?.policyVersion,
      ageBand,
      calendarExceptions,
      competitiveProfile,
      effectiveCycleLength,
      isCompetitiveMode,
      periodizationModel,
      recentDailyLessonPlans,
      recentSessionSummaries,
      sportProfile,
      selectedClass,
      weeklySessions,
      activePeriodizationPolicy,
    ],
  );

  const weekPlanEdits = useMemo<WeekPlanEdits>(() => ({
    phase: editPhase,
    theme: editTheme,
    pedagogicalRule: editPedagogicalRule,
    technicalFocus: editTechnicalFocus,
    physicalFocus: editPhysicalFocus,
    constraints: editConstraints,
    mvFormat: editMvFormat,
    warmupProfile: editWarmupProfile,
    jumpTarget: editJumpTarget,
    rpeTarget: editPSETarget,
  }), [editPhase, editTheme, editPedagogicalRule, editTechnicalFocus,
    editPhysicalFocus, editConstraints, editMvFormat, editWarmupProfile,
    editJumpTarget, editPSETarget]);

  const buildManualPlanForWeek = useCallback(
    (weekNumber: number, existing: ClassPlan | null): ClassPlan | null => {
      const basePlan = buildAutoPlanForWeek(weekNumber, existing);
      if (!basePlan) return null;
      return buildEditedWeekPlan({
        basePlan, existing, cycleId: activeCycle?.id ?? "", edits: weekPlanEdits,
      });
    }, [activeCycle?.id, buildAutoPlanForWeek, weekPlanEdits],
  );

  const refreshPlans = useCallback(async () => {
    if (!selectedClass) {
      setClassPlans([]);
      setRecentDailyLessonPlans([]);
      return;
    }

    const [plans, recentDailyPlans] = await Promise.all([
      getClassPlansByClass(selectedClass.id, {
        cycleId: activeCycle?.id ?? null,
        cycleYear:
          activeCycle?.year ??
          (Number(activeCycleStartDate.slice(0, 4)) || null),
      }),
      listRecentDailyLessonPlansByClass(selectedClass.id, 12),
    ]);

    setClassPlans(plans);
    setRecentDailyLessonPlans(recentDailyPlans);
  }, [activeCycle?.id, activeCycle?.year, activeCycleStartDate, selectedClass]);

  useEffect(() => {
    let alive = true;

    if (!selectedClass) {
      Promise.resolve().then(() => {
        setRecentDailyLessonPlans([]);
      });
      return;
    }

    (async () => {
      const plans = await measureAsync(
        "screen.periodization.load.recentDailyLessonPlans",
        () => listRecentDailyLessonPlansByClass(selectedClass.id, 12),
        { screen: "periodization", classId: selectedClass.id },
      );

      if (!alive) return;
      setRecentDailyLessonPlans(plans);
    })();

    return () => {
      alive = false;
    };
  }, [selectedClass]);

  // Load observability history for the selected class from local SQLite
  useEffect(() => {
    if (!selectedClass?.id) {
      Promise.resolve().then(() => {
        setPlanObservabilityHistory([]);
      });
      return;
    }
    listPlanObservabilitySummariesByClass(selectedClass.id)
      .then(setPlanObservabilityHistory)
      .catch(() => {});
  }, [selectedClass?.id]);

  const weekEditorPlanReview = useMemo<WeeklyAutopilotPlanReview | null>(() => {
    if (!selectedClass || !periodizationKnowledgeSnapshot) return null;

    const existing =
      visibleClassPlans.find((plan) => plan.weekNumber === editingWeek) ?? null;
    const draftPlan = buildManualPlanForWeek(editingWeek, existing);
    if (!draftPlan) return null;

    const editedPlans = visibleClassPlans.some(
      (plan) => plan.weekNumber === editingWeek,
    )
      ? visibleClassPlans.map((plan) =>
          plan.weekNumber === editingWeek ? draftPlan : plan,
        )
      : [...visibleClassPlans, draftPlan];

    const draftGraph = toPlanningGraphFromClassPlans({
      classId: selectedClass.id,
      organizationId: selectedClass.organizationId,
      cycleStartDate: activeCycleStartDate,
      classPlans: editedPlans,
      knowledgeSnapshot: periodizationKnowledgeSnapshot,
    });
    const baselineGraph = toPlanningGraphFromClassPlans({
      classId: selectedClass.id,
      organizationId: selectedClass.organizationId,
      cycleStartDate: activeCycleStartDate,
      classPlans: visibleClassPlans,
      knowledgeSnapshot: null,
    });

    const review = buildPlanReviewSummary(
      draftGraph,
      periodizationKnowledgeSnapshot,
    );
    const draftWeek =
      draftGraph.weeks.find((week) => week.weekNumber === editingWeek) ?? null;
    const baselineWeek =
      baselineGraph.weeks.find((week) => week.weekNumber === editingWeek) ??
      null;
    const diff =
      draftWeek && baselineWeek ? buildPlanDiff(baselineWeek, draftWeek) : null;

    return {
      ok: review.ok,
      versionLabel: review.versionLabel,
      domain: review.domain,
      diffs: diff ? [diff] : [],
      issues: review.issues,
      warnings: review.issues
        .filter((issue) => issue.severity !== "info")
        .map((issue) => issue.message),
      citations: [
        ...new Set(
          review.issues
            .map((issue) => issue.reference)
            .filter(Boolean) as string[],
        ),
      ],
    };
  }, [
    activeCycleStartDate,
    buildManualPlanForWeek,
    editingWeek,
    periodizationKnowledgeSnapshot,
    selectedClass,
    visibleClassPlans,
  ]);

  const resetWeekToAuto = useCallback(() => {
    if (!selectedClass) return;

    const existing =
      visibleClassPlans.find((plan) => plan.weekNumber === editingWeek) ?? null;

    const plan = buildAutoPlanForWeek(editingWeek, existing);

    if (!plan) return;

    setEditPhase(normalizeText(plan.phase));

    setEditTheme(normalizeText(plan.theme));

    setEditTechnicalFocus(normalizeText(plan.technicalFocus));

    setEditPhysicalFocus(normalizeText(plan.physicalFocus));

    setEditConstraints(normalizeText(plan.constraints));

    setEditMvFormat(plan.mvFormat);

    setEditWarmupProfile(normalizeText(plan.warmupProfile));

    setEditJumpTarget(normalizeText(plan.jumpTarget));

    setEditPSETarget(normalizeText(plan.rpeTarget));

    setEditSource("AUTO");
  }, [
    buildAutoPlanForWeek,
    editingWeek,
    selectedClass,
    setEditConstraints,
    setEditJumpTarget,
    setEditMvFormat,
    setEditPSETarget,
    setEditPhase,
    setEditPhysicalFocus,
    setEditSource,
    setEditTechnicalFocus,
    setEditTheme,
    setEditWarmupProfile,
    visibleClassPlans,
  ]);

  const weekSaveInFlight = useRef(false);
  const weekSaveScopeVersion = useRef(0);
  useEffect(() => () => {
    weekSaveScopeVersion.current += 1;
  }, [selectedClass?.id, activeCycle?.id]);

  const handleSaveWeek = useCallback(async () => {
    if (!selectedClass || weekSaveInFlight.current) return;
    const existing = editingPlanId
      ? classPlans.find((plan) => plan.id === editingPlanId) ?? null
      : null;
    if (editingPlanId && !existing) {
      Alert.alert("Periodização", "A semana mudou. Reabra o editor antes de salvar.");
      return;
    }
    const plan = buildManualPlanForWeek(editingWeek, existing);
    if (!plan) return;
    const scopeVersion = weekSaveScopeVersion.current;
    weekSaveInFlight.current = true;
    setIsSavingWeek(true);
    try {
      const result = await saveWeekPlan({
        scope: { classId: selectedClass.id, cycleId: activeCycle?.id ?? "" },
        existing,
        plan,
      });
      if (scopeVersion !== weekSaveScopeVersion.current) return;
      if (result.status === "saved") {
        setClassPlans((previous) => [...previous.filter((item) => item.id !== result.plan.id), result.plan]
          .sort((left, right) => left.weekNumber - right.weekNumber));
      }
      setEditSource(result.plan.source);
      setShowWeekEditor(false);
      setEditingPlanId(null);
      if (result.dailySyncFailed) {
        Alert.alert("Semana salva", "Não foi possível atualizar o aviso de revisão dos planos diários.");
      }
    } catch (error) {
      if (scopeVersion !== weekSaveScopeVersion.current) return;
      Alert.alert("Não foi possível salvar", error instanceof Error ? error.message : "Tente novamente.");
    } finally {
      weekSaveInFlight.current = false;
      setIsSavingWeek(false);
    }
  }, [selectedClass, activeCycle, classPlans, editingPlanId, editingWeek,
    buildManualPlanForWeek, setIsSavingWeek, setClassPlans, setEditSource,
    setShowWeekEditor, setEditingPlanId]);

  const closeWeekEditor = useCallback(() => {
    if (!weekSaveInFlight.current) setShowWeekEditor(false);
  }, [setShowWeekEditor]);

  const handleSelectDay = useCallback((index: number) => {
    setSelectedDayIndex(index);

    setShowDayModal(true);
  }, []);

  const handleSelectUnit = useCallback(
    (unit: string) => {
      if (!unit) {
        setSelectedUnit("");

        setSelectedClassId("");

        setAllowEmptyClass(true);

        setUnitMismatchWarning("");

        setShowUnitPicker(false);

        return;
      }

      const nextKey = normalizeUnitKey(unit);

      const currentKey = normalizeUnitKey(selectedUnit);

      const changed = nextKey !== currentKey;

      if (changed) {
        setSelectedClassId("");

        setAllowEmptyClass(true);

        setUnitMismatchWarning("");
      } else {
        setAllowEmptyClass(false);
      }

      setSelectedUnit(unit);

      setShowUnitPicker(false);

      if (
        !changed &&
        selectedClass &&
        normalizeUnitKey(selectedClass.unit || "Sem unidade") !== nextKey
      ) {
        setSelectedClassId("");

        setUnitMismatchWarning(
          "A turma selecionada pertence a outra unidade. Selecione uma turma desta unidade.",
        );
      } else if (!changed) {
        setUnitMismatchWarning("");
      }
    },
    [selectedClass, selectedUnit, setShowUnitPicker],
  );

  const handleSelectClass = useCallback(
    (cls: ClassGroup) => {
      setSelectedClassId(cls.id);

      setAllowEmptyClass(false);

      setSelectedUnit(cls.unit || "Sem unidade");
      setCurrentSelectedMonth(initialMonthParam || "");

      setUnitMismatchWarning("");

      closeClassPicker();
    },
    [initialMonthParam, closeClassPicker],
  );

  const handleClearClass = useCallback(() => {
    setSelectedClassId("");

    setAllowEmptyClass(true);

    setUnitMismatchWarning("");

    closeClassPicker();
  }, [closeClassPicker]);

  const handleSelectMeso = useCallback(
    (value: (typeof cycleOptions)[number]) => {
      setCycleLength(value);

      setShowMesoPicker(false);
    },
    [setShowMesoPicker],
  );

  const handleSelectMicro = useCallback(
    (value: (typeof sessionsOptions)[number]) => {
      setSessionsPerWeek(value);

      setShowMicroPicker(false);
    },

    [setShowMicroPicker],
  );

  const UnitOption = useMemo(
    () =>
      memo(function UnitOptionItem({
        unit,

        active,

        palette,

        onSelect,

        isFirst,
      }: {
        unit: string;

        active: boolean;

        palette: { bg: string; text: string };

        onSelect: (value: string) => void;

        isFirst: boolean;
      }) {
        return (
          <AnchoredDropdownOption
            active={active}
            onPress={() => onSelect(unit)}
          >
            <Text
              style={{
                color: active ? palette.text : colors.text,

                fontSize: 12,

                fontWeight: active ? "700" : "500",
              }}
            >
              {unit || "Selecione"}
            </Text>
          </AnchoredDropdownOption>
        );
      }),

    [colors],
  );

  const ClassOption = useMemo(
    () =>
      memo(function ClassOptionItem({
        cls,

        active,

        onSelect,
      }: {
        cls: ClassGroup;

        active: boolean;

        onSelect: (value: ClassGroup) => void;
      }) {
        return (
          <AnchoredDropdownOption active={active} onPress={() => onSelect(cls)} density="compact" accessibilityLabel={[cls.name, cls.unit, cls.ageBand].filter(Boolean).join(" · ")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Text
                style={{
                  color: active ? colors.primaryText : colors.text,

                  fontSize: compactUiMetrics.bodyFontSize,

                  fontWeight: active ? "700" : "500",
                }}
              >
                {cls.name}
              </Text>

              <ClassGenderBadge gender={cls.gender} />
            </View>
            {cls.unit ? <Text style={{ color: active ? colors.primaryText : colors.muted, fontSize: compactUiMetrics.metadataFontSize }}>{cls.unit}</Text> : null}
          </AnchoredDropdownOption>
        );
      }),

    [colors],
  );

  const MesoOption = useMemo(
    () =>
      memo(function MesoOptionItem({
        value,

        active,

        onSelect,

        isFirst,
      }: {
        value: (typeof cycleOptions)[number];

        active: boolean;

        onSelect: (value: (typeof cycleOptions)[number]) => void;

        isFirst: boolean;
      }) {
        return (
          <AnchoredDropdownOption
            active={active}
            onPress={() => onSelect(value)}
          >
            <Text
              style={{
                color: active ? colors.primaryText : colors.text,

                fontSize: compactUiMetrics.bodyFontSize,

                fontWeight: active ? "700" : "500",
              }}
            >
              {value} semanas
            </Text>
          </AnchoredDropdownOption>
        );
      }),

    [colors],
  );

  const MicroOption = useMemo(
    () =>
      memo(function MicroOptionItem({
        value,

        active,

        onSelect,

        isFirst,
      }: {
        value: (typeof sessionsOptions)[number];

        active: boolean;

        onSelect: (value: (typeof sessionsOptions)[number]) => void;

        isFirst: boolean;
      }) {
        return (
          <AnchoredDropdownOption
            active={active}
            onPress={() => onSelect(value)}
          >
            <Text
              style={{
                color: active ? colors.primaryText : colors.text,

                fontSize: compactUiMetrics.bodyFontSize,

                fontWeight: active ? "700" : "500",
              }}
            >
              {value} dias
            </Text>
          </AnchoredDropdownOption>
        );
      }),

    [colors],
  );

  const { handleGenerateMode } = useGeneratePlansMode({
    selectedClass,
    activeCycleId: activeCycle?.id ?? "",
    activeCycleYear:
      activeCycle?.year ?? (Number(activeCycleStartDate.slice(0, 4)) || null),
    cycleLength: effectiveCycleLength,
    activeCycleStartDate,
    isCompetitiveMode,
    ageBand,
    periodizationModel,
    weeklySessions,
    sportProfile,
    calendarExceptions,
    competitiveProfile,
    buildAutoPlanForWeek,
    refreshPlans,
    setClassPlans,
    setIsSavingPlans,
  });

  const appliedReportRefreshRef = useRef("");
  useEffect(() => {
    const latestSessionDate = recentSessionSummaries[0]?.sessionDate;
    if (!selectedClass || !activeCycle || !latestSessionDate) return;

    const refreshKey = `${selectedClass.id}:${activeCycle.id}:${latestSessionDate}`;
    if (appliedReportRefreshRef.current === refreshKey) return;
    appliedReportRefreshRef.current = refreshKey;

    void handleGenerateMode("auto", activeCycle, { futureOnly: true })
      .then(() => {
        setPlanningWorkspaceRefreshSignal((current) => current + 1);
      })
      .catch((error) => {
        appliedReportRefreshRef.current = "";
        logAction("periodization_report_adjustment_failed", {
          classId: selectedClass.id,
          cycleId: activeCycle.id,
          latestSessionDate,
          error: String(error),
        });
      });
  }, [activeCycle, handleGenerateMode, recentSessionSummaries, selectedClass]);

  const pendingSetupApplicationRef = useRef<{ cycle: PlanningCycle; fillOnly: boolean } | null>(null);
  useEffect(() => {
    const pending = pendingSetupApplicationRef.current;
    if (!pending || activeCycle?.id !== pending.cycle.id) return;
    pendingSetupApplicationRef.current = null;
    const generation = pending.fillOnly
      ? handleGenerateMode("fill", pending.cycle)
      : handleGenerateMode("auto", pending.cycle, {
          futureOnly: true,
          forceAutomaticUpdate: true,
        });
    void generation.then(() => {
      setPlanningWorkspaceRefreshSignal((current) => current + 1);
    }).catch((error) => {
      setPeriodizationSetupError(
        error instanceof Error
          ? error.message
          : "A configuração foi salva, mas as semanas futuras não puderam ser atualizadas.",
      );
    });
  }, [activeCycle, handleGenerateMode]);

  const handleGenerateAction = useCallback(
    (mode: "fill" | "auto" | "all") => {
      if (mode === "all") {
        confirmDialog({
          title: "Regerar tudo?",

          message:
            "Isso substitui semanas AUTO e MANUAL. Use apenas se quiser recriar todo o ciclo.",

          confirmLabel: "Regerar tudo",

          cancelLabel: "Cancelar",

          tone: "danger",

          onConfirm: () => handleGenerateMode("all"),
        });

        return;
      }

      handleGenerateMode(mode);
    },

    [confirmDialog, handleGenerateMode],
  );

  const handleSavePeriodizationSetup = useCallback(
    async (managerDraft?: PeriodizationManagerDraft) => {
      if (!selectedClass) return false;

      const goal = (managerDraft?.goal ?? periodizationGoal).trim();
      const mvLevel = managerDraft?.mvLevel ?? periodizationMvLevel;
      const cycleStartDate =
        managerDraft?.cycleStartDate ?? periodizationCycleStartDate;
      const cycleLengthWeeks = managerDraft?.cycleLengthWeeks ?? cycleLength;
      const daysOfWeek = managerDraft?.daysOfWeek ?? selectedClass.daysOfWeek;
      const startTime = managerDraft?.startTime ?? selectedClass.startTime;
      const durationMinutes =
        managerDraft?.durationMinutes ?? selectedClass.durationMinutes;
      const intensityMin =
        managerDraft?.intensityMin ?? activePeriodizationPolicy.intensityMin;
      const intensityMax =
        managerDraft?.intensityMax ?? activePeriodizationPolicy.intensityMax;
      if (!goal) {
        setPeriodizationSetupError("Informe o objetivo da turma.");
        return false;
      }
      if (!["MV1", "MV2", "MV3"].includes(mvLevel)) {
        setPeriodizationSetupError("Selecione o nível da turma.");
        return false;
      }
      if (!daysOfWeek.length) {
        setPeriodizationSetupError("Selecione ao menos um dia de aula.");
        return false;
      }
      if (!/^\d{2}:\d{2}$/.test(startTime)) {
        setPeriodizationSetupError(
          "Informe um horário válido no formato HH:MM.",
        );
        return false;
      }
      if (durationMinutes < 15 || durationMinutes > 300) {
        setPeriodizationSetupError(
          "A duração deve ficar entre 15 e 300 minutos.",
        );
        return false;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cycleStartDate)) {
        setPeriodizationSetupError("Informe a data de início do ciclo.");
        return false;
      }
      if (!isSupportedPlanningCycleLength(cycleLengthWeeks)) {
        setPeriodizationSetupError("Selecione uma duração válida para o ciclo.");
        return false;
      }
      if (
        intensityMin < 1 ||
        intensityMax > 10 ||
        intensityMin >= intensityMax
      ) {
        setPeriodizationSetupError(
          "Use uma faixa de PSE válida, com o máximo maior que o mínimo.",
        );
        return false;
      }
      const periodizationPolicy = normalizePeriodizationPolicy({
        loadModel:
          managerDraft?.loadModel ?? activePeriodizationPolicy.loadModel,
        recoveryWeeks:
          managerDraft?.recoveryWeeks ??
          activePeriodizationPolicy.recoveryWeeks,
        intensityMin,
        intensityMax,
        classDiagnostic: {
          gameLevel: managerDraft?.gameLevel ?? activePeriodizationPolicy.classDiagnostic?.gameLevel ?? "3x3",
          netHeightMeters: managerDraft?.netHeightMeters ?? activePeriodizationPolicy.classDiagnostic?.netHeightMeters ?? 2.2,
          teacherContext: managerDraft?.teacherContext ?? activePeriodizationPolicy.classDiagnostic?.teacherContext ?? "",
          updatedAt: new Date().toISOString(),
        },
      });

      const cycleYear =
        Number(cycleStartDate.slice(0, 4)) || new Date().getFullYear();
      const existingTargetCycle = planningCycles.find(
        (cycle) => cycle.status === "active" && cycle.year === cycleYear,
      );
      const convertingToShortCycle = cycleLengthWeeks === SHORT_PLANNING_CYCLE_WEEKS &&
        selectedClass.cycleLengthWeeks !== SHORT_PLANNING_CYCLE_WEEKS;
      const configuredShortCycle = selectedClass.cycleLengthWeeks === SHORT_PLANNING_CYCLE_WEEKS &&
        isClassPeriodizationConfigured(selectedClass) && planningCycles.some((cycle) => cycle.status === "active");
      if (configuredShortCycle && (
        cycleLengthWeeks !== SHORT_PLANNING_CYCLE_WEEKS || cycleStartDate !== selectedClass.cycleStartDate
      )) {
        setPeriodizationSetupError("Mantenha a data inicial e a duração para preservar as semanas do ciclo ativo.");
        return false;
      }
      const preserveCycleMessage = "Mantenha a duração atual para preservar as semanas do ciclo ativo.";
      if (convertingToShortCycle && existingTargetCycle && isClassPeriodizationConfigured(selectedClass)) {
        setPeriodizationSetupError(preserveCycleMessage);
        return false;
      }
      const archivedTargetCycle = planningCycles.find(
        (cycle) => cycle.year === cycleYear && cycle.status === "archived",
      );
      if (archivedTargetCycle) {
        setPeriodizationSetupError(
          `O ciclo de ${cycleYear} está arquivado. Escolha uma data de início em outro ano para preservar o histórico.`,
        );
        return false;
      }

      setPeriodizationSetupError("");
      setIsSavingPeriodizationSetup(true);
      try {
        if (convertingToShortCycle && existingTargetCycle) {
          const savedWeeks = await getClassPlansByClass(selectedClass.id, {
            cycleId: existingTargetCycle.id,
            cycleYear,
          });
          if (savedWeeks.length) {
            setPeriodizationSetupError(preserveCycleMessage);
            return false;
          }
        }
        await updateClass(selectedClass.id, {
          name: selectedClass.name,
          unit: selectedClass.unit,
          unitId: selectedClass.unitId,
          colorKey: selectedClass.colorKey,
          modality: selectedClass.modality,
          ageBand: selectedClass.ageBand,
          gender: selectedClass.gender,
          daysOfWeek,
          goal,
          startTime,
          durationMinutes,
          mvLevel,
          cycleStartDate,
          cycleLengthWeeks,
        });
        const ensuredCycle = await ensureActiveCycleForYear(
          selectedClass.id,
          selectedClass.organizationId,
          cycleYear,
          cycleStartDate,
          cycleLengthWeeks,
        );
        const serializedPolicy =
          serializePeriodizationPolicy(periodizationPolicy);
        const previousSerializedPolicy = serializePeriodizationPolicy(
          parsePeriodizationPolicy(ensuredCycle.periodizationPolicyJson),
        );
        const updatedCycle: PlanningCycle = {
          ...ensuredCycle,
          periodizationPolicyJson: serializedPolicy,
          policyVersion:
            serializedPolicy === previousSerializedPolicy
              ? (ensuredCycle.policyVersion ?? 1)
              : (ensuredCycle.policyVersion ?? 1) + 1,
          updatedAt: new Date().toISOString(),
        };
        await upsertPlanningCycle(updatedCycle);
        setPlanningCycles((current) => [
          updatedCycle,
          ...current.filter((cycle) => cycle.id !== updatedCycle.id),
        ]);
        pendingSetupApplicationRef.current = {
          cycle: updatedCycle,
          fillOnly: cycleLengthWeeks === SHORT_PLANNING_CYCLE_WEEKS,
        };
        setPlanningWorkspaceRefreshSignal((current) => current + 1);
        setPeriodizationGoal(goal);
        setPeriodizationMvLevel(mvLevel);
        setPeriodizationCycleStartDate(cycleStartDate);
        setCycleLength(cycleLengthWeeks as (typeof cycleOptions)[number]);
        setClasses((current) =>
          current.map((item) =>
            item.id === selectedClass.id
              ? {
                  ...item,
                  daysOfWeek,
                  daysPerWeek: daysOfWeek.length,
                  goal,
                  startTime,
                  durationMinutes,
                  mvLevel,
                  cycleStartDate,
                  cycleLengthWeeks,
                }
              : item,
          ),
        );
        logAction("periodization_setup_saved", {
          classId: selectedClass.id,
          organizationId: selectedClass.organizationId,
        });
        return true;
      } catch (error) {
        setPeriodizationSetupError(
          error instanceof Error
            ? error.message
            : "Não foi possível salvar a configuração.",
        );
        return false;
      } finally {
        setIsSavingPeriodizationSetup(false);
      }
    },
    [
      cycleLength,
      periodizationCycleStartDate,
      periodizationGoal,
      periodizationMvLevel,
      selectedClass,
      activePeriodizationPolicy,
      planningCycles,
    ],
  );

  const handleGenerateCycle = useCallback(() => {
    if (!isPeriodizationConfigured) {
      setPeriodizationSetupError(
        "Salve objetivo, nível, duração e início do ciclo antes de gerar a periodização.",
      );
      return;
    }
    if (!selectedClass || !activeCycle) return;

    confirmDialog({
      title: hasWeekPlans
        ? "Regerar semanas automáticas?"
        : "Gerar periodização automática?",
      message: hasWeekPlans
        ? "A base automática será recalculada. Semanas personalizadas e aulas concluídas serão preservadas."
        : "O ciclo automático será criado com os parâmetros salvos da turma.",
      confirmLabel: hasWeekPlans ? "Regerar automáticos" : "Gerar ciclo",
      cancelLabel: "Cancelar",
      onConfirm: async () => {
        try {
          await handleGenerateMode("auto", activeCycle);
          setPlanningWorkspaceRefreshSignal((current) => current + 1);
        } catch (error) {
          Alert.alert(
            "Não foi possível gerar a periodização",
            error instanceof Error
              ? error.message
              : "O ciclo ativo não pôde ser criado. Tente novamente.",
          );
        }
      },
    });
  }, [
    confirmDialog,
    handleGenerateMode,
    hasWeekPlans,
    isPeriodizationConfigured,
    activeCycle,
    selectedClass,
  ]);

  const handleRemoveCycle = useCallback(() => {
    if (!selectedClass || isSavingPlans) return;

    confirmDialog({
      title: "Redefinir semanas automáticas?",
      message:
        "A estrutura automática do ciclo será removida. Planos personalizados e aulas concluídas serão preservados.",
      confirmLabel: "Redefinir automáticos",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {
        setIsSavingPlans(true);
        try {
          await measure("deleteClassPlansByClass", () =>
            deleteClassPlansByClass(selectedClass.id, {
              cycleId: activeCycle?.id ?? null,
              cycleYear:
                activeCycle?.year ??
                (Number(activeCycleStartDate.slice(0, 4)) || null),
              source: "AUTO",
            }),
          );
          await refreshPlans();
          setPlanningWorkspaceRefreshSignal((current) => current + 1);
          setActiveTab("geral");
          Alert.alert(
            "Estrutura redefinida",
            "As semanas automáticas foram removidas. Os planos personalizados continuam salvos.",
          );
        } finally {
          setIsSavingPlans(false);
        }
      },
    });
  }, [
    activeCycle?.id,
    activeCycle?.year,
    activeCycleStartDate,
    confirmDialog,
    isSavingPlans,
    refreshPlans,
    selectedClass,
  ]);

  const handleArchiveCycle = useCallback(() => {
    if (!selectedClass || isSavingPlans) return;
    if (!activeCycle) {
      Alert.alert(
        "Nenhum ciclo ativo",
        "Esta periodização já foi encerrada ou ainda não possui um ciclo ativo.",
      );
      return;
    }

    confirmDialog({
      title: "Encerrar periodização ativa?",
      message:
        "Ela sairá da operação atual, mas planos, relatórios e aulas concluídas continuarão no histórico da turma.",
      confirmLabel: "Encerrar periodização",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {
        setIsSavingPlans(true);
        try {
          await archivePlanningCycle(activeCycle.id, selectedClass.organizationId);
          const cycles = await getPlanningCycles(
            selectedClass.id,
            selectedClass.organizationId,
          );
          setPlanningCycles(cycles);
          setPlanningWorkspaceRefreshSignal((current) => current + 1);
          setShowPeriodizationManager(false);
          setActiveTab("geral");
          Alert.alert(
            "Periodização encerrada",
            "O histórico foi preservado. Crie um novo ciclo quando quiser retomar o planejamento da turma.",
          );
        } catch (error) {
          Alert.alert(
            "Não foi possível encerrar a periodização",
            error instanceof Error ? error.message : "Tente novamente.",
          );
        } finally {
          setIsSavingPlans(false);
        }
      },
    });
  }, [activeCycle, confirmDialog, isSavingPlans, selectedClass]);

  const handleDuplicateCycleAsClass = useCallback(() => {
    if (!selectedClass || (activeOrganization?.role_level ?? 0) < 50) return;

    confirmDialog({
      title: "Duplicar em uma nova turma?",
      message:
        "Será criada uma nova turma com os mesmos parâmetros de agenda, periodização e equipe atual. Planos personalizados e histórico de aulas não serão copiados.",
      confirmLabel: "Criar nova turma",
      cancelLabel: "Cancelar",
      onConfirm: async () => {
        try {
          const duplicatedClassId = await duplicateClassWithCurrentStaff(selectedClass);
          const refreshedClasses = await getClasses();
          setClasses(refreshedClasses);
          Alert.alert(
            "Turma duplicada",
            `A cópia foi criada com sucesso (${duplicatedClassId}).`,
          );
        } catch (error) {
          Alert.alert(
            "Não foi possível duplicar",
            error instanceof Error ? error.message : "Tente novamente.",
          );
        }
      },
    });
  }, [activeOrganization?.role_level, confirmDialog, selectedClass]);

  const getWeekSchedule = useCallback(
    (week: WeekPlan | undefined, sessions: number) => {
      if (!week) return [];

      if (isCompetitiveMode && week.week) {
        const meta = buildCompetitiveWeekMeta({
          weekNumber: week.week,
          cycleStartDate: activeCycleStartDate,
          daysOfWeek: selectedClass?.daysOfWeek ?? [],
          exceptions: calendarExceptions,
        });
        const sessionDateByDayNumber = new Map<number, string>();
        meta.sessionDates.forEach((sessionDate) => {
          const parsed = parseIsoDate(sessionDate);
          if (!parsed) return;
          sessionDateByDayNumber.set(parsed.getDay(), sessionDate);
        });

        return buildPeriodizationWeekSchedule({
          classGroup: selectedClass,
          classPlan: activeClassPlan,
          weekPlan: week,
          cycleStartDate: activeCycleStartDate,
          periodizationModel,
          sportProfile,
          weeklySessions: sessions,
          dominantBlock: activeDominantBlockLabel,
          macroLabel: activeMacroLabel,
          mesoLabel: activeMesoLabel,
          recentSessions: recentSessionSummaries,
          calendarExceptions,
        }).map((item) => ({
          ...item,
          date: sessionDateByDayNumber.get(item.dayNumber) ?? item.date,
        }));
      }

      return buildPeriodizationWeekSchedule({
        classGroup: selectedClass,
        classPlan: activeClassPlan,
        weekPlan: week,
        cycleStartDate: activeCycleStartDate,
        periodizationModel,
        sportProfile,
        weeklySessions: sessions,
        dominantBlock: activeDominantBlockLabel,
        macroLabel: activeMacroLabel,
        mesoLabel: activeMesoLabel,
        recentSessions: recentSessionSummaries,
        calendarExceptions,
      });
    },
    [
      activeClassPlan,
      activeCycleStartDate,
      activeDominantBlockLabel,
      activeMacroLabel,
      activeMesoLabel,
      calendarExceptions,
      isCompetitiveMode,
      periodizationModel,
      recentSessionSummaries,
      selectedClass,
      sportProfile,
    ],
  );

  const weekSchedule = useMemo(
    () => getWeekSchedule(activeWeek, sessionsPerWeek),
    [activeWeek, getWeekSchedule, sessionsPerWeek],
  );

  const [qaModeEnabled, setQaModeEnabled] = usePersistedState<boolean>(
    __DEV__ ? "periodization.qa.mode" : null,
    false,
  );
  const [showQaDebugPanel, setShowQaDebugPanel] = useState(false);

  useEffect(() => {
    if (!qaModeEnabled && showQaDebugPanel) {
      Promise.resolve().then(() => {
        setShowQaDebugPanel(false);
      });
    }
  }, [qaModeEnabled, showQaDebugPanel]);

  const weeklyOperationalSnapshot = useMemo(
    () =>
      parseWeeklyOperationalStrategySnapshot(
        activeClassPlan?.generationContextSnapshotJson,
      ),
    [activeClassPlan?.generationContextSnapshotJson],
  );

  const weeklyPedagogicalSupport = useMemo(
    () =>
      parsePedagogicalDecisionSupportSnapshot(
        activeClassPlan?.generationContextSnapshotJson,
      ),
    [activeClassPlan?.generationContextSnapshotJson],
  );

  const weeklyTeacherIntent = useMemo(() => {
    return formatWeeklyOperationalIntentForTeacher(
      weeklyOperationalSnapshot,
      weeklyPedagogicalSupport,
    );
  }, [weeklyOperationalSnapshot, weeklyPedagogicalSupport]);

  const weeklyObservabilitySummary = useMemo(
    () =>
      buildWeeklyObservabilitySummary({
        weeklySnapshot: weeklyOperationalSnapshot,
        weekSchedule,
      }),
    [weekSchedule, weeklyOperationalSnapshot],
  );

  const classObservabilityTrend = useMemo<ObservabilityTrendByClass>(
    () => computeObservabilityTrendFromRecords(planObservabilityHistory),
    [planObservabilityHistory],
  );

  const classObservabilityDriftFrequency = useMemo<DriftFrequencyByClassItem[]>(
    () => computeDriftFrequencyFromRecords(planObservabilityHistory),
    [planObservabilityHistory],
  );

  const classRecentUnstableWeeks = useMemo<UnstableObservabilityWeek[]>(
    () => computeRecentUnstableWeeksFromRecords(planObservabilityHistory, 5),
    [planObservabilityHistory],
  );

  const classObservabilityInsights = useMemo<ObservabilityInsight[]>(
    () => buildObservabilityInsightsFromRecords(planObservabilityHistory),
    [planObservabilityHistory],
  );

  const selectedDay =
    selectedDayIndex !== null ? weekSchedule[selectedDayIndex] : null;

  // Persist observability summary to local SQLite whenever it's (re)computed for the active plan
  useEffect(() => {
    if (!activeClassPlan || !weeklyObservabilitySummary) return;
    upsertPlanObservabilitySummary({
      planId: activeClassPlan.id,
      classId: activeClassPlan.classId,
      cycleId: activeClassPlan.cycleId ?? "",
      weekNumber: activeClassPlan.weekNumber,
      summary: weeklyObservabilitySummary,
    })
      .then(() => {
        // Refresh the in-memory history after upsert
        if (activeClassPlan.classId) {
          listPlanObservabilitySummariesByClass(activeClassPlan.classId)
            .then(setPlanObservabilityHistory)
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [activeClassPlan, weeklyObservabilitySummary]);

  const isSelectedDayRest = selectedDay
    ? !normalizeText(selectedDay.session ?? "").trim()
    : false;

  const selectedDayDate = selectedDay
    ? selectedDay.date
      ? parseIsoDate(selectedDay.date)
      : nextDateForDayNumber(selectedDay.dayNumber)
    : null;

  useMemo(() => {
    return weekPlans.reduce(
      (acc, week) => {
        acc[week.volume] += 1;

        return acc;
      },

      { baixo: 0, médio: 0, alto: 0 } as Record<VolumeLevel, number>,
    );
  }, [weekPlans]);

  const nextSessionDate = useMemo(() => {
    const classDays = selectedClass?.daysOfWeek ?? [];

    if (!classDays.length) return null;

    const dates = classDays.map((day) => nextDateForDayNumber(day));

    dates.sort((a, b) => a.getTime() - b.getTime());

    return dates[0] ?? null;
  }, [selectedClass]);

  function formatShortDate(value: Date | null) {
    return value
      ? value.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
      : "--";
  }

  function formatDisplayDate(value: string | null) {
    if (!value) return "";

    const parsed = parseIsoDate(value);

    if (!parsed) return value;

    return parsed.toLocaleDateString("pt-BR");
  }

  const formatWeekSessionLabel = (value: string) => {
    const normalized = normalizeText(value).trim();
    if (!normalized || normalized.toLowerCase() === "descanso")
      return "Descanso";
    if (normalized.length <= 18) return normalized;

    const midpoint = Math.floor(normalized.length / 2);
    let splitIndex = normalized.indexOf(" ", midpoint);
    if (splitIndex < 0) splitIndex = normalized.lastIndexOf(" ", midpoint);
    if (splitIndex < 0) return normalized;

    return `${normalized.slice(0, splitIndex)}\n${normalized.slice(splitIndex + 1)}`;
  };

  const buildPdfData = (rows: typeof periodizationRows) => ({
    className: normalizeText(selectedClass?.name ?? "Turma"),

    unitLabel: normalizeText(selectedClass?.unit ?? ""),

    ageGroup: normalizeText(selectedClass?.ageBand ?? ""),

    cycleStart:
      activeCycleStartDate || visibleClassPlans[0]?.startDate || undefined,

    cycleLength: rows.length,

    generatedAt: new Date().toLocaleDateString("pt-BR"),

    planningMode: competitiveProfile?.planningMode ?? undefined,

    targetCompetition:
      competitiveProfile?.targetCompetition?.trim() || undefined,

    targetDate: competitiveProfile?.targetDate?.trim() || undefined,

    tacticalSystem: competitiveProfile?.tacticalSystem?.trim() || undefined,

    currentPhase: competitiveProfile?.currentPhase?.trim() || undefined,

    contextModel: formatPeriodizationContextModel(periodizationContext.model),
    contextObjective: normalizeText(periodizationContext.objective || ""),
    contextFocus: normalizeText(periodizationContext.focus || ""),
    contextCyclePhase: normalizeText(periodizationContext.cyclePhase || ""),
    contextPedagogicalIntent: normalizeText(
      periodizationContext.pedagogicalIntent || "",
    ),
    contextLoad: normalizeText(
      formatPeriodizationContextLoad(periodizationContext) ?? "",
    ),
    contextConstraints: normalizeText(
      (periodizationContext.constraints ?? []).join(" • "),
    ),

    rows,
  });

  const handleExportCycle = async () => {
    if (!selectedClass || !periodizationRows.length || !hasWeekPlans) return;

    const data = buildPdfData(periodizationRows);

    const fileName = safeFileName(
      `periodizacao_${selectedClass.name}_${formatDisplayDate(data.cycleStart ?? null)}`,
    );
    try {
      const webDocument = Platform.OS === "web"
        ? await import("../../src/pdf/pdf-runtime").then(({ PeriodizationDocument }) => <PeriodizationDocument data={data} />)
        : undefined;

      await exportPdf({
        html: periodizationHtml(data),

        fileName: `${fileName || "periodizacao"}.pdf`,

        webDocument,
      });
    } catch {
      showSaveToast({ message: "Não foi possível gerar o PDF da periodização. Tente novamente.", variant: "error" });
    }
  };

  const handleExportWeek = async () => {
    if (!selectedClass || !periodizationRows.length || !hasWeekPlans) return;

    const weekRow = periodizationRows.find(
      (row) => row.week === activeWeek.week,
    );
    const weeklyPlan = visibleClassPlans.find(
      (plan) => plan.weekNumber === activeWeek.week,
    );

    if (!weekRow || !weeklyPlan) return;

    const dailyPlansByKey = Object.fromEntries(
      recentDailyLessonPlans
        .filter((plan) => plan.weeklyPlanId === weeklyPlan.id)
        .map((plan) => [`${plan.weeklyPlanId}::${plan.date}`, plan]),
    );
    const data = buildWeeklyPlanExportData({
      classGroup: selectedClass,
      plan: weeklyPlan,
      dailyPlansByKey,
    });
    const fileName = safeFileName(
      `plano-semana-${weeklyPlan.weekNumber}-${selectedClass.name}`,
    );
    try {
      const webDocument = Platform.OS === "web"
        ? await import("../../src/pdf/pdf-runtime").then(({ MonthlyLessonPlanDocument }) => <MonthlyLessonPlanDocument data={data} />)
        : undefined;

      await exportPdf({
        html: monthlyPlanHtml(data),
        fileName: `${fileName || "plano-semana"}.pdf`,
        webDocument,
      });
    } catch {
      showSaveToast({ message: "Não foi possível gerar o PDF da semana. Tente novamente.", variant: "error" });
    }
  };

  const { handleImportPlansFile } = useImportPlansFile({
    selectedClass,
    setIsImportingPlansFile,
  });

  const updateCompetitiveProfileDraft = useCallback(
    (
      patch: Partial<
        Omit<
          ClassCompetitiveProfile,
          "classId" | "organizationId" | "createdAt" | "updatedAt"
        >
      >,
    ) => {
      if (!selectedClass) return;
      setCompetitiveProfile((prev) => ({
        classId: selectedClass.id,
        organizationId: selectedClass.organizationId,
        planningMode: "adulto-competitivo",
        cycleStartDate:
          prev?.cycleStartDate ??
          selectedClass.cycleStartDate ??
          formatIsoDate(new Date()),
        targetCompetition: prev?.targetCompetition ?? "",
        targetDate: prev?.targetDate ?? "",
        tacticalSystem: prev?.tacticalSystem ?? "",
        currentPhase: prev?.currentPhase ?? "Base",
        notes: prev?.notes ?? "",
        createdAt: prev?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...prev,
        ...patch,
      }));
    },
    [selectedClass],
  );

  const handleSaveCompetitiveProfile = useCallback(async () => {
    if (!selectedClass) return;
    const cycleStartDateIso =
      parseDateInputToIso(competitiveCycleStartDateInput) ||
      competitiveProfile?.cycleStartDate?.trim() ||
      selectedClass.cycleStartDate ||
      formatIsoDate(new Date());
    const targetDateIso = parseDateInputToIso(competitiveTargetDateInput) || "";

    const payload: ClassCompetitiveProfile = {
      classId: selectedClass.id,
      organizationId: selectedClass.organizationId,
      planningMode: "adulto-competitivo",
      cycleStartDate: cycleStartDateIso,
      targetCompetition: competitiveProfile?.targetCompetition?.trim() || "",
      targetDate: targetDateIso,
      tacticalSystem: competitiveProfile?.tacticalSystem?.trim() || "",
      currentPhase: competitiveProfile?.currentPhase?.trim() || "Base",
      notes: competitiveProfile?.notes?.trim() || "",
      createdAt: competitiveProfile?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setIsSavingCompetitiveProfile(true);
    try {
      await saveClassCompetitiveProfile(payload);
      setCompetitiveProfile(payload);
      setSavedCompetitiveProfile(payload);
      Alert.alert("Periodização", "Perfil competitivo salvo para a turma.");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Falha ao salvar perfil competitivo.";
      Alert.alert("Periodização", message);
    } finally {
      setIsSavingCompetitiveProfile(false);
    }
  }, [
    competitiveCycleStartDateInput,
    competitiveProfile,
    competitiveTargetDateInput,
    selectedClass,
  ]);

  const handleDisableCompetitiveMode = useCallback(async () => {
    if (!selectedClass) return;
    const shouldDisable = await confirmDialog({
      title: "Desativar modo competitivo",
      message:
        "O perfil competitivo desta turma sera removido. Os planos ja salvos permanecem.",
      confirmLabel: "Desativar",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {},
    });
    if (!shouldDisable) return;
    setIsSavingCompetitiveProfile(true);
    try {
      await deleteClassCompetitiveProfile(selectedClass.id);
      setCompetitiveProfile(null);
      setSavedCompetitiveProfile(null);
      Alert.alert("Periodização", "Modo competitivo desativado para a turma.");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Falha ao desativar modo competitivo.";
      Alert.alert("Periodização", message);
    } finally {
      setIsSavingCompetitiveProfile(false);
    }
  }, [confirmDialog, selectedClass]);

  const handleAddCalendarException = useCallback(async () => {
    if (!selectedClass) return;
    const date = parseDateInputToIso(exceptionDateInput.trim());
    if (!date || !isIsoDateValue(date)) {
      Alert.alert(
        "Periodização",
        "Informe uma data válida no formato DD/MM/AAAA.",
      );
      return;
    }
    const payload: ClassCalendarException = {
      id: `exc_${selectedClass.id}_${date}_${Date.now()}`,
      classId: selectedClass.id,
      organizationId: selectedClass.organizationId,
      date,
      reason: exceptionReasonInput.trim() || "Sem treino",
      kind: "no_training",
      createdAt: new Date().toISOString(),
    };
    setIsSavingCalendarException(true);
    try {
      await saveClassCalendarException(payload);
      setCalendarExceptions((prev) =>
        [
          ...prev.filter(
            (item) =>
              !(item.date === payload.date && item.kind === payload.kind),
          ),
          payload,
        ].sort((a, b) => a.date.localeCompare(b.date)),
      );
      setExceptionDateInput("");
      setExceptionReasonInput("");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Falha ao salvar excecao.";
      Alert.alert("Periodização", message);
    } finally {
      setIsSavingCalendarException(false);
    }
  }, [exceptionDateInput, exceptionReasonInput, selectedClass]);

  const handleDeleteCalendarException = useCallback(
    async (exceptionId: string) => {
      setIsSavingCalendarException(true);
      try {
        await deleteClassCalendarException(exceptionId);
        setCalendarExceptions((prev) =>
          prev.filter((item) => item.id !== exceptionId),
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Falha ao remover excecao.";
        Alert.alert("Periodização", message);
      } finally {
        setIsSavingCalendarException(false);
      }
    },
    [],
  );

  const competitiveBlockPadding = 12;
  const competitiveExceptionsMaxHeight = 180;
  const competitiveProfileBaseline = {
    cycleStartDate:
      savedCompetitiveProfile?.cycleStartDate?.trim() ||
      selectedClass?.cycleStartDate?.trim() ||
      formatIsoDate(new Date()),
    targetCompetition: savedCompetitiveProfile?.targetCompetition?.trim() || "",
    targetDate: savedCompetitiveProfile?.targetDate?.trim() || "",
    tacticalSystem: savedCompetitiveProfile?.tacticalSystem?.trim() || "",
    currentPhase: savedCompetitiveProfile?.currentPhase?.trim() || "Base",
    notes: savedCompetitiveProfile?.notes?.trim() || "",
  };
  const isCompetitiveProfileDirty = Boolean(
    selectedClass &&
      (
        competitiveCycleStartDateInput.trim() !==
          formatDateForInput(competitiveProfileBaseline.cycleStartDate) ||
        (competitiveProfile?.targetCompetition?.trim() || "") !==
          competitiveProfileBaseline.targetCompetition ||
        competitiveTargetDateInput.trim() !==
          formatDateForInput(competitiveProfileBaseline.targetDate) ||
        (competitiveProfile?.tacticalSystem?.trim() || "") !==
          competitiveProfileBaseline.tacticalSystem ||
        (competitiveProfile?.currentPhase?.trim() || "Base") !==
          competitiveProfileBaseline.currentPhase ||
        (competitiveProfile?.notes?.trim() || "") !==
          competitiveProfileBaseline.notes
      ),
  );

  const competitiveAgendaCard = selectedClass ? (
    <CompetitiveAgendaCard
      colors={colors}
      normalizeText={normalizeText}
      isCompetitiveMode={isCompetitiveMode}
      handleDisableCompetitiveMode={handleDisableCompetitiveMode}
      isSavingCompetitiveProfile={isSavingCompetitiveProfile}
      isCompetitiveProfileDirty={isCompetitiveProfileDirty}
      competitiveBlockPadding={competitiveBlockPadding}
      competitiveExceptionsMaxHeight={competitiveExceptionsMaxHeight}
      competitiveProfile={competitiveProfile}
      updateCompetitiveProfileDraft={updateCompetitiveProfileDraft}
      competitiveTargetDateInput={competitiveTargetDateInput}
      setCompetitiveTargetDateInput={setCompetitiveTargetDateInput}
      competitiveCycleStartDateInput={competitiveCycleStartDateInput}
      setCompetitiveCycleStartDateInput={setCompetitiveCycleStartDateInput}
      handleSaveCompetitiveProfile={handleSaveCompetitiveProfile}
      formatDateInputMask={formatDateInputMask}
      calendarExceptions={calendarExceptions}
      exceptionDateInput={exceptionDateInput}
      setExceptionDateInput={setExceptionDateInput}
      exceptionReasonInput={exceptionReasonInput}
      setExceptionReasonInput={setExceptionReasonInput}
      isSavingCalendarException={isSavingCalendarException}
      handleAddCalendarException={handleAddCalendarException}
      handleDeleteCalendarException={handleDeleteCalendarException}
      formatDisplayDate={formatDisplayDate}
      confirmDialog={confirmDialog}
    />
  ) : null;

  const openPeriodizationManager = useCallback(
    (
      _section: PeriodizationManagerSection = "cycle",
      mode: "manage" | "create-next" = "manage",
    ) => {
      closeAllPickers();
      setPeriodizationManagerMode(mode);
      setPeriodizationManagerInitialView(
        mode === "manage" && !isPeriodizationConfigured && !activeCycle
          ? "diagnostic"
          : "settings",
      );
      setPeriodizationSetupError("");
      setShowPeriodizationManager(true);
    },
    [activeCycle, closeAllPickers, isPeriodizationConfigured],
  );

  const renderLegacyPeriodizationTabs: boolean = false;
  const selectableClasses = renderLegacyPeriodizationTabs ? filteredClasses : classes;
  const hasResolvedCycle = resolvedPlanningCyclesClassId === selectedClassId;
  const cycleStatus = !isPeriodizationConfigured
    ? "Configuração pendente"
    : !hasResolvedCycle
      ? "Carregando ciclo"
      : activeCycle
        ? "Ciclo ativo"
        : historyCycles.length
          ? "Ciclo encerrado"
          : "Sem ciclo ativo";
  const cycleStatusColor = isPeriodizationConfigured && activeCycle && hasResolvedCycle
    ? colors.successText
    : isPeriodizationConfigured ? colors.muted : colors.warningText;

  const periodizationHeaderActions = selectedClass && isPeriodizationConfigured ? (
    <View
      style={{
        width: responsiveLayout.isMobile ? "100%" : undefined,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-start",
        flexWrap: "wrap",
        gap: 8,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isPeriodizationConfigured
            ? "Editar periodização da turma"
            : "Configurar periodização da turma"
        }
        onPress={() => openPeriodizationManager("cycle", "manage")}
        style={(state) => ({
          minHeight: compactUiMetrics.touchTarget,
          paddingHorizontal: responsiveLayout.isMobile ? 11 : 15,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: state.hovered ? colors.secondaryBg : colors.card,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
        })}
      >
        <GoAtletaIcon name="options" size={16} color={colors.text} />
        <Text style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "700" }}>
          {isPeriodizationConfigured ? "Editar periodização" : "Configurar periodização"}
        </Text>
      </Pressable>
      {isPeriodizationConfigured && activeCycle && isViewingActiveCycle ? (
        <PlanningRegenerateDropdown
          colors={colors}
          isSaving={isSavingPlans}
          isMobile={responsiveLayout.isMobile}
          selectedMonthLabel={currentSelectedMonth ? monthTitle(currentSelectedMonth) : undefined}
          cycleYearLabel={String(activeCycle.year ?? activeCycle.startDate?.slice(0, 4) ?? "")}
          onRegenerateMonth={() => setRegenerateMonthSignal((prev) => prev + 1)}
          onRegenerateCycle={handleGenerateCycle}
        />
      ) : null}
    </View>
  ) : null;

  if (classesLoadState === "loading") {
    return <ScreenLoadingState />;
  }

  return (
    <PlanningAssistantProvider classId={selectedClass?.id ?? ""} organizationId={activeOrganization?.id ?? ""}>
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: colors.background,
        overflow: "visible",
      }}
    >
      <View
        ref={containerRef}
        style={{ flex: 1, position: "relative", overflow: "visible" }}
      >
        <Pressable
          onPress={() => {
            if (!isPickerOpen) return;

            closeAllPickers();
          }}

          pointerEvents={
            showUnitPicker ||
            showClassPicker ||
            showMesoPicker ||
            showMicroPicker
              ? "auto"
              : "none"
          }

          style={{
            position: "absolute",

            top: 0,

            right: 0,

            bottom: 0,

            left: 0,

            zIndex: 0,
          }}
        />

        <ScreenPageHeader
          title={normalizeText(
            selectedClass
              ? "Planejamento da turma"
              : "Periodização",
          )}
          subtitle={
            !selectedClass
              ? normalizeText("Estrutura do ciclo, cargas e foco semanal")
              : undefined
          }
          onBack={() =>
            navigateBackOrReplace({
              router,
              fallback: periodizationBackFallback,
            })
          }
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {selectedClass && usesPeriodizationAssistantButton(pathname, viewportWidth) ? <PlanningAssistantButton colors={colors} /> : null}
            </View>
          }
          fadeHeight={responsiveLayout.isMobile ? 0 : 14}
          style={
            Platform.OS !== "web"
              ? { elevation: 0, shadowOpacity: 0 }
              : undefined
          }
        >
          {selectedClass ? (
            <View style={{ gap: 8, flexDirection: responsiveLayout.isMobile ? "column" : "row", alignItems: responsiveLayout.isMobile ? "stretch" : "center", justifyContent: "space-between" }}>
              <View
                style={{
                  marginLeft: 0,
                  flex: responsiveLayout.isMobile ? undefined : 1,
                  minWidth: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 7,
                }}
              >
              <View ref={classTriggerRef} collapsable={false} style={{ maxWidth: "100%", flexShrink: 1 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Trocar turma. ${classNameLabel}`}
                  aria-haspopup="true"
                  accessibilityState={{ expanded: showClassPicker }}
                  onPress={() => togglePicker("class")}
                  style={{ minHeight: compactUiMetrics.touchTarget, width: "100%", minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Text style={{ flexShrink: 1, color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "600" }}>
                    {[classNameLabel, selectedClass.unit].filter(Boolean).join(" · ")}
                  </Text>
                  <GoAtletaIcon name="chevronDown" size={compactUiMetrics.secondaryIconSize} color={colors.muted} />
                </Pressable>
              </View>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  borderWidth: 0,
                  borderColor: colors.border,
                  borderRadius: 999,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: cycleStatusColor,
                  }}
                />
                <Text
                  style={{
                    color: cycleStatusColor,
                    fontSize: compactUiMetrics.metadataFontSize,
                    fontWeight: "700",
                  }}
                >
                  {cycleStatus}
                </Text>
              </View>
              </View>
              {periodizationHeaderActions}
            </View>
          ) : null}
        </ScreenPageHeader>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingBottom: selectedClass
              ? Math.max(insets.bottom, 8)
              : Math.max(insets.bottom + 120, 144),
            paddingHorizontal: selectedClass ? 0 : 16,
            paddingTop: selectedClass ? 0 : 16,
          }}

          style={{ zIndex: 1, backgroundColor: colors.background }}

          onScrollBeginDrag={() => {
            closeAllPickers();
          }}
        >
          {selectedClass ? (
            <UnifiedPlanningWorkspace
              key={selectedClass.id}
              colors={colors}
              classId={selectedClass.id}
              initialMonthKey={initialMonthParam}
              operationalCycle={resolvedPlanningCyclesClassId === selectedClass.id ? activeCycle : undefined}
              archivedCycles={resolvedPlanningCyclesClassId === selectedClass.id ? historyCycles : undefined}
              recentSessionSummaries={recentSessionSummaries}
              regenerateMonthSignal={regenerateMonthSignal}
              refreshSignal={planningWorkspaceRefreshSignal}
              onMonthChange={setCurrentSelectedMonth}
              onOpenManager={(mode) => openPeriodizationManager("cycle", mode)}
              onRegenerateCycle={handleGenerateCycle}
            />
          ) : (
            <View style={[getSectionCardStyle(colors, "neutral", { shadow: false }), { gap: 8, width: "100%", maxWidth: 440, alignSelf: "center" }]}>
              <Text
                accessibilityRole="header"
                style={{ color: colors.text, fontSize: compactUiMetrics.titleFontSize, fontWeight: "700" }}
              >
                {classesLoadState === "error"
                  ? "Não foi possível carregar as turmas"
                  : classes.length
                    ? hasInitialClass ? "Turma indisponível" : "Escolha uma turma"
                    : "Nenhuma turma disponível"}
              </Text>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight }}>
                {classesLoadState === "error"
                  ? "Tente carregar a lista novamente."
                  : classes.length
                    ? "Selecione a turma para abrir o ciclo e os planos de aula."
                    : "Abra Turmas para conferir as turmas deste workspace."}
              </Text>
              {classesLoadState === "error" ? (
                <View style={{ alignSelf: "flex-start" }}>
                  <Button label="Tentar novamente" onPress={() => {
                    setClassesLoadState("loading");
                    setClassesLoadAttempt((attempt) => attempt + 1);
                  }} />
                </View>
              ) : classes.length ? (
                <View ref={classTriggerRef} collapsable={false}>
                  <Pressable
                    accessibilityRole="button"
                    aria-haspopup="true"
                    accessibilityState={{ expanded: showClassPicker }}
                    onPress={() => togglePicker("class")}
                    style={{
                      minHeight: compactUiMetrics.touchTarget,
                      paddingHorizontal: 12,
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 12,
                      backgroundColor: colors.inputBg,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <GoAtletaIcon name="classes" size={compactUiMetrics.iconSize} color={colors.muted} />
                    <Text style={{ flex: 1, color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "600" }}>
                      Selecionar turma
                    </Text>
                    <GoAtletaIcon name="chevronDown" size={compactUiMetrics.secondaryIconSize} color={colors.muted} />
                  </Pressable>
                </View>
              ) : (
                <View style={{ alignSelf: "flex-start" }}>
                  <Button label="Ver turmas" onPress={() => router.push(scopedRoutes.classes)} variant="outline" />
                </View>
              )}
            </View>
          )}

          {renderLegacyPeriodizationTabs &&
          activeTab === "geral" &&
          selectedClass ? (
            <PeriodizationSetupCard
              colors={colors}
              goal={periodizationGoal}
              mvLevel={periodizationMvLevel}
              cycleStartDate={periodizationCycleStartDate}
              cycleLength={cycleLength}
              showCyclePicker={showMesoPicker}
              cycleTriggerRef={mesoTriggerRef}
              configured={isPeriodizationConfigured}
              dirty={isPeriodizationSetupDirty}
              saving={isSavingPeriodizationSetup}
              error={periodizationSetupError}
              onGoalChange={setPeriodizationGoal}
              onMvLevelChange={setPeriodizationMvLevel}
              onCycleStartDateChange={setPeriodizationCycleStartDate}
              onToggleCyclePicker={() => togglePicker("meso")}
              onOpenCalendar={() => setShowPeriodizationStartCalendar(true)}
              onSave={handleSavePeriodizationSetup}
            />
          ) : null}

          {renderLegacyPeriodizationTabs && activeTab === "geral" ? (
            <OverviewTab
              colors={colors}
              normalizeText={normalizeText}
              formatShortDate={formatShortDate}
              nextSessionDate={nextSessionDate}
              classStartTimeLabel={classStartTimeLabel}
              hasInitialClass={hasInitialClass && Boolean(selectedClass)}
              showClassPicker={showClassPicker}
              classTriggerRef={classTriggerRef}
              hasUnitSelected={hasUnitSelected}
              togglePicker={togglePicker}
              setClassPickerTop={setClassPickerTop}
              selectedClass={selectedClass}
              showUnitPicker={showUnitPicker}
              unitTriggerRef={unitTriggerRef}
              setUnitPickerTop={setUnitPickerTop}
              selectedUnit={selectedUnit}
              cycleLength={effectiveCycleLength}
              microTriggerRef={microTriggerRef}
              showMicroPicker={showMicroPicker}
              sessionsPerWeek={sessionsPerWeek}
              painAlert={painAlert}
              painAlertDates={painAlertDates}
              isOrgAdmin={isOrgAdmin}
              router={router}
              reportsRoute={scopedRoutes.reports}
              classPlans={classPlans}
              hasWeekPlans={hasWeekPlans}
              isSavingPlans={isSavingPlans}
              activeCycle={activeCycle}
              historyCycles={historyCycles}
              onCompleteMissingCoverage={() => handleGenerateAction("fill")}
              onGenerateCycle={handleGenerateCycle}
              onRemoveCycle={handleRemoveCycle}
              isPeriodizationConfigured={isPeriodizationConfigured}
              unitMismatchWarning={unitMismatchWarning}
              recentSessionSummaries={recentSessionSummaries}
              onReviewEvolution={() => setActiveTab("ciclo")}
            />
          ) : null}

          {renderLegacyPeriodizationTabs &&
          activeTab === "geral" &&
          selectedClass &&
          !isRedeEsperancaEightToElevenClass(selectedClass) ? (
            <View
              style={[
                getSectionCardStyle(colors, "info", {
                  padding: 12,
                  radius: 16,
                  shadow: false,
                }),
                { gap: 8, marginBottom: 12 },
              ]}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <GoAtletaIcon
                  name="regulations"
                  size={18}
                  color={colors.primaryText}
                />
                <Text
                  style={{
                    fontSize: compactUiMetrics.bodyFontSize,
                    fontWeight: "700",
                    color: colors.text,
                  }}
                >
                  Contexto da turma
                </Text>
              </View>
              <View style={{ gap: 4 }}>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {(() => {
                    const modelStr = formatPeriodizationContextModel(
                      periodizationContext.model,
                    );
                    const objectiveStr = periodizationContext.objective || "";
                    const focusStr = periodizationContext.focus || "";
                    const loadStr =
                      formatPeriodizationContextLoad(periodizationContext) ||
                      "";
                    const phaseStr = periodizationContext.cyclePhase || "";

                    const rawParts = [
                      modelStr,
                      objectiveStr,
                      focusStr,
                      loadStr,
                      phaseStr,
                    ];
                    const uniqueParts: string[] = [];
                    rawParts.forEach((p) => {
                      const clean = p.trim();
                      if (clean && !uniqueParts.includes(clean)) {
                        uniqueParts.push(clean);
                      }
                    });
                    return normalizeText(uniqueParts.join(" · "));
                  })()}
                </Text>
                {periodizationContext.constraints &&
                periodizationContext.constraints.length > 0 ? (
                  <Text
                    style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}
                  >
                    {normalizeText(
                      `Restrições: ${periodizationContext.constraints.join(" · ")}`,
                    )}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {renderLegacyPeriodizationTabs &&
          activeTab === "geral" &&
          selectedClass &&
          !isRedeEsperancaEightToElevenClass(selectedClass) &&
          (isLoadingPeriodizationKnowledge ||
            periodizationKnowledgeSnapshot) ? (
            <View
              style={[
                getSectionCardStyle(colors, "info", {
                  padding: 12,
                  radius: 16,
                  shadow: false,
                }),
                { gap: 10 },
              ]}
            >
              <View
                style={{
                  gap: 8,
                  alignItems: "flex-start",
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    flexShrink: 1,
                  }}
                >
                  <GoAtletaIcon
                    name="shield"
                    size={18}
                    color={colors.primaryText}
                  />
                  <Text
                    style={{
                      fontSize: compactUiMetrics.bodyFontSize,
                      fontWeight: "700",
                      color: colors.text,
                    }}
                  >
                    Revisão do ciclo
                  </Text>
                </View>
                <View
                  style={{
                    alignSelf: "flex-start",
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: isLoadingPeriodizationKnowledge
                      ? colors.secondaryBg
                      : periodizationKnowledgeSnapshot
                        ? periodizationPlanReview?.ok
                          ? colors.successBg
                          : colors.warningBg
                        : colors.secondaryBg,
                  }}
                >
                  <Text
                    style={{
                      color: isLoadingPeriodizationKnowledge
                        ? colors.muted
                        : periodizationKnowledgeSnapshot
                          ? periodizationPlanReview?.ok
                            ? colors.successText
                            : colors.warningText
                          : colors.muted,
                      fontSize: 11,
                      fontWeight: "700",
                    }}
                  >
                    {isLoadingPeriodizationKnowledge
                      ? "Carregando base"
                      : periodizationKnowledgeSnapshot
                        ? periodizationPlanReview?.ok
                          ? "Plano validado"
                          : `${periodizationPlanReview?.issues.length ?? 0} alerta(s)`
                        : "Base ausente"}
                  </Text>
                </View>
              </View>

              {isLoadingPeriodizationKnowledge ? (
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Carregando base de referência da turma.
                </Text>
              ) : periodizationKnowledgeSnapshot ? (
                <>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {normalizeText(
                      `Base ${periodizationKnowledgeSnapshot.versionLabel} · ${periodizationKnowledgeSnapshot.domain}`,
                    )}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {periodizationPlanReview
                      ? normalizeText(
                          periodizationPlanReview.issues.length
                            ? `${periodizationPlanReview.issues.length} alerta(s) para revisar antes de fechar o ciclo.`
                            : "Plano alinhado com a base ativa.",
                        )
                      : normalizeText(
                          "Base ativa, sem resumo de revisão disponível neste momento.",
                        )}
                  </Text>
                </>
              ) : null}
            </View>
          ) : null}

          {renderLegacyPeriodizationTabs && activeTab === "ciclo" ? (
            <CycleTab
              colors={colors}
              cyclePanelCellWidth={cyclePanelCellWidth}
              cyclePanelCellGap={cyclePanelCellGap}
              cyclePanelLabelWidth={cyclePanelLabelWidth}
              cyclePanelRowHeight={cyclePanelRowHeight}
              cyclePanelRowGap={cyclePanelRowGap}
              cyclePanelScrollRef={cyclePanelScrollRef}
              isEditingCycleTitle={isEditingCycleTitle}
              cycleTitleDraft={cycleTitleDraft}
              setCycleTitleDraft={setCycleTitleDraft}
              saveCycleTitleEditor={saveCycleTitleEditor}
              cancelCycleTitleEditor={cancelCycleTitleEditor}
              openCycleTitleEditor={openCycleTitleEditor}
              cyclePanelTitle={displayedCyclePanelTitle}
              hasWeekPlans={hasWeekPlans}
              weekPlans={weekPlans}
              currentWeek={currentWeek}
              selectedWeekNumber={focusedWeekNumber}
              monthWeekNumbers={monthWeekNumbers}
              monthSegments={monthSegments}
              macroSegments={macroSegments}
              mesoSegments={mesoSegments}
              dominantBlockSegments={dominantBlockSegments}
              weeklySessions={weeklySessions}
              periodizationModel={periodizationModel}
              sportProfile={sportProfile}
              onSelectedWeekChange={setAgendaWeekNumber}
              openWeekEditor={openWeekEditor}
              sectionOpen={sectionOpen}
              toggleSection={toggleSection}
              showLoadContent={showLoadContent}
              loadAnimStyle={loadAnimStyle}
              progressBars={progressBars}
              acwrLimits={acwrLimits}
              setAcwrLimits={setAcwrLimits}
              acwrLimitError={acwrLimitError}
              acwrMessage={acwrMessage}
              volumeToPSE={volumeToPSE}
              sessionsPerWeek={sessionsPerWeek}
              showGuideContent={showGuideContent}
              guideAnimStyle={guideAnimStyle}
              summary={summary}
              showCycleContent={showCycleContent}
              cycleAnimStyle={cycleAnimStyle}
              cycleFilter={cycleFilter}
              setCycleFilter={setCycleFilter}
              selectedClass={selectedClass}
              filteredWeekPlans={filteredWeekPlans}
            />
          ) : null}

          {renderLegacyPeriodizationTabs && activeTab === "semana" ? (
            <WeekTab
              colors={colors}
              weekSchedule={weekSchedule}
              activeWeek={activeWeek}
              weeklyTeacherIntent={weeklyTeacherIntent}
              weeklyObservabilitySummary={weeklyObservabilitySummary}
              qaModeEnabled={__DEV__ && qaModeEnabled}
              showQaModeToggle={__DEV__}
              onToggleQaMode={() => setQaModeEnabled((current) => !current)}
              showQaDebugPanel={showQaDebugPanel}
              onToggleQaDebugPanel={() =>
                setShowQaDebugPanel((current) => !current)
              }
              classObservabilityTrend={
                __DEV__ && qaModeEnabled ? classObservabilityTrend : null
              }
              classObservabilityDriftFrequency={
                __DEV__ && qaModeEnabled ? classObservabilityDriftFrequency : []
              }
              classRecentUnstableWeeks={
                __DEV__ && qaModeEnabled ? classRecentUnstableWeeks : []
              }
              classObservabilityInsights={
                __DEV__ && qaModeEnabled ? classObservabilityInsights : []
              }
              onGoToWeek={goToWeek}
              weekPlans={weekPlans}
              weekSwitchOpacity={weekSwitchOpacity}
              weekSwitchTranslateX={weekSwitchTranslateX}
              goToPreviousAgendaWeek={goToPreviousAgendaWeek}
              goToNextAgendaWeek={goToNextAgendaWeek}
              handleSelectDay={handleSelectDay}
              formatWeekSessionLabel={formatWeekSessionLabel}
              hasWeekPlans={hasWeekPlans}
              competitiveAgendaCard={competitiveAgendaCard}
            />
          ) : null}
        </ScrollView>

        {showPeriodizationManager ? (
          <PeriodizationManagerSheet
            competitionContext={`Modo competitivo: ${isCompetitiveMode ? "ativo" : "inativo"}. Competição: ${competitiveTargetDateInput || "sem data"}. Início: ${competitiveCycleStartDateInput || "sem data"}. Pausa em edição: ${exceptionDateInput || "sem data"}, ${exceptionReasonInput || "sem motivo"}. Exceções cadastradas: ${calendarExceptions.length}.`}
            visible={showPeriodizationManager}
            mode={periodizationManagerMode}
            initialView={periodizationManagerInitialView}
            colors={colors}
            className={classNameLabel}
            classSubtitle={`${normalizeText(selectedClass?.ageBand || "idade não definida")} · ${normalizeText(classGenderLabel)}`}
            classId={selectedClass?.id ?? ""}
            organizationId={selectedClass?.organizationId ?? activeOrganization?.id ?? ""}
            sport={selectedClass?.modality || "volleyball"}
            initialDraft={managerInitialDraft}
            weekPlans={weekPlans}
            autoPlanCount={
              visibleClassPlans.filter((plan) => plan.source === "AUTO").length
            }
            manualPlanCount={
              visibleClassPlans.filter((plan) => plan.source === "MANUAL")
                .length
            }
            completedLessonCount={recentSessionSummaries.length}
            currentWeek={currentWeek}
            configured={isPeriodizationConfigured}
            active={Boolean(activeCycle)}
            saving={isSavingPeriodizationSetup}
            regenerating={isSavingPlans}
            error={periodizationSetupError}
            onClose={() => {
              closeAllPickers();
              setShowPeriodizationManager(false);
              setPeriodizationManagerMode("manage");
            }}
            onSave={async (draft) => {
              const saved = await handleSavePeriodizationSetup(draft);
              if (saved) {
                setShowPeriodizationManager(false);
                setPeriodizationManagerMode("manage");
                showSaveToast({
                  message:
                    periodizationManagerMode === "create-next"
                      ? `Ciclo ${draft.cycleStartDate.slice(0, 4)} criado e ativado.`
                      : "Periodização salva e aplicada.",
                  variant: "success",
                });
              }
              return saved;
            }}
            onRegenerateAutomatic={handleGenerateCycle}
            onDuplicate={(activeOrganization?.role_level ?? 0) >= 50 ? handleDuplicateCycleAsClass : undefined}
            onResetAutomatic={handleRemoveCycle}
            onArchiveCycle={handleArchiveCycle}
            advancedContent={
              competitiveAgendaCard ?? (
                <View style={getSectionCardStyle(colors, "neutral")}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    Selecione uma turma para configurar exceções.
                  </Text>
                </View>
              )
            }
          />
        ) : null}

        {showPlanFabMenu ? (
          <Pressable
            onPress={() => setShowPlanFabMenu(false)}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 6180,
            }}
          />
        ) : null}

        {showPlanFabMenu ? (
          <Animated.View
            style={[
              plansFabMenuPositionStyle,
              {
                width: 220,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
                padding: 8,
                gap: 8,
                zIndex: 6190,
                opacity: planFabAnim,
                transform: [
                  {
                    translateY: planFabAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [8, 0],
                    }),
                  },
                  {
                    scale: planFabAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.96, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <Pressable
              onPress={() => {
                setShowPlanFabMenu(false);
                void handleExportWeek();
              }}
              disabled={!canExportPlans}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.background,
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                opacity: canExportPlans ? 1 : 0.65,
              }}
            >
              <GoAtletaIcon name="document" size={16} color={colors.text} />
              <Text
                style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "700" }}
              >
                Exportar semana
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowPlanFabMenu(false);
                void handleExportCycle();
              }}
              disabled={!canExportPlans}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.background,
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                opacity: canExportPlans ? 1 : 0.65,
              }}
            >
              <GoAtletaIcon name="download" size={16} color={colors.text} />
              <Text
                style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "700" }}
              >
                Exportar ciclo
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowPlanFabMenu(false);
                void handleImportPlansFile();
              }}
              disabled={!selectedClass || isImportingPlansFile}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.background,
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 9,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                opacity: !selectedClass || isImportingPlansFile ? 0.65 : 1,
              }}
            >
              <GoAtletaIcon name="upload" size={16} color={colors.text} />
              <Text
                style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "700" }}
              >
                {isImportingPlansFile
                  ? "Importando..."
                  : "Importar planejamento"}
              </Text>
            </Pressable>
          </Animated.View>
        ) : null}

        <Pressable
          onPress={() => setShowPlanFabMenu((current) => !current)}
          disabled={!selectedClass && !showPlanFabMenu}
          style={[
            plansFabPositionStyle,
            {
              display: "none",
              width: 56,
              height: 56,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.primaryBg,
              borderWidth: 1,
              borderColor: colors.primaryBg,
              zIndex: 6200,
              ...shadow.elevated,
              opacity: !selectedClass && !showPlanFabMenu ? 0.7 : 1,
            },
          ]}
        >
          <Animated.View
            style={{
              transform: [
                {
                  rotate: planFabAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", "45deg"],
                  }),
                },
                {
                  scale: planFabAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.05],
                  }),
                },
              ],
            }}
          >
            <GoAtletaIcon name="add" size={18} color={colors.primaryText} />
          </Animated.View>
        </Pressable>

        <AnchoredDropdown
          visible={showClassPickerContent}

          layout={classTriggerLayout}

          container={containerWindow}

          animationStyle={classPickerAnimStyle}

          zIndex={300}

          maxHeight={220}
          nestedScrollEnabled
          density="compact"
          interactiveRefs={[classTriggerRef]}
          onRequestClose={closeClassPicker}

          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {selectableClasses.length ? (
            <View ref={classOptionsRef} collapsable={false} style={classPickerStyles.options}>
              {selectedClass && renderLegacyPeriodizationTabs ? (
                <AnchoredDropdownOption active={false} onPress={handleClearClass} density="compact" accessibilityLabel="Limpar seleção de turma">
                  <Text style={classPickerStyles.label}>Limpar seleção</Text>
                </AnchoredDropdownOption>
              ) : null}
              {selectableClasses.map((cls) => (
                <ClassOption key={cls.id} cls={cls} active={cls.id === selectedClassId} onSelect={handleSelectClass} />
              ))}
            </View>
          ) : (
            <Text style={{ color: colors.muted, fontSize: 12, padding: 10 }}>
              {hasUnitSelected
                ? "Nenhuma turma cadastrada."
                : "Nenhuma turma disponível."}
            </Text>
          )}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showUnitPickerContent}

          layout={unitTriggerLayout}

          container={containerWindow}

          animationStyle={unitPickerAnimStyle}

          zIndex={300}

          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}

          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {unitOptions.map((unit, index) => {
            const active = unit === selectedUnit;

            const palette = unit
              ? getUnitPalette(unit, colors)
              : { bg: colors.secondaryBg, text: colors.text };

            return (
              <UnitOption
                key={unit || "select"}

                unit={unit}

                active={active}

                palette={palette}

                onSelect={handleSelectUnit}

                isFirst={index === 0}
              />
            );
          })}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showMesoPickerContent}

          layout={mesoTriggerLayout}

          container={containerWindow}

          animationStyle={mesoPickerAnimStyle}

          zIndex={3000}

          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}

          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {cycleOptions.map((value, index) => (
            <MesoOption
              key={value}

              value={value}

              active={value === cycleLength}

              onSelect={handleSelectMeso}

              isFirst={index === 0}
            />
          ))}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showMicroPickerContent}

          layout={microTriggerLayout}

          container={containerWindow}

          animationStyle={microPickerAnimStyle}

          zIndex={999}

          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}

          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {sessionsOptions.map((value, index) => (
            <MicroOption
              key={value}

              value={value}

              active={value === sessionsPerWeek}

              onSelect={handleSelectMicro}

              isFirst={index === 0}
            />
          ))}
        </AnchoredDropdown>
      </View>

      <DatePickerModal
        visible={showPeriodizationStartCalendar}
        value={periodizationCycleStartDate}
        onChange={setPeriodizationCycleStartDate}
        onClose={() => setShowPeriodizationStartCalendar(false)}
        closeOnSelect
        initialViewMode="day"
      />

      <DayModal
        visible={showDayModal}
        onClose={() => setShowDayModal(false)}
        modalCardStyle={modalCardStyle}
        colors={colors}
        selectedDay={selectedDay}
        isSelectedDayRest={isSelectedDayRest}
        selectedClass={selectedClass}
        selectedDayDate={selectedDayDate}
        activeWeek={activeWeek}
        formatDisplayDate={formatDisplayDate}
        formatIsoDate={formatIsoDate}
        getVolumePalette={getVolumePalette}
        volumeToPSE={volumeToPSE}
        normalizeText={normalizeText}
      />

      <WeekEditorModal
        visible={showWeekEditor}
        onClose={closeWeekEditor}
        modalCardStyle={modalCardStyle}
        colors={colors}
        editingWeek={editingWeek}
        selectedClassName={selectedClass?.name ?? "Turma"}
        daysOfWeek={selectedClass?.daysOfWeek ?? []}
        weeklySessions={weeklySessions}
        weekSessions={weekSessions}
        cycleLength={effectiveCycleLength}
        editPhase={editPhase}
        setEditPhase={setEditPhase}
        editTheme={editTheme}
        setEditTheme={setEditTheme}
        editPedagogicalRule={editPedagogicalRule}
        setEditPedagogicalRule={setEditPedagogicalRule}
        editJumpTarget={editJumpTarget}
        setEditJumpTarget={setEditJumpTarget}
        editPSETarget={editPSETarget}
        setEditPSETarget={setEditPSETarget}
        editTechnicalFocus={editTechnicalFocus}
        setEditTechnicalFocus={setEditTechnicalFocus}
        editPhysicalFocus={editPhysicalFocus}
        setEditPhysicalFocus={setEditPhysicalFocus}
        editConstraints={editConstraints}
        setEditConstraints={setEditConstraints}
        isSavingWeek={isSavingWeek}
        onSave={handleSaveWeek}
        onResetToAuto={resetWeekToAuto}
        onConfirmDialog={confirmDialog}
        normalizeText={normalizeText}
        planReview={weekEditorPlanReview}
      />
    </SafeAreaView>
    </PlanningAssistantProvider>
  );
}
