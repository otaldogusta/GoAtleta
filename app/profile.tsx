import { StaffProfilePage } from "../src/screens/coordination/StaffProfilePage";
import { StudentClassHistoryTab } from "../src/screens/students/StudentClassHistoryTab";
import { PersonProfilePage } from "../src/screens/profiles/PersonProfilePage";
import { useOptionalCopilotOpen } from "../src/copilot/CopilotProvider";
import { usesProfileAssistantButton } from "../src/copilot/route-visibility";
import { listClassStaffByClassIds } from "../src/api/class-responsibles";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { canUseProfilePreview } from "../src/dev/profile-preview-access";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useNavigation, usePathname, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { registerPendingEditsNavigation } from "../src/navigation/pending-edits-navigation";
import { registerBrowserPendingEdits } from "../src/navigation/browser-pending-edits";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import type { ScrollViewProps } from "react-native";
import CountryList, { type Country } from "country-list-with-dial-code-and-flag";

// perf-check: ignore-inline-row-style - compact mapped form controls require live theme and selection colors; lists are bounded and non-virtualized.
import { Alert, AppState, Animated, BackHandler, LayoutAnimation, Modal, Platform, View, useWindowDimensions } from "react-native";
import { ScrollView, TextInput, KeyboardFieldBox } from "../src/ui/KeyboardAwareFields";
import { OperationalText as Text } from "../src/ui/OperationalText";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";


import type { AthletePosition, ClassGroup } from "../src/core/models";

import { useAuth } from "../src/auth/auth";
import {
  getConfirmedPhone,
  getPhoneVerificationTarget,
  getPhoneVerificationRetrySeconds,
  PHONE_VERIFICATION_RESEND_DELAY_MS,
} from "../src/auth/phone-verification";
import { canSafelyUnlinkProvider } from "../src/auth/identity-linking";
import { saveSession } from "../src/auth/session";
import { BackTitleHeader } from "../src/components/ui/BackTitleHeader";
import { ProfileAvatarPhoto } from "../src/screens/profiles/ProfileAvatarPhoto";
import { ProfileEditorFields, ProfileEditorFooter, ProfileEditorFrame, ProfileEditorHeader, ProfileEditorPhoto, ProfileEditorSaveButton, ProfileEditorTabs } from "../src/screens/profiles/ProfileEditorLayout";
import { ResponsiveGrid } from "../src/components/ui/ResponsiveGrid";
import { ResponsivePage } from "../src/components/ui/ResponsivePage";

import { useRole } from "../src/auth/role";
import { resolveProfileInstitution } from "../src/screens/student/profile-institution";

import { ENABLE_SOCIAL_LOGIN } from "../src/api/config";
import { getMyProfilePhoto, setMyProfilePhoto } from "../src/api/profile-photo";
import { ProfilePhotoCropEditor } from "../src/screens/profiles/ProfilePhotoCropEditor";
import { ProfileImageAction, ProfileImageSheet, ProfileImageSources } from "../src/screens/profiles/ProfileImageSheet";
import { cropProfilePhoto, type ProfilePhotoCrop } from "../src/utils/profile-photo";
import {
  getMyProfessionalProfile,
  saveMyProfessionalProfile,
} from "../src/api/professional-profile";
import {
    PROFILE_PHOTO_SIZE_ERROR,
    removeMyProfilePhotoObject,
    uploadMyProfilePhoto,
} from "../src/api/profile-photo-storage";
import {
    getStudentPhotoAccessUrl,
    removeStudentPhotoObject,
    uploadStudentPhoto,
} from "../src/api/student-photo-storage";
import { deleteMyAccount } from "../src/api/account-deletion";
import {
  ACCOUNT_DELETION_CONFIRMATION,
  isAccountDeletionConfirmationValid,
} from "../src/core/account-deletion";
import { resolveEffectiveProfile } from "../src/core/effective-profile";
import {
  getPasswordChangeValidationError,
  normalizeSecurityContactEmail,
} from "../src/core/account-security";
import {
  PROFILE_NAME_FALLBACK,
  getProfileNameValidationError,
  normalizeProfileName,
  resolveProfileDisplayName,
} from "../src/core/profile-name";
import { getClasses } from "../src/db/seed";
import { updateStudent } from "../src/db/students";
import { setMyStudentPhoto } from "../src/api/student-self-photo";
import { saveMyStudentPersonalProfile } from "../src/api/student-self-personal-profile";
import { useStudentProfilePhoto } from "../src/hooks/use-student-profile-photo";
import {
  canManageGlobalAcademicKnowledge,
  disconnectPersonalAcademicDrive,
  getPersonalAcademicDriveOAuthStatus,
  startPersonalAcademicDriveOAuth,
  syncPersonalAcademicDrive,
  type AcademicDriveOAuthStatus,
} from "../src/db/academic-knowledge";
import { navigateBackOrReplace } from "../src/navigation/safe-router";
import { useTrainerRouteScope } from "../src/navigation/use-trainer-route-scope";
import { useOrganization } from "../src/providers/organization-context";
import { changeNativeNotificationPermission, readNativeNotificationPermission } from "../src/push/native-permission";
import {
  disableWebPush,
  enableWebPush,
  getWebNotificationPermission,
  getWebPushStatus,
  type WebPushStatus,
} from "../src/push/web-notifications";
import { useBiometricLock } from "../src/security/biometric-lock";
import { isBiometricsSupported, promptBiometrics } from "../src/security/biometrics";
import { useAppTheme } from "../src/ui/app-theme";
import { FloatingSaveBar } from "../src/ui/FloatingSaveBar";
import { AnimatedFieldDetails } from "../src/ui/AnimatedFieldDetails";
import { PostalAddressField } from "../src/ui/PostalAddressField";
import { maskCpf, maskCpfSafe, normalizeCpfDigits, validateCpf } from "../src/utils/cpf";
import { PositionPicker } from "../src/ui/PositionPicker";
import { CLASS_MODALITY_OPTIONS } from "../src/core/class-modality";
import { useAthleteModalities } from "../src/screens/student/useAthleteModalities";
import { SportInterestChips } from "../src/screens/students/components/SportInterestChips";
import { useInstitutionClasses } from "../src/screens/student/useInstitutionClasses";
import { GenderIdentityField } from "../src/screens/student/GenderIdentityField";
import { formatRg } from "../src/utils/rg";
import { AppRefreshControl } from "../src/ui/AppRefreshControl";
import { AnchoredDropdown } from "../src/ui/AnchoredDropdown";
import { AnchoredDropdownOption } from "../src/ui/AnchoredDropdownOption";
import { useConfirmDialog } from "../src/ui/confirm-dialog";
import { useSaveToast } from "../src/ui/save-toast";
import { getFriendlyErrorMessage } from "../src/ui/error-messages";
import { ModalSheet } from "../src/ui/ModalSheet";
import { Pressable } from "../src/ui/Pressable";
import { PasswordVisibilityButton } from "../src/ui/PasswordVisibilityButton";
import { KeyboardFormFrame } from "../src/ui/KeyboardFormFrame";
import { Button } from "../src/ui/Button";
import { SecurityContactFields } from "../src/screens/student/SecurityContactFields";
import { useSecurityContactVerification } from "../src/screens/student/useSecurityContactVerification";
import { SettingsRow } from "../src/ui/SettingsRow";
import { ScreenLoadingState } from "../src/components/ui/ScreenLoadingState";
import { useModalCardStyle } from "../src/ui/use-modal-card-style";
import { WebCameraCaptureModal } from "../src/ui/WebCameraCaptureModal";
import { compactUiMetrics as metrics, radius, shadow } from "../src/theme/tokens";
import { GoAtletaIcon } from "../src/ui/icon-registry";
import { CountryFlagIcon } from "../src/ui/CountryFlagIcon";
import { NativeDateInput } from "../src/ui/NativeDateInput";
import {
  resolveAuthorizedProfileSwitchIds,
  type ProfileSwitchId,
} from "../src/ui/profile-switch-options";
import { useResponsiveLayout } from "../src/ui/use-responsive-layout";

const ATHLETE_POSITION_OPTIONS: { value: AthletePosition; label: string }[] = [
  { value: "indefinido", label: "Não definida" },
  { value: "levantador", label: "Levantador" },
  { value: "oposto", label: "Oposto" },
  { value: "ponteiro", label: "Ponteiro" },
  { value: "central", label: "Central" },
  { value: "libero", label: "Líbero" },
];

type ProfilePreviewId = ProfileSwitchId;

const QUICK_COUNTRY_CODES = ["BR", "PT", "US", "AR", "PY", "UY"] as const;
const COUNTRY_SEARCH_RESULT_LIMIT = 30;

const profileSwitchLabels: Record<ProfilePreviewId, string> = {
  professor: "Professor",
  student: "Aluno",
  admin: "Coordenação",
  family: "Família",
};

const mobileCountryOptions = CountryList.getAll({ withSecondary: false }).sort((left, right) => {
  const preferredOrder = new Map<string, number>(QUICK_COUNTRY_CODES.map((code, index) => [code, index]));
  const leftOrder = preferredOrder.get(left.code) ?? Number.MAX_SAFE_INTEGER;
  const rightOrder = preferredOrder.get(right.code) ?? Number.MAX_SAFE_INTEGER;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;
  return left.name.localeCompare(right.name, "pt-BR");
});

const getProfileMenuOptionStyle = (selected: boolean) => ({
  minHeight: 44,
  paddingHorizontal: 12,
  borderRadius: radius.internal,
  flexDirection: "row" as const,
  alignItems: "center" as const,
  justifyContent: "space-between" as const,
  backgroundColor: selected ? "rgba(86, 214, 154, 0.10)" : "transparent",
});

const getProfileMenuOptionTextStyle = (selected: boolean, color: string) => ({
  color,
  fontSize: metrics.bodyFontSize,
  fontWeight: selected ? ("700" as const) : ("600" as const),
});

const formatStudentBirthDate = (value?: string | null) => {
  if (!value) return "Não informada";
  const dateOnly = value.slice(0, 10);
  const [year, month, day] = dateOnly.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const formatStudentPhone = (value?: string | null) => {
  const digits = String(value ?? "").replace(/\D/g, "").replace(/^55/, "");
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return value || "Não informado";
};

const resolvePhoneDraft = (value?: string | null) => {
  const raw = String(value ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  const matchedCountry = raw.startsWith("+")
    ? [...mobileCountryOptions]
        .sort((left, right) => right.dialCode.length - left.dialCode.length)
        .find((country) => digits.startsWith(country.dialCode.replace(/\D/g, "")))
    : undefined;
  const country = matchedCountry ?? mobileCountryOptions.find((item) => item.code === "BR")!;
  const dialDigits = country.dialCode.replace(/\D/g, "");
  const localDigits = matchedCountry ? digits.slice(dialDigits.length) : digits.replace(/^55(?=\d{10,11}$)/, "");
  return {
    countryCode: country.dialCode,
    countryIso: country.code,
    phone: localDigits
      ? (country.code === "BR" ? formatStudentPhone(localDigits) : localDigits)
      : "",
  };
};

const EMPTY_MOBILE_PROFILE = {
  name: "",
  birth: "",
  phone: "",
  cpf: "",
  rg: "",
  address: "",
  genderIdentity: "",
  guardianName: "",
  guardianPhone: "",
  guardianRelation: "",
  countryCode: "+55",
  countryIso: "BR",
  guardianCountryCode: "+55",
  guardianCountryIso: "BR",
};

const parseStudentBirthDate = (value: string) => {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const parsed = new Date(`${iso}T12:00:00`);
  return Number.isNaN(parsed.getTime()) || parsed.getDate() !== Number(day) || parsed.getMonth() + 1 !== Number(month)
    ? null
    : iso;
};

const ageFromBirthDate = (birthDate: string) => {
  const birth = new Date(`${birthDate}T12:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday = today.getMonth() < birth.getMonth()
    || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return Math.max(0, age);
};

function FloatingFieldError({ message }: { message: string | null }) {
  const { colors } = useAppTheme();
  if (!message) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: -40,
        left: 8,
        zIndex: 20,
        maxWidth: "94%",
      }}
    >
      <View
        style={{
          minHeight: 32,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 9,
          backgroundColor: colors.dangerSolidBg,
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
        }}
      >
        <GoAtletaIcon name="warningCircle" size={15} color={colors.dangerSolidText} />
        <Text
          style={{
            flexShrink: 1,
            color: colors.dangerSolidText,
            fontSize: 12,
            fontWeight: "700",
          }}
        >
          {message}
        </Text>
      </View>
      <View
        style={{
          marginLeft: 18,
          width: 0,
          height: 0,
          borderLeftWidth: 6,
          borderRightWidth: 6,
          borderTopWidth: 7,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderTopColor: colors.dangerSolidBg,
        }}
      />
    </View>
  );
}

const ownProfileTab = (value: string, label: string) => ({
  value, label, id: `own-profile-tab-${value}`, panelId: `own-profile-panel-${value}`,
});
const addressEditorTab = ownProfileTab("address", "Endereço");
const staffEditorTabs = [
  ownProfileTab("personal", "Dados pessoais"),
  addressEditorTab,
  ownProfileTab("account", "Conta e segurança"),
];
const athleteEditorTabs = [
  ownProfileTab("personal", "Dados pessoais"),
  addressEditorTab,
  ownProfileTab("security", "Conta e segurança"),
  ownProfileTab("guardian", "Responsável"),
  ownProfileTab("organization", "Instituição"),
  ownProfileTab("sports", "Esporte"),
  ownProfileTab("health", "Saúde"),
];

function OwnProfileEditorPanel({ editorKey, title, expanded, pendingMessage, keepMounted, children }: {
  editorKey?: string;
  title: string;
  expanded: boolean;
  pendingMessage?: string;
  keepMounted?: boolean;
  children: ReactNode | (() => ReactNode);
}) {
  const { colors } = useAppTheme();
  if ((!expanded && !keepMounted) || !editorKey) return null;
  return (
    <View nativeID={`own-profile-panel-${editorKey}`} role="tabpanel" aria-labelledby={`own-profile-tab-${editorKey}`} style={{ gap: 12, display: expanded ? "flex" : "none" }}>
      <View nativeID={`profile-section-${title}`} style={{ gap: 12 }}>
        {pendingMessage ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{pendingMessage}</Text> : null}
        {typeof children === "function" ? children() : children}
      </View>
    </View>
  );
}

function MobileProfileSection({
  icon,
  title,
  subtitle,
  expanded,
  onPress,
  children,
  grouped = false,
  compact = false,
  pendingMessage,
}: {
  icon: Parameters<typeof GoAtletaIcon>[0]["name"];
  title: string;
  subtitle: string;
  expanded: boolean;
  onPress: () => void;
  children: ReactNode | (() => ReactNode);
  grouped?: boolean;
  compact?: boolean;
  editorKey?: string;
  pendingMessage?: string;
}) {
  const { colors } = useAppTheme();
  const [expansionAnim] = useState(() => new Animated.Value(expanded ? 1 : 0));
  const [renderChildren, setRenderChildren] = useState(expanded);

  useEffect(() => {
    // Web expands in the same render; avoid JS animation frames and a second commit.
    if (Platform.OS === "web") return;
    const useNativeDriver = true;
    if (expanded) {
      // Children must mount before the opening animation can reveal them.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRenderChildren(true);
      expansionAnim.stopAnimation();
      Animated.timing(expansionAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver,
      }).start();
      return;
    }
    expansionAnim.stopAnimation();
    Animated.timing(expansionAnim, {
      toValue: 0,
      duration: 140,
      useNativeDriver,
    }).start(({ finished }) => {
      if (finished) setRenderChildren(false);
    });
  }, [expanded, expansionAnim]);

  return (
    <View
      nativeID={`profile-section-${title}`}
      style={{
        overflow: pendingMessage ? "visible" : "hidden",
        borderRadius: grouped ? 0 : compact ? 12 : 14,
        borderWidth: grouped ? 0 : 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
      }}
    >
      <FloatingFieldError message={pendingMessage ?? null} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${expanded ? "Recolher" : "Abrir"} ${title}`}
        onPress={onPress}
        suppressWebHoverFeedback
        disableWebPressScale
        style={(state) => ({
          minHeight: compact ? metrics.touchTarget : grouped ? 58 : 66,
          margin: compact ? metrics.smallGap : 0,
          borderRadius: compact ? 10 : 0,
          paddingHorizontal: compact ? metrics.gap : grouped ? 14 : 12,
          paddingVertical: compact ? 6 : 12,
          flexDirection: "row",
          alignItems: "center",
          gap: compact ? metrics.gap : 13,
          backgroundColor:
            state.pressed || Boolean((state as typeof state & { hovered?: boolean }).hovered)
              ? colors.secondaryBg
              : "transparent",
        })}
      >
        <View
          style={{
            width: compact ? metrics.controlHeight : 38,
            height: compact ? metrics.controlHeight : 38,
            borderRadius: compact ? metrics.controlHeight / 2 : 19,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(61, 220, 132, 0.12)",
          }}
        >
          <GoAtletaIcon name={icon} size={compact ? metrics.iconSize : 20} color={colors.primaryBg} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: compact ? 0 : 3 }}>
          <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, lineHeight: compact ? metrics.bodyLineHeight : undefined, fontWeight: "800" }}>{title}</Text>
          <Text style={{ color: colors.muted, fontSize: compact ? metrics.metadataFontSize : 11.5, lineHeight: compact ? metrics.metadataLineHeight : undefined }} numberOfLines={1}>{subtitle}</Text>
        </View>
        <GoAtletaIcon name={expanded ? "chevronUp" : "chevronForward"} size={compact ? metrics.secondaryIconSize : 18} color={colors.text} />
      </Pressable>
      {(Platform.OS === "web" ? expanded : renderChildren) ? (
        <Animated.View style={{
          borderTopWidth: 1,
          borderTopColor: colors.border,
          padding: compact ? 12 : 16,
          gap: compact ? metrics.gap : 12,
          opacity: Platform.OS === "web" ? 1 : expansionAnim,
          transform: Platform.OS === "web" ? undefined : [{
            translateY: expansionAnim.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }),
          }],
        }}>
          {typeof children === "function" ? children() : children}
        </Animated.View>
      ) : null}
    </View>
  );
}

function ProfilePhoneLabel({ label, hasNumber, verified }: { label: string; hasNumber: boolean; verified: boolean }) {
  const { colors } = useAppTheme();
  const statusColor = verified ? colors.successText : colors.warningText;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: metrics.smallGap }}>
      <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{label}</Text>
      {hasNumber ? (
        <View style={{
          borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 2,
          backgroundColor: verified ? colors.successBg : colors.warningBg,
        }}>
          <Text style={{ color: statusColor, fontSize: metrics.metadataFontSize, fontWeight: "600" }}>
            {verified ? "Verificado" : "Não verificado"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function ProfileToggle({ enabled }: { enabled: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        width: 44,
        height: 26,
        borderRadius: 13,
        paddingHorizontal: 3,
        justifyContent: "center",
        alignItems: enabled ? "flex-end" : "flex-start",
        backgroundColor: enabled ? colors.primaryBg : colors.secondaryBg,
        borderWidth: 1,
        borderColor: enabled ? colors.primaryBg : colors.border,
      }}
    >
      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: enabled ? colors.primaryText : colors.muted }} />
    </View>
  );
}

function AccountTextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry = false,
  passwordVisible = false,
  onTogglePassword,
  autoComplete,
  returnKeyType = "next",
  onSubmitEditing,
  maxLength,
  keyboardType,
  fieldMinHeight = 50,
  fieldBackgroundColor,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  error: string | null;
  secureTextEntry?: boolean;
  passwordVisible?: boolean;
  onTogglePassword?: () => void;
  autoComplete?: "email" | "current-password" | "new-password" | "off" | "one-time-code";
  maxLength?: number;
  keyboardType?: "default" | "email-address" | "number-pad";
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
  fieldMinHeight?: number;
  fieldBackgroundColor?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <KeyboardFieldBox
      testID={Platform.OS === "android" && secureTextEntry ? `profile-security-field-${returnKeyType}` : undefined}
      style={{ gap: 8, overflow: "visible" }}>
      <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{label}</Text>
      <View style={{ position: "relative", overflow: "visible" }}>
        <FloatingFieldError message={error} />
        <View
          style={{
            minHeight: fieldMinHeight,
            borderRadius: 12,
            paddingHorizontal: 14,
            backgroundColor: fieldBackgroundColor ?? colors.inputBg,
            borderWidth: 1,
            borderColor: error ? colors.dangerBorder : colors.border,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <TextInput
            accessibilityLabel={label}
            autoCapitalize="none"
            autoComplete={autoComplete}
            autoCorrect={false}
            maxLength={maxLength ?? (secureTextEntry ? 128 : 254)}
            keyboardType={keyboardType}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            returnKeyType={returnKeyType}
            secureTextEntry={secureTextEntry && !passwordVisible}
            value={value}
            onChangeText={onChangeText}
            onSubmitEditing={onSubmitEditing}
            style={{
              flex: 1,
              color: colors.text,
              fontSize: 14,
              paddingVertical: 0,
              borderRadius: 0,
              ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
            }}
          />
          {secureTextEntry && onTogglePassword ? (
            <PasswordVisibilityButton visible={passwordVisible} outline
              onPress={onTogglePassword}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                alignItems: "center",
                justifyContent: "center",
              }}
            />
          ) : null}
        </View>
      </View>
    </KeyboardFieldBox>
  );
}

// perf-check: ignore-render
// perf-check: ignore-measure
function ProfileSettingsBody({ embedded, children, scrollRef, ...props }: ScrollViewProps & { embedded: boolean; scrollRef: RefObject<ScrollView | null> }) {
  return embedded ? <View testID="profile-settings-panel">{children}</View> : <ScrollView ref={scrollRef} {...props}>{children}</ScrollView>;
}

function ProfileSettingsNavigationGuard({ blocked, onLeave }: { blocked: boolean; onLeave: (navigate: () => void) => void }) {
  const navigation = useNavigation();
  const leave = useRef(onLeave);
  useEffect(() => { leave.current = onLeave; }, [onLeave]);
  useFocusEffect(useCallback(() => {
    if (blocked && Platform.OS === "web") return registerBrowserPendingEdits((navigate) => leave.current(navigate));
  }, [blocked]));
  usePreventRemove(blocked, ({ data }) => onLeave(() => navigation.dispatch(data.action)));
  return null;
}

