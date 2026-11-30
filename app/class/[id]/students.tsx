import { StudentMembershipBadge } from "../../../src/screens/students/components/StudentMembershipBadge";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, BackHandler, FlatList, LayoutAnimation, Platform, View, useWindowDimensions } from "react-native";
import { AndroidFormScroll, ScrollView, TextInput } from "../../../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../../src/ui/OperationalText";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import {
  getStudentPhotoAccessUrl,
  uploadStudentPhoto,
} from "../../../src/api/student-photo-storage";
import { createStudentInvite } from "../../../src/api/student-invite";
import { ScreenPageHeader } from "../../../src/components/ui/ScreenPageHeader";
import { StudentPhotoViewerModal } from "../../../src/screens/students/components/StudentPhotoViewerModal";
import {
  useCopilotActions,
  useCopilotContext,
  type CopilotAction,
} from "../../../src/copilot/CopilotProvider";
import {
  getClassModalityLabel,
  matchesClassModalityText,
} from "../../../src/core/class-modality";
import {
  matchAthleteIntakeToStudents,
  type AthleteIntake,
} from "../../../src/core/athlete-intake";
import { useEffectiveProfile } from "../../../src/hooks/use-effective-profile";
import type {
  ClassGroup,
  Student,
} from "../../../src/core/models";
import {
  getAthleteIntakesByClass,
  getClassById,
  getClasses,
  getStudentClassIds,
  getStudents,
  getStudentsByClass,
  inactivateStudents,
  linkExistingStudentByIdentity,
  moveStudentsToClass,
  reactivateStudents,
  revealStudentCpf,
  saveStudent,
  setStudentClassIds,
  updateStudent,
  updateStudentOperationalStatus,
  updateStudentPhoto,
} from "../../../src/db/seed";
import { navigateBackOrReplace } from "../../../src/navigation/safe-router";
import { useTrainerRouteScope } from "../../../src/navigation/use-trainer-route-scope";
import { useIsOnline } from "../../../src/hooks/use-is-online";
import { AnchoredDropdown } from "../../../src/ui/AnchoredDropdown";
import { AnchoredDropdownOption } from "../../../src/ui/AnchoredDropdownOption";
import { ConfirmCloseOverlay } from "../../../src/ui/ConfirmCloseOverlay";
import { ModalSheet } from "../../../src/ui/ModalSheet";
import { Pressable } from "../../../src/ui/Pressable";
import { compactUiMetrics } from "../../../src/theme/compact-ui-metrics";
import { useAppTheme } from "../../../src/ui/app-theme";
import { useConfirmUndo } from "../../../src/ui/confirm-undo";
import { GoAtletaIcon } from "../../../src/ui/icon-registry";
import {
  FormFieldValidationFeedback,
  getValidationFieldStyle,
  useFormValidationFeedback,
} from "../../../src/ui/form-validation-feedback";
import { useSaveToast } from "../../../src/ui/save-toast";
import { useCollapsibleAnimation } from "../../../src/ui/use-collapsible";
import { useModalCardStyle } from "../../../src/ui/use-modal-card-style";
import { useConfirmDialog } from "../../../src/ui/confirm-dialog";
import { WebCameraCaptureModal } from "../../../src/ui/WebCameraCaptureModal";
import { markRender, measureAsync } from "../../../src/observability/perf";
import { maskCpf } from "../../../src/utils/cpf";
import { formatRgBr } from "../../../src/utils/document-normalization";
import {
  normalizeRaDigits,
  validateStudentRa,
} from "../../../src/utils/student-ra";
import {
  buildWaMeLink,
  getContactPhone,
  openWhatsApp,
} from "../../../src/utils/whatsapp";
import { StudentAcademicFields } from "../../../src/screens/students/components/StudentAcademicFields";
import { StudentDocumentsFields } from "../../../src/screens/students/components/StudentDocumentsFields";
import {
  StudentMultiSelectOption,
  StudentSelectOption,
} from "../../../src/screens/students/components/StudentDropdownOptions";
import {
  StudentExistingAutocomplete,
  type ExistingStudentOption,
} from "../../../src/screens/students/components/StudentExistingAutocomplete";
import {
  StudentDuplicateBadge,
  StudentDuplicateReviewPrompt,
} from "../../../src/screens/students/components/StudentDuplicateNotice";
import {
  buildPossibleDuplicateReviewSignature,
  findPossibleDuplicateStudentGroups,
  findStudentsWithSameNormalizedName,
  type PossibleDuplicateStudentGroup,
} from "../../../src/screens/students/application/student-duplicates";
import {
  loadReviewedDuplicateSignatures,
  saveReviewedDuplicateSignature,
} from "../../../src/screens/students/application/student-duplicate-reviews";
import {
  buildIncompleteStudentConfirmationMessage,
  formatImportantStudentFields,
  getMissingClassRosterFields,
} from "../../../src/screens/students/application/student-profile-completeness";
import {
  buildStudentInviteLink,
  getStudentInviteActionErrorMessage,
} from "../../../src/screens/students/application/student-invite-sharing";
import { formatClassRosterFrequency, selectRosterActionTargets, useClassRosterFilters } from "../../../src/screens/students/hooks/use-class-roster-filters";
import { CompactSelect } from "../../../src/ui/CompactSelect";
import { useOrganization } from "../../../src/providers/organization-context";
import { useAuth } from "../../../src/auth/auth";
import { getSessionIdentity, isSessionIdentityCurrent } from "../../../src/auth/session";
import { getReadCacheGeneration } from "../../../src/db/client";
import { ListEmptyState } from "../../../src/ui/ListEmptyState";

const guardianRelationOptions = [
  "Mãe",
  "Pai",
  "Avó",
  "Avô",
  "Irmão",
  "Irmã",
  "Tio",
  "Tia",
  "Outro",
] as const;
const positionOptions = [
  "indefinido",
  "levantador",
  "oposto",
  "ponteiro",
  "central",
  "libero",
] as const;
type DropKey = "guardian" | "primary" | "secondary" | null;
type CreateDropKey =
  "createGuardian" | "createPrimary" | "createSecondary" | null;
type Layout = { x: number; y: number; width: number; height: number };
type StudentSectionKey =
  | "studentData"
  | "academic"
  | "sportProfile"
  | "documents"
  | "health"
  | "guardian"
  | "links"
  | null;
type CreateSectionKey =
  | "studentData"
  | "academic"
  | "sportProfile"
  | "health"
  | "documents"
  | "guardian"
  | "links"
  | null;
type ScreenTab = "alunos" | "cadastro";

type DuplicateReviewTarget = {
  group: PossibleDuplicateStudentGroup;
  student: Student;
};
type CreateStudentValidationField = "name" | "birthDate" | "ra";
type EditStudentValidationField = "name" | "birthDate" | "ra" | "classes";

const inputStyle = (colors: ReturnType<typeof useAppTheme>["colors"]) => ({
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: 12,
  backgroundColor: colors.inputBg,
  color: colors.inputText,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: 13,
});

const formatBr = (iso: string) => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

