import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFriendlyErrorMessage } from "../../ui/error-messages";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useNavigation, usePathname, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AthleteAccessRequestRow } from "./AthleteAccessRequestRow";
import { correctFamilyRequestKind } from "../../api/family-access-request";
import { Alert, Animated, Platform, useWindowDimensions, View, type View as ViewType } from "react-native";
import { ScrollView, TextInput } from "../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../ui/OperationalText";

import {
  adminApplyMemberAccessChange,
  adminListMemberPermissions,
  adminListOrgMemberClassAssignments,
  adminListOrgMemberClassHeads,
  adminRemoveOrgMember,
  MEMBER_PERMISSION_OPTIONS,
  type MemberClassHead,
  type MemberPermissionKey,
  type OrgClass,
  type OrgMember,
} from "../../api/members";
import type {
  AdminPendingAttendance,
  AdminPendingSessionLogs,
  AdminRecentActivity,
} from "../../api/reports";
import { useAuth } from "../../auth/auth";
import { ScreenPageHeader } from "../../components/ui/ScreenPageHeader";
import { useOptionalCopilotOpen } from "../../copilot/CopilotProvider";
import { usesManagementAssistantButton } from "../../copilot/route-visibility";
import {
  createTrainerInvite,
  revokeTrainerInvite,
  type TrainerInviteItem,
  type TrainerInviteRole,
} from "../../api/trainer-invite";
import {
  adminReviewOrgAccessRequest,
  type OrganizationAccessRequest,
} from "../../api/organization-access-requests";
import { brandPalette, compactUiMetrics, radius } from "../../theme/tokens";
import { AnchoredDropdown } from "../../ui/AnchoredDropdown";
import { AnchoredDropdownOption } from "../../ui/AnchoredDropdownOption";
import { AppRefreshControl } from "../../ui/AppRefreshControl";
import { FloatingSaveBar } from "../../ui/FloatingSaveBar";
import { MemberAccessPermissions } from "./MemberAccessPermissions";
import { registerPendingEditsNavigation } from "../../navigation/pending-edits-navigation";
import { registerBrowserPendingEdits } from "../../navigation/browser-pending-edits";
import { useAppTheme } from "../../ui/app-theme";
import { ConfirmCloseOverlay } from "../../ui/ConfirmCloseOverlay";
import { useConfirmUndo } from "../../ui/confirm-undo";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { ModalSheet } from "../../ui/ModalSheet";
import { Pressable } from "../../ui/Pressable";
import { UnderlineTabs } from "../../ui/UnderlineTabs";
import { ListEmptyState } from "../../ui/ListEmptyState";
import { useSaveToast } from "../../ui/save-toast";
import { useUndoableListDelete } from "../../ui/useUndoableListDelete";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import {
  getClassAssignmentScheduleLabels,
  groupClassAssignments,
} from "./application/class-assignment-meta";
import {
  areInviteFormSnapshotsEqual,
  createInviteFormSnapshot,
  DEFAULT_INVITE_PERMISSION_KEYS,
  type InviteFormSnapshot,
} from "./application/invite-form";
import {
  areMemberAccessFormSnapshotsEqual,
  createMemberAccessIdempotencyKey,
  createMemberAccessFormSnapshot,
  formatMemberAccessSuccessMessage,
  preserveOwnMemberManagementPermission,
  type MemberAccessFormSnapshot,
} from "./application/member-access-form";
import {
  formatMemberDeactivationError,
  getMemberDeactivationBlockReason,
} from "./application/member-deactivation";
import { formatMemberLastAccess } from "./application/member-last-access";
import { getMemberDisplayLabel } from "./application/member-display-label";
import {
  inviteNeedsAction,
  INVITE_STATUS_LABELS,
  resolveInviteLifecycleStatus,
} from "./application/invite-lifecycle";
import { useInviteClock } from "./application/use-invite-clock";
import { StaffProfilePage } from "./StaffProfilePage";
import { OrganizationProfilePanel } from "./OrganizationProfilePanel";
import { loadClassAssignmentDetails, type ClassAssignmentDetails } from "./application/class-assignment-details";

type SecondaryModuleKey = "attendance" | "access" | "reports" | "activity";
type PeopleSortKey = "name" | "role" | "classes" | "attendance" | "lastAccess";
type ModalMode = "invite" | "edit" | "message" | null;
type Layout = { x: number; y: number; width: number; height: number };
type InviteAudience = Exclude<TrainerInviteRole, "collaborator"> | "student";
type InviteNotice = {
  tone: "success" | "warning" | "error";
  title: string;
  message: string;
};

type CoordinationPeopleWorkspaceProps = {
  organizationId: string;
  organizationName: string;
  pageHorizontalGutter: number;
  loading: boolean;
  refreshing: boolean;
  healthScore: number | null;
  members: OrgMember[];
  memberClassHeads: MemberClassHead[];
  organizationClasses: OrgClass[];
  pendingInvites: TrainerInviteItem[];
  accessRequests: OrganizationAccessRequest[];
  pendingAttendance: AdminPendingAttendance[];
  pendingReports: AdminPendingSessionLogs[];
  recentActivity: AdminRecentActivity[];
  notifySending: boolean;
  onRefresh: () => void | Promise<void>;
  onOpenAttendance: (item: AdminPendingAttendance) => void;
  onOpenReport: (item: AdminPendingSessionLogs) => void;
  onNotifyAttendance: (item: AdminPendingAttendance, member: OrgMember) => void;
};

const DEFAULT_MODULE_ORDER: SecondaryModuleKey[] = [
  "attendance",
  "access",
  "reports",
  "activity",
];

const moduleIcon: Record<SecondaryModuleKey, GoAtletaIconName> = {
  attendance: "attendance",
  access: "communications",
  reports: "document",
  activity: "time",
};

const roleLabel = (roleLevel: number) => {
  if (roleLevel >= 50) return "Coordenação";
  if (roleLevel >= 10) return "Professor";
  return "Estagiário";
};

const initials = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "US";

function DropdownButton<T extends string | number>({
  value,
  options,
  onChange,
  compact,
  density = "default",
  disabled = false,
  badge = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  compact?: boolean;
  density?: "default" | "compact";
  disabled?: boolean;
  badge?: boolean;
}) {
  const { colors } = useAppTheme();
  const triggerRef = useRef<ViewType | null>(null);
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const activeLabel = options.find((option) => option.value === value)?.label ?? value;
  const isDense = density === "compact";
  const dropdownHeight = isDense
    ? Math.min(180, options.length * 35 + Math.max(0, options.length - 1) * 4 + 12)
    : 220;

  const toggle = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setLayout({ x, y, width, height });
      setOpen(true);
    });
  };

  return (
    <>
      <View ref={triggerRef}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={badge ? `Selecionar cargo: ${activeLabel}` : undefined}
          accessibilityState={{ expanded: open, disabled }}
          disabled={disabled}
          onPress={toggle}
          style={{
            minWidth: badge ? 0 : compact ? 0 : 160,
            width: badge ? undefined : compact ? "100%" : 176,
            maxWidth: compact ? undefined : 210,
            flex: compact ? 1 : undefined,
            borderRadius: radius.internal,
            borderWidth: badge ? 0 : 1,
            borderColor: colors.border,
            backgroundColor: badge ? colors.secondaryBg : colors.inputBg,
            paddingHorizontal: isDense ? 10 : 12,
            paddingVertical: badge ? 6 : isDense ? 7 : 10,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: isDense ? 8 : 10,
            opacity: disabled ? 0.62 : 1,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              color: colors.text,
              flex: badge ? undefined : 1,
              fontSize: badge ? 12 : isDense ? 14 : undefined,
              fontWeight: isDense ? "600" : undefined,
            }}
          >
            {activeLabel}
          </Text>
          <GoAtletaIcon
            name={open ? "chevronUp" : "chevronDown"}
            size={isDense ? 14 : 16}
            color={colors.text}
          />
        </Pressable>
      </View>
      <AnchoredDropdown
        visible={open && !disabled}
        layout={badge && layout ? { ...layout, width: Math.max(190, layout.width) } : layout}
        container={null}
        animationStyle={{}}
        zIndex={4200}
        maxHeight={badge ? 240 : dropdownHeight}
        fitContent={badge}
        nestedScrollEnabled
        onRequestClose={() => setOpen(false)}
        interactiveRefs={[triggerRef]}
        density={density}
        showVerticalScrollIndicator={badge || !isDense}
      >
        {options.map((option) => (
          <AnchoredDropdownOption
            key={option.value}
            active={option.value === value}
            density={density}
            onPress={() => {
              onChange(option.value);
              setOpen(false);
            }}
          >
            <Text
              style={{
                color: option.value === value ? colors.primaryText : colors.text,
                fontWeight: "700",
                fontSize: isDense ? 13 : undefined,
              }}
            >
              {option.label}
            </Text>
          </AnchoredDropdownOption>
        ))}
      </AnchoredDropdown>
    </>
  );
}

