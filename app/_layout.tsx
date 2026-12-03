import {
  Stack,
  useGlobalSearchParams,
  usePathname,
  useRootNavigationState,
  useRouter,
  useSegments,
} from "expo-router";
import Head from "expo-router/head";
import "../src/ui/web-font-timeout-fallback";
import "../src/navigation/browser-pending-edits";
import { withWebStackHistory } from "../src/navigation/web-stack-history";
import { StatusBar } from "expo-status-bar";
import * as Updates from "expo-updates";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, LogBox, Platform, View } from "react-native";
import { OperationalText as Text } from "../src/ui/OperationalText";
import { Pressable } from "../src/ui/Pressable";
import { AppUpdateModal } from "../src/ui/AppUpdateModal";

import * as Sentry from "@sentry/react-native";
import { AuthProvider, useAuth } from "../src/auth/auth";
import {
  hasVerifiedEmailAccess,
  shouldRestrictToEmailVerification,
} from "../src/auth/email-verification-state";
import { FirstAccessProfileGate } from "../src/auth/FirstAccessProfileGate";
import { getOAuthCallbackCode, resolveOAuthEntryTarget } from "../src/auth/oauth-post-login";
import {
  getPendingInvite,
  getPendingRelationshipInvite,
  getPendingTrainerInvite,
  resolvePostAuthEntryTarget,
  resolvePendingInviteRedirect,
  shouldRedirectPendingRole,
} from "../src/auth/pending-invite";
import {
  buildLoginRedirectHref,
  buildProtectedRouteLoginHref,
  sanitizePostLoginRedirect,
} from "../src/auth/post-login-redirect";
import { isMonthlyAttendancePath, monthlyAttendanceRouteTarget } from "../src/screens/classes/application/monthly-attendance-route";
import { RoleProvider, useRole } from "../src/auth/role";
import { resolvePlatformRouteAccess } from "../src/auth/platform-route-access";
import { usePlatformAdminAccessState } from "../src/auth/use-platform-admin-access";
import { isTransientRoleError } from "../src/auth/use-role-recovery";
import {
  getTrainerPermissionKey,
  hasOrganizationAdminAccess,
  isRolePathBlocked,
} from "../src/auth/route-permissions";
import {
  BootstrapProvider,
  useBootstrap,
} from "../src/bootstrap/BootstrapProvider";
import { BootstrapGate } from "../src/bootstrap/BootstrapGate";
import { canRecoverNativeAttendance, getAttendanceReceiptTarget, loadOfflineAttendanceEditor } from "../src/bootstrap/offline-attendance-target";
import { useNativeAttendanceRecovery } from "../src/bootstrap/use-native-attendance-recovery";
import { forgetAttendanceResumeTarget } from "../src/db/attendance-resume";
import { resolveBootstrapInitialSession } from "../src/bootstrap/bootstrap-auth";
import {
  resolveBootStatus,
  shouldMaskBootContent,
} from "../src/bootstrap/boot-status";
import { PedagogicalConfigProvider } from "../src/bootstrap/pedagogical-config-context";
import { ScreenBackdrop } from "../src/components/ui/ScreenBackdrop";
import { FullscreenLoadingState } from "../src/components/ui/FullscreenLoadingState";
import { CopilotProvider } from "../src/copilot/CopilotProvider";
import { scheduleEffectTask } from "../src/hooks/schedule-effect-task";
import { useBirthdayNotifications } from "../src/hooks/use-birthday-notifications";
import { useEffectiveProfile } from "../src/hooks/use-effective-profile";
import { logNavigation } from "../src/observability/breadcrumbs";
import { sanitizeNavigationPath } from "../src/observability/navigation-privacy";
import { setSentryBaseTags } from "../src/observability/sentry";
import { VercelWebAnalytics } from "../src/observability/VercelWebAnalytics";
import { resolveNotificationOrganizationId } from "../src/notifications/notification-organization";
import { OrganizationProvider } from "../src/providers/OrganizationProvider";
import { useOptionalOrganization } from "../src/providers/organization-context";
import {
  ensureAndroidNotificationChannel,
  ensureNotificationHandlerConfigured,
} from "../src/push/notificationRuntime";
import {
  attachPushListeners,
  ensurePushTokenRegistered,
} from "../src/push/pushClient";
import { requestInitialNotificationPermission } from "../src/push/native-permission";
import {
  BiometricLockProvider,
  useBiometricLock,
} from "../src/security/biometric-lock";
import { AppThemeProvider, useAppTheme } from "../src/ui/app-theme";
import { ConfirmDialogProvider } from "../src/ui/confirm-dialog";
import { ConfirmUndoProvider } from "../src/ui/confirm-undo";
import { GuidanceProvider } from "../src/ui/guidance";
import { RootWebShell } from "../src/ui/RootWebShell";
import { SaveToastProvider } from "../src/ui/save-toast";
import { StaffInviteEntryProvider } from "../src/auth/staff-invite-entry";
import { RefreshFeedbackProvider } from "../src/ui/RefreshFeedbackProvider";
import { WhatsAppSettingsProvider } from "../src/ui/whatsapp-settings-context";
import { ptBR } from "../src/constants/copy/pt-br";
import { requiresFirstAccessProfile } from "../src/core/profile-name";

const enableSentryPii = __DEV__;
const OfflineAttendanceEditor = lazy(() => loadOfflineAttendanceEditor().catch(() => ({
  default: ({ fallback }: { fallback: ReactNode }) => <>{fallback}</>,
})));
const enableSentryLogs = __DEV__;
const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN ?? "";
const phoneVideoSenderPath = "/scouting/enviar-video";
const credentialEntry = (value: unknown) => {
  const path = typeof value === "string" ? sanitizeNavigationPath(value)?.replace(/\/+$/, "") : undefined;
  return path === "/staff-invite" || path === phoneVideoSenderPath;
};
const isCredentialEntryOpen = () => typeof window !== "undefined" && credentialEntry(window.location.pathname);

