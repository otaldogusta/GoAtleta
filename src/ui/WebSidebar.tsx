import { useNavigationContainerRef, usePathname, useRootNavigationState, useRouter } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import { ScrollView } from "./KeyboardAwareFields";
import { OperationalText as Text } from "./OperationalText";

import { useAuth } from "../auth/auth";
import { usePlatformAdminAccess } from "../auth/use-platform-admin-access";
import { canUseProfilePreview } from "../dev/profile-preview-access";
import { useRole, type UserRole } from "../auth/role";
import {
  getTrainerPermissionKey,
  hasOrganizationAdminAccess,
  isTrainerPathAllowed,
} from "../auth/route-permissions";
import { ROLE_TABS, type AppRole } from "../components/navigation/tab-config";
import { navigateToPrimaryRoute, replaceWorkspaceRoute } from "../navigation/primary-route-navigation";
import { requestPendingEditsNavigation } from "../navigation/pending-edits-navigation";
import { getScopedProfilePath } from "../navigation/profile-routes";
import { formatUnreadNotificationBadge } from "../notifications/unread-notification-count";
import { resolveNotificationOrganizationId } from "../notifications/notification-organization";
import {
  PROFILE_NAME_FALLBACK,
  resolveProfileDisplayName,
} from "../core/profile-name";
import { useUnreadNotificationCount } from "../notifications/useUnreadNotificationCount";
import { useOptionalOrganization } from "../providers/organization-context";
import { brandPalette, compactUiMetrics, radius, shadow } from "../theme/tokens";
import { Pressable } from "./Pressable";
import { GoAtletaBrandMark, GoAtletaBrandWordmark } from "./GoAtletaBrand";
import { GoAtletaIcon, type GoAtletaIconName } from "./icon-registry";
import {
  resolveVisibleProfileSwitchIds,
  type ProfileSwitchId,
} from "./profile-switch-options";
import { useAppTheme } from "./app-theme";
import { webShellTokens } from "./web-shell-tokens";
import { orderWebSidebarItems } from "./web-sidebar-navigation";

type WebSidebarProps = {
  role: AppRole;
  showCompact: boolean;
  canExpand: boolean;
  canPersistExpansion: boolean;
};

type SidebarItem = {
  key: string;
  label: string;
  href: string;
  icon: GoAtletaIconName;
  badge?: string;
};

const SIDEBAR_COMPACT_WIDTH = 88;
const SIDEBAR_EXPANDED_WIDTH = 292;
const SIDEBAR_FINANCE_WIDTH = 220;
const SIDEBAR_EXPANSION_DISTANCE =
  SIDEBAR_EXPANDED_WIDTH - SIDEBAR_COMPACT_WIDTH;
const SIDEBAR_EXPANDED_STORAGE_KEY = "goatleta:web-sidebar-expanded-v2";
const SIDEBAR_PANEL_ID = "goatleta-sidebar-expanded";
const SIDEBAR_EXPAND_ID = "goatleta-sidebar-expand";
const SIDEBAR_COLLAPSE_ID = "goatleta-sidebar-collapse";
const PROFILE_MENU_WIDTH = 248;
const PROFILE_SWITCHER_WIDTH = 208;
const profileFeedback = (state: { pressed: boolean }) =>
  state.pressed || Boolean((state as { hovered?: boolean }).hovered);

const roleSubtitle: Record<AppRole, string> = {
  prof: "Painel do professor",
  coord: "Painel operacional",
  student: "Minha rotina",
  family: "Portal da família",
};

const roleProfileLabel: Record<AppRole, string> = {
  prof: "Professor",
  coord: "Coordenação",
  student: "Aluno",
  family: "Responsável",
};

const rolePreview: Record<AppRole, ProfileSwitchId> = {
  prof: "professor",
  coord: "admin",
  student: "student",
  family: "family",
};

const previewRoutes: Record<ProfileSwitchId, string> = {
  professor: "/prof/home",
  admin: "/coord/dashboard",
  student: "/student/home",
  family: "/family/home",
};

const profileSwitchOptions: readonly {
  id: ProfileSwitchId;
  label: string;
  subtitle: string;
  icon: GoAtletaIconName;
}[] = [
  {
    id: "professor",
    label: "Professor",
    subtitle: "Painel do professor",
    icon: "professor",
  },
  {
    id: "admin",
    label: "Coordenação",
    subtitle: "Painel operacional",
    icon: "coordination",
  },
  {
    id: "student",
    label: "Aluno",
    subtitle: "Rotina do atleta",
    icon: "student",
  },
  {
    id: "family",
    label: "Família",
    subtitle: "Acompanhar atletas",
    icon: "family",
  },
];

const getDisplayName = (session: ReturnType<typeof useAuth>["session"]) => {
  const user = session?.user as
    { email?: string; user_metadata?: Record<string, unknown> } | undefined;
  const metadataName =
    user?.user_metadata?.full_name ?? user?.user_metadata?.name;
  return resolveProfileDisplayName({
    displayName: metadataName,
    email: user?.email,
    fallback: PROFILE_NAME_FALLBACK,
  });
};

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "P"
  );
};

function BrandMark({
  size = 46,
  decorative = false,
}: {
  size?: number;
  decorative?: boolean;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <GoAtletaBrandMark size={size - 2} tone="light" decorative={decorative} />
    </View>
  );
}

function BrandWordmark({
  role,
  fill = true,
  subtitle,
}: {
  role: AppRole;
  fill?: boolean;
  subtitle?: string;
}) {
  return (
    <View style={{ flex: fill ? 1 : undefined, minWidth: 0, gap: 2 }}>
      <GoAtletaBrandWordmark height={18} tone="light" />
      <Text
        style={{
          color: "rgba(255,255,255,0.56)",
          fontSize: 11,
          fontWeight: "600",
          lineHeight: 14,
        }}
        numberOfLines={1}
      >
        {subtitle ?? roleSubtitle[role]}
      </Text>
    </View>
  );
}