const formatBrInput = (value: string) => {
  const d = value.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

const brToIso = (value: string) => {
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(year, month - 1, day);
  if (
    Number.isNaN(date.getTime()) ||
    date.getDate() !== day ||
    date.getMonth() !== month - 1 ||
    date.getFullYear() !== year
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const formatPhoneBrWithCountry = (value: string) => {
  const rawDigits = value.replace(/\D/g, "");
  const digits = rawDigits.startsWith("55")
    ? rawDigits.slice(2, 15)
    : rawDigits.slice(0, 13);
  const ddd = digits.slice(0, 2);
  const number = digits.slice(2, 11);

  let masked = "+55";
  if (ddd.length > 0) masked += ` (${ddd}`;
  if (ddd.length === 2) masked += ")";
  if (number.length > 0) masked += ` ${number.slice(0, 1)}`;
  if (number.length > 1) masked += ` ${number.slice(1, 5)}`;
  if (number.length > 5) masked += `-${number.slice(5, 9)}`;
  return masked;
};

const calculateAgeFromIso = (isoDate: string) => {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const hasBirthdayPassed =
    now.getMonth() > d.getMonth() ||
    (now.getMonth() === d.getMonth() && now.getDate() >= d.getDate());
  if (!hasBirthdayPassed) age -= 1;
  return age >= 0 ? age : null;
};

const labelByValue: Record<string, string> = {
  indefinido: "Indefinido",
  levantador: "Levantador",
  oposto: "Oposto",
  ponteiro: "Ponteiro",
  central: "Central",
  libero: "Líbero",
  ludico: "Lúdico",
  base: "Base",
  rendimento: "Rendimento",
  misto: "Misto",
  visual: "Visual",
  auditivo: "Auditivo",
  cinestesico: "Cinestésico",
};

const isUnsetValue = (value: string) =>
  !value || value === "indefinido" || value === "base" || value === "misto";
const getSelectDisplayValue = (value: string) =>
  isUnsetValue(value) ? "Selecione" : (labelByValue[value] ?? value);
const getOptionLabel = (value: string) => labelByValue[value] ?? value;
const normalizeTextKey = (value: string) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const classGenderLabel: Record<ClassGroup["gender"], string> = {
  masculino: "Masculino",
  feminino: "Feminino",
  misto: "Misto",
};

const formatMoveClassLabel = (cls: ClassGroup) =>
  `${cls.name} • ${cls.unit} • ${classGenderLabel[cls.gender] ?? cls.gender}`;

function applyConfirmedMembership(student: Student, updated?: Student): Student {
  if (!updated || student.id !== updated.id) return student;
  return {
    ...student,
    membershipStatus: updated.membershipStatus,
    inactivatedAt: updated.inactivatedAt,
    inactivatedBy: updated.inactivatedBy,
    inactivationReason: updated.inactivationReason,
  };
}

const matchesClassModality = (
  modalityLabel: string,
  classModality: ClassGroup["modality"] | undefined,
) => {
  return matchesClassModalityText(modalityLabel, classModality);
};

export default function ClassStudentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { activeOrganization, isLoading } = useOrganization();
  const { session, loading } = useAuth();
  const identity = getSessionIdentity();
  if (loading || isLoading) return <ActivityIndicator accessibilityLabel="Carregando turma" />;
  if (!id || !activeOrganization || !session?.user?.id || session.user.id !== identity.userId) {
    return <ListEmptyState title="Turma indisponível" />;
  }
  const scope = JSON.stringify([identity.userId, identity.generation, getReadCacheGeneration(), activeOrganization.id, id]);
  return <ClassStudentsWorkspace key={scope} id={id} organizationId={activeOrganization.id} />;
}

function ClassStudentsWorkspace({ id, organizationId }: { id: string; organizationId: string }) {
  markRender("screen.classStudents.render.main");
  const router = useRouter();
  const navigation = useNavigation();
  const scopedRoutes = useTrainerRouteScope();
  const { colors } = useAppTheme();
  const { confirm } = useConfirmUndo();
  const { confirm: confirmDialog } = useConfirmDialog();
  const { showSaveToast } = useSaveToast();
  const effectiveProfile = useEffectiveProfile();
  const isOnline = useIsOnline();
  const canRevealCpf =
    scopedRoutes.scope === "coord" && effectiveProfile === "admin";
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const rosterTable = windowWidth >= 900;
  const isCompactForm = Platform.OS !== "web" && windowWidth <= 760;
  const stackCreateContactFields = windowWidth <= 760;
  const editModalCardStyle = useModalCardStyle({
    maxHeight: Platform.OS === "web" ? "92%" : "96%",
    maxWidth: isCompactForm ? 700 : 960,
    padding: 16,
    radius: 16,
  });
  const moveModalCardStyle = useModalCardStyle({
    maxHeight: Platform.OS === "web" ? "88%" : "94%",
    maxWidth: 640,
    padding: 16,
    radius: 18,
    gap: 12,
  });
  const inactivationModalCardStyle = useModalCardStyle({
    maxWidth: 520,
    padding: 16,
    radius: 18,
    gap: 12,
  });
  const duplicateReviewModalCardStyle = useModalCardStyle({
    maxWidth: 420,
    padding: 16,
    radius: 16,
    gap: 12,
  });

  const [cls, setCls] = useState<ClassGroup | null>(null);
  const [students, setStudents] = useState<Student[]>([]);

  const [studentPhotoAccessUrls, setStudentPhotoAccessUrls] = useState<
    Record<string, string>
  >({});
  const [photoPreview, setPhotoPreview] = useState<{
    uri: string;
    name: string;
  } | null>(null);
  const [organizationStudents, setOrganizationStudents] = useState<Student[]>(
    [],
  );
  const [organizationClasses, setOrganizationClasses] = useState<ClassGroup[]>(
    [],
  );
  const [athleteIntakes, setAthleteIntakes] = useState<AthleteIntake[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [screenTab, setScreenTab] = useState<ScreenTab>("alunos");
  const rosterFilters = useClassRosterFilters({ classId: id, organizationId, students, enabled: Boolean(cls && !loading && !loadError) });
  const { matches: matchesRosterFilters } = rosterFilters;
  const showFrequency = rosterFilters.applied.frequency !== "all";
  const [createExitTarget, setCreateExitTarget] = useState<
    "back" | "alunos" | null
  >(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const editingStudentId = editingStudent?.id;
  const [reactivating, setReactivating] = useState(false);
  const reactivationRequest = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { reactivationRequest.current = null; }, [editingStudentId]);
  const editingFrequency = editingStudent && showFrequency ? rosterFilters.frequencyFor(editingStudent.id) : null;
  const [saving, setSaving] = useState(false);
  const [studentInviteBusyId, setStudentInviteBusyId] = useState<string | null>(
    null,
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectionModeEnabled, setSelectionModeEnabled] = useState(false);
  const [showSelectionActionsMenu, setShowSelectionActionsMenu] =
    useState(false);
  const [selectionActionsLayout, setSelectionActionsLayout] =
    useState<Layout | null>(null);
  const [reviewedDuplicateSignatures, setReviewedDuplicateSignatures] =
    useState<Set<string>>(() => new Set());
  const [duplicateReviewsLoaded, setDuplicateReviewsLoaded] = useState(false);
  const [duplicateReviewTarget, setDuplicateReviewTarget] =
    useState<DuplicateReviewTarget | null>(null);
  const duplicateEditorHandoff = useRef(false);
  const [dropKey, setDropKey] = useState<DropKey>(null);
  const [showPositionPicker, setShowPositionPicker] = useState(false);
  const [showGuardianRelationPicker, setShowGuardianRelationPicker] =
    useState(false);
  const [showEditCloseConfirm, setShowEditCloseConfirm] = useState(false);
  const [showCreateCloseConfirm, setShowCreateCloseConfirm] = useState(false);
  const [openSection, setOpenSection] =
    useState<StudentSectionKey>("studentData");
  const [openCreateSection, setOpenCreateSection] =
    useState<CreateSectionKey>("studentData");
  const [createDropKey, setCreateDropKey] = useState<CreateDropKey>(null);
  const [showMoveClassModal, setShowMoveClassModal] = useState(false);
  const [moveClasses, setMoveClasses] = useState<ClassGroup[]>([]);
  const [moveClassesLoading, setMoveClassesLoading] = useState(false);
  const [moveClassSearch, setMoveClassSearch] = useState("");
  const [moveClassError, setMoveClassError] = useState("");
  const [selectedMoveClassId, setSelectedMoveClassId] = useState("");
  const [inactivationTargets, setInactivationTargets] = useState<Student[]>([]);
  const [inactivationReason, setInactivationReason] = useState("");
  const [inactivationError, setInactivationError] = useState("");
  const [inactivationSaving, setInactivationSaving] = useState(false);
  const [editUnitFilters, setEditUnitFilters] = useState<string[]>([]);
  const [editClassIds, setEditClassIds] = useState<string[]>([]);
  const [initialEditClassIds, setInitialEditClassIds] = useState<string[]>([]);
  const [showEditUnitPicker, setShowEditUnitPicker] = useState(false);
  const [showEditClassPicker, setShowEditClassPicker] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthIso, setBirthIso] = useState("");
  const [birthText, setBirthText] = useState("");
  const [age, setAge] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [guardianRelation, setGuardianRelation] = useState("");
  const [collegeCourse, setCollegeCourse] = useState("");
  const [primaryPos, setPrimaryPos] = useState("");
  const [secondaryPos, setSecondaryPos] = useState("");
  const [objective, setObjective] = useState("");
  const [learningStyle, setLearningStyle] =
    useState<Student["learningStyle"]>("misto");
  const [healthIssue, setHealthIssue] = useState(false);
  const [healthIssueNotes, setHealthIssueNotes] = useState("");
  const [medicationUse, setMedicationUse] = useState(false);
  const [medicationNotes, setMedicationNotes] = useState("");
  const [healthObs, setHealthObs] = useState("");
  const [cpfDisplay, setCpfDisplay] = useState("");
  const [cpfMaskedOriginal, setCpfMaskedOriginal] = useState("");
  const [cpfRevealedValue, setCpfRevealedValue] = useState<string | null>(null);
  const [isCpfVisible, setIsCpfVisible] = useState(false);
  const [cpfRevealUnavailable, setCpfRevealUnavailable] = useState(false);
  const [cpfWasEdited, setCpfWasEdited] = useState(false);
  const [rgDocument, setRgDocument] = useState("");
  const [ra, setRa] = useState("");
  const [documentsError, setDocumentsError] = useState<{
    ra?: string;
    cpf?: string;
    rg?: string;
  }>({});
  const [revealCpfBusy, setRevealCpfBusy] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [createBirthText, setCreateBirthText] = useState("");
  const [createGuardianName, setCreateGuardianName] = useState("");
  const [createGuardianPhone, setCreateGuardianPhone] = useState("");
  const [createGuardianRelation, setCreateGuardianRelation] = useState("");
  const [createRa, setCreateRa] = useState("");
  const [createPositionPrimary, setCreatePositionPrimary] =
    useState<Student["positionPrimary"]>("indefinido");
  const [createPositionSecondary, setCreatePositionSecondary] =
    useState<Student["positionSecondary"]>("indefinido");
  const [createCollegeCourse, setCreateCollegeCourse] = useState("");
  const [createHealthIssue, setCreateHealthIssue] = useState(false);
  const [createHealthIssueNotes, setCreateHealthIssueNotes] = useState("");
  const [createMedicationUse, setCreateMedicationUse] = useState(false);
  const [createMedicationNotes, setCreateMedicationNotes] = useState("");
  const [createHealthObs, setCreateHealthObs] = useState("");
  const [createCpf, setCreateCpf] = useState("");
  const [createRg, setCreateRg] = useState("");
  const [createPhotoUrl, setCreatePhotoUrl] = useState<string | null>(null);
  const [createPhotoMimeType, setCreatePhotoMimeType] = useState<string | null>(
    null,
  );
  const [cameraCaptureTarget, setCameraCaptureTarget] = useState<
    "create" | "edit" | null
  >(null);
  const [createError, setCreateError] = useState("");
  const {
    issue: createValidationIssue,
    showValidationError: showCreateValidationError,
    clearValidationError: clearCreateValidationError,
  } = useFormValidationFeedback<CreateStudentValidationField>();
  const {
    issue: editValidationIssue,
    showValidationError: showEditValidationError,
    clearValidationError: clearEditValidationError,
  } = useFormValidationFeedback<EditStudentValidationField>();
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [duplicateNameConfirmed, setDuplicateNameConfirmed] = useState(false);
  const [selectedExistingStudent, setSelectedExistingStudent] =
    useState<ExistingStudentOption | null>(null);
  const [editSnapshot, setEditSnapshot] = useState<{
    name: string;
    phone: string;
    email: string;
    birthIso: string;
    birthText: string;
    age: string;
    guardianName: string;
    guardianPhone: string;
    guardianRelation: string;
    collegeCourse: string;
    primaryPos: string;
    secondaryPos: string;
    objective: string;
    learningStyle: Student["learningStyle"];
    healthIssue: boolean;
    healthIssueNotes: string;
    medicationUse: boolean;
    medicationNotes: string;
    healthObs: string;
    cpfDisplay: string;
    rgDocument: string;
    ra: string;
    photoUrl: string;
  } | null>(null);

  const containerRef = useRef<View>(null);
  const selectionActionsAnchorRef = useRef<View>(null);
  const createNameInputRef = useRef<TextInput | null>(null);
  const createBirthDateInputRef = useRef<TextInput | null>(null);
  const createRaInputRef = useRef<TextInput | null>(null);
  const editNameInputRef = useRef<TextInput | null>(null);
  const editBirthDateInputRef = useRef<TextInput | null>(null);
  const editRaInputRef = useRef<TextInput | null>(null);
  const guardianRef = useRef<View>(null);
  const primaryRef = useRef<View>(null);
  const secondaryRef = useRef<View>(null);
  const [container, setContainer] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [layouts, setLayouts] = useState<
    Record<Exclude<DropKey, null>, Layout | null>
  >({
    guardian: null,
    primary: null,
    secondary: null,
  });

  const { animatedStyle: dropdownAnimatedStyle, isVisible: dropdownVisible } =
    useCollapsibleAnimation(dropKey !== null);
  const accordionAnimOptions = useMemo(
    () => ({ durationIn: 160, durationOut: 120, translateY: -3 }),
    [],
  );
  const positionPickerAnim = useCollapsibleAnimation(
    showPositionPicker,
    accordionAnimOptions,
  );
  const guardianRelationPickerAnim = useCollapsibleAnimation(
    showGuardianRelationPicker,
    accordionAnimOptions,
  );
  const editUnitPickerAnim = useCollapsibleAnimation(
    showEditUnitPicker,
    accordionAnimOptions,
  );
  const editClassPickerAnim = useCollapsibleAnimation(
    showEditClassPicker,
    accordionAnimOptions,
  );
  const studentDataAnim = useCollapsibleAnimation(
    openSection === "studentData",
    accordionAnimOptions,
  );
  const academicAnim = useCollapsibleAnimation(
    openSection === "academic",
    accordionAnimOptions,
  );
  const sportAnim = useCollapsibleAnimation(
    openSection === "sportProfile",
    accordionAnimOptions,
  );
  const documentsAnim = useCollapsibleAnimation(
    openSection === "documents",
    accordionAnimOptions,
  );
  const healthAnim = useCollapsibleAnimation(
    openSection === "health",
    accordionAnimOptions,
  );
  const guardianAnim = useCollapsibleAnimation(
    openSection === "guardian",
    accordionAnimOptions,
  );
  const linksAnim = useCollapsibleAnimation(
    openSection === "links",
    accordionAnimOptions,
  );
  const createStudentDataAnim = useCollapsibleAnimation(
    openCreateSection === "studentData",
    accordionAnimOptions,
  );
  const createAcademicAnim = useCollapsibleAnimation(
    openCreateSection === "academic",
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
  const createDocumentsAnim = useCollapsibleAnimation(
    openCreateSection === "documents",
    accordionAnimOptions,
  );
  const createGuardianAnim = useCollapsibleAnimation(
    openCreateSection === "guardian",
    accordionAnimOptions,
  );
  const createLinksAnim = useCollapsibleAnimation(
    openCreateSection === "links",
    accordionAnimOptions,
  );

  const rowStyle = useMemo(
    () => ({
      flexDirection: isCompactForm ? ("column" as const) : ("row" as const),
      alignItems: "flex-start" as const,
      gap: 12,
    }),
    [isCompactForm],
  );

  const runSectionLayoutAnimation = useCallback(() => {
    // LayoutAnimation may be unavailable/unstable on web; keep section toggle functional.
    if (Platform.OS === "web") return;
    try {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    } catch {
      // Ignore animation failures and still toggle section state.
    }
  }, []);

  const toggleSection = useCallback(
    (section: Exclude<StudentSectionKey, null>) => {
      runSectionLayoutAnimation();
      setOpenSection((prev) => (prev === section ? null : section));
    },
    [runSectionLayoutAnimation],
  );
  const toggleCreateSection = useCallback(
    (section: Exclude<CreateSectionKey, null>) => {
      runSectionLayoutAnimation();
      setOpenCreateSection((prev) => (prev === section ? null : section));
    },
    [runSectionLayoutAnimation],
  );

  const colStyle = useMemo(
    () => ({
      flex: 1,
      minWidth: 0,
      gap: 4,
    }),
    [],
  );

  const selectFieldStyle = useMemo(
    () => ({
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.inputBg,
      minHeight: 40,
      paddingHorizontal: 12,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "space-between" as const,
    }),
    [colors.border, colors.inputBg],
  );

  const linksContentStyle = useMemo(() => ({ gap: 10, padding: 12 }), []);
  const linksLabelStyle = useMemo(
    () => ({ color: colors.muted, fontSize: 11 }),
    [colors.muted],
  );
  const linksValueStyle = useMemo(
    () => ({ color: colors.text, fontSize: 13, fontWeight: "700" as const }),
    [colors.text],
  );
  const linksTagsStyle = useMemo(
    () => ({
      flexDirection: "row" as const,
      flexWrap: "wrap" as const,
      gap: 8,
    }),
    [],
  );
  const linksTagStyle = useMemo(
    () => ({
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
      backgroundColor: colors.secondaryBg,
      borderWidth: 1,
      borderColor: colors.border,
    }),
    [colors.border, colors.secondaryBg],
  );
  const linksTagTextStyle = useMemo(
    () => ({ color: colors.text, fontSize: 11, fontWeight: "600" as const }),
    [colors.text],
  );
  const editUnitChevronStyle = useMemo(
    () => ({ transform: [{ rotate: showEditUnitPicker ? "180deg" : "0deg" }] }),
    [showEditUnitPicker],
  );

  const load = useCallback(
    async (alive?: { current: boolean }) => {
      if (!id || !organizationId) return;
      const isAlive = () => !alive || alive.current;
      setLoading(true);
      setLoadError("");
      try {
        const [classData, list] = await Promise.all([
          getClassById(id, { organizationId }),
          getStudentsByClass(id, { organizationId, includeInactive: true }),
        ]);
        if (!isAlive()) return;
        if (!classData || classData.organizationId !== organizationId) throw new Error("Turma indisponível.");
        setCls(classData);
        setStudents(list.slice().sort((a, b) => a.name.localeCompare(b.name)));
        setOrganizationStudents(list);
        setOrganizationClasses(classData ? [classData] : []);
        if (classData?.organizationId) {
          void Promise.all([
            getStudents({ organizationId: classData.organizationId }),
            getClasses({ organizationId: classData.organizationId }),
          ])
            .then(([organizationStudentRows, organizationClassRows]) => {
              if (!isAlive()) return;
              setOrganizationStudents(
                organizationStudentRows
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
              );
              setOrganizationClasses(organizationClassRows);
            })
            .catch((error) => {
              if (!isAlive()) return;
              console.warn("Existing students autocomplete load failed", error);
            });
        }
        void (async () => {
          try {
            const intakes = await measureAsync(
              "screen.classStudents.load.intakes",
              () => getAthleteIntakesByClass(id),
              { screen: "classStudents", classId: id },
            );
            if (!isAlive()) return;
            setAthleteIntakes(intakes);
          } catch {
            if (!isAlive()) return;
            setAthleteIntakes([]);
          }
        })();
      } catch (error) {
        if (!isAlive()) return;
        const message =
          error instanceof Error
            ? error.message
            : "Falha ao carregar alunos da turma.";
        if (message.toLowerCase().includes("missing auth token")) {
          setLoadError(
            "Sessão expirada. Faça login novamente para acessar os alunos da turma.",
          );
          return;
        }
        setLoadError(message);
      } finally {
        if (isAlive()) setLoading(false);
      }
    },
    [id, organizationId],
  );

  useEffect(() => {
    if ((!showMoveClassModal && !editingStudent) || !cls?.organizationId)
      return;
    let cancelled = false;

    const loadMoveClasses = async () => {
      setMoveClassesLoading(true);
      setMoveClassError("");
      try {
        const classRows = await getClasses({
          organizationId: cls.organizationId,
        });
        if (cancelled) return;
        setMoveClasses(classRows);
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error
            ? error.message
            : "Não foi possível carregar as turmas.";
        setMoveClassError(message);
      } finally {
        if (!cancelled) {
          setMoveClassesLoading(false);
        }
      }
    };

    void loadMoveClasses();

    return () => {
      cancelled = true;
    };
  }, [cls?.organizationId, editingStudent, showMoveClassModal]);

  useEffect(() => {
    if (!editingStudentId || !cls?.organizationId) return;
    let cancelled = false;
    void getStudentClassIds(editingStudentId, {
      organizationId: cls.organizationId,
    })
      .then((classIds) => {
        if (cancelled) return;
        const resolved = classIds.length ? classIds : [cls.id];
        setEditClassIds(resolved);
        setInitialEditClassIds(resolved);
      })
      .catch((error) => {
        if (!cancelled) console.warn("Student enrollments load failed", error);
      });
    return () => {
      cancelled = true;
    };
  }, [cls?.id, cls?.organizationId, editingStudentId]);

  const intakeByStudentId = useMemo(() => {
    const byStudent = new Map<string, AthleteIntake>();
    for (const intake of athleteIntakes) {
      const targetStudentId = intake.studentId?.trim();
      if (!targetStudentId) continue;
      const current = byStudent.get(targetStudentId);
      if (!current || intake.updatedAt > current.updatedAt) {
        byStudent.set(targetStudentId, intake);
      }
    }

    const pending = athleteIntakes.filter((item) => !item.studentId?.trim());
    if (!pending.length || !students.length) return byStudent;

    const { matches } = matchAthleteIntakeToStudents(pending, students);
    const pendingMap = new Map(pending.map((item) => [item.id, item]));
    for (const match of matches) {
      const intake = pendingMap.get(match.intakeId);
      if (!intake) continue;
      const current = byStudent.get(match.studentId);
      if (!current || intake.updatedAt > current.updatedAt) {
        byStudent.set(match.studentId, intake);
      }
    }
    return byStudent;
  }, [athleteIntakes, students]);

  const riskBadgePalette = useMemo(
    () => ({
      apto: {
        bg: colors.successBg,
        text: colors.successText,
        label: "Apto",
      },
      atencao: {
        bg: colors.warningBg,
        text: colors.warningText,
        label: "Atenção",
      },
      revisar: {
        bg: colors.dangerBg,
        text: colors.dangerText,
        label: "Revisar",
      },
    }),
    [
      colors.dangerBg,
      colors.dangerText,
      colors.successBg,
      colors.successText,
      colors.warningBg,
      colors.warningText,
    ],
  );

  useFocusEffect(useCallback(() => {
    const alive = { current: true };
    void load(alive);
    return () => {
      alive.current = false;
    };
  }, [load]));

  useEffect(() => {
    let cancelled = false;
    const studentsWithPhoto = students.filter((student) =>
      Boolean(student.photoUrl),
    );
    void Promise.all(
      studentsWithPhoto.map(async (student) => {
        try {
          const url = await getStudentPhotoAccessUrl(student.photoUrl);
          return url ? ([student.id, url] as const) : null;
        } catch (error) {
          console.warn("Student photo authorization failed", error);
          return null;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setStudentPhotoAccessUrls(
        Object.fromEntries(
          entries.filter((entry): entry is readonly [string, string] =>
            Boolean(entry),
          ),
        ),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [students]);

  const closeDropdown = useCallback(() => setDropKey(null), []);

  const syncLayouts = useCallback(() => {
    const apply = (
      key: Exclude<DropKey, null>,
      ref: React.RefObject<View | null>,
    ) => {
      ref.current?.measureInWindow((x, y, width0, height0) => {
        setLayouts((prev) => ({
          ...prev,
          [key]: { x, y, width: width0, height: height0 },
        }));
      });
    };
    containerRef.current?.measureInWindow((x, y) => setContainer({ x, y }));
    apply("guardian", guardianRef);
    apply("primary", primaryRef);
    apply("secondary", secondaryRef);
  }, []);

  useEffect(() => {
    if (editingStudent) {
      const t = setTimeout(syncLayouts, 0);
      return () => clearTimeout(t);
    }
  }, [editingStudent, syncLayouts]);

  useEffect(() => {
    if (dropKey) syncLayouts();
  }, [dropKey, syncLayouts]);

  const detectedDuplicateGroups = useMemo(
    () => findPossibleDuplicateStudentGroups(students),
    [students],
  );
  const possibleDuplicateGroups = useMemo(
    () =>
      duplicateReviewsLoaded
        ? detectedDuplicateGroups.filter(
            (group) =>
              !reviewedDuplicateSignatures.has(
                buildPossibleDuplicateReviewSignature(group),
              ),
          )
        : [],
    [
      detectedDuplicateGroups,
      duplicateReviewsLoaded,
      reviewedDuplicateSignatures,
    ],
  );
  const duplicateGroupByStudentId = useMemo(() => {
    const byStudentId = new Map<string, PossibleDuplicateStudentGroup>();
    for (const group of possibleDuplicateGroups) {
      for (const studentId of group.studentIds)
        byStudentId.set(studentId, group);
    }
    return byStudentId;
  }, [possibleDuplicateGroups]);

  useEffect(() => {
    if (!id || !cls?.organizationId) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      setDuplicateReviewsLoaded(false);
    });
    void loadReviewedDuplicateSignatures({
      organizationId: cls.organizationId,
      classId: id,
    })
      .then((signatures) => {
        if (!cancelled) setReviewedDuplicateSignatures(signatures);
      })
      .catch(() => {
        if (!cancelled) setReviewedDuplicateSignatures(new Set());
      })
      .finally(() => {
        if (!cancelled) setDuplicateReviewsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [cls?.organizationId, id]);

  useCopilotContext(
    useMemo(
      () => ({
        screen: "class_students",
        title: cls?.name?.trim() || "Alunos da turma",
        subtitle: possibleDuplicateGroups.length
          ? `${possibleDuplicateGroups.length} nome${possibleDuplicateGroups.length === 1 ? "" : "s"} repetido${possibleDuplicateGroups.length === 1 ? "" : "s"} para revisar`
          : cls?.unit?.trim() || "Alunos",
      }),
      [cls?.name, cls?.unit, possibleDuplicateGroups.length],
    ),
  );

  const duplicateCopilotActions = useMemo<CopilotAction[]>(() => {
    const group = possibleDuplicateGroups[0];
    const student = group
      ? (students.find((item) => item.id === group.studentIds[0]) ?? null)
      : null;
    if (!group || !student) return [];
    return [
      {
        id: "review_student_duplicate",
        title: "Revisar nome repetido",
        description: group.displayName,
        run: () => {
          setScreenTab("alunos");
          setDuplicateReviewTarget({ group, student });
          return { message: "Revisão aberta." };
        },
      },
    ];
  }, [possibleDuplicateGroups, students]);
  useCopilotActions(duplicateCopilotActions);

  const rosterReady = !loading && !loadError && (!showFrequency || rosterFilters.frequencyStatus === "ready");
  const filtered = useMemo(() => {
    if (!rosterReady) return [];
    const t = search.trim().toLowerCase();
    const digits = t.replace(/\D/g, "");
    return students.filter((s) => {
      if (!matchesRosterFilters(s)) return false;
      if (!t) return true;
      const p = String(s.phone ?? "").replace(/\D/g, "");
      const raDigits = String(s.ra ?? "").replace(/\D/g, "");
      return (
        s.name.toLowerCase().includes(t) ||
        String(s.guardianName ?? "")
          .toLowerCase()
          .includes(t) ||
        (digits.length > 0 && (p.includes(digits) || raDigits.includes(digits)))
      );
    });
  }, [search, matchesRosterFilters, students, rosterReady]);

  const pickStudentPhoto = useCallback(async (source: "camera" | "library") => {
    try {
      if (source === "camera") {
        setCameraCaptureTarget("edit");
        return;
      }

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Permissão necessária",
          "Ative a galeria para escolher uma foto.",
        );
        return;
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
        setPhotoChanged(true);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      Alert.alert("Erro", detail);
    }
  }, [setCameraCaptureTarget, setPhotoUrl, setPhotoMimeType, setPhotoChanged]);

  const pickCreatePhoto = useCallback(async (source: "camera" | "library") => {
    try {
      if (source === "camera") {
        setCameraCaptureTarget("create");
        return;
      }

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Permissão necessária",
          "Ative a galeria para escolher uma foto.",
        );
        return;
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
        setCreatePhotoUrl(asset.uri);
        setCreatePhotoMimeType(asset.mimeType ?? null);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      Alert.alert("Erro", detail);
    }
  }, [setCameraCaptureTarget, setCreatePhotoUrl, setCreatePhotoMimeType]);

  const editDetailsScroll = useRef<ScrollView>(null);
  const initialDetailSection = useRef<"links" | "health" | null>(null);
  const scrollToInitialDetail = (section: "links" | "health", y: number) => {
    if (initialDetailSection.current === section) {
      editDetailsScroll.current?.scrollTo({ y, animated: false });
    }
  };
  const openEdit = (s: Student, section?: "links" | "health") => {
    initialDetailSection.current = section ?? null;
    clearEditValidationError();
    setReactivating(false);
    setEditingStudent(s);
    setDropKey(null);
    setShowGuardianRelationPicker(false);
    setShowEditCloseConfirm(false);
    setOpenSection(section ?? "studentData");
    const initialClassId = cls?.id ?? s.classId ?? "";
    setEditUnitFilters(cls?.unit ? [cls.unit] : []);
    setEditClassIds(initialClassId ? [initialClassId] : []);
    setInitialEditClassIds(initialClassId ? [initialClassId] : []);
    setShowEditUnitPicker(false);
    setShowEditClassPicker(false);
    setName(s.name ?? "");
    setPhone(s.phone ?? "");
    setEmail(s.loginEmail ?? "");
    setBirthIso(s.birthDate ?? "");
    setBirthText(s.birthDate ? formatBr(s.birthDate) : "");
    setAge(String(s.age ?? ""));
    setGuardianName(s.guardianName ?? "");
    setGuardianPhone(formatPhoneBrWithCountry(s.guardianPhone ?? ""));
    setGuardianRelation(s.guardianRelation ?? "");
    setCollegeCourse(s.collegeCourse ?? "");
    setPrimaryPos(
      s.positionPrimary && s.positionPrimary !== "indefinido"
        ? s.positionPrimary
        : "",
    );
    setSecondaryPos(
      s.positionSecondary && s.positionSecondary !== "indefinido"
        ? s.positionSecondary
        : "",
    );
    setObjective(
      s.athleteObjective && s.athleteObjective !== "base"
        ? s.athleteObjective
        : "",
    );
    setLearningStyle(s.learningStyle ?? "misto");
    setHealthIssue(Boolean(s.healthIssue));
    setHealthIssueNotes(s.healthIssueNotes ?? "");
    setMedicationUse(Boolean(s.medicationUse));
    setMedicationNotes(s.medicationNotes ?? "");
    setHealthObs(s.healthObservations ?? "");
    setCpfDisplay(s.cpfMasked ?? "");
    setCpfMaskedOriginal(s.cpfMasked ?? "");
    setCpfRevealedValue(null);
    setIsCpfVisible(false);
    setCpfRevealUnavailable(false);
    setCpfWasEdited(false);
    setRgDocument(s.rg ?? "");
    setRa(s.ra ?? "");
    setPhotoUrl(s.photoUrl ?? null);
    setPhotoMimeType(null);
    setPhotoChanged(false);
    setDocumentsError({});
    setEditSnapshot({
      name: s.name ?? "",
      phone: s.phone ?? "",
      email: s.loginEmail ?? "",
      birthIso: s.birthDate ?? "",
      birthText: s.birthDate ? formatBr(s.birthDate) : "",
      age: String(s.age ?? ""),
      guardianName: s.guardianName ?? "",
      guardianPhone: formatPhoneBrWithCountry(s.guardianPhone ?? ""),
      guardianRelation: s.guardianRelation ?? "",
      collegeCourse: s.collegeCourse ?? "",
      primaryPos:
        s.positionPrimary && s.positionPrimary !== "indefinido"
          ? s.positionPrimary
          : "",
      secondaryPos:
        s.positionSecondary && s.positionSecondary !== "indefinido"
          ? s.positionSecondary
          : "",
      objective:
        s.athleteObjective && s.athleteObjective !== "base"
          ? s.athleteObjective
          : "",
      learningStyle: s.learningStyle ?? "misto",
      healthIssue: Boolean(s.healthIssue),
      healthIssueNotes: s.healthIssueNotes ?? "",
      medicationUse: Boolean(s.medicationUse),
      medicationNotes: s.medicationNotes ?? "",
      healthObs: s.healthObservations ?? "",
      cpfDisplay: s.cpfMasked ?? "",
      rgDocument: s.rg ?? "",
      ra: s.ra ?? "",
      photoUrl: s.photoUrl ?? "",
    });
  };

  const generateStudentAppInvite = useCallback(
    async (student: Student) => {
      if (studentInviteBusyId) return;
      setStudentInviteBusyId(student.id);
      try {
        const response = await createStudentInvite(student.id, {
          invitedVia: "link",
          invitedTo: "",
        });
        if (!response.token) {
          throw new Error("Convite inválido.");
        }

        const inviteLink = buildStudentInviteLink(response.token);
        try {
          await Clipboard.setStringAsync(inviteLink);
          showSaveToast({
            message: "Convite do aluno copiado.",
            variant: "success",
          });
        } catch {
          Alert.alert(
            "Convite criado",
            `Não foi possível copiar automaticamente. Compartilhe este link:\n${inviteLink}`,
          );
        }
      } catch (error) {
        Alert.alert("Convite", getStudentInviteActionErrorMessage(error));
      } finally {
        setStudentInviteBusyId(null);
      }
    },
    [showSaveToast, studentInviteBusyId],
  );

  const reviewDuplicateStudent = () => {
    const target = duplicateReviewTarget;
    if (!target) return;
    duplicateEditorHandoff.current = true;
    setDuplicateReviewTarget(null);
    openEdit(target.student);
  };

  const keepDuplicateStudents = async () => {
    const target = duplicateReviewTarget;
    if (!target || !id || !cls?.organizationId) return;
    const signature = buildPossibleDuplicateReviewSignature(target.group);
    setDuplicateReviewTarget(null);
    setReviewedDuplicateSignatures(
      (current) => new Set([...current, signature]),
    );
    try {
      await saveReviewedDuplicateSignature({
        organizationId: cls.organizationId,
        classId: id,
        signature,
      });
    } catch {
      setReviewedDuplicateSignatures((current) => {
        const next = new Set(current);
        next.delete(signature);
        return next;
      });
      showSaveToast({
        message: "Não foi possível guardar a decisão.",
        variant: "warning",
      });
    }
  };

  const isEditDirty = useMemo(() => {
    if (!editingStudent || !editSnapshot) return false;
    return (
      editSnapshot.name !== name ||
      editSnapshot.phone !== phone ||
      editSnapshot.email !== email ||
      editSnapshot.birthIso !== birthIso ||
      editSnapshot.birthText !== birthText ||
      editSnapshot.age !== age ||
      editSnapshot.guardianName !== guardianName ||
      editSnapshot.guardianPhone !== guardianPhone ||
      editSnapshot.guardianRelation !== guardianRelation ||
      editSnapshot.collegeCourse !== collegeCourse ||
      editSnapshot.primaryPos !== primaryPos ||
      editSnapshot.secondaryPos !== secondaryPos ||
      editSnapshot.objective !== objective ||
      editSnapshot.learningStyle !== learningStyle ||
      editSnapshot.healthIssue !== healthIssue ||
      editSnapshot.healthIssueNotes !== healthIssueNotes ||
      editSnapshot.medicationUse !== medicationUse ||
      editSnapshot.medicationNotes !== medicationNotes ||
      editSnapshot.healthObs !== healthObs ||
      (cpfWasEdited && editSnapshot.cpfDisplay !== cpfDisplay) ||
      editSnapshot.rgDocument !== rgDocument ||
      editSnapshot.ra !== ra ||
      [...editClassIds].sort().join("|") !==
        [...initialEditClassIds].sort().join("|") ||
      photoChanged
    );
  }, [
    age,
    birthIso,
    birthText,
    cpfDisplay,
    cpfWasEdited,
    editSnapshot,
    editClassIds,
    initialEditClassIds,
    editingStudent,
    email,
    guardianName,
    guardianPhone,
    guardianRelation,
    collegeCourse,
    healthIssue,
    healthIssueNotes,
    healthObs,
    learningStyle,
    medicationNotes,
    medicationUse,
    name,
    objective,
    phone,
    primaryPos,
    photoChanged,
    rgDocument,
    ra,
    secondaryPos,
  ]);

  const closeEditModal = useCallback(() => {
    setDropKey(null);
    setShowEditCloseConfirm(false);
    setReactivating(false);
    setEditingStudent(null);
    setEditSnapshot(null);
    setPhotoUrl(null);
    setPhotoMimeType(null);
    setPhotoChanged(false);
    clearEditValidationError();
  }, [clearEditValidationError, setShowEditCloseConfirm, setPhotoUrl, setPhotoMimeType, setPhotoChanged]);

  const requestCloseEditModal = useCallback(() => {
    if (reactivationRequest.current) return;
    if (isEditDirty) {
      setShowEditCloseConfirm(true);
      return;
    }
    closeEditModal();
  }, [closeEditModal, isEditDirty, setShowEditCloseConfirm]);

  const resetCreateForm = useCallback(() => {
    setCreateName("");
    setCreateEmail("");
    setCreatePhone("");
    setCreateBirthText("");
    setCreateGuardianName("");
    setCreateGuardianPhone("");
    setCreateGuardianRelation("");
    setCreateRa("");
    setCreatePositionPrimary("indefinido");
    setCreatePositionSecondary("indefinido");
    setCreateCollegeCourse("");
    setCreateHealthIssue(false);
    setCreateHealthIssueNotes("");
    setCreateMedicationUse(false);
    setCreateMedicationNotes("");
    setCreateHealthObs("");
    setCreateCpf("");
    setCreateRg("");
    setCreatePhotoUrl(null);
    setCreatePhotoMimeType(null);
    setCreateError("");
    clearCreateValidationError();
    setDuplicateNameConfirmed(false);
    setSelectedExistingStudent(null);
    setOpenCreateSection("studentData");
    setCreateDropKey(null);
  }, [clearCreateValidationError, setCreatePhotoUrl, setCreatePhotoMimeType]);

  const createFormDirty = useMemo(() => {
    const hasTextChanges = [
      createName,
      createEmail,
      createPhone,
      createBirthText,
      createGuardianName,
      createGuardianPhone,
      createGuardianRelation,
      createRa,
      createCollegeCourse,
      createHealthIssueNotes,
      createMedicationNotes,
      createHealthObs,
      createCpf,
      createRg,
    ].some((value) => value.trim().length > 0);

    return (
      hasTextChanges ||
      createPositionPrimary !== "indefinido" ||
      createPositionSecondary !== "indefinido" ||
      createHealthIssue ||
      createMedicationUse ||
      Boolean(createPhotoUrl)
    );
  }, [
    createBirthText,
    createCollegeCourse,
    createCpf,
    createEmail,
    createGuardianName,
    createGuardianPhone,
    createGuardianRelation,
    createHealthIssue,
    createHealthIssueNotes,
    createHealthObs,
    createMedicationNotes,
    createMedicationUse,
    createName,
    createPhone,
    createPositionPrimary,
    createPositionSecondary,
    createPhotoUrl,
    createRa,
    createRg,
  ]);

  const requestDiscardCreateForm = useCallback(
    (target: "back" | "alunos") => {
      if (!createFormDirty) {
        resetCreateForm();
        if (target === "back") {
          navigateBackOrReplace({
            router,
            fallback: id ? { pathname: "/class/[id]", params: { id } } : "/",
          });
          return;
        }
        setScreenTab("alunos");
        return;
      }
      setCreateExitTarget(target);
      setShowCreateCloseConfirm(true);
    },
    [createFormDirty, id, resetCreateForm, router],
  );

  const closeCreateDiscardConfirm = useCallback(() => {
    setShowCreateCloseConfirm(false);
    setCreateExitTarget(null);
  }, []);

  const confirmCreateDiscard = useCallback(() => {
    const target = createExitTarget;
    setShowCreateCloseConfirm(false);
    setCreateExitTarget(null);
    resetCreateForm();
    if (target === "back") {
      navigateBackOrReplace({
        router,
        fallback: id ? { pathname: "/class/[id]", params: { id } } : "/",
      });
      return;
    }
    if (target === "alunos") {
      setScreenTab("alunos");
    }
  }, [createExitTarget, id, resetCreateForm, router]);

  const handleScreenTabChange = useCallback(
    (nextTab: ScreenTab) => {
      if (nextTab === screenTab) return;
      if (screenTab === "cadastro" && nextTab === "alunos") {
        requestDiscardCreateForm("alunos");
        return;
      }
      if (nextTab !== "alunos") {
        setSelectionModeEnabled(false);
        setSelectedStudentIds([]);
      }
      setScreenTab(nextTab);
    },
    [requestDiscardCreateForm, screenTab],
  );

  const handleBackPress = useCallback(() => {
    if (selectionModeEnabled) {
      setSelectionModeEnabled(false);
      setSelectedStudentIds([]);
      return;
    }
    if (screenTab === "cadastro") {
      requestDiscardCreateForm("back");
      return;
    }
    navigateBackOrReplace({
      router,
      fallback: id ? { pathname: "/class/[id]", params: { id } } : "/",
    });
  }, [id, requestDiscardCreateForm, router, screenTab, selectionModeEnabled]);

  const canSubmitCreateStudent =
    (Boolean(selectedExistingStudent) || createFormDirty) && !creatingStudent;

  const currentClassStudentIds = useMemo(
    () => students.map((student) => student.id),
    [students],
  );

  const handleCreateNameChange = useCallback((nextValue: string) => {
    setCreateName(nextValue);
    setDuplicateNameConfirmed(false);
    setSelectedExistingStudent(null);
    setCreateError("");
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (screenTab !== "cadastro") return false;
        handleBackPress();
        return true;
      },
    );
    return () => subscription.remove();
  }, [handleBackPress, screenTab]);

  const reportCreateValidation = useCallback(
    (field: CreateStudentValidationField, message: string) => {
      setCreateError("");
      showCreateValidationError(field, message);
      setOpenCreateSection(field === "ra" ? "academic" : "studentData");
      const targetRef =
        field === "name"
          ? createNameInputRef
          : field === "birthDate"
            ? createBirthDateInputRef
            : createRaInputRef;
      setTimeout(() => targetRef.current?.focus(), 180);
    },
    [showCreateValidationError],
  );

  const reportEditValidation = useCallback(
    (field: EditStudentValidationField, message: string) => {
      showEditValidationError(field, message);
      setOpenSection(
        field === "ra"
          ? "academic"
          : field === "classes"
            ? "links"
            : "studentData",
      );
      const targetRef =
        field === "name"
          ? editNameInputRef
          : field === "birthDate"
            ? editBirthDateInputRef
            : field === "ra"
              ? editRaInputRef
              : null;
      if (targetRef) setTimeout(() => targetRef.current?.focus(), 180);
    },
    [showEditValidationError],
  );

  const createStudent = useCallback(async () => {
    if (!id) return;
    const cleanName = createName.trim();
    if (!cleanName) {
      reportCreateValidation("name", "Informe o nome do aluno.");
      return;
    }
    clearCreateValidationError("name");
    const sameNameStudents = findStudentsWithSameNormalizedName(
      students,
      cleanName,
    );
    if (sameNameStudents.length && !duplicateNameConfirmed) {
      setDuplicateNameConfirmed(true);
      setCreateError("Já existe aluno com esse nome. Manter mesmo assim?");
      return;
    }
    const birthTextValue = createBirthText.trim();
    const parsedBirthIso = birthTextValue ? brToIso(birthTextValue) : null;
    if (birthTextValue && !parsedBirthIso) {
      reportCreateValidation("birthDate", "Confira a data de nascimento.");
      return;
    }
    const birthIso = parsedBirthIso ?? "";
    clearCreateValidationError("birthDate");
    const ageResolved = birthIso ? calculateAgeFromIso(birthIso) : 0;
    if (birthIso && ageResolved === null) {
      reportCreateValidation("birthDate", "Confira a data de nascimento.");
      return;
    }
    const raValidation = validateStudentRa(createRa);
    if (raValidation) {
      reportCreateValidation("ra", raValidation);
      return;
    }
    clearCreateValidationError();

    const missingImportantFields = getMissingClassRosterFields({
      name: createName,
      birthDate: birthIso,
      phone: createPhone,
      cpfMasked: createCpf,
      rg: createRg,
    });
    if (missingImportantFields.length) {
      const confirmed = await confirmDialog({
        title: "Salvar cadastro incompleto?",
        message: buildIncompleteStudentConfirmationMessage(
          missingImportantFields,
        ),
        confirmLabel: "Salvar mesmo assim",
        cancelLabel: "Revisar cadastro",
        tone: "default",
        onConfirm: () => undefined,
      });
      if (!confirmed) return;
    }

    setCreatingStudent(true);
    setCreateError("");

    if (!isOnline) {
      setCreateError("Conecte-se à internet para cadastrar um aluno.");
      setCreatingStudent(false);
      return;
    }
    try {
      const existingLink = await linkExistingStudentByIdentity({
        classId: id,
        organizationId: cls?.organizationId ?? null,
        modality: cls?.modality ?? null,
        ra: createRa,
        email: createEmail,
      });

      if (
        existingLink.status === "linked" ||
        existingLink.status === "already-linked"
      ) {
        const actionLabel =
          existingLink.status === "linked"
            ? "vinculado"
            : "já estava vinculado";
        Alert.alert(
          "Aluno existente encontrado",
          `${existingLink.student?.name ?? "Aluno"} ${actionLabel} a esta turma.`,
          [
            {
              text: "OK",
              onPress: () => setScreenTab("alunos"),
            },
          ],
        );
        resetCreateForm();
        await load();
        return;
      }

      const nowIso = new Date().toISOString();
      const studentId = `s_${Date.now()}`;
      await saveStudent({
        id: studentId,
        name: cleanName,
        organizationId: cls?.organizationId ?? "",
        classId: id,
        age: ageResolved ?? 0,
        phone: createPhone.trim(),
        loginEmail: createEmail.trim(),
        guardianName: createGuardianName.trim(),
        guardianPhone: createGuardianPhone.trim(),
        guardianRelation: createGuardianRelation.trim(),
        birthDate: birthIso,
        ra: normalizeRaDigits(createRa) || null,
        cpfMasked: createCpf.trim() || null,
        rg: createRg.trim() || null,
        collegeCourse: createCollegeCourse.trim() || null,
        healthIssue: createHealthIssue,
        healthIssueNotes: createHealthIssue
          ? createHealthIssueNotes.trim()
          : "",
        medicationUse: createMedicationUse,
        medicationNotes: createMedicationUse
          ? createMedicationNotes.trim()
          : "",
        healthObservations: createHealthObs.trim(),
        positionPrimary: createPositionPrimary,
        positionSecondary: createPositionSecondary,
        athleteObjective: "base",
        learningStyle: "misto",
        membershipStatus: "active",
        financialStatus: "unknown",
        inactivatedAt: null,
        createdAt: nowIso,
      });
      if (createPhotoUrl && cls?.organizationId) {
        const uploadedUrl = await uploadStudentPhoto({
          organizationId: cls.organizationId,
          studentId,
          uri: createPhotoUrl,
          contentType: createPhotoMimeType,
        });
        await updateStudentPhoto(studentId, uploadedUrl);
      }
      resetCreateForm();
      await load();
      showSaveToast({
        message: missingImportantFields.length
          ? `${cleanName} foi cadastrado com informações pendentes.`
          : `${cleanName} foi adicionado à turma com sucesso.`,
        variant: missingImportantFields.length ? "warning" : "success",
        actionLabel: "Ver alunos",
        onAction: () => setScreenTab("alunos"),
      });
    } catch (error) {
      const detail =
        error instanceof Error
          ? error.message
          : "Não foi possível cadastrar o aluno.";
      setCreateError(detail);
    } finally {
      setCreatingStudent(false);
    }
  }, [
    cls,
    createBirthText,
    createCpf,
    createEmail,
    createGuardianName,
    createGuardianPhone,
    createGuardianRelation,
    createHealthIssue,
    createHealthIssueNotes,
    createHealthObs,
    createMedicationNotes,
    createMedicationUse,
    createName,
    createPhone,
    createPositionPrimary,
    createPositionSecondary,
    createRa,
    createRg,
    createCollegeCourse,
    createPhotoMimeType,
    createPhotoUrl,
    duplicateNameConfirmed,
    clearCreateValidationError,
    confirmDialog,
    id,
    isOnline,
    load,
    reportCreateValidation,
    resetCreateForm,
    showSaveToast,
    students,
  ]);

  const performSave = async () => {
    if (!editingStudent || !isEditDirty) return;
    if (!name.trim()) {
      reportEditValidation("name", "Informe o nome do aluno.");
      return;
    }
    clearEditValidationError("name");
    const parsed = brToIso(birthText.trim());
    if (!parsed) {
      reportEditValidation(
        "birthDate",
        birthText.trim()
          ? "Confira a data de nascimento."
          : "Informe a data de nascimento.",
      );
      return;
    }
    clearEditValidationError("birthDate");
    setDocumentsError({});
    const raValidation = validateStudentRa(ra);
    if (raValidation) {
      setDocumentsError((prev) => ({ ...prev, ra: raValidation }));
      reportEditValidation("ra", raValidation);
      return;
    }
    clearEditValidationError();
    setSaving(true);
    try {
      let resolvedPhotoUrl = editingStudent.photoUrl ?? undefined;
      if (photoChanged && photoUrl && cls?.organizationId) {
        setPhotoSaving(true);
        resolvedPhotoUrl = await uploadStudentPhoto({
          organizationId: cls.organizationId,
          studentId: editingStudent.id,
          uri: photoUrl,
          contentType: photoMimeType,
        });
        await updateStudentPhoto(editingStudent.id, resolvedPhotoUrl);
      }
      await updateStudent({
        ...editingStudent,
        name: name.trim(),
        photoUrl: resolvedPhotoUrl,
        phone: phone.trim(),
        loginEmail: email.trim(),
        birthDate: parsed,
        age:
          Number.isFinite(Number(age)) && Number(age) > 0
            ? Number(age)
            : editingStudent.age,
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        guardianRelation: guardianRelation.trim(),
        collegeCourse: collegeCourse.trim() || null,
        positionPrimary: (primaryPos ||
          "indefinido") as Student["positionPrimary"],
        positionSecondary: (secondaryPos ||
          "indefinido") as Student["positionSecondary"],
        athleteObjective: (objective || "base") as Student["athleteObjective"],
        learningStyle,
        healthIssue,
        healthIssueNotes: healthIssue ? healthIssueNotes.trim() : "",
        medicationUse,
        medicationNotes: medicationUse ? medicationNotes.trim() : "",
        healthObservations: healthObs.trim(),
        ra: normalizeRaDigits(ra) || null,
        cpfMasked: cpfDisplay.trim() || null,
        rg: rgDocument.trim() || null,
      });
      if (cls?.organizationId) {
        await setStudentClassIds(editingStudent.id, editClassIds, {
          organizationId: cls.organizationId,
        });
      }
      closeEditModal();
      await load();
    } finally {
      setPhotoSaving(false);
      setSaving(false);
    }
  };

  const save = () => {
    if (!editingStudent || !isEditDirty || reactivationRequest.current) return;
    if (!editClassIds.length) {
      reportEditValidation("classes", "Selecione pelo menos uma turma.");
      return;
    }
    clearEditValidationError("classes");
    const beforeKey = [...initialEditClassIds].sort().join("|");
    const afterKey = [...editClassIds].sort().join("|");
    if (beforeKey === afterKey) {
      void performSave();
      return;
    }
    const beforeNames = moveClasses
      .filter((item) => initialEditClassIds.includes(item.id))
      .map((item) => item.name);
    const afterNames = moveClasses
      .filter((item) => editClassIds.includes(item.id))
      .map((item) => item.name);
    confirm({
      title: "Alterar turmas do aluno?",
      message: `Antes: ${beforeNames.join(", ") || "sem turma"}. Depois: ${afterNames.join(", ")}.`,
      confirmLabel: "Confirmar alteração",
      cancelLabel: "Cancelar",
      undoLabel: "Desfazer",
      undoMessage: "Alteração de turmas pendente. Desfazer?",
      onOptimistic: () => undefined,
      onConfirm: async () => {
        await performSave();
      },
      onUndo: () => {
        setEditClassIds(initialEditClassIds);
      },
    });
  };

  const revealCpf = async () => {
    if (!editingStudent || !canRevealCpf) return;
    if (cpfRevealUnavailable) return;
    setDocumentsError((prev) => ({ ...prev, cpf: undefined }));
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
      const cpf = await revealStudentCpf(editingStudent.id, {
        reason: "edicao_aluno_turma",
        legalBasis: "consentimento_app",
      });
      setCpfRevealedValue(cpf);
      setCpfDisplay(cpf);
      setIsCpfVisible(true);
    } catch (error) {
      const detail =
        error instanceof Error
          ? error.message
          : "Não foi possível revelar o CPF.";
      if (detail.toLowerCase().includes("indisponivel")) {
        setCpfRevealUnavailable(true);
      }
      setDocumentsError((prev) => ({ ...prev, cpf: detail }));
      Alert.alert("CPF", detail);
    } finally {
      setRevealCpfBusy(false);
    }
  };

  const reactivateEditingStudent = async () => {
    if (!editingStudent || editingStudent.membershipStatus !== "inactive" ||
        editingStudent.organizationId !== organizationId || cls?.organizationId !== organizationId ||
        saving || photoSaving || reactivationRequest.current) return;
    const request = Symbol();
    const identity = getSessionIdentity();
    const generation = getReadCacheGeneration();
    const isCurrent = () => reactivationRequest.current === request &&
      navigation.isFocused() && isSessionIdentityCurrent(identity) && getReadCacheGeneration() === generation;
    reactivationRequest.current = request;
    setReactivating(true);
    try {
      const confirmed = await confirmDialog({
        title: "Reativar aluno?",
        message: "O aluno voltará a aparecer nas chamadas das turmas vinculadas.",
        confirmLabel: "Reativar",
        cancelLabel: "Cancelar",
        onConfirm: () => undefined,
      });
      if (!confirmed || !isCurrent()) return;
      const updated = await updateStudentOperationalStatus(
        editingStudent.id, { membershipStatus: "active" }, { organizationId },
      );
      if (!isCurrent()) return;
      const replaceStudent = (student: Student) => applyConfirmedMembership(student, updated);
      setStudents((current) => current.map(replaceStudent));
      setOrganizationStudents((current) => current.map(replaceStudent));
      setEditingStudent(replaceStudent(editingStudent));
      showSaveToast({ message: "Aluno reativado.", variant: "success" });
    } catch {
      if (isCurrent()) showSaveToast({ message: "Não foi possível reativar o aluno. Atualize a lista e tente novamente.", variant: "error" });
    } finally {
      if (reactivationRequest.current === request) {
        reactivationRequest.current = null;
        setReactivating(false);
      }
    }
  };

  const closeInactivationModal = useCallback(() => {
    if (inactivationSaving) return;
    setInactivationTargets([]);
    setInactivationReason("");
    setInactivationError("");
  }, [inactivationSaving, setInactivationReason, setInactivationError]);

  const requestStudentInactivation = useCallback((targets: Student[]) => {
    const activeTargets = targets.filter(
      (student) => student.membershipStatus !== "inactive",
    );
    if (!activeTargets.length) return;
    setInactivationTargets(activeTargets);
    setInactivationReason("");
    setInactivationError("");
  }, [setInactivationReason, setInactivationError]);

  const confirmStudentInactivation = async () => {
    if (inactivationSaving || !inactivationTargets.length) return;
    if (selectRosterActionTargets(filtered, inactivationTargets.map(student => student.id)).length !== inactivationTargets.length) {
      setInactivationError("A lista mudou. Feche e selecione os alunos novamente.");
      return;
    }
    const reason = inactivationReason.trim();
    if (!reason) {
      setInactivationError("Informe o motivo da inativação.");
      return;
    }

    setInactivationSaving(true);
    setInactivationError("");
    try {
      const updatedStudents = await inactivateStudents(
        inactivationTargets.map((student) => student.id),
        reason,
        { organizationId: cls?.organizationId ?? null },
      );
      const updatedById = new Map(
        updatedStudents.map((student) => [student.id, student]),
      );
      const inactivatedIds = new Set(updatedById.keys());
      const inactivatedEditingStudent = Boolean(
        editingStudent?.id && inactivatedIds.has(editingStudent.id),
      );

      const replaceStudent = (student: Student) => applyConfirmedMembership(student, updatedById.get(student.id));
      setStudents((current) => current.map(replaceStudent));
      setOrganizationStudents((current) => current.map(replaceStudent));
      setSelectedStudentIds((current) =>
        current.filter((studentId) => !inactivatedIds.has(studentId)),
      );
      setSelectionModeEnabled(false);
      if (inactivatedEditingStudent) {
        closeEditModal();
      }

      const [singleStudent] = inactivationTargets;
      showSaveToast({
        message:
          inactivationTargets.length === 1
            ? `${singleStudent?.name || "Aluno"} foi inativado. O histórico foi preservado.`
            : `${inactivationTargets.length} alunos foram inativados. O histórico foi preservado.`,
        variant: "success",
      });
      setInactivationTargets([]);
      setInactivationReason("");
      setInactivationError("");
    } catch (error) {
      const detail =
        error instanceof Error
          ? error.message
          : "Não foi possível inativar os alunos.";
      setInactivationError(detail);
      showSaveToast({
        error,
        message: detail,
        variant: "error",
      });
    } finally {
      setInactivationSaving(false);
    }
  };

  const selectedStudents = useMemo(
    () => selectRosterActionTargets(filtered, selectedStudentIds),
    [filtered, selectedStudentIds],
  );
  const inactiveSelectionIds = useMemo(
    () => selectedStudents.filter((student) => student.membershipStatus === "inactive").map((student) => student.id),
    [selectedStudents],
  );
  const singleSelectedStudent = selectedStudents.length === 1 ? selectedStudents[0] : null;
  const activeSelectionCount = selectedStudents.length - inactiveSelectionIds.length;
  const canInactivateSelection = activeSelectionCount > 0;
  const canReactivateSelection = inactiveSelectionIds.length > 0;
  const currentInactiveIds = useRef<readonly string[] | null>(null);
  useLayoutEffect(() => {
    currentInactiveIds.current = inactiveSelectionIds;
    return () => { currentInactiveIds.current = null; };
  }, [inactiveSelectionIds]);
  const filteredMoveClasses = useMemo(() => {
    const query = normalizeTextKey(moveClassSearch);
    const sortedClasses = moveClasses
      .filter((item) => item.id !== cls?.id)
      .slice()
      .sort((a, b) => {
        const unitCompare = a.unit.localeCompare(b.unit);
        if (unitCompare !== 0) return unitCompare;
        return a.name.localeCompare(b.name);
      });
    if (!query) return sortedClasses;
    return sortedClasses.filter((item) => {
      const searchable = normalizeTextKey(
        `${item.name} ${item.unit} ${classGenderLabel[item.gender] ?? item.gender}`,
      );
      return searchable.includes(query);
    });
  }, [cls?.id, moveClassSearch, moveClasses]);
  const selectedMoveClass = useMemo(
    () => moveClasses.find((item) => item.id === selectedMoveClassId) ?? null,
    [moveClasses, selectedMoveClassId],
  );
  const editUnitOptions = useMemo(
    () =>
      Array.from(new Set(moveClasses.map((item) => item.unit))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [moveClasses],
  );
  const editClassOptions = useMemo(
    () =>
      moveClasses.filter(
        (item) =>
          !editUnitFilters.length || editUnitFilters.includes(item.unit),
      ),
    [editUnitFilters, moveClasses],
  );
  const selectedEditClasses = useMemo(
    () => moveClasses.filter((item) => editClassIds.includes(item.id)),
    [editClassIds, moveClasses],
  );
  const isSelectionMode = selectionModeEnabled;
  const allFilteredSelected =
    filtered.length > 0 &&
    filtered.every((student) => selectedStudentIds.includes(student.id));

  const toggleSelectedStudent = useCallback((studentId: string) => {
    setSelectedStudentIds((current) =>
      current.includes(studentId)
        ? current.filter((value) => value !== studentId)
        : [...current, studentId],
    );
  }, []);

  const clearSelectedStudents = useCallback(() => {
    setSelectedStudentIds([]);
  }, []);

  const enterSelectionMode = useCallback(() => {
    setSelectionModeEnabled(true);
  }, []);

  const exitSelectionMode = useCallback(() => {
    setShowSelectionActionsMenu(false);
    setSelectionModeEnabled(false);
    setSelectedStudentIds([]);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || !isSelectionMode || showMoveClassModal) return;

    const handleEscapeSelection = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      if ((event.target as HTMLElement | null)?.closest?.('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      event.preventDefault();
      exitSelectionMode();
      (document.activeElement as HTMLElement | null)?.blur();
    };

    document.addEventListener("keydown", handleEscapeSelection);
    return () => document.removeEventListener("keydown", handleEscapeSelection);
  }, [exitSelectionMode, isSelectionMode, showMoveClassModal]);

  const selectAllStudents = useCallback(() => {
    if (!filtered.length) return;
    setSelectedStudentIds(filtered.map((student) => student.id));
  }, [filtered]);

  const closeMoveClassModal = useCallback(() => {
    setShowMoveClassModal(false);
    setMoveClassSearch("");
    setMoveClassError("");
    setSelectedMoveClassId("");
  }, [setMoveClassSearch, setSelectedMoveClassId]);

  const openMoveClassModal = useCallback(() => {
    if (!selectedStudents.length) return;
    setMoveClassSearch("");
    setMoveClassError("");
    setSelectedMoveClassId("");
    setShowMoveClassModal(true);
  }, [selectedStudents.length, setMoveClassSearch, setSelectedMoveClassId]);

  const handleConfirmMoveSelectedStudents = useCallback(() => {
    if (!cls || !selectedStudents.length || !selectedMoveClass) return;
    const targets = selectedStudents.map((student) => ({ ...student }));
    const targetIds = targets.map((student) => student.id);
    const targetIdSet = new Set(targetIds);
    const restoreMovedStudents = () => {
      setStudents((prev) => {
        const byId = new Map(prev.map((item) => [item.id, item]));
        for (const student of targets) {
          byId.set(student.id, student);
        }
        return Array.from(byId.values()).sort((a, b) =>
          a.name.localeCompare(b.name),
        );
      });
    };

    confirm({
      title: "Mover alunos?",
      message: `${targets.length} aluno(s) serão movidos para ${formatMoveClassLabel(selectedMoveClass)}.`,
      confirmLabel: "Mover",
      undoMessage: `${targets.length} aluno(s) movido(s) para ${selectedMoveClass.name}. Desfazer?`,
      onOptimistic: () => {
        setStudents((prev) => prev.filter((item) => !targetIdSet.has(item.id)));
        clearSelectedStudents();
        closeMoveClassModal();
      },
      onConfirm: async () => {
        try {
          await moveStudentsToClass(
            targetIds,
            cls.id,
            selectedMoveClass.id,
            cls.organizationId,
          );
          showSaveToast({
            message: `${targets.length} aluno(s) movido(s) para ${selectedMoveClass.name}.`,
            variant: "success",
          });
          await load();
        } catch (error) {
          restoreMovedStudents();
          const detail =
            error instanceof Error
              ? error.message
              : "Não foi possível mover os alunos.";
          Alert.alert("Mover alunos", detail);
        }
      },
      onUndo: async () => {
        restoreMovedStudents();
      },
    });
  }, [
    clearSelectedStudents,
    cls,
    confirm,
    load,
    selectedMoveClass,
    selectedStudents,
    closeMoveClassModal,
    showSaveToast,
  ]);

  const addSelectedExistingStudent = async () => {
    if (!id || !selectedExistingStudent) return;
    if (!isOnline) {
      setCreateError("Conecte-se à internet para adicionar o aluno à turma.");
      return;
    }

    setCreatingStudent(true);
    setCreateError("");
    try {
      const currentClassIds = await getStudentClassIds(
        selectedExistingStudent.student.id,
        {
          organizationId: cls?.organizationId ?? null,
        },
      );
      if (!currentClassIds.includes(id)) {
        await setStudentClassIds(
          selectedExistingStudent.student.id,
          [...currentClassIds, id],
          { organizationId: cls?.organizationId ?? null },
        );
      }

      const studentName = selectedExistingStudent.student.name;
      resetCreateForm();
      await load();
      setScreenTab("alunos");
      setSearch(studentName);
      showSaveToast({
        message: `${studentName} foi adicionado à turma.`,
        variant: "success",
      });
    } catch (error) {
      const detail =
        error instanceof Error
          ? error.message
          : "Não foi possível adicionar o aluno à turma.";
      setCreateError(detail);
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleSelectionMore = useCallback(() => {
    if (showSelectionActionsMenu) {
      setShowSelectionActionsMenu(false);
      return;
    }
    selectionActionsAnchorRef.current?.measureInWindow(
      (x, y, width, height) => {
        setSelectionActionsLayout({ x, y, width, height });
        setShowSelectionActionsMenu(true);
      },
    );
  }, [showSelectionActionsMenu]);

  const handleDuplicateSelectedStudents = useCallback(() => {
    if (!cls) return;
    const targets = selectedStudents.map((student) => ({ ...student }));
    if (!targets.length) return;
    const nowIso = new Date().toISOString();
    const duplicates = targets.map((student, index) => {
      const duplicatedId = `s_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 8)}`;
      const duplicateName = student.name.trim().endsWith(" (cópia)")
        ? student.name.trim()
        : `${student.name.trim()} (cópia)`;
      return {
        ...student,
        id: duplicatedId,
        name: duplicateName,
        organizationId: cls.organizationId,
        classId: student.classId || cls.id,
        ra: null,
        cpfMasked: null,
        cpfHmac: null,
        rg: null,
        rgNormalized: null,
        loginEmail: "",
        financialStatus: "unknown",
        createdAt: nowIso,
      } satisfies Student;
    });
    const duplicateIds = new Set(duplicates.map((student) => student.id));
    const restoreDuplicates = () => {
      setStudents((prev) =>
        prev
          .filter((item) => !duplicateIds.has(item.id))
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    };

    confirm({
      title: "Duplicar alunos?",
      message: `${targets.length} aluno(s) serão copiados para novos cadastros.`,
      confirmLabel: "Duplicar",
      undoMessage: `${targets.length} aluno(s) copiado(s). Desfazer?`,
      onOptimistic: () => {
        setStudents((prev) =>
          [...prev, ...duplicates]
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
        clearSelectedStudents();
      },
      onConfirm: async () => {
        try {
          for (const duplicate of duplicates) {
            await saveStudent(duplicate);
            if (duplicate.photoUrl) {
              await updateStudentPhoto(duplicate.id, duplicate.photoUrl);
            }
          }
        } catch (error) {
          restoreDuplicates();
          const detail =
            error instanceof Error
              ? error.message
              : "Não foi possível duplicar os alunos.";
          Alert.alert("Duplicar alunos", detail);
        }
      },
      onUndo: async () => {
        restoreDuplicates();
      },
    });
  }, [clearSelectedStudents, cls, confirm, selectedStudents]);

  const handleInactivateSelectedStudents = useCallback(() => {
    requestStudentInactivation(selectedStudents);
  }, [requestStudentInactivation, selectedStudents]);

  const handleReactivateSelectedStudents = async () => {
    const ids = inactiveSelectionIds;
    if (!ids.length || cls?.organizationId !== organizationId) return;
    setShowSelectionActionsMenu(false);
    const identity = getSessionIdentity();
    const generation = getReadCacheGeneration();
    const isCurrent = () => currentInactiveIds.current !== null && isSessionIdentityCurrent(identity) &&
      getReadCacheGeneration() === generation;
    const singular = ids.length === 1;
    await confirmDialog({
      title: singular ? "Reativar 1 aluno?" : `Reativar ${ids.length} alunos?`,
      message: singular
        ? "O aluno inativo selecionado voltará às chamadas das turmas vinculadas."
        : "Os alunos inativos selecionados voltarão às chamadas das turmas vinculadas.",
      confirmLabel: "Reativar",
      loadingLabel: "Reativando…",
      cancelLabel: "Cancelar",
      onConfirm: async () => {
        if (!navigation.isFocused() || !isCurrent()) return;
        const latestIds = new Set(currentInactiveIds.current);
        if (ids.length !== latestIds.size || ids.some((studentId) => !latestIds.has(studentId))) {
          showSaveToast({ message: "A seleção mudou. Confira os alunos e tente novamente.", variant: "error" });
          return;
        }
        try {
          const receipts = await reactivateStudents(ids, { organizationId });
          if (!isCurrent()) return;
          const confirmed = new Set(receipts.map((student) => student.id));
          const applyReactivation = (student: Student): Student => confirmed.has(student.id)
            ? { ...student, membershipStatus: "active", inactivatedAt: null, inactivatedBy: null, inactivationReason: null }
            : student;
          setStudents((current) => current.map(applyReactivation));
          setOrganizationStudents((current) => current.map(applyReactivation));
          exitSelectionMode();
          showSaveToast({ message: singular ? "Aluno reativado." : `${receipts.length} alunos reativados.`, variant: "success" });
        } catch {
          if (!isCurrent()) return;
          showSaveToast({ message: "Não foi possível confirmar a reativação. Confira a lista e tente novamente.", variant: "error" });
          await load({ get current() { return isCurrent(); } });
        }
      },
    });
  };

  const activeLayout = dropKey ? layouts[dropKey] : null;
  const activeOptions =
    dropKey === "guardian" ? guardianRelationOptions : positionOptions;

  const activeValue =
    dropKey === "guardian"
      ? guardianRelation
      : dropKey === "primary"
        ? primaryPos
        : secondaryPos;

  const studentDataSummary = useMemo(() => {
    const parts = [
      birthText || "Nascimento não informado",
      phone.trim() ? "Telefone informado" : "Sem telefone",
      email.trim() ? "E-mail informado" : "Sem e-mail",
    ];
    return parts.join(" • ");
  }, [birthText, email, phone]);

  const academicSummary = useMemo(() => {
    const parts = [
      ra ? `RA ${ra}` : "RA não informado",
      collegeCourse.trim()
        ? `Curso ${collegeCourse.trim()}`
        : "Curso não informado",
    ];
    return parts.join(" • ");
  }, [collegeCourse, ra]);

  const documentsSummary = useMemo(() => {
    const parts = [
      cpfDisplay ? "CPF cadastrado" : "CPF não informado",
      rgDocument ? "RG cadastrado" : "RG não informado",
    ];
    return parts.join(" • ");
  }, [cpfDisplay, rgDocument]);
  const sportSummary = useMemo(() => {
    const selected = [primaryPos, secondaryPos].filter(Boolean);
    return selected.length
      ? selected.map(getOptionLabel).join(" • ")
      : "Indefinido";
  }, [primaryPos, secondaryPos]);
  const selectedPositions = useMemo(
    () => Array.from(new Set([primaryPos, secondaryPos].filter(Boolean))),
    [primaryPos, secondaryPos],
  );

  const editingIntake = useMemo(() => {
    if (!editingStudent) return null;
    return intakeByStudentId.get(editingStudent.id) ?? null;
  }, [editingStudent, intakeByStudentId]);

  const healthSummary = useMemo(() => {
    if (editingIntake?.riskStatus === "revisar") {
      return "Revisão necessária";
    }
    if (editingIntake?.riskStatus === "atencao") {
      return "Acompanhamento";
    }
    if (editingIntake?.riskStatus === "apto") {
      return "Sem alerta";
    }
    if (!healthIssue && !medicationUse && !healthObs.trim()) {
      return "Sem restrições informadas";
    }
    return "Informações de saúde registradas";
  }, [editingIntake?.riskStatus, healthIssue, healthObs, medicationUse]);

  const guardianSummary = useMemo(() => {
    const nameLabel = guardianName.trim() || "Responsável não informado";
    const phoneLabel = guardianPhone.trim() || "Sem telefone";
    return `${nameLabel} • ${phoneLabel}`;
  }, [guardianName, guardianPhone]);

  const createStudentDataSummary = useMemo(() => {
    if (selectedExistingStudent) {
      return [
        selectedExistingStudent.className,
        selectedExistingStudent.unitName,
      ]
        .filter(Boolean)
        .join(" • ");
    }
    const parts = [
      createBirthText.trim() || "Nascimento não informado",
      createPhone.trim() ? "Telefone informado" : "Sem telefone",
      createEmail.trim() ? "E-mail informado" : "Sem e-mail",
    ];
    return parts.join(" • ");
  }, [createBirthText, createEmail, createPhone, selectedExistingStudent]);

  const createAcademicSummary = useMemo(() => {
    const parts = [
      createRa.trim() ? `RA ${createRa.trim()}` : "RA não informado",
      createCollegeCourse.trim()
        ? `Curso ${createCollegeCourse.trim()}`
        : "Curso não informado",
    ];
    return parts.join(" • ");
  }, [createCollegeCourse, createRa]);

  const createDocumentsSummary = useMemo(() => {
    const parts = [
      createCpf.trim() ? "CPF informado" : "CPF não informado",
      createRg.trim() ? "RG informado" : "RG não informado",
    ];
    return parts.join(" • ");
  }, [createCpf, createRg]);
  const createSportSummary = useMemo(() => {
    const positionLabel = getOptionLabel(createPositionPrimary || "indefinido");
    const secondaryLabel = getOptionLabel(
      createPositionSecondary || "indefinido",
    );
    return `${positionLabel} • ${secondaryLabel}`;
  }, [createPositionPrimary, createPositionSecondary]);

  const createHealthSummary = useMemo(() => {
    if (!createHealthIssue && !createMedicationUse && !createHealthObs.trim()) {
      return "Sem restrições informadas";
    }
    return "Informações de saúde registradas";
  }, [createHealthIssue, createHealthObs, createMedicationUse]);

  const createGuardianSummary = useMemo(() => {
    const nameLabel = createGuardianName.trim() || "Responsável não informado";
    const relationLabel =
      createGuardianRelation.trim() || "Parentesco não informado";
    return `${nameLabel} • ${relationLabel}`;
  }, [createGuardianName, createGuardianRelation]);

  const createLinksSummary = useMemo(() => {
    const classLabel = cls?.name || "Sem turma";
    const unitLabel = cls?.unit || "Sem unidade";
    return `${classLabel} • ${unitLabel}`;
  }, [cls?.name, cls?.unit]);

  const linksSummary = useMemo(() => {
    if (!editingIntake) {
      const classLabel = cls?.name || "Sem turma";
      const unitLabel = cls?.unit || "Sem unidade";
      return `${classLabel} • ${unitLabel}`;
    }
    const modalities = Array.from(
      new Set(
        (editingIntake.modalities ?? [])
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    );
    if (!modalities.length) {
      return `${cls?.name || "Sem turma"} • ${cls?.unit || "Sem unidade"}`;
    }
    return modalities.join(" • ");
  }, [cls?.name, cls?.unit, editingIntake]);

  const intakeHealthSignals = useMemo(() => {
    if (!editingIntake) return [] as string[];
    const signals: string[] = [];
    if (editingIntake.needsMedicalClearance)
      signals.push("Necessita liberação médica");
    if (editingIntake.needsIndividualAttention)
      signals.push("Treino com atenção individual");
    if (editingIntake.cardioRisk) signals.push("Risco cardiovascular");
    if (editingIntake.orthoRisk) signals.push("Atenção ortopédica");
    if (editingIntake.currentInjury) signals.push("Lesão atual");
    if (editingIntake.jumpRestriction === "avaliar")
      signals.push("Avaliar salto/impacto");
    return signals;
  }, [editingIntake]);

  const intakeModalitiesSummary = useMemo(() => {
    if (!editingIntake) {
      return {
        all: [] as string[],
        others: [] as string[],
        hasOther: false,
      };
    }
    const all = Array.from(
      new Set(
        (editingIntake.modalities ?? [])
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    );
    const others = all.filter(
      (item) => !matchesClassModality(item, cls?.modality),
    );
    return {
      all,
      others,
      hasOther: others.length > 0,
    };
  }, [cls?.modality, editingIntake]);

  const healthBadgeItems = useMemo(() => {
    if (!editingIntake) return [] as string[];
    if (editingIntake.riskStatus === "apto") {
      const safeBadges: string[] = [];
      if (!editingIntake.parqPositive && !editingIntake.cardioRisk)
        safeBadges.push("PAR-Q ok");
      if (!editingIntake.currentInjury) safeBadges.push("Sem lesão atual");
      if (editingIntake.jumpRestriction === "nenhuma")
        safeBadges.push("Sem restrição de salto");
      if (!editingIntake.needsIndividualAttention)
        safeBadges.push("Sem atenção individual");
      return safeBadges.slice(0, 4);
    }
    return intakeHealthSignals.slice(0, 4);
  }, [editingIntake, intakeHealthSignals]);

  useMemo(() => {
    const badges: string[] = [];
    if (cls?.modality) {
      badges.push(getClassModalityLabel(cls.modality));
    }
    for (const modality of intakeModalitiesSummary.all) {
      if (!badges.includes(modality)) {
        badges.push(modality);
      }
    }
    return badges;
  }, [cls?.modality, intakeModalitiesSummary.all]);

  const onSelect = (value: string) => {
    if (dropKey === "guardian") setGuardianRelation(value);
    if (dropKey === "primary") setPrimaryPos(value);
    if (dropKey === "secondary") setSecondaryPos(value);
    setDropKey(null);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenPageHeader
        title="Alunos"
        onBack={handleBackPress}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cadastrar aluno"
            disabled={!cls || loading || Boolean(loadError)}
            onPress={() => handleScreenTabChange("cadastro")}
            style={(state) => ({
              minHeight: 44,
              paddingHorizontal: 16,
              borderRadius: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: colors.primaryBg,
              opacity: !cls || loading || loadError ? 0.55 : state.pressed ? 0.82 : 1,
            })}
          >
            <GoAtletaIcon name="add" size={18} color={colors.primaryText} />
            <Text style={{ color: colors.primaryText, fontWeight: "800" }}>
              Cadastrar aluno
            </Text>
          </Pressable>
        }
      />
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 2 }}>

        {loadError ? (
          <View
            style={{
              marginTop: 12,
              borderWidth: 1,
              borderColor: colors.dangerText,
              borderRadius: 12,
              backgroundColor: colors.card,
              padding: 12,
              gap: 10,
            }}
          >
            <Text style={{ color: colors.dangerText, fontSize: 13 }}>
              {loadError}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                onPress={() => void load()}
                style={{
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.secondaryBg,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: "700" }}>
                  Tentar novamente
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.replace("/login")}
                style={{
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: colors.primaryBg,
                  backgroundColor: colors.primaryBg,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ color: colors.primaryText, fontWeight: "700" }}>
                  Ir para login
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {loadError ? null : (
          <>
            <View style={{ marginTop: 12 }}>
              <View
                style={{
                  flexDirection: windowWidth < 760 ? "column" : "row",
                  alignItems: windowWidth < 760 ? "stretch" : "center",
                  gap: 8,
                }}
              >
                <View
                  style={{
                    width: windowWidth < 760 ? "100%" : 238,
                    height: 42,
                    paddingHorizontal: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    backgroundColor: colors.secondaryBg,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <GoAtletaIcon name="classes" size={16} color={colors.primaryBg} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, fontWeight: "800" }}>
                      {cls?.name ?? "Turma"}
                    </Text>
                    <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 10 }}>
                      {cls?.unit ?? "Unidade"}
                    </Text>
                  </View>
                  <Text style={{ color: colors.muted, fontSize: 10, fontWeight: "800" }}>
                    {students.length}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0, flexGrow: 1 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Mais filtros"
                    accessibilityState={{ expanded: rosterFilters.open }}
                    onPress={rosterFilters.openModal}
                    style={(state) => ({
                      minHeight: 42,
                      paddingHorizontal: 12,
                      borderWidth: 1,
                      borderColor:
                        rosterFilters.open || rosterFilters.count > 0
                          ? colors.primaryBg
                          : colors.border,
                      borderRadius: 12,
                      backgroundColor: state.hovered ? colors.secondaryBg : colors.card,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                    })}
                  >
                    <GoAtletaIcon name="options" size={15} color={colors.muted} />
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: "800" }}>Mais filtros</Text>
                    {rosterFilters.count > 0 ? (
                      <View style={{ minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.primaryBg, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: colors.primaryText, fontSize: 9, fontWeight: "900" }}>1</Text>
                      </View>
                    ) : null}
                  </Pressable>
                  <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Buscar aluno"
                    placeholderTextColor={colors.placeholder}
                    style={[inputStyle(colors), { flex: 1, minWidth: 0 }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      isSelectionMode ? "Cancelar seleção" : "Selecionar alunos"
                    }
                    onPress={
                      isSelectionMode ? exitSelectionMode : enterSelectionMode
                    }
                    style={{
                      alignItems: "center",
                      justifyContent: "center",
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: isSelectionMode
                        ? colors.primaryBg
                        : colors.border,
                      backgroundColor: isSelectionMode
                        ? colors.primaryBg
                        : colors.card,
                    }}
                  >
                    <GoAtletaIcon
                      name={isSelectionMode ? "close" : "students"}
                      size={18}
                      color={isSelectionMode ? colors.primaryText : colors.text}
                    />
                  </Pressable>
                </View>
              </View>
            </View>

            <AnchoredDropdown
              visible={showSelectionActionsMenu && selectedStudents.length > 0}
              layout={selectionActionsLayout}
              container={null}
              animationStyle={{ opacity: 1 }}
              zIndex={9800}
              maxHeight={320}
              nestedScrollEnabled
              fitContent
              preferredWidth={220}
              density="menu"
              onRequestClose={() => setShowSelectionActionsMenu(false)}
              interactiveRefs={[selectionActionsAnchorRef]}
            >
              {singleSelectedStudent ? (
                <AnchoredDropdownOption active={false} density="compact" accessibilityLabel="Gerenciar turmas vinculadas"
                  onPress={() => {
                    setShowSelectionActionsMenu(false);
                    openEdit(singleSelectedStudent, "links");
                  }}>
                  <Text style={{ color: colors.text, fontSize: 13, fontWeight: "700" }}>Gerenciar turmas vinculadas</Text>
                </AnchoredDropdownOption>
              ) : null}
              {singleSelectedStudent && intakeByStudentId.has(singleSelectedStudent.id) ? (
                <AnchoredDropdownOption active={false} density="compact" accessibilityLabel="Ver avaliação da turma"
                  onPress={() => {
                    setShowSelectionActionsMenu(false);
                    openEdit(singleSelectedStudent, "health");
                  }}>
                  <Text style={{ color: colors.text, fontSize: 13, fontWeight: "700" }}>Ver avaliação da turma</Text>
                </AnchoredDropdownOption>
              ) : null}
              <AnchoredDropdownOption
                active={false}
                density="compact"
                onPress={() => {
                  setShowSelectionActionsMenu(false);
                  openMoveClassModal();
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <GoAtletaIcon name="swap" size={17} color={colors.text} />
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                    Mover de turma
                  </Text>
                </View>
              </AnchoredDropdownOption>
              <AnchoredDropdownOption
                active={false}
                density="compact"
                onPress={() => {
                  setShowSelectionActionsMenu(false);
                  handleDuplicateSelectedStudents();
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <GoAtletaIcon name="copy" size={17} color={colors.text} />
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                    Duplicar alunos
                  </Text>
                </View>
              </AnchoredDropdownOption>
              {canReactivateSelection && (
                <AnchoredDropdownOption active={false} density="compact" onPress={() => void handleReactivateSelectedStudents()}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <GoAtletaIcon name="restore" size={17} color={colors.successText} />
                    <Text style={{ color: colors.successText, fontSize: 13, fontWeight: "800" }}>
                      {inactiveSelectionIds.length === 1 ? "Reativar aluno" : "Reativar alunos"}
                    </Text>
                  </View>
                </AnchoredDropdownOption>
              )}
              {canInactivateSelection && (
                <AnchoredDropdownOption
                  active={false}
                  density="compact"
                  onPress={() => {
                    setShowSelectionActionsMenu(false);
                    handleInactivateSelectedStudents();
                  }}
                  style={{
                    backgroundColor: colors.dangerBg,
                    borderColor: colors.dangerBorder,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <GoAtletaIcon
                      name="archive"
                      size={17}
                      color={colors.dangerText}
                    />
                    <Text
                      style={{
                        color: colors.dangerText,
                        fontSize: 13,
                        fontWeight: "800",
                      }}
                    >
                      {activeSelectionCount === 1
                        ? "Inativar aluno"
                        : "Inativar alunos"}
                    </Text>
                  </View>
                </AnchoredDropdownOption>
              )}
              <AnchoredDropdownOption
                active={false}
                density="compact"
                onPress={() => {
                  setShowSelectionActionsMenu(false);
                  if (allFilteredSelected) clearSelectedStudents();
                  else selectAllStudents();
                }}
              >
                <Text
                  style={{
                    color: colors.text,
                    fontSize: 13,
                    fontWeight: "700",
                  }}
                >
                  {allFilteredSelected ? "Desmarcar tudo" : "Selecionar tudo"}
                </Text>
              </AnchoredDropdownOption>
              <AnchoredDropdownOption
                active={false}
                density="compact"
                onPress={exitSelectionMode}
              >
                <Text
                  style={{
                    color: colors.muted,
                    fontSize: 13,
                    fontWeight: "700",
                  }}
                >
                  Cancelar seleção
                </Text>
              </AnchoredDropdownOption>
            </AnchoredDropdown>

            {rosterTable && !showFrequency ? (
              <View
                style={{
                  height: 42,
                  marginTop: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <View style={{ width: compactUiMetrics.controlHeight }} />
                <Text style={{ flex: 2.2, minWidth: 210, paddingHorizontal: 10, color: colors.muted, fontSize: 10, fontWeight: "800" }}>ALUNO</Text>
                <Text style={{ flex: 0.7, minWidth: 76, paddingHorizontal: 10, color: colors.muted, fontSize: 10, fontWeight: "800" }}>IDADE</Text>
                <Text style={{ flex: 1, minWidth: 100, paddingHorizontal: 10, color: colors.muted, fontSize: 10, fontWeight: "800" }}>TURMA</Text>
                <Text style={{ flex: 0.8, minWidth: 86, paddingHorizontal: 10, color: colors.muted, fontSize: 10, fontWeight: "800" }}>STATUS</Text>
                <Text style={{ flex: 1.5, minWidth: 170, paddingHorizontal: 10, color: colors.muted, fontSize: 10, fontWeight: "800" }}>RESPONSÁVEL / CONTATO</Text>
                <View style={{ width: 96 }} />
              </View>
            ) : null}

            <ScrollView
              contentContainerStyle={{
                gap: rosterTable ? 0 : compactUiMetrics.smallGap,
                paddingTop: rosterTable ? 0 : compactUiMetrics.gap,
                paddingBottom: Math.max(insets.bottom + 36, 52),
              }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              persistentScrollbar={Platform.OS === "android"}
            >
              {loading ? (
                <Text style={{ color: colors.muted }}>
                  Carregando alunos...
                </Text>
              ) : showFrequency && rosterFilters.frequencyStatus !== "ready" ? (
                <ListEmptyState
                  title={rosterFilters.frequencyStatus === "error" ? "Não foi possível carregar a frequência" : "Carregando frequência…"}
                  actionLabel={rosterFilters.frequencyStatus === "error" ? "Tentar novamente" : undefined}
                  onAction={rosterFilters.frequencyStatus === "error" ? rosterFilters.retry : undefined}
                />
              ) : filtered.length === 0 ? (
                <View
                  style={{ alignItems: "center", paddingVertical: 42, gap: 8 }}
                >
                  <GoAtletaIcon
                    name={rosterFilters.applied.membership.includes("inactive") && !rosterFilters.applied.membership.includes("active") ? "archive" : "students"}
                    size={24}
                    color={colors.muted}
                  />
                  <Text style={{ color: colors.text, fontWeight: "800" }}>
                    Nenhum aluno encontrado
                  </Text>
                  <Text
                    style={{
                      color: colors.muted,
                      fontSize: 12,
                      textAlign: "center",
                    }}
                  >
                    Ajuste a busca ou os filtros para visualizar outros alunos.
                  </Text>
                </View>
              ) : (
                filtered.map((s) => {
                  const c = getContactPhone(s);
                  const hasPhone = c.status === "ok" && Boolean(c.phoneDigits);
                  const selected = selectedStudentIds.includes(s.id);
                  const duplicateGroup =
                    duplicateGroupByStudentId.get(s.id) ?? null;
                  const missingImportantFields =
                    getMissingClassRosterFields(s);
                  const photoAccessUrl = studentPhotoAccessUrls[s.id];
                  const frequency = showFrequency ? rosterFilters.frequencyFor(s.id) : null;
                  return (
                    <View key={s.id}
                      style={{
                        minHeight: 56,
                        borderWidth: rosterTable ? 0 : 1,
                        borderBottomWidth: 1,
                        borderColor: selected ? colors.primaryBg + "55" : colors.border,
                        borderRadius: rosterTable ? 0 : 14,
                        backgroundColor: selected ? colors.primaryBg + "0D" : "transparent",
                        paddingHorizontal: rosterTable ? 0 : compactUiMetrics.gap,
                        paddingVertical: rosterTable ? 0 : compactUiMetrics.smallGap,
                        gap: rosterTable ? 0 : compactUiMetrics.gap,
                        flexDirection: "row",
                        alignItems: "center",
                      }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          if (isSelectionMode) {
                            toggleSelectedStudent(s.id);
                            return;
                          }
                          if (cls?.id === id && cls?.organizationId === organizationId && s.organizationId === organizationId) {
                            router.push({ pathname: scopedRoutes.students, params: { studentProfile: s.id, fromClass: id } });
                          }
                        }}
                        style={(state) => ({
                          flex: 1,
                          minWidth: 0,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: rosterTable ? 0 : compactUiMetrics.gap,
                          borderRadius: 8,
                          backgroundColor: state.hovered ? colors.secondaryBg : "transparent",
                        })}
                      >
                        <View
                          style={{
                            width: compactUiMetrics.controlHeight,
                            height: compactUiMetrics.controlHeight,
                            position: "relative",
                            flexShrink: 0,
                          }}
                        >
                          <View
                            style={{
                              width: compactUiMetrics.controlHeight,
                              height: compactUiMetrics.controlHeight,
                              borderRadius: compactUiMetrics.controlHeight / 2,
                              overflow: "hidden",
                              borderWidth: 1,
                              borderColor: colors.border,
                              backgroundColor: colors.secondaryBg,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {photoAccessUrl ? (
                              <Image
                                source={{ uri: photoAccessUrl }}
                                style={{ width: "100%", height: "100%" }}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                              />
                            ) : (
                              <GoAtletaIcon
                                name="personSolid"
                                size={compactUiMetrics.iconSize}
                                color={colors.muted}
                              />
                            )}
                            {!frequency && photoAccessUrl ? (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Ver foto de ${s.name}`}
                                onPress={(event) => {
                                  event.stopPropagation?.();
                                  setPhotoPreview({ uri: photoAccessUrl, name: s.name });
                                }}
                                style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
                              />
                            ) : null}
                          </View>
                          {isSelectionMode ? (
                            <View
                              style={{
                                position: "absolute",
                                top: -3,
                                right: -3,
                                width: 22,
                                height: 22,
                                borderRadius: 11,
                                borderWidth: 2,
                                borderColor: selected
                                  ? colors.primaryBg
                                  : colors.border,
                                alignItems: "center",
                                justifyContent: "center",
                                backgroundColor: selected
                                  ? colors.primaryBg
                                  : colors.card,
                                zIndex: 2,
                              }}
                            >
                              {selected ? (
                                <GoAtletaIcon
                                  name="checkmark"
                                  size={12}
                                  color={colors.primaryText}
                                />
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                        <View style={{ flex: rosterTable ? 2.2 : 1, minWidth: rosterTable ? 210 : 0, paddingHorizontal: rosterTable ? 10 : 0, gap: 2 }}>
                          {!frequency && duplicateGroup ? (
                            <StudentDuplicateBadge
                              colors={colors}
                              onPress={() =>
                                setDuplicateReviewTarget({
                                  group: duplicateGroup,
                                  student: s,
                                })
                              }
                            />
                          ) : null}
                          <Text
                            style={{
                              color: colors.text,
                              fontWeight: "700",
                              fontSize: compactUiMetrics.bodyFontSize,
                            }}
                          >
                            {s.name}
                          </Text>
                          {frequency ? (
                            <Text style={{ color: frequency.group === "follow_up" ? colors.warningText : colors.muted, fontSize: 11 }}>
                              {formatClassRosterFrequency(frequency)}
                            </Text>
                          ) : null}
                          {s.membershipStatus === "inactive" ? (
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 5,
                              }}
                            >
                              <GoAtletaIcon
                                name="archive"
                                size={13}
                                color={colors.muted}
                              />
                              <Text
                                style={{
                                  color: colors.muted,
                                  fontSize: 11,
                                  fontWeight: "700",
                                }}
                              >
                                Matrícula inativa
                              </Text>
                            </View>
                          ) : null}
                          {!frequency && missingImportantFields.length ? (
                            <View
                              accessibilityLabel={`Cadastro incompleto: ${formatImportantStudentFields(missingImportantFields)}`}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 5,
                              }}
                            >
                              <GoAtletaIcon
                                name="warningCircle"
                                size={13}
                                color={colors.warningText}
                              />
                              <Text
                                numberOfLines={windowWidth < 900 ? 2 : 1}
                                style={{
                                  color: colors.warningText,
                                  fontSize: 11,
                                  fontWeight: "700",
                                  flexShrink: 1,
                                }}
                              >
                                Cadastro incompleto ·{" "}
                                {formatImportantStudentFields(
                                  missingImportantFields,
                                )}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {rosterTable && !frequency ? (
                          <>
                            <Text style={{ flex: 0.7, minWidth: 76, paddingHorizontal: 10, color: colors.muted, fontSize: 11 }}>
                              {s.age || "—"} anos
                            </Text>
                            <View style={{ flex: 1, minWidth: 100, paddingHorizontal: 10 }}>
                              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>{cls?.name ?? "Turma"}</Text>
                              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 10 }}>{cls?.unit ?? ""}</Text>
                            </View>
                            <View style={{ flex: 0.8, minWidth: 86, paddingHorizontal: 10 }}>
                              <StudentMembershipBadge status={s.membershipStatus} />
                            </View>
                            <View style={{ flex: 1.5, minWidth: 170, paddingHorizontal: 10 }}>
                              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 11 }}>{s.guardianName || "Responsável não informado"}</Text>
                              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 10 }}>{s.guardianPhone || s.phone || "Sem contato"}</Text>
                            </View>
                          </>
                        ) : null}
                      </Pressable>
                      <View
                        style={{
                          width: rosterTable ? 96 : undefined,
                          justifyContent: "center",
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        {!s.studentUserId ? (
                          <Pressable
                            onPress={(event) => {
                              event.stopPropagation?.();
                              void generateStudentAppInvite(s);
                            }}
                            disabled={Boolean(studentInviteBusyId)}
                            accessibilityRole="button"
                            hitSlop={6}
                            accessibilityLabel={`Gerar convite para o app de ${s.name}`}
                            style={{
                              width: compactUiMetrics.controlHeight,
                              height: compactUiMetrics.controlHeight,
                              borderRadius: compactUiMetrics.controlHeight / 2,
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: colors.primaryBg,
                              opacity:
                                studentInviteBusyId &&
                                studentInviteBusyId !== s.id
                                  ? 0.45
                                  : 1,
                            }}
                          >
                            {studentInviteBusyId === s.id ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.primaryText}
                              />
                            ) : (
                              <GoAtletaIcon
                                name="link"
                                size={compactUiMetrics.iconSize}
                                color={colors.primaryText}
                              />
                            )}
                          </Pressable>
                        ) : null}
                        <Pressable
                          onPress={(event) => {
                            event.stopPropagation?.();
                            void (hasPhone
                              ? openWhatsApp(
                                  buildWaMeLink(
                                    c.phoneDigits,
                                    `Olá! Sou da turma ${cls?.name ?? ""}.`,
                                  ),
                                )
                              : Promise.resolve());
                          }}
                          disabled={!hasPhone}
                          accessibilityRole="button"
                          hitSlop={6}
                          accessibilityLabel={`Abrir WhatsApp de ${s.name}`}
                          style={{
                            width: compactUiMetrics.controlHeight,
                            height: compactUiMetrics.controlHeight,
                            borderRadius: compactUiMetrics.controlHeight / 2,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: hasPhone
                              ? "#25D366"
                              : colors.secondaryBg,
                            borderWidth: 1,
                            borderColor: hasPhone ? "#25D366" : colors.border,
                            opacity: hasPhone ? 1 : 0.5,
                          }}
                        >
                          <GoAtletaIcon
                            name="whatsapp"
                            size={compactUiMetrics.iconSize}
                            color={hasPhone ? "#fff" : colors.muted}
                          />
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </>
        )}
      </View>

      {isSelectionMode && selectedStudents.length > 0 ? (
        <View
          style={{
            ...(Platform.OS === "web"
              ? ({
                  position: "fixed",
                  left: "50%",
                  bottom: Math.max(insets.bottom + 18, 18),
                  transform: "translateX(-50%)",
                } as any)
              : {
                  position: "absolute",
                  alignSelf: "center",
                  bottom: Math.max(insets.bottom + 18, 18),
                }),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: 8,
            paddingLeft: 14,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            zIndex: 9000,
            shadowColor: "#000",
            shadowOpacity: 0.16,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 10,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700" }}>
            {selectedStudents.length} selecionado
            {selectedStudents.length === 1 ? "" : "s"}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              onPress={openMoveClassModal}
              accessibilityRole="button"
              style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card }}
              accessibilityLabel="Mover alunos"
            >
              <GoAtletaIcon name="swap" size={17} color={colors.text} />
            </Pressable>
            {(windowWidth >= 480 || !canInactivateSelection || !canReactivateSelection) && (
              <Pressable
                onPress={handleDuplicateSelectedStudents}
                style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card }}
                accessibilityLabel="Duplicar alunos"
              >
                <GoAtletaIcon name="copy" size={17} color={colors.text} />
              </Pressable>
            )}
            {canReactivateSelection && (
              <Pressable
                onPress={() => void handleReactivateSelectedStudents()}
                accessibilityRole="button"
                accessibilityLabel="Reativar alunos"
                style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successBg, alignItems: "center", justifyContent: "center" }}
              >
                <GoAtletaIcon name="restore" size={17} color={colors.successText} />
              </Pressable>
            )}
            {canInactivateSelection && (
              <Pressable
                onPress={handleInactivateSelectedStudents}
                style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg, alignItems: "center", justifyContent: "center" }}
                accessibilityLabel="Inativar alunos"
              >
                <GoAtletaIcon name="archive" size={17} color={colors.dangerText} />
              </Pressable>
            )}
            <View ref={selectionActionsAnchorRef}>
              <Pressable
                accessibilityRole="button"
                onPress={handleSelectionMore}
                style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: showSelectionActionsMenu ? colors.primaryBg : colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card }}
                accessibilityLabel="Mais ações"
                accessibilityState={{ expanded: showSelectionActionsMenu }}
              >
                <GoAtletaIcon name="ellipsisHorizontal" size={17} color={colors.text} />
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      <ModalSheet
        visible={rosterFilters.open}
        dialogLabel="Filtrar alunos"
        onClose={rosterFilters.closeModal}
        position="center"
        cardStyle={{ width: "100%", maxWidth: 480, maxHeight: "90%", padding: 0, borderRadius: 20, overflow: "hidden" }}
      >
        <View style={{ minHeight: 58, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: "900" }}>Filtrar alunos</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar filtros" onPress={rosterFilters.closeModal} style={(state) => ({ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: state.hovered ? colors.secondaryBg : "transparent" })}>
            <GoAtletaIcon name="close" size={18} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, gap: 12 }}>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: "900" }}>Status</Text>
          {(["active", "inactive"] as const).map((value) => {
            const checked = rosterFilters.draft.membership.includes(value);
            const count = students.filter((student) =>
              value === "inactive"
                ? student.membershipStatus === "inactive"
                : student.membershipStatus !== "inactive",
            ).length;
            return (
              <Pressable
                key={value}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                onPress={() => rosterFilters.toggleMembership(value)}
                style={(state) => ({ minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: checked ? colors.primaryBg : colors.border, backgroundColor: state.hovered ? colors.secondaryBg : colors.card, flexDirection: "row", alignItems: "center", gap: 10 })}
              >
                <GoAtletaIcon name={checked ? "checkbox" : "square"} size={18} color={checked ? colors.primaryBg : colors.muted} />
                <Text style={{ flex: 1, color: colors.text, fontSize: 13, fontWeight: "800" }}>{value === "active" ? "Ativos" : "Inativos"}</Text>
                <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "700" }}>{count}</Text>
              </Pressable>
            );
          })}
          <View style={{ borderTopColor: colors.border, borderTopWidth: 1, paddingTop: 4 }}>
            <CompactSelect label="Frequência (30 dias)" value={rosterFilters.draft.frequency}
              options={rosterFilters.frequencyOptions} onChange={rosterFilters.selectFrequency} />
            {rosterFilters.frequencyStatus === "error" ? (
              <Pressable accessibilityRole="button" onPress={rosterFilters.retry}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: colors.dangerText, fontSize: 12 }}>Erro ao carregar frequência · Tentar novamente</Text>
              </Pressable>
            ) : rosterFilters.frequencyStatus === "loading" ? (
              <Text style={{ color: colors.muted, fontSize: 11 }}>Carregando frequência…</Text>
            ) : null}
          </View>
        </ScrollView>
        <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
          <Pressable accessibilityRole="button" onPress={rosterFilters.clear} suppressWebHoverFeedback style={{ minHeight: 42, paddingHorizontal: 4, justifyContent: "center" }}>
            <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "800" }}>Limpar filtros</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              rosterFilters.apply();
              exitSelectionMode();
            }}
            style={{ minWidth: 142, minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: colors.primaryBg, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ color: colors.primaryText, fontSize: 13, fontWeight: "900" }}>Aplicar filtros</Text>
          </Pressable>
        </View>
      </ModalSheet>

        <ModalSheet
          visible={screenTab === "cadastro"}
          onClose={() => requestDiscardCreateForm("alunos")}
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
            padding: 16,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: 12,
            }}
          >
            <View style={{ gap: 2 }}>
              <Text
                style={{ color: colors.text, fontSize: 20, fontWeight: "900" }}
              >
                Cadastrar aluno
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {cls?.name ?? "Turma"}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Fechar cadastro"
              onPress={() => requestDiscardCreateForm("alunos")}
              style={(state) => ({
                width: 38,
                height: 38,
                borderRadius: 19,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: state.hovered
                  ? colors.secondaryBg
                  : "transparent",
              })}
            >
              <GoAtletaIcon name="close" size={18} color={colors.text} />
            </Pressable>
          </View>
          <View style={{ flex: 1, minHeight: 0 }}>
            <ScrollView
              contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              persistentScrollbar={Platform.OS === "android"}
            >
              {!selectedExistingStudent ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 14,
                    backgroundColor: colors.card,
                    padding: 12,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <Pressable
                      onPress={() => void pickCreatePhoto("library")}
                      style={{
                        width: 72,
                        height: 72,
                        borderRadius: 36,
                        overflow: "hidden",
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.secondaryBg,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {createPhotoUrl ? (
                        <Image
                          source={{ uri: createPhotoUrl }}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
                        />
                      ) : (
                        <GoAtletaIcon
                          name="camera"
                          size={24}
                          color={colors.muted}
                        />
                      )}
                    </Pressable>
                    <View style={{ gap: 6 }}>
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 14,
                          fontWeight: "700",
                        }}
                      >
                        {createPhotoUrl ? "Alterar foto" : "Adicionar foto"}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          gap: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <Pressable
                          onPress={() => void pickCreatePhoto("library")}
                        >
                          <Text
                            style={{
                              color: colors.text,
                              fontSize: 12,
                              fontWeight: "700",
                            }}
                          >
                            Galeria
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void pickCreatePhoto("camera")}
                        >
                          <Text
                            style={{
                              color: colors.text,
                              fontSize: 12,
                              fontWeight: "700",
                            }}
                          >
                            Tirar foto
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </View>
              ) : null}

              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleCreateSection("studentData")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Dados do aluno
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {createStudentDataSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate:
                            openCreateSection === "studentData"
                              ? "180deg"
                              : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openCreateSection === "studentData" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openCreateSection === "studentData" ||
                createStudentDataAnim.isVisible ? (
                  <Animated.View
                    style={[
                      createStudentDataAnim.animatedStyle,
                      { overflow: "hidden" },
                    ]}
                  >
                    <View style={linksContentStyle}>
                      <FormFieldValidationFeedback
                        message={
                          createValidationIssue?.field === "name"
                            ? createValidationIssue.message
                            : ""
                        }
                        attempt={
                          createValidationIssue?.field === "name"
                            ? createValidationIssue.attempt
                            : 0
                        }
                      >
                        <StudentExistingAutocomplete
                          colors={colors}
                          value={createName}
                          students={organizationStudents}
                          classes={organizationClasses}
                          currentClassStudentIds={currentClassStudentIds}
                          selectedStudentId={
                            selectedExistingStudent?.student.id
                          }
                          inputRef={createNameInputRef}
                          invalid={createValidationIssue?.field === "name"}
                          onChangeText={(value) => {
                            clearCreateValidationError("name");
                            handleCreateNameChange(value);
                          }}
                          onSelect={(option) => {
                            clearCreateValidationError("name");
                            setSelectedExistingStudent(option);
                            setDuplicateNameConfirmed(false);
                            setCreateError("");
                          }}
                        />
                      </FormFieldValidationFeedback>
                      {selectedExistingStudent ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: colors.successBorder,
                            backgroundColor: colors.successBg,
                          }}
                        >
                          <GoAtletaIcon
                            name="checkmark"
                            size={15}
                            color={colors.successText}
                          />
                          <Text
                            numberOfLines={1}
                            style={{
                              flex: 1,
                              color: colors.successText,
                              fontSize: 12,
                              fontWeight: "600",
                            }}
                          >
                            {[
                              selectedExistingStudent.className,
                              selectedExistingStudent.unitName,
                            ]
                              .filter(Boolean)
                              .join(" • ")}
                          </Text>
                        </View>
                      ) : (
                        <>
                          <View
                            style={{
                              flexDirection: stackCreateContactFields
                                ? "column"
                                : "row",
                              gap: 10,
                            }}
                          >
                            <View style={{ flex: 1 }}>
                              <FormFieldValidationFeedback
                                message={
                                  createValidationIssue?.field === "birthDate"
                                    ? createValidationIssue.message
                                    : ""
                                }
                                attempt={
                                  createValidationIssue?.field === "birthDate"
                                    ? createValidationIssue.attempt
                                    : 0
                                }
                                presentation="floating"
                              >
                                <TextInput
                                  ref={createBirthDateInputRef}
                                  value={createBirthText}
                                  onChangeText={(value) => {
                                    clearCreateValidationError("birthDate");
                                    setCreateBirthText(formatBrInput(value));
                                  }}
                                  placeholder="Nascimento (DD/MM/AAAA)"
                                  placeholderTextColor={colors.placeholder}
                                  keyboardType="numeric"
                                  accessibilityLabel="Data de nascimento do aluno"
                                  style={[
                                    inputStyle(colors),
                                    getValidationFieldStyle(
                                      createValidationIssue?.field ===
                                        "birthDate",
                                      colors.dangerSolidBg,
                                    ),
                                  ]}
                                />
                              </FormFieldValidationFeedback>
                            </View>
                            <View style={{ flex: 1 }}>
                              <TextInput
                                value={createPhone}
                                onChangeText={(value) =>
                                  setCreatePhone(
                                    formatPhoneBrWithCountry(value),
                                  )
                                }
                                placeholder="+55 (DDD) 0 0000-0000"
                                placeholderTextColor={colors.placeholder}
                                keyboardType="phone-pad"
                                style={inputStyle(colors)}
                              />
                            </View>
                          </View>
                          <TextInput
                            value={createEmail}
                            onChangeText={setCreateEmail}
                            placeholder="E-mail de login (opcional)"
                            placeholderTextColor={colors.placeholder}
                            autoCapitalize="none"
                            style={inputStyle(colors)}
                          />
                        </>
                      )}
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              {!selectedExistingStudent ? (
                <>
                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 14,
                      backgroundColor: colors.card,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => toggleCreateSection("academic")}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: 14,
                            fontWeight: "700",
                          }}
                        >
                          Perfil Acadêmico
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {createAcademicSummary}
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronDown"
                        size={16}
                        color={colors.muted}
                        style={{
                          transform: [
                            {
                              rotate:
                                openCreateSection === "academic"
                                  ? "180deg"
                                  : "0deg",
                            },
                          ],
                        }}
                      />
                    </Pressable>
                    {openCreateSection === "academic" ? (
                      <View
                        style={{
                          height: 1,
                          backgroundColor: colors.border,
                          marginHorizontal: 12,
                        }}
                      />
                    ) : null}
                    {openCreateSection === "academic" ||
                    createAcademicAnim.isVisible ? (
                      <Animated.View
                        style={[
                          createAcademicAnim.animatedStyle,
                          { overflow: "hidden" },
                        ]}
                      >
                        <View style={linksContentStyle}>
                          <StudentAcademicFields
                            ra={createRa}
                            collegeCourse={createCollegeCourse}
                            onChangeRa={(value) => {
                              clearCreateValidationError("ra");
                              setCreateRa(value);
                            }}
                            onChangeCollegeCourse={setCreateCollegeCourse}
                            errors={{
                              ra:
                                createValidationIssue?.field === "ra"
                                  ? createValidationIssue.message
                                  : undefined,
                            }}
                            raInputRef={createRaInputRef}
                            validationAttempt={
                              createValidationIssue?.field === "ra"
                                ? createValidationIssue.attempt
                                : 0
                            }
                          />
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>

                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 14,
                      backgroundColor: colors.card,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => toggleCreateSection("sportProfile")}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: 14,
                            fontWeight: "700",
                          }}
                        >
                          Perfil esportivo
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {createSportSummary}
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronDown"
                        size={16}
                        color={colors.muted}
                        style={{
                          transform: [
                            {
                              rotate:
                                openCreateSection === "sportProfile"
                                  ? "180deg"
                                  : "0deg",
                            },
                          ],
                        }}
                      />
                    </Pressable>
                    {openCreateSection === "sportProfile" ? (
                      <View
                        style={{
                          height: 1,
                          backgroundColor: colors.border,
                          marginHorizontal: 12,
                        }}
                      />
                    ) : null}
                    {openCreateSection === "sportProfile" ||
                    createSportAnim.isVisible ? (
                      <Animated.View
                        style={[
                          createSportAnim.animatedStyle,
                          { overflow: "hidden" },
                        ]}
                      >
                        <View style={{ gap: 10, padding: 12 }}>
                          <View style={rowStyle}>
                            <View style={colStyle}>
                              <Text
                                style={{ color: colors.muted, fontSize: 11 }}
                              >
                                Posição principal
                              </Text>
                              <Pressable
                                onPress={() =>
                                  setCreateDropKey(
                                    createDropKey === "createPrimary"
                                      ? null
                                      : "createPrimary",
                                  )
                                }
                                style={selectFieldStyle}
                              >
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontSize: 13,
                                    fontWeight: "500",
                                  }}
                                >
                                  {getSelectDisplayValue(createPositionPrimary)}
                                </Text>
                                <GoAtletaIcon
                                  name="chevronDown"
                                  size={16}
                                  color={colors.muted}
                                  style={{
                                    transform: [
                                      {
                                        rotate:
                                          createDropKey === "createPrimary"
                                            ? "180deg"
                                            : "0deg",
                                      },
                                    ],
                                  }}
                                />
                              </Pressable>
                              {createDropKey === "createPrimary" ? (
                                <View
                                  style={{
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    borderRadius: 12,
                                    overflow: "hidden",
                                    backgroundColor: colors.card,
                                  }}
                                >
                                  {positionOptions.map((option) => (
                                    <Pressable
                                      key={`create_primary_${option}`}
                                      onPress={() => {
                                        setCreatePositionPrimary(option);
                                        setCreateDropKey(null);
                                      }}
                                      style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 10,
                                        backgroundColor:
                                          option === createPositionPrimary
                                            ? colors.secondaryBg
                                            : colors.card,
                                      }}
                                    >
                                      <Text
                                        style={{
                                          color: colors.text,
                                          fontWeight:
                                            option === createPositionPrimary
                                              ? "600"
                                              : "500",
                                        }}
                                      >
                                        {getOptionLabel(option)}
                                      </Text>
                                    </Pressable>
                                  ))}
                                </View>
                              ) : null}
                            </View>
                            <View style={colStyle}>
                              <Text
                                style={{ color: colors.muted, fontSize: 11 }}
                              >
                                Posição secundária
                              </Text>
                              <Pressable
                                onPress={() =>
                                  setCreateDropKey(
                                    createDropKey === "createSecondary"
                                      ? null
                                      : "createSecondary",
                                  )
                                }
                                style={selectFieldStyle}
                              >
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontSize: 13,
                                    fontWeight: "500",
                                  }}
                                >
                                  {getSelectDisplayValue(
                                    createPositionSecondary,
                                  )}
                                </Text>
                                <GoAtletaIcon
                                  name="chevronDown"
                                  size={16}
                                  color={colors.muted}
                                  style={{
                                    transform: [
                                      {
                                        rotate:
                                          createDropKey === "createSecondary"
                                            ? "180deg"
                                            : "0deg",
                                      },
                                    ],
                                  }}
                                />
                              </Pressable>
                              {createDropKey === "createSecondary" ? (
                                <View
                                  style={{
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    borderRadius: 12,
                                    overflow: "hidden",
                                    backgroundColor: colors.card,
                                  }}
                                >
                                  {positionOptions.map((option) => (
                                    <Pressable
                                      key={`create_secondary_${option}`}
                                      onPress={() => {
                                        setCreatePositionSecondary(option);
                                        setCreateDropKey(null);
                                      }}
                                      style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 10,
                                        backgroundColor:
                                          option === createPositionSecondary
                                            ? colors.secondaryBg
                                            : colors.card,
                                      }}
                                    >
                                      <Text
                                        style={{
                                          color: colors.text,
                                          fontWeight:
                                            option === createPositionSecondary
                                              ? "600"
                                              : "500",
                                        }}
                                      >
                                        {getOptionLabel(option)}
                                      </Text>
                                    </Pressable>
                                  ))}
                                </View>
                              ) : null}
                            </View>
                          </View>
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>

                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 14,
                      backgroundColor: colors.card,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => toggleCreateSection("documents")}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: 14,
                            fontWeight: "700",
                          }}
                        >
                          Documentos
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {createDocumentsSummary}
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronDown"
                        size={16}
                        color={colors.muted}
                        style={{
                          transform: [
                            {
                              rotate:
                                openCreateSection === "documents"
                                  ? "180deg"
                                  : "0deg",
                            },
                          ],
                        }}
                      />
                    </Pressable>
                    {openCreateSection === "documents" ? (
                      <View
                        style={{
                          height: 1,
                          backgroundColor: colors.border,
                          marginHorizontal: 12,
                        }}
                      />
                    ) : null}
                    {openCreateSection === "documents" ||
                    createDocumentsAnim.isVisible ? (
                      <Animated.View
                        style={[
                          createDocumentsAnim.animatedStyle,
                          { overflow: "hidden" },
                        ]}
                      >
                        <View style={{ gap: 10, padding: 12 }}>
                          <View style={{ flexDirection: "row", gap: 10 }}>
                            <View style={{ flex: 1 }}>
                              <TextInput
                                value={createCpf}
                                onChangeText={(v) => setCreateCpf(maskCpf(v))}
                                placeholder="CPF (opcional)"
                                placeholderTextColor={colors.placeholder}
                                keyboardType="numeric"
                                style={inputStyle(colors)}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <TextInput
                                value={createRg}
                                onChangeText={(v) => setCreateRg(formatRgBr(v))}
                                placeholder="RG (opcional)"
                                placeholderTextColor={colors.placeholder}
                                style={inputStyle(colors)}
                              />
                            </View>
                          </View>
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>

                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 14,
                      backgroundColor: colors.card,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => toggleCreateSection("health")}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: 14,
                            fontWeight: "700",
                          }}
                        >
                          Saúde
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {createHealthSummary}
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronDown"
                        size={16}
                        color={colors.muted}
                        style={{
                          transform: [
                            {
                              rotate:
                                openCreateSection === "health"
                                  ? "180deg"
                                  : "0deg",
                            },
                          ],
                        }}
                      />
                    </Pressable>
                    {openCreateSection === "health" ? (
                      <View
                        style={{
                          height: 1,
                          backgroundColor: colors.border,
                          marginHorizontal: 12,
                        }}
                      />
                    ) : null}
                    {openCreateSection === "health" ||
                    createHealthAnim.isVisible ? (
                      <Animated.View
                        style={[
                          createHealthAnim.animatedStyle,
                          { overflow: "hidden" },
                        ]}
                      >
                        <View style={{ gap: 10, padding: 12 }}>
                          <View style={rowStyle}>
                            <View style={colStyle}>
                              <Text
                                style={{ color: colors.muted, fontSize: 12 }}
                              >
                                Problema de saúde?
                              </Text>
                              <View style={{ flexDirection: "row", gap: 8 }}>
                                <Pressable
                                  onPress={() => {
                                    setCreateHealthIssue(false);
                                    setCreateHealthIssueNotes("");
                                  }}
                                  style={{
                                    paddingVertical: 6,
                                    paddingHorizontal: 14,
                                    borderRadius: 999,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    backgroundColor: !createHealthIssue
                                      ? colors.primaryBg
                                      : colors.secondaryBg,
                                  }}
                                >
                                  <Text
                                    style={{
                                      color: !createHealthIssue
                                        ? colors.primaryText
                                        : colors.text,
                                      fontWeight: "700",
                                    }}
                                  >
                                    Não
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => setCreateHealthIssue(true)}
                                  style={{
                                    paddingVertical: 6,
                                    paddingHorizontal: 14,
                                    borderRadius: 999,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    backgroundColor: createHealthIssue
                                      ? colors.primaryBg
                                      : colors.secondaryBg,
                                  }}
                                >
                                  <Text
                                    style={{
                                      color: createHealthIssue
                                        ? colors.primaryText
                                        : colors.text,
                                      fontWeight: "700",
                                    }}
                                  >
                                    Sim
                                  </Text>
                                </Pressable>
                              </View>
                            </View>

                            <View style={colStyle}>
                              <Text
                                style={{ color: colors.muted, fontSize: 12 }}
                              >
                                Uso contínuo de medicação?
                              </Text>
                              <View style={{ flexDirection: "row", gap: 8 }}>
                                <Pressable
                                  onPress={() => {
                                    setCreateMedicationUse(false);
                                    setCreateMedicationNotes("");
                                  }}
                                  style={{
                                    paddingVertical: 6,
                                    paddingHorizontal: 14,
                                    borderRadius: 999,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    backgroundColor: !createMedicationUse
                                      ? colors.primaryBg
                                      : colors.secondaryBg,
                                  }}
                                >
                                  <Text
                                    style={{
                                      color: !createMedicationUse
                                        ? colors.primaryText
                                        : colors.text,
                                      fontWeight: "700",
                                    }}
                                  >
                                    Não
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => setCreateMedicationUse(true)}
                                  style={{
                                    paddingVertical: 6,
                                    paddingHorizontal: 14,
                                    borderRadius: 999,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    backgroundColor: createMedicationUse
                                      ? colors.primaryBg
                                      : colors.secondaryBg,
                                  }}
                                >
                                  <Text
                                    style={{
                                      color: createMedicationUse
                                        ? colors.primaryText
                                        : colors.text,
                                      fontWeight: "700",
                                    }}
                                  >
                                    Sim
                                  </Text>
                                </Pressable>
                              </View>
                            </View>
                          </View>

                          {createHealthIssue ? (
                            <TextInput
                              value={createHealthIssueNotes}
                              onChangeText={setCreateHealthIssueNotes}
                              placeholder="Descreva a questão de saúde"
                              placeholderTextColor={colors.placeholder}
                              style={[
                                inputStyle(colors),
                                { minHeight: 72, textAlignVertical: "top" },
                              ]}
                              multiline
                            />
                          ) : null}
                          {createMedicationUse ? (
                            <TextInput
                              value={createMedicationNotes}
                              onChangeText={setCreateMedicationNotes}
                              placeholder="Qual medicação?"
                              placeholderTextColor={colors.placeholder}
                              style={[
                                inputStyle(colors),
                                { minHeight: 72, textAlignVertical: "top" },
                              ]}
                              multiline
                            />
                          ) : null}
                          <TextInput
                            value={createHealthObs}
                            onChangeText={setCreateHealthObs}
                            placeholder="Adicionar observações"
                            placeholderTextColor={colors.placeholder}
                            style={[
                              inputStyle(colors),
                              { minHeight: 84, textAlignVertical: "top" },
                            ]}
                            multiline
                          />
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>

                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 14,
                      backgroundColor: colors.card,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => toggleCreateSection("guardian")}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: 14,
                            fontWeight: "700",
                          }}
                        >
                          Responsável
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {createGuardianSummary}
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronDown"
                        size={16}
                        color={colors.muted}
                        style={{
                          transform: [
                            {
                              rotate:
                                openCreateSection === "guardian"
                                  ? "180deg"
                                  : "0deg",
                            },
                          ],
                        }}
                      />
                    </Pressable>
                    {openCreateSection === "guardian" ? (
                      <View
                        style={{
                          height: 1,
                          backgroundColor: colors.border,
                          marginHorizontal: 12,
                        }}
                      />
                    ) : null}
                    {openCreateSection === "guardian" ||
                    createGuardianAnim.isVisible ? (
                      <Animated.View
                        style={[
                          createGuardianAnim.animatedStyle,
                          { overflow: "hidden" },
                        ]}
                      >
                        <View style={{ gap: 10, padding: 12 }}>
                          <View style={{ flexDirection: "row", gap: 10 }}>
                            <View style={{ flex: 1 }}>
                              <TextInput
                                value={createGuardianName}
                                onChangeText={setCreateGuardianName}
                                placeholder="Responsável (opcional)"
                                placeholderTextColor={colors.placeholder}
                                style={inputStyle(colors)}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <TextInput
                                value={createGuardianPhone}
                                onChangeText={(value) =>
                                  setCreateGuardianPhone(
                                    formatPhoneBrWithCountry(value),
                                  )
                                }
                                placeholder="+55 (DDD) 0 0000-0000"
                                placeholderTextColor={colors.placeholder}
                                keyboardType="phone-pad"
                                style={inputStyle(colors)}
                              />
                            </View>
                          </View>
                          <View style={{ gap: 6 }}>
                            <Text style={{ color: colors.muted, fontSize: 11 }}>
                              Parentesco
                            </Text>
                            <Pressable
                              onPress={() =>
                                setCreateDropKey(
                                  createDropKey === "createGuardian"
                                    ? null
                                    : "createGuardian",
                                )
                              }
                              style={selectFieldStyle}
                            >
                              <Text
                                style={{
                                  color: colors.text,
                                  fontSize: 13,
                                  fontWeight: "500",
                                }}
                              >
                                {createGuardianRelation || "Selecione"}
                              </Text>
                              <GoAtletaIcon
                                name="chevronDown"
                                size={16}
                                color={colors.muted}
                                style={{
                                  transform: [
                                    {
                                      rotate:
                                        createDropKey === "createGuardian"
                                          ? "180deg"
                                          : "0deg",
                                    },
                                  ],
                                }}
                              />
                            </Pressable>
                            {createDropKey === "createGuardian" ? (
                              <View
                                style={{
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                  borderRadius: 12,
                                  overflow: "hidden",
                                  backgroundColor: colors.card,
                                }}
                              >
                                {guardianRelationOptions.map((option) => (
                                  <Pressable
                                    key={`create_guardian_${option}`}
                                    onPress={() => {
                                      setCreateGuardianRelation(option);
                                      setCreateDropKey(null);
                                    }}
                                    style={{
                                      paddingHorizontal: 12,
                                      paddingVertical: 10,
                                      backgroundColor:
                                        option === createGuardianRelation
                                          ? colors.secondaryBg
                                          : colors.card,
                                    }}
                                  >
                                    <Text
                                      style={{
                                        color: colors.text,
                                        fontWeight:
                                          option === createGuardianRelation
                                            ? "600"
                                            : "500",
                                      }}
                                    >
                                      {option}
                                    </Text>
                                  </Pressable>
                                ))}
                              </View>
                            ) : null}
                          </View>
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>

                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 14,
                      backgroundColor: colors.card,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => toggleCreateSection("links")}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontSize: 14,
                            fontWeight: "700",
                          }}
                        >
                          Vínculos esportivos
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          {createLinksSummary}
                        </Text>
                      </View>
                      <GoAtletaIcon
                        name="chevronDown"
                        size={16}
                        color={colors.muted}
                        style={{
                          transform: [
                            {
                              rotate:
                                openCreateSection === "links"
                                  ? "180deg"
                                  : "0deg",
                            },
                          ],
                        }}
                      />
                    </Pressable>
                    {openCreateSection === "links" ? (
                      <View
                        style={{
                          height: 1,
                          backgroundColor: colors.border,
                          marginHorizontal: 12,
                        }}
                      />
                    ) : null}
                    {openCreateSection === "links" ||
                    createLinksAnim.isVisible ? (
                      <Animated.View
                        style={[
                          createLinksAnim.animatedStyle,
                          { overflow: "hidden" },
                        ]}
                      >
                        <View style={{ gap: 8, padding: 12 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            {cls?.modality ? (
                              <View
                                style={{
                                  borderRadius: 999,
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                  backgroundColor: colors.secondaryBg,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                }}
                              >
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontSize: 11,
                                    fontWeight: "600",
                                  }}
                                >
                                  {getClassModalityLabel(cls.modality)}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={{ color: colors.muted, fontSize: 12 }}
                          >{`${cls?.name ?? "Sem turma"} • ${cls?.unit ?? "Sem unidade"}`}</Text>
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>
                </>
              ) : null}
            </ScrollView>
            <View
              style={{
                paddingTop: 10,
                paddingBottom: Math.max(insets.bottom + 24, 28),
                borderTopWidth: 1,
                borderTopColor: colors.border,
                gap: 8,
                backgroundColor: colors.background,
              }}
            >
              {createError ? (
                <Text style={{ color: colors.dangerText, fontSize: 12 }}>
                  {createError}
                </Text>
              ) : null}
              <Pressable
                onPress={() =>
                  void (selectedExistingStudent
                    ? addSelectedExistingStudent()
                    : createStudent())
                }
                disabled={!canSubmitCreateStudent}
                style={{
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.primaryBg,
                  backgroundColor: colors.primaryBg,
                  paddingVertical: 11,
                  alignItems: "center",
                  opacity: canSubmitCreateStudent ? 1 : 0.5,
                }}
              >
                <Text style={{ color: colors.primaryText, fontWeight: "700" }}>
                  {creatingStudent
                    ? "Salvando..."
                    : selectedExistingStudent
                      ? "Adicionar à turma"
                      : duplicateNameConfirmed
                        ? "Cadastrar mesmo assim"
                        : "Cadastrar aluno"}
                </Text>
              </Pressable>
            </View>
          </View>
        </ModalSheet>

      <ModalSheet
        visible={Boolean(duplicateReviewTarget)}
        onClose={() => setDuplicateReviewTarget(null)}
        dialogLabel="Revisar nome repetido"
        onExited={() => {
          const shouldFocus = duplicateEditorHandoff.current;
          duplicateEditorHandoff.current = false;
          if (!shouldFocus || !editingStudent || Platform.OS !== "web" || typeof document === "undefined") return;
          const button = document.getElementById("class-student-edit-close");
          if (button?.isConnected && !button.closest('[inert], [aria-hidden="true"]')) {
            button.focus({ preventScroll: true });
          }
        }}
        position="center"
        cardStyle={duplicateReviewModalCardStyle}
      >
        <StudentDuplicateReviewPrompt
          colors={colors}
          studentName={duplicateReviewTarget?.group.displayName ?? ""}
          onReview={reviewDuplicateStudent}
          onKeep={() => void keepDuplicateStudents()}
        />
      </ModalSheet>

      <ModalSheet
        visible={Boolean(editingStudent)}
        onClose={requestCloseEditModal}
        dialogLabel="Editar aluno"
        position="center"
        cardStyle={[
          editModalCardStyle,
          { height: Platform.OS === "web" ? "92%" : "96%" },
        ]}
      >
        <View
          ref={containerRef}
          style={{ flex: 1, position: "relative", minHeight: 0 }}
        >
          <View style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 10,
              }}
            >
              <Text
                style={{ color: colors.text, fontSize: 20, fontWeight: "800" }}
              >
                Editar aluno
              </Text>
              <Pressable
                nativeID="class-student-edit-close"
                accessibilityRole="button"
                accessibilityLabel="Fechar edição do aluno"
                onPress={requestCloseEditModal}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.secondaryBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView
              ref={editDetailsScroll}
              onTouchStart={() => { initialDetailSection.current = null; }}
              onScrollBeginDrag={() => { initialDetailSection.current = null; }}
              style={{ flex: 1 }}
              contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              persistentScrollbar={Platform.OS === "android"}
            >
              {editingFrequency ? (
                <View style={{ gap: 2 }}>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>Frequência nos últimos 30 dias</Text>
                  <Text style={{ color: colors.muted }}>{formatClassRosterFrequency(editingFrequency)}</Text>
                </View>
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 4,
                  paddingBottom: 2,
                }}
              >
                <Pressable
                  onPress={() => void pickStudentPhoto("library")}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 36,
                    overflow: "hidden",
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.secondaryBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {photoChanged && photoUrl ? (
                    <Image
                      source={{ uri: photoUrl }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                  ) : editingStudent &&
                    studentPhotoAccessUrls[editingStudent.id] ? (
                    <Image
                      source={{
                        uri: studentPhotoAccessUrls[editingStudent.id],
                      }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                  ) : (
                    <GoAtletaIcon
                      name="camera"
                      size={24}
                      color={colors.muted}
                    />
                  )}
                </Pressable>
                <View style={{ gap: 6 }}>
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 14,
                      fontWeight: "700",
                    }}
                  >
                    {photoUrl ? "Alterar foto" : "Adicionar foto"}
                  </Text>
                  <View
                    style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}
                  >
                    <Pressable onPress={() => void pickStudentPhoto("library")}>
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        Galeria
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => void pickStudentPhoto("camera")}>
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        Tirar foto
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("studentData")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Dados do aluno
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {studentDataSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate:
                            openSection === "studentData" ? "180deg" : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "studentData" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "studentData" || studentDataAnim.isVisible ? (
                  <Animated.View
                    style={[
                      studentDataAnim.animatedStyle,
                      { overflow: "hidden" },
                    ]}
                  >
                    <View style={{ gap: 10, padding: 12 }}>
                      <View style={rowStyle}>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            Nome do aluno
                          </Text>
                          <FormFieldValidationFeedback
                            message={
                              editValidationIssue?.field === "name"
                                ? editValidationIssue.message
                                : ""
                            }
                            attempt={
                              editValidationIssue?.field === "name"
                                ? editValidationIssue.attempt
                                : 0
                            }
                          >
                            <TextInput
                              ref={editNameInputRef}
                              value={name}
                              onChangeText={(value) => {
                                clearEditValidationError("name");
                                setName(value);
                              }}
                              placeholder="Nome"
                              placeholderTextColor={colors.placeholder}
                              accessibilityLabel="Nome do aluno"
                              style={[
                                inputStyle(colors),
                                getValidationFieldStyle(
                                  editValidationIssue?.field === "name",
                                  colors.dangerSolidBg,
                                ),
                              ]}
                            />
                          </FormFieldValidationFeedback>
                        </View>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            E-mail de login
                          </Text>
                          <TextInput
                            value={email}
                            onChangeText={setEmail}
                            placeholder="email@exemplo.com"
                            placeholderTextColor={colors.placeholder}
                            style={inputStyle(colors)}
                          />
                        </View>
                      </View>

                      <View style={rowStyle}>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            Nascimento
                          </Text>
                          <FormFieldValidationFeedback
                            message={
                              editValidationIssue?.field === "birthDate"
                                ? editValidationIssue.message
                                : ""
                            }
                            attempt={
                              editValidationIssue?.field === "birthDate"
                                ? editValidationIssue.attempt
                                : 0
                            }
                          >
                            <TextInput
                              ref={editBirthDateInputRef}
                              value={birthText}
                              onChangeText={(value) => {
                                clearEditValidationError("birthDate");
                                const formatted = formatBrInput(value);
                                setBirthText(formatted);
                                const iso = brToIso(formatted);
                                if (iso) setBirthIso(iso);
                                if (!formatted) setBirthIso("");
                              }}
                              placeholder="DD/MM/AAAA"
                              placeholderTextColor={colors.placeholder}
                              accessibilityLabel="Data de nascimento do aluno"
                              style={[
                                inputStyle(colors),
                                getValidationFieldStyle(
                                  editValidationIssue?.field === "birthDate",
                                  colors.dangerSolidBg,
                                ),
                              ]}
                              keyboardType="numeric"
                            />
                          </FormFieldValidationFeedback>
                        </View>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            Telefone do aluno
                          </Text>
                          <TextInput
                            value={phone}
                            onChangeText={(value) =>
                              setPhone(formatPhoneBrWithCountry(value))
                            }
                            placeholder="+55 (DDD) 0 0000-0000"
                            placeholderTextColor={colors.placeholder}
                            style={inputStyle(colors)}
                            keyboardType="phone-pad"
                          />
                        </View>
                      </View>
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("academic")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Perfil Acadêmico
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {academicSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate:
                            openSection === "academic" ? "180deg" : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "academic" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "academic" || academicAnim.isVisible ? (
                  <Animated.View
                    style={[academicAnim.animatedStyle, { overflow: "hidden" }]}
                  >
                    <View style={{ gap: 10, padding: 12 }}>
                      <StudentAcademicFields
                        ra={ra}
                        collegeCourse={collegeCourse}
                        onChangeRa={(value) => {
                          clearEditValidationError("ra");
                          setRa(normalizeRaDigits(value));
                          setDocumentsError((prev) => ({
                            ...prev,
                            ra: undefined,
                          }));
                        }}
                        onChangeCollegeCourse={setCollegeCourse}
                        errors={documentsError}
                        raInputRef={editRaInputRef}
                        validationAttempt={
                          editValidationIssue?.field === "ra"
                            ? editValidationIssue.attempt
                            : 0
                        }
                      />
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("documents")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Documentos
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {documentsSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate:
                            openSection === "documents" ? "180deg" : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "documents" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "documents" || documentsAnim.isVisible ? (
                  <Animated.View
                    style={[
                      documentsAnim.animatedStyle,
                      { overflow: "hidden" },
                    ]}
                  >
                    <View style={{ gap: 10, padding: 12 }}>
                      <StudentDocumentsFields
                        cpfDisplay={cpfDisplay}
                        rg={rgDocument}
                        onChangeCpf={(value) => {
                          setCpfWasEdited(true);
                          setCpfDisplay(value);
                          setCpfRevealedValue(null);
                          setIsCpfVisible(false);
                          setCpfRevealUnavailable(false);
                          setDocumentsError((prev) => ({
                            ...prev,
                            cpf: undefined,
                          }));
                        }}
                        onChangeRg={setRgDocument}
                        showRevealCpfButton={Boolean(
                          editingStudent && canRevealCpf,
                        )}
                        isCpfVisible={isCpfVisible}
                        revealCpfBusy={revealCpfBusy}
                        onRevealCpf={() => void revealCpf()}
                        errors={documentsError}
                      />
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("sportProfile")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Perfil esportivo
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {sportSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate:
                            openSection === "sportProfile" ? "180deg" : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "sportProfile" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "sportProfile" || sportAnim.isVisible ? (
                  <Animated.View
                    style={[sportAnim.animatedStyle, { overflow: "hidden" }]}
                  >
                    <View style={{ gap: 10, padding: 12 }}>
                      <View style={{ gap: 4 }}>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          Modalidade que pratica
                        </Text>
                        <View style={selectFieldStyle}>
                          <Text
                            style={{
                              color: colors.text,
                              fontSize: 13,
                              fontWeight: "500",
                            }}
                          >
                            {getClassModalityLabel(cls?.modality ?? "voleibol")}
                          </Text>
                        </View>
                      </View>
                      <View style={{ gap: 4 }}>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          Posições que joga
                        </Text>
                        <Pressable
                          onPress={() =>
                            setShowPositionPicker((current) => !current)
                          }
                          style={selectFieldStyle}
                        >
                          <Text
                            style={{
                              color: colors.text,
                              fontSize: 13,
                              fontWeight: "700",
                            }}
                          >
                            {sportSummary}
                          </Text>
                          <GoAtletaIcon
                            name="chevronDown"
                            size={16}
                            color={colors.muted}
                            style={{
                              transform: [
                                {
                                  rotate: showPositionPicker
                                    ? "180deg"
                                    : "0deg",
                                },
                              ],
                            }}
                          />
                        </Pressable>
                        {positionPickerAnim.isVisible ? (
                          <Animated.View
                            style={[
                              positionPickerAnim.animatedStyle,
                              { overflow: "hidden" },
                            ]}
                          >
                            <View
                              style={{
                                maxHeight: 190,
                                borderWidth: 1,
                                borderColor: colors.border,
                                borderRadius: 12,
                                backgroundColor: colors.card,
                                overflow: "hidden",
                              }}
                            >
                              <ScrollView
                                nestedScrollEnabled
                                showsVerticalScrollIndicator
                                contentContainerStyle={{ padding: 6, gap: 4 }}
                              >
                                {positionOptions
                                  .filter(
                                    (position) => position !== "indefinido",
                                  )
                                  .map((position, index) => {
                                    const active =
                                      selectedPositions.includes(position);
                                    return (
                                      <StudentMultiSelectOption
                                        key={position}
                                        label={getOptionLabel(position)}
                                        value={position}
                                        active={active}
                                        onToggle={(value) => {
                                          const next = active
                                            ? selectedPositions.filter(
                                                (item) => item !== value,
                                              )
                                            : [
                                                ...selectedPositions.filter(
                                                  (item) => item !== value,
                                                ),
                                                value,
                                              ].slice(-2);
                                          setPrimaryPos(next[0] ?? "");
                                          setSecondaryPos(next[1] ?? "");
                                        }}
                                        isFirst={index === 0}
                                        compact
                                      />
                                    );
                                  })}
                              </ScrollView>
                            </View>
                          </Animated.View>
                        ) : null}
                      </View>
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              <View
                onLayout={(event) => scrollToInitialDetail("health", event.nativeEvent.layout.y)}
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("health")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Saúde
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {healthSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate: openSection === "health" ? "180deg" : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "health" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "health" || healthAnim.isVisible ? (
                  <Animated.View
                    style={[healthAnim.animatedStyle, { overflow: "hidden" }]}
                  >
                    <View style={{ gap: 10, padding: 12 }}>
                      <View style={rowStyle}>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 12 }}>
                            Problema de saúde?
                          </Text>
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <Pressable
                              onPress={() => {
                                setHealthIssue(false);
                                setHealthIssueNotes("");
                              }}
                              style={{
                                paddingVertical: 6,
                                paddingHorizontal: 14,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: !healthIssue
                                  ? colors.primaryBg
                                  : colors.secondaryBg,
                              }}
                            >
                              <Text
                                style={{
                                  color: !healthIssue
                                    ? colors.primaryText
                                    : colors.text,
                                  fontWeight: "700",
                                }}
                              >
                                Não
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setHealthIssue(true)}
                              style={{
                                paddingVertical: 6,
                                paddingHorizontal: 14,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: healthIssue
                                  ? colors.primaryBg
                                  : colors.secondaryBg,
                              }}
                            >
                              <Text
                                style={{
                                  color: healthIssue
                                    ? colors.primaryText
                                    : colors.text,
                                  fontWeight: "700",
                                }}
                              >
                                Sim
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 12 }}>
                            Uso contínuo de medicação?
                          </Text>
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <Pressable
                              onPress={() => {
                                setMedicationUse(false);
                                setMedicationNotes("");
                              }}
                              style={{
                                paddingVertical: 6,
                                paddingHorizontal: 14,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: !medicationUse
                                  ? colors.primaryBg
                                  : colors.secondaryBg,
                              }}
                            >
                              <Text
                                style={{
                                  color: !medicationUse
                                    ? colors.primaryText
                                    : colors.text,
                                  fontWeight: "700",
                                }}
                              >
                                Não
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setMedicationUse(true)}
                              style={{
                                paddingVertical: 6,
                                paddingHorizontal: 14,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: medicationUse
                                  ? colors.primaryBg
                                  : colors.secondaryBg,
                              }}
                            >
                              <Text
                                style={{
                                  color: medicationUse
                                    ? colors.primaryText
                                    : colors.text,
                                  fontWeight: "700",
                                }}
                              >
                                Sim
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      </View>
                      {healthIssue ? (
                        <TextInput
                          value={healthIssueNotes}
                          onChangeText={setHealthIssueNotes}
                          placeholder="Descreva a questão de saúde"
                          placeholderTextColor={colors.placeholder}
                          style={[
                            inputStyle(colors),
                            { minHeight: 72, textAlignVertical: "top" },
                          ]}
                          multiline
                        />
                      ) : null}
                      {medicationUse ? (
                        <TextInput
                          value={medicationNotes}
                          onChangeText={setMedicationNotes}
                          placeholder="Qual medicação?"
                          placeholderTextColor={colors.placeholder}
                          style={[
                            inputStyle(colors),
                            { minHeight: 72, textAlignVertical: "top" },
                          ]}
                          multiline
                        />
                      ) : null}
                      <TextInput
                        value={healthObs}
                        onChangeText={setHealthObs}
                        placeholder="Adicionar observações"
                        placeholderTextColor={colors.placeholder}
                        style={[
                          inputStyle(colors),
                          { minHeight: 84, textAlignVertical: "top" },
                        ]}
                        multiline
                      />

                      {editingIntake ? (
                        <View style={{ gap: 8 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            {editingIntake.riskStatus !== "apto" ? (
                              <View
                                style={{
                                  borderRadius: 999,
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                  backgroundColor:
                                    riskBadgePalette[editingIntake.riskStatus]
                                      .bg,
                                }}
                              >
                                <Text
                                  style={{
                                    color:
                                      riskBadgePalette[editingIntake.riskStatus]
                                        .text,
                                    fontSize: 11,
                                    fontWeight: "700",
                                  }}
                                >
                                  {
                                    riskBadgePalette[editingIntake.riskStatus]
                                      .label
                                  }
                                </Text>
                              </View>
                            ) : null}
                            {healthBadgeItems.map((item) => (
                              <View
                                key={item}
                                style={{
                                  borderRadius: 999,
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                  backgroundColor: colors.secondaryBg,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                }}
                              >
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontSize: 11,
                                    fontWeight: "600",
                                  }}
                                >
                                  {item}
                                </Text>
                              </View>
                            ))}
                          </View>
                          {editingIntake.notes ? (
                            <Text
                              style={{ color: colors.muted, fontSize: 12 }}
                              numberOfLines={2}
                            >
                              {editingIntake.notes}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("guardian")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Responsável
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {guardianSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        {
                          rotate:
                            openSection === "guardian" ? "180deg" : "0deg",
                        },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "guardian" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "guardian" || guardianAnim.isVisible ? (
                  <Animated.View
                    style={[guardianAnim.animatedStyle, { overflow: "hidden" }]}
                  >
                    <View style={{ gap: 10, padding: 12 }}>
                      <View style={rowStyle}>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            Nome do responsável
                          </Text>
                          <TextInput
                            value={guardianName}
                            onChangeText={setGuardianName}
                            placeholder="Responsável"
                            placeholderTextColor={colors.placeholder}
                            style={inputStyle(colors)}
                          />
                        </View>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            Telefone do responsável
                          </Text>
                          <TextInput
                            value={guardianPhone}
                            onChangeText={(value) =>
                              setGuardianPhone(formatPhoneBrWithCountry(value))
                            }
                            placeholder="+55 (DDD) 0 0000-0000"
                            placeholderTextColor={colors.placeholder}
                            keyboardType="phone-pad"
                            style={inputStyle(colors)}
                          />
                        </View>
                      </View>
                      <View style={{ gap: 4 }}>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          Parentesco
                        </Text>
                        <Pressable
                          onPress={() =>
                            setShowGuardianRelationPicker((current) => !current)
                          }
                          style={selectFieldStyle}
                        >
                          <Text
                            style={{
                              color: colors.text,
                              fontSize: 13,
                              fontWeight: "500",
                            }}
                          >
                            {guardianRelation || "Selecione"}
                          </Text>
                          <GoAtletaIcon
                            name="chevronDown"
                            size={16}
                            color={colors.muted}
                            style={{
                              transform: [
                                {
                                  rotate: showGuardianRelationPicker
                                    ? "180deg"
                                    : "0deg",
                                },
                              ],
                            }}
                          />
                        </Pressable>
                        {guardianRelationPickerAnim.isVisible ? (
                          <Animated.View
                            style={[
                              guardianRelationPickerAnim.animatedStyle,
                              { overflow: "hidden" },
                            ]}
                          >
                            <View
                              style={{
                                maxHeight: 160,
                                borderWidth: 1,
                                borderColor: colors.border,
                                borderRadius: 12,
                                backgroundColor: colors.card,
                                overflow: "hidden",
                              }}
                            >
                              <ScrollView
                                nestedScrollEnabled
                                showsVerticalScrollIndicator
                                contentContainerStyle={{ padding: 6, gap: 4 }}
                              >
                                {guardianRelationOptions.map((item, index) => (
                                  <StudentSelectOption
                                    key={item}
                                    label={item}
                                    value={item}
                                    active={item === guardianRelation}
                                    onSelect={(value) => {
                                      setGuardianRelation(value);
                                      setShowGuardianRelationPicker(false);
                                    }}
                                    isFirst={index === 0}
                                  />
                                ))}
                              </ScrollView>
                            </View>
                          </Animated.View>
                        ) : null}
                      </View>
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              <View
                onLayout={(event) => scrollToInitialDetail("links", event.nativeEvent.layout.y)}
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => toggleSection("links")}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      Turma e unidade
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      {linksSummary}
                    </Text>
                  </View>
                  <GoAtletaIcon
                    name="chevronDown"
                    size={16}
                    color={colors.muted}
                    style={{
                      transform: [
                        { rotate: openSection === "links" ? "180deg" : "0deg" },
                      ],
                    }}
                  />
                </Pressable>
                {openSection === "links" ? (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.border,
                      marginHorizontal: 12,
                    }}
                  />
                ) : null}
                {openSection === "links" || linksAnim.isVisible ? (
                  <Animated.View
                    style={[linksAnim.animatedStyle, { overflow: "hidden" }]}
                  >
                    <View style={linksContentStyle}>
                      <View style={rowStyle}>
                        <View style={colStyle}>
                          <Text style={linksLabelStyle}>Unidade</Text>
                          <Pressable
                            onPress={() =>
                              setShowEditUnitPicker((current) => !current)
                            }
                            style={selectFieldStyle}
                          >
                            <Text style={linksValueStyle}>
                              {editUnitFilters.length === 1
                                ? editUnitFilters[0]
                                : editUnitFilters.length
                                  ? `${editUnitFilters.length} unidades`
                                  : "Todas as unidades"}
                            </Text>
                            <GoAtletaIcon
                              name="chevronDown"
                              size={16}
                              color={colors.muted}
                              style={editUnitChevronStyle}
                            />
                          </Pressable>
                          {editUnitPickerAnim.isVisible ? (
                            <Animated.View
                              style={[
                                editUnitPickerAnim.animatedStyle,
                                { overflow: "hidden" },
                              ]}
                            >
                              <View
                                style={{
                                  maxHeight: 142,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                  borderRadius: 12,
                                  backgroundColor: colors.card,
                                  overflow: "hidden",
                                }}
                              >
                                <ScrollView
                                  nestedScrollEnabled
                                  showsVerticalScrollIndicator
                                  contentContainerStyle={{ padding: 6, gap: 4 }}
                                >
                                  {editUnitOptions.map((unit, index) => (
                                    <StudentMultiSelectOption
                                      key={unit}
                                      label={unit}
                                      value={unit}
                                      active={editUnitFilters.includes(unit)}
                                      onToggle={(value) => {
                                        setEditUnitFilters((current) =>
                                          current.includes(value)
                                            ? current.filter(
                                                (item) => item !== value,
                                              )
                                            : [...current, value],
                                        );
                                      }}
                                      isFirst={index === 0}
                                      compact
                                    />
                                  ))}
                                </ScrollView>
                              </View>
                            </Animated.View>
                          ) : null}
                        </View>
                        <View style={colStyle}>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>
                            Turma
                          </Text>
                          <FormFieldValidationFeedback
                            message={
                              editValidationIssue?.field === "classes"
                                ? editValidationIssue.message
                                : ""
                            }
                            attempt={
                              editValidationIssue?.field === "classes"
                                ? editValidationIssue.attempt
                                : 0
                            }
                          >
                            <Pressable
                              onPress={() =>
                                setShowEditClassPicker((current) => !current)
                              }
                              style={[
                                selectFieldStyle,
                                getValidationFieldStyle(
                                  editValidationIssue?.field === "classes",
                                  colors.dangerSolidBg,
                                ),
                              ]}
                            >
                              <Text
                                style={{
                                  color: colors.text,
                                  fontSize: 13,
                                  fontWeight: "700",
                                }}
                              >
                                {selectedEditClasses.length === 1
                                  ? `${selectedEditClasses[0].name} (${classGenderLabel[selectedEditClasses[0].gender]})`
                                  : selectedEditClasses.length
                                    ? `${selectedEditClasses.length} turmas`
                                    : "Selecione"}
                              </Text>
                              <GoAtletaIcon
                                name="chevronDown"
                                size={16}
                                color={colors.muted}
                                style={{
                                  transform: [
                                    {
                                      rotate: showEditClassPicker
                                        ? "180deg"
                                        : "0deg",
                                    },
                                  ],
                                }}
                              />
                            </Pressable>
                          </FormFieldValidationFeedback>
                          {editClassPickerAnim.isVisible ? (
                            <Animated.View
                              style={[
                                editClassPickerAnim.animatedStyle,
                                { overflow: "hidden" },
                              ]}
                            >
                              <View
                                style={{
                                  maxHeight: 142,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                  borderRadius: 12,
                                  backgroundColor: colors.card,
                                  overflow: "hidden",
                                }}
                              >
                                <ScrollView
                                  nestedScrollEnabled
                                  showsVerticalScrollIndicator
                                  contentContainerStyle={{ padding: 6, gap: 4 }}
                                >
                                  {editClassOptions.map((item, index) => (
                                    <StudentMultiSelectOption
                                      key={item.id}
                                      label={`${item.name} (${classGenderLabel[item.gender]})`}
                                      value={item.id}
                                      active={editClassIds.includes(item.id)}
                                      onToggle={(value) => {
                                        clearEditValidationError("classes");
                                        setEditClassIds((current) =>
                                          current.includes(value)
                                            ? current.filter(
                                                (id) => id !== value,
                                              )
                                            : [...current, value],
                                        );
                                      }}
                                      isFirst={index === 0}
                                      compact
                                    />
                                  ))}
                                </ScrollView>
                              </View>
                            </Animated.View>
                          ) : null}
                        </View>
                      </View>
                      <View style={linksTagsStyle}>
                        {selectedEditClasses.map((item) => (
                          <View key={item.id} style={linksTagStyle}>
                            <Text
                              style={linksTagTextStyle}
                            >{`${item.name} • ${item.unit}`}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </Animated.View>
                ) : null}
              </View>

              {editingStudent?.membershipStatus === "inactive" ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void reactivateEditingStudent()}
                  disabled={saving || photoSaving || reactivating}
                  style={{
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.successText,
                    backgroundColor: colors.successBg,
                    paddingVertical: 10,
                    alignItems: "center",
                    opacity: saving || photoSaving || reactivating ? 0.45 : 1,
                  }}
                >
                  <Text style={{ color: colors.successText, fontWeight: "700" }}>
                    {reactivating ? "Reativando..." : "Reativar aluno"}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (editingStudent) {
                      requestStudentInactivation([editingStudent]);
                    }
                  }}
                  disabled={!editingStudent || saving || inactivationSaving}
                  style={{
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.warningText,
                    backgroundColor: colors.warningBg,
                    paddingVertical: 10,
                    alignItems: "center",
                    opacity:
                      !editingStudent || saving || inactivationSaving ? 0.45 : 1,
                  }}
                >
                  <Text
                    style={{
                      color: colors.warningText,
                      fontWeight: "700",
                    }}
                  >
                    Inativar aluno
                  </Text>
                </Pressable>
              )}
            </ScrollView>

            <View
              style={{
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}
            >
              <Pressable
                onPress={() => void save()}
                disabled={saving || photoSaving || reactivating || !isEditDirty}
                style={{
                  borderRadius: 12,
                  backgroundColor: colors.primaryBg,
                  paddingVertical: 11,
                  alignItems: "center",
                  opacity:
                    saving || photoSaving || reactivating ? 0.7 : !isEditDirty ? 0.45 : 1,
                }}
              >
                <Text
                  style={{
                    color: colors.primaryText,
                    fontWeight: "700",
                  }}
                >
                  {saving || photoSaving ? "Salvando..." : "Salvar"}
                </Text>
              </Pressable>
            </View>
          </View>

          <AnchoredDropdown
            visible={dropdownVisible}
            layout={activeLayout}
            container={container}
            animationStyle={dropdownAnimatedStyle}
            zIndex={420}
            maxHeight={180}
            nestedScrollEnabled
            onRequestClose={closeDropdown}
            showVerticalScrollIndicator
            scrollContentStyle={{ padding: 8, gap: 6 }}
          >
            {activeOptions.map((opt, index) => (
              <AnchoredDropdownOption
                key={`${opt}-${index}`}
                active={opt === activeValue}
                onPress={() => onSelect(opt)}
              >
                <Text
                  style={{
                    color:
                      opt === activeValue ? colors.primaryText : colors.text,
                    fontSize: 14,
                    fontWeight: opt === activeValue ? "700" : "500",
                  }}
                >
                  {getOptionLabel(opt)}
                </Text>
              </AnchoredDropdownOption>
            ))}
          </AnchoredDropdown>
        </View>
      </ModalSheet>

      <ModalSheet
        visible={inactivationTargets.length > 0}
        dialogLabel={inactivationTargets.length === 1 ? "Inativar aluno" : "Inativar alunos"}
        onClose={closeInactivationModal}
        position="center"
        overlayZIndex={19000}
        cardStyle={inactivationModalCardStyle}
      >
        <AndroidFormScroll>
        <View style={{ gap: 14 }}>
          <View style={{ gap: 4 }}>
            <Text
              style={{ color: colors.text, fontSize: 18, fontWeight: "800" }}
            >
              {inactivationTargets.length === 1
                ? "Inativar aluno"
                : `Inativar ${inactivationTargets.length} alunos`}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
              O cadastro e o histórico serão preservados. O motivo ficará
              registrado na Gestão.
            </Text>
          </View>

          <View style={{ gap: 6 }}>
            <Text
              style={{ color: colors.text, fontSize: 12, fontWeight: "800" }}
            >
              Motivo da inativação
            </Text>
            <TextInput
              value={inactivationReason}
              onChangeText={(value) => {
                setInactivationReason(value);
                if (inactivationError) setInactivationError("");
              }}
              editable={!inactivationSaving}
              multiline
              maxLength={240}
              textAlignVertical="top"
              placeholder="Ex.: mudança de turma, pausa ou desligamento"
              placeholderTextColor={colors.placeholder}
              style={[
                inputStyle(colors),
                {
                  minHeight: 96,
                  paddingTop: 12,
                  paddingBottom: 12,
                },
              ]}
            />
            <Text
              style={{ color: colors.muted, fontSize: 11, textAlign: "right" }}
            >
              {inactivationReason.length}/240
            </Text>
            {inactivationError ? (
              <Text
                style={{
                  color: colors.dangerText,
                  fontSize: 12,
                  fontWeight: "600",
                }}
              >
                {inactivationError}
              </Text>
            ) : null}
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              onPress={closeInactivationModal}
              disabled={inactivationSaving}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
                alignItems: "center",
                justifyContent: "center",
                opacity: inactivationSaving ? 0.55 : 1,
              }}
            >
              <Text style={{ color: colors.text, fontWeight: "700" }}>
                Cancelar
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void confirmStudentInactivation()}
              disabled={inactivationSaving || !inactivationReason.trim()}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 12,
                backgroundColor: colors.warningBg,
                borderWidth: 1,
                borderColor: colors.warningText,
                alignItems: "center",
                justifyContent: "center",
                opacity:
                  inactivationSaving || !inactivationReason.trim() ? 0.55 : 1,
              }}
            >
              <Text style={{ color: colors.warningText, fontWeight: "800" }}>
                {inactivationSaving ? "Inativando..." : "Inativar"}
              </Text>
            </Pressable>
          </View>
        </View>
        </AndroidFormScroll>
      </ModalSheet>

      <ModalSheet
        visible={showMoveClassModal}
        dialogLabel="Mover alunos"
        onClose={closeMoveClassModal}
        position="center"
        overlayZIndex={18800}
        cardStyle={moveModalCardStyle}
      >
        <View style={{ gap: 10 }}>
          <View style={{ gap: 4 }}>
            <Text
              style={{ color: colors.text, fontSize: 18, fontWeight: "800" }}
            >
              Mover alunos
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Selecione a turma de destino para {selectedStudents.length}{" "}
              aluno(s).
            </Text>
          </View>

          <TextInput
            value={moveClassSearch}
            onChangeText={setMoveClassSearch}
            placeholder="Buscar turma"
            placeholderTextColor={colors.placeholder}
            style={inputStyle(colors)}
          />

          {moveClassError ? (
            <Text
              style={{
                color: colors.dangerText,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              {moveClassError}
            </Text>
          ) : null}

          {moveClassesLoading ? (
            <View style={{ paddingVertical: 14, alignItems: "center" }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                Carregando turmas...
              </Text>
            </View>
          ) : filteredMoveClasses.length ? (
            <FlatList
              data={filteredMoveClasses}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: Platform.OS === "web" ? 420 : 360 }}
              contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              persistentScrollbar={Platform.OS === "android"}
              renderItem={({ item }) => {
                const active = item.id === selectedMoveClassId;
                return (
                  <Pressable
                    onPress={() => setSelectedMoveClassId(item.id)}
                    style={{
                      borderWidth: 1,
                      borderColor: active ? colors.primaryBg : colors.border,
                      backgroundColor: active
                        ? colors.secondaryBg
                        : colors.card,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      gap: 2,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? colors.primaryText : colors.text,
                        fontSize: 14,
                        fontWeight: "800",
                      }}
                    >
                      {item.name}
                    </Text>
                    <Text
                      style={{
                        color: active ? colors.primaryText : colors.muted,
                        fontSize: 12,
                      }}
                    >
                      {formatMoveClassLabel(item)}
                    </Text>
                  </Pressable>
                );
              }}
            />
          ) : (
            <View style={{ paddingVertical: 14, alignItems: "center" }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                Nenhuma outra turma encontrada.
              </Text>
            </View>
          )}

          <View
            style={{
              flexDirection: "row",
              gap: 10,
              justifyContent: "flex-end",
            }}
          >
            <Pressable
              onPress={closeMoveClassModal}
              accessibilityRole="button"
              style={{
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
              }}
            >
              <Text style={{ color: colors.text, fontWeight: "700" }}>
                Cancelar
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleConfirmMoveSelectedStudents()}
              accessibilityRole="button"
              disabled={!selectedMoveClassId || !selectedStudents.length}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: colors.primaryBg,
                opacity:
                  !selectedMoveClassId || !selectedStudents.length ? 0.45 : 1,
              }}
            >
              <Text style={{ color: colors.primaryText, fontWeight: "700" }}>
                Mover {selectedStudents.length} aluno(s)
              </Text>
            </Pressable>
          </View>
        </View>
      </ModalSheet>

      <WebCameraCaptureModal
        visible={cameraCaptureTarget !== null}
        initialFacing="back"
        captureQuality={0.85}
        onClose={() => setCameraCaptureTarget(null)}
        onCapture={({ uri, mimeType }) => {
          if (cameraCaptureTarget === "create") {
            setCreatePhotoUrl(uri);
            setCreatePhotoMimeType(mimeType);
            return;
          }
          setPhotoUrl(uri);
          setPhotoMimeType(mimeType);
          setPhotoChanged(true);
        }}
      />

      <StudentPhotoViewerModal
        visible={photoPreview !== null}
        name={photoPreview?.name}
        uri={photoPreview?.uri}
        onClose={() => setPhotoPreview(null)}
      />

      <ConfirmCloseOverlay
        visible={showEditCloseConfirm}
        title="Sair sem salvar?"
        message="Você tem alterações não salvas."
        confirmLabel="Descartar"
        cancelLabel="Continuar"
        onConfirm={closeEditModal}
        onCancel={() => setShowEditCloseConfirm(false)}
      />
      <ConfirmCloseOverlay
        visible={showCreateCloseConfirm}
        title="Sair sem salvar?"
        message="Você tem alterações não salvas no cadastro."
        confirmLabel="Descartar"
        cancelLabel="Continuar"
        onConfirm={confirmCreateDiscard}
        onCancel={closeCreateDiscardConfirm}
      />
    </SafeAreaView>
  );
}
