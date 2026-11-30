import { compactUiMetrics } from "../../src/theme/tokens";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useNavigationContainerRef, useRouter } from "expo-router";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Platform, Vibration, View } from "react-native";
import { ScrollView, TextInput } from "../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../src/ui/OperationalText";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenLoadingState } from "../../src/components/ui/ScreenLoadingState";
import { Pressable } from "../../src/ui/Pressable";
import { ShimmerBlock } from "../../src/ui/Shimmer";

import { ScreenPageHeader } from "../../src/components/ui/ScreenPageHeader";
import { useAuth } from "../../src/auth/auth";
import type { ClassSessionCoverage } from "../../src/api/class-session-coverages";
import { listUpcomingClassSessionCoverages } from "../../src/api/class-session-coverages";
import {
  listClassHeadsByClassIds,
  listClassStaffIdentitiesByClassIds,
  replaceClassStaffAssignments,
  type ClassResponsible,
  type ClassStaffAssignment,
} from "../../src/api/class-responsibles";
import {
  applyClassStaffAssignmentsWithHistory,
  getClassStaffVersion,
  isClassStaffHistoryUnavailable,
} from "../../src/api/class-staff-history";
import { listOrgStaffCandidates, mergeOrgStaffCandidates, type OrgMember } from "../../src/api/members";
import { useStudentPhotoAccess } from "../../src/hooks/use-student-photo-access";
import { useCopilotContext } from "../../src/copilot/CopilotProvider";
import { CLASS_MODALITY_OPTIONS, resolveClassModality } from "../../src/core/class-modality";
import { CLASS_DEVELOPMENT_LEVEL_OPTIONS } from "../../src/core/class-development-level";
import { compareClassesBySchedule } from "../../src/core/class-schedule-sort";
import type { ClassGroup, TrainingSessionIntegrationRule } from "../../src/core/models";
import { annualCycleOptions } from "../../src/core/periodization-basics";
import { normalizeUnitKey } from "../../src/core/unit-key";
import {
    deleteClassCascade,
    getClasses,
    getTrainingIntegrationRules,
    saveClass,
    updateClass,
} from "../../src/db/seed";
import { duplicateClassWithCurrentStaff } from "../../src/services/class-duplication-service";
import { navigateBackOrReplace } from "../../src/navigation/safe-router";
import { navigateToDetailRoute } from "../../src/navigation/primary-route-navigation";
import { useTrainerRouteScope } from "../../src/navigation/use-trainer-route-scope";
import { getClassStudentRecords } from "../../src/db/students";
import { getReadCacheGeneration } from "../../src/db/client";
import { getSessionIdentity } from "../../src/auth/session";
import type { ClassStudentRecord } from "../../src/core/student-read-models";
import { logAction } from "../../src/observability/breadcrumbs";
import { markRender, measure, measureAsync } from "../../src/observability/perf";
import {
  buildClassCardViewModel,
  groupStudentsByClassId,
} from "../../src/screens/classes/application/class-card-view-model";
import {
  applyMemberIdentitiesToClassStaff,
  applyMemberNamesToClassResponsibles,
  reconcileClassResponsiblesWithStaff,
} from "../../src/screens/classes/application/class-responsible-identity";
import { getClassEditChangeSet } from "../../src/screens/classes/application/class-edit-change-set";
import { planClassStaffRoleTransition } from "../../src/screens/classes/application/class-staff-role-transition";
import {
  getClassScheduleOverlapDays,
  trainingSpacesMayOverlap,
} from "../../src/screens/classes/application/class-schedule-conflicts";
import {
  getCoverageSummary,
  toLocalDateKey,
} from "../../src/screens/classes/application/class-session-coverage";
import { canAccessAttendanceExport } from "../../src/screens/classes/application/attendance-export";
import { ClassesListSection } from "../../src/screens/classes/components/ClassesListSection";
import { ClassUnitAutocomplete } from "../../src/screens/classes/components/ClassUnitAutocomplete";
import { ClassesExportSyncMenu } from "../../src/screens/classes/components/ClassesExportSyncMenu";
import { AnchoredDropdown } from "../../src/ui/AnchoredDropdown";
import { AnchoredDropdownOption } from "../../src/ui/AnchoredDropdownOption";
import { animateLayout } from "../../src/ui/animate-layout";
import { useAppTheme } from "../../src/ui/app-theme";
import { Button } from "../../src/ui/Button";
import { getClassColorOptions } from "../../src/ui/class-colors";
import { useConfirmDialog } from "../../src/ui/confirm-dialog";
import { useConfirmUndo } from "../../src/ui/confirm-undo";
import { ConfirmCloseOverlay } from "../../src/ui/ConfirmCloseOverlay";
import { DatePickerModal } from "../../src/ui/DatePickerModal";
import { getFriendlyErrorMessage } from "../../src/ui/error-messages";
import { ModalDialogFrame } from "../../src/ui/ModalDialogFrame";
import { ModalSheet } from "../../src/ui/ModalSheet";
import { GoAtletaIcon } from "../../src/ui/icon-registry";
import { useOrganization } from "../../src/providers/organization-context";
import { canCreateClasses } from "../../src/auth/class-creation-access";
import { createClassAndRefresh } from "../../src/screens/classes/application/create-class";
import { useCollapsibleAnimation } from "../../src/ui/use-collapsible";
import { useModalCardStyle } from "../../src/ui/use-modal-card-style";
import { usePersistedState } from "../../src/ui/use-persisted-state";
import { useResponsiveLayout } from "../../src/ui/use-responsive-layout";
import { useUndoableListDelete } from "../../src/ui/useUndoableListDelete";
import { StudentsImportModal } from "../../src/screens/students/modals/StudentsImportModal";

const ClassEditModalBody = lazy(() =>
  import("../../src/screens/classes/components/ClassEditModalBody").then((module) => ({
    default: module.ModernClassEditModalBody,
  }))
);

const AttendanceExportModal = lazy(() =>
  import("../../src/screens/classes/components/AttendanceExportModal").then((module) => ({
    default: module.AttendanceExportModal,
  }))
);

type SelectOptionValue = string | number;

type ClassEditSnapshot = {
  name: string;
  unit: string;
  trainingSpace: string;
  colorKey: string | null;
  modality: string;
  ageBand: string;
  gender: string;
  goal: string;
  startTime: string;
  endTime: string;
  duration: string;
  days: string;
  mvLevel: string;
  cycleStartDate: string;
  cycleLengthWeeks: number;
};

function SelectOption({
  label,
  value,
  active,
  onSelect,
}: {
  label: string;
  value: SelectOptionValue;
  active: boolean;
  onSelect: (value: SelectOptionValue) => void;
  isFirst?: boolean;
}) {
  const { colors } = useAppTheme();

  return (
    <AnchoredDropdownOption active={active} onPress={() => onSelect(value)}>
      <Text
        style={{
          color: active ? colors.primaryText : colors.text,
          fontSize: 14,
          fontWeight: active ? "700" : "500",
        }}
      >
        {label}
      </Text>
    </AnchoredDropdownOption>
  );
}