function SidebarToggleButton({
  expanded,
  onPress,
  revealed,
  reduceMotion,
  edgeOffset = 0,
  edgeDuration = 220,
}: {
  expanded: boolean;
  onPress: () => void;
  revealed: boolean;
  reduceMotion: boolean;
  edgeOffset?: number;
  edgeDuration?: number;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const highlighted = hovered || focused;
  const visible = revealed || focused;

  return (
    <Pressable
      nativeID={expanded ? SIDEBAR_COLLAPSE_ID : SIDEBAR_EXPAND_ID}
      accessibilityRole="button"
      accessibilityLabel={expanded ? "Recolher menu" : "Expandir menu"}
      accessibilityState={{ expanded }}
      {...{ "aria-controls": SIDEBAR_PANEL_ID }}
      suppressWebHoverFeedback
      disableWebPressScale
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) =>
        ({
          position: "absolute",
          top: 18,
          right: -22,
          height: 44,
          width: 44,
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1120,
          opacity: pressed ? 0.82 : visible ? 1 : 0,
          pointerEvents: visible ? "auto" : "none",
          transform: `translateX(${edgeOffset + (visible ? 0 : -14)}px)`,
          transition: reduceMotion
            ? "none"
            : `opacity 150ms ease, transform ${edgeDuration}ms cubic-bezier(0.16, 1, 0.3, 1)`,
        }) as any
      }
    >
      <View
        style={
          {
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: highlighted
              ? "rgba(255,255,255,0.16)"
              : webShellTokens.sidebar,
            borderWidth: focused ? 2 : 1,
            borderColor: focused
              ? webShellTokens.primaryLight
              : "rgba(255,255,255,0.16)",
            boxShadow: "0 6px 18px rgba(2,6,23,0.28)",
            transition: "background-color 140ms ease, border-color 140ms ease",
          } as any
        }
      >
        <GoAtletaIcon
          name={expanded ? "chevronBack" : "chevronForward"}
          size={14}
          color={highlighted ? brandPalette.white : "rgba(255,255,255,0.72)"}
        />
      </View>
    </Pressable>
  );
}