function OverflowSummary({
  labels,
  icon,
  limit = 4,
}: {
  labels: string[];
  icon?: GoAtletaIconName;
  limit?: number;
}) {
  const { colors } = useAppTheme();
  const shown = labels.slice(0, limit);
  const remainder = Math.max(0, labels.length - shown.length);

  if (!labels.length) {
    return <Text style={{ color: colors.muted, fontSize: 12 }}>Nenhum item atribuído.</Text>;
  }

  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 34 }}>
      {shown.map((label, index) => (
        <View
          key={`${label}:${index}`}
          style={{
            width: 34,
            height: 34,
            marginLeft: index === 0 ? 0 : -8,
            borderRadius: 17,
            borderWidth: 2,
            borderColor: colors.card,
            backgroundColor: index % 2 === 0 ? colors.successBg : colors.secondaryBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon ? (
            <GoAtletaIcon name={icon} size={15} color={colors.text} />
          ) : (
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 9, fontWeight: "800" }}>
              {initials(label)}
            </Text>
          )}
        </View>
      ))}
      {remainder > 0 ? (
        <View
          style={{
            minWidth: 34,
            height: 34,
            marginLeft: -5,
            paddingHorizontal: 7,
            borderRadius: 17,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: colors.text, fontSize: 10, fontWeight: "800" }}>+{remainder}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function MemberActionMenu({
  member,
  viewportHeight,
  onEdit,
  onMessage,
  onDeactivate,
}: {
  member: OrgMember;
  viewportHeight: number;
  onEdit: (member: OrgMember) => void;
  onMessage: (member: OrgMember) => void;
  onDeactivate: (member: OrgMember) => void;
}) {
  const { colors } = useAppTheme();
  const triggerRef = useRef<ViewType | null>(null);
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const actions: {
    label: string;
    icon: GoAtletaIconName;
    destructive?: boolean;
    onPress: () => void;
  }[] = [
    { label: "Perfil e permissões", icon: "edit", onPress: () => onEdit(member) },
    { label: "Editar turmas", icon: "classes", onPress: () => onEdit(member) },
    { label: "Gerar mensagem", icon: "message", onPress: () => onMessage(member) },
    {
      label: "Desativar acesso",
      icon: "trash",
      destructive: true,
      onPress: () => onDeactivate(member),
    },
  ];
  const nativeMenuMaxHeight = Math.min(
    360,
    Math.max(160, viewportHeight - 96),
    Math.max(0, viewportHeight - 16)
  );

  const close = () => setOpen(false);
  const toggle = () => {
    if (open) {
      close();
      return;
    }
    if (Platform.OS !== "web") {
      setOpen(true);
      return;
    }
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setLayout({ x: x - 188 + width, y, width: 188, height });
      setOpen(true);
    });
  };

  return (
    <>
      <View ref={triggerRef}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ações de ${member.displayName}`}
          accessibilityState={{ expanded: open }}
          onPress={toggle}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <GoAtletaIcon name="ellipsisHorizontal" size={19} color={colors.text} />
        </Pressable>
      </View>
      {Platform.OS === "web" ? (
        <AnchoredDropdown
          visible={open}
          layout={layout}
          container={null}
          animationStyle={{}}
          zIndex={4300}
          maxHeight={166}
          nestedScrollEnabled
          density="compact"
          showVerticalScrollIndicator={false}
          onRequestClose={close}
          interactiveRefs={[triggerRef]}
        >
          {actions.map((action) => (
            <AnchoredDropdownOption
              key={action.label}
              active={false}
              density="compact"
              onPress={() => {
                close();
                action.onPress();
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <GoAtletaIcon
                  name={action.icon}
                  size={15}
                  color={action.destructive ? colors.dangerText : colors.text}
                />
                <Text
                  style={{
                    color: action.destructive ? colors.dangerText : colors.text,
                    fontSize: 13,
                    fontWeight: "600",
                  }}
                >
                  {action.label}
                </Text>
              </View>
            </AnchoredDropdownOption>
          ))}
        </AnchoredDropdown>
      ) : (
        <ModalSheet
          visible={open}
          onClose={close}
          position="bottom"
          cardStyle={{ width: "100%", maxHeight: nativeMenuMaxHeight, padding: 12, gap: 4 }}
        >
          <View
            style={{
              minHeight: 48,
              paddingLeft: 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
            }}
          >
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={{ flex: 1, color: colors.text, fontSize: 16, fontWeight: "800" }}
            >
              Ações de {member.displayName.split(" ")[0]}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Fechar ações de ${member.displayName}`}
              onPress={close}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <GoAtletaIcon name="close" size={20} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ gap: 4, paddingBottom: 4 }}
            showsVerticalScrollIndicator={false}
          >
            {actions.map((action) => (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={`${action.label} de ${member.displayName}`}
                onPress={() => {
                  close();
                  action.onPress();
                }}
                style={{
                  minHeight: 48,
                  paddingHorizontal: 12,
                  borderRadius: radius.internal,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <GoAtletaIcon
                  name={action.icon}
                  size={18}
                  color={action.destructive ? colors.dangerText : colors.text}
                />
                <Text
                  style={{
                    color: action.destructive ? colors.dangerText : colors.text,
                    fontSize: 14,
                    fontWeight: "700",
                  }}
                >
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </ModalSheet>
      )}
    </>
  );
}

function InviteActionMenu({
  invite,
  onCancel,
}: {
  invite: TrainerInviteItem;
  onCancel: (invite: TrainerInviteItem) => void;
}) {
  const { colors } = useAppTheme();
  const triggerRef = useRef<ViewType | null>(null);
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const inviteLabel = invite.invited_to ?? "por link";

  return (
    <>
      <View ref={triggerRef}>
        <Pressable
          accessibilityLabel={`Ações do convite ${inviteLabel}`}
          onPress={() => {
            if (open) {
              setOpen(false);
              return;
            }
            triggerRef.current?.measureInWindow((x, y, width, height) => {
              setLayout({ x: x - 188 + width, y, width: 188, height });
              setOpen(true);
            });
          }}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <GoAtletaIcon name="ellipsisHorizontal" size={19} color={colors.text} />
        </Pressable>
      </View>
      <AnchoredDropdown
        visible={open}
        layout={layout}
        container={null}
        animationStyle={{}}
        zIndex={4300}
        maxHeight={48}
        nestedScrollEnabled
        density="compact"
        showVerticalScrollIndicator={false}
        onRequestClose={() => setOpen(false)}
        interactiveRefs={[triggerRef]}
      >
        <AnchoredDropdownOption
          active={false}
          density="compact"
          onPress={() => {
            setOpen(false);
            onCancel(invite);
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GoAtletaIcon name="trash" size={15} color={colors.dangerText} />
            <Text style={{ color: colors.dangerText, fontSize: 13, fontWeight: "600" }}>
              Cancelar convite
            </Text>
          </View>
        </AnchoredDropdownOption>
      </AnchoredDropdown>
    </>
  );
}

export function CoordinationPeopleWorkspace({
  organizationId,
  organizationName,
  pageHorizontalGutter,
  loading,
  refreshing,
  healthScore,
  members,
  memberClassHeads,
  organizationClasses,
  pendingInvites,
  accessRequests,
  pendingAttendance,
  pendingReports,
  recentActivity,
  notifySending,
  onRefresh,
  onOpenAttendance,
  onOpenReport,
  onNotifyAttendance,
}: CoordinationPeopleWorkspaceProps) {
  const { colors, mode } = useAppTheme();
  const { session } = useAuth();
  const router = useRouter();
  const isFocused = useIsFocused();
  const { assistantSection, assistantVisit, accessRequestId, memberProfile } = useLocalSearchParams<{ memberProfile?: string; assistantSection?: string; assistantVisit?: string; accessRequestId?: string }>();
  const pageScrollRef = useRef<ScrollView | null>(null);
  const sectionNodes = useRef<Partial<Record<SecondaryModuleKey, ViewType | null>>>({});
  const modulesOffset = useRef(0);
  const sectionOffsets = useRef<Partial<Record<SecondaryModuleKey, number>>>({});
  const requestedSection = accessRequestId ? "access" : assistantSection === "reports" || assistantSection === "attendance" ? assistantSection : null;
  const [showAccessHistory, setShowAccessHistory] = useState(false);
  const { confirm: confirmUndo } = useConfirmUndo();
  const { showSaveToast } = useSaveToast();
  const { height, width } = useWindowDimensions();
  const pathname = usePathname();
  const openAssistant = useOptionalCopilotOpen();
  const responsiveLayout = useResponsiveLayout("dashboard");
  const supportsSplitLayout = responsiveLayout.supportsSplitView && width >= 1200;
  const compact = responsiveLayout.isMobile;
  const groupedOrganizationClasses = useMemo(
    () => groupClassAssignments(organizationClasses),
    [organizationClasses]
  );
  const storageKey = `coordination_workspace_order_v2:${organizationId}`;

  const [search, setSearch] = useState("");
  const peopleSearchRef = useRef<TextInput>(null);
  const profileReturnTarget = useRef<string | null>(null);
  const [peopleSortKey, setPeopleSortKey] = useState<PeopleSortKey | null>(null);
  const [peopleSortIndicator] = useState(() => new Animated.Value(0));
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const tabRequestKey = JSON.stringify([requestedSection, assistantVisit, accessRequestId]);
  const [tabSelection, setTabSelection] = useState({ request: tabRequestKey, value: requestedSection ? "overview" : "team" });
  const workspaceTab = tabSelection.request === tabRequestKey
    ? tabSelection.value : requestedSection ? "overview" : tabSelection.value;
  if (tabSelection.request !== tabRequestKey) {
    setTabSelection({ request: tabRequestKey, value: workspaceTab });
  }
  const [organizing, setOrganizing] = useState(false);
  const [lastMovedModule, setLastMovedModule] = useState<SecondaryModuleKey | null>(null);
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const [moduleOrder, setModuleOrder] = useState(DEFAULT_MODULE_ORDER);
  const [expandedModules, setExpandedModules] = useState<
    Partial<Record<SecondaryModuleKey, boolean>>
  >({ attendance: true });
  const revealSection = useCallback((section: SecondaryModuleKey) => {
    // On web the document can own scrolling; scrolling only the nested RN
    // ScrollView leaves the target below the viewport on taller layouts.
    const node = sectionNodes.current[section] as unknown as { scrollIntoView?: (options: { block: string; behavior: string }) => void } | null;
    if (Platform.OS === "web" && node?.scrollIntoView) {
      node.scrollIntoView({ block: "start", behavior: "instant" });
      return;
    }
    const y = sectionOffsets.current[section];
    if (y !== undefined) pageScrollRef.current?.scrollTo({ y: y + modulesOffset.current, animated: false });
  }, []);
  const revealRequestedSection = useCallback(() => {
    if (requestedSection && workspaceTab === "overview") revealSection(requestedSection);
  }, [requestedSection, revealSection, workspaceTab]);
  const openSummaryModule = (section: SecondaryModuleKey) => {
    setExpandedModules((current) => ({ ...current, [section]: true }));
    revealSection(section);
    if (Platform.OS === "web") {
      const node = sectionNodes.current[section] as unknown as HTMLElement | null;
      node?.querySelector<HTMLElement>("button, [role='button']")?.focus({ preventScroll: true });
    }
  };
  useEffect(() => {
    revealRequestedSection();
    // Reapply after the departing modal restores the document scroll lock.
    const timer = setTimeout(revealRequestedSection, 400);
    return () => clearTimeout(timer);
  }, [revealRequestedSection, assistantVisit, workspaceTab]);

  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [modalMember, setModalMember] = useState<OrgMember | null>(null);
  const [profileTab, setProfileTab] = useState("overview");
  const [editScope, setEditScope] = useState<string | null>(null);
  const accessScope = `${organizationId}:${session?.user?.id ?? ""}`;
  const pendingAccessNavigation = useRef<(() => void) | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<InviteAudience>("professor");
  const [invitePermissionKeys, setInvitePermissionKeys] = useState<MemberPermissionKey[]>(() => [
    ...DEFAULT_INVITE_PERMISSION_KEYS,
  ]);
  const [inviteInitialSnapshot, setInviteInitialSnapshot] =
    useState<InviteFormSnapshot | null>(null);
  const [showInviteCloseConfirm, setShowInviteCloseConfirm] = useState(false);
  const [inviteBusyChannel, setInviteBusyChannel] = useState<"email" | "link" | null>(
    null
  );
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [inviteResultChannel, setInviteResultChannel] = useState<"email" | "link" | null>(null);
  const [inviteEmailError, setInviteEmailError] = useState<"missing" | "invalid" | null>(null);
  const [inviteNotice, setInviteNotice] = useState<InviteNotice | null>(null);
  const inviteEmailInputRef = useRef<TextInput | null>(null);
  const [inviteEmailShakeAnim] = useState(() => new Animated.Value(0));
  const [editBusy, setEditBusy] = useState(false);
  const [assignmentDetails, setAssignmentDetails] = useState<Record<string, ClassAssignmentDetails>>({});
  const editInFlight = useRef(false);
  const [editRole, setEditRole] = useState<5 | 10 | 50>(10);
  const [editClassIds, setEditClassIds] = useState<string[]>([]);
  const [editPermissionKeys, setEditPermissionKeys] = useState<MemberPermissionKey[]>([]);
  const [editInitialSnapshot, setEditInitialSnapshot] =
    useState<MemberAccessFormSnapshot | null>(null);
  const [showEditCloseConfirm, setShowEditCloseConfirm] = useState(false);
  const [deactivateMember, setDeactivateMember] = useState<OrgMember | null>(null);
  const [deactivateBusy, setDeactivateBusy] = useState(false);
  const [deactivateIssue, setDeactivateIssue] = useState<{
    message: string;
    blocking: boolean;
  } | null>(null);
  const [editAccessLoading, setEditAccessLoading] = useState(false);
  const [selectedPermissionKeys, setSelectedPermissionKeys] = useState<MemberPermissionKey[]>([]);
  const [selectedPermissionsLoading, setSelectedPermissionsLoading] = useState(false);
  const [visibleInvites, setVisibleInvites] = useState(pendingInvites);
  const inviteNowMs = useInviteClock(visibleInvites);
  const [accessRequestRoles, setAccessRequestRoles] = useState<Record<string, 0 | 5 | 10 | 50>>({});
  const [accessRequestBusyId, setAccessRequestBusyId] = useState<string | null>(null);
  const selectedPermissionRequestRef = useRef(0);
  const editPermissionRequestRef = useRef(0);
  const editSubmissionRef = useRef<{ signature: string; idempotencyKey: string } | null>(
    null
  );
  const getPendingInviteId = useCallback((invite: TrainerInviteItem) => invite.id, []);

  const undoableInviteCancel = useUndoableListDelete({
    items: visibleInvites,
    setItems: setVisibleInvites,
    getId: getPendingInviteId,
    confirm: confirmUndo,
    title: "Cancelar convite?",
    message: "O link deixará de funcionar e ficará registrado como cancelado.",
    confirmLabel: "Cancelar convite",
    cancelLabel: "Manter convite",
    undoLabel: "Desfazer",
    undoMessage: "Cancelamento agendado. Deseja desfazer?",
    delayMs: 4500,
    deleteItems: async (ids) => {
      await Promise.all(ids.map((inviteId) => revokeTrainerInvite(inviteId, organizationId)));
    },
  });

  useEffect(() => {
    void AsyncStorage.getItem(storageKey).then((stored) => {
      if (!stored) return;
      try {
        const parsed = JSON.parse(stored) as SecondaryModuleKey[];
        if (
          parsed.length === DEFAULT_MODULE_ORDER.length &&
          DEFAULT_MODULE_ORDER.every((key) => parsed.includes(key))
        ) {
          setModuleOrder(parsed);
        }
      } catch {
        // Mantém a ordem padrão se a preferência local estiver inválida.
      }
    });
  }, [storageKey]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setVisibleInvites(pendingInvites);
    });
  }, [pendingInvites]);

  useEffect(() => {
    if (!selectedMemberId || members.some((member) => member.userId === selectedMemberId)) return;
    Promise.resolve().then(() => {
      setSelectedMemberId(null);
    });
  }, [members, selectedMemberId]);

  const classesByUser = useMemo(() => {
    const result = new Map<string, MemberClassHead[]>();
    memberClassHeads.forEach((head) => {
      result.set(head.userId, [...(result.get(head.userId) ?? []), head]);
    });
    return result;
  }, [memberClassHeads]);

  const attendanceByClass = useMemo(
    () => new Map(pendingAttendance.map((item) => [item.classId, item])),
    [pendingAttendance]
  );

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matchingMembers = members.filter((member) => {
      const assigned = classesByUser.get(member.userId) ?? [];
      const haystack = `${member.displayName} ${member.email ?? ""} ${roleLabel(
        member.roleLevel
      )} ${assigned.map((item) => `${item.className} ${item.unit}`).join(" ")}`.toLowerCase();
      return !query || haystack.includes(query);
    });

    if (!peopleSortKey) return matchingMembers;
    return [...matchingMembers].sort((leftMember, rightMember) => {
      const leftClasses = classesByUser.get(leftMember.userId) ?? [];
      const rightClasses = classesByUser.get(rightMember.userId) ?? [];
      if (peopleSortKey === "classes") return leftClasses.length - rightClasses.length;
      if (peopleSortKey === "attendance") {
        const leftPending = leftClasses.filter((item) => attendanceByClass.has(item.classId)).length;
        const rightPending = rightClasses.filter((item) => attendanceByClass.has(item.classId)).length;
        return leftPending - rightPending;
      }
      if (peopleSortKey === "lastAccess") {
        const leftAccess = leftMember.lastAccessAt ? Date.parse(leftMember.lastAccessAt) : 0;
        const rightAccess = rightMember.lastAccessAt ? Date.parse(rightMember.lastAccessAt) : 0;
        return leftAccess - rightAccess;
      }
      const leftValue =
        peopleSortKey === "role" ? roleLabel(leftMember.roleLevel) : leftMember.displayName;
      const rightValue =
        peopleSortKey === "role" ? roleLabel(rightMember.roleLevel) : rightMember.displayName;
      return leftValue.localeCompare(rightValue, "pt-BR", {
        numeric: true,
        sensitivity: "base",
      });
    });
  }, [attendanceByClass, classesByUser, members, peopleSortKey, search]);


  const selectPeopleSort = useCallback(
    (key: PeopleSortKey) => {
      if (peopleSortKey === key) {
        setPeopleSortKey(null);
        return;
      }
      peopleSortIndicator.setValue(0);
      setPeopleSortKey(key);
      Animated.spring(peopleSortIndicator, {
        toValue: 1,
        friction: 6,
        tension: 180,
        useNativeDriver: true,
      }).start();
    },
    [peopleSortIndicator, peopleSortKey]
  );

  const selectedMember =
    members.find((member) => member.userId === selectedMemberId) ?? null;
  const selectedClasses = selectedMember
    ? classesByUser.get(selectedMember.userId) ?? []
    : [];
  const selectedAttendance = selectedClasses
    .map((head) => attendanceByClass.get(head.classId))
    .filter((item): item is AdminPendingAttendance => Boolean(item));
  const currentInviteSnapshot = useMemo(
    () =>
      createInviteFormSnapshot({
        email: inviteEmail,
        role: inviteRole,
        permissionKeys: invitePermissionKeys,
      }),
    [inviteEmail, invitePermissionKeys, inviteRole]
  );
  const isInviteDirty = Boolean(
    inviteInitialSnapshot &&
      !areInviteFormSnapshotsEqual(inviteInitialSnapshot, currentInviteSnapshot)
  );
  const currentEditSnapshot = useMemo(
    () =>
      createMemberAccessFormSnapshot({
        role: editRole,
        classIds: editClassIds,
        permissionKeys: preserveOwnMemberManagementPermission({
          actorUserId: session?.user?.id,
          targetUserId: modalMember?.userId,
          permissionKeys: editPermissionKeys,
        }),
      }),
    [editClassIds, editPermissionKeys, editRole, modalMember?.userId, session?.user?.id]
  );
  const isEditDirty = Boolean(
    editScope === accessScope && editInitialSnapshot &&
      !areMemberAccessFormSnapshotsEqual(editInitialSnapshot, currentEditSnapshot)
  );
  const editSaveDisabled = editBusy || editAccessLoading || !isEditDirty;

  useEffect(() => {
    const requestId = selectedPermissionRequestRef.current + 1;
    selectedPermissionRequestRef.current = requestId;

    if (!selectedMember) {
      Promise.resolve().then(() => {
        setSelectedPermissionKeys([]);
      });
      Promise.resolve().then(() => {
        setSelectedPermissionsLoading(false);
      });
      return;
    }
    if (selectedMember.roleLevel >= 50) {
      Promise.resolve().then(() => {
        setSelectedPermissionKeys(MEMBER_PERMISSION_OPTIONS.map((option) => option.key));
      });
      Promise.resolve().then(() => {
        setSelectedPermissionsLoading(false);
      });
      return;
    }

    Promise.resolve().then(() => {
      setSelectedPermissionsLoading(true);
    });
    void adminListMemberPermissions(organizationId, selectedMember.userId)
      .then((permissions) => {
        if (selectedPermissionRequestRef.current !== requestId) return;
        setSelectedPermissionKeys(
          permissions
            .filter((permission) => permission.isAllowed)
            .map((permission) => permission.permissionKey)
        );
      })
      .catch(() => {
        if (selectedPermissionRequestRef.current !== requestId) return;
        setSelectedPermissionKeys([]);
      })
      .finally(() => {
        if (selectedPermissionRequestRef.current === requestId) {
          setSelectedPermissionsLoading(false);
        }
      });
  }, [organizationId, selectedMember]);

  const moveModule = useCallback(
    (key: SecondaryModuleKey, direction: -1 | 1) => {
      setLastMovedModule(key);
      setModuleOrder((current) => {
        const index = current.indexOf(key);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= current.length) return current;
        const next = [...current];
        [next[index], next[target]] = [next[target], next[index]];
        void AsyncStorage.setItem(storageKey, JSON.stringify(next));
        return next;
      });
    },
    [storageKey]
  );

  const openInvite = () => {
    const permissionKeys = [...DEFAULT_INVITE_PERMISSION_KEYS];
    setInviteEmail("");
    setInviteRole("professor");
    setInvitePermissionKeys(permissionKeys);
    setInviteInitialSnapshot(
      createInviteFormSnapshot({ email: "", role: "professor", permissionKeys })
    );
    setShowInviteCloseConfirm(false);
    setInviteResult(null);
    setInviteResultChannel(null);
    setInviteEmailError(null);
    setInviteNotice(null);
    setModalMember(null);
    setModalMode("invite");
  };

  const clearInviteOutcome = () => {
    setInviteResult(null);
    setInviteResultChannel(null);
    setInviteNotice(null);
  };

  const closeInviteModal = useCallback(() => {
    setShowInviteCloseConfirm(false);
    setInviteInitialSnapshot(null);
    setModalMode(null);
  }, [setShowInviteCloseConfirm, setModalMode]);

  const requestCloseInviteModal = useCallback(() => {
    if (inviteBusyChannel !== null) return;
    if (isInviteDirty) {
      setShowInviteCloseConfirm(true);
      return;
    }
    closeInviteModal();
  }, [closeInviteModal, inviteBusyChannel, isInviteDirty, setShowInviteCloseConfirm]);

  const shakeInviteEmail = () => {
    const useNativeDriver = Platform.OS !== "web";
    inviteEmailShakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(inviteEmailShakeAnim, {
        toValue: 8,
        duration: 50,
        useNativeDriver,
      }),
      Animated.timing(inviteEmailShakeAnim, {
        toValue: -8,
        duration: 50,
        useNativeDriver,
      }),
      Animated.timing(inviteEmailShakeAnim, {
        toValue: 6,
        duration: 50,
        useNativeDriver,
      }),
      Animated.timing(inviteEmailShakeAnim, {
        toValue: -6,
        duration: 50,
        useNativeDriver,
      }),
      Animated.timing(inviteEmailShakeAnim, {
        toValue: 0,
        duration: 50,
        useNativeDriver,
      }),
    ]).start();
  };

  const openEdit = async (member: OrgMember, section: "classes" | "permissions" = "classes") => {
    const requestId = editPermissionRequestRef.current + 1;
    const initialRole = member.roleLevel >= 50 ? 50 : member.roleLevel >= 10 ? 10 : 5;
    if (editBusy) return;
    setProfileTab(section === "permissions" ? "access" : "classes");
    router.setParams({ memberProfile: member.userId });
    if (editScope === accessScope && modalMode === "edit" && modalMember?.userId === member.userId && (editInitialSnapshot || editAccessLoading)) return;
    editPermissionRequestRef.current = requestId;
    setModalMember(member);
    setEditScope(accessScope);
    setEditRole(initialRole);
    setEditClassIds([]);
    setEditPermissionKeys([]);
    setEditInitialSnapshot(null);
    setShowEditCloseConfirm(false);
    setEditAccessLoading(true);
    setAssignmentDetails({});
    void loadClassAssignmentDetails(organizationId, organizationClasses.map(item => item.id)).then(details => {
      if (editPermissionRequestRef.current === requestId) setAssignmentDetails(details);
    });
    setModalMode("edit");
    try {
      const [permissions, classHeads] = await Promise.all([
        adminListMemberPermissions(organizationId, member.userId),
        adminListOrgMemberClassAssignments(organizationId).catch(() =>
          adminListOrgMemberClassHeads(organizationId)
        ),
      ]);
      if (editPermissionRequestRef.current !== requestId) return;
      const initialClassIds = classHeads
        .filter((head) => head.userId === member.userId)
        .map((head) => head.classId);
      const initialPermissionKeys = preserveOwnMemberManagementPermission({
        actorUserId: session?.user?.id,
        targetUserId: member.userId,
        permissionKeys: permissions
          .filter((permission) => permission.isAllowed)
          .map((permission) => permission.permissionKey),
      });
      setEditClassIds(initialClassIds);
      setEditPermissionKeys(initialPermissionKeys);
      setEditInitialSnapshot(
        createMemberAccessFormSnapshot({
          role: initialRole,
          classIds: initialClassIds,
          permissionKeys: initialPermissionKeys,
        })
      );
    } catch (error) {
      if (editPermissionRequestRef.current !== requestId) return;
      showSaveToast({
        variant: "error",
        error,
      });
    } finally {
      if (editPermissionRequestRef.current === requestId) {
        setEditAccessLoading(false);
      }
    }
  };

  const closeEditModal = useCallback(() => {
    editPermissionRequestRef.current += 1;
    editSubmissionRef.current = null;
    setShowEditCloseConfirm(false);
    setEditInitialSnapshot(null);
    setEditScope(null);
    setModalMember(null);
    setModalMode(null);
  }, [setShowEditCloseConfirm, setModalMode]);

  useEffect(() => () => { editPermissionRequestRef.current += 1; }, [organizationId, session?.user?.id]);

  const requestAccessNavigation = useCallback((navigate: () => void) => {
    if (editBusy) return;
    if (isEditDirty) {
      pendingAccessNavigation.current = navigate;
      setShowEditCloseConfirm(true);
    } else {
      closeEditModal();
      navigate();
    }
  }, [closeEditModal, editBusy, isEditDirty, setShowEditCloseConfirm]);

  const accessNavigation = useNavigation();
  usePreventRemove(isEditDirty || editBusy, ({ data }) => requestAccessNavigation(() => accessNavigation.dispatch(data.action)));

  useFocusEffect(useCallback(() => {
    if (!isEditDirty && !editBusy) return;
    const unregister = registerPendingEditsNavigation(requestAccessNavigation);
    const unregisterBrowser = registerBrowserPendingEdits(requestAccessNavigation);
    return () => { unregister(); unregisterBrowser(); };
  }, [editBusy, isEditDirty, requestAccessNavigation]));

  useEffect(() => {
    if (Platform.OS !== "web" || (!isEditDirty && !editBusy)) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [editBusy, isEditDirty]);

  const openMessage = (member: OrgMember) => {
    setModalMember(member);
    setModalMode("message");
  };

  const openDeactivateMember = (member: OrgMember) => {
    const assignedClassCount = (classesByUser.get(member.userId) ?? []).length;
    const blockReason = getMemberDeactivationBlockReason(
      member,
      members,
      assignedClassCount
    );
    setDeactivateIssue(
      blockReason ? { message: blockReason, blocking: true } : null
    );
    setDeactivateMember(member);
  };

  const closeDeactivateMember = () => {
    if (deactivateBusy) return;
    setDeactivateMember(null);
    setDeactivateIssue(null);
  };

  const submitDeactivateMember = async () => {
    if (!deactivateMember || deactivateBusy || deactivateIssue?.blocking) return;
    setDeactivateBusy(true);
    setDeactivateIssue(null);
    try {
      await adminRemoveOrgMember(organizationId, deactivateMember.userId);
      setDeactivateMember(null);
      setDeactivateIssue(null);
      await onRefresh();
    } catch (error) {
      setDeactivateIssue(formatMemberDeactivationError(error));
    } finally {
      setDeactivateBusy(false);
    }
  };

  const submitInvite = async (channel: "email" | "link") => {
    if (inviteRole === "student") {
      router.push("/coord/students" as never);
      closeInviteModal();
      return;
    }
    const email = inviteEmail.trim().toLowerCase();
    if (channel === "email" && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      setInviteEmailError(email ? "invalid" : "missing");
      setInviteNotice(null);
      shakeInviteEmail();
      inviteEmailInputRef.current?.focus();
      return;
    }
    setInviteEmailError(null);
    const roleText =
      inviteRole === "moderator"
        ? "coordenação"
        : inviteRole === "intern"
          ? "estagiário"
          : "professor";
    const buildWhatsAppMessage = (link: string) =>
      `Você recebeu um convite para acessar ${organizationName} no Go Atleta como ${roleText}.\n\nAbra o link para aceitar:\n${link}`;

    setInviteBusyChannel(channel);
    try {
      if (channel === "link" && inviteResult && inviteResultChannel === "link") {
        try {
          await Clipboard.setStringAsync(buildWhatsAppMessage(inviteResult));
          setInviteNotice(null);
          showSaveToast({ variant: "success", message: "Mensagem copiada para o WhatsApp." });
        } catch {
          setInviteNotice({
            tone: "error",
            title: "Não foi possível copiar",
            message: "O link continua disponível abaixo para você copiar manualmente.",
          });
        }
        return;
      }

      const result = await createTrainerInvite({
        organizationId,
        role: inviteRole,
        invitedTo: channel === "email" ? email : undefined,
        invitedVia: channel,
        permissionKeys: inviteRole === "moderator" ? [] : invitePermissionKeys,
      });
      setInviteResult(result.signup_link);
      setInviteResultChannel(channel);
      setInviteInitialSnapshot(currentInviteSnapshot);

      let copied = false;
      try {
        await Clipboard.setStringAsync(
          channel === "link" ? buildWhatsAppMessage(result.signup_link) : result.signup_link
        );
        copied = true;
      } catch {
        // O convite continua válido e visível para cópia manual.
      }
      onRefresh();
      if (channel === "link") {
        if (copied) {
          setInviteNotice(null);
          showSaveToast({ variant: "success", message: "Link do convite copiado." });
        } else {
          setInviteNotice({
            tone: "warning",
            title: "Link gerado",
            message: "Não foi possível copiar. Tente novamente pelo botão abaixo.",
          });
        }
      } else {
        if (result.email_sent) {
          setInviteNotice(null);
          showSaveToast({ variant: "success", message: "Convite enviado por e-mail." });
        } else {
          setInviteNotice({
            tone: "warning",
            title: "Convite criado sem envio",
            message: copied
              ? "O e-mail não foi enviado; o link foi copiado."
              : "O e-mail não foi enviado. Gere um link para compartilhar.",
          });
        }
      }
    } catch (error) {
      setInviteNotice({
        tone: "error",
        title: "Não foi possível criar o convite",
        message: getFriendlyErrorMessage(error, "Tente novamente em instantes."),
      });
    } finally {
      setInviteBusyChannel(null);
    }
  };

  const submitEdit = async () => {
    if (!modalMember || editSaveDisabled || editInFlight.current) return;
    editInFlight.current = true;
    const requestId = editPermissionRequestRef.current;
    const member = modalMember;
    const snapshot = currentEditSnapshot;
    const signature = JSON.stringify(snapshot);
    if (editSubmissionRef.current?.signature !== signature) {
      editSubmissionRef.current = {
        signature,
        idempotencyKey: createMemberAccessIdempotencyKey(),
      };
    }
    const idempotencyKey = editSubmissionRef.current.idempotencyKey;
    setEditBusy(true);
    try {
      const receipt = await adminApplyMemberAccessChange({
        organizationId,
        userId: member.userId,
        roleLevel: editRole,
        classIds: snapshot.classIds,
        permissionKeys: snapshot.permissionKeys as MemberPermissionKey[],
        idempotencyKey,
      });
      if (editPermissionRequestRef.current !== requestId) return;
      setEditInitialSnapshot(snapshot);
      editSubmissionRef.current = null;
      void loadClassAssignmentDetails(organizationId, organizationClasses.map(item => item.id)).then(details => {
        if (editPermissionRequestRef.current === requestId) setAssignmentDetails(details);
      });
      showSaveToast({
        variant: "success",
        message: formatMemberAccessSuccessMessage({
          displayName: member.displayName,
          classCount: receipt.classCount,
          permissionCount: receipt.permissionCount,
          notificationCreated: Boolean(receipt.notificationId),
        }),
      });
      try {
        await onRefresh();
      } catch {
        showSaveToast({
          variant: "warning",
          message:
            "As alterações foram salvas, mas a lista não pôde ser atualizada agora. Recarregue a tela.",
        });
      }
    } catch (error) {
      if (editPermissionRequestRef.current === requestId) showSaveToast({ variant: "error", error });
    } finally {
      editInFlight.current = false;
      setEditBusy(false);
    }
  };

  const messageText = modalMember
    ? `Olá, ${modalMember.displayName.split(" ")[0]}. ${
        selectedAttendance.length
          ? `Há ${selectedAttendance.length} chamada(s) pendente(s) nas suas turmas.`
          : "Sua operação está em dia."
      } Acesse o Go Atleta para conferir os detalhes.`
    : "";

  const uniqueClasses = new Set(memberClassHeads.map((item) => item.classId)).size;
  const pendingAccessCount =
    visibleInvites.filter((invite) => inviteNeedsAction(invite, inviteNowMs)).length + accessRequests.length;
  const moduleMeta: Record<SecondaryModuleKey, { label: string; value: string | number }> = {
    attendance: { label: "Chamadas pendentes", value: pendingAttendance.length },
    access: { label: "Acessos pendentes", value: pendingAccessCount },
    reports: { label: "Relatórios pendentes", value: pendingReports.length },
    activity: { label: "Atividade recente", value: recentActivity.length },
  };
  const summaryMetrics: { icon: GoAtletaIconName; value: number; label: string; detail?: string; section?: SecondaryModuleKey }[] = [
    { icon: "members", value: members.length, label: "Membros", detail: loading ? undefined : `${uniqueClasses} ${uniqueClasses === 1 ? "turma" : "turmas"} com equipe` },
    { icon: "communications", value: pendingAccessCount, label: moduleMeta.access.label, section: "access" },
    { icon: "attendance", value: pendingAttendance.length, label: moduleMeta.attendance.label, section: "attendance" },
    { icon: "reports", value: pendingReports.length, label: moduleMeta.reports.label, section: "reports" },
  ];
  const summaryRows = compact ? [summaryMetrics.slice(0, 2), summaryMetrics.slice(2)] : [summaryMetrics];

  const border = colors.border;
  const inner = colors.secondaryBg;
  const inviteNoticePalette =
    inviteNotice?.tone === "success"
      ? {
          background: colors.successBg,
          border: colors.successBorder,
          text: colors.successText,
        }
      : inviteNotice?.tone === "warning"
        ? {
            background: colors.warningBg,
            border: colors.warningBorder,
            text: colors.warningText,
          }
        : {
            background: colors.dangerBg,
            border: colors.dangerBorder,
            text: colors.dangerText,
          };
  const listMaxHeight = Math.max(180, Math.min(310, height * 0.36));

  const renderModuleContent = (key: SecondaryModuleKey) => {
    if (key === "attendance") {
      return (
        <ScrollView style={{ maxHeight: listMaxHeight }} showsVerticalScrollIndicator>
          {pendingAttendance.map((item) => (
            <Pressable
              key={`${item.classId}:${item.targetDate}`}
              onPress={() => onOpenAttendance(item)}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 11,
                borderBottomWidth: 1,
                borderBottomColor: border,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              <GoAtletaIcon name="attendance" size={17} color={colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>{item.className}</Text>
                <Text style={{ color: colors.muted, fontSize: 11 }}>
                  {item.unit} • {new Date(`${item.targetDate}T12:00:00`).toLocaleDateString("pt-BR")}
                </Text>
              </View>
              <Text style={{ color: colors.warningText, fontSize: 11 }}>1 pendente</Text>
            </Pressable>
          ))}
        </ScrollView>
      );
    }
    if (key === "access") {
      return (
        <View>
          {accessRequests.some((request) => request.requestKind === "athlete" || request.requestKind === "guardian") ? <>
            <Text style={{ color: colors.muted, padding: 16, fontWeight: "700" }}>Atletas e responsáveis</Text>
            {accessRequests.filter((request) => request.requestKind === "athlete" || request.requestKind === "guardian").map((request) =>
              <AthleteAccessRequestRow key={request.id} request={request} onRefresh={onRefresh} createKey={createMemberAccessIdempotencyKey} />)}
          </> : null}
          {accessRequests.some((request) => !request.requestKind || request.requestKind === "staff") ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
              <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "700" }}>
                Equipe · {accessRequests.filter((request) => !request.requestKind || request.requestKind === "staff").length}
              </Text>
            </View>
          ) : null}
          {accessRequests.filter((request) => !request.requestKind || request.requestKind === "staff").sort((a, b) => Number(b.id === accessRequestId) - Number(a.id === accessRequestId)).map((request) => {
            const requestRole = accessRequestRoles[request.id];
            const busy = accessRequestBusyId === request.id;
            const review = async (decision: "approved" | "rejected") => {
              if (accessRequestBusyId) return;
              if (decision === "approved" && !requestRole) return;
              setAccessRequestBusyId(request.id);
              try {
                await adminReviewOrgAccessRequest({
                  requestId: request.id,
                  decision,
                  roleLevel: requestRole || 10,
                  idempotencyKey: createMemberAccessIdempotencyKey(),
                });
                showSaveToast({
                  variant: "success",
                  message:
                    decision === "approved"
                      ? `Acesso de ${request.requesterName.split(" ")[0]} aprovado.`
                      : "Solicitação recusada.",
                });
                await onRefresh();
              } catch (error) {
                showSaveToast({ variant: "error", error });
              } finally {
                setAccessRequestBusyId(null);
              }
            };
            return (
              <View
                key={request.id}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 11,
                  borderBottomWidth: 1,
                  borderBottomColor: border,
                  gap: 12,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, flexGrow: 1, flexBasis: 240, minWidth: 0 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.successBg, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ color: colors.successText, fontWeight: "800" }}>{initials(request.requesterName)}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <Text numberOfLines={1} style={{ color: colors.text, fontWeight: "700", flexShrink: 1 }}>
                      {request.requesterName}
                    </Text>
                    <DropdownButton<0 | 1 | 2 | 5 | 10 | 50>
                      badge value={requestRole ?? 0} disabled={busy} density="compact"
                      onChange={(role) => {
                        if (role === 1 || role === 2) {
                          if (accessRequestBusyId) return;
                          setAccessRequestBusyId(request.id);
                          void correctFamilyRequestKind(request.id, role === 1 ? "athlete" : "guardian")
                            .then(() => onRefresh()).catch((error) => showSaveToast({ variant: "error", error }))
                            .finally(() => setAccessRequestBusyId(null));
                        } else setAccessRequestRoles((current) => ({ ...current, [request.id]: role }));
                      }}
                      options={[{ value: 0, label: "Equipe" }, { value: 10, label: "Professor" }, { value: 5, label: "Estagiário" }, { value: 50, label: "Coordenação" }, { value: 1, label: "Corrigir para atleta" }, { value: 2, label: "Corrigir para responsável" }]}
                    />
                    </View>
                    <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 11 }}>
                      {request.requesterEmail}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Pressable
                    disabled={busy}
                    onPress={() => void review("rejected")}
                    style={{
                      borderRadius: radius.internal,
                      borderWidth: 1,
                      borderColor: colors.dangerBorder,
                      backgroundColor: brandPalette.danger,
                      minHeight: 44,
                      minWidth: 104,
                      alignItems: "center",
                      justifyContent: "center",
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      opacity: busy ? 0.55 : 1,
                    }}
                  >
                    <Text style={{ color: brandPalette.white, fontSize: 12, fontWeight: "700" }}>
                      Recusar
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={busy || !requestRole}
                    accessibilityRole="button"
                    accessibilityLabel={requestRole ? "Aprovar acesso" : "Aprovar acesso: selecione um cargo no badge"}
                    accessibilityState={{ disabled: busy || !requestRole, busy }}
                    onPress={() => void review("approved")}
                    style={{
                      borderRadius: radius.internal,
                      backgroundColor: colors.primaryBg,
                      minHeight: 44,
                      minWidth: 144,
                      alignItems: "center",
                      justifyContent: "center",
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      opacity: busy || !requestRole ? 0.55 : 1,
                    }}
                  >
                    <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: "800" }}>
                      {busy ? "Salvando..." : "Aprovar acesso"}
                    </Text>
                  </Pressable>
                </View>
                </View>
              </View>
            );
          })}
          {visibleInvites.length ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "800" }}>
                {showAccessHistory ? "Convites enviados · histórico" : "Convites aguardando resposta"}
              </Text>
            </View>
          ) : null}
          {visibleInvites.filter((invite) => showAccessHistory || inviteNeedsAction(invite, inviteNowMs)).map((invite) => {
            const lifecycleStatus = resolveInviteLifecycleStatus(invite, inviteNowMs);
            const status = INVITE_STATUS_LABELS[lifecycleStatus];
            const statusColor =
              lifecycleStatus === "accepted"
                ? colors.successText
                : lifecycleStatus !== "sent"
                  ? colors.dangerText
                  : colors.warningText;
            return (
              <View
                key={invite.id}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 11,
                  borderBottomWidth: 1,
                  borderBottomColor: border,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: "700" }}>
                    {invite.invited_to ?? "Convite por link"}
                  </Text>
                  <Text style={{ color: statusColor, fontSize: 11 }}>{status}</Text>
                </View>
                {inviteNeedsAction(invite, inviteNowMs) ? (
                  <InviteActionMenu
                    invite={invite}
                    onCancel={(target) => undoableInviteCancel.deleteOne(target)}
                  />
                ) : null}
              </View>
            );
          })}
          {!pendingAccessCount ? (
            <Text style={{ color: colors.muted, fontSize: 12, padding: 16 }}>
              Nenhum acesso aguardando ação.
            </Text>
          ) : null}
          <View style={{ alignItems: "flex-end", paddingHorizontal: 16, paddingVertical: 8 }}>
            <Pressable accessibilityRole="button" onPress={() => setShowAccessHistory(!showAccessHistory)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 8 }}>
              <GoAtletaIcon name="time" size={20} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 14 }}>{showAccessHistory ? "Ocultar histórico" : "Histórico"}</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    if (key === "reports") {
      return (
        <ScrollView style={{ maxHeight: listMaxHeight }} showsVerticalScrollIndicator>
          {pendingReports.map((report, index) => (
            <Pressable
              key={`${report.classId}:${index}`}
              onPress={() => onOpenReport(report)}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 11,
                borderBottomWidth: 1,
                borderBottomColor: border,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>{report.className}</Text>
                <Text style={{ color: colors.muted, fontSize: 11 }}>
                  {report.daysWithoutReport} dias sem registro • {report.unit || "Sem unidade"}
                </Text>
              </View>
              <Text style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>Registrar aula</Text>
              <GoAtletaIcon name="chevronRight" size={16} color={colors.muted} />
            </Pressable>
          ))}
          {!pendingReports.length ? (
            <Text style={{ color: colors.muted, fontSize: 12, padding: 16 }}>
              Todas as turmas têm registros recentes.
            </Text>
          ) : null}
        </ScrollView>
      );
    }
    if (key === "activity") {
      return (
        <ScrollView style={{ maxHeight: listMaxHeight }} showsVerticalScrollIndicator>
          {recentActivity.map((activity, index) => (
            <View
              key={`${activity.kind}:${activity.classId}:${activity.occurredAt}:${index}`}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 11,
                borderBottomWidth: 1,
                borderBottomColor: border,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              <GoAtletaIcon
                name={activity.kind === "attendance" ? "attendance" : "document"}
                size={17}
                color={colors.muted}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>
                  {activity.kind === "attendance" ? "Chamada registrada" : "Registro de aula criado"}
                  {` • ${activity.className}`}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 11 }}>
                  {new Date(activity.occurredAt).toLocaleString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {activity.affectedRows > 0 ? ` • ${activity.affectedRows} registros` : ""}
                </Text>
              </View>
            </View>
          ))}
          {!recentActivity.length ? (
            <Text style={{ color: colors.muted, fontSize: 12, padding: 16 }}>
              Nenhuma execução registrada nos últimos 7 dias.
            </Text>
          ) : null}
        </ScrollView>
      );
    }
    return null;
  };

  const profileMember = members.find(item => item.userId === memberProfile && item.organizationId === organizationId);
  const accessReady = editScope === accessScope && modalMode === "edit" && modalMember?.userId === memberProfile;
  const accessContent = <View style={{ gap: 20 }}>
    {accessReady ? <>
      <View style={{ padding: 18, gap: 12, borderRadius: radius.card, borderWidth: 1, borderColor: border, backgroundColor: colors.card }}>
        <View style={{ gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: "800" }}>Função</Text>
            <DropdownButton
              value={editRole}
              onChange={setEditRole}
              compact
              disabled={editBusy || editAccessLoading || (modalMember?.roleLevel ?? 0) >= 50}
              options={[
                { value: 5, label: "Estagiário" },
                { value: 10, label: "Professor" },
                { value: 50, label: "Coordenação" },
              ]}
            />
            {modalMember?.roleLevel && modalMember.roleLevel >= 50 ? (
              <Text style={{ color: colors.muted, fontSize: 11 }}>
                O acesso administrativo atual será mantido.
              </Text>
            ) : null}
          </View>
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          {editRole >= 50 ? "Coordenação tem acesso administrativo completo à instituição." : "As permissões abaixo definem as áreas e ações liberadas nesta instituição."}
        </Text>
        <Pressable accessibilityRole="button" disabled={editAccessLoading || !editInitialSnapshot} onPress={() => setProfileTab("classes")} suppressWebHoverFeedback style={{ minHeight: 40, justifyContent: "center" }}>
          <Text style={{ color: colors.text, fontSize: 13, textDecorationLine: "underline" }}>Gerenciar turmas atribuídas {editAccessLoading ? "" : `(${editClassIds.length})`}</Text>
        </Pressable>
      </View>
      {editAccessLoading ? <Text style={{ color: colors.muted }}>Carregando acesso...</Text> : !editInitialSnapshot ? <Pressable accessibilityRole="button" onPress={() => { if (profileMember) void openEdit(profileMember, "permissions"); }}><Text style={{ color: colors.dangerText }}>Não foi possível carregar. Tentar novamente</Text></Pressable> :
        <MemberAccessPermissions selected={editPermissionKeys} roleLevel={editRole} disabled={editBusy} protectOwnManagement={modalMember?.userId === session?.user?.id} onChange={setEditPermissionKeys} />}
    </> : <Text style={{ color: colors.muted }}>Selecione Acesso para gerenciar as permissões.</Text>}
  </View>;
  const assignedClassesContent = accessReady && profileTab === "classes" ? (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>Turmas atribuídas</Text>
          <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "500" }}>{editAccessLoading ? "Carregando..." : `${editClassIds.length} selecionadas`}</Text>
        </View>
        <Text style={{ color: colors.muted, fontSize: 12 }}>Selecione as turmas em que a pessoa atua.</Text>
      </View>
      {editAccessLoading ? <Text style={{ color: colors.muted }}>Carregando turmas...</Text> : groupedOrganizationClasses.map(group => (
        <View key={group.unit} style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingBottom: 4 }}>
            <GoAtletaIcon name="organization" size={14} color={colors.muted} />
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: "600", flex: 1 }}>{group.unit}</Text>
            <Text style={{ color: colors.muted, fontSize: 11 }}>{group.classes.length} {group.classes.length === 1 ? "turma" : "turmas"}</Text>
          </View>
          <View style={{ gap: 2 }}>
          {group.classes.map(item => {
            const checked = editClassIds.includes(item.id);
            const details = assignmentDetails[item.id];
            const { daysLabel, timeLabel } = getClassAssignmentScheduleLabels(item);
            return <Pressable key={item.id} accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: editBusy || !editInitialSnapshot }}
              disabled={editBusy || !editInitialSnapshot}
              accessibilityLabel={`${item.name}, ${group.unit}, ${daysLabel}, ${timeLabel}`}
              onPress={() => setEditClassIds(current => checked ? current.filter(id => id !== item.id) : [...current, item.id])}
              style={{ minHeight: 76, paddingHorizontal: 10, paddingVertical: 10, borderRadius: radius.internal, backgroundColor: checked ? colors.secondaryBg : "transparent", flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primaryBg, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Text style={{ color: colors.primaryText, fontSize: 18, fontWeight: "700" }}>{item.name.trim()[0]?.toUpperCase() || "T"}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: "600" }}>{item.name}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{details ? details.studentCount === null ? "Alunos indisponíveis" : `${details.studentCount} ${details.studentCount === 1 ? "aluno ativo" : "alunos ativos"}` : "Carregando alunos..."} · {daysLabel} · {timeLabel}</Text>
                <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>{!details ? "Carregando equipe..." : details.teachers === null ? "Equipe indisponível" : `${details.teachers.length ? `Prof.: ${details.teachers.join(", ")}` : "Sem professor"} · ${details.interns?.length ? `Estag.: ${details.interns.join(", ")}` : "Sem estagiário"}`}</Text>
              </View>
              <GoAtletaIcon name={checked ? "checkbox" : "square"} size={20} color={checked ? colors.successText : colors.muted} />
            </Pressable>;
          })}
          </View>
        </View>
      ))}
    </View>
  ) : undefined;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.background }}>
      <ModalSheet
        visible={isFocused && Boolean(profileMember)}
        onExited={() => {
          const targetId = profileReturnTarget.current;
          profileReturnTarget.current = null;
          if (Platform.OS !== "web" || typeof document === "undefined" || !targetId) return;
          requestAnimationFrame(() => {
            const trigger = document.getElementById(targetId);
            if (document.activeElement === document.body && trigger?.isConnected && !trigger.closest('[inert], [aria-hidden="true"]') && trigger.getClientRects().length) {
              trigger.focus({ preventScroll: true });
            }
          });
        }}
        onClose={() => requestAccessNavigation(() => { setProfileTab("overview"); router.setParams({ memberProfile: "" }); })}
        position="center"
        cardStyle={{ width: "100%", maxWidth: 1040, height: "92%", padding: 0, overflow: "hidden", backgroundColor: colors.background, borderRadius: radius.card }}
      >
      {profileMember ? <StaffProfilePage
        key={`${organizationId}:${profileMember.userId}`}
        organizationId={organizationId}
        userId={profileMember.userId}
        name={profileMember.displayName}
        role={roleLabel(profileMember.roleLevel)}
        organizationName={organizationName}
        email={profileMember.email}
        joinedAt={profileMember.createdAt}
        lastAccess={formatMemberLastAccess(profileMember.lastAccessAt)}
        classes={organizationClasses.filter(item => (classesByUser.get(profileMember.userId) ?? []).some(head => head.classId === item.id))}
        activity={recentActivity.filter(item => item.actorUserId === profileMember.userId).map((item, index) => ({ id: `${item.occurredAt}:${index}`, title: item.kind === "attendance" ? "Chamada registrada" : "Relatório registrado", detail: `${item.className} · ${item.unit}`, date: new Date(item.occurredAt).toLocaleString("pt-BR") }))}
        selectedTab={profileTab}
        onTabChange={(tab) => {
          setProfileTab(tab);
          if (tab === "access" && !accessReady) void openEdit(profileMember, "permissions");
        }}
        accessContent={accessContent}
        classesContent={assignedClassesContent}
        onManageClasses={() => void openEdit(profileMember, "classes")}
        manageClassesLabel="Gerenciar turmas"
        onBack={() => requestAccessNavigation(() => { setProfileTab("overview"); router.setParams({ memberProfile: "" }); })}
        ownProfile={profileMember.userId === session?.user.id}
        onEditProfile={profileMember.userId === session?.user.id ? () => requestAccessNavigation(() => { setProfileTab("overview"); accessNavigation.setParams({ memberProfile: "" } as never); router.push("/coord/profile?edit=personal&fromManagement=1"); }) : undefined}
        onEditPhoto={profileMember.userId === session?.user.id ? () => requestAccessNavigation(() => { setProfileTab("overview"); accessNavigation.setParams({ memberProfile: "" } as never); router.push("/coord/profile?edit=photo&fromManagement=1"); }) : undefined}
        onManageAccess={() => void openEdit(profileMember, "permissions")}
        onMessage={() => requestAccessNavigation(() => openMessage(profileMember))}
      /> : null}
      <FloatingSaveBar visible={Boolean(profileMember) && accessReady && isEditDirty} label="Salvar alterações" onPress={() => void submitEdit()} disabled={editSaveDisabled} loading={editBusy} loadingLabel="Salvando..." maxWidth={728} />
      </ModalSheet>
      <>
      <ScreenPageHeader
        title="Gestão"
        right={openAssistant && usesManagementAssistantButton(pathname, width) ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Abrir Assistente da Gestão" onPress={openAssistant}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 }}>
            <GoAtletaIcon name="chat" size={compactUiMetrics.iconSize} color={colors.muted} />
          </Pressable>
        ) : null}
        onBack={() => router.push("/coord/dashboard")}
        horizontalBleed={0}
        style={{ marginLeft: -pageHorizontalGutter, marginRight: -pageHorizontalGutter }}
        contentStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 0 }}
      />

      <UnderlineTabs
        value={workspaceTab}
        onChange={(value) => {
          setTabSelection({ request: tabRequestKey, value });
          pageScrollRef.current?.scrollTo({ y: 0, animated: false });
        }}
        accessibilityLabel="Áreas da Gestão"
        items={[
          { value: "team", label: "Equipe", id: "management-team-tab", panelId: "management-team-panel" },
          { value: "overview", label: "Visão geral", id: "management-overview-tab", panelId: "management-overview-panel" },
          { value: "institution", label: "Instituição", id: "management-institution-tab", panelId: "management-institution-panel" },
        ]}
        style={{ marginHorizontal: 4, marginTop: 4, marginBottom: 12 }}
      />
      <View role="tabpanel" nativeID={`management-${workspaceTab}-panel`} aria-labelledby={`management-${workspaceTab}-tab`} style={{ flex: 1, minHeight: 0 }}>
      <ScrollView
        ref={pageScrollRef}
        style={{ flex: 1, minHeight: 0, backgroundColor: colors.background }}
        contentContainerStyle={{ gap: 12, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <AppRefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.text}
            colors={[colors.text]}
          />
        }
      >
      <OrganizationProfilePanel key={JSON.stringify([session?.user.id, organizationId])} organizationId={organizationId} visible={workspaceTab === "institution"} splitLayout={supportsSplitLayout} />
      {workspaceTab === "overview" ? <View
        style={{
          borderBottomWidth: 1,
          borderColor: border,
          paddingHorizontal: 4,
          paddingTop: 8,
        }}
      >
        {summaryRows.map((row, rowIndex) => (
          <View key={row[0].label} style={{ flexDirection: "row", paddingVertical: 12, borderTopWidth: rowIndex ? 1 : 0, borderTopColor: border }}>
            {row.map(({ value, label, detail, section }, index) => {
              const copy = (
                <>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Text style={{ color: colors.text, fontSize: 20, lineHeight: 24, fontWeight: "600" }}>
                      {loading ? "…" : value}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight }}>
                      {label}
                    </Text>
                    {detail ? <Text style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, lineHeight: compactUiMetrics.metadataLineHeight }}>{detail}</Text> : null}
                  </View>
                </>
              );
              const metricStyle = { flex: 1, minWidth: 0, minHeight: 64, alignItems: "center" as const, flexDirection: "row" as const, paddingHorizontal: 12, gap: 7, borderLeftWidth: index ? 1 : 0, borderLeftColor: border };
              const accessibleLabel = `${label}: ${loading ? "carregando" : value}${detail ? `. ${detail}` : ""}`;
              return section ? (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir fila. ${accessibleLabel}`}
                  disabled={loading}
                  onPress={() => openSummaryModule(section)}
                  style={({ hovered, pressed }) => [metricStyle, { backgroundColor: hovered || pressed ? inner : "transparent" }]}
                >
                  {copy}
                  <GoAtletaIcon name="chevronRight" size={compactUiMetrics.secondaryIconSize} color={colors.muted} />
                </Pressable>
              ) : <View key={label} accessible accessibilityLabel={accessibleLabel} style={metricStyle}>{copy}</View>;
            })}
          </View>
        ))}
        <View style={{ borderTopWidth: 1, borderTopColor: border, paddingVertical: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Índice operacional: ${healthScore === null ? "indisponível" : `${healthScore}%`}`}
            accessibilityState={{ expanded: showHealthDetails }}
            aria-expanded={showHealthDetails}
            onPress={() => setShowHealthDetails((current) => !current)}
            style={({ hovered, pressed }) => ({ minHeight: compactUiMetrics.touchTarget, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 6, borderRadius: radius.internal, backgroundColor: hovered || pressed ? inner : "transparent" })}
          >
            <GoAtletaIcon name="reports" size={compactUiMetrics.iconSize} color={colors.muted} />
            <Text style={{ flex: 1, color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "700" }}>Índice operacional</Text>
            <Text style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "800" }}>{healthScore === null ? "…" : `${healthScore}%`}</Text>
            <GoAtletaIcon name={showHealthDetails ? "chevronUp" : "chevronDown"} size={14} color={colors.muted} />
          </Pressable>
          {showHealthDetails ? (
            <Text accessibilityLiveRegion="polite" style={{ paddingHorizontal: 6, paddingBottom: 8, color: colors.muted, fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight }}>
              A nota usa a consulta atual. Parte de 100 e perde 2 pontos por chamada pendente, 3 por relatório pendente, 4 por item com muitas tentativas de sincronização e 5 por falha de sincronização. O mínimo é 8.
            </Text>
          ) : null}
        </View>
      </View> : null}

      <View onLayout={event => { modulesOffset.current = event.nativeEvent.layout.y; }} style={{ flexDirection: supportsSplitLayout ? "row" : "column", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: supportsSplitLayout ? 1 : undefined, width: supportsSplitLayout ? undefined : "100%", minWidth: 0, gap: 8 }}>
          {workspaceTab === "team" ? <View
            style={{
              borderBottomWidth: 1,
              borderColor: border,
            }}
          >
                <View
                  style={{
                    paddingHorizontal: 4,
                    paddingBottom: 8,
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      flex: 1,
                      minWidth: compact ? 0 : 220,
                      borderRadius: radius.internal,
                      borderWidth: 1,
                      borderColor: border,
                      backgroundColor: colors.inputBg,
                      flexDirection: "row",
                      alignItems: "center",
                      paddingHorizontal: 14,
                      minHeight: 44,
                    }}
                  >
                    <TextInput
                      ref={peopleSearchRef}
                      accessibilityLabel="Buscar pessoas da equipe"
                      value={search}
                      onChangeText={setSearch}
                      placeholder="Buscar pessoas..."
                      placeholderTextColor={colors.placeholder}
                      style={{ color: colors.inputText, flex: 1, minHeight: 44, fontSize: 14, borderRadius: 0, paddingVertical: 8 }}
                    />
                    <GoAtletaIcon name="search" size={17} color={colors.muted} />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Convidar pessoa"
                    onPress={openInvite}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: radius.internal,
                      borderWidth: 1,
                      borderColor: border,
                      backgroundColor: colors.secondaryBg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <GoAtletaIcon name="addStudent" size={20} color={colors.text} />
                  </Pressable>
                </View>

                {!compact ? (
                  <View style={{ paddingHorizontal: 16, paddingVertical: 4, flexDirection: "row" }}>
                    {(
                      [
                        ["PESSOA", "name", 1.6],
                        ["FUNÇÃO", "role", 1],
                        ["TURMAS", "classes", 0.7],
                        ["CHAMADAS", "attendance", 0.7],
                        ["ÚLTIMO ACESSO", "lastAccess", 1.1],
                      ] as const
                    ).map(([label, key, flex]) => (
                      <Pressable
                        key={key}
                        accessibilityRole="button"
                        accessibilityLabel={`Ordenar por ${label}`}
                        suppressWebHoverFeedback
                        disableWebPressScale
                        onPress={() => selectPeopleSort(key)}
                        style={{
                          flex,
                          minHeight: 30,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Text
                          style={{
                            color: peopleSortKey === key ? colors.text : colors.muted,
                            fontSize: 10,
                            fontWeight: "700",
                          }}
                        >
                          {label}
                        </Text>
                        {peopleSortKey === key ? (
                          <Animated.View
                            style={{
                              opacity: peopleSortIndicator,
                              transform: [
                                {
                                  scale: peopleSortIndicator.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [0.78, 1],
                                  }),
                                },
                                {
                                  translateY: peopleSortIndicator.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [-3, 0],
                                  }),
                                },
                              ],
                            }}
                          >
                            <GoAtletaIcon name="swapVertical" size={13} color={colors.text} />
                          </Animated.View>
                        ) : (
                          <GoAtletaIcon name="swapVertical" size={13} color={colors.muted} />
                        )}
                      </Pressable>
                    ))}
                    <View style={{ width: 44 }} />
                  </View>
                ) : null}

                <View>
                  {!filteredMembers.length && !loading ? (
                    <ListEmptyState title={search.trim() ? "Nenhuma pessoa encontrada" : "Nenhuma pessoa na equipe"}
                      actionLabel={search.trim() ? "Limpar busca" : undefined}
                      onAction={search.trim() ? () => { setSearch(""); peopleSearchRef.current?.focus(); } : undefined} />
                  ) : null}
                  {filteredMembers.map((member) => {
                    const assigned = classesByUser.get(member.userId) ?? [];
                    const attendanceCount = assigned.filter((item) =>
                      attendanceByClass.has(item.classId)
                    ).length;
                    const selected = member.userId === selectedMember?.userId;
                    const displayLabel = getMemberDisplayLabel(member, session?.user.id);
                    return (
                      <View
                        key={member.userId}
                        style={{
                          marginHorizontal: 8,
                          borderBottomWidth: 1,
                          borderBottomColor: border,
                          paddingHorizontal: 0,
                          paddingVertical: compact ? 8 : 3,
                          minHeight: compact ? 60 : 50,
                          flexDirection: "row",
                          alignItems: "center",
                        }}
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Ver perfil de ${displayLabel}`}
                          nativeID={`management-person-${organizationId}-${member.userId}`}
                          onPress={() => {
                            profileReturnTarget.current = `management-person-${organizationId}-${member.userId}`;
                            setProfileTab("overview"); router.setParams({ memberProfile: member.userId });
                          }}
                          suppressWebHoverFeedback={selected}
                          disableWebPressScale
                          style={{
                            flex: 1,
                            minWidth: 0,
                            minHeight: 44,
                            paddingHorizontal: 8,
                            paddingVertical: 5,
                            marginRight: 4,
                            borderRadius: radius.internal,
                            borderWidth: 1,
                            borderColor: selected ? colors.successBorder : "transparent",
                            backgroundColor: selected ? colors.successBg : undefined,
                            flexDirection: "row",
                            alignItems: "center",
                          }}
                        >
                          <View
                            style={{
                              flex: compact ? 1 : 1.6,
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <View
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 16,
                                alignItems: "center",
                                justifyContent: "center",
                                backgroundColor: selected ? colors.primaryBg : inner,
                              }}
                            >
                              <Text
                                style={{
                                  color: selected ? colors.primaryText : colors.text,
                                  fontWeight: "800",
                                  fontSize: 11,
                                }}
                              >
                                {initials(member.displayName)}
                              </Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0, gap: compact ? 3 : 0 }}>
                              <Text
                                numberOfLines={1}
                                style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, fontWeight: "600" }}
                              >
                                {displayLabel}
                              </Text>
                              {compact ? (
                                <View
                                  style={{
                                    flexDirection: "row",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    columnGap: 6,
                                    rowGap: 2,
                                  }}
                                >
                                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                                    {roleLabel(member.roleLevel)}
                                  </Text>
                                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                                    {assigned.length
                                      ? `${assigned.length} ${assigned.length === 1 ? "turma" : "turmas"}`
                                      : "Sem turma"}
                                  </Text>
                                  {attendanceCount ? (
                                    <Text style={{ color: colors.warningText, fontSize: 11 }}>
                                      {attendanceCount} {attendanceCount === 1 ? "chamada" : "chamadas"}
                                    </Text>
                                  ) : null}
                                </View>
                              ) : null}
                            </View>
                          </View>
                          {!compact ? (
                            <>
                              <Text style={{ color: colors.text, flex: 1, fontSize: 12 }}>
                                {roleLabel(member.roleLevel)}
                              </Text>
                              <Text style={{ color: colors.text, flex: 0.7, fontSize: 12 }}>
                                {assigned.length ? `${assigned.length} ${assigned.length === 1 ? "turma" : "turmas"}` : "—"}
                              </Text>
                              <Text
                                style={{
                                  color: attendanceCount ? colors.warningText : colors.muted,
                                  flex: 0.7,
                                  fontSize: 12,
                                }}
                              >
                                {attendanceCount ? `${attendanceCount} ${attendanceCount === 1 ? "chamada" : "chamadas"}` : "—"}
                              </Text>
                              <View
                                style={{
                                  flex: 1.1,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                <GoAtletaIcon
                                  name="time"
                                  size={14}
                                  color={member.lastAccessAt ? colors.secondaryText : colors.muted}
                                />
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    color: member.lastAccessAt ? colors.text : colors.muted,
                                    fontSize: 12,
                                  }}
                                >
                                  {formatMemberLastAccess(member.lastAccessAt)}
                                </Text>
                              </View>
                            </>
                          ) : null}
                        </Pressable>
                        <MemberActionMenu
                          member={member}
                          viewportHeight={height}
                          onEdit={(value) => router.setParams({ memberProfile: value.userId })}
                          onMessage={openMessage}
                          onDeactivate={openDeactivateMember}
                        />
                      </View>
                    );
                  })}

                </View>
                <Text
                  style={{
                    color: colors.muted,
                    fontSize: 11,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                  }}
                >
                  {filteredMembers.length} {filteredMembers.length === 1 ? "pessoa" : "pessoas"}
                </Text>
          </View> : null}

          {workspaceTab === "overview" ? <>
          {moduleOrder.map((key, index) => {
            const expanded = requestedSection === key || Boolean(expandedModules[key]);
            const metadata = moduleMeta[key];
            return (
              <View
                key={key}
                ref={node => { sectionNodes.current[key] = node; }}
                onLayout={event => {
                  sectionOffsets.current[key] = event.nativeEvent.layout.y;
                  if (requestedSection === key) revealRequestedSection();
                }}
                style={{
                  borderBottomWidth: 1,
                  borderColor: border,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 4 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${metadata.label}: ${metadata.value}`}
                    accessibilityState={{ expanded }}
                    aria-expanded={expanded}
                    onPress={() => {
                      if (requestedSection === key) router.setParams({ assistantSection: undefined });
                      setExpandedModules((current) => ({ ...current, [key]: !expanded }));
                    }}
                    style={({ hovered, pressed }) => ({
                      flex: 1, minWidth: 0, minHeight: compactUiMetrics.touchTarget,
                      paddingHorizontal: 8, paddingVertical: 8, flexDirection: "row",
                      alignItems: "center", gap: 8, borderRadius: radius.internal,
                      backgroundColor: hovered || pressed ? inner : "transparent",
                    })}
                  >
                    <GoAtletaIcon name={moduleIcon[key]} size={compactUiMetrics.iconSize} color={colors.text} />
                    <Text style={{ color: colors.text, fontWeight: "700", flex: 1, minWidth: 0 }}>
                      {metadata.label}
                    </Text>
                    <Text style={{ color: colors.muted, fontWeight: "600", paddingHorizontal: 7 }}>
                      {metadata.value}
                    </Text>
                    <GoAtletaIcon name={expanded ? "chevronDown" : "chevronRight"} size={17} color={colors.muted} />
                  </Pressable>
                  {organizing ? (
                    <View style={{ flexDirection: "row" }}>
                      {([-1, 1] as const).map((direction) => {
                        const canMove = index + direction >= 0 && index + direction < moduleOrder.length;
                        return (
                          <Pressable
                            key={direction}
                            accessibilityRole="button"
                            accessibilityLabel={`Mover ${metadata.label} para ${direction === -1 ? "cima" : "baixo"}`}
                            accessibilityState={{ disabled: !canMove }}
                            onPress={() => { if (canMove) moveModule(key, direction); }}
                            style={({ hovered, pressed }) => ({
                              width: compactUiMetrics.touchTarget, minHeight: compactUiMetrics.touchTarget,
                              alignItems: "center", justifyContent: "center", borderRadius: radius.full,
                              opacity: canMove ? 1 : 0.4,
                              backgroundColor: canMove && (hovered || pressed) ? inner : "transparent",
                            })}
                          >
                            <GoAtletaIcon name={direction === -1 ? "arrowUp" : "chevronDown"} size={compactUiMetrics.iconSize} color={colors.text} />
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
                {expanded ? (
                  <View style={{ borderTopWidth: 1, borderTopColor: border }}>
                    {renderModuleContent(key)}
                  </View>
                ) : null}
              </View>
            );
          })}

          <View style={{ alignItems: "center", paddingTop: 12 }}>
            {organizing && lastMovedModule ? (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, paddingBottom: 4 }}>
                {moduleMeta[lastMovedModule].label} · posição {moduleOrder.indexOf(lastMovedModule) + 1} de {moduleOrder.length}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => { setLastMovedModule(null); setOrganizing((current) => !current); }}
              style={{
                borderRadius: radius.internal,
                paddingHorizontal: 18,
                paddingVertical: 9,
                minHeight: compactUiMetrics.touchTarget,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <GoAtletaIcon name="options" size={17} color={colors.text} />
              <Text style={{ color: colors.text, fontWeight: "700" }}>
                {organizing ? "Concluir organização" : "Organizar painel"}
              </Text>
            </Pressable>
          </View>
          </> : null}
        </View>

        {workspaceTab === "team" && selectedMember ? <View
          style={{
            width: supportsSplitLayout ? 360 : "100%",
            minHeight: supportsSplitLayout && !selectedMember ? 320 : undefined,
            display: !supportsSplitLayout && !selectedMember ? "none" : "flex",
            minWidth: 0,
            borderLeftWidth: supportsSplitLayout ? 1 : 0,
            borderColor: border,
            padding: 12,
            gap: 12,
          }}
        >
          {selectedMember ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: colors.primaryBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: colors.primaryText, fontSize: 14, fontWeight: "700" }}>
                    {initials(selectedMember.displayName)}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>
                    {getMemberDisplayLabel(selectedMember, session?.user.id)}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {formatMemberLastAccess(selectedMember.lastAccessAt)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ver perfil de ${selectedMember.displayName}`}
                  onPress={() => router.setParams({ memberProfile: selectedMember.userId })}
                  style={{
                    minHeight: 44,
                    borderRadius: radius.internal,
                    borderWidth: 1,
                    borderColor: border,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 7,
                  }}
                >
                  <GoAtletaIcon name="edit" size={15} color={colors.text} />
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 11 }}>
                    Perfil
                  </Text>
                </Pressable>
              </View>

              <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 12, gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ color: colors.muted, width: 80, fontSize: 12 }}>Função</Text>
                  <Text style={{ color: colors.text, fontSize: 14 }}>{roleLabel(selectedMember.roleLevel)}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ color: colors.muted, width: 80, fontSize: 12 }}>Turmas</Text>
                  <View style={{ flex: 1 }}>
                    <OverflowSummary labels={selectedClasses.map((item) => item.className)} />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ver todas as turmas de ${selectedMember.displayName}`}
                    onPress={() => void openEdit(selectedMember, "classes")}
                  >
                    <Text style={{ color: colors.infoText, fontSize: 12 }}>Ver todas</Text>
                  </Pressable>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ color: colors.muted, width: 80, fontSize: 12 }}>Permissões</Text>
                  <View style={{ flex: 1 }}>
                    {selectedPermissionsLoading ? (
                      <Text style={{ color: colors.muted, fontSize: 12 }}>
                        Carregando permissões...
                      </Text>
                    ) : (
                      <OverflowSummary
                        labels={MEMBER_PERMISSION_OPTIONS.filter((option) =>
                          selectedPermissionKeys.includes(option.key)
                        ).map((option) => option.label)}
                        icon="shield"
                        limit={3}
                      />
                    )}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ver todas as permissões de ${selectedMember.displayName}`}
                    onPress={() => void openEdit(selectedMember, "permissions")}
                  >
                    <Text style={{ color: colors.infoText, fontSize: 12 }}>Ver todas</Text>
                  </Pressable>
                </View>
              </View>

              <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 12, gap: 8 }}>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: "700" }}>
                  Chamadas para cobrar {selectedAttendance.length}
                </Text>
                {selectedAttendance.length ? (
                  <View
                    style={{
                      borderRadius: radius.internal,
                      borderWidth: 1,
                      borderColor: border,
                      backgroundColor: inner,
                      padding: 13,
                      flexDirection: compact ? "column" : "row",
                      alignItems: compact ? "stretch" : "center",
                      gap: 12,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: "800" }}>
                        {selectedAttendance[0].className}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
                        {selectedAttendance[0].unit}
                      </Text>
                      <Text style={{ color: colors.warningText, fontSize: 12, marginTop: 6 }}>
                        1 chamada pendente
                      </Text>
                    </View>
                    <View style={{ width: compact ? "100%" : 155, gap: 7 }}>
                      <Pressable
                        disabled={notifySending}
                        onPress={() => onNotifyAttendance(selectedAttendance[0], selectedMember)}
                        style={{
                          borderRadius: radius.internal,
                          backgroundColor: colors.primaryBg,
                          paddingVertical: 10,
                          alignItems: "center",
                          opacity: notifySending ? 0.65 : 1,
                        }}
                      >
                        <Text style={{ color: colors.primaryText, fontWeight: "800" }}>
                          {notifySending ? "Enviando..." : "Cobrar chamada"}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => onOpenAttendance(selectedAttendance[0])}
                        style={{
                          borderRadius: radius.internal,
                          borderWidth: 1,
                          borderColor: border,
                          paddingVertical: 9,
                          alignItems: "center",
                        }}
                      >
                        <Text style={{ color: colors.text, fontWeight: "700" }}>Abrir chamada</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    Nenhuma chamada pendente para esta pessoa.
                  </Text>
                )}
              </View>

              <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 12, gap: 8 }}>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: "700" }}>Comunicação</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Text style={{ color: colors.muted, fontSize: 12, flex: 1 }}>
                    Gere e copie uma mensagem para enviar no WhatsApp.
                  </Text>
                  <Pressable
                    onPress={() => openMessage(selectedMember)}
                    style={{
                      borderRadius: radius.internal,
                      borderWidth: 1,
                      borderColor: border,
                      paddingHorizontal: 15,
                      paddingVertical: 9,
                    }}
                  >
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
                      Gerar mensagem
                    </Text>
                  </Pressable>
                </View>
              </View>
            </>
          ) : null}
        </View> : null}
      </View>
      </ScrollView>
      </View>
      </>

      <ModalSheet
        visible={modalMode === "invite"}
        dialogLabel="Convidar pessoa"
        onClose={requestCloseInviteModal}
        position="center"
        cardStyle={{
          width: compact ? "100%" : 650,
          maxWidth: "100%",
          maxHeight: "88%",
          padding: 0,
          overflow: "hidden",
        }}
      >
        <View style={{ padding: 18, borderBottomWidth: 1, borderBottomColor: border, flexDirection: "row" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: "800" }}>Convidar pessoa</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>
              Defina o acesso inicial. Turmas específicas podem ser atribuídas após o aceite.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar convite"
            onPress={requestCloseInviteModal}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <GoAtletaIcon name="close" size={22} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 18, gap: 16 }}>
          <View style={{ flexDirection: compact ? "column" : "row", gap: 18 }}>
            <View style={{ flex: 1, gap: 14 }}>
              {inviteRole !== "student" ? (
                <Animated.View
                  style={{ gap: 7, transform: [{ translateX: inviteEmailShakeAnim }] }}
                >
                  <View style={{ gap: 2 }}>
                    <Text style={{ color: colors.text, fontWeight: "700" }}>E-mail</Text>
                    <Text style={{ color: colors.muted, fontSize: 11 }}>
                      Obrigatório somente para enviar o convite por e-mail.
                    </Text>
                  </View>
                  {inviteEmailError ? (
                    <View accessibilityRole="alert" style={{ position: "relative" }}>
                      <View
                        style={{
                          alignSelf: "flex-start",
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          borderRadius: 8,
                          backgroundColor: colors.dangerSolidBg,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                        }}
                      >
                        <GoAtletaIcon
                          name="warningCircle"
                          size={14}
                          color={colors.dangerSolidText}
                        />
                        <Text
                          style={{
                            color: colors.dangerSolidText,
                            fontSize: 12,
                            fontWeight: "700",
                          }}
                        >
                          {inviteEmailError === "missing"
                            ? "Digite o e-mail para enviar o convite"
                            : "Digite um e-mail válido"}
                        </Text>
                      </View>
                      <View
                        style={{
                          width: 0,
                          height: 0,
                          marginLeft: 16,
                          borderLeftWidth: 6,
                          borderRightWidth: 6,
                          borderTopWidth: 6,
                          borderLeftColor: "transparent",
                          borderRightColor: "transparent",
                          borderTopColor: colors.dangerSolidBg,
                        }}
                      />
                    </View>
                  ) : null}
                  <TextInput
                    ref={inviteEmailInputRef}
                    value={inviteEmail}
                    onChangeText={(value) => {
                      setInviteEmail(value);
                      if (inviteEmailError) setInviteEmailError(null);
                      clearInviteOutcome();
                    }}
                    accessibilityLabel="E-mail do convite"
                    accessibilityHint={
                      inviteEmailError
                        ? "Campo obrigatório apenas para enviar o convite por e-mail."
                        : "Opcional para o link do WhatsApp."
                    }
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder="nome@exemplo.com"
                    placeholderTextColor={colors.placeholder}
                    style={{
                      borderRadius: radius.internal,
                      borderWidth: inviteEmailError ? 2 : 1,
                      borderColor: inviteEmailError ? colors.dangerSolidBg : border,
                      backgroundColor: mode === "dark" ? "#121c30" : colors.inputBg,
                      color: colors.inputText,
                      minHeight: compactUiMetrics.modalFieldHeight,
                      fontSize: 13,
                      paddingHorizontal: 10,
                      paddingVertical: 0,
                    }}
                  />
                </Animated.View>
              ) : null}
              <View style={{ gap: 7 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Função</Text>
                <DropdownButton
                  value={inviteRole}
                  onChange={(value) => {
                    setInviteRole(value);
                    clearInviteOutcome();
                  }}
                  compact
                  options={[
                    { value: "professor", label: "Professor" },
                    { value: "intern", label: "Estagiário" },
                    { value: "moderator", label: "Coordenação" },
                    { value: "student", label: "Aluno" },
                  ]}
                />
              </View>
              <View style={{ gap: 7 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>Turmas</Text>
                <View
                  style={{
                    borderRadius: radius.internal,
                    borderWidth: 1,
                    borderColor: border,
                    backgroundColor: inner,
                    padding: 12,
                  }}
                >
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {inviteRole === "student"
                      ? "O convite de aluno precisa ser vinculado a um aluno já cadastrado."
                      : "As turmas serão atribuídas depois que a pessoa aceitar o convite."}
                  </Text>
                </View>
              </View>
            </View>
            <View
              style={{
                flex: 1,
                borderLeftWidth: compact ? 0 : 1,
                borderTopWidth: compact ? 1 : 0,
                borderColor: border,
                paddingLeft: compact ? 0 : 18,
                paddingTop: compact ? 16 : 0,
                gap: 14,
              }}
            >
              <Text style={{ color: colors.text, fontWeight: "800" }}>Acesso que será concedido</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <GoAtletaIcon name="circle" size={8} color={colors.successText} />
                <Text style={{ color: colors.text }}>
                  {inviteRole === "moderator"
                    ? "Coordenação"
                    : inviteRole === "intern"
                      ? "Estagiário"
                      : inviteRole === "student"
                        ? "Aluno"
                        : "Professor"}
                </Text>
              </View>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {inviteRole === "moderator"
                  ? "Acesso administrativo completo à organização."
                  : inviteRole === "student"
                    ? "Selecione o aluno cadastrado para gerar um convite vinculado à matrícula correta."
                    : "Escolha abaixo exatamente quais áreas ficarão disponíveis após o aceite."}
              </Text>
              {inviteRole === "student" ? (
                <Pressable
                  onPress={() => {
                    closeInviteModal();
                    router.push("/coord/students" as never);
                  }}
                  style={{
                    borderRadius: radius.internal,
                    borderWidth: 1,
                    borderColor: border,
                    padding: 12,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: colors.text, fontWeight: "800" }}>
                    Selecionar aluno cadastrado
                  </Text>
                </Pressable>
              ) : inviteRole === "moderator" ? (
                <OverflowSummary
                  labels={MEMBER_PERMISSION_OPTIONS.map((option) => option.label)}
                  icon="shield"
                  limit={3}
                />
              ) : (
                <ScrollView
                  style={{
                    maxHeight: 250,
                    borderWidth: 1,
                    borderColor: border,
                    borderRadius: radius.internal,
                  }}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator
                >
                  {MEMBER_PERMISSION_OPTIONS.filter((option) => option.key !== "org_members").map(
                    (option) => {
                      const checked = invitePermissionKeys.includes(option.key);
                      return (
                        <Pressable
                          key={option.key}
                          onPress={() => {
                            clearInviteOutcome();
                            setInvitePermissionKeys((current) =>
                              checked
                                ? current.filter((key) => key !== option.key)
                                : [...current, option.key]
                            );
                          }}
                          style={{
                            padding: 10,
                            borderBottomWidth: 1,
                            borderBottomColor: border,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 9,
                          }}
                        >
                          <GoAtletaIcon
                            name={checked ? "checkbox" : "square"}
                            size={18}
                            color={checked ? colors.successText : colors.muted}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: colors.text, fontWeight: "700" }}>
                              {option.label}
                            </Text>
                            <Text style={{ color: colors.muted, fontSize: 11 }}>
                              {option.description}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    }
                  )}
                </ScrollView>
              )}
            </View>
          </View>
        </ScrollView>
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: border,
          }}
        >
          {inviteNotice ? (
            <View
              accessibilityRole="alert"
              style={{
                paddingHorizontal: 16,
                paddingVertical: 11,
                backgroundColor: inviteNoticePalette.background,
                borderBottomWidth: 1,
                borderBottomColor: inviteNoticePalette.border,
                gap: 3,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <GoAtletaIcon
                  name={inviteNotice.tone === "error" ? "warningCircle" : "checkmarkCircle"}
                  size={17}
                  color={inviteNoticePalette.text}
                />
                <Text style={{ color: inviteNoticePalette.text, fontWeight: "800" }}>
                  {inviteNotice.title}
                </Text>
              </View>
              <Text style={{ color: inviteNoticePalette.text, fontSize: 12 }}>
                {inviteNotice.message}
              </Text>
              {inviteResult ? (
                <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 11 }}>
                  {inviteResult}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View
            style={{
              padding: 16,
              flexDirection: compact ? "column-reverse" : "row",
              justifyContent: "flex-end",
              gap: 10,
            }}
          >
            {inviteRole !== "student" ? (
              <Pressable
                disabled={inviteBusyChannel !== null}
                onPress={() => void submitInvite("link")}
                style={{
                  borderRadius: radius.internal,
                  borderWidth: 1,
                  borderColor: border,
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  opacity: inviteBusyChannel !== null ? 0.55 : 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <GoAtletaIcon name="whatsapp" size={17} color={colors.text} />
                <Text style={{ color: colors.text, fontWeight: "800" }}>
                  {inviteBusyChannel === "link"
                    ? inviteResult && inviteResultChannel === "link"
                      ? "Copiando..."
                      : "Gerando link..."
                    : inviteResult && inviteResultChannel === "link"
                      ? "Copiar para WhatsApp"
                      : "Gerar link para WhatsApp"}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={inviteBusyChannel !== null}
              onPress={() => void submitInvite("email")}
              style={{
                borderRadius: radius.internal,
                backgroundColor: colors.primaryBg,
                paddingHorizontal: 20,
                paddingVertical: 10,
                opacity: inviteBusyChannel !== null ? 0.65 : 1,
                alignItems: "center",
              }}
            >
              <Text style={{ color: colors.primaryText, fontWeight: "800" }}>
                {inviteBusyChannel === "email"
                  ? "Enviando..."
                  : inviteRole === "student"
                    ? "Selecionar aluno"
                    : "Enviar convite por e-mail"}
              </Text>
            </Pressable>
          </View>
        </View>
      </ModalSheet>

      <ConfirmCloseOverlay
        visible={showInviteCloseConfirm}
        title="Sair sem salvar?"
        message="Você tem alterações não salvas."
        confirmLabel="Sair sem salvar"
        cancelLabel="Continuar editando"
        onConfirm={closeInviteModal}
        onCancel={() => setShowInviteCloseConfirm(false)}
      />



      <ConfirmCloseOverlay
        visible={showEditCloseConfirm}
        title="Sair sem salvar?"
        message="As alterações feitas serão perdidas."
        confirmLabel="Sair sem salvar"
        cancelLabel="Continuar editando"
        onConfirm={() => { const navigate = pendingAccessNavigation.current; pendingAccessNavigation.current = null; closeEditModal(); navigate?.(); }}
        onCancel={() => { pendingAccessNavigation.current = null; setShowEditCloseConfirm(false); }}
      />

      <ModalSheet
        visible={Boolean(deactivateMember)}
        onClose={closeDeactivateMember}
        position="center"
        overlayZIndex={30000}
        backdropOpacity={0.7}
        cardStyle={{
          width: compact ? "100%" : 440,
          maxWidth: "100%",
          padding: 18,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800" }}>
              {deactivateIssue?.blocking
                ? "Acesso não pode ser desativado"
                : `Desativar acesso de ${deactivateMember?.displayName.split(" ")[0]}?`}
            </Text>
            <Text style={{ color: colors.muted, lineHeight: 20 }}>
              {deactivateIssue?.message ??
                `A pessoa perderá o acesso a ${organizationName} e às turmas atribuídas.`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar aviso de desativação"
            disabled={deactivateBusy}
            onPress={closeDeactivateMember}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <GoAtletaIcon name="close" size={21} color={colors.text} />
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10 }}>
          {deactivateIssue?.blocking ? (
            <Pressable
              onPress={closeDeactivateMember}
              style={{
                borderRadius: radius.internal,
                backgroundColor: colors.secondaryBg,
                paddingHorizontal: 18,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: colors.secondaryText, fontWeight: "800" }}>Entendi</Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                disabled={deactivateBusy}
                onPress={closeDeactivateMember}
                style={{
                  borderRadius: radius.internal,
                  backgroundColor: colors.secondaryBg,
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  opacity: deactivateBusy ? 0.55 : 1,
                }}
              >
                <Text style={{ color: colors.secondaryText, fontWeight: "800" }}>
                  Manter acesso
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: deactivateBusy }}
                disabled={deactivateBusy}
                onPress={() => void submitDeactivateMember()}
                style={{
                  borderRadius: radius.internal,
                  backgroundColor: colors.dangerSolidBg,
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  opacity: deactivateBusy ? 0.55 : 1,
                }}
              >
                <Text style={{ color: colors.dangerSolidText, fontWeight: "800" }}>
                  {deactivateBusy ? "Desativando..." : "Desativar"}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </ModalSheet>

      <ModalSheet
        visible={modalMode === "message" && Boolean(modalMember)}
        onClose={() => setModalMode(null)}
        position="center"
        cardStyle={{ width: compact ? "100%" : 520, maxWidth: "100%", padding: 18, gap: 16 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: "800", flex: 1 }}>
            Mensagem para {modalMember?.displayName.split(" ")[0]}
          </Text>
          <Pressable onPress={() => setModalMode(null)}>
            <GoAtletaIcon name="close" size={22} color={colors.text} />
          </Pressable>
        </View>
        <View
          style={{
            borderRadius: radius.internal,
            borderWidth: 1,
            borderColor: border,
            backgroundColor: inner,
            padding: 14,
          }}
        >
          <Text style={{ color: colors.text, lineHeight: 21 }}>{messageText}</Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10 }}>
          <Pressable
            onPress={() => setModalMode(null)}
            style={{
              borderRadius: radius.internal,
              borderWidth: 1,
              borderColor: border,
              paddingHorizontal: 18,
              paddingVertical: 10,
            }}
          >
            <Text style={{ color: colors.text, fontWeight: "700" }}>Fechar</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void Clipboard.setStringAsync(messageText);
              Alert.alert("Mensagem copiada", "Agora você pode enviar pelo WhatsApp.");
            }}
            style={{
              borderRadius: radius.internal,
              backgroundColor: colors.primaryBg,
              paddingHorizontal: 18,
              paddingVertical: 10,
              flexDirection: "row",
              gap: 8,
            }}
          >
            <GoAtletaIcon name="copy" size={16} color={colors.primaryText} />
            <Text style={{ color: colors.primaryText, fontWeight: "800" }}>Copiar mensagem</Text>
          </Pressable>
        </View>
      </ModalSheet>
    </View>
  );
}