export default function ClassesScreen() {
  markRender("screen.classes.render.root");

  const router = useRouter();
  const rootNavigationRef = useNavigationContainerRef();
  const scopedRoutes = useTrainerRouteScope();
  const isCoordinationScope = scopedRoutes.classes === "/coord/classes";
  const insets = useSafeAreaInsets();
  const { edit, tab, prefillName, prefillModality, prefillUnit } = useLocalSearchParams<{
    edit?: string | string[];
    tab?: string | string[];
    prefillName?: string | string[];
    prefillModality?: string | string[];
    prefillUnit?: string | string[];
  }>();
  const editParam = Array.isArray(edit) ? edit[0] : edit;
  const tabParam = Array.isArray(tab) ? tab[0] : tab;
  const prefillNameParam = Array.isArray(prefillName) ? prefillName[0] : prefillName;
  const prefillModalityParam = Array.isArray(prefillModality) ? prefillModality[0] : prefillModality;
  const prefillUnitParam = Array.isArray(prefillUnit) ? prefillUnit[0] : prefillUnit;
  const { colors, mode } = useAppTheme();
  const responsiveLayout = useResponsiveLayout("content");
  const { session } = useAuth();
  const {
    activeOrganization,
    memberPermissions,
    permissionsLoading,
  } = useOrganization();
  const classFocused = useIsFocused();
  const classIdentity = getSessionIdentity();
  const classCacheGeneration = getReadCacheGeneration();
  const classDataScope = JSON.stringify([
    classIdentity.userId, classIdentity.generation, classCacheGeneration,
    activeOrganization?.id, activeOrganization?.role_level, isCoordinationScope, memberPermissions,
  ]);
  const classLoadScope = JSON.stringify([classDataScope, classFocused]);
  const loadedClassDataScopeRef = useRef<string | null>(null);
  const loadedClassIdsRef = useRef<string | null>(null);
  const [loadedClassDataScope, setLoadedClassDataScope] = useState<string | null>(null);
  const [auxiliaryClassDataScope, setAuxiliaryClassDataScope] = useState<string | null>(null);
  const [failedAuxiliaryClassDataScope, setFailedAuxiliaryClassDataScope] = useState<string | null>(null);
  const classDetailsReady = auxiliaryClassDataScope === classDataScope;
  const classLoadScopeRef = useRef(classLoadScope);
  const classLoadRequestRef = useRef(0);
  useLayoutEffect(() => {
    classLoadScopeRef.current = classLoadScope;
    classLoadRequestRef.current++;
    return () => { classLoadScopeRef.current = ""; };
  }, [classLoadScope]);
  const canCreateClass = canCreateClasses({
    organizationId: activeOrganization?.id,
    roleLevel: activeOrganization?.role_level,
    memberPermissions,
    permissionsLoading,
  });
  const createPermissionMessage = !permissionsLoading && !canCreateClass
    ? "A criação de turmas precisa ser liberada pela coordenação."
    : "";
  const creationInFlightRef = useRef(false);
  const creationContextRef = useRef("");
  const createDraftContextRef = useRef<string | null>(null);
  const handledCreateRequestRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    creationContextRef.current = `${session?.user?.id ?? ""}:${activeOrganization?.id ?? ""}`;
  }, [session?.user?.id, activeOrganization?.id]);
  const canExportAttendance = canAccessAttendanceExport({
    roleLevel: activeOrganization?.role_level,
    reportsAllowed: memberPermissions.reports,
    permissionsLoading,
  });
  const bottomScrollPadding = insets.bottom + 112;
  const { confirm: confirmDialog } = useConfirmDialog();
  const { confirm: confirmUndo } = useConfirmUndo();
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [students, setStudents] = useState<ClassStudentRecord[]>([]);
  const [visiblePhotoClassIds, setVisiblePhotoClassIds] = useState<string[]>([]);
  const onVisiblePhotoClassesChange = useCallback((ids: string[]) => {
    setVisiblePhotoClassIds((current) => current.length === ids.length && current.every((id, index) => id === ids[index]) ? current : ids);
  }, []);
  const [integrationRules, setIntegrationRules] = useState<TrainingSessionIntegrationRule[]>([]);
  const [classHeadsById, setClassHeadsById] = useState<Record<string, ClassResponsible>>({});
  const [classStaffById, setClassStaffById] = useState<Record<string, ClassStaffAssignment[]>>({});
  const [organizationMembers, setOrganizationMembers] = useState<OrgMember[]>([]);
  const [classCoverageSummariesByClassId, setClassCoverageSummariesByClassId] = useState<
    Record<string, ReturnType<typeof getCoverageSummary> | null>
  >({});
  const getClassId = useCallback((item: ClassGroup) => item.id, []);
  const undoableClassDelete = useUndoableListDelete({
    items: classes,
    setItems: setClasses,
    getId: getClassId,
    confirm: confirmUndo,
    title: "Excluir turma vazia?",
    message:
      "A turma e seus dados relacionados serão removidos. Cadastros de atletas nunca são apagados por esta ação.",
    confirmLabel: "Excluir",
    cancelLabel: "Cancelar",
    undoLabel: "Desfazer",
    undoMessage: "Turma excluída. Deseja desfazer?",
    delayMs: 4500,
    deleteItems: async (ids) => {
      const [classId] = ids;
      if (!classId) return;
      await measure("deleteClassCascade", () => deleteClassCascade(classId));
    },
    onConfirmed: (targets) => {
      const [target] = targets;
      if (!target) return;
      logAction("Excluir turma", { classId: target.id });
    },
  });
  const requestDeleteClass = useCallback(
    (target: ClassGroup, defer = false) => {
      if (!classDetailsReady) return false;
      const linkedStudents = students.filter(
        (student) => student.classId === target.id
      );
      if (linkedStudents.length > 0) {
        void confirmDialog({
          title: "Turma com atletas vinculados",
          message: `${linkedStudents.length} atleta(s) permanecem nesta turma. Mova-os para outra turma ou mantenha a turma como histórico. Nenhum cadastro foi excluído.`,
          confirmLabel: "Entendi",
          cancelLabel: "Voltar",
          tone: "default",
          onConfirm: () => undefined,
        });
        return false;
      }
      if (defer) {
        setTimeout(() => undoableClassDelete.deleteOne(target), 10);
      } else {
        undoableClassDelete.deleteOne(target);
      }
      return true;
    },
    [classDetailsReady, confirmDialog, students, undoableClassDelete]
  );

  useCopilotContext(
    useMemo(
      () => ({
        screen: "classes_index",
        title: "Turmas",
        subtitle: "Gestão e configuração",
      }),
      []
    )
  );

  const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sab"];



  const formatAnnualCycleLabel = (weeks: number) => {
    const months = Math.round((weeks / 52) * 12);
    const monthLabel = `${months} ${months === 1 ? "mês" : "meses"}`;
    return `${weeks} semanas (${monthLabel})`;
  };

  const DEFAULT_CLASS_CYCLE_LENGTH_WEEKS: number = annualCycleOptions[annualCycleOptions.length - 1];

  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [newTrainingSpace, setNewTrainingSpace] = useState("");
  const [newModality, setNewModality] = useState<ClassGroup["modality"] | "">("");
  const [newAgeBand, setNewAgeBand] = useState<ClassGroup["ageBand"] | "">("");
  const [newGender, setNewGender] = useState<ClassGroup["gender"] | "">("");
  const [newGoal, setNewGoal] = useState<ClassGroup["goal"] | "">("Fundamentos");
  const [newStartTime, setNewStartTime] = useState("");
  const [newEndTime, setNewEndTime] = useState("");
  const [newDuration, setNewDuration] = useState("");
  const [newDays, setNewDays] = useState<number[]>([]);
  const [newMvLevel, setNewMvLevel] = useState("");
  const [newCycleStartDate, setNewCycleStartDate] = useState("");
  const [newCycleLengthWeeks, setNewCycleLengthWeeks] = useState(DEFAULT_CLASS_CYCLE_LENGTH_WEEKS);
  const [newColorKey, setNewColorKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [editingClass, setEditingClass] = useState<ClassGroup | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showEditCloseConfirm, setShowEditCloseConfirm] = useState(false);
  const [showEditActionsMenu, setShowEditActionsMenu] = useState(false);
  const [handledEditId, setHandledEditId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failedClassDataScope, setFailedClassDataScope] = useState<string | null>(null);
  const [duplicatingClassName, setDuplicatingClassName] = useState<string | null>(null);
  const duplicationInFlightRef = useRef(false);
  const [editName, setEditName] = useState("");
  const [editUnit, setEditUnit] = useState("");
  const [editTrainingSpace, setEditTrainingSpace] = useState("");
  const [editModality, setEditModality] = useState<ClassGroup["modality"]>("voleibol");
  const [editAgeBand, setEditAgeBand] = useState<ClassGroup["ageBand"]>("08-09");
  const [editGender, setEditGender] = useState<ClassGroup["gender"]>("misto");
  const [editGoal, setEditGoal] = useState<ClassGroup["goal"]>("Fundamentos");
  const [editStartTime, setEditStartTime] = useState("14:00");
  const [editEndTime, setEditEndTime] = useState("15:00");
  const [editDuration, setEditDuration] = useState("60");
  const [editDays, setEditDays] = useState<number[]>([]);
  const [editMvLevel, setEditMvLevel] = useState("MV1");
  const [editCycleStartDate, setEditCycleStartDate] = useState("");
  const [editCycleLengthWeeks, setEditCycleLengthWeeks] = useState(DEFAULT_CLASS_CYCLE_LENGTH_WEEKS);
  const [editColorKey, setEditColorKey] = useState<string | null>(null);
  const [editStaff, setEditStaff] = useState<ClassStaffAssignment[]>([]);
  const [editStaffBaseline, setEditStaffBaseline] = useState<ClassStaffAssignment[]>([]);
  const [editStaffHistoryAvailable, setEditStaffHistoryAvailable] = useState(true);
  const [editStaffVersion, setEditStaffVersion] = useState(0);
  const [editBaselineSnapshot, setEditBaselineSnapshot] = useState<ClassEditSnapshot | null>(null);

  const [mainTab, setMainTab] = useState<"lista" | "criar">("lista");
  const [showCreateTabConfirm, setShowCreateTabConfirm] = useState(false);
  const [pendingMainTab, setPendingMainTab] = useState<"lista" | "criar" | null>(null);
  const [showStudentsImportModal, setShowStudentsImportModal] = useState(false);
  const [showAttendanceExportModal, setShowAttendanceExportModal] = useState(false);
  const openAttendanceExportModal = useCallback(() => {
    if (canExportAttendance) setShowAttendanceExportModal(true);
  }, [canExportAttendance]);
  const closeAttendanceExportModal = useCallback(() => setShowAttendanceExportModal(false), []);
  const [mainTabAnim] = useState<Record<"lista" | "criar", Animated.Value>>(() => ({
    lista: new Animated.Value(1),
    criar: new Animated.Value(0),
  }));
  const [editSaving, setEditSaving] = useState(false);
  const [editFormError, setEditFormError] = useState("");
  const [editShowCustomAgeBand, setEditShowCustomAgeBand] = useState(false);
  const [editCustomAgeBand, setEditCustomAgeBand] = useState("");
  const [editShowCustomGoal, setEditShowCustomGoal] = useState(false);
  const [editCustomGoal, setEditCustomGoal] = useState("");
  const [showEditCycleLengthPicker, setShowEditCycleLengthPicker] = useState(false);
  const [showEditMvLevelPicker, setShowEditMvLevelPicker] = useState(false);
  const [showEditAgeBandPicker, setShowEditAgeBandPicker] = useState(false);
  const [showEditGenderPicker, setShowEditGenderPicker] = useState(false);
  const [showEditModalityPicker, setShowEditModalityPicker] = useState(false);
  const [showEditGoalPicker, setShowEditGoalPicker] = useState(false);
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
  const editCycleLengthTriggerRef = useRef<View>(null);
  const editMvLevelTriggerRef = useRef<View>(null);
  const editAgeBandTriggerRef = useRef<View>(null);
  const editGenderTriggerRef = useRef<View>(null);
  const editModalityTriggerRef = useRef<View>(null);
  const editGoalTriggerRef = useRef<View>(null);
  const editContainerRef = useRef<View>(null);
  const [editContainerWindow, setEditContainerWindow] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const editModalCardStyle = useModalCardStyle({
    maxHeight: "92%",
  });
  const [showAllGoals, setShowAllGoals] = usePersistedState<boolean>(
    "classes_show_all_goals_v1",
    false
  );
  useCollapsibleAnimation(showAllGoals, { translateY: -6 });
  const [showAllAges, setShowAllAges] = usePersistedState<boolean>(
    "classes_show_all_ages_v1",
    false
  );
  useCollapsibleAnimation(showAllAges, { translateY: -6 });
  const ageBandOptions = useMemo(
    () => ["06-08", "08-09", "08-11", "09-11", "10-12", "12-14", "13-15", "16-18"],
    []
  );
  const genderOptions: { value: ClassGroup["gender"]; label: string }[] = [
    { value: "masculino", label: "Masculino" },
    { value: "feminino", label: "Feminino" },
    { value: "misto", label: "Misto" },
  ];
  const modalityOptions = [...CLASS_MODALITY_OPTIONS];
  const goals = useMemo<ClassGroup["goal"][]>(
    () => [
      "Fundamentos",
      "Força Geral",
      "Potência/Agilidade",
      "Força+Potência",
      "Velocidade",
      "Agilidade",
      "Resistência",
      "Potência",
      "Mobilidade",
      "Coordenação",
      "Prevenção de lesões",
    ],
    []
  );
  const cycleLengthOptions = [...annualCycleOptions];
  const mvLevelOptions = [...CLASS_DEVELOPMENT_LEVEL_OPTIONS];
  const [showNewCycleCalendar, setShowNewCycleCalendar] = useState(false);
  const [showEditCycleCalendar, setShowEditCycleCalendar] = useState(false);
  const [showCycleLengthPicker, setShowCycleLengthPicker] = useState(false);
  const [showMvLevelPicker, setShowMvLevelPicker] = useState(false);
  const [showAgeBandPicker, setShowAgeBandPicker] = useState(false);
  const [showGenderPicker, setShowGenderPicker] = useState(false);
  const [showModalityPicker, setShowModalityPicker] = useState(false);
  const [showGoalPicker, setShowGoalPicker] = useState(false);
  useMemo(
    () => getClassColorOptions(colors, newUnit.trim() || "Sem unidade"),
    [colors, newUnit]
  );
  const editColorOptions = useMemo(
    () =>
      getClassColorOptions(
        colors,
        editUnit.trim() || editingClass?.unit || "Sem unidade"
      ),
    [colors, editUnit, editingClass]
  );
  const [cycleLengthTriggerLayout, setCycleLengthTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [mvLevelTriggerLayout, setMvLevelTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [ageBandTriggerLayout, setAgeBandTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [genderTriggerLayout, setGenderTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [modalityTriggerLayout, setModalityTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [goalTriggerLayout, setGoalTriggerLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [containerWindow, setContainerWindow] = useState<{ x: number; y: number } | null>(null);
  const containerRef = useRef<View>(null);
  const cycleLengthTriggerRef = useRef<View>(null);
  const mvLevelTriggerRef = useRef<View>(null);
  const ageBandTriggerRef = useRef<View>(null);
  const genderTriggerRef = useRef<View>(null);
  const modalityTriggerRef = useRef<View>(null);
  const goalTriggerRef = useRef<View>(null);
  const { animatedStyle: cycleLengthPickerAnimStyle, isVisible: showCycleLengthPickerContent } =
    useCollapsibleAnimation(showCycleLengthPicker);
  const { animatedStyle: mvLevelPickerAnimStyle, isVisible: showMvLevelPickerContent } =
    useCollapsibleAnimation(showMvLevelPicker);
  const { animatedStyle: ageBandPickerAnimStyle, isVisible: showAgeBandPickerContent } =
    useCollapsibleAnimation(showAgeBandPicker);
  const { animatedStyle: genderPickerAnimStyle, isVisible: showGenderPickerContent } =
    useCollapsibleAnimation(showGenderPicker);
  const { animatedStyle: modalityPickerAnimStyle, isVisible: showModalityPickerContent } =
    useCollapsibleAnimation(showModalityPicker);
  const { animatedStyle: goalPickerAnimStyle, isVisible: showGoalPickerContent } =
    useCollapsibleAnimation(showGoalPicker);
  const { animatedStyle: editCycleLengthPickerAnimStyle, isVisible: showEditCycleLengthPickerContent } =
    useCollapsibleAnimation(showEditCycleLengthPicker);
  const { animatedStyle: editMvLevelPickerAnimStyle, isVisible: showEditMvLevelPickerContent } =
    useCollapsibleAnimation(showEditMvLevelPicker);
  const { animatedStyle: editAgeBandPickerAnimStyle, isVisible: showEditAgeBandPickerContent } =
    useCollapsibleAnimation(showEditAgeBandPicker);
  const { animatedStyle: editGenderPickerAnimStyle, isVisible: showEditGenderPickerContent } =
    useCollapsibleAnimation(showEditGenderPicker);
  const { animatedStyle: editModalityPickerAnimStyle, isVisible: showEditModalityPickerContent } =
    useCollapsibleAnimation(showEditModalityPicker);
  const { animatedStyle: editGoalPickerAnimStyle, isVisible: showEditGoalPickerContent } =
    useCollapsibleAnimation(showEditGoalPicker);

  const unitLabel = useCallback(
    (value: string) => (value && value.trim() ? value.trim() : "Sem unidade"),
    []
  );
  const unitKey = useCallback(
    (value: string) => normalizeUnitKey(unitLabel(value)),
    [unitLabel]
  );
  const chipBaseStyle = useMemo(
    () => ({
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 999,
    }),
    []
  );
  const chipTextBaseStyle = useMemo(
    () => ({
      fontWeight: "600" as const,
      fontSize: 12,
    }),
    []
  );
  const chipInactiveStyle = useMemo(
    () => ({ backgroundColor: colors.secondaryBg }),
    [colors.secondaryBg]
  );
  const chipInactiveTextStyle = useMemo(() => ({ color: colors.text }), [colors.text]);
  const trainingSpaceHelperTextStyle = useMemo(
    () => ({ color: colors.muted, fontSize: 10 }),
    [colors.muted]
  );
  const getChipStyle = (
    active: boolean,
    palette?: { bg: string; text: string }
  ) => [
    chipBaseStyle,
    active ? { backgroundColor: palette?.bg ?? colors.primaryBg } : chipInactiveStyle,
  ];
  const getChipTextStyle = (
    active: boolean,
    palette?: { bg: string; text: string }
  ) => [
    chipTextBaseStyle,
    active ? { color: palette?.text ?? colors.primaryText } : chipInactiveTextStyle,
  ];
  const pairCreateFields = !responsiveLayout.isMobile;
  const createFieldGap = pairCreateFields ? 12 : 8;
  const createFieldColumn = pairCreateFields
    ? { flex: 1, flexBasis: 0, minWidth: 0 }
    : { width: "100%" as const, minWidth: 0 };
  const createFieldBackgroundColor = mode === "dark" ? "#121c30" : colors.inputBg;
  const createTextFieldStyle = {
    backgroundColor: createFieldBackgroundColor,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
    color: colors.text,
  };
  const selectFieldStyle = {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: createFieldBackgroundColor,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  };
  const customOptionLabel = "Personalizar";
  const getOptionLabel = (
    value: string | undefined,
    options: { value: string; label: string }[]
  ) => options.find((option) => option.value === value)?.label ?? value ?? "";

  const displayClasses = classes;

  const studentsByClassId = useMemo(() => groupStudentsByClassId(students), [students]);
  const classCardPhotoCandidates = useMemo(() => {
    if (!classDetailsReady) return [];
    const candidatesById = new Map<string, ClassStudentRecord>();
    visiblePhotoClassIds.forEach((classId) => {
      const classStudents = studentsByClassId[classId] ?? [];
      [...classStudents]
        .sort((left, right) => (left.name || "").localeCompare(right.name || ""))
        .slice(0, 4)
        .forEach((student) => {
          if (student.photoUrl?.trim()) candidatesById.set(student.id, student);
        });
    });
    return Array.from(candidatesById.values());
  }, [classDetailsReady, studentsByClassId, visiblePhotoClassIds]);
  const { resolvePhotoUrl: resolveClassPhotoUrl } = useStudentPhotoAccess(classCardPhotoCandidates, activeOrganization?.id);

  const resolveClassCardStudentPhotoUrl = useCallback(
    (student: ClassStudentRecord) => {
      return resolveClassPhotoUrl(student) ?? undefined;
    },
    [resolveClassPhotoUrl]
  );
  const classCardViewModelsById = useMemo(() => {
    return displayClasses.reduce<Record<string, ReturnType<typeof buildClassCardViewModel>>>(
      (acc, classGroup) => {
        const responsible = classDetailsReady ? classHeadsById[classGroup.id] : undefined;
        const teacher = responsible
          ? {
              name: responsible.displayName,
              photoUrl: responsible.photoUrl,
            }
          : null;
        acc[classGroup.id] = buildClassCardViewModel({
          classGroup,
          students: (classDetailsReady ? studentsByClassId[classGroup.id] ?? [] : []).map((student) => {
            const photoUrl = resolveClassCardStudentPhotoUrl(student);
            return photoUrl === student.photoUrl ? student : { ...student, photoUrl };
          }),
          teacher,
          staff: (classDetailsReady ? classStaffById[classGroup.id] ?? [] : []).map((member) => ({
            id: member.userId,
            name: member.displayName,
            photoUrl: member.photoUrl,
            role: member.staffRole,
          })),
          coverageSummary: classCoverageSummariesByClassId[classGroup.id] ?? null,
        });
        return acc;
      },
      {}
    );
  }, [
    classCoverageSummariesByClassId,
    classDetailsReady,
    classHeadsById,
    classStaffById,
    displayClasses,
    resolveClassCardStudentPhotoUrl,
    studentsByClassId,
  ]);

  const goalSuggestions = useMemo(() => {
    const key = normalizeUnitKey(newUnit);
    const matches = classes.filter((item) => {
      if (key) return unitKey(item.unit) === key;
      if (newAgeBand) return item.ageBand === newAgeBand;
      return false;
    });
    const counts = new Map<string, number>();
    matches.forEach((item) => {
      counts.set(item.goal, (counts.get(item.goal) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([goal]) => goal)
      .filter((goal) => goal && !goals.includes(goal))
      .slice(0, 4);
  }, [classes, goals, newAgeBand, newUnit, unitKey]);
  const goalOptions = useMemo(() => {
    const list = [...goalSuggestions, ...goals];
    return list.filter((item, index) => list.indexOf(item) === index);
  }, [goalSuggestions, goals]);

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

  const toMinutes = useCallback((value: string) => {
    if (!isValidTime(value)) return null;
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
  }, [isValidTime]);

  const parseCycleLength = (value: number) => {
    if (!Number.isFinite(value)) return null;
    if (!Number.isInteger(value)) return null;
    return annualCycleOptions.includes(value as (typeof annualCycleOptions)[number]) ? value : null;
  };

  const computeEndTimeFromDuration = useCallback((startTime: string, durationMinutes: number) => {
    const start = toMinutes(startTime.trim());
    if (start === null) return "";
    const total = start + durationMinutes;
    const endHour = Math.floor(total / 60) % 24;
    const endMinute = total % 60;
    return `${String(endHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")}`;
  }, [toMinutes]);

  const parseDurationFromTimeRange = useCallback((startTime: string, endTime: string) => {
    const start = toMinutes(startTime.trim());
    const end = toMinutes(endTime.trim());
    if (start === null || end === null) return null;
    const durationMinutes = end - start;
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return null;
    return durationMinutes;
  }, [toMinutes]);





  useEffect(() => {
    const durationMinutes = parseDurationFromTimeRange(newStartTime, newEndTime);
    Promise.resolve().then(() => {
      setNewDuration(durationMinutes ? String(durationMinutes) : "");
    });
  }, [newEndTime, newStartTime, parseDurationFromTimeRange]);

  useEffect(() => {
    const durationMinutes = parseDurationFromTimeRange(editStartTime, editEndTime);
    Promise.resolve().then(() => {
      setEditDuration(durationMinutes ? String(durationMinutes) : "");
    });
  }, [editEndTime, editStartTime, parseDurationFromTimeRange]);

  const isComplementaryGenderPair = useCallback(
    (a: ClassGroup["gender"], b: ClassGroup["gender"]) => {
      const normalizedA = a ?? "misto";
      const normalizedB = b ?? "misto";
      return (
        (normalizedA === "masculino" && normalizedB === "feminino") ||
        (normalizedA === "feminino" && normalizedB === "masculino")
      );
    },
    []
  );

  const buildPairKey = useCallback((leftId: string, rightId: string) => {
    const ids = [leftId, rightId]
      .map((value) => String(value ?? "").trim())
      .filter(Boolean)
      .sort();
    return ids.join("|");
  }, []);

  const integrationPairKeys = useMemo(() => {
    const set = new Set<string>();
    for (const rule of integrationRules) {
      const classIds = Array.from(
        new Set(
          (rule.classIds ?? [])
            .map((classId) => String(classId ?? "").trim())
            .filter(Boolean)
        )
      ).sort();
      for (let i = 0; i < classIds.length; i += 1) {
        for (let j = i + 1; j < classIds.length; j += 1) {
          set.add(buildPairKey(classIds[i], classIds[j]));
        }
      }
    }
    return set;
  }, [buildPairKey, integrationRules]);

  const hasPersistedIntegrationRules = integrationRules.length > 0;

  const conflictsById = useMemo(() => {
    const map: Record<
      string,
      { name: string; day: number; modality: ClassGroup["modality"]; kind: "conflict" | "integration" }[]
    > = {};
    if (!classDetailsReady) return map;
    const classById = new Map(classes.map((item) => [item.id, item]));
    const addedIntegrationPairKeys = new Set<string>();

    for (const rule of integrationRules) {
      const classIds = Array.from(
        new Set(
          (rule.classIds ?? [])
            .map((classId) => String(classId ?? "").trim())
            .filter(Boolean)
        )
      );
      for (let i = 0; i < classIds.length; i += 1) {
        for (let j = i + 1; j < classIds.length; j += 1) {
          const pairKey = buildPairKey(classIds[i], classIds[j]);
          if (addedIntegrationPairKeys.has(pairKey)) continue;
          const left = classById.get(classIds[i]);
          const right = classById.get(classIds[j]);
          if (!left || !right) continue;
          addedIntegrationPairKeys.add(pairKey);
          if (!map[left.id]) map[left.id] = [];
          if (!map[right.id]) map[right.id] = [];
          map[left.id].push({
            name: right.name ?? "Turma sem nome",
            day: 0,
            modality: right.modality,
            kind: "integration",
          });
          map[right.id].push({
            name: left.name ?? "Turma sem nome",
            day: 0,
            modality: left.modality,
            kind: "integration",
          });
        }
      }
    }

    for (let i = 0; i < classes.length; i += 1) {
      const a = classes[i];
      const aDuration = a.durationMinutes || 60;
      for (let j = i + 1; j < classes.length; j += 1) {
        const b = classes[j];
        const sharedDays = getClassScheduleOverlapDays(a, b);
        if (!sharedDays.length) continue;
        const bDuration = b.durationMinutes || 60;
        const pairKey = buildPairKey(a.id, b.id);
        const isIntegration = hasPersistedIntegrationRules
          ? integrationPairKeys.has(pairKey)
          : a.modality === b.modality &&
            aDuration === bDuration &&
            (a.startTime ?? "").trim() === (b.startTime ?? "").trim() &&
            isComplementaryGenderPair(a.gender, b.gender);
        if (hasPersistedIntegrationRules && isIntegration) continue;
        sharedDays.forEach((day) => {
          if (!map[a.id]) map[a.id] = [];
          if (!map[b.id]) map[b.id] = [];
          map[a.id].push({
            name: b.name ?? "Turma sem nome",
            day,
            modality: b.modality,
            kind: isIntegration ? "integration" : "conflict",
          });
          map[b.id].push({
            name: a.name ?? "Turma sem nome",
            day,
            modality: a.modality,
            kind: isIntegration ? "integration" : "conflict",
          });
        });
      }
    }
    return map;
  }, [
    buildPairKey,
    classes,
    hasPersistedIntegrationRules,
    integrationPairKeys,
    integrationRules,
    classDetailsReady,
    isComplementaryGenderPair,
  ]);

  const grouped = useMemo(() => {
    const map: Record<string, ClassGroup[]> = {};
    const labels = new Map<string, string>();
    displayClasses.forEach((item) => {
      const label = unitLabel(item.unit);
      const key = unitKey(label);
      if (!map[key]) map[key] = [];
      map[key].push(item);
      if (!labels.has(key)) labels.set(key, label);
    });
    const sortedEntries = Object.entries(map).map(([unitKeyValue, items]) => {
      const sortedItems = [...items].sort(compareClassesBySchedule);
      return [labels.get(unitKeyValue) ?? "Sem unidade", sortedItems] as [string, ClassGroup[]];
    });
    return sortedEntries.sort((a, b) => a[0].localeCompare(b[0]));
  }, [displayClasses, unitKey, unitLabel]);
  const googleAccountConnected = useMemo(() => {
    const identityProviders = (session?.user?.identities ?? [])
      .map((identity) => String(identity.provider ?? "").toLowerCase().trim())
      .filter(Boolean);
    const metadataProviders = [
      ...(session?.user?.app_metadata?.providers ?? []),
      session?.user?.app_metadata?.provider ?? "",
    ]
      .map((provider) => String(provider).toLowerCase().trim())
      .filter(Boolean);
    return (
      identityProviders.includes("google") ||
      (identityProviders.length === 0 && metadataProviders.includes("google"))
    );
  }, [
    session?.user?.app_metadata?.provider,
    session?.user?.app_metadata?.providers,
    session?.user?.identities,
  ]);
  const existingUnitOptions = useMemo(
    () => grouped.map(([label]) => label),
    [grouped]
  );
  const getTrainingSpaceOptions = useCallback(
    (unit: string) => {
      const targetUnitKey = normalizeUnitKey(unit);
      if (!targetUnitKey) return [];
      const labelsByKey = new Map<string, string>();
      classes.forEach((item) => {
        if (normalizeUnitKey(item.unit) !== targetUnitKey) return;
        const label = item.trainingSpace?.trim();
        const key = normalizeUnitKey(label ?? "");
        if (!label || !key || labelsByKey.has(key)) return;
        labelsByKey.set(key, label);
      });
      return Array.from(labelsByKey.values()).sort((left, right) =>
        left.localeCompare(right, "pt-BR", { sensitivity: "base" })
      );
    },
    [classes]
  );
  const newTrainingSpaceOptions = useMemo(
    () => getTrainingSpaceOptions(newUnit),
    [getTrainingSpaceOptions, newUnit]
  );
  const editTrainingSpaceOptions = useMemo(
    () => getTrainingSpaceOptions(editUnit),
    [editUnit, getTrainingSpaceOptions]
  );

  const classOrganizationId = activeOrganization?.id;
  const loadClasses = useCallback(async (alive?: { current: boolean }) => {
    if (!classFocused || classLoadScopeRef.current !== classLoadScope) return;
    const request = ++classLoadRequestRef.current;
    const isAlive = () => (!alive || alive.current) && request === classLoadRequestRef.current && classLoadScopeRef.current === classLoadScope &&
      getSessionIdentity().userId === classIdentity.userId && getSessionIdentity().generation === classIdentity.generation && getReadCacheGeneration() === classCacheGeneration;
    if (!isAlive()) return;
    // Returning to a retained list revalidates in the background; a new identity
    // or permission scope still gets the blocking initial loading state.
    setLoading(loadedClassDataScopeRef.current !== classDataScope);
    let basePublished = false;
    try {
      const auxiliaryReads = Promise.allSettled([
        getTrainingIntegrationRules({ organizationId: classOrganizationId }),
        measureAsync(
          "screen.classes.load.students",
          () => getClassStudentRecords({ organizationId: classOrganizationId }),
          { screen: "classes" }
        ),
      ] as const);
      const data = await measureAsync(
        "screen.classes.load.list",
        () => getClasses({ organizationId: classOrganizationId, includePedagogicalProfiles: false }),
        { screen: "classes" }
      );
      if (!isAlive()) return;
      const classIds = data.map((item) => item.id);
      const classIdsKey = JSON.stringify([...classIds].sort());
      if (loadedClassDataScopeRef.current !== classDataScope || loadedClassIdsRef.current !== classIdsKey) {
        setClassCoverageSummariesByClassId({});
        setAuxiliaryClassDataScope(null);
        setFailedAuxiliaryClassDataScope(null);
      }
      loadedClassIdsRef.current = classIdsKey;
      loadedClassDataScopeRef.current = classDataScope;
      setLoadedClassDataScope(classDataScope);
      setClasses(data);
      setFailedClassDataScope(null);
      setLoading(false);
      basePublished = true;

      let classHeads: ClassResponsible[] = [];
      let classStaff: ClassStaffAssignment[] = [];
      let loadedOrganizationMembers: OrgMember[] = [];
      const organizationId = data.find((item) => item.organizationId)?.organizationId ?? "";
      const coverageLoad = organizationId
        ? listUpcomingClassSessionCoverages(organizationId, toLocalDateKey(new Date())).then((coverages) => {
            if (!isAlive()) return;
            const nextCoverageByClassId = new Map<string, ClassSessionCoverage>();
            for (const coverage of coverages) {
              const current = nextCoverageByClassId.get(coverage.classId);
              if (!current || coverage.sessionDate < current.sessionDate) {
                nextCoverageByClassId.set(coverage.classId, coverage);
              }
            }
            setClassCoverageSummariesByClassId(Object.fromEntries(
              Array.from(nextCoverageByClassId, ([classId, coverage]) => [classId, getCoverageSummary(coverage)])
            ));
          }).catch((error) => {
            console.warn("[ClassesScreen] Failed to load class coverage summaries", error);
          })
        : Promise.resolve();
      if (organizationId && data.length > 0) {
        const [loadedClassHeads, loadedClassStaff, organizationMembersResult] = await Promise.all([
          listClassHeadsByClassIds({
            organizationId,
            classIds,
          }),
          listClassStaffIdentitiesByClassIds({
            organizationId,
            classIds,
          }),
          isCoordinationScope
            ? listOrgStaffCandidates(organizationId)
            : Promise.resolve([] as OrgMember[]),
        ]);
        if (!isAlive()) return;
        loadedOrganizationMembers = mergeOrgStaffCandidates(organizationId, organizationMembersResult, loadedClassStaff);
        classHeads = applyMemberNamesToClassResponsibles(
          loadedClassHeads,
          loadedOrganizationMembers
        );
        classStaff = applyMemberIdentitiesToClassStaff({
          assignments: loadedClassStaff,
          members: loadedOrganizationMembers,
          responsibles: classHeads,
        });
        classHeads = reconcileClassResponsiblesWithStaff({
          responsibles: classHeads,
          assignments: classStaff,
          classes: data,
        });
      }
      const [rules, studentList] = await auxiliaryReads;
      if (isAlive()) {
        if (rules.status === "rejected") throw rules.reason;
        if (studentList.status === "rejected") throw studentList.reason;
        setIntegrationRules(rules.value);
        setStudents(studentList.value);
        setOrganizationMembers(loadedOrganizationMembers);
        setClassHeadsById(
          Object.fromEntries(classHeads.map((responsible) => [responsible.classId, responsible]))
        );
        setClassStaffById(
          classStaff.reduce<Record<string, ClassStaffAssignment[]>>((acc, member) => {
            if (!acc[member.classId]) acc[member.classId] = [];
            acc[member.classId]!.push(member);
            return acc;
          }, {})
        );
        setAuxiliaryClassDataScope(classDataScope);
        setFailedAuxiliaryClassDataScope(null);
      }
      await coverageLoad;
    } catch (error) {
      if (isAlive()) {
        if (basePublished) {
          console.warn("[ClassesScreen] Failed to load class details", error);
          setFailedAuxiliaryClassDataScope(classDataScope);
          return;
        }
        setFailedClassDataScope(classDataScope);
        throw error;
      }
    } finally {
      if (isAlive()) setLoading(false);
    }
  }, [isCoordinationScope, classOrganizationId, classFocused, classLoadScope, classDataScope, classIdentity.userId, classIdentity.generation, classCacheGeneration]);

  useFocusEffect(
    useCallback(() => {
      const alive = { current: true };
      void loadClasses(alive).catch(() => undefined);
      return () => {
        alive.current = false;
      };
    }, [loadClasses])
  );

  const refreshClassList = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadClasses();
    } catch {
      // loadClasses exposes the scoped failure in the list.
    } finally {
      setRefreshing(false);
    }
  }, [loadClasses]);

  const toggleDay = (value: number) => {
    setNewDays((prev) =>
      prev.includes(value) ? prev.filter((day) => day !== value) : [...prev, value]
    );
  };

  const saveNewClass = async () => {
    if (creationInFlightRef.current) return;
    if (!canCreateClass || !activeOrganization?.id) {
      setFormError("A criação de turmas precisa ser liberada pela coordenação.");
      return;
    }
    if (createDraftContextRef.current !== creationContextRef.current) {
      setFormError("A instituição ou sessão mudou. Reabra o cadastro da turma.");
      return;
    }
    if (!newName.trim()) return;
    if (!newModality) {
      setFormError("Selecione a modalidade.");
      Vibration.vibrate(40);
      return;
    }
    if (!newAgeBand) {
      setFormError("Selecione a faixa etária.");
      Vibration.vibrate(40);
      return;
    }
    if (!newGender) {
      setFormError("Selecione o gênero.");
      Vibration.vibrate(40);
      return;
    }
    const timeValue = newStartTime.trim();
    if (!isValidTime(timeValue)) {
      setFormError("Horário inválido. Use HH:MM.");
      Vibration.vibrate(40);
      return;
    }
    const endTimeValue = newEndTime.trim();
    if (!isValidTime(endTimeValue)) {
      setFormError("Horário de término inválido. Use HH:MM.");
      Vibration.vibrate(40);
      return;
    }
    const durationValue = parseDurationFromTimeRange(timeValue, endTimeValue);
    if (!durationValue) {
      setFormError("O horário de término deve ser maior que o horário de início.");
      Vibration.vibrate(40);
      return;
    }
    if (durationValue < 30 || durationValue > 180) {
      setFormError("A duração calculada deve ficar entre 30 e 180 minutos.");
      Vibration.vibrate(40);
      return;
    }
    setFormError("");
    const creationContext = creationContextRef.current;
    creationInFlightRef.current = true;
    setSaving(true);
    try {
      const { classId: createdClassId, refreshFailed } = await createClassAndRefresh({
        save: () => saveClass({
          organizationId: activeOrganization.id,
          createUnitIfMissing: activeOrganization.role_level >= 50,
          name: newName.trim(),
          unit: newUnit.trim() || "Sem unidade",
          trainingSpace: newTrainingSpace.trim(),
          colorKey: newColorKey ?? null,
          modality: newModality,
          ageBand: newAgeBand,
          gender: newGender,
          daysOfWeek: newDays,
          goal: "",
          startTime: timeValue,
          durationMinutes: durationValue,
        }),
        refresh: () => loadClasses(),
      });
      if (creationContextRef.current !== creationContext) return;
      Vibration.vibrate(60);
      resetCreateForm();
      setMainTab("lista");
      confirmDialog({
        title: "Turma criada",
        message: refreshFailed
          ? "A turma foi salva, mas a lista não pôde ser atualizada. Atualize a lista para vê-la."
          : "Cadastro concluído. Configure objetivo, nível e ciclo na periodização da turma.",
        confirmLabel: "Configurar periodização",
        cancelLabel: "Ficar na lista",
        tone: "default",
        onConfirm: () => {
          router.push({
            pathname: scopedRoutes.periodization,
            params: {
              classId: createdClassId,
              backTo: scopedRoutes.classes,
            },
          });
        },
      });
    } catch (error) {
      if (creationContextRef.current === creationContext) {
        setFormError(getFriendlyErrorMessage(error, "Não foi possível salvar a turma. Tente novamente."));
      }
    } finally {
      creationInFlightRef.current = false;
      setSaving(false);
    }
  };

  const closeEditModal = () => {
    setShowEditModal(false);
    setShowEditCloseConfirm(false);
    setShowEditActionsMenu(false);
    setEditingClass(null);
  };

  const requestCloseEditModal = () => {
    if (isEditDirty) {
      setShowEditCloseConfirm(true);
      return;
    }
    closeEditModal();
  };





  const isCreateDirty = (() => {
    return (
      newName.trim() !== "" ||
      newUnit.trim() !== "" ||
      newTrainingSpace.trim() !== "" ||
      newColorKey !== null ||
      newModality !== "" ||
      newAgeBand !== "" ||
      newGender !== "" ||
      newGoal.trim() !== "Fundamentos" ||
      newStartTime.trim() !== "" ||
      newEndTime.trim() !== "" ||
      newDays.length > 0 ||
      newMvLevel !== "" ||
      newCycleStartDate.trim() !== "" ||
      newCycleLengthWeeks !== DEFAULT_CLASS_CYCLE_LENGTH_WEEKS
    );
  })();

  const resetCreateForm = useCallback(() => {
    createDraftContextRef.current = null;
    setNewName("");
    setNewUnit("");
    setNewTrainingSpace("");
    setNewColorKey(null);
    setNewModality("");
    setNewAgeBand("");
    setNewGender("");
    setNewGoal("Fundamentos");
    setNewStartTime("");
    setNewEndTime("");
    setNewDuration("");
    setNewDays([]);
    setNewMvLevel("");
    setNewCycleStartDate("");
    setNewCycleLengthWeeks(DEFAULT_CLASS_CYCLE_LENGTH_WEEKS);
    setFormError("");
    setShowAllAges(false);
    setShowAllGoals(false);
    setShowCycleLengthPicker(false);
    setShowMvLevelPicker(false);
    setShowAgeBandPicker(false);
    setShowGenderPicker(false);
    setShowModalityPicker(false);
    setShowGoalPicker(false);
  }, [DEFAULT_CLASS_CYCLE_LENGTH_WEEKS, setShowAllAges, setShowAllGoals]);

  const requestSwitchMainTab = (nextTab: "lista" | "criar") => {
      if (creationInFlightRef.current || (nextTab === "criar" && !canCreateClass)) return;
      if (nextTab === mainTab) return;
      if (mainTab === "criar" && isCreateDirty) {
        setPendingMainTab(nextTab);
        setShowCreateTabConfirm(true);
        return;
      }
      if (nextTab === "criar") {
        resetCreateForm();
        createDraftContextRef.current = creationContextRef.current;
      }
      if (mainTab === "criar" && !isCreateDirty) {
        resetCreateForm();
      }
      setMainTab(nextTab);
    };

  const openStudentsImportModal = useCallback(() => {
    setShowStudentsImportModal(true);
  }, []);

  const closeStudentsImportModal = useCallback(() => {
    setShowStudentsImportModal(false);
  }, []);

  const handleImportStudentsApplied = useCallback(async () => {
    await loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    (["lista", "criar"] as const).forEach((tabKey) => {
      Animated.timing(mainTabAnim[tabKey], {
        toValue: mainTab === tabKey ? 1 : 0,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    });
  }, [mainTab, mainTabAnim]);

  const openEditModal = useCallback((item: ClassGroup) => {
    if (!classDetailsReady) return;
    const nextAgeBand = item.ageBand ?? "08-09";
    const goalValue = item.goal ?? "Fundamentos";
    const isAgeBandCustom = nextAgeBand.trim().length > 0 && !ageBandOptions.includes(nextAgeBand);
    const isGoalInList = goalOptions.includes(goalValue);
    const nextStartTime = item.startTime ?? "14:00";
    const nextStoredDuration = item.durationMinutes ?? 60;
    const nextEndTime = item.endTime ?? computeEndTimeFromDuration(nextStartTime, nextStoredDuration);
    const nextCycleLength = parseCycleLength(item.cycleLengthWeeks ?? Number.NaN) ?? DEFAULT_CLASS_CYCLE_LENGTH_WEEKS;
    setEditingClass(item);
    setEditName(item.name ?? "");
    setEditUnit(item.unit ?? "");
    setEditTrainingSpace(item.trainingSpace ?? "");
    setEditColorKey(item.colorKey ?? null);
    setEditModality(item.modality ?? "voleibol");
    setEditAgeBand(nextAgeBand as ClassGroup["ageBand"]);
    setEditCustomAgeBand(isAgeBandCustom ? nextAgeBand : "");
    setEditShowCustomAgeBand(isAgeBandCustom);
    setEditGender(item.gender ?? "misto");
    setEditGoal(isGoalInList ? goalValue : "Fundamentos");
    setEditShowCustomGoal(!isGoalInList && Boolean(goalValue));
    setEditCustomGoal(!isGoalInList ? goalValue : "");
    setEditStartTime(nextStartTime);
    setEditEndTime(nextEndTime);
    setEditDuration(String(parseDurationFromTimeRange(nextStartTime, nextEndTime) ?? nextStoredDuration));
    setEditDays(item.daysOfWeek ?? []);
    setEditMvLevel(item.mvLevel ?? "MV1");
    setEditCycleStartDate(item.cycleStartDate ?? "");
    setEditCycleLengthWeeks(nextCycleLength);
    const listedStaff = classStaffById[item.id] ?? [];
    const currentHead = classHeadsById[item.id];
    const currentStaff = currentHead && !listedStaff.some((member) => member.userId === currentHead.userId)
      ? [{ classId: item.id, userId: currentHead.userId, staffRole: "head" as const, displayName: currentHead.displayName, photoUrl: currentHead.photoUrl }, ...listedStaff]
      : listedStaff;
    setEditStaff(currentStaff);
    setEditStaffBaseline(currentStaff);
    setEditStaffHistoryAvailable(true);
    setEditStaffVersion(0);
    const organizationId = item.organizationId || activeOrganization?.id || "";
    if (organizationId) {
      void getClassStaffVersion(organizationId, item.id)
        .then(setEditStaffVersion)
        .catch((error) => {
          if (isClassStaffHistoryUnavailable(error)) setEditStaffHistoryAvailable(false);
          else setEditFormError("Não foi possível carregar a versão atual da equipe.");
        });
    }
    setEditBaselineSnapshot({
      name: (item.name ?? "").trim(),
      unit: (item.unit ?? "").trim(),
      trainingSpace: (item.trainingSpace ?? "").trim(),
      colorKey: item.colorKey ?? null,
      modality: item.modality ?? "voleibol",
      ageBand: nextAgeBand.trim(),
      gender: item.gender ?? "misto",
      goal: goalValue.trim(),
      startTime: nextStartTime.trim(),
      endTime: nextEndTime.trim(),
      duration: String(parseDurationFromTimeRange(nextStartTime, nextEndTime) ?? nextStoredDuration),
      days: [...(item.daysOfWeek ?? [])].sort((a, b) => a - b).join(","),
      mvLevel: item.mvLevel ?? "MV1",
      cycleStartDate: item.cycleStartDate ?? "",
      cycleLengthWeeks: nextCycleLength,
    });
    setEditFormError("");
    setShowEditModal(true);
  }, [DEFAULT_CLASS_CYCLE_LENGTH_WEEKS, activeOrganization?.id, ageBandOptions, classDetailsReady, classHeadsById, classStaffById, computeEndTimeFromDuration, goalOptions, parseDurationFromTimeRange]);

  useEffect(() => {
    if (tabParam !== "criar") {
      handledCreateRequestRef.current = null;
      return;
    }
    if (!canCreateClass) return;
    const requestKey = JSON.stringify([tabParam, prefillNameParam, prefillUnitParam, prefillModalityParam]);
    if (handledCreateRequestRef.current === requestKey) return;
    handledCreateRequestRef.current = requestKey;
    createDraftContextRef.current = creationContextRef.current;
    Promise.resolve().then(() => {
      setMainTab("criar");
    });
    if (prefillNameParam) Promise.resolve().then(() => {
      setNewName(prefillNameParam);
    });
    if (prefillUnitParam) Promise.resolve().then(() => {
      setNewUnit(prefillUnitParam);
    });
    if (prefillModalityParam) {
      const resolved = resolveClassModality(prefillModalityParam);
      if (resolved) Promise.resolve().then(() => {
        setNewModality(resolved);
      });
    }
  }, [canCreateClass, prefillModalityParam, prefillNameParam, prefillUnitParam, tabParam]);

  useEffect(() => {
    if (!editParam || editParam === handledEditId) return;
    if (!classDetailsReady || classes.length === 0 || showEditModal) return;
    const classToEdit = classes.find((cls) => cls.id === editParam);
    if (classToEdit) {
      Promise.resolve().then(() => {
        setHandledEditId(editParam);
      });
      Promise.resolve().then(() => {
        openEditModal(classToEdit);
      });
    }
  }, [editParam, handledEditId, classDetailsReady, classes, showEditModal, openEditModal]);

  const editCurrentSnapshot = useMemo(
    () => ({
      name: editName.trim(),
      unit: editUnit.trim(),
      trainingSpace: editTrainingSpace.trim(),
      colorKey: editColorKey ?? null,
      modality: editModality ?? "voleibol",
      ageBand: (editShowCustomAgeBand ? editCustomAgeBand : editAgeBand).trim(),
      gender: editGender ?? "misto",
      goal: (editShowCustomGoal ? editCustomGoal : editGoal).trim(),
      startTime: editStartTime.trim(),
      endTime: editEndTime.trim(),
      duration: String(
        parseDurationFromTimeRange(editStartTime, editEndTime) || editDuration
      ),
      days: [...editDays].sort((a, b) => a - b).join(","),
      mvLevel: editMvLevel,
      cycleStartDate: editCycleStartDate,
      cycleLengthWeeks: editCycleLengthWeeks,
    }),
    [editAgeBand, editColorKey, editCustomAgeBand, editCustomGoal, editCycleLengthWeeks, editCycleStartDate, editDays, editDuration, editEndTime, editGender, editGoal, editModality, editMvLevel, editName, editShowCustomAgeBand, editShowCustomGoal, editStartTime, editTrainingSpace, editUnit, parseDurationFromTimeRange]
  );

  const editChangeSet = useMemo(() => getClassEditChangeSet({
    baseline: editBaselineSnapshot,
    current: editCurrentSnapshot,
    baselineStaff: editStaffBaseline,
    currentStaff: editStaff,
  }), [editBaselineSnapshot, editCurrentSnapshot, editStaff, editStaffBaseline]);
  const isEditDirty = editChangeSet.dirty;

  const addEditStaff = useCallback((member: OrgMember) => {
    setEditStaff((current) => current.some((assignment) => assignment.userId === member.userId) ? current : [...current, { classId: editingClass?.id ?? "", userId: member.userId, staffProfileId: member.staffProfileId, isPlaceholder: member.isPlaceholder, staffRole: "intern", displayName: member.displayName, photoUrl: null }]);
  }, [editingClass?.id]);

  const removeEditStaff = useCallback((userId: string) => {
    setEditStaff((current) => current.filter((assignment) => assignment.userId !== userId));
  }, []);

  const addPlaceholderEditStaff = useCallback((displayName: string, staffRole: ClassStaffAssignment["staffRole"]) => {
    const normalizedName = displayName.trim();
    if (!normalizedName) return;
    const apply = () => setEditStaff((current) => [
      ...current.map((assignment) => staffRole === "head" && assignment.staffRole === "head" ? { ...assignment, staffRole: "assistant" as const } : assignment),
      { classId: editingClass?.id ?? "", userId: `draft-staff:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, staffProfileId: null, isPlaceholder: true, staffRole, displayName: normalizedName, photoUrl: null },
    ]);
    const currentHead = editStaff.find((assignment) => assignment.staffRole === "head");
    if (staffRole !== "head" || !currentHead) return apply();
    void confirmDialog({
      title: "Trocar professor responsável?",
      message: `${currentHead.displayName || "O responsável atual"} passará para Auxiliar e ${normalizedName} será o novo professor responsável.`,
      confirmLabel: "Confirmar troca",
      cancelLabel: "Cancelar",
      tone: "default",
      onConfirm: apply,
    });
  }, [confirmDialog, editStaff, editingClass?.id]);

  const changeEditStaffRole = useCallback((userId: string, role: ClassStaffAssignment["staffRole"]) => {
    const transition = planClassStaffRoleTransition({ assignments: editStaff, userId, nextRole: role });
    if (!transition.changed) return;
    const apply = () => setEditStaff(transition.nextAssignments);
    if (!transition.requiresConfirmation) return apply();
    void confirmDialog({
      title: transition.confirmationTitle,
      message: transition.confirmationMessage,
      confirmLabel: "Confirmar troca",
      cancelLabel: "Cancelar",
      tone: "default",
      onConfirm: apply,
    });
  }, [confirmDialog, editStaff]);

  const toggleEditDay = (value: number) => {
    setEditDays((prev) =>
      prev.includes(value) ? prev.filter((day) => day !== value) : [...prev, value]
    );
  };

  const findIntegrationCandidates = useCallback(
    (sourceClassId: string, unit: string, trainingSpace: string, modality: ClassGroup["modality"], startTime: string, daysOfWeek: number[]) => {
      const ruleCandidates = integrationRules
        .filter((rule) => (rule.classIds ?? []).includes(sourceClassId))
        .flatMap((rule) => rule.classIds ?? [])
        .map((classId) => classes.find((item) => item.id === classId) ?? null)
        .filter((item): item is ClassGroup => item !== null && item.id !== sourceClassId);

      const uniqueRuleCandidates = Array.from(
        new Map(ruleCandidates.map((item) => [item.id, item])).values()
      );
      if (uniqueRuleCandidates.length) {
        return uniqueRuleCandidates.filter((item) => {
          if (normalizeUnitKey(item.unit) !== normalizeUnitKey(unit)) return false;
          if (!trainingSpacesMayOverlap(trainingSpace, item.trainingSpace)) return false;
          if (item.modality !== modality) return false;
          if ((item.startTime ?? "").trim() !== startTime.trim()) return false;
          const itemDays = Array.isArray(item.daysOfWeek) ? item.daysOfWeek : [];
          const daySet = new Set(daysOfWeek);
          return itemDays.some((day) => daySet.has(day));
        });
      }

      const normalizedUnit = normalizeUnitKey(unit);
      const daySet = new Set(daysOfWeek);
      return classes.filter((item) => {
        if (item.id === sourceClassId) return false;
        if (integrationPairKeys.has(buildPairKey(sourceClassId, item.id))) return false;
        if (normalizeUnitKey(item.unit) !== normalizedUnit) return false;
        if (!trainingSpacesMayOverlap(trainingSpace, item.trainingSpace)) return false;
        if (item.modality !== modality) return false;
        if ((item.startTime ?? "").trim() !== startTime.trim()) return false;
        const itemDays = Array.isArray(item.daysOfWeek) ? item.daysOfWeek : [];
        if (!isComplementaryGenderPair(editGender, item.gender)) return false;
        return itemDays.some((day) => daySet.has(day));
      });
    },
    [buildPairKey, classes, editGender, integrationRules, integrationPairKeys, isComplementaryGenderPair]
  );

  const saveEditClass = async () => {
    if (!editingClass) return;
    if (!editName.trim()) return;
    const goalValue = editShowCustomGoal ? editCustomGoal.trim() : editGoal.trim();
    const ageBandValue = editShowCustomAgeBand ? editCustomAgeBand.trim() : editAgeBand;
    if (!goalValue) {
      setEditFormError("Defina o objetivo da turma.");
      Vibration.vibrate(40);
      return;
    }
    const timeValue = editStartTime.trim();
    if (!isValidTime(timeValue)) {
      setEditFormError("Horário inválido. Use HH:MM.");
      Vibration.vibrate(40);
      return;
    }
    const endTimeValue = editEndTime.trim();
    if (!isValidTime(endTimeValue)) {
      setEditFormError("Horário de término inválido. Use HH:MM.");
      Vibration.vibrate(40);
      return;
    }
    const durationValue = parseDurationFromTimeRange(timeValue, endTimeValue);
    if (!durationValue) {
      setEditFormError("O horário de término deve ser maior que o horário de início.");
      Vibration.vibrate(40);
      return;
    }
    if (durationValue < 30 || durationValue > 180) {
      setEditFormError("A duração calculada deve ficar entre 30 e 180 minutos.");
      Vibration.vibrate(40);
      return;
    }
    const cycleValue = parseCycleLength(editCycleLengthWeeks);
    if (!cycleValue) {
      setEditFormError("Macrociclo inválido. Selecione 36, 40, 44, 48 ou 52 semanas.");
      Vibration.vibrate(40);
      return;
    }
    setEditFormError("");
    setEditSaving(true);
    try {
      const integrationCandidates = editChangeSet.detailsChanged ? findIntegrationCandidates(
        editingClass.id,
        editUnit.trim() || "Sem unidade",
        editTrainingSpace.trim(),
        editModality,
        timeValue,
        editDays
      ) : [];
      if (editChangeSet.detailsChanged) {
        await updateClass(editingClass.id, {
          name: editName.trim(),
          unit: editUnit.trim() || "Sem unidade",
          unitId: normalizeUnitKey(editUnit) === normalizeUnitKey(editingClass.unit) ? editingClass.unitId : undefined,
          trainingSpace: editTrainingSpace.trim(),
          colorKey: editColorKey ?? null,
          ageBand: ageBandValue || editAgeBand,
          gender: editGender,
          modality: editModality ?? undefined,
          daysOfWeek: editDays,
          goal: goalValue,
          startTime: timeValue,
          durationMinutes: durationValue,
          mvLevel: editMvLevel,
          cycleStartDate: editCycleStartDate || undefined,
          cycleLengthWeeks: cycleValue,
        });
      }
      const organizationId = editingClass.organizationId || activeOrganization?.id || "";
      const assignments = editStaff.map((member) => ({ userId: member.userId, staffProfileId: member.staffProfileId, isPlaceholder: member.isPlaceholder, displayName: member.displayName, staffRole: member.staffRole }));
      if (editChangeSet.staffChanged && editStaffHistoryAvailable) {
        try {
          const receipt = await applyClassStaffAssignmentsWithHistory({
            organizationId,
            classId: editingClass.id,
            assignments,
            expectedVersion: editStaffVersion,
          });
          setEditStaffVersion(receipt.version);
        } catch (error) {
          if (!isClassStaffHistoryUnavailable(error)) throw error;
          setEditStaffHistoryAvailable(false);
          await replaceClassStaffAssignments({ organizationId, classId: editingClass.id, assignments });
        }
      } else if (editChangeSet.staffChanged) {
        await replaceClassStaffAssignments({ organizationId, classId: editingClass.id, assignments });
      }
      await loadClasses();
      setShowEditModal(false);
      setEditingClass(null);

      if (integrationCandidates.length) {
        const classIds = [editingClass.id, ...integrationCandidates.map((item) => item.id)];
        const classNames = integrationCandidates.map((item) => item.name).join(" + ");
        confirmDialog({
          title: "Treino integrado detectado",
          message: classNames
            ? `Encontramos turma(s) no mesmo Horário: ${classNames}. Deseja criar um treino integrado?`
            : "Encontramos turma(s) no mesmo Horário. Deseja criar um treino integrado?",
          confirmLabel: "Criar treino",
          cancelLabel: "Agora não",
          tone: "default",
          onConfirm: () => {
            router.push({
              pathname: scopedRoutes.planning,
              params: {
                createSessionClassIds: classIds.join(","),
                createSessionStartTime: timeValue,
              },
            });
          },
        });
      }
    } catch (error) {
      setEditFormError(getFriendlyErrorMessage(error, "Não foi possível salvar as alterações da turma."));
      Vibration.vibrate(40);
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteClass = () => {
    const target = editingClass;
    if (!target) return;
    if (!requestDeleteClass(target, true)) return;
    setShowEditModal(false);
    setEditingClass(null);
  };

  const closeAllPickers = useCallback(() => {
    setShowCycleLengthPicker(false);
    setShowMvLevelPicker(false);
    setShowAgeBandPicker(false);
    setShowGenderPicker(false);
    setShowModalityPicker(false);
    setShowGoalPicker(false);
    setShowEditCycleLengthPicker(false);
    setShowEditMvLevelPicker(false);
    setShowEditAgeBandPicker(false);
    setShowEditGenderPicker(false);
    setShowEditModalityPicker(false);
    setShowEditGoalPicker(false);
  }, []);

  const toggleNewPicker = useCallback(
    (
      target:
        | "cycle"
        | "level"
        | "age"
        | "gender"
        | "modality"
        | "goal"
    ) => {
      setShowCycleLengthPicker((prev) => (target === "cycle" ? !prev : false));
      setShowMvLevelPicker((prev) => (target === "level" ? !prev : false));
      setShowAgeBandPicker((prev) => (target === "age" ? !prev : false));
      setShowGenderPicker((prev) => (target === "gender" ? !prev : false));
      setShowModalityPicker((prev) => (target === "modality" ? !prev : false));
      setShowGoalPicker((prev) => (target === "goal" ? !prev : false));
    },
    []
  );

  const handleSelectCycleLength = useCallback((value: SelectOptionValue) => {
    const parsed = typeof value === "number" ? value : Number(value);
    const cycleLength = parseCycleLength(parsed);
    if (cycleLength) setNewCycleLengthWeeks(cycleLength);
    setShowCycleLengthPicker(false);
  }, []);

  const handleSelectMvLevel = useCallback((value: SelectOptionValue) => {
    setNewMvLevel(String(value));
    setShowMvLevelPicker(false);
  }, []);

  const handleSelectAgeBand = useCallback(
    (value: SelectOptionValue) => {
      if (value === customOptionLabel) {
        animateLayout();
        setShowAllAges(true);
        setShowAgeBandPicker(false);
        return;
      }
      if (showAllAges) {
        animateLayout();
        setShowAllAges(false);
      }
      setNewAgeBand(String(value));
      setShowAgeBandPicker(false);
    },
    [setShowAllAges, showAllAges]
  );

  const handleSelectGender = useCallback((value: SelectOptionValue) => {
    setNewGender(value as ClassGroup["gender"]);
    setShowGenderPicker(false);
  }, []);

  const handleSelectModality = useCallback((value: SelectOptionValue) => {
    setNewModality(value as ClassGroup["modality"]);
    setShowModalityPicker(false);
  }, []);

  const handleSelectGoal = useCallback(
    (value: SelectOptionValue) => {
      if (value === customOptionLabel) {
        animateLayout();
        setShowAllGoals(true);
        setShowGoalPicker(false);
        return;
      }
      if (showAllGoals) {
        animateLayout();
        setShowAllGoals(false);
      }
      setNewGoal(String(value));
      setShowGoalPicker(false);
    },
    [setShowAllGoals, showAllGoals]
  );

  const toggleEditPicker = useCallback(
    (
      target:
        | "cycle"
        | "level"
        | "age"
        | "gender"
        | "modality"
        | "goal"
    ) => {
      setShowEditCycleLengthPicker((prev) => (target === "cycle" ? !prev : false));
      setShowEditMvLevelPicker((prev) => (target === "level" ? !prev : false));
      setShowEditAgeBandPicker((prev) => (target === "age" ? !prev : false));
      setShowEditGenderPicker((prev) => (target === "gender" ? !prev : false));
      setShowEditModalityPicker((prev) => (target === "modality" ? !prev : false));
      setShowEditGoalPicker((prev) => (target === "goal" ? !prev : false));
    },
    []
  );

  const handleEditSelectCycleLength = useCallback((value: SelectOptionValue) => {
    const parsed = typeof value === "number" ? value : Number(value);
    const cycleLength = parseCycleLength(parsed);
    if (cycleLength) setEditCycleLengthWeeks(cycleLength);
    setShowEditCycleLengthPicker(false);
  }, []);

  const handleEditSelectMvLevel = useCallback((value: SelectOptionValue) => {
    setEditMvLevel(String(value));
    setShowEditMvLevelPicker(false);
  }, []);

  const handleEditSelectAgeBand = useCallback(
    (value: SelectOptionValue) => {
      if (value === customOptionLabel) {
        animateLayout();
        setEditShowCustomAgeBand(true);
        setEditCustomAgeBand(ageBandOptions.includes(editAgeBand) ? "" : editAgeBand);
        setShowEditAgeBandPicker(false);
        return;
      }
      if (editShowCustomAgeBand) {
        animateLayout();
        setEditShowCustomAgeBand(false);
      }
      const selected = String(value);
      setEditCustomAgeBand(selected);
      setEditAgeBand(selected as ClassGroup["ageBand"]);
      setShowEditAgeBandPicker(false);
    },
    [customOptionLabel, editAgeBand, editShowCustomAgeBand, ageBandOptions]
  );

  const handleEditSelectGender = useCallback((value: SelectOptionValue) => {
    setEditGender(value as ClassGroup["gender"]);
    setShowEditGenderPicker(false);
  }, []);

  const handleEditSelectModality = useCallback((value: SelectOptionValue) => {
    setEditModality(value as ClassGroup["modality"]);
    setShowEditModalityPicker(false);
  }, []);

  const handleEditSelectGoal = useCallback(
    (value: SelectOptionValue) => {
      if (value === customOptionLabel) {
        animateLayout();
        setEditShowCustomGoal(true);
        setShowEditGoalPicker(false);
        return;
      }
      if (editShowCustomGoal) {
        animateLayout();
        setEditShowCustomGoal(false);
      }
      setEditGoal(String(value));
      setEditCustomGoal("");
      setShowEditGoalPicker(false);
    },
    [customOptionLabel, editShowCustomGoal]
  );

  const syncEditPickerLayouts = useCallback(() => {
    const hasPickerOpen =
      showEditCycleLengthPicker ||
      showEditMvLevelPicker ||
      showEditAgeBandPicker ||
      showEditGenderPicker ||
      showEditModalityPicker ||
      showEditGoalPicker;
    if (!hasPickerOpen) return;
    requestAnimationFrame(() => {
      if (showEditCycleLengthPicker) {
        editCycleLengthTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setEditCycleLengthTriggerLayout({ x, y, width, height });
        });
      }
      if (showEditMvLevelPicker) {
        editMvLevelTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setEditMvLevelTriggerLayout({ x, y, width, height });
        });
      }
      if (showEditAgeBandPicker) {
        editAgeBandTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setEditAgeBandTriggerLayout({ x, y, width, height });
        });
      }
      if (showEditGenderPicker) {
        editGenderTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setEditGenderTriggerLayout({ x, y, width, height });
        });
      }
      if (showEditModalityPicker) {
        editModalityTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setEditModalityTriggerLayout({ x, y, width, height });
        });
      }
      if (showEditGoalPicker) {
        editGoalTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setEditGoalTriggerLayout({ x, y, width, height });
        });
      }
      editContainerRef.current?.measureInWindow((x, y) => {
        setEditContainerWindow({ x, y });
      });
    });
  }, [
    showEditCycleLengthPicker,
    showEditMvLevelPicker,
    showEditAgeBandPicker,
    showEditGenderPicker,
    showEditModalityPicker,
    showEditGoalPicker,
  ]);

  useEffect(() => {
    syncEditPickerLayouts();
  }, [
    showEditCycleLengthPicker,
    showEditMvLevelPicker,
    showEditAgeBandPicker,
    showEditGenderPicker,
    showEditModalityPicker,
    showEditGoalPicker,
    syncEditPickerLayouts,
  ]);

  const syncPickerLayouts = useCallback(() => {
    const hasPickerOpen =
      showCycleLengthPicker ||
      showMvLevelPicker ||
      showAgeBandPicker ||
      showGenderPicker ||
      showModalityPicker ||
      showGoalPicker;
    if (!hasPickerOpen) return;
    requestAnimationFrame(() => {
      if (showCycleLengthPicker) {
        cycleLengthTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setCycleLengthTriggerLayout({ x, y, width, height });
        });
      }
      if (showMvLevelPicker) {
        mvLevelTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setMvLevelTriggerLayout({ x, y, width, height });
        });
      }
      if (showAgeBandPicker) {
        ageBandTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setAgeBandTriggerLayout({ x, y, width, height });
        });
      }
      if (showGenderPicker) {
        genderTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setGenderTriggerLayout({ x, y, width, height });
        });
      }
      if (showModalityPicker) {
        modalityTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setModalityTriggerLayout({ x, y, width, height });
        });
      }
      if (showGoalPicker) {
        goalTriggerRef.current?.measureInWindow((x, y, width, height) => {
          setGoalTriggerLayout({ x, y, width, height });
        });
      }
      containerRef.current?.measureInWindow((x, y) => {
        setContainerWindow({ x, y });
      });
    });
  }, [
    showCycleLengthPicker,
    showMvLevelPicker,
    showAgeBandPicker,
    showGenderPicker,
    showModalityPicker,
    showGoalPicker,
  ]);

  useEffect(() => {
    syncPickerLayouts();
  }, [
    showCycleLengthPicker,
    showMvLevelPicker,
    showAgeBandPicker,
    showGenderPicker,
    showModalityPicker,
    showGoalPicker,
    syncPickerLayouts,
  ]);

  const handleOpenClass = useCallback(
    (item: ClassGroup) => {
      if (item.id.startsWith("preview_")) return;
      navigateToDetailRoute({ router, navigationState: () => rootNavigationRef.current?.getRootState(), href: {
        pathname: "/class/[id]",
        params: { id: item.id },
      } });
    },
    [router, rootNavigationRef]
  );

  const handleEditClassFromCard = useCallback(
    (item: ClassGroup) => {
      if (item.id.startsWith("preview_")) return;
      openEditModal(item);
    },
    [openEditModal]
  );

  const handleDuplicateClassFromCard = useCallback(
    async (item: ClassGroup) => {
      if ((activeOrganization?.role_level ?? 0) < 50 || item.id.startsWith("preview_") || duplicationInFlightRef.current) return;
      duplicationInFlightRef.current = true;
      setDuplicatingClassName(item.name);

      try {
        const duplicatedClassId = await measure("duplicateClass", () => duplicateClassWithCurrentStaff(item));
        logAction("Duplicar turma", { classId: item.id });
        await loadClasses().catch(() => undefined);
        setDuplicatingClassName(null);
        duplicationInFlightRef.current = false;
        confirmDialog({
          title: "Turma duplicada",
          message: `Criamos uma cópia de ${item.name} com a mesma configuração e equipe atual.`,
          confirmLabel: "Ver cópia",
          cancelLabel: "Ficar na lista",
          tone: "default",
          onConfirm: () => {
            router.push({
              pathname: "/class/[id]",
              params: { id: duplicatedClassId, settings: "1" },
            });
          },
        });
      } catch (error) {
        setDuplicatingClassName(null);
        duplicationInFlightRef.current = false;
        confirmDialog({
          title: "Não foi possível duplicar",
          message: getFriendlyErrorMessage(error, "Tente novamente em alguns instantes."),
          confirmLabel: "Entendi",
          cancelLabel: "Fechar",
          tone: "danger",
          onConfirm: () => undefined,
        });
      }
    },
    [activeOrganization?.role_level, confirmDialog, loadClasses, router]
  );

  const handleDeleteClassFromCard = useCallback(
    (item: ClassGroup) => {
      if (item.id.startsWith("preview_")) return;
      requestDeleteClass(item);
    },
    [requestDeleteClass]
  );

  useCallback((value: string | null) => {
    setNewColorKey(value);
  }, []);
  const handleSelectEditColor = useCallback((value: string | null) => {
    setEditColorKey(value);
  }, []);

  const classDataCurrent = loadedClassDataScope === classDataScope;
  const classLoadFailed = failedClassDataScope === classDataScope;
  if (!classDataCurrent && !classLoadFailed && (loading || classFocused)) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenLoadingState />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
      <View ref={containerRef} style={{ flex: 1, minHeight: 0, position: "relative", overflow: "visible" }}>
        <ScreenPageHeader
          title="Turmas"
          onBack={() => navigateBackOrReplace({ router, fallback: scopedRoutes.home })}
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ClassesExportSyncMenu
                classes={classDataCurrent ? displayClasses : []}
                classCardViewModelsById={classCardViewModelsById}
                colors={colors}
                googleAccountConnected={googleAccountConnected}
                compact={
                  responsiveLayout.isMobile || responsiveLayout.tier === "tablet"
                }
                onImportStudents={openStudentsImportModal}
                detailsReady={classDetailsReady}
                onExportAttendance={canExportAttendance && classDetailsReady ? openAttendanceExportModal : undefined}
              />
              {canCreateClass ? <Pressable
                accessibilityRole="button"
                accessibilityLabel="Criar turma"
                onPress={() => requestSwitchMainTab("criar")}
                disabled={mainTab === "criar"}
                style={{
                  height: 40,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingHorizontal:
                    responsiveLayout.isMobile || responsiveLayout.tier === "tablet"
                      ? 11
                      : 13,
                  borderRadius: 12,
                  backgroundColor: colors.primaryBg,
                  opacity: mainTab === "criar" ? 0.7 : 1,
                }}
              >
                <GoAtletaIcon name="add" size={16} color={colors.primaryText} />
                {!responsiveLayout.isMobile && responsiveLayout.tier !== "tablet" ? (
                  <Text style={{ color: colors.primaryText, fontWeight: "900", fontSize: 12 }}>
                    Criar turma
                  </Text>
                ) : null}
              </Pressable> : null}
            </View>
          }
          contentStyle={{ paddingBottom: 8 }}
        />

        <View
          style={{
            flex: 1,
            minHeight: 0,
            gap: responsiveLayout.isMobile ? 8 : 14,
            paddingHorizontal: responsiveLayout.isMobile ? 8 : 16,
            paddingTop: responsiveLayout.isMobile ? 6 : 12,
            backgroundColor: colors.background,
          }}
        >
          <View style={{ flex: 1, minHeight: 0 }}>
            <ClassesListSection
              key={`${classIdentity.userId ?? ""}:${activeOrganization?.id ?? ""}:${isCoordinationScope}`}
              grouped={classDataCurrent ? grouped : []}
              conflictsById={conflictsById}
              dayNames={dayNames}
              colors={colors}
              onOpenClass={handleOpenClass}
              onEditClass={classDetailsReady ? handleEditClassFromCard : undefined}
              onDuplicateClass={(activeOrganization?.role_level ?? 0) >= 50 ? handleDuplicateClassFromCard : undefined}
              onDeleteClass={classDetailsReady ? handleDeleteClassFromCard : undefined}
              detailsReady={classDetailsReady}
              detailsFailed={failedAuxiliaryClassDataScope === classDataScope}
              classCardViewModelsById={classCardViewModelsById}
              onVisiblePhotoClassesChange={onVisiblePhotoClassesChange}
              refreshing={refreshing}
              loadFailed={classLoadFailed}
              onRefresh={refreshClassList}
              onScrollBeginDrag={closeAllPickers}
              contentContainerStyle={{
                paddingBottom: bottomScrollPadding,
                gap: 0,
              }}
            />
          </View>
        </View>

        <ModalSheet
          visible={Boolean(duplicatingClassName)}
          onClose={() => undefined}
          position="center"
          cardStyle={{
            width: "100%",
            maxWidth: 360,
            paddingHorizontal: 24,
            paddingVertical: 22,
            alignItems: "center",
            gap: 12,
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 18,
          }}
        >
          <ActivityIndicator size="small" color={colors.primaryBg} />
          <View style={{ alignItems: "center", gap: 4 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>
              Duplicando turma…
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13, textAlign: "center" }}>
              Copiando configurações e equipe de {duplicatingClassName ?? "turma"}.
            </Text>
          </View>
        </ModalSheet>

        <ModalDialogFrame
          visible={mainTab === "criar"}
          onClose={() => requestSwitchMainTab("lista")}
          cardStyle={[
            editModalCardStyle,
            {
              width: responsiveLayout.isMobile ? responsiveLayout.contentWidth : "100%",
              maxWidth: responsiveLayout.isMobile ? responsiveLayout.contentWidth : 720,
              paddingBottom: 0,
              maxHeight: responsiveLayout.isMobile ? "92%" : "88%",
              height: responsiveLayout.isMobile ? "92%" : "88%",
              minHeight: 0,
              overflow: "hidden",
            },
          ]}
          position="center"
          colors={colors}
          title="Criar turma"
          subtitle="Cadastre unidade, horários e perfil da turma."
          contentContainerStyle={{ gap: createFieldGap, paddingBottom: 24, paddingHorizontal: 12, paddingTop: 12 }}
        >
        <View style={{ gap: createFieldGap }}>
          <View
            style={{
              flexDirection: pairCreateFields ? "row" : "column",
              flexWrap: "wrap",
              gap: createFieldGap,
            }}
          >
            <View
              style={{
                ...createFieldColumn,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Nome da turma</Text>
              <TextInput
                accessibilityLabel="Nome da turma"
                placeholder="Nome da turma"
                value={newName}
                onChangeText={setNewName}
                placeholderTextColor={colors.placeholder}
                style={createTextFieldStyle}
              />
            </View>
            <View
              style={{
                ...createFieldColumn,
                zIndex: 5300,
              }}
            >
              <ClassUnitAutocomplete
                colors={colors}
                value={newUnit}
                units={existingUnitOptions}
                organizationId={activeOrganization?.id}
                placeholder="Buscar unidade"
                fieldBackgroundColor={createFieldBackgroundColor}
                compact
                onChangeText={setNewUnit}
              />
            </View>
          </View>
          <View
            style={{
              flexDirection: pairCreateFields ? "row" : "column",
              flexWrap: "wrap",
              gap: createFieldGap,
            }}
          >
            <View
              style={{
                ...createFieldColumn,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Gênero</Text>
              <View ref={genderTriggerRef}>
                <Pressable
                  onPress={() => toggleNewPicker("gender")}
                  style={selectFieldStyle}
                >
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                    {getOptionLabel(newGender, genderOptions) || "Selecione"}
                  </Text>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        { rotate: showGenderPicker ? "180deg" : "0deg" },
                      ],
                    }}
                  />
                </Pressable>
              </View>
            </View>
            <View
              style={{
                ...createFieldColumn,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Quadra / espaço</Text>
              <TextInput
                accessibilityLabel="Quadra ou espaço"
                placeholder="Ex.: Quadra 1"
                value={newTrainingSpace}
                onChangeText={setNewTrainingSpace}
                autoCapitalize="words"
                placeholderTextColor={colors.placeholder}
                style={createTextFieldStyle}
              />
              {newTrainingSpaceOptions.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {newTrainingSpaceOptions.map((option) => (
                    <Pressable
                      key={normalizeUnitKey(option)}
                      accessibilityRole="button"
                      accessibilityLabel={`Usar espaço ${option}`}
                      onPress={() => setNewTrainingSpace(option)}
                      style={getChipStyle(normalizeUnitKey(newTrainingSpace) === normalizeUnitKey(option))}
                    >
                      <Text style={getChipTextStyle(normalizeUnitKey(newTrainingSpace) === normalizeUnitKey(option))}>
                        {option}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Text style={trainingSpaceHelperTextStyle}>
                Diferencia conflitos dentro da mesma unidade.
              </Text>
            </View>
          </View>
          <View
            style={{
              flexDirection: responsiveLayout.isMobile ? "column" : "row",
              flexWrap: "wrap",
              gap: createFieldGap,
            }}
          >
            <View
              style={{
                flex: responsiveLayout.isMobile ? undefined : 1,
                width: responsiveLayout.isMobile ? "100%" : undefined,
                minWidth: 0,
                flexBasis: responsiveLayout.isMobile ? "auto" : 0,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Modalidade</Text>
              <View ref={modalityTriggerRef}>
                <Pressable
                  onPress={() => toggleNewPicker("modality")}
                  style={selectFieldStyle}
                >
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                    {getOptionLabel(newModality, modalityOptions) || "Selecione"}
                  </Text>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        { rotate: showModalityPicker ? "180deg" : "0deg" },
                      ],
                    }}
                  />
                </Pressable>
              </View>
            </View>
            <View
              style={{
                flex: responsiveLayout.isMobile ? undefined : 1,
                width: responsiveLayout.isMobile ? "100%" : undefined,
                minWidth: 0,
                flexBasis: responsiveLayout.isMobile ? "auto" : 0,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Faixa etária</Text>
              <View ref={ageBandTriggerRef}>
                <Pressable
                  onPress={() => toggleNewPicker("age")}
                  style={selectFieldStyle}
                >
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                    {newAgeBand || "Selecione"}
                  </Text>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        { rotate: showAgeBandPicker ? "180deg" : "0deg" },
                      ],
                    }}
                  />
                </Pressable>
              </View>
              { showAllAges ? (
                <TextInput
                  placeholder="Faixa etária (ex: 14-16)"
                  value={newAgeBand}
                  onChangeText={setNewAgeBand}
                  placeholderTextColor={colors.placeholder}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    padding: 10,
                    borderRadius: 12,
                    backgroundColor: createFieldBackgroundColor,
                    color: colors.inputText,
                    fontSize: 13,
                  }}
                />
              ) : null}
            </View>
          </View>
          <View
            style={{
              flexDirection: responsiveLayout.isMobile ? "column" : "row",
              flexWrap: "wrap",
              gap: createFieldGap,
            }}
          >
            <View
              style={{
                flex: responsiveLayout.isMobile ? undefined : 1,
                width: responsiveLayout.isMobile ? "100%" : undefined,
                minWidth: 0,
                flexBasis: responsiveLayout.isMobile ? "auto" : 0,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Horário de início</Text>
              <TextInput
                placeholder="HH:MM"
                value={newStartTime}
                onChangeText={(value) => setNewStartTime(normalizeTimeInput(value))}
                keyboardType="numeric"
                placeholderTextColor={colors.placeholder}
                style={createTextFieldStyle}
              />
            </View>
            <View
              style={{
                flex: responsiveLayout.isMobile ? undefined : 1,
                width: responsiveLayout.isMobile ? "100%" : undefined,
                minWidth: 0,
                flexBasis: responsiveLayout.isMobile ? "auto" : 0,
                gap: 4,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 11 }}>Horário de término</Text>
              <TextInput
                placeholder="HH:MM"
                value={newEndTime}
                onChangeText={(value) => setNewEndTime(normalizeTimeInput(value))}
                keyboardType="numeric"
                placeholderTextColor={colors.placeholder}
                style={createTextFieldStyle}
              />
              <Text style={{ color: colors.muted, fontSize: 11 }}>
                {newDuration ? `Duração automática: ${newDuration} min` : "A duração será calculada automaticamente."}
              </Text>
            </View>
          </View>
          <View style={{ gap: 4 }}>
            <Text style={{ color: colors.muted, fontSize: 11 }}>Dias da semana</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {dayNames.map((label, index) => {
                const active = newDays.includes(index);
                return (
                  <Pressable
                    key={label}
                    onPress={() => toggleDay(index)}
                    style={getChipStyle(active)}
                  >
                    <Text style={getChipTextStyle(active)}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          { formError || createPermissionMessage ? (
            <Text style={{ color: colors.dangerText, fontSize: 12 }}>
              {formError || createPermissionMessage}
            </Text>
          ) : null}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} />
          <Button
            label={saving ? "Salvando..." : "Criar turma"}
            onPress={saveNewClass}
            disabled={saving || !canCreateClass || !newName.trim()}
          />
        </View>
        </ModalDialogFrame>

        <ConfirmCloseOverlay
          visible={showCreateTabConfirm}
          onCancel={() => {
            setShowCreateTabConfirm(false);
            setPendingMainTab(null);
          }}
          onConfirm={() => {
            setShowCreateTabConfirm(false);
            resetCreateForm();
            setMainTab(pendingMainTab ?? "lista");
            setPendingMainTab(null);
          }}
        />

        <AnchoredDropdown
          visible={showCycleLengthPickerContent}
          layout={cycleLengthTriggerLayout}
          container={containerWindow}
          animationStyle={cycleLengthPickerAnimStyle}
          zIndex={5200}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}
          interactiveRefs={[cycleLengthTriggerRef]}
          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {cycleLengthOptions.map((value, index) => (
            <SelectOption
              key={value}
              label={formatAnnualCycleLabel(value)}
              value={value}
              active={newCycleLengthWeeks === value}
              onSelect={handleSelectCycleLength}
              isFirst={index === 0}
            />
          ))}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showMvLevelPickerContent}
          layout={mvLevelTriggerLayout}
          container={containerWindow}
          animationStyle={mvLevelPickerAnimStyle}
          zIndex={5201}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}
          interactiveRefs={[mvLevelTriggerRef]}
          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {mvLevelOptions.map((option, index) => (
            <SelectOption
              key={option.value}
              label={option.label}
              value={option.value}
              active={newMvLevel === option.value}
              onSelect={handleSelectMvLevel}
              isFirst={index === 0}
            />
          ))}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showAgeBandPickerContent}
          layout={ageBandTriggerLayout}
          container={containerWindow}
          animationStyle={ageBandPickerAnimStyle}
          zIndex={5202}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}
          interactiveRefs={[ageBandTriggerRef]}
          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {ageBandOptions.map((band, index) => (
            <SelectOption
              key={band}
              label={band}
              value={band}
              active={newAgeBand === band && !showAllAges}
              onSelect={handleSelectAgeBand}
              isFirst={index === 0}
            />
          ))}
          <SelectOption
            label={customOptionLabel}
            value={customOptionLabel}
            active={showAllAges}
            onSelect={handleSelectAgeBand}
          />
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showGenderPickerContent}
          layout={genderTriggerLayout}
          container={containerWindow}
          animationStyle={genderPickerAnimStyle}
          zIndex={5203}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}
          interactiveRefs={[genderTriggerRef]}
          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {genderOptions.map((option, index) => (
            <SelectOption
              key={option.value}
              label={option.label}
              value={option.value}
              active={newGender === option.value}
              onSelect={handleSelectGender}
              isFirst={index === 0}
            />
          ))}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showModalityPickerContent}
          layout={modalityTriggerLayout}
          container={containerWindow}
          animationStyle={modalityPickerAnimStyle}
          zIndex={5204}
          maxHeight={220}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}
          interactiveRefs={[modalityTriggerRef]}
          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {modalityOptions.map((option, index) => (
            <SelectOption
              key={option.value}
              label={option.label}
              value={option.value}
              active={newModality === option.value}
              onSelect={handleSelectModality}
              isFirst={index === 0}
            />
          ))}
        </AnchoredDropdown>

        <AnchoredDropdown
          visible={showGoalPickerContent}
          layout={goalTriggerLayout}
          container={containerWindow}
          animationStyle={goalPickerAnimStyle}
          zIndex={5205}
          maxHeight={260}
          nestedScrollEnabled
          onRequestClose={closeAllPickers}
          interactiveRefs={[goalTriggerRef]}
          scrollContentStyle={{ padding: 8, gap: 6 }}
        >
          {goalOptions.map((goal, index) => (
            <SelectOption
              key={goal}
              label={goal}
              value={goal}
              active={newGoal === goal && !showAllGoals}
              onSelect={handleSelectGoal}
              isFirst={index === 0}
            />
          ))}
          <SelectOption
            label={customOptionLabel}
            value={customOptionLabel}
            active={showAllGoals}
            onSelect={handleSelectGoal}
          />
        </AnchoredDropdown>
      </View>
      </KeyboardAvoidingView>

      <StudentsImportModal
        visible={showStudentsImportModal}
        organizationId={activeOrganization?.id ?? null}
        classes={classes}
        onClose={closeStudentsImportModal}
        onImportApplied={handleImportStudentsApplied}
      />
      {showAttendanceExportModal && canExportAttendance && classDataCurrent && classDetailsReady && classFocused ? (
        <Suspense fallback={null}>
          <AttendanceExportModal
            key={classDataScope}
            visible
            onClose={closeAttendanceExportModal}
            classes={classes}
            classStaffAssignments={[
              ...Object.values(classStaffById).flat(),
              ...Object.values(classHeadsById)
                .filter(head => !classStaffById[head.classId]?.some(member => member.staffRole === "head"))
                .map(head => ({ ...head, staffRole: "head" as const })),
            ]}
            organizationId={activeOrganization?.id ?? null}
            organizationName={activeOrganization?.name ?? "Organização"}
            organizationTimeZone={activeOrganization?.timezone ?? null}
            allowed={canExportAttendance}
            isOrgAdmin={(activeOrganization?.role_level ?? 0) >= 50}
          />
        </Suspense>
      ) : null}

      <ModalSheet visible={showEditModal} onClose={requestCloseEditModal} position="center" cardStyle={[editModalCardStyle, { height: Platform.OS === "web" ? "92%" : "96%" }]}>
        <View ref={editContainerRef} style={{ flex: 1, minHeight: 0, gap: 12, position: "relative" }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border, zIndex: 20 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ fontSize: compactUiMetrics.titleFontSize, lineHeight: compactUiMetrics.titleLineHeight, fontWeight: "800", color: colors.text }}>Editar turma</Text>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <Text style={{ color: colors.muted, fontSize: 13 }}>{`${editingClass?.name || "Turma"}${editingClass?.unit ? ` · ${editingClass.unit}` : ""}`}</Text>
                {editGender ? <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.secondaryBg }}><Text style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>{editGender === "feminino" ? "Feminino" : editGender === "masculino" ? "Masculino" : "Misto"}</Text></View> : null}
              </View>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Mais ações da turma" onPress={() => setShowEditActionsMenu((current) => !current)} style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg, borderWidth: 1, borderColor: colors.border }}><GoAtletaIcon name="ellipsisHorizontal" size={19} color={colors.text} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Fechar edição da turma" onPress={requestCloseEditModal} style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg, borderWidth: 1, borderColor: colors.border }}><GoAtletaIcon name="close" size={20} color={colors.text} /></Pressable>
            </View>
            {showEditActionsMenu ? <View style={{ position: "absolute", right: 46, top: 44, minWidth: 170, padding: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, zIndex: 30, shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10 }}><Pressable accessibilityRole="button" onPress={() => { setShowEditActionsMenu(false); void handleDeleteClass(); }} style={{ minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 9 }}><GoAtletaIcon name="trash" size={18} color={colors.dangerText} /><Text style={{ color: colors.dangerText, fontSize: 13, fontWeight: "700" }}>Excluir turma</Text></Pressable></View> : null}
          </View>
          <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: 12, paddingBottom: 24, paddingRight: 8 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
        <Suspense
          fallback={
            <View style={{ gap: 10, paddingHorizontal: 12, paddingTop: 16, paddingBottom: 24 }}>
              <ShimmerBlock style={{ height: 22, width: 120, borderRadius: 10 }} />
              <ShimmerBlock style={{ height: 120, borderRadius: 14 }} />
              <ShimmerBlock style={{ height: 120, borderRadius: 14 }} />
            </View>
          }
        >
          <ClassEditModalBody
            renderPickers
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
              editName,
              setEditName,
              editUnit,
              setEditUnit,
              editTrainingSpace,
              setEditTrainingSpace,
              editColorOptions,
              editColorKey,
              handleSelectEditColor,
              editStartTime,
              setEditStartTime,
              normalizeTimeInput,
              editEndTime,
              setEditEndTime,
              editDuration,
              editCycleStartDate,
              setEditCycleStartDate,
              editCycleLengthWeeks,
              editMvLevel,
              editAgeBand,
              setEditAgeBand,
              editShowCustomAgeBand,
              editCustomAgeBand,
              setEditCustomAgeBand,
              editGender,
              editModality,
              editShowCustomGoal,
              editGoal,
              editCustomGoal,
              setEditCustomGoal,
              editDays,
              toggleEditDay,
              editFormError,
              editSaving,
              isEditDirty,
              editStaff,
              editStaffBaseline,
              editStaffCandidates: organizationMembers,
              editStaffLoading: false,
            }}
            options={{
              dayNames,
              cycleLengthOptions,
              ageBandOptions,
              genderOptions,
              modalityOptions,
              mvLevelOptions,
              goalOptions,
              trainingSpaceOptions: editTrainingSpaceOptions,
              classNameOptions: classes.map((item) => item.name),
              unitOptions: existingUnitOptions,
              organizationId: activeOrganization?.id,
              customOptionLabel,
            }}
            actions={{
              closeAllPickers,
              toggleEditPicker,
              handleEditSelectCycleLength,
              handleEditSelectMvLevel,
              handleEditSelectAgeBand,
              handleEditSelectGender,
              handleEditSelectModality,
              handleEditSelectGoal,
              saveEditClass,
              handleDeleteClass,
              setShowEditCycleCalendar,
              addEditStaff,
              addPlaceholderEditStaff,
              removeEditStaff,
              changeEditStaffRole,
            }}
          />
        </Suspense>
          </ScrollView>
          <View style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Pressable accessibilityRole="button" onPress={closeEditModal} disabled={editSaving || !isEditDirty} style={{ minHeight: 44, paddingHorizontal: 6, justifyContent: "center", opacity: isEditDirty ? 1 : 0.45 }}><Text style={{ color: colors.muted, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" }}>Descartar alterações</Text></Pressable>
            <View style={{ width: 264, maxWidth: "55%" }}><Button label={editSaving ? "Salvando..." : "Salvar alterações"} onPress={saveEditClass} disabled={editSaving || !editName.trim() || !isEditDirty} loading={editSaving} /></View>
          </View>
        </View>
      </ModalSheet>
      <ConfirmCloseOverlay
        visible={showEditCloseConfirm}
        onCancel={() => setShowEditCloseConfirm(false)}
        onConfirm={() => {
          setShowEditCloseConfirm(false);
          closeEditModal();
        }}
      />
      <DatePickerModal
        visible={showNewCycleCalendar}
        value={newCycleStartDate}
        onChange={(value) => setNewCycleStartDate(value)}
        onClose={() => setShowNewCycleCalendar(false)}
        closeOnSelect={false}
        initialViewMode="day"
      />
    </SafeAreaView>
  );
}