export function WebSidebar({
  role,
  showCompact,
  canExpand,
  canPersistExpansion,
}: WebSidebarProps) {
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();
  const navigationRef = useNavigationContainerRef();
  const currentNavigationState = useCallback(() => navigationRef.current?.getRootState() ?? rootNavigationState, [navigationRef, rootNavigationState]);
  const pathname = usePathname();
  const { width: viewportWidth } = useWindowDimensions();
  const isPlatformWorkspace =
    role === "coord" && pathname.startsWith("/platform");
  const { mode, colors } = useAppTheme();
  const { session, signOut } = useAuth();
  const canAccessPlatform = usePlatformAdminAccess();
  const isPlatformOnlyAccount =
    canAccessPlatform && session?.user?.app_metadata?.platform_only === true;
  const {
    availableRoles,
    student,
    selectedFamilyStudent,
    refresh: refreshRole,
    setActiveRole,
  } = useRole();
  const organizationContext = useOptionalOrganization();
  const { unreadCount: unreadNotificationCount } = useUnreadNotificationCount(
    resolveNotificationOrganizationId({
      activeOrganizationId: organizationContext?.activeOrganization?.id,
      studentOrganizationId:
        role === "family"
          ? selectedFamilyStudent?.organizationId
          : student?.organizationId,
      inboxScope: role === "family" ? "student" : role,
    }),
    true,
    role === "family" ? "student" : role,
  );
  const unreadNotificationBadge = formatUnreadNotificationBadge(
    unreadNotificationCount,
  );
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileSwitcherOpen, setProfileSwitcherOpen] = useState(false);
  const [profileSwitcherTop, setProfileSwitcherTop] = useState(12);
  const isFinanceWorkspace =
    showCompact && pathname.startsWith("/coord/finance");
  const [sidebarExpandedPreference, setSidebarExpandedState] = useState<
    boolean | null
  >(() => {
    if (!canPersistExpansion || typeof window === "undefined") return null;
    const stored = window.localStorage.getItem(SIDEBAR_EXPANDED_STORAGE_KEY);
    if (stored === "expanded") return true;
    if (stored === "compact") return false;
    return null;
  });
  const [supportsHoverPointer, setSupportsHoverPointer] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [hoveredCompactItemKey, setHoveredCompactItemKey] = useState<
    string | null
  >(null);
  const [compactTooltip, setCompactTooltip] = useState<{
    key: string;
    label: string;
    top: number;
  } | null>(null);
  const profileMenuRootRef = useRef<View | null>(null);
  const profileSwitcherTriggerRef = useRef<View | null>(null);
  const sidebarOpener = useRef<HTMLElement | null>(null);
  const focusToggle = useRef(false);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return;

    const hoverQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncInteractionPreferences = () => {
      setSupportsHoverPointer(hoverQuery.matches);
      setPrefersReducedMotion(motionQuery.matches);
    };

    syncInteractionPreferences();
    hoverQuery.addEventListener("change", syncInteractionPreferences);
    motionQuery.addEventListener("change", syncInteractionPreferences);

    return () => {
      hoverQuery.removeEventListener("change", syncInteractionPreferences);
      motionQuery.removeEventListener("change", syncInteractionPreferences);
    };
  }, []);

  const sidebarExpanded =
    sidebarExpandedPreference ?? (canPersistExpansion && isFinanceWorkspace);
  const expanded = sidebarExpanded && (canExpand || !showCompact);
  const activeExpandedWidth = isFinanceWorkspace
    ? SIDEBAR_FINANCE_WIDTH
    : SIDEBAR_EXPANDED_WIDTH;
  const profileSwitcherWidth = Math.max(0, Math.min(PROFILE_SWITCHER_WIDTH, viewportWidth - 24));
  const profileSwitcherLeft = (placement: "compact" | "expanded") => {
    // The expanded panel starts at viewport 0; the compact profile popup starts at 14.
    const containerLeft = placement === "expanded" ? 0 : 14;
    const preferredLeft = placement === "expanded" ? activeExpandedWidth - 12 : PROFILE_MENU_WIDTH - 2;
    return Math.max(
      12 - containerLeft,
      Math.min(preferredLeft, viewportWidth - containerLeft - profileSwitcherWidth - 12),
    );
  };
  const revealSidebarToggle = !supportsHoverPointer || sidebarHovered;
  const sidebarRevealEvents = {
    onMouseEnter: () => setSidebarHovered(true),
    onMouseLeave: () => setSidebarHovered(false),
  } as any;
  const sidebarBackgroundColor =
    mode === "dark" ? colors.background : webShellTokens.sidebar;
  const professorName = getDisplayName(session);
  const professorInitials = getInitials(professorName);
  const setDevProfilePreview = organizationContext?.setDevProfilePreview;
  const memberPermissions = organizationContext?.memberPermissions ?? {};
  const permissionsLoading = organizationContext?.permissionsLoading ?? true;
  const isOrgAdmin = hasOrganizationAdminAccess(
    organizationContext?.activeOrganizationId,
    organizationContext?.organizations ?? [],
  );
  const hasTrainerRole = availableRoles.includes("trainer");
  const hasStudentRole = availableRoles.includes("student");
  const hasFamilyRole = availableRoles.includes("family");
  const hasHybridAccount = availableRoles.length > 1;
  const canUseDevPreview =
    canUseProfilePreview(session?.user?.email) && Boolean(setDevProfilePreview);
  const visibleProfileSwitchIds = resolveVisibleProfileSwitchIds({
    hasHybridAccount,
    isOrgAdmin,
    canUseDevPreview,
    hasTrainerRole,
    hasStudentRole,
    hasFamilyRole,
  });
  const canSwitchProfile =
    !isPlatformOnlyAccount && visibleProfileSwitchIds.length > 1;
  const selectedPreview = rolePreview[role];
  const profilePath = getScopedProfilePath(pathname || "/");
  const isProfileMenuOpen = profileMenuOpen;
  const isProfileSwitcherOpen = isProfileMenuOpen && profileSwitcherOpen;
  const closeProfileMenu = useCallback(() => {
    setProfileSwitcherOpen(false);
    setProfileMenuOpen(false);
  }, []);

  const navigateTo = useCallback(
    (href: string) => {
      if (href === pathname) {
        if (
          typeof window !== "undefined" &&
          (href === "/prof/students" || href === "/coord/students")
        ) {
          window.dispatchEvent(new Event("goatleta:open-students-list"));
        }
        return;
      }
      closeProfileMenu();
      navigateToPrimaryRoute({ router, href: href as never, navigationState: currentNavigationState });
    },
    [pathname, router, closeProfileMenu, currentNavigationState],
  );

  const setSidebarExpanded = useCallback(
    (nextExpanded: boolean) => {
      setSidebarExpandedState(nextExpanded);
      closeProfileMenu();
      if (!canPersistExpansion || typeof window === "undefined") return;
      window.localStorage.setItem(
        SIDEBAR_EXPANDED_STORAGE_KEY,
        nextExpanded ? "expanded" : "compact",
      );
    },
    [canPersistExpansion, closeProfileMenu],
  );

  const toggleSidebar = useCallback((nextExpanded: boolean) => {
    if (nextExpanded && typeof document !== "undefined") {
      const active = document.activeElement;
      sidebarOpener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    focusToggle.current = true;
    setSidebarExpanded(nextExpanded);
  }, [setSidebarExpanded]);

  useLayoutEffect(() => {
    if (!focusToggle.current || typeof document === "undefined") return;
    focusToggle.current = false;

    const toggleId = expanded ? SIDEBAR_COLLAPSE_ID : SIDEBAR_EXPAND_ID;
    const toggle = document.getElementById(toggleId);
    const opener = sidebarOpener.current;
    (toggle ?? (opener?.isConnected ? opener : null))?.focus({ preventScroll: true });
    if (!expanded) sidebarOpener.current = null;
  }, [expanded]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleToggle = () => {
      toggleSidebar(!expanded);
    };
    window.addEventListener("goatleta:toggle-sidebar", handleToggle);
    return () =>
      window.removeEventListener("goatleta:toggle-sidebar", handleToggle);
  }, [expanded, toggleSidebar]);

  useEffect(() => {
    if (!expanded || typeof document === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      const panel = document.getElementById(SIDEBAR_PANEL_ID);
      if (!panel?.contains(document.activeElement)) return;
      if (isProfileMenuOpen) return;
      event.preventDefault();
      toggleSidebar(false);
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [expanded, isProfileMenuOpen, toggleSidebar]);

  useEffect(() => {
    if (!isProfileMenuOpen || typeof document === "undefined") return;

    const isEventInsideMenu = (target: EventTarget | null) => {
      if (typeof Node === "undefined" || !(target instanceof Node))
        return false;
      const rootElement =
        profileMenuRootRef.current as unknown as HTMLElement | null;
      if (rootElement?.contains(target)) return true;
      const targetEl = target as HTMLElement;
      if (targetEl.closest?.('[data-goatleta-profile-menu="true"]'))
        return true;
      return false;
    };

    const closeMenu = () => {
      closeProfileMenu();
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (isEventInsideMenu(event.target)) return;
      closeMenu();
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (isEventInsideMenu(event.target)) return;
      closeMenu();
    };

    const handleScroll = (event: Event) => {
      if (isEventInsideMenu(event.target)) return;
      closeMenu();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      closeMenu();
    };

    const handleVisibilityOrBlur = () => {
      closeMenu();
    };

    window.addEventListener("blur", handleVisibilityOrBlur);
    document.addEventListener("visibilitychange", handleVisibilityOrBlur);
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("scroll", handleScroll, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("blur", handleVisibilityOrBlur);
      document.removeEventListener("visibilitychange", handleVisibilityOrBlur);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isProfileMenuOpen, closeProfileMenu]);

  const applyAuthorizedProfilePreview = useCallback(
    async (preview: ProfileSwitchId) => {
      if (!visibleProfileSwitchIds.includes(preview)) return;
      closeProfileMenu();
      setSidebarExpanded(false);
      const realRole: Extract<UserRole, "trainer" | "student" | "family"> =
        preview === "student"
          ? "student"
          : preview === "family"
            ? "family"
            : "trainer";
      if (!canUseDevPreview) {
        if (setDevProfilePreview) {
          await setDevProfilePreview("auto");
        }
        const changed = await setActiveRole(realRole);
        if (!changed) return;
      } else {
        if (preview === "family") {
          const changed = await setActiveRole("family");
          if (!changed) return;
          replaceWorkspaceRoute({ router, href: previewRoutes.family as never, navigationState: currentNavigationState });
          return;
        }
        if (!setDevProfilePreview) return;
        await setDevProfilePreview(preview);
        await refreshRole();
      }
      replaceWorkspaceRoute({ router, href: previewRoutes[preview] as never, navigationState: currentNavigationState });
    },
    [
      closeProfileMenu,
      setSidebarExpanded,
      canUseDevPreview,
      visibleProfileSwitchIds,
      refreshRole,
      router,
      currentNavigationState,
      setActiveRole,
      setDevProfilePreview,
    ],
  );

  const applyProfilePreview = useCallback((preview: ProfileSwitchId) => {
    requestPendingEditsNavigation(() => { void applyAuthorizedProfilePreview(preview); });
  }, [applyAuthorizedProfilePreview]);

  const visibleProfileSwitchOptions = profileSwitchOptions.filter((option) =>
    visibleProfileSwitchIds.includes(option.id),
  );

  const openProfileSwitcher = () => {
    const triggerElement =
      profileSwitcherTriggerRef.current as unknown as HTMLElement | null;
    const triggerRect = triggerElement?.getBoundingClientRect?.();
    if (triggerRect && typeof window !== "undefined") {
      const estimatedHeight = 14 + visibleProfileSwitchOptions.length * compactUiMetrics.touchTarget;
      setProfileSwitcherTop(
        Math.max(
          12,
          Math.min(triggerRect.top, window.innerHeight - estimatedHeight - 12),
        ),
      );
    }
    setProfileSwitcherOpen(true);
  };

  const toggleProfileMenu = () => {
    setProfileSwitcherOpen(false);
    setProfileMenuOpen((current) => !current);
  };

  const openProfile = () => {
    closeProfileMenu();
    setSidebarExpanded(false);
    navigateTo(profilePath);
  };

  const handleSignOut = () => {
    closeProfileMenu();
    requestPendingEditsNavigation(() => { void signOut(); });
  };

  const renderProfileSwitcher = (placement: "compact" | "expanded") => (
    <View
      {...({
        dataSet: { goatletaWorkspaceMenu: "true", goatletaProfileMenu: "true" },
        "data-goatleta-workspace-menu": "true",
        "data-goatleta-profile-menu": "true",
      } as any)}
      accessibilityLabel="Alternar workspace"
      style={
        {
          position: "absolute",
          zIndex: 3201,
          width: profileSwitcherWidth,
          left: profileSwitcherLeft(placement),
          top: placement === "expanded" ? profileSwitcherTop : 10,
          borderRadius: radius.internal,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          padding: 6,
          ...shadow.elevated,
        } as any
      }
    >
      {visibleProfileSwitchOptions.map((option) => {
        const active = selectedPreview === option.id;
        return (
          <Pressable
            key={option.id}
            accessibilityLabel={`Abrir workspace ${option.label}`}
            accessibilityState={{ selected: active }}
            onPress={() => void applyProfilePreview(option.id)}
            suppressWebHoverFeedback
            disableWebPressScale
            style={state => ({
              minHeight: compactUiMetrics.touchTarget,
              borderRadius: radius.internal,
              paddingHorizontal: compactUiMetrics.gap,
              flexDirection: "row",
              alignItems: "center",
              gap: compactUiMetrics.gap,
              backgroundColor: active || profileFeedback(state) ? colors.secondaryBg : "transparent",
            })}
          >
            <GoAtletaIcon
              name={option.icon}
              size={compactUiMetrics.iconSize}
              color={active ? colors.text : colors.muted}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={{
                  color: colors.text,
                  fontSize: compactUiMetrics.bodyFontSize,
                  lineHeight: compactUiMetrics.bodyLineHeight,
                  fontWeight: active ? "600" : "400",
                }}
                numberOfLines={1}
              >
                {option.label}
              </Text>
            </View>
            {active ? (
              <GoAtletaIcon
                name="checkmark"
                size={compactUiMetrics.secondaryIconSize}
                color={colors.successText}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  const renderProfileMenu = (placement: "compact" | "expanded") => (
    <View
      {...({
        dataSet: { goatletaProfileMenu: "true" },
        "data-goatleta-profile-menu": "true",
      } as any)}
      accessibilityLabel="Menu de perfil"
      style={[
        {
          position: placement === "compact" ? "fixed" : "absolute",
          zIndex: 3200,
          width: Math.min(PROFILE_MENU_WIDTH, viewportWidth - 24),
          left: placement === "compact" ? 14 : 0,
          bottom: placement === "compact" ? 88 : 54,
          borderRadius: radius.internal,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          padding: 6,
          gap: 2,
          ...shadow.elevated,
        } as any,
      ]}
    >
      {canSwitchProfile && isProfileSwitcherOpen && placement === "compact"
        ? renderProfileSwitcher("compact")
        : null}

      {canSwitchProfile ? (
        <>
          <Pressable
            ref={profileSwitcherTriggerRef}
            {...({
              dataSet: { goatletaWorkspaceTrigger: "true" },
              "data-goatleta-workspace-trigger": "true",
              onMouseEnter: openProfileSwitcher,
              onPointerEnter: openProfileSwitcher,
            } as any)}
            accessibilityLabel="Alternar perfil"
            onFocus={openProfileSwitcher}
            onHoverIn={openProfileSwitcher}
            onPress={openProfileSwitcher}
            suppressWebHoverFeedback
            disableWebPressScale
            style={state => ({
              minHeight: compactUiMetrics.touchTarget,
              borderRadius: radius.internal,
              paddingHorizontal: compactUiMetrics.gap,
              flexDirection: "row",
              alignItems: "center",
              gap: compactUiMetrics.gap,
              backgroundColor: isProfileSwitcherOpen
                ? colors.secondaryBg
                : profileFeedback(state) ? colors.inputBg : "transparent",
            })}
          >
            <GoAtletaIcon
              name="swap"
              size={compactUiMetrics.iconSize}
              color={colors.muted}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                style={{
                  color: colors.text,
                  fontSize: compactUiMetrics.bodyFontSize,
                  lineHeight: compactUiMetrics.bodyLineHeight,
                  fontWeight: "600",
                }}
              >
                Alternar perfil
              </Text>
              <Text
                style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, lineHeight: compactUiMetrics.metadataLineHeight }}
                numberOfLines={1}
              >
                Atual:{" "}
                {isPlatformWorkspace
                  ? "Administrador SaaS"
                  : roleProfileLabel[role]}
              </Text>
            </View>
            <GoAtletaIcon
              name="chevronForward"
              size={compactUiMetrics.secondaryIconSize}
              color={colors.muted}
            />
          </Pressable>

          <View
            style={{
              height: 1,
              backgroundColor: colors.border,
              marginHorizontal: 8,
              marginVertical: 4,
            }}
          />
        </>
      ) : null}

      {canAccessPlatform &&
      !isPlatformOnlyAccount &&
      (!isPlatformWorkspace || organizationContext?.activeOrganization) ? (
        <Pressable
          accessibilityLabel={
            isPlatformWorkspace
              ? "Voltar à administração da instituição"
              : "Abrir administração SaaS"
          }
          onHoverIn={() => setProfileSwitcherOpen(false)}
          onPress={() =>
            navigateTo(isPlatformWorkspace ? "/coord/dashboard" : "/platform")
          }
          suppressWebHoverFeedback
          disableWebPressScale
          style={state => ({
            minHeight: compactUiMetrics.touchTarget,
            borderRadius: radius.internal,
            paddingHorizontal: compactUiMetrics.gap,
            flexDirection: "row",
            alignItems: "center",
            gap: compactUiMetrics.gap,
            backgroundColor: profileFeedback(state) ? colors.inputBg : "transparent",
          })}
        >
          <GoAtletaIcon
            name={isPlatformWorkspace ? "coordination" : "lock"}
            size={compactUiMetrics.iconSize}
            color={colors.muted}
          />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              style={{
                color: colors.text,
                fontSize: compactUiMetrics.bodyFontSize,
                lineHeight: compactUiMetrics.bodyLineHeight,
                fontWeight: "600",
              }}
            >
              {isPlatformWorkspace
                ? "Administração da instituição"
                : "Administração SaaS"}
            </Text>
            <Text
              style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, lineHeight: compactUiMetrics.metadataLineHeight }}
              numberOfLines={1}
            >
              {isPlatformWorkspace
                ? "Voltar ao workspace operacional"
                : "Gestão global do Go Atleta"}
            </Text>
          </View>
          <GoAtletaIcon
            name="chevronForward"
            size={compactUiMetrics.secondaryIconSize}
            color={colors.muted}
          />
        </Pressable>
      ) : null}

      {canAccessPlatform &&
      !isPlatformOnlyAccount &&
      (!isPlatformWorkspace || organizationContext?.activeOrganization) ? (
        <View
          style={{
            height: 1,
            backgroundColor: colors.border,
            marginHorizontal: 8,
            marginVertical: 4,
          }}
        />
      ) : null}

      {!isPlatformOnlyAccount ? (
        <Pressable
          onHoverIn={() => setProfileSwitcherOpen(false)}
          onPress={openProfile}
          suppressWebHoverFeedback
          disableWebPressScale
          style={state => ({
            minHeight: compactUiMetrics.touchTarget,
            borderRadius: radius.internal,
            paddingHorizontal: compactUiMetrics.gap,
            flexDirection: "row",
            alignItems: "center",
            gap: compactUiMetrics.gap,
            backgroundColor: profileFeedback(state) ? colors.inputBg : "transparent",
          })}
        >
          <GoAtletaIcon
            name="management"
            size={compactUiMetrics.iconSize}
            color={colors.muted}
          />
          <Text
            style={{
              flex: 1,
              color: colors.text,
              fontSize: compactUiMetrics.bodyFontSize,
              lineHeight: compactUiMetrics.bodyLineHeight,
              fontWeight: "500",
            }}
          >
            Perfil e configurações
          </Text>
        </Pressable>
      ) : null}

      {!isPlatformOnlyAccount ? (
        <View
          style={{
            height: 1,
            backgroundColor: colors.border,
            marginHorizontal: 8,
            marginVertical: 4,
          }}
        />
      ) : null}

      <Pressable
        accessibilityLabel="Sair da conta"
        onHoverIn={() => setProfileSwitcherOpen(false)}
        onPress={() => void handleSignOut()}
        suppressWebHoverFeedback
        disableWebPressScale
        style={state => ({
          minHeight: compactUiMetrics.touchTarget,
          borderRadius: radius.internal,
          paddingHorizontal: compactUiMetrics.gap,
          flexDirection: "row",
          alignItems: "center",
          gap: compactUiMetrics.gap,
          backgroundColor: profileFeedback(state) ? colors.inputBg : "transparent",
        })}
      >
        <GoAtletaIcon name="logout" size={compactUiMetrics.iconSize} color={colors.dangerText} />
        <Text
          style={{ flex: 1, color: colors.dangerText, fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight, fontWeight: "500" }}
        >
          Sair
        </Text>
      </Pressable>
    </View>
  );

  const compactTabs = ROLE_TABS[role].filter(
    (tab) => !tab.isCenter && !(role === "prof" && tab.key === "profile"),
  );
  const tabItems = compactTabs.map((tab) => ({
    key: tab.key,
    label: tab.label,
    href: String(tab.href),
    icon: tab.icon,
  }));

  const canShowItem = (item: SidebarItem) => {
    if (isPlatformWorkspace) return true;
    if (role === "student" || role === "family" || isOrgAdmin) return true;
    // Permission-bound destinations stay hidden until the organization RPC
    // explicitly grants them. This prevents a restricted menu from flashing
    // while permissions are loading or when the request fails.
    if (permissionsLoading && getTrainerPermissionKey(item.href)) return false;
    return isTrainerPathAllowed(item.href, memberPermissions, false);
  };

  const mainItems: SidebarItem[] = isPlatformWorkspace
    ? []
    : tabItems.filter(canShowItem);

  const operationalItemsByRole: Record<AppRole, SidebarItem[]> = {
    prof: [
      {
        key: "consultation",
        label: "Consultoria online",
        href: "/prof/consultation",
        icon: "consultation",
      },
      {
        key: "students",
        label: "Alunos",
        href: "/prof/students",
        icon: "students",
      },
      {
        key: "calendar",
        label: "Calendário mensal",
        href: "/prof/calendar",
        icon: "calendar",
      },
      {
        key: "absence",
        label: "Notificações",
        href: "/prof/absence-notices",
        icon: "absenceNotices",
        badge: unreadNotificationBadge,
      },
      {
        key: "nfc",
        label: "Presença NFC",
        href: "/prof/nfc-attendance",
        icon: "nfc",
      },
      {
        key: "exercises",
        label: "Exercícios",
        href: "/prof/exercises",
        icon: "exercises",
      },
      {
        key: "periodization",
        label: "Periodização",
        href: "/prof/periodization",
        icon: "periodization",
      },
      {
        key: "regulation-history",
        label: "Regulamentos",
        href: "/prof/regulation-history",
        icon: "regulations",
      },
      {
        key: "assistant",
        label: "Assistente IA",
        href: "/prof/assistant",
        icon: "assistant",
      },
    ],
    coord: [
      {
        key: "calendar",
        label: "Agenda",
        href: "/coord/calendar",
        icon: "calendar",
      },
      {
        key: "students",
        label: "Atletas",
        href: "/coord/students",
        icon: "students",
      },
      {
        key: "finance",
        label: "Financeiro",
        href: "/coord/finance",
        icon: "payments",
      },
      {
        key: "nfc",
        label: "Presença NFC",
        href: "/coord/nfc-attendance",
        icon: "nfc",
      },
      {
        key: "communications",
        label: "Avisos",
        href: "/coord/communications",
        icon: "absenceNotices",
        badge: unreadNotificationBadge,
      },
      {
        key: "periodization",
        label: "Periodização",
        href: "/coord/periodization",
        icon: "periodization",
      },
      {
        key: "regulation-history",
        label: "Regulamentos",
        href: "/coord/regulation-history",
        icon: "regulations",
      },
      {
        key: "assistant",
        label: "Assistente",
        href: "/coord/assistant",
        icon: "assistant",
      },
    ],
    student: [
      {
        key: "plan",
        label: "Plano",
        href: "/student-plan",
        icon: "plan",
      },
      {
        key: "feedback",
        label: "Feedback",
        href: "/absence-report",
        icon: "feedback",
      },
      {
        key: "communications",
        label: "Avisos",
        href: "/communications",
        icon: "absenceNotices",
        badge: unreadNotificationBadge,
      },
      {
        key: "scouting",
        label: "Scouting",
        href: "/student-scouting",
        icon: "scouting",
      },
    ],
    family: [],
  };
  const platformItems: SidebarItem[] = isPlatformWorkspace
    ? [
        {
          key: "platform-dashboard",
          label: "Painel",
          href: "/platform",
          icon: "home",
        },
        {
          key: "platform-accesses",
          label: "Acessos",
          href: "/platform/accesses",
          icon: "lock",
        },
      ]
    : [];
  const operationalItems = (
    isPlatformWorkspace ? platformItems : operationalItemsByRole[role]
  ).filter(canShowItem);
  const navigationItems = isPlatformWorkspace
    ? [...mainItems, ...operationalItems]
    : orderWebSidebarItems(role, [...mainItems, ...operationalItems]);

  const isClassRoute =
    pathname === "/classes" ||
    pathname === "/class" ||
    pathname.startsWith("/class/");
  const sectionItem = navigationItems.reduce<SidebarItem | undefined>((closest, item) => {
    if (pathname.startsWith(`${item.href}/`) && (!closest || item.href.length > closest.href.length)) return item;
    return closest;
  }, undefined);
  const activeItem = navigationItems.find(item => pathname === item.href)
    ?? sectionItem
    ?? navigationItems.find(item => (
      (isClassRoute && item.key === "classes") ||
      (pathname === "/prof" && item.href === "/prof/home")
    ));

  const activateItem = (event: GestureResponderEvent, item: SidebarItem, collapse: boolean) => {
    // Let the browser handle modifier-click and middle-click on the actual link.
    const mouseEvent = event as GestureResponderEvent & Partial<MouseEvent>;
    if (mouseEvent?.metaKey || mouseEvent?.ctrlKey || mouseEvent?.shiftKey ||
      mouseEvent?.altKey || (mouseEvent?.button ?? 0) !== 0) return;
    event?.preventDefault?.();
    closeProfileMenu();
    if (collapse) setSidebarExpanded(false);
    navigateTo(item.href);
  };

  const renderCompactNavItem = (item: SidebarItem) => {
    const active = item === activeItem;
    const hovered = hoveredCompactItemKey === item.key;
    const accessibilityLabel = item.badge
      ? `${item.label}, ${item.badge} notificações não lidas`
      : item.label;
    const showCompactTooltip = (event?: unknown) => {
      setHoveredCompactItemKey(item.key);

      const target = (
        event as
          | { currentTarget?: { getBoundingClientRect?: () => DOMRect } }
          | undefined
      )?.currentTarget;
      const rect = target?.getBoundingClientRect?.();
      if (!rect) {
        return;
      }

      setCompactTooltip({
        key: item.key,
        label: item.label,
        top: rect.top + rect.height / 2,
      });
    };
    const hideCompactTooltip = () => {
      setHoveredCompactItemKey((current) =>
        current === item.key ? null : current,
      );
      setCompactTooltip((current) =>
        current?.key === item.key ? null : current,
      );
    };
    const compactTooltipEvents = {
      dataSet: { goatletaSidebarTooltip: item.label },
      "data-goatleta-sidebar-tooltip": item.label,
      onMouseEnter: showCompactTooltip,
      onMouseLeave: hideCompactTooltip,
      onPointerEnter: showCompactTooltip,
      onPointerLeave: hideCompactTooltip,
    } as any;

    return (
      <Pressable
        {...compactTooltipEvents}
        key={item.key}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="link"
        {...{ href: item.href, "aria-current": active ? "page" : undefined }}
        suppressWebHoverFeedback
        onHoverIn={showCompactTooltip}
        onHoverOut={hideCompactTooltip}
        onPress={(event) => activateItem(event, item, true)}
        style={{
          width: 52,
          minHeight: 46,
          borderRadius: radius.card,
          alignSelf: "center",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: active ? webShellTokens.primarySoft : "transparent",
          borderWidth: 1,
          borderColor: active ? webShellTokens.primary : "transparent",
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: active
              ? "rgba(65, 217, 132, 0.16)"
              : webShellTokens.sidebarSoft,
          }}
        >
          <GoAtletaIcon
            name={item.icon}
            size={17}
            color={active ? webShellTokens.primary : "rgba(255,255,255,0.70)"}
          />
        </View>
        {item.badge ? (
          <View
            style={{
              position: "absolute",
              top: 4,
              right: 5,
              minWidth: 18,
              height: 18,
              borderRadius: 9,
              paddingHorizontal: 5,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.14)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.12)",
            }}
          >
            <Text
              style={{
                color: brandPalette.white,
                fontSize: 9,
                fontWeight: "900",
              }}
            >
              {item.badge}
            </Text>
          </View>
        ) : null}
        {hovered && !compactTooltip ? (
          <View
            pointerEvents="none"
            style={
              {
                position: "absolute",
                left: 68,
                top: 8,
                zIndex: 10000,
                minHeight: 34,
                justifyContent: "center",
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: "rgba(15,23,42,0.98)",
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.14)",
                boxShadow: "0 12px 28px rgba(0,0,0,0.28)",
              } as any
            }
          >
            <Text
              style={
                {
                  color: brandPalette.white,
                  fontSize: 12,
                  fontWeight: "800",
                  whiteSpace: "nowrap",
                } as any
              }
            >
              {item.label}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  const renderNavItem = (item: SidebarItem) => {
    const active = item === activeItem;
    const accessibilityLabel = item.badge
      ? `${item.label}, ${item.badge} notificações não lidas`
      : item.label;
    return (
      <Pressable
        key={item.key}
        accessibilityLabel={expanded ? accessibilityLabel : undefined}
        accessibilityRole="link"
        {...{ href: item.href, "aria-current": active && expanded ? "page" : undefined }}
        onPress={(event) => activateItem(event, item, !showCompact)}
        style={{
          minHeight: 46,
          borderRadius: radius.card,
          paddingHorizontal: 18,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          backgroundColor: active ? webShellTokens.primarySoft : "transparent",
          borderWidth: 1,
          borderColor: active ? webShellTokens.primary : "transparent",
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: active
              ? "rgba(65, 217, 132, 0.16)"
              : webShellTokens.sidebarSoft,
          }}
        >
          <GoAtletaIcon
            name={item.icon}
            size={17}
            color={active ? webShellTokens.primary : "rgba(255,255,255,0.68)"}
          />
        </View>
        <Text
          style={
            {
              flex: 1,
              color: active ? brandPalette.white : "rgba(255,255,255,0.72)",
              fontSize: 13,
              fontWeight: active ? "800" : "700",
              opacity: expanded ? 1 : 0,
              transform: expanded ? "translateX(0px)" : "translateX(-8px)",
              transition: prefersReducedMotion
                ? "none"
                : expanded
                  ? "opacity 150ms ease 70ms, transform 220ms cubic-bezier(0.16, 1, 0.3, 1) 50ms"
                  : "opacity 80ms ease, transform 120ms ease",
            } as any
          }
          numberOfLines={1}
        >
          {item.label}
        </Text>
        {item.badge ? (
          <View
            style={{
              minWidth: 22,
              height: 22,
              borderRadius: 11,
              paddingHorizontal: 7,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: webShellTokens.sidebarSoft,
              borderWidth: 1,
              borderColor: webShellTokens.sidebarHover,
            }}
          >
            <Text
              style={{
                color: "rgba(255,255,255,0.78)",
                fontSize: 11,
                fontWeight: "800",
              }}
            >
              {item.badge}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  const sidebarScrimTransition = prefersReducedMotion
    ? "none"
    : expanded
      ? "opacity 180ms ease, visibility 0s"
      : "opacity 160ms ease, visibility 0s linear 160ms";
  const sidebarPanelTransition = prefersReducedMotion
    ? "none"
    : expanded
      ? "clip-path 280ms cubic-bezier(0.16, 1, 0.3, 1)"
      : "clip-path 200ms cubic-bezier(0.4, 0, 0.2, 1)";
  const sidebarLabelRevealStyle = {
    opacity: expanded ? 1 : 0,
    transform: expanded ? "translateX(0px)" : "translateX(-8px)",
    transition: prefersReducedMotion
      ? "none"
      : expanded
        ? "opacity 150ms ease 70ms, transform 220ms cubic-bezier(0.16, 1, 0.3, 1) 50ms"
        : "opacity 80ms ease, transform 120ms ease",
  } as any;

  const renderExpandedContent = () => (
    <>
      <Pressable
        accessibilityLabel={expanded ? "Fechar menu lateral" : undefined}
        aria-hidden={!expanded}
        tabIndex={-1}
        suppressWebHoverFeedback
        onPress={() => toggleSidebar(false)}
        style={({ pressed }) =>
          ({
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 1090,
            backgroundColor: webShellTokens.scrim,
            cursor: "default",
            outlineStyle: "none",
            userSelect: "none",
            WebkitTapHighlightColor: "transparent",
            opacity: expanded ? 1 : 0,
            pointerEvents: expanded ? "auto" : "none",
            visibility: expanded ? "visible" : "hidden",
            transition: sidebarScrimTransition,
          }) as any
        }
      />

      <View
        nativeID={SIDEBAR_PANEL_ID}
        testID="web-sidebar-expanded-panel"
        {...sidebarRevealEvents}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
        {...{ inert: !expanded }}
        style={
          {
            width: activeExpandedWidth,
            height: "100vh",
            maxHeight: "100dvh",
            position: "fixed",
            left: 0,
            top: 0,
            zIndex: 1100,
            opacity: 1,
            pointerEvents: expanded ? "auto" : "none",
            visibility: expanded ? "visible" : "hidden",
            transition: prefersReducedMotion
              ? "none"
              : expanded
                ? "visibility 0s"
                : "visibility 0s linear 200ms",
            outlineStyle: "none",
            userSelect: "none",
            WebkitTapHighlightColor: "transparent",
          } as any
        }
      >
        <SidebarToggleButton
          expanded
          onPress={() => toggleSidebar(false)}
          revealed={isFinanceWorkspace || revealSidebarToggle}
          reduceMotion={prefersReducedMotion}
          edgeOffset={expanded ? 0 : -SIDEBAR_EXPANSION_DISTANCE}
          edgeDuration={expanded ? 280 : 200}
        />

        <View
          style={
            {
              position: "absolute",
              top: 0,
              left: 0,
              bottom: 0,
              width: activeExpandedWidth,
              overflow: "hidden",
              backgroundColor: sidebarBackgroundColor,
              borderRightWidth: 1,
              borderRightColor: "rgba(255,255,255,0.06)",
              clipPath: expanded
                ? "inset(0 0 0 0)"
                : `inset(0 ${SIDEBAR_EXPANSION_DISTANCE}px 0 0)`,
              transition: sidebarPanelTransition,
              willChange: "clip-path",
              transform: "translateZ(0)",
              backfaceVisibility: "hidden",
              contain: "paint",
            } as any
          }
        >
          <View
            style={
              {
                width: activeExpandedWidth,
                height: "100%",
                paddingTop: 18,
                paddingBottom: "max(18px, env(safe-area-inset-bottom, 0px))",
                paddingHorizontal: 10,
                gap: 18,
              } as any
            }
          >
            <View
              style={{
                height: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: 68,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <BrandMark size={44} decorative />
              </View>
              <View style={[{ flex: 1, minWidth: 0 }, sidebarLabelRevealStyle]}>
                <BrandWordmark
                  role={role}
                  subtitle={
                    isPlatformWorkspace ? "Administração SaaS" : undefined
                  }
                />
              </View>
            </View>

            <ScrollView
              style={{ flex: 1, minHeight: 0, overflow: "hidden" }}
              contentContainerStyle={{
                gap: 6,
                paddingVertical: 2,
                paddingBottom: 6,
              }}
              showsVerticalScrollIndicator={false}
            >
              <View style={{ gap: 6 }}>
                {navigationItems.map(renderNavItem)}
              </View>
            </ScrollView>

            <View ref={profileMenuRootRef} style={{ position: "relative" }}>
              {expanded && isProfileMenuOpen
                ? renderProfileMenu("expanded")
                : null}

              <Pressable
                accessibilityLabel={
                  expanded
                    ? isProfileMenuOpen
                      ? "Fechar menu de perfil"
                      : "Abrir menu de perfil"
                    : undefined
                }
                accessibilityState={{ expanded: isProfileMenuOpen }}
                onPress={toggleProfileMenu}
                disableWebPressScale
                style={{
                  minHeight: compactUiMetrics.touchTarget,
                  borderRadius: radius.internal,
                  borderWidth: 1,
                  borderColor: isProfileMenuOpen
                    ? "rgba(255,255,255,0.18)"
                    : "rgba(255,255,255,0.10)",
                  backgroundColor: isProfileMenuOpen
                    ? "rgba(255,255,255,0.13)"
                    : "rgba(255,255,255,0.08)",
                  paddingHorizontal: compactUiMetrics.gap,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: compactUiMetrics.gap,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: compactUiMetrics.controlHeight,
                    height: compactUiMetrics.controlHeight,
                    borderRadius: compactUiMetrics.controlHeight / 2,
                    backgroundColor: "rgba(255,255,255,0.08)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.10)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      color: brandPalette.white,
                      fontSize: compactUiMetrics.metadataFontSize,
                      fontWeight: "600",
                    }}
                  >
                    {professorInitials}
                  </Text>
                </View>
                <View
                  style={[{ flex: 1, minWidth: 0 }, sidebarLabelRevealStyle]}
                >
                  <Text
                    style={{
                      color: brandPalette.white,
                      fontSize: compactUiMetrics.bodyFontSize,
                      lineHeight: compactUiMetrics.bodyLineHeight,
                      fontWeight: "600",
                    }}
                    numberOfLines={1}
                  >
                    {professorName}
                  </Text>
                  <Text
                    style={{ color: "rgba(255,255,255,0.56)", fontSize: compactUiMetrics.metadataFontSize, lineHeight: compactUiMetrics.metadataLineHeight }}
                    numberOfLines={1}
                  >
                    {isPlatformWorkspace
                      ? "Administrador SaaS"
                      : roleProfileLabel[role]}
                  </Text>
                </View>
                <GoAtletaIcon
                  name={isProfileMenuOpen ? "chevronDown" : "chevronUp"}
                  size={compactUiMetrics.secondaryIconSize}
                  color="rgba(255,255,255,0.68)"
                />
              </Pressable>
            </View>
          </View>
        </View>

        {expanded && isProfileMenuOpen && isProfileSwitcherOpen
          ? renderProfileSwitcher("expanded")
          : null}
      </View>
    </>
  );

  return (
    <View
      nativeID="goatleta-navigation"
      accessibilityLabel="Navegação principal"
      role={showCompact || expanded ? "navigation" : undefined}
      style={{
        width: showCompact ? SIDEBAR_COMPACT_WIDTH : 0,
        alignSelf: "stretch",
        flexShrink: 0,
        height: "100%",
        maxHeight: "100%",
        position: "relative",
        zIndex: 1000,
      }}
    >
      <style>{`
        #goatleta-navigation [role="link"]:focus-visible {
          outline: 2px solid ${webShellTokens.primaryLight};
          outline-offset: -2px;
        }
      `}</style>
      {showCompact && !expanded ? (
        <View
          {...sidebarRevealEvents}
          accessibilityLabel="Navegação principal compacta"
          style={{
            width: SIDEBAR_COMPACT_WIDTH,
            alignSelf: "stretch",
            backgroundColor: sidebarBackgroundColor,
            borderRightWidth: 1,
            borderRightColor: "rgba(255,255,255,0.06)",
            paddingVertical: 18,
            paddingHorizontal: 10,
            gap: 18,
            flexShrink: 0,
            height: "100%",
            maxHeight: "100%",
            position: "relative",
            zIndex: 1000,
            overflow: "visible",
          }}
        >
          {compactTooltip ? (
            <View
              pointerEvents="none"
              style={
                {
                  position: "fixed",
                  left: SIDEBAR_COMPACT_WIDTH - 4,
                  top: compactTooltip.top,
                  zIndex: 10000,
                  minHeight: 34,
                  justifyContent: "center",
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  backgroundColor: "rgba(15,23,42,0.98)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.14)",
                  boxShadow: "0 12px 28px rgba(0,0,0,0.28)",
                  transform: [{ translateY: -17 }],
                } as any
              }
            >
              <Text
                style={
                  {
                    color: brandPalette.white,
                    fontSize: 12,
                    fontWeight: "800",
                    whiteSpace: "nowrap",
                  } as any
                }
              >
                {compactTooltip.label}
              </Text>
            </View>
          ) : null}
          {canExpand ? (
            <SidebarToggleButton
              expanded={false}
              onPress={() => toggleSidebar(true)}
              revealed={isFinanceWorkspace || revealSidebarToggle}
              reduceMotion={prefersReducedMotion}
            />
          ) : null}

          <View style={{ alignItems: "center", justifyContent: "center" }}>
            <BrandMark size={44} />
          </View>

          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{
              gap: 6,
              alignItems: "center",
              paddingVertical: 2,
              paddingBottom: 6,
            }}
            showsVerticalScrollIndicator={false}
          >
            {navigationItems.map(renderCompactNavItem)}
          </ScrollView>

          <View
            ref={profileMenuRootRef}
            style={{ position: "relative", alignSelf: "center" }}
          >
            {isProfileMenuOpen ? renderProfileMenu("compact") : null}
            <Pressable
              suppressWebHoverFeedback
              accessibilityLabel={
                isProfileMenuOpen
                  ? "Fechar menu de perfil"
                  : "Abrir menu de perfil"
              }
              accessibilityState={{ expanded: isProfileMenuOpen }}
              onPress={toggleProfileMenu}
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                alignSelf: "center",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "transparent",
              }}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: "rgba(65, 217, 132, 0.18)",
                  borderWidth: 1,
                  borderColor: "rgba(65, 217, 132, 0.35)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    color: webShellTokens.primary,
                    fontSize: 12,
                    fontWeight: "900",
                  }}
                >
                  {professorInitials}
                </Text>
              </View>
            </Pressable>
          </View>
        </View>
      ) : null}

      {renderExpandedContent()}
    </View>
  );
}