Sentry.init({
  dsn: sentryDsn,
  enabled: Boolean(sentryDsn),
  // Capability routes can carry credentials before React mounts.
  beforeSend: (event) => isCredentialEntryOpen() || credentialEntry(event.request?.url) ? null : event,
  beforeSendTransaction: (event) => isCredentialEntryOpen() || credentialEntry(event.request?.url) ? null : event,
  beforeSendLog: (log) => isCredentialEntryOpen() ? null : log,
  beforeBreadcrumb: (breadcrumb) => isCredentialEntryOpen() ||
    [breadcrumb.data?.from, breadcrumb.data?.to, breadcrumb.data?.url].some(credentialEntry) ? null : breadcrumb,

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: enableSentryPii,

  // Enable Logs
  enableLogs: enableSentryLogs,

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

function safeReplaceHistoryUrl(url: string) {
  if (Platform.OS !== "web") return;
  if (typeof window === "undefined") return;
  try {
    const currentState = window.history.state;
    // React Navigation expects its own history payload shape on web.
    // Replacing an undefined state with null can corrupt stack rehydration.
    if (currentState === undefined || currentState === null) return;
    window.history.replaceState(currentState, "", url);
  } catch {
    // Non-blocking fallback for restrictive browser environments.
  }
}

function RootErrorFallback({
  error,
  resetError,
}: {
  error: unknown;
  resetError: () => void;
}) {
  const { colors } = useAppTheme();
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = useCallback(async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    try {
      resetError();

      if (Platform.OS === "web") {
        if (typeof window !== "undefined") {
          window.location.reload();
          return;
        }
        return;
      }

      await Updates.reloadAsync();
    } catch {
      resetError();
    } finally {
      setIsRetrying(false);
    }
  }, [isRetrying, resetError]);

  useEffect(() => {
    console.error("Root error boundary caught", error);
  }, [error]);

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: colors.background,
        padding: 16,
      }}
    >
      <View
        style={{
          width: "100%",
          maxWidth: 420,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          padding: 20,
          gap: 14,
          alignItems: "center",
        }}
      >
        <Text
          style={{
            color: colors.text,
            fontSize: 18,
            fontWeight: "700",
            marginBottom: 2,
          }}
        >
          {ptBR.errors.appCrashed}
        </Text>
        <Pressable
          onPress={() => {
            void handleRetry();
          }}
          style={{
            paddingVertical: 12,
            paddingHorizontal: 24,
            borderRadius: 12,
            backgroundColor: colors.primaryBg,
            opacity: isRetrying ? 0.72 : 1,
          }}
        >
          <Text style={{ color: colors.primaryText, fontWeight: "600" }}>
            {isRetrying
              ? ptBR.common.feedback.reloading
              : ptBR.common.actions.retry}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function RootLayoutContent() {
  const { colors, mode } = useAppTheme();
  const router = useRouter();
  const pathname = usePathname();
  const isMonthlyAttendanceEntry = useSegments().join("/") === "class/[id]/attendance-month";
  const {
    inviteCode: entryInviteCode, next: entryNext, date: routeDate, section: routeSection,
    id: routeClassId, month: routeMonth, organizationId: routeOrganizationId,
  } = useGlobalSearchParams<{
    inviteCode?: string;
    next?: string;
    date?: string;
    section?: string;
    id?: string;
    month?: string;
    organizationId?: string;
  }>();
  const nativeAttendanceMonthTarget = Platform.OS !== "web" && isMonthlyAttendanceEntry
    ? monthlyAttendanceRouteTarget(routeClassId, routeMonth, routeOrganizationId)
    : null;
  const [initialAttendanceTarget] = useState(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return null;
    const documentUrl = window.performance?.getEntriesByType?.("navigation")[0]?.name;
    const initialUrl = new URL(documentUrl ?? window.location.href);
    return initialUrl.origin === window.location.origin ? getAttendanceReceiptTarget(initialUrl) : null;
  });
  const [lastAuthorizedRoute, setLastAuthorizedRoute] = useState<{
    userId: string;
    target: ReturnType<typeof getAttendanceReceiptTarget>;
  } | null>(null);
  const lastPathRef = useRef<string | null>(null);
  const {
    loading: bootstrapLoading,
    error: bootstrapError,
    retry: retryBootstrap,
  } = useBootstrap();
  const rootState = useRootNavigationState();
  const {
    session,
    loading,
    exchangeCodeForSession,
    consumeAuthUrl,
    refreshUser,
  } = useAuth();
  const {
    role,
    student,
    selectedFamilyStudent,
    loading: roleLoading,
    error: roleError,
    retry: retryRole,
  } = useRole();
  const effectiveProfile = useEffectiveProfile();
  useEffect(() => {
    const userId = session?.user.id;
    if (!userId || !role || roleLoading || roleError || Platform.OS !== "web" || typeof window === "undefined") return;
    const target = getAttendanceReceiptTarget(new URL(window.location.href));
    return scheduleEffectTask(() => {
      setLastAuthorizedRoute((previous) => previous?.userId === userId &&
        previous.target?.classId === target?.classId && previous.target?.date === target?.date
        ? previous : { userId, target });
    });
  }, [pathname, routeDate, routeSection, role, roleError, roleLoading, session?.user.id]);
  const organization = useOptionalOrganization();
  const {
    organizations,
    activeOrganizationId,
    activeOrganization,
    memberPermissions,
    permissionsLoading,
    isLoading: organizationLoading,
  } = organization ?? {
    organizations: [],
    activeOrganizationId: null,
    activeOrganization: null,
    memberPermissions: {},
    permissionsLoading: false,
    isLoading: false,
  };
  const {
    isEnabled: biometricsEnabled,
    preferenceLoaded,
    isUnlocked,
    unlock,
    hasCredentialLoginBypass,
  } = useBiometricLock();
  const roleStatus = (roleError as (Error & { status?: number }) | null)?.status;
  useEffect(() => {
    if (Platform.OS !== "android" || !session?.user.id || roleLoading) return;
    if (roleStatus === 401 || roleStatus === 403 || (role && role !== "trainer")) {
      void forgetAttendanceResumeTarget(session.user.id).catch(() => undefined);
    }
  }, [role, roleLoading, roleStatus, session?.user.id]);
  const canRecoverAttendance = !bootstrapError && session && hasVerifiedEmailAccess(session.user) &&
    isTransientRoleError(roleError) && roleStatus !== 429;
  const membership = organization?.attendanceRecoveryMembership;
  const sessionExpiry = session?.expires_at;
  const [validNativeExpiry, setValidNativeExpiry] = useState<number | null>(null);
  useEffect(() => {
    if (Platform.OS !== "android" || sessionExpiry === undefined || !Number.isFinite(sessionExpiry)) return;
    const remaining = sessionExpiry * 1000 - Date.now();
    if (remaining <= 0) return;
    const start = setTimeout(() => setValidNativeExpiry(sessionExpiry), 0);
    const end = setTimeout(() => setValidNativeExpiry(null), remaining);
    return () => { clearTimeout(start); clearTimeout(end); };
  }, [sessionExpiry]);
  const nativeRecovery = Platform.OS === "android" && !bootstrapError && session &&
    hasVerifiedEmailAccess(session.user) && sessionExpiry === validNativeExpiry &&
    canRecoverNativeAttendance({ transientRoleError: Boolean(canRecoverAttendance), trainerConfirmed: !roleError && role === "trainer",
      membership, activeOrganizationId, permissionDenied: Boolean(organization?.attendancePermissionDenied) });
  const { target: nativeTarget, checking: checkingNativeTarget } = useNativeAttendanceRecovery(
    nativeRecovery ? session?.user.id : undefined, pathname, routeSection, routeDate,
    activeOrganizationId, retryRole, organization?.fetchOrganizations,
  );
  const nativeLocked = Platform.OS === "android" && biometricsEnabled && !isUnlocked && !hasCredentialLoginBypass;
  const waitForMonthlyAttendanceUnlock = Platform.OS !== "web" && !hasCredentialLoginBypass &&
    (!preferenceLoaded || (biometricsEnabled && !isUnlocked)) &&
    isMonthlyAttendancePath(sanitizePostLoginRedirect(entryNext)?.split("?")[0] ?? "");
  const resumeAfterRecovery = useRef<typeof nativeTarget>(null);
  useEffect(() => {
    if (nativeTarget && preferenceLoaded && !nativeLocked) resumeAfterRecovery.current = nativeTarget;
    if (!session || membership === "denied" || organization?.attendancePermissionDenied || roleStatus === 401 || roleStatus === 403 ||
      (role && role !== "trainer")) resumeAfterRecovery.current = null;
  }, [membership, nativeLocked, nativeTarget, organization?.attendancePermissionDenied, preferenceLoaded, role, roleStatus, session]);
  const hadSessionRef = useRef(false);
  const initialRouteGuardAppliedRef = useRef(false);
  const stuckEventsGuardRef = useRef(false);
  const [appStartedAt] = useState(Date.now);
  const appStartedAtRef = useRef(appStartedAt);
  const lastBootPhaseRef = useRef<string | null>(null);
  const pushRegistrationInFlightRef = useRef(false);
  const queuedPushRegistrationRef = useRef<{
    key: string;
    organizationId: string;
  } | null>(null);
  const lastPushRegistrationKeyRef = useRef("");
  const oauthHandledHrefRef = useRef("");
  const oauthInFlightRef = useRef(false);
  const [oauthResolving, setOauthResolving] = useState(
    () =>
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      (Boolean(getOAuthCallbackCode(window.location.pathname, window.location.search)) ||
        new URLSearchParams(window.location.hash.replace(/^#/, "")).has(
          "access_token",
        )),
  );
  const navReady = Boolean(rootState?.key);
  const isAdminProfile =
    role === "trainer" && (activeOrganization?.role_level ?? 0) >= 50;
  const { allowed: hasPlatformAccess, loading: platformAccessLoading } =
    usePlatformAdminAccessState();
  const isPlatformAdminProfile = hasPlatformAccess;
  const isPlatformOnlyProfile =
    hasPlatformAccess && session?.user?.app_metadata?.platform_only === true;
  useEffect(() => {
    if (
      !hasPlatformAccess ||
      session?.user?.app_metadata?.platform_only !== undefined
    ) {
      return;
    }
    void refreshUser();
  }, [hasPlatformAccess, refreshUser, session?.user?.app_metadata]);
  const hasOrgAdminAccess = hasOrganizationAdminAccess(
    activeOrganizationId,
    organizations,
  );
  const appHomeHref = isPlatformAdminProfile
    ? "/platform"
    : role === "student" || role === "pending"
      ? "/student/home"
      : role === "family"
        ? "/family/home"
        : isAdminProfile
          ? "/coord/dashboard"
          : "/prof/home";
  const bootStatus = resolveBootStatus({
    bootstrapLoading,
    authLoading: loading,
    navReady,
    roleLoading,
    organizationLoading,
    permissionsLoading,
    hasSession: Boolean(session),
    role,
  });
  const isBooting = bootStatus.blocking || oauthResolving;
  const shouldMaskBoot = shouldMaskBootContent(bootStatus);
  useBirthdayNotifications({
    enabled: Boolean(session) && !isBooting,
    organizationId: activeOrganization?.id,
    effectiveProfile,
  });
  const [bootElapsedMs, setBootElapsedMs] = useState(0);
  const [emailBannerDismissed, setEmailBannerDismissed] = useState(false);
  const publicRoutes = [
    "/onboarding",
    "/welcome",
    "/login",
    "/signup",
    "/verify-email",
    "/reset-password",
    "/privacy",
    "/terms",
    "/data-deletion",
    "/scouting/shared",
    phoneVideoSenderPath,
    "/court/shared",
    ...(__DEV__ ? ["/admin", "/family-access-preview"] : []),
  ];
  const publicPrefixes = ["/invite", "/family-invite", "/staff-invite"];
  const normalizedPathname =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isDevStudentConsultationPreview =
    __DEV__ &&
    Platform.OS === "web" &&
    normalizedPathname === "/student-consultation" &&
    typeof window !== "undefined" &&
    (() => {
      const searchParams = new URLSearchParams(window.location.search);
      return (
        searchParams.has("devStudentId") || searchParams.has("devStudentEmail")
      );
    })();
  const isDevPlatformAccessPreview =
    __DEV__ &&
    Platform.OS === "web" &&
    normalizedPathname === "/platform/accesses" &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("designPreview") ===
      "accesses";
  const isDevPlatformDashboardPreview =
    __DEV__ &&
    Platform.OS === "web" &&
    normalizedPathname === "/platform" &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("designPreview") ===
      "dashboard";
  const isInviteRoute =
    normalizedPathname === "/staff-invite" ||
    normalizedPathname === "/invite" ||
    normalizedPathname.startsWith("/invite/") ||
    normalizedPathname === "/family-invite" ||
    normalizedPathname.startsWith("/family-invite/");
  const isEmailAccessVerified = hasVerifiedEmailAccess(session?.user);
  const needsHybridEmailVerification =
    Boolean(session) && !isEmailAccessVerified;
  const isPublicRoute =
    isDevPlatformAccessPreview ||
    isDevPlatformDashboardPreview ||
    publicRoutes.includes(normalizedPathname) ||
    publicPrefixes.some(
      (prefix) =>
        normalizedPathname === prefix ||
        normalizedPathname.startsWith(`${prefix}/`),
    );
  const platformRouteAccess = resolvePlatformRouteAccess({
    pathname: normalizedPathname,
    currentRoute:
      Platform.OS === "web" && typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}${window.location.hash}`
        : normalizedPathname,
    hasSession: Boolean(session),
    authLoading: loading,
    accessLoading: platformAccessLoading,
    hasPlatformAccess,
    authenticatedFallback: appHomeHref,
    isDesignPreview:
      isDevPlatformAccessPreview || isDevPlatformDashboardPreview,
  });
  const shouldShowFirstAccessProfile =
    Boolean(session) &&
    (role === "trainer" || role === "family") &&
    !isPublicRoute &&
    !isInviteRoute &&
    normalizedPathname !== "/pending" &&
    requiresFirstAccessProfile({
      metadata: session?.user?.user_metadata,
      email: session?.user?.email,
    });

  useEffect(() => {
    if (Platform.OS !== "web") return;
    if (typeof document === "undefined") return;

    const styleId = "sentry-feedback-position-override";
    const existing = document.getElementById(styleId);
    if (existing) return;

    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      #sentry-feedback {
        --page-margin: 16px !important;
        --inset: auto 0 calc(env(safe-area-inset-bottom, 0px) + 108px) auto !important;
        --actor-inset: var(--inset) !important;
      }
    `;
    document.head.appendChild(style);

    return () => {
      style.remove();
    };
  }, []);

  const shouldShowEmailVerifyBanner =
    Boolean(session) &&
    (role === "trainer" || role === "student" || role === "family") &&
    !isPublicRoute &&
    !isInviteRoute &&
    normalizedPathname !== "/pending" &&
    needsHybridEmailVerification &&
    !emailBannerDismissed;

  useEffect(() => {
    if (!isBooting) {
      Promise.resolve().then(() => {
        setBootElapsedMs(0);
      });
      return;
    }

    const startedAt = Date.now();
    Promise.resolve().then(() => {
      setBootElapsedMs(0);
    });
    const interval = setInterval(() => {
      setBootElapsedMs(Date.now() - startedAt);
    }, 500);
    return () => clearInterval(interval);
  }, [bootStatus.phase, isBooting]);

  useEffect(() => {
    if (lastBootPhaseRef.current === bootStatus.phase) return;
    lastBootPhaseRef.current = bootStatus.phase;
    if (__DEV__) {
      console.log(
        `[boot] phase=${bootStatus.phase} blocking=${bootStatus.blocking}`,
      );
    }
    Sentry.addBreadcrumb({
      category: "boot",
      message: `phase:${bootStatus.phase}`,
      data: { blocking: bootStatus.blocking },
      level: "info",
    });
  }, [bootStatus.blocking, bootStatus.phase]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setEmailBannerDismissed(false);
    });
  }, [session?.user?.id, isEmailAccessVerified]);

  useEffect(() => {
    LogBox.ignoreLogs([
      "Looks like you have configured linking in multiple places.",
    ]);
  }, []);

  useEffect(() => {
    if (!pathname) return;
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    logNavigation(pathname);
  }, [pathname]);

  const registerPushTokenIfNeeded = useCallback(() => {
    const organizationId =
      resolveNotificationOrganizationId({
        activeOrganizationId: activeOrganization?.id,
        studentOrganizationId:
          role === "family"
            ? selectedFamilyStudent?.organizationId
            : student?.organizationId,
        effectiveProfile,
      }) ?? "";
    const userId = session?.user?.id ?? "";
    if (!organizationId || !userId) {
      queuedPushRegistrationRef.current = null;
      lastPushRegistrationKeyRef.current = "";
      return;
    }

    const registrationKey = `${userId}:${organizationId}`;
    if (lastPushRegistrationKeyRef.current === registrationKey) return;

    queuedPushRegistrationRef.current = {
      key: registrationKey,
      organizationId,
    };
    if (pushRegistrationInFlightRef.current) return;

    const processQueuedRegistration = () => {
      const nextRegistration = queuedPushRegistrationRef.current;
      if (!nextRegistration) return;
      if (lastPushRegistrationKeyRef.current === nextRegistration.key) {
        queuedPushRegistrationRef.current = null;
        return;
      }

      queuedPushRegistrationRef.current = null;
      pushRegistrationInFlightRef.current = true;
      void ensurePushTokenRegistered({
        organizationId: nextRegistration.organizationId,
      })
        .then(() => {
          lastPushRegistrationKeyRef.current = nextRegistration.key;
        })
        .catch(() => {
          // Keep key unset on failure so app-active can retry later.
        })
        .finally(() => {
          pushRegistrationInFlightRef.current = false;
          processQueuedRegistration();
        });
    };

    processQueuedRegistration();
  }, [
    activeOrganization?.id,
    effectiveProfile,
    role,
    session?.user?.id,
    selectedFamilyStudent?.organizationId,
    student?.organizationId,
  ]);

  useEffect(() => {
    if (!session?.user?.id || Platform.OS === "web") return;
    void requestInitialNotificationPermission().catch(() => undefined);
  }, [session?.user?.id]);

  useEffect(() => {
    const detach = attachPushListeners({
      push: (value) => router.push(value as never),
    });
    return () => detach();
  }, [router]);

  useEffect(() => {
    registerPushTokenIfNeeded();
  }, [registerPushTokenIfNeeded]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      registerPushTokenIfNeeded();
    });
    return () => subscription.remove();
  }, [registerPushTokenIfNeeded]);

  useEffect(() => {
    const hadSession = hadSessionRef.current;
    const hasSession = Boolean(session);
    hadSessionRef.current = hasSession;
    if (!hadSession && hasSession && normalizedPathname.startsWith("/events")) {
      router.replace(appHomeHref);
    }
  }, [appHomeHref, normalizedPathname, router, session]);

  useEffect(() => {
    if (initialRouteGuardAppliedRef.current) return;
    if (bootstrapLoading || !navReady || loading || oauthResolving) return;
    // This entry owns explicit account-switch confirmation; do not let an old
    // session or a pending role redirect before the email proof is redeemed.
    if (normalizedPathname === "/staff-invite") return;
    initialRouteGuardAppliedRef.current = true;

    // Guard against stale deep-link/navigation state restoring users into /events on app boot.
    if (session && normalizedPathname === "/events") {
      router.replace(appHomeHref);
    }
  }, [
    appHomeHref,
    bootstrapLoading,
    loading,
    navReady,
    normalizedPathname,
    oauthResolving,
    router,
    session,
  ]);

  useEffect(() => {
    if (stuckEventsGuardRef.current) return;
    if (bootstrapLoading || !navReady || loading || oauthResolving) return;
    if (normalizedPathname !== "/events") return;

    const routeCount = Array.isArray(rootState?.routes)
      ? rootState.routes.length
      : 0;
    const elapsedMs = Date.now() - appStartedAtRef.current;
    if (routeCount <= 1 && elapsedMs < 15_000) {
      stuckEventsGuardRef.current = true;
      router.replace(appHomeHref);
    }
  }, [
    appHomeHref,
    appStartedAtRef,
    bootstrapLoading,
    loading,
    navReady,
    normalizedPathname,
    oauthResolving,
    rootState.routes,
    router,
  ]);

  useEffect(() => {
    // Check for web recovery link tokens or errors in URL hash/search
    if (Platform.OS !== "web" && typeof window === "undefined") return;

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const search = window.location.search.replace(/^\?/, "");
      const hash = window.location.hash.replace(/^#/, "");
      const searchParams = new URLSearchParams(search);
      const hashParams = new URLSearchParams(hash);

      const code = searchParams.get("code");
      if (code) return;

      const type = hashParams.get("type") || searchParams.get("type");
      const errorCode =
        hashParams.get("error_code") || searchParams.get("error_code");
      const errorDesc =
        hashParams.get("error_description") ||
        searchParams.get("error_description");
      const accessToken =
        hashParams.get("access_token") || searchParams.get("access_token");

      const isRecoveryFlow =
        type === "recovery" ||
        errorCode === "otp_expired" ||
        (errorDesc && errorDesc.toLowerCase().includes("expired")) ||
        (accessToken && type === "recovery");

      if (isRecoveryFlow) {
        if (normalizedPathname !== "/reset-password") {
          const paramsString =
            window.location.search || window.location.hash || "";
          router.replace(
            `/reset-password${paramsString}` as Parameters<
              typeof router.replace
            >[0],
          );
          return;
        }
      } else if (accessToken && type !== "recovery") {
        return;
      }
    }

    if (bootstrapLoading || !navReady || loading || oauthResolving) return;

    // Do not redirect users away from reset-password screen during password recovery
    if (normalizedPathname === "/reset-password") return;
    if (normalizedPathname === phoneVideoSenderPath) return;

    if (session && ["/onboarding", "/welcome", "/login", "/signup"].includes(normalizedPathname)) {
      if (roleLoading || platformAccessLoading || (normalizedPathname === "/login" && waitForMonthlyAttendanceUnlock)) return;
      let active = true;
      void resolvePostAuthEntryTarget({
        user: session.user,
        routeTrainerCode: typeof entryInviteCode === "string" ? entryInviteCode : undefined,
        next: entryNext,
        defaultTarget: appHomeHref,
      }).then((target) => {
        if (active) router.replace(target as Parameters<typeof router.replace>[0]);
      }).catch(() => {
        // Keep the access flow recoverable if local invite storage cannot be read.
        if (active) router.replace("/pending");
      });
      return () => { active = false; };
    }

    if (
      shouldRestrictToEmailVerification({
        user: session?.user,
        pathname: normalizedPathname,
        isInviteRoute,
      })
    ) {
      const email = encodeURIComponent(session?.user?.email ?? "");
      router.replace(`/verify-email?email=${email}`);
      return;
    }

    let redirectTo: string | null = null;
    if (roleLoading || roleError) return;

    if (normalizedPathname === "/onboarding") {
      redirectTo = "/welcome";
    } else if (!session && normalizedPathname === "/") {
      redirectTo = "/welcome";
    } else if (platformRouteAccess.redirectTo && !session) {
      redirectTo = platformRouteAccess.redirectTo;
    } else if (!session && !isPublicRoute) {
      const currentRoute =
        Platform.OS === "web" && typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}${window.location.hash}`
          : normalizedPathname;
      redirectTo = nativeAttendanceMonthTarget
        ? buildLoginRedirectHref(nativeAttendanceMonthTarget)
        : buildProtectedRouteLoginHref({ isWeb: Platform.OS === "web", currentRoute });
    }

    if (redirectTo) {
      if (redirectTo !== normalizedPathname) {
        router.replace(redirectTo as Parameters<typeof router.replace>[0]);
      }
      return;
    }

    if (platformRouteAccess.redirectTo) {
      router.replace(
        platformRouteAccess.redirectTo as Parameters<typeof router.replace>[0],
      );
      return;
    }

    // A pending platform decision must not fall through to a workspace home.
    if (platformRouteAccess.blockRender) return;

    if (
      session &&
      isPlatformOnlyProfile &&
      !normalizedPathname.startsWith("/platform") &&
      !isPublicRoute &&
      !isInviteRoute
    ) {
      router.replace("/platform");
      return;
    }

    if (
      session &&
      role === "trainer" &&
      (permissionsLoading || organizationLoading)
    )
      return;

    if (
      session &&
      Platform.OS !== "web" &&
      biometricsEnabled &&
      !isUnlocked &&
      !hasCredentialLoginBypass &&
      normalizedPathname !== "/" &&
      normalizedPathname !== "/login" &&
      normalizedPathname !== "/reset-password" &&
      !isInviteRoute
    ) {
      if (normalizedPathname !== "/login") {
        router.replace(buildLoginRedirectHref(nativeAttendanceMonthTarget) as Parameters<typeof router.replace>[0]);
      }
      return;
    }

    if (
      shouldRedirectPendingRole({
        hasSession: Boolean(session),
        role,
        pathname: normalizedPathname,
        isInviteRoute,
        hasPlatformAccess,
      })
    ) {
      router.replace(role === "pending" ? "/student/home" : "/pending");
      return;
    }
    if (
      session &&
      isRolePathBlocked({
        role,
        pathname: normalizedPathname,
        allowStudentConsultationPreview: isDevStudentConsultationPreview,
      })
    ) {
      router.replace(appHomeHref);
      return;
    }
    if (
      session &&
      role === "trainer" &&
      effectiveProfile !== "admin" &&
      (normalizedPathname === "/coord" ||
        normalizedPathname.startsWith("/coord/") ||
        normalizedPathname === "/coordination" ||
        normalizedPathname.startsWith("/coordination/"))
    ) {
      router.replace("/prof/home");
      return;
    }
    // The QR entry checks the destination institution before opening attendance.
    if (session && role === "trainer" && !hasOrgAdminAccess && !isMonthlyAttendanceEntry) {
      const permissionKey = getTrainerPermissionKey(normalizedPathname);
      if (permissionKey && memberPermissions[permissionKey] !== true) {
        router.replace(appHomeHref);
        return;
      }
    }
    const resume = resumeAfterRecovery.current;
    if (resume && role === "trainer" && membership === "authorized" && !nativeLocked && preferenceLoaded) {
      resumeAfterRecovery.current = null;
      if (session?.user.id === resume.origin.userId && activeOrganizationId === resume.origin.organizationId &&
        ["/", "/index", "/prof/home", `/class/${resume.classId}`, `/class/${resume.classId}/attendance`].includes(normalizedPathname)) {
        router.replace({ pathname: "/class/[id]", params: { id: resume.classId, section: "attendance", date: resume.date } });
      }
    }
  }, [
    activeOrganizationId,
    membership,
    nativeAttendanceMonthTarget,
    nativeLocked,
    waitForMonthlyAttendanceUnlock,
    preferenceLoaded,
    biometricsEnabled,
    isInviteRoute,
    isMonthlyAttendanceEntry,
    isPublicRoute,
    hasCredentialLoginBypass,
    isUnlocked,
    isDevStudentConsultationPreview,
    isDevPlatformAccessPreview,
    isDevPlatformDashboardPreview,
    effectiveProfile,
    entryInviteCode,
    entryNext,
    loading,
    memberPermissions,
    navReady,
    normalizedPathname,
    needsHybridEmailVerification,
    permissionsLoading,
    bootstrapLoading,
    router,
    role,
    roleLoading,
    roleError,
    session,
    hasOrgAdminAccess,
    isAdminProfile,
    isPlatformAdminProfile,
    isPlatformOnlyProfile,
    appHomeHref,
    organizationLoading,
    hasPlatformAccess,
    platformAccessLoading,
    platformRouteAccess.redirectTo,
    platformRouteAccess.blockRender,
    appStartedAtRef,
    oauthResolving,
  ]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    if (typeof window === "undefined") return;

    const authHref = window.location.href;
    if (oauthHandledHrefRef.current === authHref || oauthInFlightRef.current)
      return;

    // Process OAuth code from query params
    const urlParams = new URLSearchParams(window.location.search);
    const code = getOAuthCallbackCode(window.location.pathname, window.location.search);
    if (code) {
      const nextAfterAuth = sanitizePostLoginRedirect(urlParams.get("next"));
      oauthHandledHrefRef.current = authHref;
      oauthInFlightRef.current = true;
      const redirectAfterAuth = async (
        authenticatedSession: typeof session,
      ) => {
        const [
          pendingStudentToken,
          pendingRelationshipToken,
          pendingTrainerCode,
        ] = await Promise.all([
          getPendingInvite(),
          getPendingRelationshipInvite(),
          getPendingTrainerInvite(),
        ]);
        const pendingDestination = resolvePendingInviteRedirect({
          pendingStudentToken,
          pendingTrainerCode,
          pendingRelationshipToken,
          defaultTarget: nextAfterAuth ?? "/",
        });
        const destination = resolveOAuthEntryTarget({
          session: authenticatedSession,
          pendingDestination,
          hasPendingInvite: Boolean(
            pendingStudentToken ||
            pendingRelationshipToken ||
            pendingTrainerCode,
          ),
        });
        router.replace(destination as Parameters<typeof router.replace>[0]);
      };
      exchangeCodeForSession(code)
        .then(async (authenticatedSession) => {
          // Clean up URL
          const newUrl = window.location.origin + window.location.pathname;
          safeReplaceHistoryUrl(newUrl);
          await redirectAfterAuth(authenticatedSession);
        })
        .catch(() => {
          router.replace("/welcome");
        })
        .finally(() => {
          oauthInFlightRef.current = false;
          setOauthResolving(false);
        });
      return;
    }

    // Process password recovery from hash
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const type = params.get("type");
    const accessToken = params.get("access_token");
    if (type === "recovery" && accessToken) {
      oauthHandledHrefRef.current = authHref;
      const next = `/reset-password?access_token=${encodeURIComponent(accessToken)}`;
      window.location.replace(next);
      return;
    }
    if (accessToken && type !== "recovery") {
      const searchParams = new URLSearchParams(window.location.search);
      const nextAfterAuth = sanitizePostLoginRedirect(searchParams.get("next"));
      oauthHandledHrefRef.current = authHref;
      oauthInFlightRef.current = true;
      const redirectAfterAuth = async (
        authenticatedSession: typeof session,
      ) => {
        const [
          pendingStudentToken,
          pendingRelationshipToken,
          pendingTrainerCode,
        ] = await Promise.all([
          getPendingInvite(),
          getPendingRelationshipInvite(),
          getPendingTrainerInvite(),
        ]);
        const pendingDestination = resolvePendingInviteRedirect({
          pendingStudentToken,
          pendingTrainerCode,
          pendingRelationshipToken,
          defaultTarget: nextAfterAuth ?? "/",
        });
        const destination = resolveOAuthEntryTarget({
          session: authenticatedSession,
          pendingDestination,
          hasPendingInvite: Boolean(
            pendingStudentToken ||
            pendingRelationshipToken ||
            pendingTrainerCode,
          ),
        });
        router.replace(destination as Parameters<typeof router.replace>[0]);
      };
      consumeAuthUrl(window.location.href)
        .then(async (authenticatedSession) => {
          const cleanUrl = window.location.origin + window.location.pathname;
          safeReplaceHistoryUrl(cleanUrl);
          await redirectAfterAuth(authenticatedSession);
        })
        .catch(() => {
          const cleanUrl = window.location.origin + window.location.pathname;
          safeReplaceHistoryUrl(cleanUrl);
          router.replace("/welcome");
        })
        .finally(() => {
          oauthInFlightRef.current = false;
          setOauthResolving(false);
        });
      return;
    }
  }, [exchangeCodeForSession, router, consumeAuthUrl]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    if (typeof document === "undefined") return;
    const styleId = "app-autofill-fix";
    const autofillBg = mode === "dark" ? "#121c30" : colors.inputBg;
    const autofillColor = colors.inputText;
    const colorScheme = mode === "dark" ? "dark" : "light";
    const keyboardFocusContainer = ':is([data-testid="session-report-input"], [data-testid="classes-search-field"], [data-testid="calendar-search-field"])';

    const css = `
:is(input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, select, [contenteditable="true"]):focus {
  outline: none !important;
  box-shadow: none;
}
html[data-app-keyboard-focus] :is(input, textarea, select, [contenteditable="true"]):focus:not([type="checkbox"], [type="radio"], [type="range"]):not(:is(#login-email-field, #login-password-field, #regulation-source-sheet) *, ${keyboardFocusContainer} > *) {
  outline: 2px solid ${colors.inputText} !important;
  outline-offset: -2px;
}
html[data-app-keyboard-focus] ${keyboardFocusContainer}:has(> :is(textarea, input):focus) {
  outline: 2px solid ${colors.inputText};
  outline-offset: -2px;
}
:is(button, a[href], [role="button"], [role="tab"], [role="switch"], [role="link"]):focus:not(:focus-visible) {
  outline: none;
}
:is(button, a[href], [role="button"], [role="tab"], [role="switch"], [role="link"], input[type="checkbox"], input[type="radio"], input[type="range"]):focus-visible {
  outline: 2px solid ${colors.text};
  outline-offset: -2px;
}
input,
textarea {
  -webkit-tap-highlight-color: transparent;
}
html,
body,
input,
textarea,
select {
  color-scheme: ${colorScheme};
}
input:-webkit-autofill,
input:-webkit-autofill:hover,
input:-webkit-autofill:focus,
input:-webkit-autofill:active,
input:-internal-autofill-selected,
input:-internal-autofill-previewed,
textarea:-webkit-autofill,
textarea:-webkit-autofill:hover,
textarea:-webkit-autofill:focus,
textarea:-webkit-autofill:active {
  -webkit-box-shadow: 0 0 0 1000px ${autofillBg} inset !important;
  box-shadow: 0 0 0 1000px ${autofillBg} inset !important;
  background-color: ${autofillBg} !important;
  -webkit-text-fill-color: ${autofillColor} !important;
  caret-color: ${autofillColor} !important;
  transition: background-color 99999s ease-in-out 0s;
  background-clip: border-box;
  -webkit-background-clip: border-box;
  filter: none !important;
  -webkit-appearance: none;
  appearance: none;
}
html, body {
  scrollbar-width: thin;
  scrollbar-color: ${colors.border} transparent;
  scrollbar-gutter: auto;
  overscroll-behavior-y: auto;
}
* {
  scrollbar-gutter: auto;
}
*::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
*::-webkit-scrollbar-track {
  background: transparent !important;
}
*::-webkit-scrollbar-thumb {
  background-color: ${mode === "dark" ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.16)"};
  border-radius: 999px;
  border: none;
}
*::-webkit-scrollbar-thumb:hover {
  background-color: ${colors.muted};
}
body.dropdown-scrollbars {
  scrollbar-width: thin;
  scrollbar-color: ${colors.border} transparent;
}
body.dropdown-scrollbars,
html.dropdown-scrollbars {
  scrollbar-gutter: auto;
}
body.dropdown-scrollbars *::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
body.dropdown-scrollbars *::-webkit-scrollbar-track {
  background: transparent;
}
body.dropdown-scrollbars *::-webkit-scrollbar-thumb {
  background-color: ${colors.border};
  opacity: 1;
}
body.dropdown-scrollbars *::-webkit-scrollbar-thumb:hover {
  background-color: ${colors.muted};
}
`;
    let style = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = styleId;
      document.head.appendChild(style);
    }
    if (style.textContent !== css) {
      style.textContent = css;
    }
  }, [
    colors.border,
    colors.inputBg,
    colors.inputText,
    colors.muted,
    colors.primaryBg,
    colors.text,
    mode,
  ]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const root = document.documentElement;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        root.setAttribute("data-app-keyboard-focus", "");
      }
    };
    const onPointer = () => root.removeAttribute("data-app-keyboard-focus");
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
      onPointer();
    };
  }, []);

  if (bootstrapError || roleError || (nativeRecovery && (nativeTarget || checkingNativeTarget))) {
    const webUrl = Platform.OS === "web" && typeof window !== "undefined" ? new URL(window.location.href) : null;
    // The web navigator may reset to its home route when the authorization gate unmounts it.
    const resetToHome = webUrl && ["/", "/index", "/prof/home"].includes(webUrl.pathname);
    const lastAttendanceTarget = lastAuthorizedRoute?.userId === session?.user.id
      ? lastAuthorizedRoute?.target : null;
    const attendanceTarget = nativeTarget ?? (webUrl && getAttendanceReceiptTarget(webUrl)) ??
      (resetToHome ? (lastAuthorizedRoute ? lastAttendanceTarget : initialAttendanceTarget) : null);
    const showOfflineEditor = attendanceTarget && (Platform.OS === "web" ? canRecoverAttendance :
      nativeRecovery && preferenceLoaded && !nativeLocked);
    const errorCopy = (
      <>
        <Text style={{ color: colors.text, fontWeight: "700" }}>
          {showOfflineEditor ? "Sem conexão" : "Ocorreu um erro ao iniciar"}
        </Text>
        <Text style={{ color: colors.muted, textAlign: "center" }}>
          {showOfflineEditor ? "Conecte-se para abrir esta chamada." : "Tente novamente. Se persistir, reinicie o app."}
        </Text>
      </>
    );
    const fallback = (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenBackdrop variant="boot" />
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            gap: 12,
          }}
        >
          {errorCopy}
          <Pressable
            onPress={() => {
              if (nativeTarget && preferenceLoaded && nativeLocked) {
                void unlock("Desbloquear a chamada");
                return;
              }
              if (bootstrapError) {
                retryBootstrap();
                return;
              }
              void organization?.fetchOrganizations();
              void retryRole();
            }}
            style={{
              paddingVertical: 10,
              paddingHorizontal: 16,
              borderRadius: 12,
              backgroundColor: colors.primaryBg,
            }}
          >
            <Text style={{ color: colors.primaryText, fontWeight: "700" }}>
              {nativeTarget && preferenceLoaded && nativeLocked ? "Desbloquear chamada" : "Tentar novamente"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
    if (!showOfflineEditor || !session || !attendanceTarget) return fallback;
    return (
      <Suspense fallback={fallback}>
        <OfflineAttendanceEditor
          key={`${session.user.id}:${attendanceTarget.classId}:${attendanceTarget.date ?? ""}`}
          classId={attendanceTarget.classId}
          date={attendanceTarget.date}
          expectedOrigin={nativeTarget?.origin}
          expiresAt={session.expires_at}
          fallback={fallback}
        />
      </Suspense>
    );
  }

  if (isBooting) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <FullscreenLoadingState
          label={
            __DEV__ && bootElapsedMs >= 2500
              ? bootStatus.label
              : "Carregando..."
          }
        />
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
      </View>
    );
  }

  if (platformRouteAccess.blockRender) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenBackdrop variant="boot" />
        <FullscreenLoadingState label="Validando acesso..." />
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
      </View>
    );
  }

  if (shouldShowFirstAccessProfile) {
    return <FirstAccessProfileGate />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenBackdrop />
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <RootWebShell>
        {shouldShowEmailVerifyBanner ? (
          <View
            style={{
              marginHorizontal: 12,
              marginTop: Platform.OS === "web" ? 10 : 6,
              marginBottom: 6,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <Text style={{ color: colors.muted, flex: 1 }}>
              Confirme seu e-mail para manter sua conta segura e recuperar
              acesso com facilidade.
            </Text>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <Pressable
                onPress={() => {
                  const email = encodeURIComponent(session?.user?.email ?? "");
                  router.push(`/verify-email?email=${email}`);
                }}
                style={{
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.secondaryBg,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }}
              >
                <Text
                  style={{
                    color: colors.text,
                    fontWeight: "700",
                    fontSize: 12,
                  }}
                >
                  Confirmar
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEmailBannerDismissed(true)}
                style={{
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.secondaryBg,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }}
              >
                <Text
                  style={{
                    color: colors.text,
                    fontWeight: "700",
                    fontSize: 12,
                  }}
                >
                  Depois
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        <Stack
          UNSTABLE_router={Platform.OS === "web" ? withWebStackHistory : undefined}
          screenOptions={{
            headerShown: false,
            headerTitleAlign: "center",
            contentStyle: { backgroundColor: colors.background },
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.text,
          }}
        >
          <Stack.Screen
            name="events/[id]"
            options={
              Platform.OS === "web"
                ? {
                    presentation: "transparentModal",
                    animation: "fade",
                    contentStyle: { backgroundColor: "transparent" },
                  }
                : {
                    presentation: "card",
                    animation: "slide_from_right",
                  }
            }
          />
        </Stack>
      </RootWebShell>
      {Platform.OS !== "web" && Updates.isEnabled ? (
        <AppUpdateModal canPrompt={Boolean(session) && bootStatus.phase === "ready" && !oauthResolving && !platformAccessLoading &&
          preferenceLoaded && (!biometricsEnabled || isUnlocked || hasCredentialLoginBypass) &&
          normalizedPathname === appHomeHref && appHomeHref !== "/platform"} />
      ) : null}
      {shouldMaskBoot ? (
        <FullscreenLoadingState
          label={
            __DEV__ && bootElapsedMs >= 2500
              ? bootStatus.label
              : "Carregando..."
          }
          overlay
        />
      ) : null}
    </View>
  );
}

function RootLayout() {
  useEffect(() => {
    setSentryBaseTags();
    const globalHandler = (
      globalThis as unknown as {
        ErrorUtils: {
          setGlobalHandler: (
            handler: (error: unknown, isFatal: boolean) => void,
          ) => void;
          getGlobalHandler: () => (error: unknown, isFatal: boolean) => void;
        };
      }
    ).ErrorUtils;
    let lastError = "";
    if (globalHandler.setGlobalHandler) {
      const previous = globalHandler.getGlobalHandler?.();
      globalHandler.setGlobalHandler((error, isFatal) => {
        const message =
          error instanceof Error
            ? error.message
            : String(error ?? "Erro desconhecido");
        const stack =
          error instanceof Error && error.stack ? error.stack : undefined;
        const body = stack
          ? `${message}\n\nStack:\n${stack}`.slice(0, 2000)
          : message;
        const key = message + "_" + String(isFatal ?? false);
        if (key !== lastError) {
          lastError = key;
          Sentry.captureException(
            error instanceof Error ? error : new Error(body),
            {
              level: isFatal ? "fatal" : "error",
            },
          );
        }
        if (previous) {
          previous(error, isFatal);
        }
      });
    }

    ensureNotificationHandlerConfigured();
    void ensureAndroidNotificationChannel();
  }, []);

  return (
    <>
      <Head>
        <title>Go Atleta</title>
      </Head>
      <VercelWebAnalytics />
      <AppThemeProvider>
        <Sentry.ErrorBoundary
          fallback={({ error, resetError }) => (
            <RootErrorFallback error={error} resetError={resetError} />
          )}
          showDialog={false}
        >
          <StaffInviteEntryProvider>
            <BootstrapProvider>
              <BootstrapAuthProviders />
            </BootstrapProvider>
          </StaffInviteEntryProvider>
        </Sentry.ErrorBoundary>
      </AppThemeProvider>
    </>
  );
}

export default RootLayout;

function BootstrapAuthProviders() {
  const { data } = useBootstrap();
  return (
    <BootstrapGate>
      <AuthProvider initialSession={resolveBootstrapInitialSession(data)}>
        <BiometricAuthBoundary />
      </AuthProvider>
    </BootstrapGate>
  );
}

function PedagogicalConfigBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: bootstrapData } = useBootstrap();
  const pedagogicalConfig = bootstrapData?.pedagogicalConfig ?? null;
  const isLoading = !bootstrapData;
  const error = null;

  return (
    <PedagogicalConfigProvider
      value={{
        config: pedagogicalConfig,
        isLoading,
        error,
      }}
    >
      {children}
    </PedagogicalConfigProvider>
  );
}

function BiometricAuthBoundary() {
  const { session, signOut } = useAuth();
  const router = useRouter();
  return (
    <BiometricLockProvider
      sessionActive={Boolean(session)}
      onForceRelogin={async () => {
        await signOut();
        router.replace("/welcome");
      }}
    >
      <PedagogicalConfigBoundary>
        <RoleProvider>
          <OrganizationProvider>
            <WhatsAppSettingsProvider>
              <ConfirmDialogProvider>
                <ConfirmUndoProvider>
                  <SaveToastProvider>
                    <RefreshFeedbackProvider>
                      <GuidanceProvider>
                        <CopilotProvider>
                          <RootLayoutContent />
                        </CopilotProvider>
                      </GuidanceProvider>
                    </RefreshFeedbackProvider>
                  </SaveToastProvider>
                </ConfirmUndoProvider>
              </ConfirmDialogProvider>
            </WhatsAppSettingsProvider>
          </OrganizationProvider>
        </RoleProvider>
      </PedagogicalConfigBoundary>
    </BiometricLockProvider>
  );
}