// perf-check: ignore-render
// perf-check: ignore-measure
export default function ProfileScreen({ settingsPage = false }: { settingsPage?: boolean } = {}) {
  const { colors, mode, toggleMode } = useAppTheme();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const responsiveLayout = useResponsiveLayout("dashboard");
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirmDialog();
  const { showSaveToast } = useSaveToast();
  const {
    signOut,
    session,
    resendSignupCode,
    signInWithOAuth,
    unlinkIdentityProvider,
    linkGoogleIdentity,
    requestPhoneChange,
    verifyPhoneChange,
    removeVerifiedPhone,
    updatePassword,
    updateProfileName,
  } = useAuth();
  const {
    role: userRole,
    availableRoles,
    student,
    loading: profileRoleLoading,
    familyContexts,
    refresh: refreshRole,
    setActiveRole,
  } = useRole();
  const { organizations, activeOrganization, setActiveOrganizationId, devProfilePreview, setDevProfilePreview } = useOrganization();
  const {
    isEnabled: biometricsEnabled,
    isUnlocked,
    ensureUnlocked,
    setEnabled: setBiometricsEnabled,
  } = useBiometricLock();
  const router = useRouter();
  const pathname = usePathname();
  const openAssistant = useOptionalCopilotOpen();
  const assistantHeaderAction = openAssistant && usesProfileAssistantButton(pathname, viewportWidth) ? (
    <Pressable accessibilityRole="button" accessibilityLabel="Abrir Assistente do Perfil" onPress={openAssistant}
      style={{ marginLeft: "auto", width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
      <GoAtletaIcon name="chat" size={metrics.iconSize} color={colors.muted} />
    </Pressable>
  ) : undefined;
  const { edit, section, fromManagement } = useLocalSearchParams<{ edit?: string; section?: string; fromManagement?: string }>();
  const allowProfileNavigation = useRef(false);
  const [staffClassIds, setStaffClassIds] = useState<string[]>([]);
  const [staffClassesLoading, setStaffClassesLoading] = useState(true);
  const [staffClassesError, setStaffClassesError] = useState(false);
  const pendingNavigationHandler = useRef<((navigate: () => void) => void) | null>(null);
  const pendingRefreshHandler = useRef<((refresh: () => void) => void) | null>(null);
  const closeProfileEditorHandler = useRef<(() => void) | null>(null);
  useFocusEffect(useCallback(() => {
    allowProfileNavigation.current = false;
    return registerPendingEditsNavigation((navigate, reason) => {
      if (reason === "refresh" && pendingRefreshHandler.current) { pendingRefreshHandler.current(navigate); return; }
      if (pendingNavigationHandler.current) pendingNavigationHandler.current(navigate);
      else navigate();
    });
  }, []));
  const scopedRoutes = useTrainerRouteScope();
  const LEGACY_PHOTO_STORAGE_KEY = "profile_photo_uri_v1";
  const NOTIFY_SETTINGS_KEY = "notify_settings_v1";
  const isWeb = Platform.OS === "web";
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingPhoto, setLoadingPhoto] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showPhotoSheet, setShowPhotoSheet] = useState(false);
  const [showPhotoSources, setShowPhotoSources] = useState(false);
  const [photoPickerError, setPhotoPickerError] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{ uri: string } | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const savingPhotoRef = useRef(false);
  const [showNameEditor, setShowNameEditor] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [showAccountEditor, setShowAccountEditor] = useState(false);
  const [showAccountDeletion, setShowAccountDeletion] = useState(false);
  const [accountDeletionConfirmation, setAccountDeletionConfirmation] = useState("");
  const [accountDeletionError, setAccountDeletionError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const securityContact = useSecurityContactVerification(session?.user?.id, session?.user?.email);
  const { draft: securityContactDraft, setDraft: setSecurityContactDraft,
    setError: setSecurityContactError, mutating: savingSecurityContact } = securityContact;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [currentPasswordError, setCurrentPasswordError] = useState<string | null>(null);
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null);
  const [passwordConfirmationError, setPasswordConfirmationError] = useState<string | null>(null);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showPasswordConfirmation, setShowPasswordConfirmation] = useState(false);
  const [showCameraCapture, setShowCameraCapture] = useState(false);
  const [showPhotoViewer, setShowPhotoViewer] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [workspaceExpanded, setWorkspaceExpanded] = useState(false);
  const workspaceTriggerRef = useRef<View | null>(null);
  const [workspaceMenuLayout, setWorkspaceMenuLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [dangerZoneExpanded, setDangerZoneExpanded] = useState(false);
  const [mobileExpandedSection, setMobileExpandedSection] = useState<string | null>(section === "account" ? "security" : "personal");
  const [mobileSettingsExpandedSection, setMobileSettingsExpandedSection] = useState<string | null>(section === "integrations" ? "google" : section === "preferences" ? "notifications" : null);
  const [profileTab, setProfileTab] = useState(settingsPage ? "settings" : "overview");
  const [profileEditorOpen, setProfileEditorOpen] = useState(settingsPage && (section === "personal" || section === "account"));
  const [professionalExpandedSection, setProfessionalExpandedSection] = useState<string | null>(
    section === "account" ? "account" : "personal",
  );
  const [professionalSettingsExpandedSection, setProfessionalSettingsExpandedSection] = useState<string | null>(
    section === "preferences" || section === "integrations" ? section : null,
  );
  const [mobileNameDraft, setMobileNameDraft] = useState("");
  const [mobileBirthDraft, setMobileBirthDraft] = useState("");
  const [mobilePhoneDraft, setMobilePhoneDraft] = useState("");
  const [mobileCpfDraft, setMobileCpfDraft] = useState("");
  const [mobileRgDraft, setMobileRgDraft] = useState("");
  const [mobileAddressDraft, setMobileAddressDraft] = useState("");
  const [mobileGenderIdentityDraft, setMobileGenderIdentityDraft] = useState("");
  const [mobileGuardianNameDraft, setMobileGuardianNameDraft] = useState("");
  const [mobileGuardianPhoneDraft, setMobileGuardianPhoneDraft] = useState("");
  const [mobileGuardianRelationDraft, setMobileGuardianRelationDraft] = useState("");
  const [mobileCountryCode, setMobileCountryCode] = useState("+55");
  const [mobileCountryIso, setMobileCountryIso] = useState("BR");
  const [mobileCountrySearch, setMobileCountrySearch] = useState("");
  const [mobileGuardianCountryCode, setMobileGuardianCountryCode] = useState("+55");
  const [mobileGuardianCountryIso, setMobileGuardianCountryIso] = useState("BR");
  const [mobileGuardianCountrySearch, setMobileGuardianCountrySearch] = useState("");
  const [mobileProfileBaseline, setMobileProfileBaseline] = useState(EMPTY_MOBILE_PROFILE);
  const mobileProfileBaselineRef = useRef(EMPTY_MOBILE_PROFILE);
  const mobileProfileOwnerRef = useRef("");
  const professionalProfileReadState = useRef<"loading" | "ready" | "failed">("loading");
  const [professionalProfileReadAttempt, setProfessionalProfileReadAttempt] = useState(0);
  const [mobileCountryMenuOpen, setMobileCountryMenuOpen] = useState(false);
  const [mobileGuardianCountryMenuOpen, setMobileGuardianCountryMenuOpen] = useState(false);
  const [mobileCountryMenuLayout, setMobileCountryMenuLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [mobileGuardianCountryMenuLayout, setMobileGuardianCountryMenuLayout] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [savingMobileProfile, setSavingMobileProfile] = useState(false);
  const mobileProfileSaveInFlight = useRef(false);
  const [mobileRequiredValidationAttempted, setMobileRequiredValidationAttempted] = useState(false);
  const [pendingPhoneVerification, setPendingPhoneVerification] = useState("");
  const phoneVerificationInFlight = useRef(false);
  const [showPhoneVerificationModal, setShowPhoneVerificationModal] = useState(false);
  const [phoneVerificationCode, setPhoneVerificationCode] = useState("");
  const [phoneCodeFocused, setPhoneCodeFocused] = useState(false);
  const [phoneVerificationError, setPhoneVerificationError] = useState<string | null>(null);
  const [requestingPhoneVerification, setRequestingPhoneVerification] = useState(false);
  const [phoneVerificationRetryUntil, setPhoneVerificationRetryUntil] = useState(0);
  const [phoneVerificationNow, setPhoneVerificationNow] = useState(() => Date.now());
  const [verifyingPhone, setVerifyingPhone] = useState(false);
  const [removingPhone, setRemovingPhone] = useState(false);
  const athleteModalities = useAthleteModalities(session?.user?.id);
  const [pendingProfileNotice, setPendingProfileNotice] = useState<Record<string, { message: string; snapshot: string }> | null>(null);
  const [mobilePositionDraft, setMobilePositionDraft] = useState<AthletePosition>("indefinido");
  const [mobileSecondaryPositionDraft, setMobileSecondaryPositionDraft] = useState<AthletePosition>("indefinido");
  const [mobileHealthIssueDraft, setMobileHealthIssueDraft] = useState(false);
  const [mobileHealthIssueNotesDraft, setMobileHealthIssueNotesDraft] = useState("");
  const [mobileMedicationUseDraft, setMobileMedicationUseDraft] = useState(false);
  const [mobileMedicationNotesDraft, setMobileMedicationNotesDraft] = useState("");
  const [mobileHealthObservationsDraft, setMobileHealthObservationsDraft] = useState("");
  const [mobileSportsBaseline, setMobileSportsBaseline] = useState({
    position: "indefinido" as AthletePosition,
    secondaryPosition: "indefinido" as AthletePosition,
    healthIssue: false,
    healthIssueNotes: "",
    medicationUse: false,
    medicationNotes: "",
    healthObservations: "",
  });
  const mobileSportsSource = useRef("");
  const [savingMobileSports, setSavingMobileSports] = useState(false);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const studentPhotoUri = useStudentProfilePhoto(student);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [webPushStatus, setWebPushStatus] = useState<WebPushStatus>(() => {
    const permission = Platform.OS === "web" ? getWebNotificationPermission() : "unsupported";
    return permission === "granted" ? "unsubscribed" : permission;
  });
  const [updatingBiometrics, setUpdatingBiometrics] = useState(false);
  const [unlinkingGoogle, setUnlinkingGoogle] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const linkingGoogleRef = useRef(false);
  const handleLinkGoogle = async () => {
    if (linkingGoogleRef.current) return;
    linkingGoogleRef.current = true;
    setLinkingGoogle(true);
    try {
      await linkGoogleIdentity();
    } catch (error) {
      showSaveToast({ error, variant: "error" });
    } finally {
      linkingGoogleRef.current = false;
      setLinkingGoogle(false);
    }
  };
  const [googleMenuOpen, setGoogleMenuOpen] = useState(false);
  const [googleMenuAnchor, setGoogleMenuAnchor] = useState<{
    top: number;
    right: number;
  } | null>(null);
  const [academicDriveStatus, setAcademicDriveStatus] =
    useState<AcademicDriveOAuthStatus>({ status: "not_connected" });
  const [academicDriveMenuOpen, setAcademicDriveMenuOpen] = useState(false);
  const [academicDriveMenuAnchor, setAcademicDriveMenuAnchor] = useState<{
    top: number;
    right: number;
  } | null>(null);
  const [academicDriveOperation, setAcademicDriveOperation] = useState<
    "idle" | "connecting" | "syncing" | "disconnecting"
  >("idle");
  const [canManageAcademicKnowledge, setCanManageAcademicKnowledge] =
    useState(false);
  const academicDriveBusy = academicDriveOperation !== "idle";
  const profileMenuTriggerRef = useRef<View | null>(null);
  const academicDriveMenuTriggerRef = useRef<View | null>(null);
  const googleMenuTriggerRef = useRef<View | null>(null);
  const mobileCountryTriggerRef = useRef<View | null>(null);
  const mobileGuardianCountryTriggerRef = useRef<View | null>(null);
  const accountEditorStyle = useModalCardStyle({
    maxHeight: "92%",
    maxWidth: 520,
    radius: 20,
  });
  const accountDeletionStyle = useModalCardStyle({
    maxHeight: "82%",
    maxWidth: 480,
    radius: 20,
  });
  const defaultProfile = resolveEffectiveProfile({
    role: userRole,
    orgRoleLevel: activeOrganization?.role_level,
  });
  const defaultProfilePreview: ProfilePreviewId =
    defaultProfile === "admin"
      ? "admin"
      : defaultProfile === "student"
        ? "student"
        : defaultProfile === "family"
          ? "family"
        : "professor";
  const routeProfilePreview = useMemo<ProfilePreviewId | null>(() => {
    if (/^\/prof(\/|$)/.test(pathname)) return "professor";
    if (/^\/coord(\/|$)/.test(pathname) || pathname === "/coordination") return "admin";
    if (/^\/student(\/|$)/.test(pathname) || pathname === "/student-home") return "student";
    if (/^\/family(\/|$)/.test(pathname)) return "family";
    return null;
  }, [pathname]);
  const selectedProfilePreview: ProfilePreviewId =
    routeProfilePreview ?? (devProfilePreview === "auto" ? defaultProfilePreview : devProfilePreview);

  const staffProfile = selectedProfilePreview === "professor" || selectedProfilePreview === "admin";
  const isStudentMobileProfile = selectedProfilePreview === "student";
  const inlineProfile = isStudentMobileProfile || staffProfile;
  const editingOwnProfile = inlineProfile && profileEditorOpen;
  useFocusEffect(useCallback(() => () => setProfileEditorOpen(false), []));
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android" || !editingOwnProfile) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeProfileEditorHandler.current?.();
      return true;
    });
    return () => subscription.remove();
  }, [editingOwnProfile]));
  const profileClassesOrganizationId = staffProfile ? activeOrganization?.id : student?.organizationId || activeOrganization?.id;
  useEffect(() => {
    if (!staffProfile || !edit) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      if (edit === "photo") setShowPhotoSheet(true);
      else {
        setProfessionalExpandedSection(edit === "personal" ? "personal" : "account");
        setProfileEditorOpen(true);
      }
      router.setParams({ edit: "" });
    });
    return () => { alive = false; };
  }, [edit, staffProfile, router, pathname]);
  useEffect(() => {
    let alive = true;
    const organizationId = activeOrganization?.id;
    const userId = session?.user.id;
    Promise.resolve().then(async () => {
      if (!alive) return;
      setStaffClassIds([]);
      setStaffClassesError(false);
      setStaffClassesLoading(true);
      if (!staffProfile || !organizationId || !userId || loadingClasses) return;
      try {
        const rows = await listClassStaffByClassIds({ organizationId, classIds: classes.map(item => item.id) });
        if (alive) setStaffClassIds(rows.filter(item => item.userId === userId).map(item => item.classId));
      } catch {
        if (alive) setStaffClassesError(true);
      } finally {
        if (alive) setStaffClassesLoading(false);
      }
    });
    return () => { alive = false; };
  }, [activeOrganization?.id, session?.user.id, staffProfile, classes, loadingClasses]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = profileClassesOrganizationId
          ? await getClasses({ organizationId: profileClassesOrganizationId }) : [];
        if (alive) setClasses(data);
      } catch {
        if (alive) setClasses([]);
      } finally {
        if (alive) setLoadingClasses(false);
      }
    })();

    return () => {

      alive = false;
    };
  }, [profileClassesOrganizationId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (student) {
        if (alive) {
          setPhotoUri(studentPhotoUri);
          setLoadingPhoto(false);
        }
        return;
      }
      try {
        const remotePhoto = await getMyProfilePhoto();
        if (!alive) return;
        if (remotePhoto) {
          setPhotoUri(remotePhoto);
          return;
        }

        const stored = await AsyncStorage.getItem(LEGACY_PHOTO_STORAGE_KEY);
        if (!alive) return;
        if (Platform.OS === "web" && stored?.startsWith("blob:")) {
          await AsyncStorage.removeItem(LEGACY_PHOTO_STORAGE_KEY);
          setPhotoUri(null);
          return;
        }
        if (stored) {
          const userId = session?.user?.id ?? "";
          if (userId) {
            const migratedPhoto = stored.startsWith("http")
              ? stored
              : await uploadMyProfilePhoto({
                  userId,
                  uri: stored,
                  contentType: "image/jpeg",
                });
            await setMyProfilePhoto(migratedPhoto);
            await AsyncStorage.removeItem(LEGACY_PHOTO_STORAGE_KEY);
            setPhotoUri(migratedPhoto);
            return;
          }
          setPhotoUri(stored);
          return;
        }
        setPhotoUri(null);
      } catch (error) {
        console.error("Failed to load profile photo", error);
      } finally {
        if (alive) setLoadingPhoto(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [session?.user?.id, student, studentPhotoUri]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (isWeb) {
          const status = await getWebPushStatus();
          if (!alive) return;
          setWebPushStatus(status);
          setNotificationsEnabled(status === "subscribed");
          return;
        }
        const enabled = await readNativeNotificationPermission();
        if (alive) setNotificationsEnabled(enabled);
      } catch (error) {
        console.error("Failed to load notification settings", error);
      }
    })();
    return () => {
      alive = false;
    };
  }, [NOTIFY_SETTINGS_KEY, activeOrganization?.id, isWeb]);

  useFocusEffect(useCallback(() => {
    if (isWeb) return;
    let alive = true;
    const sync = () => { void readNativeNotificationPermission().then(value => {
      if (alive) setNotificationsEnabled(value);
    }).catch(() => undefined); };
    sync();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") sync(); });
    return () => { alive = false; subscription.remove(); };
  }, [isWeb]));

  useEffect(() => {
    let alive = true;
    if (student || Platform.OS !== "web" || !activeOrganization?.id) {
      return () => {
        alive = false;
      };
    }
    void canManageGlobalAcademicKnowledge().then(async (allowed) => {
      if (!alive) return;
      setCanManageAcademicKnowledge(allowed);
      if (!allowed) return;
      const status = await getPersonalAcademicDriveOAuthStatus({
        organizationId: activeOrganization.id,
      });
      if (alive) setAcademicDriveStatus(status);
    });
    return () => {
      alive = false;
    };
  }, [activeOrganization?.id, student]);

  const loadingProfile = loadingClasses || loadingPhoto;
  const showWorkspaceSwitcher = organizations.length > 1;
  const hasTrainerRole = userRole === "trainer" || availableRoles.includes("trainer");
  const hasStudentRole = userRole === "student" || availableRoles.includes("student");
  const hasFamilyRole = userRole === "family" || availableRoles.includes("family");
  const isOrgAdmin = (activeOrganization?.role_level ?? 0) >= 50;
  const canUseDevPreview = canUseProfilePreview(session?.user?.email) && Boolean(setDevProfilePreview);
  const authorizedProfileSwitchIds = useMemo(
    () =>
      resolveAuthorizedProfileSwitchIds({
        hasTrainerRole,
        hasStudentRole,
        hasFamilyRole,
        isOrgAdmin,
        canUseDevPreview,
      }),
    [canUseDevPreview, hasFamilyRole, hasStudentRole, hasTrainerRole, isOrgAdmin],
  );
  const canSwitchProfile = authorizedProfileSwitchIds.length > 1;
  const closeProfileMenu = useCallback(() => {
    setProfileMenuOpen(false);
    setProfileMenuAnchor(null);
  }, []);
  const closeAcademicDriveMenu = useCallback(() => {
    setAcademicDriveMenuOpen(false);
    setAcademicDriveMenuAnchor(null);
  }, []);
  const closeGoogleMenu = useCallback(() => {
    setGoogleMenuOpen(false);
    setGoogleMenuAnchor(null);
  }, []);

  const toggleProfileMenu = useCallback(() => {
    if (!canSwitchProfile) return;
    closeAcademicDriveMenu();
    closeGoogleMenu();
    if (profileMenuOpen) {
      closeProfileMenu();
      return;
    }

    const trigger = profileMenuTriggerRef.current;
    if (!trigger) return;
    const menuHeight = authorizedProfileSwitchIds.length * 44 + 16;
    const setMeasuredAnchor = (
      x: number,
      y: number,
      _width: number,
      height: number,
    ) => {
      const menuWidth = Math.min(260, viewportWidth - 32);
      const belowTop = y + height + 8;
      const top =
        belowTop + menuHeight <= viewportHeight - 16
          ? belowTop
          : Math.max(16, y - menuHeight - 8);
      setProfileMenuAnchor({
        top,
        left: Math.max(16, Math.min(x, viewportWidth - menuWidth - 16)),
      });
      setProfileMenuOpen(true);
    };

    const webTrigger = trigger as unknown as HTMLElement;
    if (Platform.OS === "web" && webTrigger.getBoundingClientRect) {
      const rect = webTrigger.getBoundingClientRect();
      setMeasuredAnchor(rect.left, rect.top, rect.width, rect.height);
      return;
    }

    trigger.measureInWindow(setMeasuredAnchor);
  }, [
    authorizedProfileSwitchIds.length,
    canSwitchProfile,
    closeAcademicDriveMenu,
    closeGoogleMenu,
    closeProfileMenu,
    profileMenuOpen,
    viewportHeight,
    viewportWidth,
  ]);

  const toggleAcademicDriveMenu = useCallback(() => {
    if (
      academicDriveStatus.status !== "connected" ||
      academicDriveBusy
    ) {
      return;
    }
    if (academicDriveMenuOpen) {
      closeAcademicDriveMenu();
      return;
    }

    const trigger = academicDriveMenuTriggerRef.current;
    if (!trigger) return;
    closeGoogleMenu();
    closeProfileMenu();

    const menuHeight = 126;
    const setMeasuredAnchor = (
      x: number,
      y: number,
      width: number,
      height: number,
    ) => {
      const belowTop = y + height + 6;
      const top =
        belowTop + menuHeight <= viewportHeight - 12
          ? belowTop
          : Math.max(12, y - menuHeight - 6);
      setAcademicDriveMenuAnchor({
        top,
        right: Math.max(12, viewportWidth - (x + width)),
      });
      setAcademicDriveMenuOpen(true);
    };

    const webTrigger = trigger as unknown as HTMLElement;
    if (Platform.OS === "web" && webTrigger.getBoundingClientRect) {
      const rect = webTrigger.getBoundingClientRect();
      setMeasuredAnchor(rect.left, rect.top, rect.width, rect.height);
      return;
    }

    trigger.measureInWindow(setMeasuredAnchor);
  }, [
    academicDriveBusy,
    academicDriveMenuOpen,
    academicDriveStatus.status,
    closeAcademicDriveMenu,
    closeGoogleMenu,
    closeProfileMenu,
    viewportHeight,
    viewportWidth,
  ]);

  useEffect(() => {
    if (!profileMenuOpen || typeof document === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeProfileMenu();
    };

    document.addEventListener("scroll", closeProfileMenu, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("scroll", closeProfileMenu, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeProfileMenu, profileMenuOpen]);

  useEffect(() => {
    if (!academicDriveMenuOpen || typeof document === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAcademicDriveMenu();
    };

    document.addEventListener("scroll", closeAcademicDriveMenu, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("scroll", closeAcademicDriveMenu, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [academicDriveMenuOpen, closeAcademicDriveMenu]);

  useEffect(() => {
    if (academicDriveStatus.status !== "connected") {
      Promise.resolve().then(() => {
        closeAcademicDriveMenu();
      });
    }
  }, [academicDriveStatus.status, closeAcademicDriveMenu]);

  const handleAcademicDrive = useCallback(async () => {
    if (!activeOrganization?.id || Platform.OS !== "web") return;
    const isConnected = academicDriveStatus.status === "connected";
    setAcademicDriveOperation(isConnected ? "syncing" : "connecting");
    try {
      if (!isConnected) {
        const redirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}${pathname}`
            : "https://goatleta.com/profile";
        const result = await startPersonalAcademicDriveOAuth({
          organizationId: activeOrganization.id,
          redirectTo,
        });
        if (result.authorizationUrl && typeof window !== "undefined") {
          window.location.assign(result.authorizationUrl);
          return;
        }
        Alert.alert(
          "Base acadêmica",
          result.warning || "Não foi possível conectar o Google Drive.",
        );
        return;
      }

      const result = await syncPersonalAcademicDrive({
        organizationId: activeOrganization.id,
      });
      const summary = result.summary;
      Alert.alert(
        "Base acadêmica",
        result.status === "in_progress"
          ? "Sincronização iniciada. A base acadêmica continuará sendo atualizada em segundo plano."
          : result.status === "succeeded" || result.status === "partial"
            ? [
              "Sincronização concluída.",
              summary ? `${summary.ready} arquivo(s) pronto(s).` : "",
              summary?.reviewRequired
                ? `${summary.reviewRequired} arquivo(s) exigem revisão.`
                : "",
              ]
                .filter(Boolean)
                .join(" ")
          : result.warnings[0] || "Não foi possível sincronizar agora.",
      );
      setAcademicDriveStatus(
        await getPersonalAcademicDriveOAuthStatus({
          organizationId: activeOrganization.id,
        }),
      );
    } finally {
      setAcademicDriveOperation("idle");
    }
  }, [
    academicDriveStatus.status,
    activeOrganization?.id,
    pathname,
  ]);

  const handleDisconnectAcademicDrive = useCallback(() => {
    if (!activeOrganization?.id || academicDriveBusy) return;
    confirm({
      title: "Desconectar Google Drive",
      message:
        "O acesso armazenado será removido. Os documentos já sincronizados e os planos confirmados serão preservados.",
      confirmLabel: "Desconectar",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {
        setAcademicDriveOperation("disconnecting");
        try {
          const result = await disconnectPersonalAcademicDrive({
            organizationId: activeOrganization.id,
          });
          if (result.status === "not_connected") {
            setAcademicDriveStatus({ status: "not_connected" });
            Alert.alert(
              "Base acadêmica",
              "Google Drive desconectado. Os documentos já sincronizados foram preservados.",
            );
            return;
          }
          Alert.alert(
            "Base acadêmica",
            result.warning || "Não foi possível desconectar o Google Drive.",
          );
        } finally {
          setAcademicDriveOperation("idle");
        }
      },
    });
  }, [
    academicDriveBusy,
    activeOrganization?.id,
    confirm,
  ]);

  const currentClass = useMemo(() => {
    if (!student || !student.classId) return null;
    return classes.find((item) => item.id === student.classId) ?? null;
  }, [classes, student]);
  const profileInstitution = resolveProfileInstitution(student, familyContexts, activeOrganization);
  const institutionClasses = useInstitutionClasses(student?.id, profileInstitution?.id, classes);

  const currentAccountName = useMemo(() => {
    const metadata = session?.user?.user_metadata ?? {};
    return resolveProfileDisplayName({
      displayName: metadata.full_name || metadata.name,
      email: session?.user?.email,
      fallback: PROFILE_NAME_FALLBACK,
    });
  }, [session?.user?.email, session?.user?.user_metadata]);

  const openNameEditor = useCallback(() => {
    setNameDraft(currentAccountName === PROFILE_NAME_FALLBACK ? "" : currentAccountName);
    setNameError(null);
    setShowNameEditor(true);
  }, [currentAccountName]);

  const closeNameEditor = useCallback(() => {
    setShowNameEditor(false);
    setNameError(null);
  }, []);

  const requestCloseNameEditor = useCallback(() => {
    if (savingName) return;
    const originalName = currentAccountName === PROFILE_NAME_FALLBACK ? "" : currentAccountName;
    const hasUnsavedChange = normalizeProfileName(nameDraft) !== normalizeProfileName(originalName);
    if (!hasUnsavedChange) {
      closeNameEditor();
      return;
    }
    confirm({
      title: "Descartar alteração?",
      message: "O nome digitado não será salvo.",
      confirmLabel: "Descartar",
      cancelLabel: "Continuar editando",
      tone: "danger",
      onConfirm: closeNameEditor,
    });
  }, [closeNameEditor, confirm, currentAccountName, nameDraft, savingName]);

  const saveProfileName = useCallback(async () => {
    const validationError = getProfileNameValidationError(nameDraft);
    if (validationError) {
      setNameError(validationError);
      return;
    }
    setSavingName(true);
    setNameError(null);
    try {
      const normalizedName = normalizeProfileName(nameDraft);
      await updateProfileName(normalizedName);
      setShowNameEditor(false);
      Alert.alert("Nome atualizado", "O novo nome já será usado no Go Atleta.");
    } catch (error) {
      setNameError(getFriendlyErrorMessage(error, "Não foi possível atualizar o nome."));
    } finally {
      setSavingName(false);
    }
  }, [nameDraft, updateProfileName]);

  const originalAccountName =
    currentAccountName === PROFILE_NAME_FALLBACK ? "" : currentAccountName;
  const normalizedNameDraft = normalizeProfileName(nameDraft);
  const canSaveProfileName = Boolean(
    !savingName &&
      !getProfileNameValidationError(nameDraft) &&
      normalizedNameDraft !== normalizeProfileName(originalAccountName)
  );

  const nameParts = useMemo(() => {
    const full = (
      (selectedProfilePreview === "student" ? student?.name : null) ||
      currentAccountName ||
      PROFILE_NAME_FALLBACK
    ).trim();
    if (!full) return { first: PROFILE_NAME_FALLBACK, last: "" };
    const parts = full.split(" ");
    const first = parts[0] ?? "Aluno";
    const last = parts.slice(1).join(" ");
    return { first, last };
  }, [currentAccountName, selectedProfilePreview, student?.name]);
  const displayName = [nameParts.first, nameParts.last].filter(Boolean).join(" ");
  const authenticatedPhone = getConfirmedPhone(session?.user);
  const profileUserId = session?.user?.id;
  const mobileProfileOwner = profileUserId ? `${profileUserId}:${student?.id ?? ""}` : "";
  const professionalProfileOwner = student || (isStudentMobileProfile && profileRoleLoading) ? "" : mobileProfileOwner;

  const commitMobileProfileBaseline = useCallback((updates: Partial<typeof EMPTY_MOBILE_PROFILE>) => {
    const baseline = { ...mobileProfileBaselineRef.current, ...updates };
    mobileProfileBaselineRef.current = baseline;
    setMobileProfileBaseline(baseline);
  }, []);

  const reconcileMobileProfile = useCallback((updates: Partial<typeof EMPTY_MOBILE_PROFILE>, reset = false) => {
    const previous = mobileProfileBaselineRef.current;
    const next = { ...(reset ? EMPTY_MOBILE_PROFILE : previous), ...updates };
    const keepEditedValue = (field: keyof typeof next) => (draft: string) =>
      reset || draft === previous[field] ? next[field] : draft;

    setMobileNameDraft(keepEditedValue("name"));
    setMobileBirthDraft(keepEditedValue("birth"));
    setMobilePhoneDraft(keepEditedValue("phone"));
    setMobileCpfDraft(keepEditedValue("cpf"));
    setMobileRgDraft(keepEditedValue("rg"));
    setMobileAddressDraft(keepEditedValue("address"));
    setMobileGenderIdentityDraft(keepEditedValue("genderIdentity"));
    setMobileGuardianNameDraft(keepEditedValue("guardianName"));
    setMobileGuardianPhoneDraft(keepEditedValue("guardianPhone"));
    setMobileGuardianRelationDraft(keepEditedValue("guardianRelation"));
    setMobileCountryCode(keepEditedValue("countryCode"));
    setMobileCountryIso(keepEditedValue("countryIso"));
    setMobileGuardianCountryCode(keepEditedValue("guardianCountryCode"));
    setMobileGuardianCountryIso(keepEditedValue("guardianCountryIso"));
    commitMobileProfileBaseline(next);
  }, [commitMobileProfileBaseline]);

  useEffect(() => {
    if (profileRoleLoading && !student && mobileProfileOwnerRef.current.startsWith(`${profileUserId}:`)) return;
    const ownerChanged = mobileProfileOwnerRef.current !== mobileProfileOwner;
    mobileProfileOwnerRef.current = mobileProfileOwner;
    const resolvedName = student?.name || currentAccountName;
    const primaryPhoneDraft = resolvePhoneDraft(authenticatedPhone || student?.phone);
    const accountValues = {
      ...primaryPhoneDraft,
      name: resolvedName === PROFILE_NAME_FALLBACK ? "" : resolvedName,
    };
    const guardianPhoneDraft = resolvePhoneDraft(student?.guardianPhone);
    const studentValues = student ? {
      birth: student.birthDate ? formatStudentBirthDate(student.birthDate) : "",
      cpf: student.cpfMasked ?? "",
      rg: student.rg ?? "",
      address: student.address ?? "",
      genderIdentity: student.genderIdentity ?? "",
      guardianName: student.guardianName ?? "",
      guardianPhone: guardianPhoneDraft.phone,
      guardianRelation: student.guardianRelation ?? "",
      guardianCountryCode: guardianPhoneDraft.countryCode,
      guardianCountryIso: guardianPhoneDraft.countryIso,
    } : undefined;
    reconcileMobileProfile({ ...accountValues, ...studentValues }, ownerChanged);
  }, [authenticatedPhone, currentAccountName, mobileProfileOwner, profileRoleLoading, profileUserId, reconcileMobileProfile, student]);

  useEffect(() => {
    if (!professionalProfileOwner) return;
    professionalProfileReadState.current = "loading";
    let active = true;
    void getMyProfessionalProfile()
      .then((profile) => {
        if (!active) return;
        reconcileMobileProfile({
          birth: profile.birthDate ? formatStudentBirthDate(profile.birthDate) : "",
          cpf: profile.cpfMasked,
          rg: profile.rg,
          address: profile.address,
          genderIdentity: profile.genderIdentity,
        });
        professionalProfileReadState.current = "ready";
      })
      .catch(() => {
        if (active) professionalProfileReadState.current = "failed";
      });
    return () => { active = false; };
  }, [professionalProfileOwner, professionalProfileReadAttempt, reconcileMobileProfile]);

  useEffect(() => {
    if (profileRoleLoading && !student && mobileProfileOwnerRef.current.startsWith(`${profileUserId}:`)) return;
    const nextValues = {
      position: student?.positionPrimary ?? "indefinido",
      secondaryPosition: student?.positionSecondary ?? "indefinido",
      healthIssue: student?.healthIssue ?? false,
      healthIssueNotes: student?.healthIssueNotes ?? "",
      medicationUse: student?.medicationUse ?? false,
      medicationNotes: student?.medicationNotes ?? "",
      healthObservations: student?.healthObservations ?? "",
    };
    const source = JSON.stringify([mobileProfileOwner, nextValues]);
    if (mobileSportsSource.current === source) return;
    mobileSportsSource.current = source;
    setMobilePositionDraft(nextValues.position);
    setMobileSecondaryPositionDraft(nextValues.secondaryPosition);
    setMobileHealthIssueDraft(nextValues.healthIssue);
    setMobileHealthIssueNotesDraft(nextValues.healthIssueNotes);
    setMobileMedicationUseDraft(nextValues.medicationUse);
    setMobileMedicationNotesDraft(nextValues.medicationNotes);
    setMobileHealthObservationsDraft(nextValues.healthObservations);
    setMobileSportsBaseline(nextValues);
  }, [mobileProfileOwner, profileRoleLoading, profileUserId, student]);

  const profileDisplay = useMemo(() => {
    if (selectedProfilePreview === "professor") {
      return {
        icon: "school-outline",
        label: "Professor",
        subtitle: null,
      };
    }
    if (selectedProfilePreview === "admin") {
      return {
        icon: "briefcase-outline",
        label: "Coordenação",
        subtitle: "Administrador",
      };
    }
    return {
      icon: "person-outline",
      label: currentClass?.name || "Sem turma",
      subtitle: currentClass?.unit || "Sem unidade",
    };
  }, [currentClass, selectedProfilePreview]);

  const accountSecurity = useMemo(() => {
    const confirmedAt =
      session?.user?.email_confirmed_at ?? session?.user?.confirmed_at ?? null;
    const metadata = session?.user?.user_metadata ?? {};
    const hybridVerifiedAt =
      typeof session?.user?.app_metadata?.email_verified_hybrid_at === "string"
        ? session.user.app_metadata.email_verified_hybrid_at
        : null;
    const requiresHybridVerification =
      metadata.requires_email_hybrid_verification === true;
    const identityProviders = (session?.user?.identities ?? [])
      .map((item) => item.provider ?? "")
      .map((item) => String(item).toLowerCase().trim())
      .filter(Boolean);
    const metadataProviders = [
      ...(session?.user?.app_metadata?.providers ?? []),
      session?.user?.app_metadata?.provider ?? "",
    ]
      .map((item) => String(item).toLowerCase().trim())
      .filter(Boolean);
    const hasGoogle = identityProviders.includes("google")
      || (identityProviders.length === 0 && metadataProviders.includes("google"));
    const canUnlinkGoogle = canSafelyUnlinkProvider(
      session?.user?.identities ?? [],
      "google"
    );
    const emailConfirmed = requiresHybridVerification
      ? Boolean(hybridVerifiedAt)
      : Boolean(confirmedAt || hybridVerifiedAt);
    const accountEmail = String(session?.user?.email ?? "").trim();
    const securityContactEmail = securityContact.status?.email ?? "";

    return {
      emailConfirmed,
      canUseEmailCode: !hasGoogle,
      googleConnected: hasGoogle,
      canUnlinkGoogle,
      socialLoginEnabled: ENABLE_SOCIAL_LOGIN,
      accountEmail,
      securityContactEmail,
      loginLabel: accountEmail || "Sem e-mail",
      googleLabel: hasGoogle ? "Conectado" : "Não conectado",
      providerDescription: requiresHybridVerification
        ? emailConfirmed
          ? "Conta verificada no modo híbrido."
          : "Conta em modo híbrido: confirme o e-mail por código para liberar ações sensíveis."
        : "Sua conta usa autenticação por e-mail e senha.",
    };
  }, [session, securityContact.status?.email]);

  const openAccountDeletion = useCallback(() => {
    confirm({
      title: "Excluir sua conta?",
      message: "Você realmente quer continuar?",
      confirmLabel: "Sim, continuar",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: () => {
        setAccountDeletionConfirmation("");
        setAccountDeletionError(null);
        setShowAccountDeletion(true);
      },
    });
  }, [confirm]);

  const closeAccountDeletion = useCallback(() => {
    if (deletingAccount) return;
    setShowAccountDeletion(false);
    setAccountDeletionConfirmation("");
    setAccountDeletionError(null);
  }, [deletingAccount]);

  const canDeleteAccount = Boolean(
    !deletingAccount &&
      isAccountDeletionConfirmationValid(accountDeletionConfirmation),
  );

  const handleDeleteAccount = useCallback(async () => {
    if (!isAccountDeletionConfirmationValid(accountDeletionConfirmation)) {
      setAccountDeletionError("Digite EXCLUIR exatamente para confirmar.");
      return;
    }
    setDeletingAccount(true);
    setAccountDeletionError(null);
    try {
      await deleteMyAccount(accountDeletionConfirmation);
      await Promise.allSettled([
        AsyncStorage.removeItem(LEGACY_PHOTO_STORAGE_KEY),
        AsyncStorage.removeItem(NOTIFY_SETTINGS_KEY),
        biometricsEnabled
          ? setBiometricsEnabled(false)
          : Promise.resolve(),
      ]);
      await signOut();
      router.replace("/login");
    } catch (error) {
      setAccountDeletionError(
        getFriendlyErrorMessage(error, "Não foi possível excluir a conta."),
      );
    } finally {
      setDeletingAccount(false);
    }
  }, [
    accountDeletionConfirmation,
    biometricsEnabled,
    router,
    setBiometricsEnabled,
    signOut,
  ]);

  const resetAccountEditorState = useCallback(() => {
    setSecurityContactError(null);
    setCurrentPassword("");
    setNewPassword("");
    setPasswordConfirmation("");
    setCurrentPasswordError(null);
    setNewPasswordError(null);
    setPasswordConfirmationError(null);
    setPasswordChanged(false);
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowPasswordConfirmation(false);
  }, [setSecurityContactError]);

  const closeAccountEditor = useCallback(() => {
    setShowAccountEditor(false);
    resetAccountEditorState();
  }, [resetAccountEditorState]);

  const requestCloseAccountEditor = useCallback(() => {
    if (savingSecurityContact || savingPassword) return;
    const contactChanged =
      normalizeSecurityContactEmail(securityContactDraft)
      !== accountSecurity.securityContactEmail;
    const hasPasswordDraft = Boolean(
      currentPassword || newPassword || passwordConfirmation,
    );
    if (!contactChanged && !hasPasswordDraft) {
      closeAccountEditor();
      return;
    }
    confirm({
      title: "Descartar alterações?",
      message: "Os dados que ainda não foram salvos serão perdidos.",
      confirmLabel: "Descartar",
      cancelLabel: "Continuar editando",
      tone: "danger",
      onConfirm: closeAccountEditor,
    });
  }, [
    accountSecurity.securityContactEmail,
    closeAccountEditor,
    confirm,
    currentPassword,
    newPassword,
    passwordConfirmation,
    savingPassword,
    savingSecurityContact,
    securityContactDraft,
  ]);

  const passwordValidationError = getPasswordChangeValidationError({
    currentPassword,
    newPassword,
    confirmation: passwordConfirmation,
  });
  const canChangePassword = Boolean(
    !savingPassword
      && !passwordValidationError
      && newPassword
      && passwordConfirmation,
  );


  const savePassword = useCallback(async () => {
    const validationError = getPasswordChangeValidationError({
      currentPassword,
      newPassword,
      confirmation: passwordConfirmation,
    });
    setCurrentPasswordError(null);
    setNewPasswordError(null);
    setPasswordConfirmationError(null);
    setPasswordChanged(false);
    if (validationError) {
      if (validationError.field === "confirmation") {
        setPasswordConfirmationError(validationError.message);
      } else {
        setNewPasswordError(validationError.message);
      }
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordConfirmation("");
      setPasswordChanged(true);
    } catch (error) {
      const friendly = getFriendlyErrorMessage(error, "Não foi possível alterar a senha.");
      const comparable = friendly.toLowerCase();
      if (comparable.includes("senha atual") || comparable.includes("current password")) {
        setCurrentPasswordError(friendly);
      } else {
        setNewPasswordError(friendly);
      }
    } finally {
      setSavingPassword(false);
    }
  }, [currentPassword, newPassword, passwordConfirmation, updatePassword]);

  const toggleGoogleMenu = useCallback(() => {
    if (!accountSecurity.googleConnected || unlinkingGoogle) return;
    if (googleMenuOpen) {
      closeGoogleMenu();
      return;
    }

    const trigger = googleMenuTriggerRef.current;
    if (!trigger) return;
    closeAcademicDriveMenu();
    closeProfileMenu();

    const menuHeight = 48;
    const setMeasuredAnchor = (
      x: number,
      y: number,
      width: number,
      height: number,
    ) => {
      const belowTop = y + height + 6;
      const top =
        belowTop + menuHeight <= viewportHeight - 12
          ? belowTop
          : Math.max(12, y - menuHeight - 6);
      setGoogleMenuAnchor({
        top,
        right: Math.max(12, viewportWidth - (x + width)),
      });
      setGoogleMenuOpen(true);
    };

    const webTrigger = trigger as unknown as HTMLElement;
    if (Platform.OS === "web" && webTrigger.getBoundingClientRect) {
      const rect = webTrigger.getBoundingClientRect();
      setMeasuredAnchor(rect.left, rect.top, rect.width, rect.height);
      return;
    }

    trigger.measureInWindow(setMeasuredAnchor);
  }, [
    accountSecurity.googleConnected,
    closeAcademicDriveMenu,
    closeGoogleMenu,
    closeProfileMenu,
    googleMenuOpen,
    unlinkingGoogle,
    viewportHeight,
    viewportWidth,
  ]);

  useEffect(() => {
    if (!googleMenuOpen || typeof document === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeGoogleMenu();
    };

    document.addEventListener("scroll", closeGoogleMenu, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("scroll", closeGoogleMenu, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeGoogleMenu, googleMenuOpen]);

  useEffect(() => {
    if (!accountSecurity.googleConnected) {
      Promise.resolve().then(() => {
        closeGoogleMenu();
      });
    }
  }, [accountSecurity.googleConnected, closeGoogleMenu]);

  const handleUnlinkGoogle = useCallback(() => {
    if (!accountSecurity.canUnlinkGoogle) {
      Alert.alert(
        "Mantenha um acesso",
        "Configure outro método de login antes de desvincular o Google.",
      );
      return;
    }
    confirm({
      title: "Desvincular Google",
      message:
        "Isso remove apenas o acesso pelo Google. Sua conta, seus dados e os outros métodos de login serão mantidos.",
      confirmLabel: "Desvincular",
      loadingLabel: "Desvinculando…",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {
        try {
          setUnlinkingGoogle(true);
          await unlinkIdentityProvider("google");
          showSaveToast({ message: "Conta Google desvinculada.", variant: "success" });
        } finally {
          setUnlinkingGoogle(false);
        }
      },
    });
  }, [accountSecurity.canUnlinkGoogle, confirm, unlinkIdentityProvider, showSaveToast]);

  const handleOrganizationChange = useCallback(
    async (orgId: string) => {
      if (activeOrganization?.id === orgId) return;
      try {
        if (biometricsEnabled && !isUnlocked) {
          const ok = await ensureUnlocked("Confirmar troca de workspace");
          if (!ok) return;
        }
        await setActiveOrganizationId(orgId);
        setWorkspaceExpanded(false);
      } catch (error) {
        console.error("Failed to change active organization", error);
        Alert.alert("Erro", "Não foi possível trocar de workspace.");
      }
    },
    [activeOrganization?.id, biometricsEnabled, ensureUnlocked, isUnlocked, setActiveOrganizationId]
  );

  const handleToggleNotifications = useCallback(async () => {
    const nextEnabled = !notificationsEnabled;

    try {
      if (isWeb) {
        if (!activeOrganization?.id) {
          Alert.alert("Instituição necessária", "Selecione uma instituição antes de ativar o Web Push.");
          return;
        }
        if (nextEnabled) {
          const status = await enableWebPush(activeOrganization.id);
          setWebPushStatus(status);
          if (status !== "subscribed") {
            const unavailable = status === "unsupported";
            const unconfigured = status === "unconfigured";
            Alert.alert(
              unavailable ? "Recurso indisponível" : unconfigured ? "Web Push em configuração" : "Permissão necessária",
              unavailable
                ? "Este navegador não oferece Web Push."
                : unconfigured
                  ? "A chave pública do Web Push ainda não foi configurada neste ambiente."
                  : status === "denied"
                    ? "Libere as notificações nas configurações deste site no navegador e tente novamente."
                    : "Autorize as notificações quando o navegador solicitar.",
            );
            setNotificationsEnabled(false);
            await AsyncStorage.setItem(NOTIFY_SETTINGS_KEY, JSON.stringify({ enabled: false }));
            return;
          }
          setNotificationsEnabled(true);
          await AsyncStorage.setItem(NOTIFY_SETTINGS_KEY, JSON.stringify({ enabled: true }));
          showSaveToast({ message: "Web Push ativado neste navegador.", variant: "success" });
        } else {
          await disableWebPush(activeOrganization.id);
          setWebPushStatus("unsubscribed");
          setNotificationsEnabled(false);
          await AsyncStorage.setItem(NOTIFY_SETTINGS_KEY, JSON.stringify({ enabled: false }));
        }
        return;
      }

      setNotificationsEnabled(await changeNativeNotificationPermission());
    } catch (error) {
      console.error("Failed to toggle notifications", error);
      Alert.alert("Erro", "Não foi possível alterar configurações de notificação.");
    }
  }, [activeOrganization, notificationsEnabled, isWeb, NOTIFY_SETTINGS_KEY, showSaveToast]);

  const handleToggleBiometrics = useCallback(async () => {
    if (updatingBiometrics) return;
    setUpdatingBiometrics(true);
    try {
      if (biometricsEnabled) {
        await setBiometricsEnabled(false);
        return;
      }
      const support = await isBiometricsSupported();
      if (!support.hasHardware) {
        Alert.alert("Biometria indisponível", "Este aparelho não possui hardware biométrico.");
        return;
      }
      if (!support.isEnrolled) {
        Alert.alert(
          "Biometria não configurada",
          "Cadastre sua biometria nas configurações do aparelho para ativar este recurso."
        );
        return;
      }
      const result = await promptBiometrics("Ativar biometria no Go Atleta");
      if (!result.success) return;
      if (session) {
        await saveSession(session);
      }
      await setBiometricsEnabled(true);
    } catch (error) {
      console.error("Failed to toggle biometrics", error);
      Alert.alert("Erro", "Não foi possível atualizar a biometria agora.");
    } finally {
      setUpdatingBiometrics(false);
    }
  }, [biometricsEnabled, session, setBiometricsEnabled, updatingBiometrics]);

  const applyProfilePreview = useCallback(
    async (preview: ProfilePreviewId) => {
      if (!authorizedProfileSwitchIds.includes(preview)) return;
      closeProfileMenu();

      if (canUseDevPreview) {
        if (preview === "family") {
          await setDevProfilePreview("auto");
          const changed = await setActiveRole("family");
          if (!changed && userRole !== "family") return;
        } else {
          await setDevProfilePreview(preview);
          await refreshRole();
        }
      } else {
        await setDevProfilePreview("auto");
        const nextRole =
          preview === "student"
            ? "student"
            : preview === "family"
              ? "family"
              : "trainer";
        const changed = await setActiveRole(nextRole);
        if (!changed && userRole !== nextRole) return;
      }

      if (preview === "student") {
        router.replace("/student/home" as Parameters<typeof router.replace>[0]);
      } else if (preview === "family") {
        router.replace("/family/home" as Parameters<typeof router.replace>[0]);
      } else if (preview === "professor") {
        router.replace("/prof/home" as Parameters<typeof router.replace>[0]);
      } else {
        router.replace("/coord/dashboard" as Parameters<typeof router.replace>[0]);
      }
    },
    [
      authorizedProfileSwitchIds,
      canUseDevPreview,
      closeProfileMenu,
      refreshRole,
      router,
      setActiveRole,
      setDevProfilePreview,
      userRole,
    ],
  );

  const savePhoto = async (uri: string | null) => {
    const previousPhotoUri = photoUri;
    setPhotoUri(uri);
    if (student?.id) {
      try {
        if (!uri) {
          await removeStudentPhotoObject({
            organizationId: student.organizationId ?? "",
            studentId: student.id,
          });
        }
        await setMyStudentPhoto(student.id, uri);
        setPhotoUri(await getStudentPhotoAccessUrl(uri));
        await refreshRole();
      } catch (error) {
        setPhotoUri(previousPhotoUri);
        console.error("Failed to update student photo", error);
        if (uri) throw error;
        Alert.alert("Erro", "Não foi possível salvar a foto.");
      }
      return;
    }
    try {
      if (!uri && session?.user?.id) {
        await removeMyProfilePhotoObject(session.user.id);
      }
      await setMyProfilePhoto(uri);
      await AsyncStorage.removeItem(LEGACY_PHOTO_STORAGE_KEY);
    } catch (error) {
      setPhotoUri(previousPhotoUri);
      console.error("Failed to persist profile photo", error);
      if (uri) throw error;
      Alert.alert("Erro", "Não foi possível salvar a foto.");
    }
  };

  const persistPickedPhoto = async (uri: string, mimeType?: string | null) => {
    const currentUserId = session?.user?.id ?? "";
    const uploadedUri = student?.id
      ? await uploadStudentPhoto({
          organizationId: student.organizationId ?? "",
          studentId: student.id,
          uri,
          contentType: mimeType,
        })
      : currentUserId
        ? await uploadMyProfilePhoto({
            userId: currentUserId,
            uri,
            contentType: mimeType,
          })
        : null;
    if (!uploadedUri && !student?.id) {
      throw new Error("Sua sessão expirou. Entre novamente.");
    }
    await savePhoto(uploadedUri);
  };

  const previewPhoto = (photo: { uri: string }) => {
    setPhotoPickerError(null);
    setPendingPhoto(photo);
    setShowPhotoSheet(true);
  };

  const closePhotoSheet = () => {
    if (savingPhotoRef.current) return;
    setPendingPhoto(null);
    setShowPhotoSources(false);
    setPhotoPickerError(null);
    setShowPhotoSheet(false);
  };

  const confirmPhoto = async (crop: ProfilePhotoCrop) => {
    if (!pendingPhoto || savingPhotoRef.current) return;
    savingPhotoRef.current = true;
    setSavingPhoto(true);
    setPhotoPickerError(null);
    let croppedUri: string | undefined;
    try {
      croppedUri = await cropProfilePhoto(pendingPhoto.uri, crop);
      await persistPickedPhoto(croppedUri, "image/jpeg");
      setPendingPhoto(null);
      setShowPhotoSources(false);
      setShowPhotoSheet(false);
    } catch (error) {
      setPhotoPickerError(error instanceof Error && error.message === PROFILE_PHOTO_SIZE_ERROR
        ? PROFILE_PHOTO_SIZE_ERROR
        : "Não foi possível salvar a foto. Tente novamente.");
    } finally {
      if (Platform.OS === "web" && croppedUri?.startsWith("blob:")) URL.revokeObjectURL(croppedUri);
      savingPhotoRef.current = false;
      setSavingPhoto(false);
    }
  };

  const pickPhoto = async (source: "camera" | "library") => {
    setPhotoPickerError(null);
    if (source === "camera") {
      setShowPhotoSources(false);
      setShowPhotoSheet(false);
      setShowCameraCapture(true);
      return;
    }

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Permissão necessária",
          "Ative a galeria para escolher uma foto."
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: student?.id ? 0.85 : 0.6,
        allowsEditing: false,
        base64: false,
      });
      const asset = result.assets?.[0];
      if (!result.canceled && asset?.uri) {
        previewPhoto(asset);
      }
    } catch (error) {
      const tooLarge = error instanceof Error && error.message === PROFILE_PHOTO_SIZE_ERROR;
      const message = tooLarge ? PROFILE_PHOTO_SIZE_ERROR : "Não foi possível selecionar a foto.";
      if (!tooLarge) console.warn("Failed to pick profile photo", error);
      if (Platform.OS === "web") {
        setPhotoPickerError(message);
        setShowPhotoSheet(true);
      } else {
        Alert.alert("Erro", message);
      }
    }
  };
  const currentProfilePhoto = staffProfile ? photoUri : studentPhotoUri || photoUri;

  const mobilePhoneE164 = getPhoneVerificationTarget(mobileCountryCode, mobilePhoneDraft);
  const mobileGuardianPhoneE164 = mobileGuardianPhoneDraft.replace(/\D/g, "")
    ? `+${mobileGuardianCountryCode.replace(/\D/g, "")}${mobileGuardianPhoneDraft.replace(/\D/g, "")}`
    : "";
  const verifiedPhoneE164 = authenticatedPhone;
  const isDisplayedPhoneVerified = Boolean(
    mobilePhoneE164 && verifiedPhoneE164 && mobilePhoneE164 === verifiedPhoneE164,
  );
  const phoneVerificationEnabled = true;
  const mobilePhoneNeedsVerification = Boolean(mobilePhoneE164 && mobilePhoneE164 !== verifiedPhoneE164);
  const phoneVerificationRequested = Boolean(
    pendingPhoneVerification && pendingPhoneVerification === mobilePhoneE164,
  );
  const phoneRequestError = phoneVerificationRequested ? null : phoneVerificationError;
  const phoneVerificationRetrySeconds = getPhoneVerificationRetrySeconds(
    phoneVerificationRetryUntil,
    phoneVerificationNow,
  );
  useEffect(() => {
    if (phoneVerificationRetrySeconds <= 0) return;
    const timer = setInterval(() => setPhoneVerificationNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phoneVerificationRetrySeconds]);
  const mobileRequiredFieldErrors = {
    name: mobileNameDraft.trim() && mobileNameDraft.trim().length < 2 ? "Informe o nome completo." : null,
    birthDate: !mobileBirthDraft.trim() || parseStudentBirthDate(mobileBirthDraft) ? null : "Informe uma data válida.",
    phone: (() => {
      const digits = mobilePhoneDraft.replace(/\D/g, "");
      if (!mobilePhoneDraft.trim()) return null;
      return digits.length < 6 || digits.length > 15 ? "Confira o número informado." : null;
    })(),
    cpf: !mobileCpfDraft.trim()
      ? null
      : (mobileCpfDraft === mobileProfileBaseline.cpf && mobileCpfDraft.includes("*"))
        || validateCpf(mobileCpfDraft)
        ? null
        : "Confira o CPF informado.",
  };
  const mobileAddressHasChanges = mobileAddressDraft.trim() !== mobileProfileBaseline.address.trim();
  const mobilePhoneHasChanges = mobilePhoneDraft.trim() !== mobileProfileBaseline.phone.trim()
    || mobileCountryCode !== mobileProfileBaseline.countryCode;
  const mobileCpfHasChanges = mobileCpfDraft.trim() !== mobileProfileBaseline.cpf.trim();
  const mobileGenderHasChanges = mobileGenderIdentityDraft.trim() !== mobileProfileBaseline.genderIdentity.trim();
  const mobileOtherProfileHasChanges = Boolean(
    mobileNameDraft.trim() !== mobileProfileBaseline.name.trim()
      || mobileBirthDraft.trim() !== mobileProfileBaseline.birth.trim()
      || mobilePhoneHasChanges
      || mobileRgDraft.trim() !== mobileProfileBaseline.rg.trim()
      || mobileAddressHasChanges
      || mobileGuardianNameDraft.trim() !== mobileProfileBaseline.guardianName.trim()
      || mobileGuardianPhoneDraft.trim() !== mobileProfileBaseline.guardianPhone.trim()
      || mobileGuardianRelationDraft.trim() !== mobileProfileBaseline.guardianRelation.trim()
      || mobileGuardianCountryCode !== mobileProfileBaseline.guardianCountryCode,
  );
  const mobileProfileHasChanges = mobileOtherProfileHasChanges || mobileCpfHasChanges || mobileGenderHasChanges;
  const mobileSportsHasChanges = Boolean(
    mobilePositionDraft !== mobileSportsBaseline.position
      || mobileSecondaryPositionDraft !== mobileSportsBaseline.secondaryPosition
      || mobileHealthIssueDraft !== mobileSportsBaseline.healthIssue
      || mobileHealthIssueNotesDraft.trim() !== mobileSportsBaseline.healthIssueNotes.trim()
      || mobileMedicationUseDraft !== mobileSportsBaseline.medicationUse
      || mobileMedicationNotesDraft.trim() !== mobileSportsBaseline.medicationNotes.trim()
      || mobileHealthObservationsDraft.trim() !== mobileSportsBaseline.healthObservations.trim(),
  );
  const savingMyStudentPersonalFields = isStudentMobileProfile
    && Boolean(profileUserId && student?.studentUserId === profileUserId)
    && (mobileCpfHasChanges || mobileGenderHasChanges);
  const mobileOtherProfileHasRequiredErrors = Boolean(
    mobileRequiredFieldErrors.name || mobileRequiredFieldErrors.birthDate || mobileRequiredFieldErrors.phone,
  );
  const mobileProfileHasRequiredErrors = (mobileCpfHasChanges && Boolean(mobileRequiredFieldErrors.cpf))
    || (!savingMyStudentPersonalFields && mobileOtherProfileHasRequiredErrors);
  const mobileSecurityHasChanges = Boolean(
    securityContactDraft.trim() !== accountSecurity.securityContactEmail.trim()
        || newPassword
        || passwordConfirmation,
  );
  const mobileHasUnsavedChanges = mobileProfileHasChanges || mobileSportsHasChanges || mobileSecurityHasChanges || athleteModalities.dirty;
  const pendingCardFields: Record<string, [string, unknown, unknown][]> = {
    personal: [
      ["Nome", mobileNameDraft, mobileProfileBaseline.name], ["Nascimento", mobileBirthDraft, mobileProfileBaseline.birth],
      ["Celular", mobilePhoneDraft, mobileProfileBaseline.phone], ["Código do país", mobileCountryCode, mobileProfileBaseline.countryCode],
      ["CPF", mobileCpfDraft, mobileProfileBaseline.cpf], ["RG", mobileRgDraft, mobileProfileBaseline.rg],
      ["Gênero", mobileGenderIdentityDraft, mobileProfileBaseline.genderIdentity],
    ],
    address: [["Endereço", mobileAddressDraft, mobileProfileBaseline.address]],
    guardian: [["Nome", mobileGuardianNameDraft, mobileProfileBaseline.guardianName], ["Celular", mobileGuardianPhoneDraft, mobileProfileBaseline.guardianPhone], ["Código do país", mobileGuardianCountryCode, mobileProfileBaseline.guardianCountryCode], ["Parentesco", mobileGuardianRelationDraft, mobileProfileBaseline.guardianRelation]],
    sports: [["Modalidades", athleteModalities.dirty, false], ["Posição", mobilePositionDraft, mobileSportsBaseline.position], ["Posição secundária", mobileSecondaryPositionDraft, mobileSportsBaseline.secondaryPosition]],
    health: [["Condição de saúde", mobileHealthIssueDraft, mobileSportsBaseline.healthIssue], ["Detalhes da condição", mobileHealthIssueNotesDraft, mobileSportsBaseline.healthIssueNotes], ["Medicamento", mobileMedicationUseDraft, mobileSportsBaseline.medicationUse], ["Detalhes do medicamento", mobileMedicationNotesDraft, mobileSportsBaseline.medicationNotes], ["Observações", mobileHealthObservationsDraft, mobileSportsBaseline.healthObservations]],
    security: [["E-mail de segurança", securityContactDraft, accountSecurity.securityContactEmail], ["Senha", newPassword, ""], ["Confirmação de senha", passwordConfirmation, ""]],
  };
  const pendingCardSnapshot = (section: string) => JSON.stringify([pendingCardFields[section], section === "sports" ? athleteModalities.selected : null]);
  const pendingNoticeFor = (section: string) => pendingProfileNotice?.[section]?.snapshot === pendingCardSnapshot(section) ? pendingProfileNotice[section].message : undefined;
  useEffect(() => {
    if (Platform.OS !== "web" || !mobileHasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [mobileHasUnsavedChanges]);

  const saveMobileStudentProfile = async () => {
    if (mobileProfileSaveInFlight.current) return false;
    if (!student && (profileRoleLoading || professionalProfileReadState.current !== "ready")) {
      const retrying = !profileRoleLoading && professionalProfileReadState.current === "failed";
      if (retrying) setProfessionalProfileReadAttempt((attempt) => attempt + 1);
      showSaveToast({
        message: retrying ? "Buscando os dados do perfil novamente. Aguarde para salvar." : "Aguarde o carregamento do perfil para salvar.",
        variant: "error",
      });
      return false;
    }
    if (!student && (mobileSportsHasChanges || mobileGuardianNameDraft.trim() !== mobileProfileBaseline.guardianName.trim() || mobileGuardianPhoneDraft.trim() !== mobileProfileBaseline.guardianPhone.trim() || mobileGuardianRelationDraft.trim() !== mobileProfileBaseline.guardianRelation.trim())) {
      showSaveToast({
        message: "Vincule um cadastro de atleta antes de salvar responsável, posições ou saúde.",
        variant: "error",
      });
      return false;
    }
    const normalizedName = mobileNameDraft.trim();
    const submittedCpf = mobileCpfDraft.trim();
    const submittedGenderIdentity = mobileGenderIdentityDraft.trim();
    const birthDate = parseStudentBirthDate(mobileBirthDraft);
    const phoneDigits = mobilePhoneDraft.replace(/\D/g, "");
    const guardianPhoneDigits = mobileGuardianPhoneDraft.replace(/\D/g, "");
    const guardianPhoneHasError = guardianPhoneDigits.length > 0
      && (guardianPhoneDigits.length < 6 || guardianPhoneDigits.length > 15);
    setMobileRequiredValidationAttempted(true);
    if (mobileProfileHasRequiredErrors) {
      setMobileExpandedSection("personal");
      if (staffProfile) setProfessionalExpandedSection("personal");
      showSaveToast({
        message: "Revise os campos inválidos destacados.",
        variant: "error",
      });
      return false;
    }
    if (!savingMyStudentPersonalFields && guardianPhoneHasError) {
      showSaveToast({ message: "Confira o celular do responsável.", variant: "error" });
      return false;
    }
    let personalProfileReceipt: Awaited<ReturnType<typeof saveMyStudentPersonalProfile>> | null = null;
    const showPartialProfileSave = (message: string) => {
      const savedFields = mobileCpfHasChanges && mobileGenderHasChanges ? "CPF e gênero salvos."
        : mobileCpfHasChanges ? "CPF salvo." : "Gênero salvo.";
      showSaveToast({ message: `${savedFields} Os outros dados continuam em edição. ${message}`, variant: "warning" });
    };
    mobileProfileSaveInFlight.current = true;
    setSavingMobileProfile(true);
    try {
      if (student && savingMyStudentPersonalFields) {
        const saved = await saveMyStudentPersonalProfile(student.id, {
          cpfInput: mobileCpfHasChanges ? normalizeCpfDigits(submittedCpf) : null,
          genderIdentity: mobileGenderHasChanges ? submittedGenderIdentity : null,
        });
        if (mobileProfileOwnerRef.current !== mobileProfileOwner) return false;
        personalProfileReceipt = saved;

        const confirmedValues: Partial<typeof EMPTY_MOBILE_PROFILE> = {};
        if (mobileCpfHasChanges) {
          confirmedValues.cpf = saved.cpfMasked;
          setMobileCpfDraft((draft) => draft.trim() === submittedCpf ? saved.cpfMasked : draft);
        }
        if (mobileGenderHasChanges) {
          confirmedValues.genderIdentity = saved.genderIdentity;
          setMobileGenderIdentityDraft((draft) => draft.trim() === submittedGenderIdentity ? saved.genderIdentity : draft);
        }
        commitMobileProfileBaseline(confirmedValues);
        if (!mobileOtherProfileHasChanges && !mobileSportsHasChanges) {
          await refreshRole({ silent: true });
          setMobileRequiredValidationAttempted(false);
          return true;
        }
        if (mobileOtherProfileHasRequiredErrors || guardianPhoneHasError) {
          setMobileExpandedSection(mobileOtherProfileHasRequiredErrors ? "personal" : "guardian");
          showPartialProfileSave(mobileOtherProfileHasRequiredErrors
            ? "Revise os campos destacados." : "Confira o celular do responsável.");
          await refreshRole({ silent: true });
          return false;
        }
      }
      const cpfForStudentSave = personalProfileReceipt?.cpfMasked ?? submittedCpf;
      const genderForStudentSave = personalProfileReceipt?.genderIdentity ?? submittedGenderIdentity;
      if (student) {
        const editedPhone = phoneDigits ? `${mobileCountryCode.replace(/\D/g, "")}${phoneDigits}` : "";
        await updateStudent({
          ...student,
          name: normalizedName || student.name,
          birthDate: birthDate ?? "",
          age: birthDate ? ageFromBirthDate(birthDate) : student.age,
          phone: mobilePhoneHasChanges ? editedPhone : student.phone,
          cpfMasked: cpfForStudentSave || null,
          rg: mobileRgDraft.trim() || null,
          address: mobileAddressDraft.trim(),
          genderIdentity: genderForStudentSave,
          guardianName: mobileGuardianNameDraft.trim(),
          guardianPhone: mobileGuardianPhoneE164,
          guardianRelation: mobileGuardianRelationDraft.trim(),
          positionPrimary: mobilePositionDraft,
          positionSecondary: mobileSecondaryPositionDraft,
          healthIssue: mobileHealthIssueDraft,
          healthIssueNotes: mobileHealthIssueDraft ? mobileHealthIssueNotesDraft.trim() : "",
          medicationUse: mobileMedicationUseDraft,
          medicationNotes: mobileMedicationUseDraft ? mobileMedicationNotesDraft.trim() : "",
          healthObservations: mobileHealthObservationsDraft.trim(),
        }, student, {
          requireWriteConfirmation: true,
          preserveCpfAndGender: personalProfileReceipt !== null,
        });
      } else {
        const cpfWasPreserved = submittedCpf === mobileProfileBaseline.cpf
          && mobileProfileBaseline.cpf.includes("*");
        await saveMyProfessionalProfile({
          birthDate,
          cpfInput: cpfWasPreserved ? null : submittedCpf,
          rg: mobileRgDraft.trim(),
          address: mobileAddressDraft.trim(),
          genderIdentity: submittedGenderIdentity,
        });
      }
      if (normalizedName && normalizedName !== currentAccountName) await updateProfileName(normalizedName);
      await refreshRole({ silent: true });
      const savedCpf = cpfForStudentSave.includes("*") ? cpfForStudentSave : maskCpfSafe(cpfForStudentSave);
      setMobileCpfDraft((draft) => draft.trim() === submittedCpf ? savedCpf : draft);
      commitMobileProfileBaseline({
        name: normalizedName,
        birth: mobileBirthDraft.trim(),
        phone: mobilePhoneDraft.trim(),
        cpf: savedCpf,
        rg: mobileRgDraft.trim(),
        address: mobileAddressDraft.trim(),
        genderIdentity: genderForStudentSave,
        guardianName: mobileGuardianNameDraft.trim(),
        guardianPhone: mobileGuardianPhoneDraft.trim(),
        guardianRelation: mobileGuardianRelationDraft.trim(),
        countryCode: mobileCountryCode,
        countryIso: mobileCountryIso,
        guardianCountryCode: mobileGuardianCountryCode,
        guardianCountryIso: mobileGuardianCountryIso,
      });
      setMobileSportsBaseline({ position: mobilePositionDraft, secondaryPosition: mobileSecondaryPositionDraft, healthIssue: mobileHealthIssueDraft, healthIssueNotes: mobileHealthIssueDraft ? mobileHealthIssueNotesDraft.trim() : "", medicationUse: mobileMedicationUseDraft, medicationNotes: mobileMedicationUseDraft ? mobileMedicationNotesDraft.trim() : "", healthObservations: mobileHealthObservationsDraft.trim() });
      setMobileRequiredValidationAttempted(false);
      return true;
    } catch (error) {
      if (personalProfileReceipt && mobileProfileOwnerRef.current === mobileProfileOwner) {
        showPartialProfileSave(getFriendlyErrorMessage(error));
        await refreshRole({ silent: true });
      } else {
        showSaveToast({ error, variant: "error" });
      }
      return false;
    } finally {
      mobileProfileSaveInFlight.current = false;
      setSavingMobileProfile(false);
    }
  };

  const requestMobilePhoneVerification = async () => {
    if (
      phoneVerificationInFlight.current
      || phoneVerificationRetrySeconds > 0
      || !mobilePhoneE164
    ) return;

    phoneVerificationInFlight.current = true;
    setRequestingPhoneVerification(true);
    setPhoneVerificationError(null);
    try {
      await requestPhoneChange(mobilePhoneE164);
      setPendingPhoneVerification(mobilePhoneE164);
      setPhoneVerificationCode("");
      const requestedAt = Date.now();
      setPhoneVerificationNow(requestedAt);
      setPhoneVerificationRetryUntil(requestedAt + PHONE_VERIFICATION_RESEND_DELAY_MS);
      setShowPhoneVerificationModal(true);
    } catch (error) {
      setPhoneVerificationError(getFriendlyErrorMessage(error, "Não foi possível enviar o código."));
    } finally {
      phoneVerificationInFlight.current = false;
      setRequestingPhoneVerification(false);
    }
  };

  const confirmMobilePhone = async (code = phoneVerificationCode) => {
    if (phoneVerificationInFlight.current || !/^\d{6}$/.test(code) || !phoneVerificationRequested) return;
    phoneVerificationInFlight.current = true;
    setVerifyingPhone(true);
    setPhoneVerificationError(null);
    try {
      await verifyPhoneChange(pendingPhoneVerification, code);
      commitMobileProfileBaseline({ phone: mobilePhoneDraft, countryCode: mobileCountryCode, countryIso: mobileCountryIso });
      setPendingPhoneVerification("");
      setPhoneVerificationCode("");
      setShowPhoneVerificationModal(false);
      showSaveToast({ message: "Celular verificado.", variant: "success" });
    } catch (error) {
      setPhoneVerificationError(getFriendlyErrorMessage(error, "Código inválido ou expirado."));
    } finally {
      phoneVerificationInFlight.current = false;
      setVerifyingPhone(false);
    }
  };

  const removeMobilePhone = async () => {
    if (removingPhone) return;
    const approved = await confirm({
      title: "Remover número de celular?",
      message: "O número atual será desvinculado da conta. Depois, você poderá cadastrar outro.",
      confirmLabel: "Remover número",
      cancelLabel: "Cancelar",
      tone: "danger",
      onConfirm: async () => {
        setRemovingPhone(true);
        try {
          await removeVerifiedPhone();
          if (student) await updateStudent({ ...student, phone: "" });
          await refreshRole();
          setMobilePhoneDraft("");
          commitMobileProfileBaseline({ phone: "" });
          showSaveToast({ message: "Celular removido.", variant: "success" });
        } catch (error) {
          showSaveToast({ error, variant: "error" });
        } finally {
          setRemovingPhone(false);
        }
      },
    });
    void approved;
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- retained for the upcoming unified mobile save action while this release uses the section-level persistence flow.
  const saveMobileSportsProfile = async () => {
    if (!student || savingMobileSports) return;
    setSavingMobileSports(true);
    try {
      const nextValues = {
        position: mobilePositionDraft,
        secondaryPosition: mobileSecondaryPositionDraft,
        healthIssue: mobileHealthIssueDraft,
        healthIssueNotes: mobileHealthIssueDraft ? mobileHealthIssueNotesDraft.trim() : "",
        medicationUse: mobileMedicationUseDraft,
        medicationNotes: mobileMedicationUseDraft ? mobileMedicationNotesDraft.trim() : "",
        healthObservations: mobileHealthObservationsDraft.trim(),
      };
      await updateStudent({
        ...student,
        positionPrimary: nextValues.position,
        positionSecondary: nextValues.secondaryPosition,
        healthIssue: nextValues.healthIssue,
        healthIssueNotes: nextValues.healthIssueNotes,
        medicationUse: nextValues.medicationUse,
        medicationNotes: nextValues.medicationNotes,
        healthObservations: nextValues.healthObservations,
      });
      await refreshRole();
      setMobileHealthIssueNotesDraft(nextValues.healthIssueNotes);
      setMobileMedicationNotesDraft(nextValues.medicationNotes);
      setMobileHealthObservationsDraft(nextValues.healthObservations);
      setMobileSportsBaseline(nextValues);
      showSaveToast({ message: "Informações do atleta salvas.", variant: "success" });
    } catch (error) {
      Alert.alert("Não foi possível salvar", getFriendlyErrorMessage(error));
    } finally {
      setSavingMobileSports(false);
    }
  };

  const activeProfileEditorSection = (isStudentMobileProfile ? mobileExpandedSection : professionalExpandedSection) ?? "personal";
  const profileEditorScrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    if (editingOwnProfile) profileEditorScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [activeProfileEditorSection, editingOwnProfile]);

  if (loadingProfile) {
    return <ScreenLoadingState />;
  }

  const canEditOwnSportInterests = Boolean(
    isStudentMobileProfile && session?.user?.id && student?.studentUserId === session.user.id && profileInstitution?.id
  );
  const ownSportPriorities = student?.membershipStatus === "active"
    ? institutionClasses.groups.flatMap(group => group.classes.map(classGroup => classGroup.modality))
    : [];
  const visibleMobileCountries = (() => {
    const query = mobileCountrySearch.trim().toLocaleLowerCase("pt-BR");
    if (!query) return mobileCountryOptions.slice(0, QUICK_COUNTRY_CODES.length);
    return mobileCountryOptions.filter((country: Country) => {
      return country.name.toLocaleLowerCase("pt-BR").includes(query)
        || country.localName.toLocaleLowerCase("pt-BR").includes(query)
        || country.code.toLocaleLowerCase("pt-BR").includes(query)
        || country.dialCode.includes(query);
    }).slice(0, COUNTRY_SEARCH_RESULT_LIMIT);
  })();
  const visibleMobileGuardianCountries = (() => {
    const query = mobileGuardianCountrySearch.trim().toLocaleLowerCase("pt-BR");
    if (!query) return mobileCountryOptions.slice(0, QUICK_COUNTRY_CODES.length);
    return mobileCountryOptions.filter((country: Country) => {
      return country.name.toLocaleLowerCase("pt-BR").includes(query)
        || country.localName.toLocaleLowerCase("pt-BR").includes(query)
        || country.code.toLocaleLowerCase("pt-BR").includes(query)
        || country.dialCode.includes(query);
    }).slice(0, COUNTRY_SEARCH_RESULT_LIMIT);
  })();
  const notificationSettingSubtitle = isWeb
    ? webPushStatus === "unsupported"
      ? "Indisponível neste navegador"
      : webPushStatus === "unconfigured"
        ? "Indisponível no momento"
        : webPushStatus === "denied"
          ? "Libere nas configurações do navegador"
          : webPushStatus === "subscribed"
            ? "Ativado neste navegador"
            : "Desativado neste navegador"
    : notificationsEnabled
      ? "Ativadas"
      : "Desativadas";
  const toggleMobileSection = (section: string, setExpandedSection = setMobileExpandedSection) => {
    // Cards share the same draft and floating save action; this is not navigation.
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedSection((current) => current === section ? null : section);
  };
  const profileMutationInFlight = savingMobileProfile || athleteModalities.saving || savingSecurityContact || savingPassword
    || requestingPhoneVerification || verifyingPhone || removingPhone;
  const confirmLeaveProfileChanges = (navigate: () => void) => {
    if (profileMutationInFlight) return;
    if (!mobileHasUnsavedChanges) {
      navigate();
      return;
    }
    void confirm({
      title: "Sair sem salvar?",
      message: "Você tem alterações não salvas no perfil.",
      confirmLabel: "Descartar alterações",
      cancelLabel: "Continuar editando",
      tone: "danger",
      onConfirm: () => {
        setMobileNameDraft(mobileProfileBaseline.name);
        setMobileBirthDraft(mobileProfileBaseline.birth);
        setMobilePhoneDraft(mobileProfileBaseline.phone);
        setMobileCpfDraft(mobileProfileBaseline.cpf);
        setMobileRgDraft(mobileProfileBaseline.rg);
        setMobileAddressDraft(mobileProfileBaseline.address);
        setMobileGenderIdentityDraft(mobileProfileBaseline.genderIdentity);
        setMobileGuardianNameDraft(mobileProfileBaseline.guardianName);
        setMobileGuardianPhoneDraft(mobileProfileBaseline.guardianPhone);
        setMobileGuardianRelationDraft(mobileProfileBaseline.guardianRelation);
        setMobileCountryCode(mobileProfileBaseline.countryCode);
        setMobileCountryIso(mobileProfileBaseline.countryIso);
        setMobileGuardianCountryCode(mobileProfileBaseline.guardianCountryCode);
        setMobileGuardianCountryIso(mobileProfileBaseline.guardianCountryIso);
        setMobilePositionDraft(mobileSportsBaseline.position);
        setMobileSecondaryPositionDraft(mobileSportsBaseline.secondaryPosition);
        setMobileHealthIssueDraft(mobileSportsBaseline.healthIssue);
        setMobileHealthIssueNotesDraft(mobileSportsBaseline.healthIssueNotes);
        setMobileMedicationUseDraft(mobileSportsBaseline.medicationUse);
        setMobileMedicationNotesDraft(mobileSportsBaseline.medicationNotes);
        setMobileHealthObservationsDraft(mobileSportsBaseline.healthObservations);
        athleteModalities.discard();
        setPendingProfileNotice(null);
        setMobileRequiredValidationAttempted(false);
        setSecurityContactDraft(accountSecurity.securityContactEmail);
        securityContact.setCode("");
        setSecurityContactError(null);
        setNewPassword("");
        setPasswordConfirmation("");
        setNewPasswordError(null);
        setPasswordConfirmationError(null);
        setShowNewPassword(false);
        setShowPasswordConfirmation(false);
        navigate();
      },
    }).then((left) => {
      if (left) return;
      const guardianFields = [
        mobileGuardianNameDraft.trim() !== mobileProfileBaseline.guardianName.trim() ? "Nome" : "",
        mobileGuardianPhoneDraft.trim() !== mobileProfileBaseline.guardianPhone.trim() || mobileGuardianCountryCode !== mobileProfileBaseline.guardianCountryCode ? "Celular" : "",
        mobileGuardianRelationDraft.trim() !== mobileProfileBaseline.guardianRelation.trim() ? "Parentesco" : "",
      ].filter(Boolean);
      const hasPendingSports = athleteModalities.dirty
        || mobilePositionDraft !== mobileSportsBaseline.position
        || mobileSecondaryPositionDraft !== mobileSportsBaseline.secondaryPosition;
      const section = guardianFields.length ? "guardian"
        : mobileAddressHasChanges && inlineProfile ? "address"
        : mobileProfileHasChanges ? "personal"
        : hasPendingSports ? "sports"
        : mobileSportsHasChanges ? "health"
        : "security";
      const title = { guardian: "Responsável", address: "Endereço", personal: "Dados pessoais", sports: "Modalidade esportiva", health: "Saúde", security: "Conta e segurança" }[section];
      setMobileExpandedSection(section);
      if (inlineProfile) setProfileEditorOpen(true);
      if (staffProfile) setProfessionalExpandedSection(section === "security" ? "account" : section === "address" ? "address" : "personal");
      const notices: Record<string, { message: string; snapshot: string }> = {};
      for (const [card, fields] of Object.entries(pendingCardFields)) {
        const changed = fields.filter(([, draft, saved]) => String(draft ?? "").trim() !== String(saved ?? "").trim()).map(([label]) => label);
        if (changed.length) notices[card] = { message: `Não salvo: ${changed.join(", ")}.`, snapshot: pendingCardSnapshot(card) };
      }
      setPendingProfileNotice(notices);
      if (Platform.OS === "web") requestAnimationFrame(() => document.getElementById(`profile-section-${title}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
    });
  };

  const leaveMobileProfile = (destination?: () => void) => {
    confirmLeaveProfileChanges(() => {
      allowProfileNavigation.current = true;
      if (destination) destination();
      else if (fromManagement === "1" && pathname.startsWith("/coord/profile") && session?.user.id) {
        router.replace({ pathname: "/coord/management", params: { memberProfile: session.user.id } });
      } else navigateBackOrReplace({ router, fallback: isStudentMobileProfile ? "/student/home" : scopedRoutes.home });
    });
  };
  const openProfileEditor = () => {
    setMobileExpandedSection("personal");
    setProfessionalExpandedSection("personal");
    setProfileEditorOpen(true);
  };
  const selectProfileEditorSection = (section: string) => {
    setMobileCountryMenuOpen(false);
    setMobileGuardianCountryMenuOpen(false);
    if (isStudentMobileProfile) setMobileExpandedSection(section);
    else setProfessionalExpandedSection(section);
  };
  const closeProfileEditor = () => confirmLeaveProfileChanges(() => {
    selectProfileEditorSection("personal");
    setProfileEditorOpen(false);
  });

  // eslint-disable-next-line react-hooks/refs -- Android back uses the latest draft-aware editor handler.
  closeProfileEditorHandler.current = closeProfileEditor;
  // eslint-disable-next-line react-hooks/refs -- navigation guard must always expose the latest draft-aware handler to the focus registration callback.
  pendingNavigationHandler.current = leaveMobileProfile;
  // eslint-disable-next-line react-hooks/refs -- expose the current draft to the focused-screen guard.
  pendingRefreshHandler.current = (refresh) => {
    if (profileMutationInFlight) return;
    if (!mobileHasUnsavedChanges) { refresh(); return; }
    void confirm({
      title: "Alterações não salvas",
      message: mobileSecurityHasChanges
        ? "Conclua as alterações de segurança antes de atualizar a tela."
        : "Deseja salvar suas alterações antes de atualizar?",
      confirmLabel: mobileSecurityHasChanges ? "Continuar editando" : "Salvar e atualizar",
      cancelLabel: "Cancelar",
      loadingLabel: "Salvando...",
      onConfirm: async () => {
        if (mobileSecurityHasChanges) return;
        if ((mobileProfileHasChanges || mobileSportsHasChanges) && !(await saveMobileStudentProfile())) {
          throw new Error("As alterações não foram salvas. Revise os campos.");
        }
        if (athleteModalities.dirty && !(await athleteModalities.save())) {
          throw new Error("Não foi possível salvar as modalidades.");
        }
        refresh();
      },
    });
  };

  const personalFieldBackground = editingOwnProfile ? colors.background : colors.inputBg;
  const accountSecuritySectionContent = (fieldMinHeight?: number) => (
    <>
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.muted, fontSize: 12 }}>E-mail da conta</Text>
        <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>
          {accountSecurity.loginLabel}
        </Text>
      </View>
      <SecurityContactFields
        model={securityContact}
        Field={AccountTextField}
        ErrorBalloon={FloatingFieldError}
        fieldMinHeight={fieldMinHeight}
        fieldBackgroundColor={editingOwnProfile ? personalFieldBackground : undefined}
      />
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "800" }}>
        Alterar senha
      </Text>
      <AccountTextField
        label="Nova senha"
        fieldMinHeight={fieldMinHeight}
        fieldBackgroundColor={personalFieldBackground}
        value={newPassword}
        onChangeText={(value) => {
          setNewPassword(value);
          setNewPasswordError(null);
          setPasswordChanged(false);
        }}
        placeholder="Mínimo de 8 caracteres"
        error={newPasswordError}
        secureTextEntry
        passwordVisible={showNewPassword}
        onTogglePassword={() => setShowNewPassword((current) => !current)}
        autoComplete="new-password"
      />
      <AccountTextField
        label="Confirmar nova senha"
        fieldMinHeight={fieldMinHeight}
        fieldBackgroundColor={personalFieldBackground}
        value={passwordConfirmation}
        onChangeText={(value) => {
          setPasswordConfirmation(value);
          setPasswordConfirmationError(
            value && newPassword && value !== newPassword
              ? "As senhas não conferem."
              : null,
          );
        }}
        placeholder="Repita a nova senha"
        error={passwordConfirmationError}
        secureTextEntry
        passwordVisible={showPasswordConfirmation}
        onTogglePassword={() => setShowPasswordConfirmation((current) => !current)}
        autoComplete="new-password"
        returnKeyType="done"
        onSubmitEditing={() => {
          if (canChangePassword) void savePassword();
        }}
      />
      <Button
        label={savingPassword ? "Alterando..." : "Alterar senha"}
        onPress={() => void savePassword()}
        disabled={!canChangePassword}
      />
      {passwordChanged ? (
        <Text style={{ color: colors.primaryBg, fontSize: 12 }}>
          Senha alterada com sucesso.
        </Text>
      ) : null}
    </>
  );

  const profileRefreshControl = (
          <AppRefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await Promise.all([refreshRole(), institutionClasses.refresh()]);
                const data = profileClassesOrganizationId
                  ? await getClasses({ organizationId: profileClassesOrganizationId }) : [];
                setClasses(data);
              } catch {
                Alert.alert("Não foi possível atualizar", "Confira sua conexão e tente novamente.");
              } finally {
                setRefreshing(false);
              }
            }}
            tintColor={colors.text}
            colors={[colors.text]}
          />
  );
  const desktopSettingsFieldMinHeight = Platform.OS === "web" && responsiveLayout.supportsSplitView ? 40 : undefined;
  const settingsFieldMinHeight = desktopSettingsFieldMinHeight ?? 50;
  const desktopStaffFieldMinHeight = staffProfile ? desktopSettingsFieldMinHeight : undefined;
  const ProfileEditSection = editingOwnProfile ? OwnProfileEditorPanel : MobileProfileSection;
  const addressEditorPanel = (
    <OwnProfileEditorPanel editorKey="address" title="Endereço" keepMounted
      expanded={activeProfileEditorSection === "address"} pendingMessage={pendingNoticeFor("address")}>
      <PostalAddressField value={mobileAddressDraft} onChange={setMobileAddressDraft}
        fieldMinHeight={desktopSettingsFieldMinHeight} fieldBackgroundColor={personalFieldBackground} />
    </OwnProfileEditorPanel>
  );
  const profileEmailField = (minHeight = 50) => (
    <View style={{ gap: 7 }}>
      <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>E-mail da conta</Text>
      <View style={{ minHeight, borderRadius: 12, borderWidth: 1, borderColor: colors.border,
        backgroundColor: personalFieldBackground, paddingHorizontal: 14, justifyContent: "center" }}>
        <Text selectable style={{ color: colors.muted, opacity: 0.65, fontSize: 14 }}>{accountSecurity.loginLabel}</Text>
      </View>
    </View>
  );
  const profileEditorPhoto = (
    <ProfileEditorPhoto hasPhoto={Boolean(currentProfilePhoto)} onOpen={() => setShowPhotoSheet(true)}
      onSelect={pickPhoto} avatar={currentProfilePhoto
        ? <ProfileAvatarPhoto uri={currentProfilePhoto} size={56} />
        : <GoAtletaIcon name="personSolid" color={colors.muted} size={24} />} />
  );
  const profileContent = (
      <ProfileSettingsBody scrollRef={profileEditorScrollRef} embedded={inlineProfile && !editingOwnProfile}
        testID={editingOwnProfile ? "profile-editor" : "profile-settings-page"}
        keyboardShouldPersistTaps="handled"
        style={editingOwnProfile ? { width: "100%", flexGrow: 0, flexShrink: 1 }
          : Platform.OS === "web" && responsiveLayout.usesWorkspaceShell ? ({ overflowY: "scroll" } as any) : undefined}
        automaticallyAdjustKeyboardInsets={editingOwnProfile}
        contentContainerStyle={{
          paddingTop: 16,
          paddingHorizontal: editingOwnProfile ? 2 : 0,
          paddingBottom: editingOwnProfile ? 12 : Math.max(
            16,
            insets.bottom + (responsiveLayout.isMobile ? 92 : 16),
            Platform.OS === "web" && mobileProfileHasChanges ? 96 : 0,
          ),
        }}
        refreshControl={editingOwnProfile ? undefined : profileRefreshControl}
      >

        {isStudentMobileProfile ? (
          <ResponsivePage variant="dashboard" gap={responsiveLayout.density.pageGap} style={{ width: "100%", paddingHorizontal: 0, paddingBottom: 12 }}>
            <View style={{ gap: responsiveLayout.density.pageGap }}>
            <View key="student-settings" style={{ minWidth: 0, gap: metrics.gap }}>
              {editingOwnProfile ? <>
              <OwnProfileEditorPanel editorKey="personal"
                title="Dados pessoais"
                pendingMessage={pendingNoticeFor("personal")}

                expanded={mobileExpandedSection === "personal"}

              >
                {() => (<>
                {profileEditorPhoto}
                <ProfileEditorFields>
                <View style={{ gap: 7 }}>
                  <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>Nome completo</Text>
                  <View style={{
                    minHeight: settingsFieldMinHeight,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: mobileRequiredValidationAttempted && mobileRequiredFieldErrors.name ? colors.dangerBorder : colors.border,
                    backgroundColor: personalFieldBackground,
                    paddingHorizontal: 14,
                    justifyContent: "center",
                    position: "relative",
                    overflow: "visible",
                  }}>
                    <FloatingFieldError message={mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.name : null} />
                    <TextInput
                      accessibilityLabel="Nome completo"
                      autoCapitalize="words"
                      value={mobileNameDraft}
                      onChangeText={setMobileNameDraft}
                      style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                    />
                  </View>
                </View>
                {profileEmailField(settingsFieldMinHeight)}
                <View style={{ gap: 7 }}>
                  <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>Data de nascimento</Text>
                  <View style={{ minHeight: settingsFieldMinHeight, borderRadius: 12, borderWidth: 1, borderColor: mobileRequiredValidationAttempted && mobileRequiredFieldErrors.birthDate ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", position: "relative", overflow: "visible" }}>
                    <FloatingFieldError message={mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.birthDate : null} />
                    <NativeDateInput
                      accessibilityLabel="Data de nascimento"
                      inputHeight={desktopSettingsFieldMinHeight === undefined ? undefined : desktopSettingsFieldMinHeight - 2}
                      value={Platform.OS === "web" ? (parseStudentBirthDate(mobileBirthDraft) ?? "") : mobileBirthDraft}
                      onChangeText={(value) => {
                        if (Platform.OS === "web") {
                          setMobileBirthDraft(value ? formatStudentBirthDate(value) : "");
                          return;
                        }
                        const digits = value.replace(/\D/g, "").slice(0, 8);
                        setMobileBirthDraft([digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/"));
                      }}
                    />
                    {Platform.OS === "web" ? null : <GoAtletaIcon name="calendar" size={18} color={colors.muted} />}
                  </View>
                </View>
                <View style={{ gap: 7 }}>
                  <ProfilePhoneLabel label="Celular do atleta" hasNumber={Boolean(mobilePhoneDraft)} verified={isDisplayedPhoneVerified} />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View ref={mobileCountryTriggerRef} collapsable={false} style={{ opacity: isDisplayedPhoneVerified ? 0.55 : 1 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Selecionar código do país"
                        accessibilityState={{ expanded: mobileCountryMenuOpen, disabled: isDisplayedPhoneVerified }}
                      disabled={isDisplayedPhoneVerified}
                        onPress={() => {
                          if (mobileCountryMenuOpen) {
                            setMobileCountryMenuOpen(false);
                            return;
                          }
                          mobileCountryTriggerRef.current?.measureInWindow((x, y, width, height) => {
                            setMobileCountryMenuLayout({ x, y, width, height });
                            setMobileCountryMenuOpen(true);
                          });
                        }}
                        style={({ pressed }) => ({ minHeight: settingsFieldMinHeight, minWidth: 104, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.secondaryBg : colors.inputBg, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 7 })}
                      >
                        <CountryFlagIcon isoCode={mobileCountryIso} />
                        <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{mobileCountryCode}</Text>
                        <GoAtletaIcon name="chevronDown" size={14} color={colors.muted} />
                      </Pressable>
                    </View>
                    <View style={{ minHeight: settingsFieldMinHeight, flex: 1, borderRadius: 12, borderWidth: 1, borderColor: (mobileRequiredValidationAttempted && mobileRequiredFieldErrors.phone) || phoneRequestError ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingLeft: 14, paddingRight: mobilePhoneNeedsVerification ? 6 : 14, flexDirection: "row", alignItems: "center", position: "relative", overflow: "visible" }}>
                      <FloatingFieldError message={(mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.phone : null) || phoneRequestError} />
                      <TextInput
                        accessibilityLabel="Celular" editable={!isDisplayedPhoneVerified} accessibilityState={{ disabled: isDisplayedPhoneVerified }}
                        keyboardType="phone-pad"
                        placeholder="(00) 00000-0000"
                        placeholderTextColor={colors.muted}
                        value={mobilePhoneDraft}
                        onChangeText={(value) => {
                          const digits = value.replace(/\D/g, "").slice(0, 11);
                          setMobilePhoneDraft(digits ? formatStudentPhone(digits) : "");
                          setPendingPhoneVerification("");
                          setPhoneVerificationCode("");
                          setPhoneVerificationError(null);
                          setPhoneVerificationRetryUntil(0);
                        }}
                        style={{ flex: 1, minWidth: 0, color: isDisplayedPhoneVerified ? colors.muted : colors.text, opacity: isDisplayedPhoneVerified ? 0.65 : 1, fontSize: 14, paddingVertical: 0, paddingRight: 8, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                      />
                      {isDisplayedPhoneVerified ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Remover número de celular"
                          onPress={() => void removeMobilePhone()}
                          disabled={removingPhone}
                          suppressWebHoverFeedback
                          disableWebPressScale
                          style={({ pressed }) => ({
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: pressed ? colors.dangerBg : "transparent",
                            opacity: removingPhone ? 0.55 : 1,
                          })}
                        >
                          <GoAtletaIcon name="trash" size={17} color={colors.dangerText} />
                        </Pressable>
                      ) : phoneVerificationEnabled && mobilePhoneNeedsVerification && Boolean(mobilePhoneE164) ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={phoneVerificationRequested ? "Confirmar celular" : "Validar celular pelo WhatsApp"}
                          onPress={() => { if (phoneVerificationRequested) setShowPhoneVerificationModal(true); else void requestMobilePhoneVerification(); }}
                          disabled={requestingPhoneVerification}
                          disableWebPressScale
                          style={({ pressed }) => ({
                            minHeight: 38,
                            paddingHorizontal: 12,
                            borderRadius: 10,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: colors.primaryBg,
                            opacity: requestingPhoneVerification ? 0.55 : pressed ? 0.84 : 1,
                          })}
                        >
                          <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: "800" }}>
                            {requestingPhoneVerification
                              ? "Enviando..."
                              : phoneVerificationRequested
                                ? "Confirmar celular"
                                : "Validar"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  <AnchoredDropdown
                    visible={mobileCountryMenuOpen}
                    layout={mobileCountryMenuLayout}
                    container={null}
                    animationStyle={{ opacity: 1 }}
                    zIndex={6000}
                    maxHeight={344}
                    nestedScrollEnabled
                    density="menu" surface="solid"
                    fitContent
                    preferredWidth={320}
                    interactiveRefs={[mobileCountryTriggerRef]}
                    onRequestClose={() => setMobileCountryMenuOpen(false)}
                  >
                    <View style={{ paddingHorizontal: 6, paddingTop: 6, paddingBottom: 4 }}>
                      <View style={{ minHeight: desktopSettingsFieldMinHeight ?? 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <GoAtletaIcon name="search" size={16} color={colors.muted} />
                        <TextInput
                          accessibilityLabel="Buscar país ou código"
                          placeholder="Buscar país ou código"
                          placeholderTextColor={colors.muted}
                          value={mobileCountrySearch}
                          onChangeText={setMobileCountrySearch}
                          style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                        />
                      </View>
                    </View>
                    {visibleMobileCountries.map((country) => {
                      const countryName = country.localName || country.name;
                      return (
                      <AnchoredDropdownOption
                        key={`${country.code}-${country.dialCode}`}
                        active={mobileCountryIso === country.code}
                        density="compact"
                        onPress={() => {
                          setMobileCountryIso(country.code);
                          setMobileCountryCode(country.dialCode);
                          setMobileCountrySearch("");
                          setMobileCountryMenuOpen(false);
                          setPendingPhoneVerification("");
                          setPhoneVerificationCode("");
                          setPhoneVerificationError(null);
                        }}
                      >
                        <View style={{ minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 }}>
                          <CountryFlagIcon isoCode={country.code} />
                          <Text style={{ flex: 1, color: mobileCountryIso === country.code ? colors.primaryText : colors.text, fontSize: metrics.metadataFontSize }}>{countryName}</Text>
                          <Text style={{ color: mobileCountryIso === country.code ? colors.primaryText : colors.muted, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{country.dialCode}</Text>
                        </View>
                      </AnchoredDropdownOption>
                      );
                    })}
                  </AnchoredDropdown>

                </View>
                    {[
                      { label: "CPF", accessibilityLabel: "CPF", value: mobileCpfDraft, onChangeText: (value: string) => setMobileCpfDraft(maskCpf(value)), placeholder: "000.000.000-00", keyboardType: "number-pad" as const },
                      { label: "RG (opcional)", accessibilityLabel: "RG", value: mobileRgDraft, onChangeText: (value: string) => setMobileRgDraft(formatRg(value)), placeholder: "RG", keyboardType: "default" as const },
                    ].map((field) => {
                      const fieldError = field.accessibilityLabel === "CPF" && mobileRequiredValidationAttempted
                        ? mobileRequiredFieldErrors.cpf
                        : null;
                      return (
                      <View key={field.label} style={{ gap: 7 }}>
                        <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{field.label}</Text>
                        <View style={{ minHeight: settingsFieldMinHeight, borderRadius: 12, borderWidth: 1, borderColor: fieldError ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 14, justifyContent: "center", position: "relative", overflow: "visible" }}>
                          <FloatingFieldError message={fieldError} />
                          <TextInput
                            accessibilityLabel={field.accessibilityLabel}
                            keyboardType={field.keyboardType}
                            placeholder={field.placeholder}
                            placeholderTextColor={colors.muted}
                            value={field.value}
                            onChangeText={field.onChangeText}
                            style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                          />
                        </View>
                      </View>
                      );
                    })}
                </ProfileEditorFields>
                <GenderIdentityField value={mobileGenderIdentityDraft} onChange={setMobileGenderIdentityDraft} fieldMinHeight={desktopSettingsFieldMinHeight} />
              </>)}
              </OwnProfileEditorPanel>
              {addressEditorPanel}
              <OwnProfileEditorPanel editorKey="security"
                title="Conta e segurança"
                pendingMessage={pendingNoticeFor("security")}

                expanded={mobileExpandedSection === "security"}

              >
                {() => accountSecuritySectionContent(desktopSettingsFieldMinHeight)}
              </OwnProfileEditorPanel>
              <OwnProfileEditorPanel editorKey="guardian"
                title="Responsável"
                pendingMessage={pendingNoticeFor("guardian")}

                expanded={mobileExpandedSection === "guardian"}

              >
                {() => (<>
                <View style={{ gap: 10 }}>
                  <View style={{ gap: 7 }}>
                    <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Nome do responsável</Text>
                    <View style={{ minHeight: settingsFieldMinHeight, borderRadius: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, justifyContent: "center" }}>
                      <TextInput accessibilityLabel="Nome do responsável" value={mobileGuardianNameDraft} onChangeText={setMobileGuardianNameDraft} placeholder="Nome completo" placeholderTextColor={colors.muted} style={{ color: colors.text, fontSize: 14, borderRadius: 0 }} />
                    </View>
                  </View>
                    <View style={{ gap: 7 }}>
                      <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Celular do responsável</Text>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <View ref={mobileGuardianCountryTriggerRef} collapsable={false}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Selecionar código do país do responsável"
                            accessibilityState={{ expanded: mobileGuardianCountryMenuOpen }}
                            onPress={() => {
                              if (mobileGuardianCountryMenuOpen) {
                                setMobileGuardianCountryMenuOpen(false);
                                return;
                              }
                              mobileGuardianCountryTriggerRef.current?.measureInWindow((x, y, width, height) => {
                                setMobileGuardianCountryMenuLayout({ x, y, width, height });
                                setMobileGuardianCountryMenuOpen(true);
                              });
                            }}
                            style={({ pressed }) => ({ minHeight: settingsFieldMinHeight, minWidth: 104, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.secondaryBg : colors.inputBg, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 7 })}
                          >
                            <CountryFlagIcon isoCode={mobileGuardianCountryIso} />
                            <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{mobileGuardianCountryCode}</Text>
                            <GoAtletaIcon name="chevronDown" size={14} color={colors.muted} />
                          </Pressable>
                        </View>
                        <View style={{ minHeight: settingsFieldMinHeight, flex: 1, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, paddingHorizontal: 14, justifyContent: "center" }}>
                          <TextInput
                            accessibilityLabel="Celular do responsável"
                            keyboardType="phone-pad"
                            placeholder="(00) 00000-0000"
                            placeholderTextColor={colors.muted}
                            value={mobileGuardianPhoneDraft}
                            onChangeText={(value) => {
                              const digits = value.replace(/\D/g, "").slice(0, 15);
                              setMobileGuardianPhoneDraft(
                                mobileGuardianCountryIso === "BR" && digits.length <= 11
                                  ? (digits ? formatStudentPhone(digits) : "")
                                  : digits,
                              );
                            }}
                            style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                          />
                        </View>
                      </View>
                      <AnchoredDropdown
                        visible={mobileGuardianCountryMenuOpen}
                        layout={mobileGuardianCountryMenuLayout}
                        container={null}
                        animationStyle={{ opacity: 1 }}
                        zIndex={6100}
                        maxHeight={344}
                        nestedScrollEnabled
                        density="menu" surface="solid"
                        fitContent
                        preferredWidth={320}
                        interactiveRefs={[mobileGuardianCountryTriggerRef]}
                        onRequestClose={() => setMobileGuardianCountryMenuOpen(false)}
                      >
                        <View style={{ paddingHorizontal: 6, paddingTop: 6, paddingBottom: 4 }}>
                          <View style={{ minHeight: desktopSettingsFieldMinHeight ?? 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <GoAtletaIcon name="search" size={16} color={colors.muted} />
                            <TextInput
                              accessibilityLabel="Buscar país ou código do responsável"
                              placeholder="Buscar país ou código"
                              placeholderTextColor={colors.muted}
                              value={mobileGuardianCountrySearch}
                              onChangeText={setMobileGuardianCountrySearch}
                              style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                            />
                          </View>
                        </View>
                        {visibleMobileGuardianCountries.map((country) => {
                          const countryName = country.localName || country.name;
                          return (
                            <AnchoredDropdownOption
                              key={`guardian-${country.code}-${country.dialCode}`}
                              active={mobileGuardianCountryIso === country.code}
                              density="compact"
                              onPress={() => {
                                setMobileGuardianCountryIso(country.code);
                                setMobileGuardianCountryCode(country.dialCode);
                                setMobileGuardianCountrySearch("");
                                setMobileGuardianCountryMenuOpen(false);
                              }}
                            >
                              <View style={{ minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 }}>
                                <CountryFlagIcon isoCode={country.code} />
                                <Text style={{ flex: 1, color: mobileGuardianCountryIso === country.code ? colors.primaryText : colors.text, fontSize: metrics.bodyFontSize }}>{countryName}</Text>
                                <Text style={{ color: mobileGuardianCountryIso === country.code ? colors.primaryText : colors.muted, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{country.dialCode}</Text>
                              </View>
                            </AnchoredDropdownOption>
                          );
                        })}
                      </AnchoredDropdown>
                    </View>
                    <View style={{ gap: 7 }}>
                      <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Parentesco</Text>
                      <View style={{ minHeight: settingsFieldMinHeight, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, paddingHorizontal: 14, justifyContent: "center" }}>
                        <TextInput
                          accessibilityLabel="Parentesco"
                          placeholder="Ex.: mãe, pai ou responsável"
                          placeholderTextColor={colors.muted}
                          value={mobileGuardianRelationDraft}
                          onChangeText={setMobileGuardianRelationDraft}
                          style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                        />
                      </View>
                    </View>
                  </View>
              </>)}
              </OwnProfileEditorPanel>

              <OwnProfileEditorPanel editorKey="organization"
                title="Instituição"
                expanded={mobileExpandedSection === "organization"}

              >
                {() => (<>
                {profileInstitution?.name ? (
                  <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{profileInstitution.name}</Text>
                ) : null}
                {!profileInstitution ? (
                  <Button label="Encontrar instituição" onPress={() => router.push({ pathname: "/pending", params: { returnTo: "/student/profile" } })} />
                ) : institutionClasses.loading || loadingClasses ? (
                  <Text style={{ color: colors.muted }}>Carregando turmas...</Text>
                ) : institutionClasses.error ? (
                  <Text style={{ color: colors.muted }}>Não foi possível carregar as turmas.</Text>
                ) : institutionClasses.groups.length ? (
                  institutionClasses.groups.map((group) => (
                    <View key={group.classes[0].unitId || group.name} style={{ gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <GoAtletaIcon name="location" size={18} color={colors.muted} />
                        <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700", flex: 1 }}>{group.name}</Text>
                      </View>
                      {group.classes.map((item) => (
                        <Text key={item.id} style={{ color: colors.muted, fontSize: metrics.bodyFontSize, marginLeft: 26 }}>{item.name}</Text>
                      ))}
                    </View>
                  ))
                ) : <Text style={{ color: colors.muted }}>Nenhuma turma vinculada.</Text>}
              </>)}
              </OwnProfileEditorPanel>

              <OwnProfileEditorPanel editorKey="sports"
                title="Modalidade esportiva"
                pendingMessage={pendingNoticeFor("sports")}

                expanded={mobileExpandedSection === "sports"}

              >
                {() => (<>
                <View style={{ gap: 7 }}>
                  <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Modalidades do perfil esportivo</Text>
                  {athleteModalities.loading ? <Text style={{ color: colors.muted }}>Carregando modalidades...</Text> : athleteModalities.ready ? <PositionPicker fieldMinHeight={desktopSettingsFieldMinHeight} value={athleteModalities.selected} lockedValues={athleteModalities.automatic} options={CLASS_MODALITY_OPTIONS} maxSelections={CLASS_MODALITY_OPTIONS.length} searchLabel="Pesquisar modalidades" onChange={athleteModalities.change} /> : null}
                  {athleteModalities.error ? <Text style={{ color: colors.muted }}>{athleteModalities.error}</Text> : null}
                  {athleteModalities.error && !athleteModalities.dirty ? <Button label="Tentar novamente" onPress={athleteModalities.reload} /> : null}
                </View>
                {canEditOwnSportInterests && student && profileInstitution ? (
                  <SportInterestChips organizationId={profileInstitution.id} studentId={student.id}
                    priorityModalities={ownSportPriorities} />
                ) : null}
                {athleteModalities.selected.includes("voleibol") ? <><View style={{ gap: 8 }}>
                  <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Posições no voleibol</Text>
                  <PositionPicker fieldMinHeight={desktopSettingsFieldMinHeight} value={[mobilePositionDraft, mobileSecondaryPositionDraft].filter((position) => position !== "indefinido")} options={ATHLETE_POSITION_OPTIONS} onChange={(positions) => {
                    setMobilePositionDraft(positions[0] ?? "indefinido");
                    setMobileSecondaryPositionDraft(positions[1] ?? "indefinido");
                  }} />
                </View>
                </> : null}
              </>)}
              </OwnProfileEditorPanel>
              <OwnProfileEditorPanel editorKey="health"
                title="Saúde"
                pendingMessage={pendingNoticeFor("health")}

                expanded={mobileExpandedSection === "health"}

              >
                {() => (<>
                <SettingsRow
                  icon="engagement"
                  iconBg="transparent"
                  label="Possui algum problema de saúde?"
                  subtitle={mobileHealthIssueDraft ? "Sim" : "Não"}
                  onPress={() => setMobileHealthIssueDraft((value) => !value)}
                  rightContent={<ProfileToggle enabled={mobileHealthIssueDraft} />}
                />
                <AnimatedFieldDetails open={mobileHealthIssueDraft}>
                  <View style={{ gap: 7 }}>
                    <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Qual?</Text>
                    <View style={{ minHeight: settingsFieldMinHeight, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, paddingHorizontal: 14, justifyContent: "center" }}>
                      <TextInput accessibilityLabel="Qual problema de saúde?" placeholder="Descreva o problema de saúde" placeholderTextColor={colors.muted} value={mobileHealthIssueNotesDraft} onChangeText={setMobileHealthIssueNotesDraft} style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }} />
                    </View>
                  </View>
                </AnimatedFieldDetails>
                <SettingsRow
                  icon="engagement"
                  iconBg="transparent"
                  label="Uso de medicamento"
                  subtitle={mobileMedicationUseDraft ? "Sim" : "Não"}
                  onPress={() => setMobileMedicationUseDraft((value) => !value)}
                  rightContent={<ProfileToggle enabled={mobileMedicationUseDraft} />}
                />
                <AnimatedFieldDetails open={mobileMedicationUseDraft}>
                  <View style={{ gap: 7 }}>
                    <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Qual medicamento?</Text>
                    <View style={{ minHeight: settingsFieldMinHeight, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, paddingHorizontal: 14, justifyContent: "center" }}>
                      <TextInput accessibilityLabel="Medicamento em uso" placeholder="Informe o medicamento" placeholderTextColor={colors.muted} value={mobileMedicationNotesDraft} onChangeText={setMobileMedicationNotesDraft} style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }} />
                    </View>
                  </View>
                </AnimatedFieldDetails>
                <View style={{ gap: 7 }}>
                  <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Observações de saúde</Text>
                  <View style={{ minHeight: desktopSettingsFieldMinHeight ?? 82, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg, paddingHorizontal: 14, paddingVertical: desktopSettingsFieldMinHeight === undefined ? 12 : 0 }}>
                    <TextInput
                      accessibilityLabel="Observações de saúde"
                      multiline
                      textAlignVertical="top"
                      placeholder="Alergias, restrições ou cuidados importantes"
                      placeholderTextColor={colors.muted}
                      value={mobileHealthObservationsDraft}
                      onChangeText={setMobileHealthObservationsDraft}
                      style={{
                        minHeight: desktopSettingsFieldMinHeight === undefined ? 56 : undefined,
                        height: desktopSettingsFieldMinHeight === undefined ? undefined : desktopSettingsFieldMinHeight - 2,
                        color: colors.text,
                        fontSize: 14,
                        paddingVertical: desktopSettingsFieldMinHeight === undefined ? 0 : 8,
                        borderRadius: 0,
                        ...(Platform.OS === "web" ? ({ outlineStyle: "none", resize: "none" } as any) : {}),
                      }}
                    />
                  </View>
                </View>
              </>)}
              </OwnProfileEditorPanel>

              </> : <>
              <View style={{ overflow: "hidden", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
              <MobileProfileSection compact
                icon="notifications"
                title="Notificações"
                subtitle="Preferências de alertas"
                expanded={mobileSettingsExpandedSection === "notifications"}
                onPress={() => toggleMobileSection("notifications", setMobileSettingsExpandedSection)}
                grouped
              >
                {() => (<>
                <SettingsRow
                  icon="notifications"
                  iconBg="transparent"
                  label={isWeb ? "Notificações do navegador" : "Notificações do app"}
                  subtitle={notificationSettingSubtitle}
                  onPress={handleToggleNotifications}
                  rightContent={<ProfileToggle enabled={notificationsEnabled} />}
                />
              </>)}
              </MobileProfileSection>

              <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: 14 }} />

              <MobileProfileSection compact
                icon="darkMode"
                title="Aparência"
                subtitle="Tema e visual do app"
                expanded={mobileSettingsExpandedSection === "appearance"}
                onPress={() => toggleMobileSection("appearance", setMobileSettingsExpandedSection)}
                grouped
              >
                {() => (<>
                <SettingsRow icon="darkMode" iconBg="transparent" label="Modo escuro" subtitle={mode === "dark" ? "Ativado" : "Desativado"} onPress={toggleMode} rightContent={<ProfileToggle enabled={mode === "dark"} />} />
              </>)}
              </MobileProfileSection>

              <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: 14 }} />

              <MobileProfileSection compact
                icon="google"
                title="Integrações"
                subtitle={accountSecurity.googleConnected ? `Conectada como ${accountSecurity.accountEmail}` : "Não conectada"}
                expanded={mobileSettingsExpandedSection === "google"}
                onPress={() => toggleMobileSection("google", setMobileSettingsExpandedSection)}
                grouped
              >
                {() => (<>
                <SettingsRow icon="google" iconBg="transparent" label="Google" subtitle={linkingGoogle ? "Conectando…" : accountSecurity.googleLabel} onPress={accountSecurity.googleConnected ? undefined : handleLinkGoogle} rightContent={<View />} />
                {accountSecurity.googleConnected ? (
                  <Button
                    variant="danger"
                    label={unlinkingGoogle ? "Desvinculando..." : "Desvincular Google"}
                    onPress={handleUnlinkGoogle}
                    disabled={unlinkingGoogle}
                  />
                ) : null}
                <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{accountSecurity.providerDescription}</Text>
              </>)}
              </MobileProfileSection>

              </View>

              <SettingsRow
                icon="logout"
                iconBg="rgba(255, 130, 130, 0.12)"
                label="Sair"
                onPress={async () => { await signOut(); }}
                rightContent={<View />}
              />
              <View style={{ gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: dangerZoneExpanded }}
                  accessibilityLabel={dangerZoneExpanded ? "Recolher zona sensível" : "Mostrar zona sensível"}
                  onPress={() => setDangerZoneExpanded((current) => !current)}
                  suppressWebHoverFeedback
                  style={{ minHeight: 40, alignSelf: "flex-start", paddingHorizontal: 4, flexDirection: "row", alignItems: "center", gap: 7 }}
                >
                  <Text style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize, fontWeight: "700", textDecorationLine: "underline" }}>Zona sensível</Text>
                  <GoAtletaIcon name={dangerZoneExpanded ? "chevronUp" : "chevronDown"} size={15} color={colors.dangerText} />
                </Pressable>
                {dangerZoneExpanded ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Excluir conta"
                    onPress={openAccountDeletion}
                    style={({ pressed }) => ({
                      minHeight: 64,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: radius.card,
                      borderWidth: 1,
                      borderColor: colors.dangerBorder,
                      backgroundColor: pressed ? colors.dangerSolidBg : colors.dangerBg,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    })}
                  >
                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.dangerSolidBg, alignItems: "center", justifyContent: "center" }}>
                      <GoAtletaIcon name="trash" size={19} color={colors.dangerSolidText} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize, fontWeight: "800" }}>Excluir conta</Text>
                      <Text style={{ color: colors.dangerText, fontSize: 12 }}>Apaga seus dados pessoais e encerra o acesso.</Text>
                    </View>
                    <GoAtletaIcon name="chevronForward" size={17} color={colors.dangerText} />
                  </Pressable>
                ) : null}
              </View>
              </>}
            </View>
            </View>
          </ResponsivePage>
        ) : (
        <ResponsivePage variant="dashboard" gap={20} style={staffProfile ? { width: "100%", paddingHorizontal: 0, paddingBottom: 18 } : { paddingBottom: 32, maxWidth: 1168 }}>
          {!staffProfile ? <BackTitleHeader title="Perfil" onBack={() => navigateBackOrReplace({ router, fallback: scopedRoutes.home })} accessory={assistantHeaderAction} /> : null}
          <ResponsiveGrid columns={{ compact: "1", split: "4/8" }} splitEnabled={!staffProfile} gap={24}>
            {!staffProfile ? (
            <View
              key="identity"
              style={{
                flex: 1,
                minWidth: 0,
                padding: responsiveLayout.isMobile ? 16 : 24,
                paddingLeft: responsiveLayout.supportsSplitView ? 8 : undefined,
                borderRadius: responsiveLayout.supportsSplitView ? 0 : radius.container,
                borderWidth: responsiveLayout.supportsSplitView ? 0 : 1,
                borderRightWidth: responsiveLayout.supportsSplitView ? 1 : undefined,
                borderColor: colors.border,
                backgroundColor: responsiveLayout.supportsSplitView ? "transparent" : colors.card,
                gap: 24,
              }}
            >
              <View
                style={{
                  flexDirection: responsiveLayout.isMobile ? "row" : "column",
                  alignItems: responsiveLayout.isMobile ? "center" : "stretch",
                  gap: 16,
                }}
              >
                <View
                  style={{
                    position: "relative",
                    alignSelf: responsiveLayout.isMobile ? "auto" : "center",
                  }}
                >
                  <Pressable
                    accessibilityLabel="Visualizar foto de perfil"
                    accessibilityRole="button"
                    onPress={() => setShowPhotoViewer(true)}
                    style={{
                      width: responsiveLayout.isMobile ? 88 : 132,
                      height: responsiveLayout.isMobile ? 88 : 132,
                      borderRadius: responsiveLayout.isMobile ? 44 : 66,
                      backgroundColor: colors.secondaryBg,
                      borderWidth: 1,
                      borderColor: colors.border,
                      alignItems: "center",
                      justifyContent: "center",
                      ...shadow.card,
                    }}
                  >
                    {photoUri ? (
                      <Image
                        source={{ uri: photoUri }}
                        style={{
                          width: responsiveLayout.isMobile ? 78 : 120,
                          height: responsiveLayout.isMobile ? 78 : 120,
                          borderRadius: responsiveLayout.isMobile ? 39 : 60,
                        }}
                        contentFit="cover"
                      />
                    ) : (
                      <GoAtletaIcon
                        name="personSolid"
                        size={responsiveLayout.isMobile ? 34 : 46}
                        color={colors.text}
                      />
                    )}
                  </Pressable>
                  <Pressable
                    accessibilityLabel="Alterar foto"
                    accessibilityRole="button"
                    onPress={() => setShowPhotoSheet(true)}
                    style={({ pressed }) => ({
                      position: "absolute",
                      right: 2,
                      bottom: 2,
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: pressed ? colors.secondaryBg : colors.card,
                      borderWidth: 1,
                      borderColor: colors.border,
                      alignItems: "center",
                      justifyContent: "center",
                    })}
                  >
                    <GoAtletaIcon name="pencil" size={15} color={colors.text} />
                  </Pressable>
                </View>

                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    width: "100%",
                    alignItems: responsiveLayout.isMobile ? "stretch" : "center",
                    gap: 14,
                  }}
                >
                  {showNameEditor ? (
                    <View
                      style={{
                        width: "100%",
                        maxWidth: responsiveLayout.isMobile ? undefined : 300,
                        alignSelf: "center",
                        gap: 5,
                      }}
                    >
                      <View
                        style={{
                          minHeight: 38,
                          flexDirection: "row",
                          alignItems: "center",
                          borderBottomWidth: 1,
                          borderBottomColor: nameError ? colors.dangerBorder : colors.primaryBg,
                        }}
                      >
                        <TextInput
                          accessibilityLabel="Nome do perfil"
                          autoCapitalize="words"
                          autoComplete="name"
                          autoCorrect={false}
                          autoFocus
                          maxLength={80}
                          returnKeyType="done"
                          selectTextOnFocus
                          value={nameDraft}
                          onChangeText={(value) => {
                            setNameDraft(value);
                            if (nameError) setNameError(null);
                          }}
                          onSubmitEditing={() => {
                            if (canSaveProfileName) void saveProfileName();
                          }}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            color: colors.text,
                            fontSize: responsiveLayout.isMobile ? 20 : 18,
                            lineHeight: responsiveLayout.isMobile ? 26 : 24,
                            fontWeight: "800",
                            paddingHorizontal: 4,
                            paddingVertical: 4,
                            textAlign: "center",
                            borderRadius: 0,
                            ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
                          }}
                        />
                        <Pressable
                          accessibilityLabel="Salvar nome"
                          accessibilityRole="button"
                          disabled={!canSaveProfileName}
                          onPress={() => void saveProfileName()}
                          suppressWebHoverFeedback
                          style={{
                            width: 32,
                            height: 32,
                            alignItems: "center",
                            justifyContent: "center",
                            opacity: canSaveProfileName ? 1 : 0.45,
                          }}
                        >
                          <GoAtletaIcon name="checkmark" size={19} color={colors.primaryBg} />
                        </Pressable>
                        <Pressable
                          accessibilityLabel="Cancelar edição do nome"
                          accessibilityRole="button"
                          disabled={savingName}
                          onPress={requestCloseNameEditor}
                          suppressWebHoverFeedback
                          style={{
                            width: 32,
                            height: 32,
                            alignItems: "center",
                            justifyContent: "center",
                            opacity: savingName ? 0.45 : 1,
                          }}
                        >
                          <GoAtletaIcon name="close" size={18} color={colors.muted} />
                        </Pressable>
                      </View>
                      {nameError ? (
                        <Text
                          style={{
                            color: colors.dangerText,
                            fontSize: 11,
                            textAlign: "center",
                          }}
                        >
                          {nameError}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <View
                      style={{
                        width: "100%",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: responsiveLayout.isMobile ? "flex-start" : "center",
                        gap: 6,
                        minWidth: 0,
                      }}
                    >
                      <Text
                        numberOfLines={2}
                        ellipsizeMode="tail"
                        style={{
                          flexShrink: 1,
                          minWidth: 0,
                          color: colors.text,
                          fontSize: responsiveLayout.isMobile ? 22 : 20,
                          lineHeight: responsiveLayout.isMobile ? 28 : 26,
                          fontWeight: "800",
                          textAlign: responsiveLayout.isMobile ? "left" : "center",
                        }}
                      >
                        {displayName}
                      </Text>
                      <Pressable
                          accessibilityLabel="Editar nome"
                          accessibilityRole="button"
                          onPress={openNameEditor}
                          suppressWebHoverFeedback
                          style={{
                            width: 30,
                            height: 30,
                            flexShrink: 0,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <GoAtletaIcon name="pencil" size={15} color={colors.muted} />
                        </Pressable>
                    </View>
                  )}

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: responsiveLayout.isMobile ? "flex-start" : "center",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <View ref={profileMenuTriggerRef}>
                      <Pressable
                        accessibilityLabel={canSwitchProfile ? "Trocar perfil" : profileDisplay.label}
                        accessibilityRole={canSwitchProfile ? "button" : undefined}
                        accessibilityState={canSwitchProfile ? { expanded: profileMenuOpen } : undefined}
                        disabled={!canSwitchProfile}
                        onPress={toggleProfileMenu}
                        style={({ pressed }) => ({
                          minHeight: 38,
                          paddingHorizontal: 14,
                          borderRadius: radius.internal,
                          borderWidth: 1,
                          borderColor: colors.primaryBg,
                          backgroundColor: pressed ? colors.secondaryBg : "transparent",
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        })}
                      >
                        <Text style={{ color: colors.primaryBg, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>
                          {profileDisplay.label}
                        </Text>
                        {canSwitchProfile ? (
                          <GoAtletaIcon
                            name={profileMenuOpen ? "chevronUp" : "chevronDown"}
                            size={15}
                            color={colors.primaryBg}
                          />
                        ) : null}
                      </Pressable>
                    </View>
                    {profileDisplay.subtitle ? (
                      <>
                        <View style={{ width: 1, height: 22, backgroundColor: colors.border }} />
                        <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>
                          {profileDisplay.subtitle}
                        </Text>
                      </>
                    ) : null}
                  </View>

                </View>
              </View>

              {!loadingProfile && showWorkspaceSwitcher ? (
                <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 20 }}>
                  <Pressable
                    accessibilityLabel="Trocar workspace"
                    accessibilityRole="button"
                    accessibilityState={{ expanded: workspaceExpanded }}
                    onPress={() => setWorkspaceExpanded((current) => !current)}
                    style={({ pressed }) => ({
                      minHeight: 56,
                      paddingHorizontal: 12,
                      borderRadius: radius.internal,
                      backgroundColor: pressed ? colors.secondaryBg : "transparent",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    })}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 19,
                        backgroundColor: "rgba(61, 220, 132, 0.12)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <GoAtletaIcon name="organization" size={19} color={colors.primaryBg} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: colors.text, fontWeight: "700", fontSize: metrics.bodyFontSize }} numberOfLines={1}>
                        {activeOrganization?.name || "Selecione um workspace"}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
                        {organizations.length} disponíveis
                      </Text>
                    </View>
                    <GoAtletaIcon
                      name={workspaceExpanded ? "chevronUp" : "chevronDown"}
                      size={16}
                      color={colors.muted}
                    />
                  </Pressable>
                  {workspaceExpanded ? (
                    <View style={{ gap: 6 }}>
                      {organizations.map((org) => {
                        const isActive = activeOrganization?.id === org.id;
                        return (
                          <Pressable
                            key={org.id}
                            accessibilityRole="button"
                            onPress={() => void handleOrganizationChange(org.id)}
                            style={({ pressed }) => ({
                              minHeight: 42,
                              paddingHorizontal: 12,
                              borderRadius: radius.internal,
                              backgroundColor: isActive || pressed ? colors.secondaryBg : "transparent",
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                            })}
                          >
                            <Text style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: isActive ? "700" : "500" }} numberOfLines={1}>
                              {org.name}
                            </Text>
                            {isActive ? <GoAtletaIcon name="checkmark" size={16} color={colors.primaryBg} /> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            ) : null}
            <View key="settings" style={{ minWidth: 0, gap: 12 }}>
            {editingOwnProfile || !inlineProfile ? <>
            <ProfileEditSection editorKey="personal"
              icon="personSolid"
              title="Dados pessoais"
              subtitle="Identificação e contato"
              expanded={professionalExpandedSection === "personal"}
              pendingMessage={pendingNoticeFor("personal")}
              onPress={() => setProfessionalExpandedSection((current) => current === "personal" ? null : "personal")}
            >
                {() => (<>
              {editingOwnProfile ? profileEditorPhoto : null}
                <ProfileEditorFields enabled={editingOwnProfile}>
              <View style={{ gap: 7 }}>
                <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>Nome completo</Text>
                <View style={{ minHeight: desktopStaffFieldMinHeight ?? 50, borderRadius: 12, borderWidth: 1, borderColor: mobileRequiredValidationAttempted && mobileRequiredFieldErrors.name ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 14, justifyContent: "center", position: "relative", overflow: "visible" }}>
                  <FloatingFieldError message={mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.name : null} />
                  <TextInput accessibilityLabel="Nome completo" autoCapitalize="words" value={mobileNameDraft} onChangeText={setMobileNameDraft} style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }} />
                </View>
              </View>
              {editingOwnProfile ? profileEmailField(desktopStaffFieldMinHeight) : null}
              <View style={{ gap: 7 }}>
                <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>Data de nascimento</Text>
                <View style={{ minHeight: desktopStaffFieldMinHeight ?? 50, borderRadius: 12, borderWidth: 1, borderColor: mobileRequiredValidationAttempted && mobileRequiredFieldErrors.birthDate ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", position: "relative", overflow: "visible" }}>
                  <FloatingFieldError message={mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.birthDate : null} />
                  <NativeDateInput
                    accessibilityLabel="Data de nascimento"
                    inputHeight={desktopStaffFieldMinHeight === undefined ? undefined : desktopStaffFieldMinHeight - 2}
                    value={Platform.OS === "web" ? (parseStudentBirthDate(mobileBirthDraft) ?? "") : mobileBirthDraft}
                    onChangeText={(value) => {
                      if (Platform.OS === "web") setMobileBirthDraft(value ? formatStudentBirthDate(value) : "");
                      else {
                        const digits = value.replace(/\D/g, "").slice(0, 8);
                        setMobileBirthDraft([digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/"));
                      }
                    }}
                  />
                </View>
              </View>
              <View style={{ gap: 7 }}>
                <ProfilePhoneLabel label="Celular" hasNumber={Boolean(mobilePhoneDraft)} verified={isDisplayedPhoneVerified} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View ref={mobileCountryTriggerRef} collapsable={false} style={{ opacity: isDisplayedPhoneVerified ? 0.55 : 1 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Selecionar código do país"
                      accessibilityState={{ expanded: mobileCountryMenuOpen, disabled: isDisplayedPhoneVerified }}
                      disabled={isDisplayedPhoneVerified}
                      onPress={() => {
                        if (mobileCountryMenuOpen) {
                          setMobileCountryMenuOpen(false);
                          return;
                        }
                        mobileCountryTriggerRef.current?.measureInWindow((x, y, width, height) => {
                          setMobileCountryMenuLayout({ x, y, width, height });
                          setMobileCountryMenuOpen(true);
                        });
                      }}
                      style={({ pressed }) => ({ minHeight: desktopStaffFieldMinHeight ?? 50, minWidth: 104, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.secondaryBg : colors.inputBg, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 7 })}
                    >
                      <CountryFlagIcon isoCode={mobileCountryIso} />
                      <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{mobileCountryCode}</Text>
                      <GoAtletaIcon name="chevronDown" size={14} color={colors.muted} />
                    </Pressable>
                  </View>
                  <View style={{ minHeight: desktopStaffFieldMinHeight ?? 50, flex: 1, borderRadius: 12, borderWidth: 1, borderColor: (mobileRequiredValidationAttempted && mobileRequiredFieldErrors.phone) || phoneRequestError ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingLeft: 14, paddingRight: 6, flexDirection: "row", alignItems: "center", position: "relative", overflow: "visible" }}>
                    <FloatingFieldError message={(mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.phone : null) || phoneRequestError} />
                    <TextInput accessibilityLabel="Celular" editable={!isDisplayedPhoneVerified} accessibilityState={{ disabled: isDisplayedPhoneVerified }} keyboardType="phone-pad" placeholder="(00) 00000-0000" placeholderTextColor={colors.muted} value={mobilePhoneDraft} onChangeText={(value) => { const digits = value.replace(/\D/g, "").slice(0, 15); setMobilePhoneDraft(digits.length <= 11 ? (digits ? formatStudentPhone(digits) : "") : digits); setPendingPhoneVerification(""); setPhoneVerificationCode(""); setPhoneVerificationError(null); setPhoneVerificationRetryUntil(0); }} style={{ flex: 1, minWidth: 0, color: isDisplayedPhoneVerified ? colors.muted : colors.text, opacity: isDisplayedPhoneVerified ? 0.65 : 1, fontSize: 14, paddingVertical: 0, paddingRight: 8, borderRadius: 0 }} />
                    {isDisplayedPhoneVerified ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Remover número de celular" onPress={() => void removeMobilePhone()} disabled={removingPhone} suppressWebHoverFeedback disableWebPressScale style={{ width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", opacity: removingPhone ? 0.55 : 1 }}><GoAtletaIcon name="trash" size={17} color={colors.dangerText} /></Pressable>
                    ) : mobilePhoneNeedsVerification && Boolean(mobilePhoneE164) ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={phoneVerificationRequested ? "Confirmar celular" : "Validar celular pelo WhatsApp"} onPress={() => { if (phoneVerificationRequested) setShowPhoneVerificationModal(true); else void requestMobilePhoneVerification(); }} disabled={requestingPhoneVerification} disableWebPressScale style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryBg, opacity: requestingPhoneVerification ? 0.55 : 1 }}><Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: "800" }}>{requestingPhoneVerification ? "Enviando..." : phoneVerificationRequested ? "Confirmar celular" : "Validar"}</Text></Pressable>
                    ) : null}
                  </View>
                </View>
                <AnchoredDropdown
                  visible={mobileCountryMenuOpen}
                  layout={mobileCountryMenuLayout}
                  container={null}
                  animationStyle={{ opacity: 1 }}
                  zIndex={6000}
                  maxHeight={344}
                  nestedScrollEnabled
                  density="menu" surface="solid"
                  fitContent
                  preferredWidth={320}
                  interactiveRefs={[mobileCountryTriggerRef]}
                  onRequestClose={() => setMobileCountryMenuOpen(false)}
                >
                  <View style={{ paddingHorizontal: 6, paddingTop: 6, paddingBottom: 4 }}>
                    <View style={{ minHeight: desktopStaffFieldMinHeight ?? 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <GoAtletaIcon name="search" size={16} color={colors.muted} />
                      <TextInput
                        accessibilityLabel="Buscar país ou código"
                        placeholder="Buscar país ou código"
                        placeholderTextColor={colors.muted}
                        value={mobileCountrySearch}
                        onChangeText={setMobileCountrySearch}
                        style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize, paddingVertical: 0, borderRadius: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) }}
                      />
                    </View>
                  </View>
                  {visibleMobileCountries.map((country) => {
                    const countryName = country.localName || country.name;
                    return (
                    <AnchoredDropdownOption
                      key={`${country.code}-${country.dialCode}`}
                      active={mobileCountryIso === country.code}
                      density="compact"
                      onPress={() => {
                        setMobileCountryIso(country.code);
                        setMobileCountryCode(country.dialCode);
                        setMobileCountrySearch("");
                        setMobileCountryMenuOpen(false);
                        setPendingPhoneVerification("");
                        setPhoneVerificationCode("");
                        setPhoneVerificationError(null);
                      }}
                    >
                      <View style={{ minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <CountryFlagIcon isoCode={country.code} />
                        <Text style={{ flex: 1, color: mobileCountryIso === country.code ? colors.primaryText : colors.text, fontSize: metrics.metadataFontSize }}>{countryName}</Text>
                        <Text style={{ color: mobileCountryIso === country.code ? colors.primaryText : colors.muted, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{country.dialCode}</Text>
                      </View>
                    </AnchoredDropdownOption>
                    );
                  })}
                </AnchoredDropdown>
              </View>

              {[{ label: "CPF", accessibilityLabel: "CPF", value: mobileCpfDraft, onChangeText: (value: string) => setMobileCpfDraft(value.includes("*") ? value : maskCpf(value)), placeholder: "000.000.000-00", keyboardType: "number-pad" as const }, { label: "RG (opcional)", accessibilityLabel: "RG", value: mobileRgDraft, onChangeText: (value: string) => setMobileRgDraft(formatRg(value)), placeholder: "RG", keyboardType: "default" as const }].map((field) => {
                  const fieldError = field.accessibilityLabel === "CPF" && mobileRequiredValidationAttempted ? mobileRequiredFieldErrors.cpf : null;
                  return <View key={field.label} style={{ gap: 7 }}><Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{field.label}</Text><View style={{ minHeight: desktopStaffFieldMinHeight ?? 50, borderRadius: 12, borderWidth: 1, borderColor: fieldError ? colors.dangerBorder : colors.border, backgroundColor: personalFieldBackground, paddingHorizontal: 14, justifyContent: "center", position: "relative", overflow: "visible" }}><FloatingFieldError message={fieldError} /><TextInput accessibilityLabel={field.accessibilityLabel} keyboardType={field.keyboardType} placeholder={field.placeholder} placeholderTextColor={colors.muted} value={field.value} onChangeText={field.onChangeText} style={{ color: colors.text, fontSize: 14, paddingVertical: 0, borderRadius: 0 }} /></View></View>;
                })}
                </ProfileEditorFields>
                <GenderIdentityField fieldMinHeight={desktopStaffFieldMinHeight} value={mobileGenderIdentityDraft} onChange={setMobileGenderIdentityDraft} />
                {!editingOwnProfile ? <PostalAddressField value={mobileAddressDraft} onChange={setMobileAddressDraft}
                  fieldMinHeight={desktopStaffFieldMinHeight} fieldBackgroundColor={personalFieldBackground} /> : null}
            </>)}
              </ProfileEditSection>
            {editingOwnProfile ? addressEditorPanel : null}
            <ProfileEditSection editorKey="account"
              icon="shield"
              title="Conta e segurança"
              subtitle={accountSecurity.loginLabel}
              expanded={professionalExpandedSection === "account"}
              pendingMessage={pendingNoticeFor("security")}
              onPress={() => setProfessionalExpandedSection((current) => current === "account" ? null : "account")}
            >
              {() => accountSecuritySectionContent(desktopStaffFieldMinHeight)}
            </ProfileEditSection>
            </> : null}
            {editingOwnProfile ? null : <>
            <MobileProfileSection
              icon="management"
              title="Preferências"
              subtitle="Notificações, aparência e acesso rápido"
              expanded={professionalSettingsExpandedSection === "preferences"}
              onPress={() => setProfessionalSettingsExpandedSection((current) => current === "preferences" ? null : "preferences")}
            >
                {() => (<>
              <SettingsRow
                icon="notifications"
                iconBg="rgba(135, 120, 255, 0.14)"
                label="Notificações"
                onPress={handleToggleNotifications}
                checked={notificationsEnabled}
                rightContent={<ProfileToggle enabled={notificationsEnabled} />}
              />
              {Platform.OS !== "web" ? (
                <SettingsRow
                  icon="biometrics"
                  iconBg="rgba(100, 190, 255, 0.16)"
                  label="Entrar com biometria"
                  checked={biometricsEnabled}
                  onPress={() => {
                    void handleToggleBiometrics();
                  }}
                  rightContent={updatingBiometrics ? <Text style={{ color: colors.muted, fontSize: 12 }}>Atualizando…</Text> : <ProfileToggle enabled={biometricsEnabled} />}
                />
              ) : null}
              {!student && Platform.OS !== "web" ? (
                <SettingsRow
                  icon="nfc"
                  iconBg="rgba(120, 220, 180, 0.16)"
                  label="Presença NFC"
                  subtitle="Modo presença por tag UID"
                  onPress={() => router.push(scopedRoutes.nfcAttendance)}
                  rightContent={<GoAtletaIcon name="chevronForward" size={16} color={colors.muted} />}
                />
              ) : null}
              <SettingsRow
                icon="darkMode"
                iconBg="rgba(96, 187, 255, 0.16)"
                label="Modo escuro"
                onPress={toggleMode}
                checked={mode === "dark"}
                rightContent={<ProfileToggle enabled={mode === "dark"} />}
              />
            </>)}
              </MobileProfileSection>

            <MobileProfileSection
              icon="google"
              title="Integrações"
              subtitle="WhatsApp, Google e base acadêmica"
              expanded={professionalSettingsExpandedSection === "integrations"}
              onPress={() => setProfessionalSettingsExpandedSection((current) => current === "integrations" ? null : "integrations")}
            >
                {() => (<>

              {!student && isOrgAdmin ? (
                <SettingsRow
                  icon="communications"
                  iconBg="rgba(37, 211, 102, 0.14)"
                  label="WhatsApp"
                  subtitle="Mensagens padrão e conexão oficial"
                  onPress={() => router.push("/whatsapp-settings")}
                  rightContent={<GoAtletaIcon name="chevronForward" size={16} color={colors.muted} />}
                />
              ) : null}

              {!student &&
              Platform.OS === "web" &&
              canManageAcademicKnowledge ? (
                <View
                  style={{
                    width: "100%",
                    maxWidth: "100%",
                    minWidth: 0,
                    overflow: "hidden",
                    borderRadius: radius.card,
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      minHeight: 58,
                      paddingVertical: 10,
                      paddingHorizontal: 8,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        minWidth: 0,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          backgroundColor: colors.secondaryBg,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Image
                          source={require("../assets/images/google-drive-logo.png")}
                          accessibilityLabel="Google Drive"
                          contentFit="contain"
                          style={{ width: 22, height: 22 }}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
                        <Text style={{ color: colors.text, fontWeight: "600" }}>
                          Base acadêmica
                        </Text>
                        <Text
                          style={{
                            color: colors.muted,
                            fontSize: 12,
                            marginTop: 2,
                          }}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {academicDriveOperation === "syncing"
                            ? "Sincronizando Google Drive..."
                            : academicDriveOperation === "disconnecting"
                              ? "Desconectando Google Drive..."
                              : academicDriveStatus.status === "connected"
                                ? academicDriveStatus.googleAccountEmail
                                  ? `Google Drive conectado: ${academicDriveStatus.googleAccountEmail}`
                                  : "Google Drive conectado"
                                : "Conecte seu Google Drive com acesso somente leitura"}
                        </Text>
                      </View>
                    </View>
                    {academicDriveStatus.status === "connected" ? (
                      <View ref={academicDriveMenuTriggerRef}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Mais opções da base acadêmica"
                          accessibilityState={{ expanded: academicDriveMenuOpen }}
                          disabled={academicDriveBusy}
                          onPress={toggleAcademicDriveMenu}
                          style={(state) => {
                            const hovered = Boolean(
                              (state as typeof state & { hovered?: boolean }).hovered,
                            );
                            return {
                              width: 34,
                              height: 34,
                              borderRadius: radius.full,
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor:
                                state.pressed || hovered || academicDriveMenuOpen
                                  ? colors.secondaryBg
                                  : "transparent",
                              opacity: academicDriveBusy ? 0.55 : 1,
                            };
                          }}
                        >
                          <GoAtletaIcon
                            name="ellipsisVertical"
                            size={17}
                            color={colors.muted}
                          />
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Conectar Google Drive"
                        disabled={academicDriveOperation === "connecting"}
                        onPress={() => {
                          void handleAcademicDrive();
                        }}
                        style={{
                          minHeight: 34,
                          paddingVertical: 6,
                          paddingHorizontal: 12,
                          borderRadius: radius.full,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: colors.primaryBg,
                          opacity:
                            academicDriveOperation === "connecting" ? 0.65 : 1,
                        }}
                      >
                        <Text
                          style={{
                            color: colors.primaryText,
                            fontSize: 12,
                            fontWeight: "700",
                          }}
                        >
                          {academicDriveOperation === "connecting"
                            ? "Conectando..."
                            : "Conectar"}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ) : null}

              <View
                style={{
                  borderRadius: radius.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  minHeight: 58,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      backgroundColor: colors.secondaryBg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <GoAtletaIcon
                      name="google"
                      size={18}
                      color={colors.muted}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: metrics.bodyFontSize,
                        fontWeight: "600",
                      }}
                    >
                      Google
                    </Text>
                    <Text
                      style={{
                        color: colors.muted,
                        fontSize: 12,
                        marginTop: 2,
                      }}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {unlinkingGoogle
                        ? "Desvinculando Google..."
                        : accountSecurity.googleConnected
                          ? "Conta conectada"
                          : "Conecte sua conta Google"}
                    </Text>
                  </View>
                </View>

                {accountSecurity.googleConnected ? (
                  <View ref={googleMenuTriggerRef}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Mais opções da conta Google"
                      accessibilityState={{ expanded: googleMenuOpen }}
                      disabled={unlinkingGoogle}
                      onPress={toggleGoogleMenu}
                      style={(state) => {
                        const hovered = Boolean(
                          (state as typeof state & { hovered?: boolean }).hovered,
                        );
                        return {
                          width: 34,
                          height: 34,
                          borderRadius: radius.full,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor:
                            state.pressed || hovered || googleMenuOpen
                              ? colors.card
                              : "transparent",
                          opacity: unlinkingGoogle ? 0.55 : 1,
                        };
                      }}
                    >
                      <GoAtletaIcon
                        name="ellipsisVertical"
                        size={17}
                        color={colors.muted}
                      />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Conectar conta Google"
                    onPress={async () => {
                      try {
                        await signInWithOAuth("google", "profile");
                      } catch {
                        Alert.alert(
                          "Google",
                          "Não foi possível iniciar o vínculo com Google agora.",
                        );
                      }
                    }}
                    style={{
                      minHeight: 34,
                      paddingVertical: 6,
                      paddingHorizontal: 12,
                      borderRadius: radius.full,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: colors.primaryBg,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.primaryText,
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      Conectar
                    </Text>
                  </Pressable>
                )}
              </View>

              {!accountSecurity.emailConfirmed && accountSecurity.canUseEmailCode ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable
                    onPress={() =>
                      router.push(
                        `/verify-email?email=${encodeURIComponent(session?.user?.email ?? "")}`
                      )
                    }
                    style={{
                      flex: 1,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.secondaryBg,
                      paddingVertical: 10,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                      Inserir código
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      const accountEmail = session?.user?.email ?? "";
                      if (!accountEmail) return;
                      try {
                        await resendSignupCode(accountEmail, "verify-email");
                        Alert.alert("Email", "Código reenviado para seu e-mail.");
                      } catch {
                        Alert.alert("Email", "Não foi possível reenviar o código agora.");
                      }
                    }}
                    style={{
                      flex: 1,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.secondaryBg,
                      paddingVertical: 10,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>
                      Reenviar código
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </>)}
              </MobileProfileSection>
            <SettingsRow
              icon="logout"
              iconBg="rgba(255, 130, 130, 0.16)"
              label="Sair"
              onPress={async () => {
                await signOut();
              }}
              rightContent={<View />}
            />
            <View style={{ gap: 8 }}>
              <Pressable
                accessibilityLabel={
                  dangerZoneExpanded ? "Recolher zona sensível" : "Mostrar zona sensível"
                }
                accessibilityRole="button"
                accessibilityState={{ expanded: dangerZoneExpanded }}
                onPress={() => setDangerZoneExpanded((current) => !current)}
                suppressWebHoverFeedback
                style={({ pressed }) => ({
                  minHeight: 32,
                  alignSelf: "flex-start",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  style={{
                    color: colors.dangerText,
                    fontSize: metrics.bodyFontSize,
                    fontWeight: "700",
                    textDecorationLine: "underline",
                  }}
                >
                  Zona sensível
                </Text>
                <GoAtletaIcon
                  name={dangerZoneExpanded ? "chevronUp" : "chevronDown"}
                  size={15}
                  color={colors.dangerText}
                />
              </Pressable>
              {dangerZoneExpanded ? (
                <Pressable
                  accessibilityLabel="Excluir conta"
                  accessibilityRole="button"
                  onPress={openAccountDeletion}
                  style={({ pressed }) => ({
                    minHeight: 62,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: radius.card,
                    borderWidth: 1,
                    borderColor: colors.dangerBorder,
                    backgroundColor: pressed ? colors.dangerBg : colors.card,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  })}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      backgroundColor: colors.dangerBg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <GoAtletaIcon name="trash" size={18} color={colors.dangerText} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>
                      Excluir conta
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={2}>
                      Apaga seus dados pessoais e encerra o acesso.
                    </Text>
                  </View>
                  <GoAtletaIcon name="chevronForward" size={16} color={colors.dangerText} />
                </Pressable>
              ) : null}
            </View>
            </>}
            </View>
          </ResponsiveGrid>
        </ResponsivePage>
        )}
      </ProfileSettingsBody>
  );
  const profileFormDirty = isStudentMobileProfile
    ? (mobileProfileHasChanges || mobileSportsHasChanges || athleteModalities.dirty)
    : mobileProfileHasChanges;
  const profileFormSaving = savingMobileProfile || athleteModalities.saving;
  const profileFormInvalid = mobileRequiredValidationAttempted && mobileProfileHasRequiredErrors;
  const profileFormDisabled = (athleteModalities.dirty && athleteModalities.loading) || profileFormInvalid;
  const saveProfileChanges = async () => {
    if (profileFormSaving) return;
    if ((mobileProfileHasChanges || (isStudentMobileProfile && mobileSportsHasChanges)) && !(await saveMobileStudentProfile())) return;
    if (isStudentMobileProfile && athleteModalities.dirty && !(await athleteModalities.save())) return;
    setPendingProfileNotice(null);
    showSaveToast({ message: "Alterações salvas.", variant: "success" });
    if (editingOwnProfile && !mobileSecurityHasChanges) setProfileEditorOpen(false);
  };
  const profileSaveBar = !editingOwnProfile ? (
    <FloatingSaveBar
      bottom={responsiveLayout.isMobile ? insets.bottom + 104 : 18}
      visible={profileFormDirty}
      label={savingMobileProfile ? "Salvando..." : profileFormInvalid ? "Revise os dados informados" : "Salvar alterações"}
      onPress={saveProfileChanges}
      disabled={profileFormSaving || profileFormDisabled}
      loading={profileFormSaving}
      loadingLabel="Salvando..."
    />
  ) : null;
  const workspaceControl = showWorkspaceSwitcher ? <>
          <View ref={workspaceTriggerRef} collapsable={false} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Trocar workspace"
            accessibilityState={{ expanded: workspaceExpanded }}
            suppressWebHoverFeedback
            onPress={() => {
              if (workspaceExpanded) { setWorkspaceExpanded(false); return; }
              workspaceTriggerRef.current?.measureInWindow((x, y, width, height) => {
                setWorkspaceMenuLayout({ x, y, width, height });
                setWorkspaceExpanded(true);
              });
            }}
            style={{ alignSelf: "flex-start", maxWidth: "100%", minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6 }}
          >
            <Text numberOfLines={1} style={{ color: colors.muted, fontSize: responsiveLayout.isMobile ? 13 : 14, flexShrink: 1 }}>{activeOrganization?.name || "Selecionar workspace"}</Text>
            <GoAtletaIcon name={workspaceExpanded ? "chevronUp" : "chevronDown"} size={14} color={colors.muted} />
          </Pressable>
          </View>
          <AnchoredDropdown visible={workspaceExpanded} layout={workspaceMenuLayout} container={null} animationStyle={{ opacity: 1 }} zIndex={6000} maxHeight={280} nestedScrollEnabled density="menu" surface="solid" preferredWidth={280} interactiveRefs={[workspaceTriggerRef]} onRequestClose={() => setWorkspaceExpanded(false)}>
            {organizations.map(org => <AnchoredDropdownOption
              key={org.id}
              active={org.id === activeOrganization?.id}
              accessibilityLabel={org.name}
              density="compact"
              style={{ minHeight: 44, justifyContent: "center", backgroundColor: org.id === activeOrganization?.id ? colors.secondaryBg : colors.card, borderWidth: 0 }}
              rightAccessory={org.id === activeOrganization?.id ? <GoAtletaIcon name="checkmark" size={16} color={colors.primaryBg} /> : null}
              onPress={() => {
                setWorkspaceExpanded(false);
                if (org.id !== activeOrganization?.id) leaveMobileProfile(() => {
                  allowProfileNavigation.current = false;
                  void handleOrganizationChange(org.id);
                });
              }}
            >
              <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, flex: 1 }}>{org.name}</Text>
            </AnchoredDropdownOption>)}
          </AnchoredDropdown>
        </> : undefined;
  const roleControl = canSwitchProfile ? (
    <View ref={profileMenuTriggerRef} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel="Trocar perfil" accessibilityState={{ expanded: profileMenuOpen }} onPress={toggleProfileMenu} suppressWebHoverFeedback style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.secondaryBg }}>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{isStudentMobileProfile ? "Atleta" : profileDisplay.label}</Text>
        <GoAtletaIcon name={profileMenuOpen ? "chevronUp" : "chevronDown"} size={13} color={colors.muted} />
      </Pressable>
    </View>
  ) : undefined;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      {settingsPage || inlineProfile ? <ProfileSettingsNavigationGuard blocked={mobileHasUnsavedChanges || profileMutationInFlight} onLeave={(navigate) => allowProfileNavigation.current ? navigate() : leaveMobileProfile(navigate)} /> : null}
      {editingOwnProfile ? (
        <KeyboardFormFrame>
          <ProfileEditorFrame>
            <ProfileEditorHeader name={mobileProfileBaseline.name || mobileNameDraft} onBack={closeProfileEditor}
              backDisabled={profileMutationInFlight} />
            <ProfileEditorTabs tabs={isStudentMobileProfile ? athleteEditorTabs : staffEditorTabs}
              value={activeProfileEditorSection}
              onChange={selectProfileEditorSection} />
            {profileContent}
            <ProfileEditorFooter>
              {profileFormInvalid ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>Revise os dados informados</Text> : null}
              <ProfileEditorSaveButton saving={profileFormSaving} disabled={!profileFormDirty || profileFormDisabled}
                onPress={() => void saveProfileChanges()} />
            </ProfileEditorFooter>
          </ProfileEditorFrame>
        </KeyboardFormFrame>
      ) : isStudentMobileProfile ? <PersonProfilePage
        density="compact"
        headerAction={assistantHeaderAction}
        testID="own-student-profile"
        name={mobileNameDraft}
        onNameChange={setMobileNameDraft}
        role="Atleta"
        roleControl={roleControl}
        organizationName={profileInstitution?.name}
        workspaceControl={workspaceControl}
        photoUri={studentPhotoUri || photoUri}
        joinedAt={student?.createdAt}
        joinedLabel="Atleta desde"
        summary={<></>}
        classes={institutionClasses.groups.flatMap(group => group.classes)}
        classesTabContent={student && profileInstitution?.id ? <StudentClassHistoryTab
          key={`${profileInstitution.id}:${student.id}`} ownProfile student={student} organizationId={profileInstitution.id} classes={classes}
        /> : undefined}
        loading={loadingClasses || institutionClasses.loading}
        error={institutionClasses.error}
        aboutItems={[{ label: "Instituição", value: profileInstitution?.name }, { label: "Unidade", value: currentClass?.unit }]}
        ownProfile
        selectedTab={profileTab}
        onTabChange={setProfileTab}
        settingsContent={profileContent}
        refreshControl={profileRefreshControl}
        onBack={() => leaveMobileProfile()}
        onEditPhoto={() => setShowPhotoSheet(true)}
        onEditProfile={openProfileEditor}
      /> : staffProfile ? <StaffProfilePage
        key={`${activeOrganization?.id}:${session?.user.id}`}
        headerAction={assistantHeaderAction}
        organizationId={activeOrganization?.id}
        userId={session?.user.id}
        name={mobileNameDraft}
        onNameChange={setMobileNameDraft}
        role={profileDisplay.label}
        roleControl={roleControl}
        workspaceControl={workspaceControl}
        selectedTab={profileTab}
        onTabChange={setProfileTab}
        settingsContent={profileContent}
        refreshControl={profileRefreshControl}
        organizationName={activeOrganization?.name ?? "Go Atleta"}
        email={session?.user.email}
        photoUri={photoUri}
        classes={classes.filter(item => item.organizationId === activeOrganization?.id && staffClassIds.includes(item.id))}
        loading={loadingClasses || staffClassesLoading}
        error={staffClassesError}
        ownProfile
        onBack={() => leaveMobileProfile()}
        onEditPhoto={() => setShowPhotoSheet(true)}
        onEditProfile={openProfileEditor}
      /> : profileContent}
      {profileSaveBar}
      <Modal
        visible={googleMenuOpen && Boolean(googleMenuAnchor)}
        animationType="none"
        transparent
        onRequestClose={closeGoogleMenu}
      >
        <View
          pointerEvents="box-none"
          style={{ flex: 1 }}
          accessibilityViewIsModal
        >
          <Pressable
            accessibilityLabel="Fechar opções da conta Google"
            onPress={closeGoogleMenu}
            suppressWebHoverFeedback
            disableWebPressScale
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: "rgba(0,0,0,0.001)",
            }}
          />
          {googleMenuAnchor ? (
            <View
              accessibilityRole="menu"
              style={[
                {
                  position: "absolute",
                  top: googleMenuAnchor.top,
                  right: googleMenuAnchor.right,
                  width: Math.min(190, viewportWidth - 24),
                  padding: 5,
                  borderRadius: radius.internal,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                },
                Platform.OS === "web"
                  ? ({
                      boxShadow: "0px 12px 24px rgba(0, 0, 0, 0.24)",
                    } as any)
                  : shadow.elevated,
              ]}
            >
              <Pressable
                accessibilityRole="menuitem"
                onPress={() => {
                  closeGoogleMenu();
                  handleUnlinkGoogle();
                }}
                style={(state) => {
                  const hovered = Boolean(
                    (state as typeof state & { hovered?: boolean }).hovered,
                  );
                  return {
                    minHeight: 38,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    borderRadius: radius.internal,
                    justifyContent: "center",
                    backgroundColor:
                      state.pressed || hovered
                        ? colors.secondaryBg
                        : "transparent",
                  };
                }}
              >
                <Text
                  style={{
                    color: colors.dangerText,
                    fontSize: 12,
                    fontWeight: "800",
                  }}
                >
                  Desvincular Google
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
      <Modal
        visible={academicDriveMenuOpen && Boolean(academicDriveMenuAnchor)}
        animationType="none"
        transparent
        onRequestClose={closeAcademicDriveMenu}
      >
        <View
          pointerEvents="box-none"
          style={{ flex: 1 }}
          accessibilityViewIsModal
        >
          <Pressable
            accessibilityLabel="Fechar opções da base acadêmica"
            onPress={closeAcademicDriveMenu}
            suppressWebHoverFeedback
            disableWebPressScale
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: "rgba(0,0,0,0.001)",
            }}
          />
          {academicDriveMenuAnchor ? (
            <View
              accessibilityRole="menu"
              style={[
                {
                  position: "absolute",
                  top: academicDriveMenuAnchor.top,
                  right: academicDriveMenuAnchor.right,
                  width: Math.min(190, viewportWidth - 24),
                  padding: 5,
                  gap: 2,
                  borderRadius: radius.internal,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                },
                Platform.OS === "web"
                  ? ({
                      boxShadow: "0px 12px 24px rgba(0, 0, 0, 0.24)",
                    } as any)
                  : shadow.elevated,
              ]}
            >
              {[
                {
                  label: "Abrir documentos",
                  danger: false,
                  action: () => router.push("/academic-knowledge"),
                },
                {
                  label: "Sincronizar agora",
                  danger: false,
                  action: () => {
                    void handleAcademicDrive();
                  },
                },
                {
                  label: "Desconectar",
                  danger: true,
                  action: handleDisconnectAcademicDrive,
                },
              ].map((menuItem) => (
                <Pressable
                  key={menuItem.label}
                  accessibilityRole="menuitem"
                  onPress={() => {
                    closeAcademicDriveMenu();
                    menuItem.action();
                  }}
                  style={(state) => {
                    const hovered = Boolean(
                      (state as typeof state & { hovered?: boolean }).hovered,
                    );
                    return {
                      minHeight: 38,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderRadius: radius.internal,
                      justifyContent: "center",
                      backgroundColor:
                        state.pressed || hovered
                          ? colors.secondaryBg
                          : "transparent",
                    };
                  }}
                >
                  <Text
                    style={{
                      color: menuItem.danger
                        ? colors.dangerText
                        : colors.text,
                      fontSize: 12,
                      fontWeight: "800",
                    }}
                  >
                    {menuItem.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Modal>
      <Modal
        visible={profileMenuOpen && Boolean(profileMenuAnchor)}
        animationType="none"
        transparent
        onRequestClose={closeProfileMenu}
      >
        <View
          pointerEvents="box-none"
          style={{ flex: 1 }}
          accessibilityViewIsModal
        >
          <Pressable
            accessibilityLabel="Fechar troca de perfil"
            onPress={closeProfileMenu}
            suppressWebHoverFeedback
            disableWebPressScale
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: "rgba(0,0,0,0.001)",
            }}
          />
          {profileMenuAnchor ? (
            <View
              accessibilityRole="menu"
              style={[
                {
                  position: "absolute",
                  top: profileMenuAnchor.top,
                  left: profileMenuAnchor.left,
                  width: Math.min(260, viewportWidth - 32),
                  padding: 8,
                  borderRadius: radius.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  gap: 2,
                },
                Platform.OS === "web"
                  ? ({
                      boxShadow: "0 18px 44px rgba(0,0,0,0.35)",
                    } as any)
                  : shadow.elevated,
              ]}
            >
              {authorizedProfileSwitchIds.map((profileId) => {
                const selected = selectedProfilePreview === profileId;
                return (
                  <Pressable
                    key={profileId}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      closeProfileMenu();
                      if (!selected) leaveMobileProfile(() => { void applyProfilePreview(profileId); });
                    }}
                    style={getProfileMenuOptionStyle(selected)}
                  >
                    <Text
                      style={getProfileMenuOptionTextStyle(selected, colors.text)}
                    >
                      {profileSwitchLabels[profileId]}
                    </Text>
                    {selected ? (
                      <GoAtletaIcon
                        name="checkmarkCircle"
                        size={18}
                        color={colors.primaryBg}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </Modal>
      <Modal
        visible={showPhotoViewer}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setShowPhotoViewer(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              paddingHorizontal: 16,
              paddingVertical: 10,
              backgroundColor: colors.background,
            }}
          >
            <Pressable
              onPress={() => setShowPhotoViewer(false)}
              style={{
                width: 36,
                height: 36,
                borderRadius: radius.full,
                backgroundColor: colors.secondaryBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <GoAtletaIcon name="chevronBack" size={18} color={colors.text} />
            </Pressable>
            <Text style={{ color: colors.text, fontWeight: "700", fontSize: metrics.titleFontSize }}>
              Foto do perfil
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                onPress={() => {
                  setShowPhotoViewer(false);
                  setShowPhotoSheet(true);
                }}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: radius.full,
                  backgroundColor: colors.secondaryBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="edit" size={18} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={() => setShowPhotoViewer(false)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: radius.full,
                  backgroundColor: colors.secondaryBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="share" size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            { photoUri ? (
              <Image
                source={{ uri: photoUri }}
                style={{ width: "100%", height: "100%" }}
                contentFit="contain"
              />
            ) : (
              <View
                style={{
                  width: 220,
                  height: 220,
                  borderRadius: 110,
                  backgroundColor: colors.secondaryBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="personSolid" size={96} color={colors.text} />
              </View>
            )}
          </View>
        </SafeAreaView>
      </Modal>
      <ModalSheet
        visible={showPhoneVerificationModal && phoneVerificationRequested}
        onClose={() => { if (!verifyingPhone && !requestingPhoneVerification) setShowPhoneVerificationModal(false); }}
        position="center"
        cardStyle={{ width: "100%", maxWidth: 440, padding: 16, gap: 12, borderRadius: 24, backgroundColor: colors.card, overflow: "visible" }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.titleFontSize, fontWeight: "800" }}>Confirmar celular</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar confirmação do celular" disabled={verifyingPhone || requestingPhoneVerification} onPress={() => setShowPhoneVerificationModal(false)} style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: colors.muted, fontSize: 24 }}>×</Text>
          </Pressable>
        </View>
        <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Digite o código recebido pelo WhatsApp.</Text>
        <KeyboardFieldBox style={{ position: "relative", alignSelf: "center", width: "100%", maxWidth: 352, marginVertical: 11, overflow: "visible" }}>
          <FloatingFieldError message={phoneVerificationError} />
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", gap: 8 }}>
            {Array.from({ length: 6 }, (_, index) => (
              <View key={index} style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 12, borderWidth: 1, borderColor: phoneVerificationError ? colors.dangerBorder : phoneCodeFocused && index === Math.min(phoneVerificationCode.length, 5) ? colors.text : colors.border, backgroundColor: colors.inputBg, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: colors.text, fontSize: 24, fontWeight: "700", lineHeight: 26 }}>{phoneVerificationCode[index] ?? ""}</Text>
              </View>
            ))}
          </View>
          <TextInput
            autoFocus
            editable={!verifyingPhone && !requestingPhoneVerification}
            accessibilityLabel="Código de confirmação do celular"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            caretHidden
            maxLength={32}
            value={phoneVerificationCode}
            onFocus={() => setPhoneCodeFocused(true)}
            onBlur={() => setPhoneCodeFocused(false)}
            onChangeText={(value) => {
              const nextCode = value.replace(/\D/g, "").slice(0, 6);
              setPhoneVerificationCode(nextCode);
              setPhoneVerificationError(null);
              if (nextCode.length === 6 && nextCode !== phoneVerificationCode) void confirmMobilePhone(nextCode);
            }}
            onSubmitEditing={() => void confirmMobilePhone()}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: 52,
              color: "transparent",
              backgroundColor: "transparent",
              borderRadius: 0,
              // Android can paint the input's text even when its color is transparent.
              opacity: Platform.OS === "android" ? 0.01 : 1,
            }}
          />
        </KeyboardFieldBox>
        <Pressable accessibilityRole="button" accessibilityLabel="Confirmar código do celular" onPress={() => void confirmMobilePhone()} disabled={phoneVerificationCode.length !== 6 || verifyingPhone || requestingPhoneVerification} style={{ minHeight: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryBg, opacity: phoneVerificationCode.length !== 6 || verifyingPhone || requestingPhoneVerification ? 0.55 : 1 }}>
          <Text style={{ color: colors.primaryText, fontWeight: "800" }}>{verifyingPhone ? "Confirmando..." : "Confirmar"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Reenviar código pelo WhatsApp" onPress={() => void requestMobilePhoneVerification()} disabled={requestingPhoneVerification || verifyingPhone || phoneVerificationRetrySeconds > 0} suppressWebHoverFeedback style={{ minHeight: 40, alignItems: "center", justifyContent: "center", opacity: requestingPhoneVerification || verifyingPhone || phoneVerificationRetrySeconds > 0 ? 0.55 : 1 }}>
          <Text style={{ color: colors.muted }}>{requestingPhoneVerification ? "Enviando..." : phoneVerificationRetrySeconds > 0 ? `Reenviar em ${Math.floor(phoneVerificationRetrySeconds / 60)}:${String(phoneVerificationRetrySeconds % 60).padStart(2, "0")}` : "Reenviar código"}</Text>
        </Pressable>
      </ModalSheet>
      <ModalSheet
        visible={showAccountEditor}
        onClose={requestCloseAccountEditor}
        cardStyle={[accountEditorStyle, { overflow: "hidden" }]}
        position="center"
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={{ color: colors.text, fontSize: metrics.titleFontSize, fontWeight: "800" }}>
              Conta e segurança
            </Text>
            <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>
              Gerencie seu contato alternativo e sua senha.
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Fechar conta e segurança"
            accessibilityRole="button"
            onPress={requestCloseAccountEditor}
            style={({ pressed }) => ({
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: pressed ? colors.card : colors.secondaryBg,
              alignItems: "center",
              justifyContent: "center",
            })}
          >
            <GoAtletaIcon name="close" size={18} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: 12, paddingBottom: 2 }}
          style={{ width: "100%", flexShrink: 1, minHeight: 0 }}
        >

          <View style={{ gap: 14, overflow: "visible" }}>
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "800" }}>
                E-mails
              </Text>
              <View
                style={{
                  minHeight: 50,
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  backgroundColor: colors.secondaryBg,
                  borderWidth: 1,
                  borderColor: colors.border,
                  justifyContent: "center",
                  gap: 2,
                }}
              >
                <Text style={{ color: colors.muted, fontSize: 11 }}>E-mail de acesso</Text>
                <Text
                  selectable
                  numberOfLines={1}
                  style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}
                >
                  {accountSecurity.loginLabel}
                </Text>
              </View>
            </View>

            <SecurityContactFields model={securityContact} Field={AccountTextField} ErrorBalloon={FloatingFieldError} />
          </View>

          <View style={{ height: 1, backgroundColor: colors.border }} />

          <View style={{ gap: 14, overflow: "visible" }}>
            <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "800" }}>
              Alterar senha
            </Text>
            <AccountTextField
              label="Senha atual (se houver)"
              value={currentPassword}
              placeholder="Sua senha atual"
              error={currentPasswordError}
              secureTextEntry
              passwordVisible={showCurrentPassword}
              onTogglePassword={() => setShowCurrentPassword((current) => !current)}
              autoComplete="current-password"
              onChangeText={(value) => {
                setCurrentPassword(value);
                if (currentPasswordError) setCurrentPasswordError(null);
                if (passwordChanged) setPasswordChanged(false);
              }}
            />
            <AccountTextField
              label="Nova senha"
              value={newPassword}
              placeholder="Mínimo de 8 caracteres"
              error={newPasswordError}
              secureTextEntry
              passwordVisible={showNewPassword}
              onTogglePassword={() => setShowNewPassword((current) => !current)}
              autoComplete="new-password"
              onChangeText={(value) => {
                setNewPassword(value);
                if (newPasswordError) setNewPasswordError(null);
                if (passwordChanged) setPasswordChanged(false);
              }}
            />
            <AccountTextField
              label="Confirmar nova senha"
              value={passwordConfirmation}
              placeholder="Repita a nova senha"
              error={passwordConfirmationError}
              secureTextEntry
              passwordVisible={showPasswordConfirmation}
              onTogglePassword={() =>
                setShowPasswordConfirmation((current) => !current)
              }
              autoComplete="new-password"
              returnKeyType="done"
              onChangeText={(value) => {
                setPasswordConfirmation(value);
                if (passwordConfirmationError) setPasswordConfirmationError(null);
                if (passwordChanged) setPasswordChanged(false);
              }}
              onSubmitEditing={() => {
                if (canChangePassword) void savePassword();
              }}
            />
            {passwordChanged ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <GoAtletaIcon name="success" size={16} color={colors.successText} />
                <Text style={{ color: colors.successText, fontSize: 12, fontWeight: "700" }}>
                  Senha alterada com sucesso.
                </Text>
              </View>
            ) : null}
            <Button
              label="Alterar senha"
              loading={savingPassword}
              loadingLabel="Alterando"
              disabled={!canChangePassword}
              onPress={() => void savePassword()}
            />
          </View>
        </ScrollView>
      </ModalSheet>
      <ModalSheet
        visible={showAccountDeletion}
        onClose={closeAccountDeletion}
        cardStyle={[accountDeletionStyle, { overflow: "visible" }]}
        position="center"
      >
        <View style={{ gap: 20, overflow: "visible" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ color: colors.dangerText, fontSize: metrics.titleFontSize, fontWeight: "800" }}>
                Excluir conta
              </Text>
              <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize, lineHeight: 18 }}>
                Esta ação não pode ser desfeita.
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Fechar exclusão de conta"
              accessibilityRole="button"
              disabled={deletingAccount}
              onPress={closeAccountDeletion}
              style={({ pressed }) => ({
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: pressed ? colors.card : colors.secondaryBg,
                alignItems: "center",
                justifyContent: "center",
                opacity: deletingAccount ? 0.45 : 1,
              })}
            >
              <GoAtletaIcon name="close" size={18} color={colors.text} />
            </Pressable>
          </View>

          <View style={{ gap: 8, overflow: "visible" }}>
            <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>
              Digite {ACCOUNT_DELETION_CONFIRMATION} para confirmar
            </Text>
            <View style={{ position: "relative", overflow: "visible" }}>
              <FloatingFieldError message={accountDeletionError} />
              <View
                style={{
                  minHeight: 50,
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  backgroundColor: colors.inputBg,
                  borderWidth: 1,
                  borderColor: accountDeletionError ? colors.dangerBorder : colors.border,
                  justifyContent: "center",
                }}
              >
                <TextInput
                  accessibilityLabel="Confirmação da exclusão da conta"
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect={false}
                  editable={!deletingAccount}
                  maxLength={ACCOUNT_DELETION_CONFIRMATION.length}
                  placeholder={ACCOUNT_DELETION_CONFIRMATION}
                  placeholderTextColor={colors.muted}
                  returnKeyType="done"
                  value={accountDeletionConfirmation}
                  onChangeText={(value) => {
                    setAccountDeletionConfirmation(value);
                    if (accountDeletionError) setAccountDeletionError(null);
                  }}
                  onSubmitEditing={() => {
                    if (canDeleteAccount) void handleDeleteAccount();
                  }}
                  style={{
                    color: colors.text,
                    fontSize: 14,
                    paddingVertical: 0,
                    borderRadius: 0,
                    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
                  }}
                />
              </View>
            </View>
          </View>

          <Button
            label="Excluir conta"
            loading={deletingAccount}
            loadingLabel="Excluindo"
            variant="danger"
            disabled={!canDeleteAccount}
            onPress={() => void handleDeleteAccount()}
          />
        </View>
      </ModalSheet>
      <ProfileImageSheet
        visible={showPhotoSheet}
        onClose={closePhotoSheet}
        dialogLabel="Foto do perfil"
        title={pendingPhoto ? "Ajustar foto" : "Foto do perfil"}
        closeLabel="Fechar foto do perfil"
        busy={savingPhoto}
        actions={!pendingPhoto && currentProfilePhoto ? <>
            <ProfileImageAction
              label="Editar foto" icon="pencil" expanded={showPhotoSources}
              onPress={() => {
                setPhotoPickerError(null);
                setShowPhotoSources(!showPhotoSources);
              }}
            />
            <ProfileImageAction
              label="Remover foto" icon="trash" danger
              onPress={() => confirm({
                title: "Remover foto",
                message: "Tem certeza que deseja remover sua foto de perfil?",
                confirmLabel: "Remover",
                cancelLabel: "Cancelar",
                tone: "danger",
                onConfirm: async () => {
                  await savePhoto(null);
                  closePhotoSheet();
                },
              })}
            />
          </> : null}
      >
        {photoPickerError ? (
          <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>
            {photoPickerError}
          </Text>
        ) : null}
        {pendingPhoto ? (
          <ProfilePhotoCropEditor
            key={pendingPhoto.uri}
            uri={pendingPhoto.uri}
            saving={savingPhoto}
            onCancel={closePhotoSheet}
            onSave={(crop) => void confirmPhoto(crop)}
          />
        ) : (showPhotoSources || !currentProfilePhoto) ? <ProfileImageSources onSelect={pickPhoto} /> : (
          <Image
            source={{ uri: currentProfilePhoto }}
            contentFit="contain"
            accessible
            accessibilityLabel="Foto atual do perfil"
            testID="current-profile-photo"
            style={{
              width: "100%",
              height: Math.min(360, Math.max(120, viewportHeight * 0.65)),
              borderRadius: radius.internal,
              backgroundColor: colors.secondaryBg,
            }}
          />
        )}
      </ProfileImageSheet>
      <WebCameraCaptureModal
        visible={showCameraCapture}
        captureQuality={student?.id ? 0.85 : 0.7}
        initialFacing="back"
        title="Foto do perfil"
        subtitle="Posicione-se no centro da imagem."
        onClose={() => setShowCameraCapture(false)}
        onCapture={(photo) => {
          setShowCameraCapture(false);
          previewPhoto(photo);
        }}
      />
    </SafeAreaView>
  );
}
